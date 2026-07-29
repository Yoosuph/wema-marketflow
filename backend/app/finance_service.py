from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain import (
    CreditStatus,
    DomainConflict,
    DomainValidation,
    LedgerType,
    OrderStatus,
    ReceiptSource,
    ReceiptStatus,
    allocate_qualifying_receipt,
    eligibility_caps,
    transition_credit,
    transition_order,
)
from app.ledger import make_balanced_event
from app.models import (
    CreditOffer,
    LedgerEvent,
    Merchant,
    Order,
    OrderEvent,
    Receipt,
)
from app.queries import require_merchant, require_offer, require_order, require_receipt
from app.schemas import (
    CreateCreditOfferRequest,
    CreateReceiptRequest,
    DecisionInput,
    EligibilityDecision,
    OpenBankingState,
    PocketSimulationRequest,
    PocketSimulationResponse,
    ReleasePocketRequest,
    RepaymentRead,
    ReverseReceiptRequest,
    UpdatePocketSettingsRequest,
)
from app.views import demo_meta, kobo, naira, now_utc


REQUIRED_VERIFIED_CYCLES = 6
TRAILING_WINDOW_DAYS = 90
MINIMUM_TRAILING_INFLOW_KOBO = kobo(250_000)
ACTIVE_CREDIT_STATUSES = (
    CreditStatus.ACCEPTED.value,
    CreditStatus.ACTIVE.value,
    CreditStatus.PAST_DUE.value,
)


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex}"


