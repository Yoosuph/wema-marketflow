from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain import CreditStatus, LedgerType, OrderStatus, ReceiptStatus
from app.finance_service import evaluate_eligibility, repayment_rows
from app.ledger import assert_event_balanced
from app.models import (
    CatalogItem,
    DemoAgent,
    LedgerEvent,
    Merchant,
    OperationsAlert,
    Order,
    Receipt,
    Supplier,
)
from app.queries import ORDER_OPTIONS, require_merchant
from app.schemas import (
    AgentHealth,
    CatalogueResponse,
    FinanceResponse,
    MarketSummary,
    MonthlyStats,
    OperationsAlertRead,
    OperationsDashboard,
    OperationsMetrics,
    OrderListResponse,
    OverviewEligibility,
    OverviewPocket,
    OverviewResponse,
    ReconciliationRow,
    SupplierHealth,
)
from app.views import (
    demo_meta,
    item_to_read,
    ledger_to_transaction,
    naira,
    order_to_read,
    supplier_to_summary,
)


async def catalogue_response(session: AsyncSession) -> CatalogueResponse:
    items = (
        (
            await session.execute(
                select(CatalogItem)
                .where(CatalogItem.approved_otc_only.is_(True))
                .options(selectinload(CatalogItem.supplier))
                .order_by(CatalogItem.category, CatalogItem.name)
            )
        )
        .scalars()
        .all()
    )
    suppliers = (
        (
            await session.execute(
                select(Supplier).where(Supplier.is_simulated.is_(True))
            )
        )
        .scalars()
        .all()
    )
    return CatalogueResponse(
        items=[item_to_read(item) for item in items],
        categories=sorted({item.category for item in items}),
        suppliers=[supplier_to_summary(supplier) for supplier in suppliers],
        updated_at=datetime.now(timezone.utc),
        scope_notice=(
            "Fictional PPMV/community-pharmacy catalogue: approved "
            "generic/OTC stock only; no patient or prescription data."
        ),
        meta=demo_meta("simulated_scidar_distribution_sandbox"),
    )


