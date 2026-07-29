from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain import (
    DomainConflict,
    DomainNotFound,
    DomainValidation,
    LedgerType,
    OrderStatus,
    transition_order,
)
from app.ledger import make_balanced_event
from app.models import DemoAgent, FundingIntent, Merchant, Order, OrderEvent
from app.queries import require_order
from app.schemas import CreateFundingIntentRequest, FundingIntentRead
from app.views import as_utc, demo_meta, kobo, naira, now_utc


POSTING_PENDING = "POSTING_PENDING"
POSTED = "POSTED"
FAILED = "FAILED"
DEMO_SOURCE = "simulated_wema_agent_cash_posting"


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex}"


def _customer_message(status: str) -> str:
    if status == POSTING_PENDING:
        return (
            "Cash intent recorded. No money has moved. Wait for independent "
            "Wema posting confirmation."
        )
    if status == POSTED:
        return (
            "Independent simulated Wema posting confirmed. Exact order funds "
            "are held; the supplier has not been paid."
        )
    return (
        "The simulated posting failed. The order is not funded and no money "
        "movement is recorded."
    )


def funding_intent_to_read(intent: FundingIntent) -> FundingIntentRead:
    return FundingIntentRead(
        id=intent.id,
        reference=intent.reference,
        order_id=intent.order_id,
        order_reference=intent.order.reference,
        agent_id=intent.agent_id,
        agent_name=intent.agent.name,
        amount=naira(intent.amount_kobo),
        status=intent.status,
        posting_reference=intent.posting_reference,
        created_at=as_utc(intent.created_at),
        posted_at=(
            as_utc(intent.posted_at) if intent.posted_at is not None else None
        ),
        customer_message=_customer_message(intent.status),
        meta=demo_meta(DEMO_SOURCE),
    )


async def _require_online_agent(
    session: AsyncSession,
    agent_id: str,
) -> DemoAgent:
    agent = (
        await session.execute(
            select(DemoAgent).where(DemoAgent.id == agent_id)
        )
    ).scalar_one_or_none()
    if agent is None:
        raise DomainNotFound(
            "AGENT_NOT_FOUND",
            f"Registered demo agent {agent_id!r} was not found.",
        )
    if agent.status != "online":
        raise DomainConflict(
            "AGENT_NOT_ONLINE",
            "Cash intents require a registered agent currently marked online.",
        )
    return agent


async def _require_funding_intent(
    session: AsyncSession,
    intent_id: str,
) -> FundingIntent:
    intent = (
        await session.execute(
            select(FundingIntent)
            .where(FundingIntent.id == intent_id)
            .options(
                selectinload(FundingIntent.agent),
                selectinload(FundingIntent.order).selectinload(Order.events),
                selectinload(FundingIntent.order).selectinload(Order.merchant),
            )
        )
    ).scalar_one_or_none()
    if intent is None:
        raise DomainNotFound(
            "FUNDING_INTENT_NOT_FOUND",
            f"Funding intent {intent_id!r} was not found.",
        )
    return intent


