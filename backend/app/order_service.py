from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import (
    CreditStatus,
    DomainConflict,
    DomainValidation,
    FundingSource,
    LedgerType,
    OrderStatus,
    transition_order,
    transition_credit,
)
from app.ledger import make_balanced_event
from app.models import Order, OrderEvent, OrderLine, TradeRecord
from app.queries import (
    require_catalogue_items,
    require_merchant,
    require_order,
    require_supplier,
)
from app.schemas import (
    CreateOrderRequest,
    DeliveryConfirmationRequest,
    DispatchOrderRequest,
    DisputeRequest,
    FundOrderRequest,
    ResolveDisputeRequest,
)
from app.views import kobo, now_utc


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex}"


def delivery_otp_for_order(order: Order) -> str:
    digest = hashlib.sha256(
        f"marketflow-demo-delivery:{order.reference}".encode("ascii")
    ).hexdigest()
    return f"{100_000 + int(digest[:12], 16) % 900_000:06d}"


def _add_order_event(
    order: Order,
    *,
    status: OrderStatus,
    label: str,
    detail: str,
    occurred_at: datetime | None = None,
) -> None:
    order.events.append(
        OrderEvent(
            id=_new_id("evt"),
            status=status.value,
            label=label,
            detail=detail,
            occurred_at=occurred_at or now_utc(),
        )
    )


def _move_order(
    order: Order,
    target: OrderStatus,
    *,
    label: str,
    detail: str,
) -> None:
    order.status = transition_order(OrderStatus(order.status), target).value
    order.updated_at = now_utc()
    _add_order_event(order, status=target, label=label, detail=detail)


async def create_order(
    session: AsyncSession,
    payload: CreateOrderRequest,
) -> Order:
    merchant = await require_merchant(session, payload.merchant_id)
    supplier = await require_supplier(session, payload.supplier_id)
    items_by_id = await require_catalogue_items(
        session, [line.sku_id for line in payload.items]
    )

    subtotal_kobo = 0
    catalogue_savings_kobo = 0
    order_lines: list[OrderLine] = []
    for requested in payload.items:
        item = items_by_id[requested.sku_id]
        if item.supplier_id != supplier.id:
            raise DomainValidation(
                "MIXED_SUPPLIER_ORDER",
                "Every item must belong to the selected approved supplier.",
            )
        if not item.approved_otc_only:
            raise DomainValidation(
                "CATALOGUE_SCOPE_VIOLATION",
                "The demo only permits approved generic/OTC stock.",
            )
        if item.stock_status == "out_of_stock":
            raise DomainConflict(
                "ITEM_OUT_OF_STOCK",
                f"{item.name} is currently out of stock.",
            )
        if not item.minimum_quantity <= requested.quantity <= item.maximum_quantity:
            raise DomainValidation(
                "QUANTITY_OUTSIDE_APPROVED_RANGE",
                (
                    f"{item.name} quantity must be between "
                    f"{item.minimum_quantity} and {item.maximum_quantity}."
                ),
            )
        line_total_kobo = item.unit_price_kobo * requested.quantity
        subtotal_kobo += line_total_kobo
        if item.previous_price_kobo is not None:
            catalogue_savings_kobo += (
                max(item.previous_price_kobo - item.unit_price_kobo, 0)
                * requested.quantity
            )
        order_lines.append(
            OrderLine(
                id=_new_id("line"),
                catalog_item=item,
                sku_snapshot=item.sku,
                name_snapshot=item.name,
                pack_size_snapshot=item.pack_size,
                quantity=requested.quantity,
                unit_price_kobo=item.unit_price_kobo,
                line_total_kobo=line_total_kobo,
            )
        )

    if subtotal_kobo < supplier.minimum_order_kobo:
        raise DomainValidation(
            "BELOW_SUPPLIER_MINIMUM",
            "The order is below the simulated supplier minimum.",
        )
    delivery_fee_kobo = (
        kobo(2_500) if payload.fulfillment_method == "cluster_delivery" else 0
    )
    group_savings_kobo = catalogue_savings_kobo
    created_at = now_utc()
    short_id = uuid.uuid4().hex[:8].upper()
    order = Order(
        id=_new_id("ord"),
        reference=f"MF-{short_id}",
        merchant=merchant,
        supplier=supplier,
        status=OrderStatus.DRAFT.value,
        fulfillment_method=payload.fulfillment_method,
        delivery_location=merchant.stall_label,
        subtotal_kobo=subtotal_kobo,
        delivery_fee_kobo=delivery_fee_kobo,
        group_savings_kobo=group_savings_kobo,
        total_kobo=subtotal_kobo + delivery_fee_kobo - group_savings_kobo,
        pocket_amount_kobo=0,
        settlement_amount_kobo=0,
        top_up_amount_kobo=0,
        funded_amount_kobo=0,
        expected_at=(
            created_at + timedelta(days=2)
            if payload.fulfillment_method == "cluster_delivery"
            else created_at + timedelta(days=1)
        ),
        created_at=created_at,
        updated_at=created_at,
        lines=order_lines,
    )
    _add_order_event(
        order,
        status=OrderStatus.DRAFT,
        label="Order created",
        detail="Approved generic/OTC stock selected from a simulated catalogue.",
        occurred_at=created_at,
    )
    session.add(order)
    await session.flush()
    return await require_order(session, order.id)


