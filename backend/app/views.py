from __future__ import annotations

from datetime import datetime, timezone

from app.domain import CreditStatus, OrderStatus, ReceiptSource, ReceiptStatus
from app.models import (
    CatalogItem,
    CreditOffer,
    LedgerEvent,
    Merchant,
    Order,
    Receipt,
    RestockPocket,
    Supplier,
    TradeRecord,
)
from app.schemas import (
    AutoReserveSettings,
    CatalogueItemRead,
    CreditOfferRead,
    DemoMetadata,
    MerchantProfile,
    MoneyBreakdown,
    OrderFunding,
    OrderLineRead,
    OrderRead,
    PocketGoal,
    PocketRead,
    ReceiptAllocationRead,
    ReceiptRead,
    SupplierSummary,
    TimelineEvent,
    TradeRecordRead,
    TransactionRead,
)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def demo_meta(source: str | None = None) -> DemoMetadata:
    return DemoMetadata(generated_at=now_utc(), source=source)


def naira(kobo: int) -> int | float:
    if kobo % 100 == 0:
        return kobo // 100
    return round(kobo / 100, 2)


def kobo(naira_amount: int) -> int:
    return naira_amount * 100


def merchant_to_profile(merchant: Merchant) -> MerchantProfile:
    return MerchantProfile(
        id=merchant.id,
        first_name=merchant.first_name,
        business_name=merchant.business_name,
        market_name=merchant.market_name,
        stall_label=merchant.stall_label,
        phone_masked=merchant.phone_masked,
        business_type=merchant.business_type,
        kyc_tier=merchant.kyc_tier,
        kyc_status=merchant.kyc_status,
        language=merchant.language,
        last_login_at=merchant.last_login_at,
        meta=demo_meta("simulated_bankpass_profile"),
    )


def supplier_to_summary(supplier: Supplier) -> SupplierSummary:
    return SupplierSummary(
        id=supplier.id,
        name=supplier.name,
        fulfillment_label=supplier.fulfillment_label,
        minimum_order=naira(supplier.minimum_order_kobo),
    )


def item_to_read(item: CatalogItem) -> CatalogueItemRead:
    return CatalogueItemRead(
        id=item.id,
        sku=item.sku,
        name=item.name,
        category=item.category,
        pack_size=item.pack_size,
        unit_price=naira(item.unit_price_kobo),
        previous_price=(
            naira(item.previous_price_kobo)
            if item.previous_price_kobo is not None
            else None
        ),
        minimum_quantity=item.minimum_quantity,
        maximum_quantity=item.maximum_quantity,
        stock_status=item.stock_status,
        supplier_id=item.supplier_id,
        supplier_name=item.supplier.name,
        price_valid_until=item.price_valid_until,
    )


def order_to_read(order: Order) -> OrderRead:
    events = sorted(order.events, key=lambda event: as_utc(event.occurred_at))
    return OrderRead(
        id=order.id,
        reference=order.reference,
        status=OrderStatus(order.status),
        created_at=as_utc(order.created_at),
        expected_at=(
            as_utc(order.expected_at) if order.expected_at is not None else None
        ),
        supplier_id=order.supplier_id,
        supplier_name=order.supplier.name,
        delivery_location=order.delivery_location,
        items=[
            OrderLineRead(
                sku_id=line.catalog_item_id,
                sku=line.sku_snapshot,
                name=line.name_snapshot,
                pack_size=line.pack_size_snapshot,
                quantity=line.quantity,
                unit_price=naira(line.unit_price_kobo),
                line_total=naira(line.line_total_kobo),
            )
            for line in order.lines
        ],
        totals=MoneyBreakdown(
            subtotal=naira(order.subtotal_kobo),
            delivery_fee=naira(order.delivery_fee_kobo),
            group_savings=naira(order.group_savings_kobo),
            total=naira(order.total_kobo),
        ),
        funding=OrderFunding(
            pocket_amount=naira(order.pocket_amount_kobo),
            settlement_amount=naira(order.settlement_amount_kobo),
            top_up_amount=naira(order.top_up_amount_kobo),
            shortfall=naira(max(order.total_kobo - order.funded_amount_kobo, 0)),
        ),
        timeline=[
            TimelineEvent(
                id=event.id,
                status=OrderStatus(event.status),
                label=event.label,
                detail=event.detail,
                occurred_at=as_utc(event.occurred_at),
                current=event.status == order.status,
            )
            for event in events
        ],
        delivery_otp_available=(
            order.status == OrderStatus.DISPATCHED.value
            and order.delivery_otp_hash is not None
        ),
        trade_record=(
            trade_record_to_read(order.trade_record)
            if order.trade_record is not None
            else None
        ),
        meta=demo_meta("marketflow_order_ledger"),
    )