async def orders_response(
    session: AsyncSession,
    merchant_id: str,
) -> OrderListResponse:
    merchant_id = (await require_merchant(session, merchant_id)).id
    orders = (
        (
            await session.execute(
                select(Order)
                .where(Order.merchant_id == merchant_id)
                .options(*ORDER_OPTIONS)
                .order_by(Order.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return OrderListResponse(
        items=[order_to_read(order) for order in orders],
        meta=demo_meta("marketflow_order_ledger"),
    )


async def recent_transactions(
    session: AsyncSession,
    merchant_id: str,
    *,
    limit: int = 20,
) -> list:
    merchant_id = (await require_merchant(session, merchant_id)).id
    events = (
        (
            await session.execute(
                select(LedgerEvent)
                .where(LedgerEvent.merchant_id == merchant_id)
                .options(selectinload(LedgerEvent.entries))
                .order_by(LedgerEvent.occurred_at.desc())
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    for event in events:
        assert_event_balanced(event)
    return [ledger_to_transaction(event) for event in events]


async def finance_response(
    session: AsyncSession,
    merchant_id: str,
) -> FinanceResponse:
    return FinanceResponse(
        eligibility=await evaluate_eligibility(session, merchant_id),
        transactions=await recent_transactions(session, merchant_id),
        repayments=await repayment_rows(session, merchant_id),
        next_cursor=None,
        meta=demo_meta("deterministic_demo_finance"),
    )


async def overview_response(
    session: AsyncSession,
    merchant_id: str,
) -> OverviewResponse:
    merchant = await require_merchant(session, merchant_id)
    merchant_id = merchant.id
    active_order = (
        await session.execute(
            select(Order)
            .where(
                Order.merchant_id == merchant_id,
                Order.status.in_(
                    (
                        OrderStatus.AWAITING_FUNDING.value,
                        OrderStatus.FUNDED.value,
                        OrderStatus.DISPATCHED.value,
                        OrderStatus.DELIVERED.value,
                    )
                ),
            )
            .options(*ORDER_OPTIONS)
            .order_by(Order.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    decision = await evaluate_eligibility(
        session,
        merchant_id,
        invoice_order=(
            active_order
            if active_order is not None
            and active_order.status == OrderStatus.AWAITING_FUNDING.value
            else None
        ),
    )
    overview_credit_status = {
        CreditStatus.OFFERED: "OFFERED",
        CreditStatus.ACCEPTED: "OFFERED",
        CreditStatus.ACTIVE: "ACTIVE",
        CreditStatus.PAST_DUE: "ACTIVE",
    }.get(
        decision.status,
        "ELIGIBLE"
        if decision.status in (CreditStatus.ELIGIBLE, CreditStatus.REPAID)
        else "NOT_ELIGIBLE",
    )
    month_start = datetime.now(timezone.utc).replace(
        day=1, hour=0, minute=0, second=0, microsecond=0
    )
    deposited = (
        await session.execute(
            select(func.coalesce(func.sum(Receipt.gross_amount_kobo), 0)).where(
                Receipt.merchant_id == merchant_id,
                Receipt.status == ReceiptStatus.POSTED.value,
                Receipt.posted_at >= month_start,
            )
        )
    ).scalar_one()
    completed_orders = (
        await session.execute(
            select(func.count(Order.id)).where(
                Order.merchant_id == merchant_id,
                Order.status == OrderStatus.VERIFIED.value,
                Order.updated_at >= month_start,
            )
        )
    ).scalar_one()
    restock_spend, group_savings = (
        await session.execute(
            select(
                func.coalesce(func.sum(Order.total_kobo), 0),
                func.coalesce(func.sum(Order.group_savings_kobo), 0),
            ).where(
                Order.merchant_id == merchant_id,
                Order.status == OrderStatus.VERIFIED.value,
                Order.updated_at >= month_start,
            )
        )
    ).one()
    return OverviewResponse(
        pocket=OverviewPocket(
            balance=naira(merchant.pocket.balance_kobo),
            reserved=naira(merchant.pocket.reserved_kobo),
            available=naira(
                merchant.pocket.balance_kobo - merchant.pocket.reserved_kobo
            ),
            target_amount=naira(merchant.pocket.goal_target_kobo),
            target_label=merchant.pocket.goal_label,
        ),
        active_order=(
            order_to_read(active_order) if active_order is not None else None
        ),
        eligibility=OverviewEligibility(
            status=overview_credit_status,
            available_amount=decision.limit_amount,
            completed_cycles=decision.completed_cycles,
            required_cycles=decision.required_cycles,
        ),
        monthly_stats=MonthlyStats(
            total_deposited=naira(int(deposited)),
            restock_spend=naira(int(restock_spend)),
            group_savings=naira(int(group_savings)),
            completed_orders=int(completed_orders),
        ),
        recent_activity=await recent_transactions(
            session, merchant_id, limit=8
        ),
        meta=demo_meta("marketflow_demo_overview"),
    )


async def operations_response(session: AsyncSession) -> OperationsDashboard:
    now = datetime.now(timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    active_merchants = (
        await session.execute(select(func.count(Merchant.id)))
    ).scalar_one()
    cash_in_today = (
        await session.execute(
            select(func.coalesce(func.sum(DemoAgent.cash_in_today_kobo), 0))
        )
    ).scalar_one()
    orders_in_flight = (
        await session.execute(
            select(func.count(Order.id)).where(
                Order.status.in_(
                    (
                        OrderStatus.AWAITING_FUNDING.value,
                        OrderStatus.FUNDED.value,
                        OrderStatus.DISPATCHED.value,
                        OrderStatus.DELIVERED.value,
                    )
                )
            )
        )
    ).scalar_one()
    verified = (
        await session.execute(
            select(func.count(Order.id)).where(
                Order.status == OrderStatus.VERIFIED.value
            )
        )
    ).scalar_one()
    terminal = (
        await session.execute(
            select(func.count(Order.id)).where(
                Order.status.in_(
                    (OrderStatus.VERIFIED.value, OrderStatus.CANCELLED.value)
                )
            )
        )
    ).scalar_one()
    open_alerts = (
        await session.execute(
            select(func.count(OperationsAlert.id)).where(
                OperationsAlert.status != "resolved"
            )
        )
    ).scalar_one()
    alerts = (
        (
            await session.execute(
                select(OperationsAlert).order_by(
                    OperationsAlert.created_at.desc()
                )
            )
        )
        .scalars()
        .all()
    )
    agents = (
        (await session.execute(select(DemoAgent))).scalars().all()
    )
    suppliers = (
        (await session.execute(select(Supplier))).scalars().all()
    )
    supplier_rows: list[SupplierHealth] = []
    for supplier in suppliers:
        total_orders, supplier_verified, supplier_open = (
            await session.execute(
                select(
                    func.count(Order.id),
                    func.count(Order.id).filter(
                        Order.status == OrderStatus.VERIFIED.value
                    ),
                    func.count(Order.id).filter(
                        Order.status.in_(
                            (
                                OrderStatus.AWAITING_FUNDING.value,
                                OrderStatus.FUNDED.value,
                                OrderStatus.DISPATCHED.value,
                                OrderStatus.DELIVERED.value,
                            )
                        )
                    ),
                ).where(Order.supplier_id == supplier.id)
            )
        ).one()
        supplier_rows.append(
            SupplierHealth(
                id=supplier.id,
                name=supplier.name,
                status=supplier.status,
                fulfillment_rate=(
                    round(int(supplier_verified) / int(total_orders) * 100, 1)
                    if total_orders
                    else 100.0
                ),
                open_orders=int(supplier_open),
                delayed_orders=0,
            )
        )

    events = (
        (
            await session.execute(
                select(LedgerEvent)
                .where(
                    LedgerEvent.event_type.in_(
                        (
                            LedgerType.DEPOSIT.value,
                            LedgerType.ORDER_PAYMENT.value,
                            LedgerType.REPAYMENT.value,
                            LedgerType.REVERSAL.value,
                        )
                    )
                )
                .options(selectinload(LedgerEvent.entries))
                .order_by(LedgerEvent.occurred_at.desc())
                .limit(12)
            )
        )
        .scalars()
        .all()
    )
    reconciliation_rows: list[ReconciliationRow] = []
    type_map = {
        LedgerType.DEPOSIT.value: "cash_in",
        LedgerType.ORDER_PAYMENT.value: "supplier_settlement",
        LedgerType.REPAYMENT.value: "repayment",
        LedgerType.REVERSAL.value: "reversal",
    }
    for event in events:
        try:
            assert_event_balanced(event)
            reconciliation_status = "matched"
            ledger_state = "debits_equal_credits"
        except ValueError:
            reconciliation_status = "exception"
            ledger_state = "unbalanced"
        reconciliation_rows.append(
            ReconciliationRow(
                id=event.id,
                reference=event.reference,
                type=type_map[event.event_type],
                amount=naira(event.amount_kobo),
                ledger_state=ledger_state,
                external_state=(
                    "simulated_reversed"
                    if event.status == "reversed"
                    else "simulated_matched"
                ),
                status=reconciliation_status,
                occurred_at=event.occurred_at,
            )
        )
    return OperationsDashboard(
        market=MarketSummary(
            id="mkt_oyingbo_demo",
            name="Oyingbo Medicines Cluster Demo",
        ),
        metrics=OperationsMetrics(
            active_merchants=int(active_merchants),
            cash_in_today=naira(int(cash_in_today)),
            orders_in_flight=int(orders_in_flight),
            fulfillment_rate=(
                round(int(verified) / int(terminal) * 100, 1)
                if terminal
                else 100.0
            ),
            exceptions_open=int(open_alerts),
            fraud_loss_bps=0,
        ),
        alerts=[
            OperationsAlertRead(
                id=alert.id,
                severity=alert.severity,
                title=alert.title,
                detail=alert.detail,
                entity_label=alert.entity_label,
                created_at=alert.created_at,
                status=alert.status,
                owner=alert.owner,
            )
            for alert in alerts
        ],
        agents=[
            AgentHealth(
                id=agent.id,
                name=agent.name,
                location=agent.location,
                status=agent.status,
                last_seen_at=agent.last_seen_at,
                cash_in_today=naira(agent.cash_in_today_kobo),
                unresolved_count=agent.unresolved_count,
            )
            for agent in agents
        ],
        suppliers=supplier_rows,
        reconciliations=reconciliation_rows,
        meta=demo_meta("simulated_operations_control_room"),
    )