async def submit_order(session: AsyncSession, order_id: str) -> Order:
    order = await require_order(session, order_id)
    _move_order(
        order,
        OrderStatus.AWAITING_FUNDING,
        label="Invoice attached",
        detail="A simulated supplier invoice is attached and immutable.",
    )
    order.invoice_reference = f"INV-DEMO-{order.reference}"
    await session.flush()
    return await require_order(session, order.id)


async def fund_order(
    session: AsyncSession,
    order_id: str,
    payload: FundOrderRequest,
) -> Order:
    order = await require_order(session, order_id)
    transition_order(OrderStatus(order.status), OrderStatus.FUNDED)
    merchant = await require_merchant(session, order.merchant_id)
    requested_kobo = kobo(payload.pocket_amount + payload.settlement_amount)
    if requested_kobo != order.total_kobo:
        raise DomainValidation(
            "FUNDING_TOTAL_MISMATCH",
            "Pocket and settlement amounts must equal the exact order total.",
        )
    if (
        payload.funding_source == FundingSource.POCKET.value
        and payload.settlement_amount != 0
    ) or (
        payload.funding_source == FundingSource.SETTLEMENT_BALANCE.value
        and payload.pocket_amount != 0
    ):
        raise DomainValidation(
            "FUNDING_SOURCE_MISMATCH",
            "The selected source must fund the full order in this endpoint.",
        )

    pocket_kobo = kobo(payload.pocket_amount)
    settlement_kobo = kobo(payload.settlement_amount)
    if pocket_kobo > merchant.pocket.balance_kobo - merchant.pocket.reserved_kobo:
        raise DomainConflict(
            "INSUFFICIENT_POCKET_BALANCE",
            "Available restock-pocket funds are insufficient.",
        )
    if (
        merchant.settlement_balance_kobo - settlement_kobo
        < merchant.pocket.protected_minimum_kobo
    ):
        raise DomainConflict(
            "PROTECTED_BALANCE_FLOOR",
            "This payment would cross the merchant's protected balance floor.",
        )

    _move_order(
        order,
        OrderStatus.FUNDED,
        label="Funds held",
        detail="Exact order funds were moved into an internal simulated hold.",
    )
    merchant.pocket.reserved_kobo += pocket_kobo
    merchant.settlement_balance_kobo -= settlement_kobo
    order.pocket_amount_kobo = pocket_kobo
    order.settlement_amount_kobo = settlement_kobo
    order.top_up_amount_kobo = 0
    order.funded_amount_kobo = order.total_kobo
    order.funding_source = payload.funding_source
    order.funding_hold_reference = f"HOLD-DEMO-{order.reference}"
    session.add(
        make_balanced_event(
            reference=f"LED-{order.reference}-HOLD",
            merchant_id=merchant.id,
            entity_type="order",
            entity_id=order.id,
            event_type=LedgerType.ADJUSTMENT.value,
            customer_direction="debit",
            amount_kobo=order.total_kobo,
            description=f"Exact funds held for {order.reference}",
            channel="marketflow_internal_hold",
            status="posted",
            occurred_at=now_utc(),
            debit_account=(
                "restock_pocket_liability"
                if pocket_kobo
                else "merchant_settlement_liability"
            ),
            credit_account="order_funding_hold_liability",
        )
    )
    await session.flush()
    return await require_order(session, order.id)