async def create_agent_funding_intent(
    session: AsyncSession,
    order_id: str,
    payload: CreateFundingIntentRequest,
) -> FundingIntentRead:
    order = await require_order(session, order_id)
    if OrderStatus(order.status) != OrderStatus.AWAITING_FUNDING:
        raise DomainConflict(
            "ORDER_NOT_AWAITING_FUNDING",
            "A cash funding intent requires an order awaiting funding.",
        )
    agent = await _require_online_agent(session, payload.agent_id)
    amount_kobo = kobo(payload.amount)
    if amount_kobo != order.total_kobo:
        raise DomainValidation(
            "FUNDING_INTENT_AMOUNT_MISMATCH",
            "The cash intent amount must equal the exact order total.",
        )
    existing = (
        await session.execute(
            select(FundingIntent.id).where(
                FundingIntent.order_id == order.id
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise DomainConflict(
            "FUNDING_INTENT_ALREADY_EXISTS",
            "This order already has a cash funding intent.",
        )

    created_at = now_utc()
    intent = FundingIntent(
        id=_new_id("fint"),
        reference=f"FIN-DEMO-{uuid.uuid4().hex[:8].upper()}",
        order=order,
        agent=agent,
        amount_kobo=amount_kobo,
        status=POSTING_PENDING,
        posting_reference=None,
        created_at=created_at,
        posted_at=None,
    )
    session.add(intent)
    await session.flush()
    return funding_intent_to_read(intent)


async def confirm_agent_funding_posting(
    session: AsyncSession,
    intent_id: str,
) -> FundingIntentRead:
    intent = await _require_funding_intent(session, intent_id)
    if intent.status == POSTED:
        return funding_intent_to_read(intent)
    if intent.status == FAILED:
        raise DomainConflict(
            "FUNDING_INTENT_FAILED",
            "A failed funding intent cannot be confirmed as posted.",
        )

    order = intent.order
    if OrderStatus(order.status) != OrderStatus.AWAITING_FUNDING:
        raise DomainConflict(
            "ORDER_NOT_AWAITING_FUNDING",
            "Independent posting can fund only an order awaiting funding.",
        )
    if (
        intent.amount_kobo != order.total_kobo
        or order.funding_hold_reference is not None
        or order.funded_amount_kobo != 0
    ):
        raise DomainConflict(
            "FUNDING_POSTING_MISMATCH",
            "The posting does not match an unfunded order and its exact amount.",
        )
    agent = await _require_online_agent(session, intent.agent_id)
    merchant: Merchant = order.merchant
    posted_at = now_utc()
    posting_reference = f"CORE-DEMO-{intent.reference}"

    intent.status = POSTED
    intent.posting_reference = posting_reference
    intent.posted_at = posted_at
    agent.cash_in_today_kobo += intent.amount_kobo

    order.status = transition_order(
        OrderStatus(order.status),
        OrderStatus.FUNDED,
    ).value
    order.funded_amount_kobo = order.total_kobo
    order.funding_source = "agent_cash_in"
    order.pocket_amount_kobo = 0
    order.settlement_amount_kobo = intent.amount_kobo
    order.top_up_amount_kobo = 0
    order.funding_hold_reference = (
        f"HOLD-DEMO-{order.reference}-{intent.reference}"
    )
    order.updated_at = posted_at
    order.events.append(
        OrderEvent(
            id=_new_id("evt"),
            status=OrderStatus.FUNDED.value,
            label="Agent cash posting confirmed",
            detail=(
                "Independent simulated Wema posting moved the exact cash "
                "amount into the order hold; the supplier is not yet paid."
            ),
            occurred_at=posted_at,
        )
    )

    session.add(
        make_balanced_event(
            reference=f"LED-{intent.reference}-CASH-IN",
            merchant_id=merchant.id,
            entity_type="funding_intent",
            entity_id=intent.id,
            event_type=LedgerType.DEPOSIT.value,
            customer_direction="credit",
            amount_kobo=intent.amount_kobo,
            description=(
                f"Independent agent cash posting for {order.reference}"
            ),
            channel="simulated_wema_agent_core",
            status="posted",
            occurred_at=posted_at,
            debit_account="simulated_agent_cash_clearing",
            credit_account="merchant_settlement_liability",
        )
    )
    session.add(
        make_balanced_event(
            reference=f"LED-{intent.reference}-HOLD",
            merchant_id=merchant.id,
            entity_type="funding_intent",
            entity_id=intent.id,
            event_type=LedgerType.ADJUSTMENT.value,
            customer_direction="debit",
            amount_kobo=intent.amount_kobo,
            description=f"Exact agent cash funds held for {order.reference}",
            channel="marketflow_internal_hold",
            status="posted",
            occurred_at=posted_at,
            debit_account="merchant_settlement_liability",
            credit_account="order_funding_hold_liability",
        )
    )
    await session.flush()
    return funding_intent_to_read(intent)