async def _latest_invoice_order(
    session: AsyncSession,
    merchant_id: str,
) -> Order | None:
    return (
        await session.execute(
            select(Order)
            .where(
                Order.merchant_id == merchant_id,
                Order.status == OrderStatus.AWAITING_FUNDING.value,
            )
            .order_by(Order.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def _latest_offer(
    session: AsyncSession,
    merchant_id: str,
) -> CreditOffer | None:
    return (
        await session.execute(
            select(CreditOffer)
            .where(CreditOffer.merchant_id == merchant_id)
            .order_by(CreditOffer.offered_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def _eligibility_metrics(
    session: AsyncSession,
    merchant_id: str,
    invoice_order: Order | None,
) -> tuple[int, int, int]:
    trailing_since = now_utc() - timedelta(days=TRAILING_WINDOW_DAYS)
    completed_cycles = (
        await session.execute(
            select(func.count(Order.id)).where(
                Order.merchant_id == merchant_id,
                Order.status == OrderStatus.VERIFIED.value,
            )
        )
    ).scalar_one()
    verified_inflows = (
        await session.execute(
            select(func.coalesce(func.sum(Receipt.gross_amount_kobo), 0)).where(
                Receipt.merchant_id == merchant_id,
                Receipt.status == ReceiptStatus.POSTED.value,
                Receipt.source == ReceiptSource.WEMA_SETTLEMENT.value,
                Receipt.business_purpose.is_(True),
                Receipt.posted_at >= trailing_since,
            )
        )
    ).scalar_one()
    invoice_kobo = invoice_order.total_kobo if invoice_order is not None else 0
    return int(completed_cycles), int(verified_inflows), invoice_kobo


async def evaluate_eligibility(
    session: AsyncSession,
    merchant_id: str,
    *,
    invoice_order: Order | None = None,
) -> EligibilityDecision:
    merchant = await require_merchant(session, merchant_id)
    merchant_id = merchant.id
    order = invoice_order or await _latest_invoice_order(session, merchant_id)
    completed_cycles, verified_inflows_kobo, invoice_kobo = (
        await _eligibility_metrics(session, merchant_id, order)
    )
    expected_receipts_kobo = verified_inflows_kobo // 3
    caps = eligibility_caps(
        verified_trailing_inflow_kobo=verified_inflows_kobo,
        expected_qualifying_receipts_kobo=expected_receipts_kobo,
        approved_invoice_kobo=invoice_kobo,
    )
    active_offer = (
        await session.execute(
            select(CreditOffer)
            .where(
                CreditOffer.merchant_id == merchant_id,
                CreditOffer.status.in_(ACTIVE_CREDIT_STATUSES),
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    latest_offer = await _latest_offer(session, merchant_id)
    latest_offer_order = (
        await session.get(Order, latest_offer.order_id)
        if latest_offer is not None
        else None
    )

    kyc_ok = merchant.kyc_tier >= 2 and merchant.kyc_status == "verified"
    cycles_ok = completed_cycles >= REQUIRED_VERIFIED_CYCLES
    inflow_ok = verified_inflows_kobo >= MINIMUM_TRAILING_INFLOW_KOBO
    invoice_ok = order is not None and invoice_kobo > 0
    no_active_facility = active_offer is None
    eligible = all(
        (kyc_ok, cycles_ok, inflow_ok, invoice_ok, no_active_facility)
    ) and caps.resulting_limit_kobo > 0

    reasons = [
        "KYC_TIER_CONFIRMED" if kyc_ok else "KYC_TIER_UPGRADE_REQUIRED",
        (
            "VERIFIED_CYCLES_CONFIRMED"
            if cycles_ok
            else "INSUFFICIENT_VERIFIED_CYCLES"
        ),
        (
            "TRAILING_INFLOW_MINIMUM_MET"
            if inflow_ok
            else "INSUFFICIENT_VERIFIED_TRAILING_INFLOW"
        ),
        (
            "APPROVED_INVOICE_CONFIRMED"
            if invoice_ok
            else "APPROVED_INVOICE_REQUIRED"
        ),
        (
            "NO_ACTIVE_FACILITY"
            if no_active_facility
            else "ACTIVE_FACILITY_EXISTS"
        ),
        "CAP_TRAILING_INFLOW_25_PERCENT",
        "CAP_EXPECTED_RECEIPTS_15_PERCENT",
        "CAP_APPROVED_INVOICE_70_PERCENT",
        "CAP_HARD_LIMIT_NGN_150000",
        "SIMULATED_TWO_BUREAU_CHECKS_CLEAR",
    ]
    cap_values = {
        "TRAILING_INFLOW": caps.trailing_inflow_cap_kobo,
        "EXPECTED_RECEIPTS": caps.expected_receipts_cap_kobo,
        "APPROVED_INVOICE": caps.approved_invoice_cap_kobo,
        "HARD_LIMIT": caps.hard_cap_kobo,
    }
    if caps.resulting_limit_kobo > 0:
        binding = min(cap_values, key=cap_values.get)
        reasons.append(f"BINDING_CAP_{binding}")

    if latest_offer is not None and latest_offer.status in {
        CreditStatus.OFFERED.value,
        CreditStatus.ACCEPTED.value,
        CreditStatus.ACTIVE.value,
        CreditStatus.REPAID.value,
        CreditStatus.EXPIRED.value,
        CreditStatus.PAST_DUE.value,
    }:
        decision_status = CreditStatus(latest_offer.status)
    else:
        decision_status = (
            CreditStatus.ELIGIBLE if eligible else CreditStatus.NOT_ELIGIBLE
        )

    return EligibilityDecision(
        status=decision_status,
        offer_id=latest_offer.id if latest_offer is not None else None,
        facility_reference=(
            latest_offer.facility_reference if latest_offer is not None else None
        ),
        offer_order_id=latest_offer.order_id if latest_offer is not None else None,
        order_total=naira(
            latest_offer_order.total_kobo
            if latest_offer_order is not None
            else invoice_kobo
        ),
        pocket_contribution=(
            naira(
                max(
                    0,
                    latest_offer_order.total_kobo - latest_offer.principal_kobo,
                )
            )
            if latest_offer is not None and latest_offer_order is not None
            else 0
        ),
        limit_amount=naira(caps.resulting_limit_kobo),
        proposed_principal=(
            naira(latest_offer.principal_kobo) if latest_offer is not None else 0
        ),
        fee_amount=(
            naira(latest_offer.fee_kobo) if latest_offer is not None else 0
        ),
        total_repayment=(
            naira(latest_offer.total_repayment_kobo)
            if latest_offer is not None
            else 0
        ),
        receipt_repayment_percentage=(
            latest_offer.receipt_repayment_percentage
            if latest_offer is not None
            else 8
        ),
        maximum_term_days=(
            latest_offer.maximum_term_days if latest_offer is not None else 30
        ),
        fee_rate_percent=2.5,
        effective_annual_rate_percent=round(2.5 * 365 / 30, 2),
        effective_annual_rate="30.42% simple annualized",
        pricing_basis=(
            "Demo simple annualized rate from a 2.5% fixed fee over 30 days; "
            "not a live Wema quote."
        ),
        late_treatment=(
            "No automatic demo late fee; a past-due state requires human review."
        ),
        early_repayment_treatment=(
            "Early repayment is permitted without a demo penalty; any unearned "
            "fee treatment must be disclosed in a production quote."
        ),
        complaint_route=(
            "Demo route: MarketFlow support in ALAT Help; no live complaint "
            "is submitted from this sandbox."
        ),
        valid_until=(
            latest_offer.valid_until if latest_offer is not None else None
        ),
        completed_cycles=completed_cycles,
        required_cycles=REQUIRED_VERIFIED_CYCLES,
        reasons=reasons,
        inputs=[
            DecisionInput(
                label="KYC tier",
                value=f"Tier {merchant.kyc_tier} / {merchant.kyc_status}",
                status="positive" if kyc_ok else "attention",
                source="simulated_bankpass",
            ),
            DecisionInput(
                label="Verified restock cycles",
                value=f"{completed_cycles}",
                status="positive" if cycles_ok else "attention",
                source="marketflow_trade_records",
            ),
            DecisionInput(
                label="Verified trailing inflows",
                value=f"NGN {naira(verified_inflows_kobo):,.2f}",
                status="positive" if inflow_ok else "attention",
                source="simulated_wema_core_90_days",
            ),
            DecisionInput(
                label="25% trailing-inflow cap",
                value=f"NGN {naira(caps.trailing_inflow_cap_kobo):,.2f}",
                status="neutral",
                source="deterministic_policy",
            ),
            DecisionInput(
                label="15% expected-receipts cap",
                value=f"NGN {naira(caps.expected_receipts_cap_kobo):,.2f}",
                status="neutral",
                source="deterministic_policy",
            ),
            DecisionInput(
                label="70% approved-invoice cap",
                value=f"NGN {naira(caps.approved_invoice_cap_kobo):,.2f}",
                status="neutral" if invoice_ok else "attention",
                source="simulated_supplier_invoice",
            ),
            DecisionInput(
                label="Hard product cap",
                value=f"NGN {naira(caps.hard_cap_kobo):,.2f}",
                status="neutral",
                source="demo_credit_policy",
            ),
            DecisionInput(
                label="Credit bureau checks",
                value="2 simulated checks clear",
                status="positive",
                source="simulated_credit_bureaux",
            ),
        ],
        safeguards=[
            "Supplier is paid directly; no cash is disbursed to the merchant.",
            "Only qualifying Wema settlement receipts can service the facility.",
            "The protected settlement-balance floor is applied before a sweep.",
            "The decision is deterministic and exposes every rule and cap.",
            "Open Banking enrichment is disabled and never authorizes a debit.",
        ],
        open_banking=OpenBankingState(
            consent_status="not_requested",
            last_refreshed_at=None,
        ),
        repayment_mandate_status=(
            "active"
            if latest_offer is not None
            and latest_offer.repayment_mandate_reference is not None
            else "not_granted"
        ),
        repayment_mandate_reference=(
            latest_offer.repayment_mandate_reference
            if latest_offer is not None
            else None
        ),
    )


async def create_credit_offer(
    session: AsyncSession,
    order_id: str,
    payload: CreateCreditOfferRequest,
) -> CreditOffer:
    order = await require_order(session, order_id)
    if OrderStatus(order.status) != OrderStatus.AWAITING_FUNDING:
        raise DomainConflict(
            "ORDER_NOT_AWAITING_FUNDING",
            "A credit offer can only fund an order awaiting funding.",
        )
    if order.credit_offer is not None:
        raise DomainConflict(
            "ORDER_ALREADY_HAS_CREDIT_OFFER",
            "This order already has a credit offer.",
        )
    merchant = await require_merchant(session, order.merchant_id)
    decision = await evaluate_eligibility(
        session, merchant.id, invoice_order=order
    )
    if decision.status != CreditStatus.ELIGIBLE:
        raise DomainConflict(
            "MERCHANT_NOT_ELIGIBLE",
            "The deterministic eligibility rules did not produce an offer.",
        )

    principal_kobo = kobo(payload.requested_principal)
    contribution_kobo = kobo(payload.pocket_contribution)
    if principal_kobo > kobo(int(decision.limit_amount)):
        raise DomainValidation(
            "REQUEST_EXCEEDS_LIMIT",
            "Requested principal exceeds the disclosed four-cap limit.",
        )
    if principal_kobo + contribution_kobo != order.total_kobo:
        raise DomainValidation(
            "OFFER_FUNDING_MISMATCH",
            "Requested principal plus pocket contribution must equal the invoice.",
        )
    if contribution_kobo > merchant.pocket.balance_kobo - merchant.pocket.reserved_kobo:
        raise DomainConflict(
            "INSUFFICIENT_POCKET_BALANCE",
            "The restock pocket cannot cover the proposed contribution.",
        )

    fee_kobo = principal_kobo * 25 // 1_000
    offered_at = now_utc()
    offer = CreditOffer(
        id=_new_id("offer"),
        reference=f"OFR-{uuid.uuid4().hex[:8].upper()}",
        merchant=merchant,
        order=order,
        status=CreditStatus.OFFERED.value,
        principal_kobo=principal_kobo,
        fee_kobo=fee_kobo,
        total_repayment_kobo=principal_kobo + fee_kobo,
        outstanding_kobo=principal_kobo + fee_kobo,
        principal_outstanding_kobo=principal_kobo,
        fee_outstanding_kobo=fee_kobo,
        receipt_repayment_percentage=8,
        maximum_term_days=30,
        offered_at=offered_at,
        valid_until=offered_at + timedelta(hours=48),
    )
    order.pocket_amount_kobo = contribution_kobo
    order.top_up_amount_kobo = principal_kobo
    session.add(offer)
    await session.flush()
    return await require_offer(session, offer.id)


async def accept_credit_offer(
    session: AsyncSession,
    offer_id: str,
    authorization_reference: str,
) -> CreditOffer:
    offer = await require_offer(session, offer_id)
    if now_utc() > _as_utc(offer.valid_until):
        offer.status = transition_credit(
            CreditStatus(offer.status), CreditStatus.EXPIRED
        ).value
        raise DomainConflict(
            "CREDIT_OFFER_EXPIRED",
            "The supplier-paid demo offer has expired.",
        )
    order = offer.order
    merchant = offer.merchant
    if (
        order.pocket_amount_kobo
        > merchant.pocket.balance_kobo - merchant.pocket.reserved_kobo
    ):
        raise DomainConflict(
            "INSUFFICIENT_POCKET_BALANCE",
            "The restock-pocket contribution is no longer available.",
        )

    accepted_at = now_utc()
    offer.status = transition_credit(
        CreditStatus(offer.status), CreditStatus.ACCEPTED
    ).value
    offer.accepted_at = accepted_at
    offer.terms_accepted_at = accepted_at
    offer.repayment_mandate_reference = authorization_reference
    offer.repayment_mandate_accepted_at = accepted_at
    offer.facility_reference = f"FAC-{uuid.uuid4().hex[:8].upper()}"

    order.status = transition_order(
        OrderStatus(order.status), OrderStatus.FUNDED
    ).value
    order.funded_amount_kobo = order.total_kobo
    order.funding_source = "supplier_credit"
    order.funding_hold_reference = f"HOLD-DEMO-{order.reference}"
    order.updated_at = accepted_at
    order.events.append(
        OrderEvent(
            id=_new_id("evt"),
            status=OrderStatus.FUNDED.value,
            label="Funds held",
            detail=(
                "The pocket contribution and simulated facility commitment "
                "are held pending confirmed delivery."
            ),
            occurred_at=accepted_at,
        )
    )
    if order.pocket_amount_kobo > 0:
        merchant.pocket.reserved_kobo += order.pocket_amount_kobo
        session.add(
            make_balanced_event(
                reference=f"LED-{order.reference}-POCKET",
                merchant_id=merchant.id,
                entity_type="order",
                entity_id=order.id,
                event_type=LedgerType.ADJUSTMENT.value,
                customer_direction="debit",
                amount_kobo=order.pocket_amount_kobo,
                description=f"Pocket contribution held for {order.reference}",
                channel="marketflow_internal",
                status="posted",
                occurred_at=accepted_at,
                debit_account="restock_pocket_liability",
                credit_account="order_funding_hold_liability",
            )
        )
    session.add(
        make_balanced_event(
            reference=f"LED-{order.reference}-FACILITY",
            merchant_id=merchant.id,
            entity_type="order",
            entity_id=order.id,
            event_type=LedgerType.ADJUSTMENT.value,
            customer_direction="credit",
            amount_kobo=offer.principal_kobo,
            description=f"Facility commitment held for {order.reference}",
            channel="simulated_wema_lending_commitment",
            status="posted",
            occurred_at=accepted_at,
            debit_account="inventory_facility_commitment",
            credit_account="order_funding_hold_liability",
        )
    )
    await session.flush()
    return await require_offer(session, offer.id)


async def decline_credit_offer(
    session: AsyncSession,
    offer_id: str,
) -> CreditOffer:
    offer = await require_offer(session, offer_id)
    offer.status = transition_credit(
        CreditStatus(offer.status), CreditStatus.EXPIRED
    ).value
    await session.flush()
    return await require_offer(session, offer.id)


async def _reserved_today_kobo(
    session: AsyncSession,
    merchant_id: str,
) -> int:
    today = now_utc().date()
    start = datetime.combine(today, datetime.min.time(), tzinfo=timezone.utc)
    value = (
        await session.execute(
            select(func.coalesce(func.sum(Receipt.reserve_amount_kobo), 0)).where(
                Receipt.merchant_id == merchant_id,
                Receipt.status == ReceiptStatus.POSTED.value,
                Receipt.posted_at >= start,
            )
        )
    ).scalar_one()
    return int(value)


async def _active_facility(
    session: AsyncSession,
    merchant_id: str,
) -> CreditOffer | None:
    return (
        await session.execute(
            select(CreditOffer)
            .where(
                CreditOffer.merchant_id == merchant_id,
                CreditOffer.status.in_(
                    (CreditStatus.ACTIVE.value, CreditStatus.PAST_DUE.value)
                ),
                CreditOffer.repayment_mandate_reference.is_not(None),
                CreditOffer.repayment_mandate_accepted_at.is_not(None),
            )
            .order_by(CreditOffer.accepted_at.asc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def simulate_receipt_allocation(
    session: AsyncSession,
    merchant_id: str,
    payload: PocketSimulationRequest,
) -> PocketSimulationResponse:
    merchant = await require_merchant(session, merchant_id)
    facility = await _active_facility(session, merchant_id)
    receipt_kobo = kobo(payload.amount)
    qualifying = (
        payload.source == ReceiptSource.WEMA_SETTLEMENT
        and payload.business_purpose
    )
    if not qualifying:
        return PocketSimulationResponse(
            qualifying=False,
            receipt_amount=payload.amount,
            projected_repayment=0,
            projected_reserve=0,
            protected_minimum=naira(merchant.pocket.protected_minimum_kobo),
            projected_settlement_balance=naira(
                merchant.settlement_balance_kobo
                + (
                    0
                    if payload.source == ReceiptSource.EXTERNAL_READ_ONLY
                    else receipt_kobo
                )
            ),
            projected_pocket_balance=naira(merchant.pocket.balance_kobo),
            explanation=[
                "Only a tagged Wema business settlement receipt qualifies.",
                "Read-only external data never moves money or triggers a debit.",
            ],
            meta=demo_meta("deterministic_allocation_preview"),
        )

    allocation = allocate_qualifying_receipt(
        receipt_kobo=receipt_kobo,
        settlement_before_kobo=merchant.settlement_balance_kobo,
        protected_floor_kobo=merchant.pocket.protected_minimum_kobo,
        repayment_percentage=(
            facility.receipt_repayment_percentage if facility is not None else 0
        ),
        facility_outstanding_kobo=(
            facility.outstanding_kobo if facility is not None else 0
        ),
        reserve_enabled=merchant.pocket.auto_reserve_enabled,
        reserve_percentage=merchant.pocket.reserve_percentage,
        reserve_daily_remaining_kobo=(
            merchant.pocket.daily_cap_kobo
            - await _reserved_today_kobo(session, merchant.id)
        ),
        reserve_goal_remaining_kobo=(
            merchant.pocket.goal_target_kobo - merchant.pocket.balance_kobo
        ),
    )
    return PocketSimulationResponse(
        qualifying=True,
        receipt_amount=payload.amount,
        projected_repayment=naira(allocation.repayment_kobo),
        projected_reserve=naira(allocation.reserve_kobo),
        protected_minimum=naira(merchant.pocket.protected_minimum_kobo),
        projected_settlement_balance=naira(allocation.settlement_after_kobo),
        projected_pocket_balance=naira(
            merchant.pocket.balance_kobo + allocation.reserve_kobo
        ),
        explanation=[
            "The protected settlement-balance floor is applied first.",
            "Repayment and reserve use separate mandates and gross-receipt rates.",
            "The reserve is capped by the remaining floor, daily cap and goal.",
        ],
        meta=demo_meta("deterministic_allocation_preview"),
    )


async def _enforce_agent_cash_in_limits(
    session: AsyncSession,
    merchant_id: str,
    receipt_kobo: int,
) -> None:
    now = now_utc()
    day_start = datetime.combine(
        now.date(), datetime.min.time(), tzinfo=timezone.utc
    )
    week_start = day_start - timedelta(days=day_start.weekday())
    daily, weekly = (
        await session.execute(
            select(
                func.coalesce(
                    func.sum(Receipt.gross_amount_kobo).filter(
                        Receipt.posted_at >= day_start
                    ),
                    0,
                ),
                func.coalesce(
                    func.sum(Receipt.gross_amount_kobo).filter(
                        Receipt.posted_at >= week_start
                    ),
                    0,
                ),
            ).where(
                Receipt.merchant_id == merchant_id,
                Receipt.source == ReceiptSource.AGENT_CASH_IN.value,
                Receipt.status == ReceiptStatus.POSTED.value,
            )
        )
    ).one()
    if int(daily) + receipt_kobo > kobo(100_000):
        raise DomainValidation(
            "AGENT_CASH_IN_DAILY_LIMIT",
            "The simulated per-customer agent cash-in daily limit is NGN 100,000.",
        )
    if int(weekly) + receipt_kobo > kobo(500_000):
        raise DomainValidation(
            "AGENT_CASH_IN_WEEKLY_LIMIT",
            "The simulated per-customer agent cash-in weekly limit is NGN 500,000.",
        )


async def post_receipt(
    session: AsyncSession,
    payload: CreateReceiptRequest,
) -> Receipt:
    merchant = await require_merchant(session, payload.merchant_id)
    if payload.source == ReceiptSource.EXTERNAL_READ_ONLY:
        raise DomainValidation(
            "READ_ONLY_DATA_CANNOT_POST_RECEIPT",
            "External read-only data cannot post money or trigger an allocation.",
        )
    receipt_kobo = kobo(payload.amount)
    if payload.source == ReceiptSource.AGENT_CASH_IN:
        await _enforce_agent_cash_in_limits(
            session, merchant.id, receipt_kobo
        )
    duplicate_reference = (
        await session.execute(
            select(Receipt.id).where(
                Receipt.merchant_id == merchant.id,
                Receipt.external_reference == payload.external_reference,
            )
        )
    ).scalar_one_or_none()
    if duplicate_reference is not None:
        raise DomainConflict(
            "DUPLICATE_EXTERNAL_RECEIPT_REFERENCE",
            "This merchant receipt reference was already posted.",
        )

    qualifying = (
        payload.source == ReceiptSource.WEMA_SETTLEMENT
        and payload.business_purpose
    )
    facility = (
        await _active_facility(session, merchant.id) if qualifying else None
    )
    if qualifying:
        allocation = allocate_qualifying_receipt(
            receipt_kobo=receipt_kobo,
            settlement_before_kobo=merchant.settlement_balance_kobo,
            protected_floor_kobo=merchant.pocket.protected_minimum_kobo,
            repayment_percentage=(
                facility.receipt_repayment_percentage
                if facility is not None
                else 0
            ),
            facility_outstanding_kobo=(
                facility.outstanding_kobo if facility is not None else 0
            ),
            reserve_enabled=merchant.pocket.auto_reserve_enabled,
            reserve_percentage=merchant.pocket.reserve_percentage,
            reserve_daily_remaining_kobo=(
                merchant.pocket.daily_cap_kobo
                - await _reserved_today_kobo(session, merchant.id)
            ),
            reserve_goal_remaining_kobo=(
                merchant.pocket.goal_target_kobo - merchant.pocket.balance_kobo
            ),
        )
    else:
        allocation = allocate_qualifying_receipt(
            receipt_kobo=receipt_kobo,
            settlement_before_kobo=merchant.settlement_balance_kobo,
            protected_floor_kobo=merchant.pocket.protected_minimum_kobo,
            repayment_percentage=0,
            facility_outstanding_kobo=0,
            reserve_enabled=False,
            reserve_percentage=0,
            reserve_daily_remaining_kobo=0,
            reserve_goal_remaining_kobo=0,
        )

    repayment_principal_kobo = 0
    repayment_fee_kobo = 0
    if facility is not None and allocation.repayment_kobo > 0:
        repayment_principal_kobo = min(
            allocation.repayment_kobo,
            facility.principal_outstanding_kobo,
        )
        repayment_fee_kobo = (
            allocation.repayment_kobo - repayment_principal_kobo
        )
        facility.principal_outstanding_kobo -= repayment_principal_kobo
        facility.fee_outstanding_kobo -= repayment_fee_kobo
        facility.outstanding_kobo -= allocation.repayment_kobo
        if facility.outstanding_kobo == 0:
            facility.status = transition_credit(
                CreditStatus(facility.status), CreditStatus.REPAID
            ).value

    posted_at = now_utc()
    receipt = Receipt(
        id=_new_id("rcpt"),
        reference=f"RCPT-{uuid.uuid4().hex[:8].upper()}",
        merchant=merchant,
        external_reference=payload.external_reference,
        source=payload.source.value,
        business_purpose=payload.business_purpose,
        gross_amount_kobo=receipt_kobo,
        repayment_amount_kobo=allocation.repayment_kobo,
        repayment_principal_kobo=repayment_principal_kobo,
        repayment_fee_kobo=repayment_fee_kobo,
        reserve_amount_kobo=allocation.reserve_kobo,
        net_settlement_amount_kobo=(
            receipt_kobo
            - allocation.repayment_kobo
            - allocation.reserve_kobo
        ),
        status=ReceiptStatus.POSTED.value,
        facility=facility,
        posted_at=posted_at,
    )
    merchant.settlement_balance_kobo = allocation.settlement_after_kobo
    merchant.pocket.balance_kobo += allocation.reserve_kobo
    if allocation.reserve_kobo:
        merchant.pocket.last_deposit_at = posted_at
    session.add(receipt)
    session.add(
        make_balanced_event(
            reference=f"LED-{receipt.reference}-IN",
            merchant_id=merchant.id,
            entity_type="receipt",
            entity_id=receipt.id,
            event_type=LedgerType.DEPOSIT.value,
            customer_direction="credit",
            amount_kobo=receipt_kobo,
            description="Wema account receipt posted (simulated)",
            channel=f"simulated_{payload.source.value}",
            status="posted",
            occurred_at=posted_at,
            debit_account="simulated_core_clearing",
            credit_account="merchant_settlement_liability",
        )
    )
    if allocation.repayment_kobo:
        session.add(
            make_balanced_event(
                reference=f"LED-{receipt.reference}-REPAY",
                merchant_id=merchant.id,
                entity_type="receipt",
                entity_id=receipt.id,
                event_type=LedgerType.REPAYMENT.value,
                customer_direction="debit",
                amount_kobo=allocation.repayment_kobo,
                description=f"Facility repayment from {receipt.reference}",
                channel="marketflow_authorized_sweep",
                status="posted",
                occurred_at=posted_at,
                debit_account="merchant_settlement_liability",
                credit_account="inventory_facility_receivable",
            )
        )
    if allocation.reserve_kobo:
        session.add(
            make_balanced_event(
                reference=f"LED-{receipt.reference}-RSV",
                merchant_id=merchant.id,
                entity_type="receipt",
                entity_id=receipt.id,
                event_type=LedgerType.RESERVE.value,
                customer_direction="debit",
                amount_kobo=allocation.reserve_kobo,
                description=f"Restock-pocket reserve from {receipt.reference}",
                channel="marketflow_internal",
                status="posted",
                occurred_at=posted_at,
                debit_account="merchant_settlement_liability",
                credit_account="restock_pocket_liability",
            )
        )
    await session.flush()
    return await require_receipt(session, receipt.id)


async def reverse_receipt(
    session: AsyncSession,
    receipt_id: str,
    payload: ReverseReceiptRequest,
) -> Receipt:
    receipt = await require_receipt(session, receipt_id)
    if receipt.status != ReceiptStatus.POSTED.value:
        raise DomainConflict(
            "RECEIPT_ALREADY_REVERSED",
            "This receipt has already been reversed.",
        )
    merchant = receipt.merchant
    if merchant.pocket.balance_kobo < receipt.reserve_amount_kobo:
        raise DomainConflict(
            "REVERSAL_RESERVE_FUNDS_UNAVAILABLE",
            "The allocated pocket amount is no longer available to reverse.",
        )
    projected_settlement = (
        merchant.settlement_balance_kobo
        + receipt.reserve_amount_kobo
        + receipt.repayment_amount_kobo
        - receipt.gross_amount_kobo
    )
    if projected_settlement < 0:
        raise DomainConflict(
            "REVERSAL_SETTLEMENT_DEFICIT",
            "The receipt reversal would make the settlement balance negative.",
        )

    reversed_at = now_utc()
    merchant.pocket.balance_kobo -= receipt.reserve_amount_kobo
    merchant.settlement_balance_kobo = projected_settlement
    if receipt.facility is not None and receipt.repayment_amount_kobo:
        facility = receipt.facility
        facility.principal_outstanding_kobo += receipt.repayment_principal_kobo
        facility.fee_outstanding_kobo += receipt.repayment_fee_kobo
        facility.outstanding_kobo += receipt.repayment_amount_kobo
        if facility.status == CreditStatus.REPAID.value:
            facility.status = CreditStatus.ACTIVE.value

    original_events = (
        (
            await session.execute(
                select(LedgerEvent).where(
                    LedgerEvent.entity_type == "receipt",
                    LedgerEvent.entity_id == receipt.id,
                    LedgerEvent.status == "posted",
                )
            )
        )
        .scalars()
        .all()
    )
    for event in original_events:
        event.status = "reversed"

    receipt.status = ReceiptStatus.REVERSED.value
    receipt.reversed_at = reversed_at
    receipt.reversal_reason = payload.reason
    if receipt.reserve_amount_kobo:
        session.add(
            make_balanced_event(
                reference=f"LED-{receipt.reference}-RSV-REV",
                merchant_id=merchant.id,
                entity_type="receipt_reversal",
                entity_id=receipt.id,
                event_type=LedgerType.REVERSAL.value,
                customer_direction="credit",
                amount_kobo=receipt.reserve_amount_kobo,
                description=f"Reserve reversal for {receipt.reference}",
                channel="marketflow_internal",
                status="posted",
                occurred_at=reversed_at,
                debit_account="restock_pocket_liability",
                credit_account="merchant_settlement_liability",
            )
        )
    if receipt.repayment_amount_kobo:
        session.add(
            make_balanced_event(
                reference=f"LED-{receipt.reference}-REPAY-REV",
                merchant_id=merchant.id,
                entity_type="receipt_reversal",
                entity_id=receipt.id,
                event_type=LedgerType.REVERSAL.value,
                customer_direction="credit",
                amount_kobo=receipt.repayment_amount_kobo,
                description=f"Repayment reversal for {receipt.reference}",
                channel="marketflow_internal",
                status="posted",
                occurred_at=reversed_at,
                debit_account="inventory_facility_receivable",
                credit_account="merchant_settlement_liability",
            )
        )
    session.add(
        make_balanced_event(
            reference=f"LED-{receipt.reference}-IN-REV",
            merchant_id=merchant.id,
            entity_type="receipt_reversal",
            entity_id=receipt.id,
            event_type=LedgerType.REVERSAL.value,
            customer_direction="debit",
            amount_kobo=receipt.gross_amount_kobo,
            description=f"Receipt credit reversal for {receipt.reference}",
            channel="simulated_wema_core",
            status="posted",
            occurred_at=reversed_at,
            debit_account="merchant_settlement_liability",
            credit_account="simulated_core_clearing",
        )
    )
    await session.flush()
    return await require_receipt(session, receipt.id)


async def update_pocket_settings(
    session: AsyncSession,
    merchant_id: str,
    payload: UpdatePocketSettingsRequest,
) -> Merchant:
    merchant = await require_merchant(session, merchant_id)
    merchant.pocket.auto_reserve_enabled = payload.auto_reserve_enabled
    merchant.pocket.reserve_percentage = payload.reserve_percentage
    merchant.pocket.daily_cap_kobo = kobo(payload.daily_cap)
    merchant.pocket.protected_minimum_kobo = kobo(payload.protected_minimum)
    merchant.pocket.updated_at = now_utc()
    await session.flush()
    return merchant


async def release_pocket(
    session: AsyncSession,
    merchant_id: str,
    payload: ReleasePocketRequest,
) -> Merchant:
    merchant = await require_merchant(session, merchant_id)
    amount_kobo = kobo(payload.amount)
    available_kobo = (
        merchant.pocket.balance_kobo - merchant.pocket.reserved_kobo
    )
    if amount_kobo > available_kobo:
        raise DomainConflict(
            "INSUFFICIENT_POCKET_BALANCE",
            "The release exceeds the available restock-pocket balance.",
        )
    merchant.pocket.balance_kobo -= amount_kobo
    merchant.settlement_balance_kobo += amount_kobo
    merchant.pocket.updated_at = now_utc()
    session.add(
        make_balanced_event(
            reference=f"LED-RELEASE-{uuid.uuid4().hex[:8].upper()}",
            merchant_id=merchant.id,
            entity_type="pocket",
            entity_id=merchant.id,
            event_type=LedgerType.RELEASE.value,
            customer_direction="credit",
            amount_kobo=amount_kobo,
            description=f"Pocket release: {payload.reason}",
            channel="marketflow_internal",
            status="posted",
            occurred_at=now_utc(),
            debit_account="restock_pocket_liability",
            credit_account="merchant_settlement_liability",
        )
    )
    await session.flush()
    return merchant


async def repayment_rows(
    session: AsyncSession,
    merchant_id: str,
) -> list[RepaymentRead]:
    merchant_id = (await require_merchant(session, merchant_id)).id
    receipts = (
        (
            await session.execute(
                select(Receipt)
                .where(
                    Receipt.merchant_id == merchant_id,
                    Receipt.repayment_amount_kobo > 0,
                )
                .options(selectinload(Receipt.facility))
                .order_by(Receipt.posted_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        RepaymentRead(
            id=receipt.id,
            reference=f"RPY-{receipt.reference}",
            facility_reference=(
                receipt.facility.facility_reference or "PENDING"
                if receipt.facility is not None
                else "UNKNOWN"
            ),
            amount=naira(receipt.repayment_amount_kobo),
            principal_amount=naira(receipt.repayment_principal_kobo),
            fee_amount=naira(receipt.repayment_fee_kobo),
            source=receipt.source,
            status="posted" if receipt.status == "posted" else "failed",
            occurred_at=receipt.posted_at,
        )
        for receipt in receipts
    ]


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