async def dispatch_order(
    session: AsyncSession,
    order_id: str,
    payload: DispatchOrderRequest,
) -> Order:
    order = await require_order(session, order_id)
    if (
        order.funding_hold_reference is None
        or order.funded_amount_kobo != order.total_kobo
    ):
        raise DomainConflict(
            "FUNDING_HOLD_EVIDENCE_MISSING",
            "Dispatch requires exact held-funds evidence.",
        )
    _move_order(
        order,
        OrderStatus.DISPATCHED,
        label="Order dispatched",
        detail="The simulated supplier facility marked the order dispatched.",
    )
    order.dispatch_reference = f"DSP-DEMO-{order.reference}"
    order.expected_at = payload.expected_at or (now_utc() + timedelta(days=1))
    otp = delivery_otp_for_order(order)
    order.delivery_otp_hash = hashlib.sha256(otp.encode("ascii")).hexdigest()
    await session.flush()
    return await require_order(session, order.id)


async def confirm_delivery(
    session: AsyncSession,
    order_id: str,
    payload: DeliveryConfirmationRequest,
) -> Order:
    order = await require_order(session, order_id)
    supplied_hash = hashlib.sha256(payload.otp.encode("ascii")).hexdigest()
    if order.delivery_otp_hash is None or supplied_hash != order.delivery_otp_hash:
        raise DomainValidation(
            "DELIVERY_OTP_INVALID",
            "The six-digit demo delivery code is invalid.",
        )
    confirmed_at = now_utc()
    _move_order(
        order,
        OrderStatus.DELIVERED,
        label="Delivery confirmed",
        detail="Merchant confirmation matched the simulated delivery OTP.",
    )
    order.delivery_confirmed_at = confirmed_at
    await session.flush()
    return await require_order(session, order.id)


async def verify_order(session: AsyncSession, order_id: str) -> TradeRecord:
    order = await require_order(session, order_id)
    merchant = await require_merchant(session, order.merchant_id)
    pre_settlement_evidence = {
        "invoice": bool(order.invoice_reference),
        "funding_hold": bool(
            order.funding_hold_reference
            and order.funded_amount_kobo == order.total_kobo
        ),
        "delivery": bool(order.dispatch_reference and order.delivery_confirmed_at),
    }
    missing = [
        name for name, exists in pre_settlement_evidence.items() if not exists
    ]
    if missing:
        raise DomainConflict(
            "VERIFICATION_EVIDENCE_INCOMPLETE",
            f"Verification evidence missing: {', '.join(missing)}.",
        )
    settlement_at = now_utc()
    order.settlement_reference = f"NIP-DEMO-{order.reference}"
    if order.pocket_amount_kobo:
        if (
            merchant.pocket.reserved_kobo < order.pocket_amount_kobo
            or merchant.pocket.balance_kobo < order.pocket_amount_kobo
        ):
            raise DomainConflict(
                "POCKET_HOLD_INCONSISTENT",
                "The held pocket contribution cannot be settled.",
            )
        merchant.pocket.reserved_kobo -= order.pocket_amount_kobo
        merchant.pocket.balance_kobo -= order.pocket_amount_kobo
    session.add(
        make_balanced_event(
            reference=f"LED-{order.reference}-SETTLE",
            merchant_id=order.merchant_id,
            entity_type="order",
            entity_id=order.id,
            event_type=LedgerType.ORDER_PAYMENT.value,
            customer_direction="debit",
            amount_kobo=order.total_kobo,
            description=f"Supplier settlement for delivered order {order.reference}",
            channel="simulated_nip",
            status="posted",
            occurred_at=settlement_at,
            debit_account="order_funding_hold_liability",
            credit_account="simulated_supplier_payable",
        )
    )
    if order.credit_offer is not None:
        offer = order.credit_offer
        session.add(
            make_balanced_event(
                reference=f"LED-{order.reference}-FACILITY-ACTIVATE",
                merchant_id=order.merchant_id,
                entity_type="credit_facility",
                entity_id=offer.id,
                event_type=LedgerType.ADJUSTMENT.value,
                customer_direction="debit",
                amount_kobo=offer.principal_kobo,
                description=(
                    f"Facility receivable activated after delivery for "
                    f"{order.reference}"
                ),
                channel="simulated_wema_lending",
                status="posted",
                occurred_at=settlement_at,
                debit_account="inventory_facility_receivable",
                credit_account="inventory_facility_commitment",
            )
        )
        offer.status = transition_credit(
            CreditStatus(offer.status), CreditStatus.ACTIVE
        ).value
        offer.supplier_paid_at = settlement_at
    _move_order(
        order,
        OrderStatus.VERIFIED,
        label="Trade record verified",
        detail="Invoice, settlement and delivery evidence are all present.",
    )
    record = TradeRecord(
        id=_new_id("trade"),
        order=order,
        invoice_reference=order.invoice_reference or "",
        settlement_reference=order.settlement_reference or "",
        delivery_reference=order.dispatch_reference or "",
        verified_at=now_utc(),
    )
    session.add(record)
    await session.flush()
    return record


