from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import LedgerType, OrderStatus, ReceiptSource, ReceiptStatus
from app.ledger import make_balanced_event
from app.models import (
    CatalogItem,
    DemoAgent,
    LedgerEvent,
    Merchant,
    OpenBankingConsent,
    OperationsAlert,
    Order,
    OrderEvent,
    OrderLine,
    Receipt,
    RestockPocket,
    Supplier,
    TradeRecord,
)


DEMO_MERCHANT_ID = "mer_amara"
DEMO_SUPPLIER_ID = "sup_bridgecare_demo"


def _kobo(naira: int) -> int:
    return naira * 100


def _otp_hash(otp: str) -> str:
    return hashlib.sha256(otp.encode("utf-8")).hexdigest()


def _id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex}"


def _initial_open_banking_consent(
    merchant: Merchant,
    *,
    created_at: datetime,
) -> OpenBankingConsent:
    return OpenBankingConsent(
        id=f"obc_{merchant.id}",
        merchant=merchant,
        consent_type="EXTERNAL_DATA_READ",
        purpose="affordability_read_only",
        status="not_requested",
        version=0,
        synthetic_monthly_external_debt_kobo=_kobo(8_000),
        created_at=created_at,
        updated_at=created_at,
    )


async def seed_database(session: AsyncSession) -> None:
    existing_merchant = (
        await session.execute(select(Merchant).limit(1))
    ).scalar_one_or_none()
    if existing_merchant is not None:
        consent_exists = (
            await session.execute(
                select(OpenBankingConsent.id).where(
                    OpenBankingConsent.merchant_id == existing_merchant.id,
                    OpenBankingConsent.consent_type == "EXTERNAL_DATA_READ",
                )
            )
        ).scalar_one_or_none()
        if consent_exists is None:
            session.add(
                _initial_open_banking_consent(
                    existing_merchant,
                    created_at=datetime.now(timezone.utc),
                )
            )
            await session.flush()
        return

    now = datetime.now(timezone.utc)

    merchant = Merchant(
        id=DEMO_MERCHANT_ID,
        first_name="Amina",
        business_name="Amina Community Medicines Demo",
        market_name="Oyingbo Medicines Cluster",
        stall_label="PPMV Stall C-14",
        phone_masked="+234 80* *** 1842",
        business_type="Fictional licensed PPMV / community pharmacy",
        kyc_tier=2,
        kyc_status="verified",
        language="English",
        last_login_at=now - timedelta(minutes=18),
        settlement_balance_kobo=_kobo(366_650),
        created_at=now - timedelta(days=150),
    )
    pocket = RestockPocket(
        merchant=merchant,
        balance_kobo=_kobo(62_750),
        reserved_kobo=0,
        protected_minimum_kobo=_kobo(25_000),
        auto_reserve_enabled=True,
        reserve_percentage=5,
        daily_cap_kobo=_kobo(20_000),
        goal_label="Next essential medicines restock",
        goal_target_kobo=_kobo(120_000),
        goal_target_date=(now + timedelta(days=24)).date(),
        deposit_alias="MF-AMARA-PPMV",
        last_deposit_at=now - timedelta(days=4),
        updated_at=now,
    )

    supplier = Supplier(
        id=DEMO_SUPPLIER_ID,
        name="BridgeCare Essential Medicines Demo",
        facility_label="Simulated SCIDaR channel-partner pathway",
        fulfillment_label="Cluster delivery in 1-2 demo days",
        minimum_order_kobo=_kobo(15_000),
        status="healthy",
        is_simulated=True,
        created_at=now - timedelta(days=180),
    )
    open_banking_consent = _initial_open_banking_consent(
        merchant,
        created_at=now,
    )

    catalogue = [
        CatalogItem(
            id="sku_para_500",
            sku="OTC-PARA-500-DEMO",
            name="Paracetamol 500 mg tablets",
            category="Generic OTC",
            pack_size="10 x 10 tablet blisters",
            unit_price_kobo=_kobo(4_200),
            previous_price_kobo=_kobo(4_500),
            minimum_quantity=1,
            maximum_quantity=20,
            stock_status="in_stock",
            price_valid_until=(now + timedelta(days=30)).date(),
            approved_otc_only=True,
            supplier=supplier,
        ),
        CatalogItem(
            id="sku_ors_100",
            sku="OTC-ORS-100-DEMO",
            name="Oral rehydration salts",
            category="Generic OTC",
            pack_size="Carton of 100 sachets",
            unit_price_kobo=_kobo(8_500),
            previous_price_kobo=_kobo(8_900),
            minimum_quantity=1,
            maximum_quantity=10,
            stock_status="in_stock",
            price_valid_until=(now + timedelta(days=30)).date(),
            approved_otc_only=True,
            supplier=supplier,
        ),
        CatalogItem(
            id="sku_vitc_100",
            sku="OTC-VITC-100-DEMO",
            name="Vitamin C 100 mg tablets",
            category="Generic OTC",
            pack_size="10 x 10 tablet blisters",
            unit_price_kobo=_kobo(3_900),
            previous_price_kobo=None,
            minimum_quantity=1,
            maximum_quantity=20,
            stock_status="low_stock",
            price_valid_until=(now + timedelta(days=21)).date(),
            approved_otc_only=True,
            supplier=supplier,
        ),
        CatalogItem(
            id="sku_cotton_12",
            sku="OTC-COTTON-12-DEMO",
            name="Absorbent cotton wool BP",
            category="First aid essentials",
            pack_size="12 x 100 g packs",
            unit_price_kobo=_kobo(8_000),
            previous_price_kobo=_kobo(8_300),
            minimum_quantity=1,
            maximum_quantity=12,
            stock_status="in_stock",
            price_valid_until=(now + timedelta(days=30)).date(),
            approved_otc_only=True,
            supplier=supplier,
        ),
        CatalogItem(
            id="sku_sanitizer_12",
            sku="OTC-SAN-500-DEMO",
            name="Alcohol hand sanitiser",
            category="Hygiene essentials",
            pack_size="12 x 500 ml bottles",
            unit_price_kobo=_kobo(18_000),
            previous_price_kobo=_kobo(18_800),
            minimum_quantity=1,
            maximum_quantity=8,
            stock_status="in_stock",
            price_valid_until=(now + timedelta(days=30)).date(),
            approved_otc_only=True,
            supplier=supplier,
        ),
        CatalogItem(
            id="sku_thermo_10",
            sku="OTC-THERMO-10-DEMO",
            name="Digital thermometers",
            category="Health devices",
            pack_size="Pack of 10",
            unit_price_kobo=_kobo(22_000),
            previous_price_kobo=None,
            minimum_quantity=1,
            maximum_quantity=6,
            stock_status="in_stock",
            price_valid_until=(now + timedelta(days=30)).date(),
            approved_otc_only=True,
            supplier=supplier,
        ),
    ]

    merchant.orders.extend(
        [
            _verified_order(
                merchant=merchant,
                supplier=supplier,
                item=catalogue[2],
                order_id="ord_verified_00a",
                reference="MF-240598",
                quantity=10,
                delivery_fee_naira=3_000,
                savings_naira=0,
                created_at=now - timedelta(days=82),
            ),
            _verified_order(
                merchant=merchant,
                supplier=supplier,
                item=catalogue[3],
                order_id="ord_verified_00b",
                reference="MF-240599",
                quantity=5,
                delivery_fee_naira=3_000,
                savings_naira=0,
                created_at=now - timedelta(days=70),
            ),
            _verified_order(
                merchant=merchant,
                supplier=supplier,
                item=catalogue[0],
                order_id="ord_verified_00c",
                reference="MF-240600",
                quantity=8,
                delivery_fee_naira=3_000,
                savings_naira=0,
                created_at=now - timedelta(days=60),
            ),
            _verified_order(
                merchant=merchant,
                supplier=supplier,
                item=catalogue[0],
                order_id="ord_verified_01",
                reference="MF-240601",
                quantity=10,
                delivery_fee_naira=3_000,
                savings_naira=0,
                created_at=now - timedelta(days=52),
            ),
            _verified_order(
                merchant=merchant,
                supplier=supplier,
                item=catalogue[1],
                order_id="ord_verified_02",
                reference="MF-240602",
                quantity=4,
                delivery_fee_naira=3_000,
                savings_naira=0,
                created_at=now - timedelta(days=34),
            ),
            _verified_order(
                merchant=merchant,
                supplier=supplier,
                item=catalogue[4],
                order_id="ord_verified_03",
                reference="MF-240603",
                quantity=3,
                delivery_fee_naira=3_000,
                savings_naira=5_000,
                created_at=now - timedelta(days=18),
            ),
            _awaiting_order(
                merchant=merchant,
                supplier=supplier,
                items=((catalogue[0], 3), (catalogue[1], 2), (catalogue[3], 1)),
                now=now,
            ),
        ]
    )

    receipt_specs = [
        ("rcpt_seed_00a", "CORE-DEMO-0098", 80_000, 4_000, 88),
        ("rcpt_seed_00b", "CORE-DEMO-0099", 110_000, 5_500, 76),
        ("rcpt_seed_00c", "CORE-DEMO-0100", 90_000, 4_500, 64),
        ("rcpt_seed_01", "CORE-DEMO-0001", 120_000, 6_000, 48),
        ("rcpt_seed_02", "CORE-DEMO-0002", 95_000, 4_750, 29),
        ("rcpt_seed_03", "CORE-DEMO-0003", 160_000, 8_000, 4),
    ]
    receipts: list[Receipt] = []
    ledger_events: list[LedgerEvent] = []
    for receipt_id, external_ref, gross, reserved, days_ago in receipt_specs:
        occurred_at = now - timedelta(days=days_ago)
        receipt = Receipt(
            id=receipt_id,
            reference=f"RCPT-{external_ref[-4:]}",
            merchant=merchant,
            external_reference=external_ref,
            source=ReceiptSource.WEMA_SETTLEMENT.value,
            business_purpose=True,
            gross_amount_kobo=_kobo(gross),
            repayment_amount_kobo=0,
            repayment_principal_kobo=0,
            repayment_fee_kobo=0,
            reserve_amount_kobo=_kobo(reserved),
            net_settlement_amount_kobo=_kobo(gross - reserved),
            status=ReceiptStatus.POSTED.value,
            posted_at=occurred_at,
        )
        receipts.append(receipt)
        ledger_events.extend(
            [
                make_balanced_event(
                    reference=f"LED-{external_ref}-IN",
                    merchant_id=merchant.id,
                    entity_type="receipt",
                    entity_id=receipt_id,
                    event_type=LedgerType.DEPOSIT.value,
                    customer_direction="credit",
                    amount_kobo=_kobo(gross),
                    description="Qualifying Wema business receipt (simulated)",
                    channel="simulated_wema_core",
                    status="posted",
                    occurred_at=occurred_at,
                    debit_account="simulated_core_clearing",
                    credit_account="merchant_settlement_liability",
                ),
                make_balanced_event(
                    reference=f"LED-{external_ref}-RSV",
                    merchant_id=merchant.id,
                    entity_type="receipt",
                    entity_id=receipt_id,
                    event_type=LedgerType.RESERVE.value,
                    customer_direction="debit",
                    amount_kobo=_kobo(reserved),
                    description="Automatic restock-pocket reserve",
                    channel="marketflow_internal",
                    status="posted",
                    occurred_at=occurred_at,
                    debit_account="merchant_settlement_liability",
                    credit_account="restock_pocket_liability",
                ),
            ]
        )

    ledger_events.append(
        make_balanced_event(
            reference="LED-POCKET-OPENING-DEMO",
            merchant_id=merchant.id,
            entity_type="pocket",
            entity_id=merchant.id,
            event_type=LedgerType.ADJUSTMENT.value,
            customer_direction="credit",
            amount_kobo=_kobo(30_000),
            description="Seeded opening restock-pocket balance",
            channel="demo_seed",
            status="posted",
            occurred_at=now - timedelta(days=60),
            debit_account="simulated_core_clearing",
            credit_account="restock_pocket_liability",
        )
    )
    for order in merchant.orders[:6]:
        ledger_events.extend(
            [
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
                    occurred_at=order.created_at + timedelta(hours=2),
                    debit_account="merchant_settlement_liability",
                    credit_account="order_funding_hold_liability",
                ),
                make_balanced_event(
                    reference=f"LED-{order.reference}-SETTLE",
                    merchant_id=merchant.id,
                    entity_type="order",
                    entity_id=order.id,
                    event_type=LedgerType.ORDER_PAYMENT.value,
                    customer_direction="debit",
                    amount_kobo=order.total_kobo,
                    description=f"Supplier settlement for {order.reference}",
                    channel="simulated_nip",
                    status="posted",
                    occurred_at=order.created_at + timedelta(hours=40),
                    debit_account="order_funding_hold_liability",
                    credit_account="simulated_supplier_payable",
                ),
            ]
        )

    agents = [
        DemoAgent(
            id="agt_oyingbo_01",
            name="Oyingbo Wema Agent 01",
            location="Registered demo point, Oyingbo Cluster",
            status="online",
            last_seen_at=now - timedelta(minutes=3),
            cash_in_today_kobo=_kobo(82_000),
            unresolved_count=0,
        ),
        DemoAgent(
            id="agt_oyingbo_02",
            name="Oyingbo Wema Agent 02",
            location="Registered demo point, Market Gate",
            status="degraded",
            last_seen_at=now - timedelta(minutes=27),
            cash_in_today_kobo=_kobo(45_000),
            unresolved_count=1,
        ),
    ]
    alerts = [
        OperationsAlert(
            id="alert_dispatch_01",
            severity="info",
            title="Restock order awaiting funding",
            detail=(
                "A fictional PPMV restock order is ready for a pocket payment "
                "or an explainable supplier-paid offer."
            ),
            entity_label="MF-240604",
            created_at=now - timedelta(hours=5),
            status="open",
            owner=None,
        ),
        OperationsAlert(
            id="alert_sync_01",
            severity="warning",
            title="Agent sync recovered",
            detail="A simulated device sync delay was reconciled automatically.",
            entity_label="Oyingbo Wema Agent 02",
            created_at=now - timedelta(days=1),
            status="resolved",
            owner="Demo Ops",
        ),
    ]

    session.add_all(
        [
            merchant,
            open_banking_consent,
            supplier,
            *catalogue,
            *receipts,
            *ledger_events,
            *agents,
            *alerts,
        ]
    )
    await session.flush()