def pocket_to_read(pocket: RestockPocket) -> PocketRead:
    return PocketRead(
        balance=naira(pocket.balance_kobo),
        reserved=naira(pocket.reserved_kobo),
        available=naira(max(pocket.balance_kobo - pocket.reserved_kobo, 0)),
        protected_minimum=naira(pocket.protected_minimum_kobo),
        deposit_alias=pocket.deposit_alias,
        auto_reserve=AutoReserveSettings(
            enabled=pocket.auto_reserve_enabled,
            percentage=pocket.reserve_percentage,
            daily_cap=naira(pocket.daily_cap_kobo),
        ),
        goal=PocketGoal(
            label=pocket.goal_label,
            current_amount=naira(pocket.balance_kobo),
            target_amount=naira(pocket.goal_target_kobo),
            target_date=pocket.goal_target_date,
        ),
        last_deposit_at=pocket.last_deposit_at,
        meta=demo_meta("marketflow_internal_pocket"),
    )


def ledger_to_transaction(event: LedgerEvent) -> TransactionRead:
    return TransactionRead(
        id=event.id,
        reference=event.reference,
        type=event.event_type,
        direction=event.direction,
        amount=naira(event.amount_kobo),
        description=event.description,
        channel=event.channel,
        status=event.status,
        occurred_at=event.occurred_at,
    )


def credit_offer_to_read(
    offer: CreditOffer,
    *,
    include_supplier_payment: bool = False,
) -> CreditOfferRead:
    return CreditOfferRead(
        id=offer.id,
        reference=offer.reference,
        facility_reference=offer.facility_reference,
        merchant_id=offer.merchant_id,
        order_id=offer.order_id,
        supplier_id=offer.order.supplier_id,
        supplier_name=offer.order.supplier.name,
        order_total=naira(offer.order.total_kobo),
        pocket_contribution=naira(
            max(0, offer.order.total_kobo - offer.principal_kobo)
        ),
        status=CreditStatus(offer.status),
        principal=naira(offer.principal_kobo),
        fee=naira(offer.fee_kobo),
        total_repayment=naira(offer.total_repayment_kobo),
        outstanding=naira(offer.outstanding_kobo),
        receipt_repayment_percentage=offer.receipt_repayment_percentage,
        maximum_term_days=offer.maximum_term_days,
        valid_until=offer.valid_until,
        accepted_at=offer.accepted_at,
        terms_accepted_at=offer.terms_accepted_at,
        repayment_mandate_reference=offer.repayment_mandate_reference,
        repayment_mandate_accepted_at=offer.repayment_mandate_accepted_at,
        supplier_paid_at=offer.supplier_paid_at,
        fee_rate_percent=2.5,
        effective_annual_rate_percent=round(
            2.5 * 365 / offer.maximum_term_days, 2
        ),
        effective_annual_rate=(
            f"{2.5 * 365 / offer.maximum_term_days:.2f}% simple annualized"
        ),
        pricing_basis=(
            "Demo simple annualized rate from a 2.5% fixed fee over the "
            "maximum term; not a live Wema quote."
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
        supplier_payment=(
            demo_meta("simulated_nip_supplier_direct")
            if include_supplier_payment and offer.supplier_paid_at is not None
            else None
        ),
        meta=demo_meta("simulated_wema_lending"),
    )


def receipt_to_read(receipt: Receipt) -> ReceiptRead:
    return ReceiptRead(
        id=receipt.id,
        reference=receipt.reference,
        merchant_id=receipt.merchant_id,
        external_reference=receipt.external_reference,
        amount=naira(receipt.gross_amount_kobo),
        source=ReceiptSource(receipt.source),
        business_purpose=receipt.business_purpose,
        qualifying=(
            receipt.source == ReceiptSource.WEMA_SETTLEMENT.value
            and receipt.business_purpose
        ),
        status=ReceiptStatus(receipt.status),
        allocation=ReceiptAllocationRead(
            repayment=naira(receipt.repayment_amount_kobo),
            reserve=naira(receipt.reserve_amount_kobo),
            settlement_net=naira(receipt.net_settlement_amount_kobo),
        ),
        facility_reference=(
            receipt.facility.facility_reference
            if receipt.facility is not None
            else None
        ),
        posted_at=receipt.posted_at,
        reversed_at=receipt.reversed_at,
        reversal_reason=receipt.reversal_reason,
        meta=demo_meta("simulated_wema_core_receipt"),
    )


def trade_record_to_read(record: TradeRecord) -> TradeRecordRead:
    return TradeRecordRead(
        id=record.id,
        order_id=record.order_id,
        invoice_reference=record.invoice_reference,
        settlement_reference=record.settlement_reference,
        delivery_reference=record.delivery_reference,
        verified_at=record.verified_at,
        evidence=["invoice", "settlement", "delivery"],
        meta=demo_meta("marketflow_verified_trade"),
    )