async def cancel_order(session: AsyncSession, order_id: str) -> Order:
    order = await require_order(session, order_id)
    current = OrderStatus(order.status)
    if current == OrderStatus.REFUND_PENDING:
        merchant = await require_merchant(session, order.merchant_id)
        released_at = now_utc()
        if order.pocket_amount_kobo:
            if merchant.pocket.reserved_kobo < order.pocket_amount_kobo:
                raise DomainConflict(
                    "POCKET_HOLD_INCONSISTENT",
                    "The pocket hold cannot be released automatically.",
                )
            merchant.pocket.reserved_kobo -= order.pocket_amount_kobo
            session.add(
                make_balanced_event(
                    reference=f"LED-{order.reference}-HOLD-RELEASE-POCKET",
                    merchant_id=merchant.id,
                    entity_type="order",
                    entity_id=order.id,
                    event_type=LedgerType.RELEASE.value,
                    customer_direction="credit",
                    amount_kobo=order.pocket_amount_kobo,
                    description=f"Pocket hold released for {order.reference}",
                    channel="marketflow_internal_hold",
                    status="posted",
                    occurred_at=released_at,
                    debit_account="order_funding_hold_liability",
                    credit_account="restock_pocket_liability",
                )
            )
        if order.settlement_amount_kobo:
            merchant.settlement_balance_kobo += order.settlement_amount_kobo
            session.add(
                make_balanced_event(
                    reference=f"LED-{order.reference}-HOLD-RELEASE-SETTLEMENT",
                    merchant_id=merchant.id,
                    entity_type="order",
                    entity_id=order.id,
                    event_type=LedgerType.RELEASE.value,
                    customer_direction="credit",
                    amount_kobo=order.settlement_amount_kobo,
                    description=f"Settlement hold released for {order.reference}",
                    channel="marketflow_internal_hold",
                    status="posted",
                    occurred_at=released_at,
                    debit_account="order_funding_hold_liability",
                    credit_account="merchant_settlement_liability",
                )
            )
        order.funded_amount_kobo = 0
        order.funding_hold_reference = None
    _move_order(
        order,
        OrderStatus.CANCELLED,
        label="Order cancelled",
        detail="The order was cancelled within the permitted state.",
    )
    await session.flush()
    return await require_order(session, order.id)


async def request_refund(session: AsyncSession, order_id: str) -> Order:
    order = await require_order(session, order_id)
    if order.credit_offer is not None:
        raise DomainConflict(
            "CREDIT_CANCELLATION_REQUIRES_REVIEW",
            "An accepted facility hold requires a human cancellation review.",
        )
    _move_order(
        order,
        OrderStatus.REFUND_PENDING,
        label="Refund pending",
        detail="A simulated settlement refund is awaiting reconciliation.",
    )
    await session.flush()
    return await require_order(session, order.id)


async def dispute_order(
    session: AsyncSession,
    order_id: str,
    payload: DisputeRequest,
) -> Order:
    order = await require_order(session, order_id)
    _move_order(
        order,
        OrderStatus.DISPUTED,
        label="Delivery disputed",
        detail=payload.reason,
    )
    await session.flush()
    return await require_order(session, order.id)


async def resolve_order(
    session: AsyncSession,
    order_id: str,
    payload: ResolveDisputeRequest,
) -> Order:
    order = await require_order(session, order_id)
    _move_order(
        order,
        OrderStatus.RESOLVED,
        label="Dispute resolved",
        detail=payload.resolution,
    )
    await session.flush()
    return await require_order(session, order.id)