def _verified_order(
    *,
    merchant: Merchant,
    supplier: Supplier,
    item: CatalogItem,
    order_id: str,
    reference: str,
    quantity: int,
    delivery_fee_naira: int,
    savings_naira: int,
    created_at: datetime,
) -> Order:
    subtotal_kobo = item.unit_price_kobo * quantity
    total_kobo = subtotal_kobo + _kobo(delivery_fee_naira - savings_naira)
    delivered_at = created_at + timedelta(days=2)
    order = Order(
        id=order_id,
        reference=reference,
        merchant=merchant,
        supplier=supplier,
        status=OrderStatus.VERIFIED.value,
        fulfillment_method="cluster_delivery",
        delivery_location=merchant.stall_label,
        subtotal_kobo=subtotal_kobo,
        delivery_fee_kobo=_kobo(delivery_fee_naira),
        group_savings_kobo=_kobo(savings_naira),
        total_kobo=total_kobo,
        pocket_amount_kobo=0,
        settlement_amount_kobo=total_kobo,
        top_up_amount_kobo=0,
        funded_amount_kobo=total_kobo,
        funding_source="settlement_balance",
        funding_hold_reference=f"HOLD-DEMO-{reference}",
        invoice_reference=f"INV-{reference}",
        settlement_reference=f"NIP-DEMO-{reference}",
        dispatch_reference=f"DSP-DEMO-{reference}",
        delivery_otp_hash=_otp_hash("000000"),
        delivery_confirmed_at=delivered_at,
        expected_at=delivered_at,
        created_at=created_at,
        updated_at=delivered_at,
    )
    order.lines.append(
        OrderLine(
            id=_id("line"),
            catalog_item=item,
            sku_snapshot=item.sku,
            name_snapshot=item.name,
            pack_size_snapshot=item.pack_size,
            quantity=quantity,
            unit_price_kobo=item.unit_price_kobo,
            line_total_kobo=subtotal_kobo,
        )
    )
    statuses = [
        OrderStatus.DRAFT,
        OrderStatus.AWAITING_FUNDING,
        OrderStatus.FUNDED,
        OrderStatus.DISPATCHED,
        OrderStatus.DELIVERED,
        OrderStatus.VERIFIED,
    ]
    labels = {
        OrderStatus.DRAFT: "Order created",
        OrderStatus.AWAITING_FUNDING: "Invoice attached",
        OrderStatus.FUNDED: "Funds held",
        OrderStatus.DISPATCHED: "Order dispatched",
        OrderStatus.DELIVERED: "Delivery confirmed",
        OrderStatus.VERIFIED: "Trade record verified",
    }
    for index, status in enumerate(statuses):
        order.events.append(
            OrderEvent(
                id=_id("evt"),
                status=status.value,
                label=labels[status],
                detail=f"{labels[status]} through a simulated adapter.",
                occurred_at=created_at + timedelta(hours=index * 8),
            )
        )
    order.trade_record = TradeRecord(
        id=_id("trade"),
        invoice_reference=order.invoice_reference,
        settlement_reference=order.settlement_reference,
        delivery_reference=order.dispatch_reference,
        verified_at=delivered_at,
    )
    return order


def _awaiting_order(
    *,
    merchant: Merchant,
    supplier: Supplier,
    items: tuple[tuple[CatalogItem, int], ...],
    now: datetime,
) -> Order:
    subtotal_kobo = sum(item.unit_price_kobo * quantity for item, quantity in items)
    delivery_fee_kobo = _kobo(2_500)
    group_savings_kobo = _kobo(1_000)
    order = Order(
        id="ord_active_01",
        reference="MF-240604",
        merchant=merchant,
        supplier=supplier,
        status=OrderStatus.AWAITING_FUNDING.value,
        fulfillment_method="cluster_delivery",
        delivery_location=merchant.stall_label,
        subtotal_kobo=subtotal_kobo,
        delivery_fee_kobo=delivery_fee_kobo,
        group_savings_kobo=group_savings_kobo,
        total_kobo=subtotal_kobo + delivery_fee_kobo - group_savings_kobo,
        pocket_amount_kobo=0,
        settlement_amount_kobo=0,
        top_up_amount_kobo=0,
        funded_amount_kobo=0,
        invoice_reference="INV-MF-240604",
        expected_at=now + timedelta(days=2),
        created_at=now - timedelta(hours=5),
        updated_at=now - timedelta(hours=5),
    )
    for item, quantity in items:
        order.lines.append(
            OrderLine(
                id=_id("line"),
                catalog_item=item,
                sku_snapshot=item.sku,
                name_snapshot=item.name,
                pack_size_snapshot=item.pack_size,
                quantity=quantity,
                unit_price_kobo=item.unit_price_kobo,
                line_total_kobo=item.unit_price_kobo * quantity,
            )
        )
    order.events.extend(
        [
            OrderEvent(
                id=_id("evt"),
                status=OrderStatus.DRAFT.value,
                label="Order created",
                detail="Approved generic/OTC stock selected.",
                occurred_at=order.created_at,
            ),
            OrderEvent(
                id=_id("evt"),
                status=OrderStatus.AWAITING_FUNDING.value,
                label="Invoice attached",
                detail="Simulated supplier invoice is ready for funding.",
                occurred_at=order.created_at + timedelta(minutes=2),
            ),
        ]
    )
    return order
