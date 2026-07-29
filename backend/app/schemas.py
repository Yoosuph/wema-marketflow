from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)
from pydantic.alias_generators import to_camel

from app.domain import CreditStatus, OrderStatus, ReceiptSource, ReceiptStatus


NonBlank = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=240),
]
Money = int | float
IdempotencyKey = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=8, max_length=120),
]


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
        extra="forbid",
    )


class DemoMetadata(ApiModel):
    mode: Literal["simulated"] = "simulated"
    production_connection: Literal[False] = False
    generated_at: datetime
    source: str | None = None


class ErrorDetail(ApiModel):
    code: str
    message: str


class ErrorResponse(ApiModel):
    code: str
    message: str
    detail: ErrorDetail


class HealthResponse(ApiModel):
    status: Literal["ok"]
    environment: str
    database: Literal["reachable"]
    demo_mode: bool
    timestamp: datetime


class MerchantProfile(ApiModel):
    id: str
    first_name: str
    business_name: str
    market_name: str
    stall_label: str
    phone_masked: str
    business_type: str
    kyc_tier: Literal[1, 2, 3]
    kyc_status: Literal["verified", "review", "action_required"]
    language: str
    last_login_at: datetime
    meta: DemoMetadata


class MoneyBreakdown(ApiModel):
    subtotal: Money
    delivery_fee: Money
    group_savings: Money
    total: Money


class OrderLineRead(ApiModel):
    sku_id: str
    sku: str
    name: str
    pack_size: str
    quantity: int
    unit_price: Money
    line_total: Money


class TimelineEvent(ApiModel):
    id: str
    status: OrderStatus
    label: str
    detail: str
    occurred_at: datetime | None
    current: bool = False


class OrderFunding(ApiModel):
    pocket_amount: Money
    settlement_amount: Money
    top_up_amount: Money
    shortfall: Money


class TradeRecordRead(ApiModel):
    id: str
    order_id: str
    invoice_reference: str
    settlement_reference: str
    delivery_reference: str
    verified_at: datetime
    evidence: list[Literal["invoice", "settlement", "delivery"]]
    meta: DemoMetadata


class OrderRead(ApiModel):
    id: str
    reference: str
    status: OrderStatus
    created_at: datetime
    expected_at: datetime | None
    supplier_id: str
    supplier_name: str
    delivery_location: str
    items: list[OrderLineRead]
    totals: MoneyBreakdown
    funding: OrderFunding
    timeline: list[TimelineEvent]
    delivery_otp_available: bool
    trade_record: TradeRecordRead | None
    meta: DemoMetadata


class OrderListResponse(ApiModel):
    items: list[OrderRead]
    meta: DemoMetadata


class CreateOrderLine(ApiModel):
    sku_id: str
    quantity: int = Field(ge=1, le=100)


class CreateOrderRequest(ApiModel):
    merchant_id: str = "merchant_demo_001"
    supplier_id: str
    items: list[CreateOrderLine] = Field(min_length=1, max_length=20)
    fulfillment_method: Literal["market_pickup", "cluster_delivery"]

    @field_validator("items")
    @classmethod
    def unique_skus(cls, items: list[CreateOrderLine]) -> list[CreateOrderLine]:
        ids = [item.sku_id for item in items]
        if len(ids) != len(set(ids)):
            raise ValueError("Each SKU may appear only once in an order.")
        return items


class FundOrderRequest(ApiModel):
    funding_source: Literal["pocket", "settlement_balance"]
    pocket_amount: int = Field(default=0, ge=0)
    settlement_amount: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def at_least_one_amount(self) -> "FundOrderRequest":
        if self.pocket_amount + self.settlement_amount <= 0:
            raise ValueError("A positive funding amount is required.")
        return self


class CreateFundingIntentRequest(ApiModel):
    agent_id: NonBlank
    amount: int = Field(gt=0, le=5_000_000)


class FundingIntentRead(ApiModel):
    id: str
    reference: str
    order_id: str
    order_reference: str
    agent_id: str
    agent_name: str
    amount: Money
    status: Literal["POSTING_PENDING", "POSTED", "FAILED"]
    posting_reference: str | None
    created_at: datetime
    posted_at: datetime | None
    customer_message: str
    meta: DemoMetadata


class DispatchOrderRequest(ApiModel):
    expected_at: datetime | None = None


class DeliveryConfirmationRequest(ApiModel):
    otp: Annotated[str, StringConstraints(pattern=r"^\d{6}$")]


class DisputeRequest(ApiModel):
    reason: NonBlank


class ResolveDisputeRequest(ApiModel):
    resolution: NonBlank


class DemoOtpResponse(ApiModel):
    order_id: str
    delivery_otp: str
    expires_when_order_leaves_status: Literal["DISPATCHED"] = "DISPATCHED"
    warning: str
    meta: DemoMetadata


class DemoResetResponse(ApiModel):
    status: Literal["reset"]
    merchant_id: str
    message: str
    meta: DemoMetadata


class CatalogueItemRead(ApiModel):
    id: str
    sku: str
    name: str
    category: str
    pack_size: str
    unit_price: Money
    previous_price: Money | None
    minimum_quantity: int
    maximum_quantity: int
    stock_status: Literal["in_stock", "low_stock", "out_of_stock"]
    supplier_id: str
    supplier_name: str
    price_valid_until: date


class SupplierSummary(ApiModel):
    id: str
    name: str
    fulfillment_label: str
    minimum_order: Money


class CatalogueResponse(ApiModel):
    items: list[CatalogueItemRead]
    categories: list[str]
    suppliers: list[SupplierSummary]
    updated_at: datetime
    scope_notice: str
    meta: DemoMetadata


class AutoReserveSettings(ApiModel):
    enabled: bool
    percentage: Literal[0, 2, 3, 4, 5]
    scope: Literal["qualifying_business_receipts_only"] = (
        "qualifying_business_receipts_only"
    )
    daily_cap: int


class PocketGoal(ApiModel):
    label: str
    current_amount: int
    target_amount: int
    target_date: date | None


class PocketRead(ApiModel):
    balance: Money
    reserved: Money
    available: Money
    protected_minimum: Money
    deposit_alias: str
    auto_reserve: AutoReserveSettings
    goal: PocketGoal
    last_deposit_at: datetime | None
    meta: DemoMetadata


class UpdatePocketSettingsRequest(ApiModel):
    auto_reserve_enabled: bool
    reserve_percentage: Literal[0, 2, 3, 4, 5]
    daily_cap: int = Field(ge=0, le=100_000)
    protected_minimum: int = Field(ge=0, le=500_000)

    @model_validator(mode="after")
    def disabled_requires_zero_percentage(self) -> "UpdatePocketSettingsRequest":
        if not self.auto_reserve_enabled and self.reserve_percentage != 0:
            raise ValueError(
                "reservePercentage must be 0 when autoReserveEnabled is false."
            )
        if self.auto_reserve_enabled and self.reserve_percentage == 0:
            raise ValueError(
                "reservePercentage must be 2, 3, 4, or 5 when enabled."
            )
        return self


class PocketSimulationRequest(ApiModel):
    amount: int = Field(gt=0, le=5_000_000)
    source: ReceiptSource
    business_purpose: bool


class PocketSimulationResponse(ApiModel):
    qualifying: bool
    receipt_amount: int
    projected_repayment: Money
    projected_reserve: Money
    protected_minimum: Money
    projected_settlement_balance: Money
    projected_pocket_balance: Money
    explanation: list[str]
    meta: DemoMetadata


class ReleasePocketRequest(ApiModel):
    amount: int = Field(gt=0, le=5_000_000)
    reason: Literal["emergency", "business_expense", "goal_changed", "other"]


class TransactionRead(ApiModel):
    id: str
    reference: str
    type: Literal[
        "DEPOSIT",
        "RESERVE",
        "ORDER_PAYMENT",
        "RELEASE",
        "REPAYMENT",
        "REVERSAL",
        "ADJUSTMENT",
    ]
    direction: Literal["credit", "debit"]
    amount: Money
    description: str
    channel: str
    status: Literal["posted", "pending", "reversed"]
    occurred_at: datetime


class RepaymentRead(ApiModel):
    id: str
    reference: str
    facility_reference: str
    amount: Money
    principal_amount: Money
    fee_amount: Money
    source: str
    status: Literal["posted", "pending", "failed"]
    occurred_at: datetime


class DecisionInput(ApiModel):
    label: str
    value: str
    status: Literal["positive", "neutral", "attention"]
    source: str


class OpenBankingState(ApiModel):
    consent_status: Literal["not_requested", "active", "revoked", "expired"]
    data_use: Literal["affordability_read_only"] = "affordability_read_only"
    last_refreshed_at: datetime | None


class GrantOpenBankingConsentRequest(ApiModel):
    purpose: Literal["affordability_read_only"] = "affordability_read_only"
    accept_consent: Literal[True]
    authorization_reference: NonBlank


class RevokeOpenBankingConsentRequest(ApiModel):
    reason: NonBlank


class OpenBankingConsentEventRead(ApiModel):
    id: str
    event_type: Literal[
        "EXTERNAL_DATA_READ_GRANTED",
        "EXTERNAL_DATA_READ_REVOKED",
    ]
    previous_status: Literal["not_requested", "active", "revoked"]
    new_status: Literal["not_requested", "active", "revoked"]
    purpose: Literal["affordability_read_only"]
    idempotency_key: str
    evidence_reference: str | None
    reason: str | None
    occurred_at: datetime


class OpenBankingConsentRead(ApiModel):
    id: str
    merchant_id: str
    consent_type: Literal["EXTERNAL_DATA_READ"]
    purpose: Literal["affordability_read_only"]
    status: Literal["not_requested", "active", "revoked"]
    version: int
    debit_authority: Literal[False] = False
    granted_at: datetime | None
    revoked_at: datetime | None
    events: list[OpenBankingConsentEventRead]
    meta: DemoMetadata


class OpenBankingComparisonResponse(ApiModel):
    consent: OpenBankingConsentRead
    comparison_available: bool
    external_data_status: Literal["unavailable", "synthetic_available"]
    wema_only_limit: Money
    synthetic_monthly_external_debt_obligation: Money | None
    before_limit: Money | None
    after_limit: Money | None
    reduction: Money | None
    reason: Literal[
        "LIMITED_BY_EXTERNAL_OBLIGATIONS",
        "EXTERNAL_OBLIGATION_NO_LIMIT_CHANGE",
    ] | None
    debit_authority: Literal[False] = False
    primary_eligibility_unchanged: Literal[True] = True
    notice: str
    meta: DemoMetadata


class EligibilityDecision(ApiModel):
    status: CreditStatus
    offer_id: str | None
    facility_reference: str | None
    offer_order_id: str | None
    order_total: Money
    pocket_contribution: Money
    limit_amount: Money
    proposed_principal: Money
    fee_amount: Money
    total_repayment: Money
    receipt_repayment_percentage: int
    maximum_term_days: int
    fee_rate_percent: float
    effective_annual_rate_percent: float
    effective_annual_rate: str
    pricing_basis: str
    late_treatment: str
    early_repayment_treatment: str
    complaint_route: str
    valid_until: datetime | None
    completed_cycles: int
    required_cycles: int
    reasons: list[str]
    inputs: list[DecisionInput]
    safeguards: list[str]
    open_banking: OpenBankingState
    repayment_mandate_status: Literal["not_granted", "active"] = "not_granted"
    repayment_mandate_reference: str | None = None


class FinanceResponse(ApiModel):
    eligibility: EligibilityDecision
    transactions: list[TransactionRead]
    repayments: list[RepaymentRead]
    next_cursor: str | None
    meta: DemoMetadata


class CreateCreditOfferRequest(ApiModel):
    requested_principal: int = Field(gt=0, le=500_000)
    pocket_contribution: int = Field(default=0, ge=0)


class CreditOfferRead(ApiModel):
    id: str
    reference: str
    facility_reference: str | None
    merchant_id: str
    order_id: str
    supplier_id: str
    supplier_name: str
    order_total: Money
    pocket_contribution: Money
    status: CreditStatus
    principal: Money
    fee: Money
    total_repayment: Money
    outstanding: Money
    receipt_repayment_percentage: int
    maximum_term_days: int
    valid_until: datetime
    accepted_at: datetime | None
    terms_accepted_at: datetime | None
    repayment_mandate_reference: str | None
    repayment_mandate_accepted_at: datetime | None
    supplier_paid_at: datetime | None
    fee_rate_percent: float
    effective_annual_rate_percent: float
    effective_annual_rate: str
    pricing_basis: str
    late_treatment: str
    early_repayment_treatment: str
    complaint_route: str
    supplier_payment: DemoMetadata | None
    meta: DemoMetadata


class AcceptCreditOfferRequest(ApiModel):
    accept_terms: Literal[True]
    authorization_reference: NonBlank


class FrontendOfferActionRequest(ApiModel):
    merchant_id: str = "merchant_demo_001"
    authorization_reference: NonBlank | None = None


class CreateReceiptRequest(ApiModel):
    merchant_id: str = "merchant_demo_001"
    external_reference: NonBlank
    amount: int = Field(gt=0, le=5_000_000)
    source: ReceiptSource
    business_purpose: bool


class ReceiptAllocationRead(ApiModel):
    repayment: Money
    reserve: Money
    settlement_net: Money


class ReceiptRead(ApiModel):
    id: str
    reference: str
    merchant_id: str
    external_reference: str
    amount: Money
    source: ReceiptSource
    business_purpose: bool
    qualifying: bool
    status: ReceiptStatus
    allocation: ReceiptAllocationRead
    facility_reference: str | None
    posted_at: datetime
    reversed_at: datetime | None
    reversal_reason: str | None
    meta: DemoMetadata


class ReverseReceiptRequest(ApiModel):
    reason: NonBlank


class OverviewPocket(ApiModel):
    balance: Money
    reserved: Money
    available: Money
    target_amount: Money
    target_label: str


class OverviewEligibility(ApiModel):
    status: Literal["NOT_ELIGIBLE", "ELIGIBLE", "OFFERED", "ACTIVE"]
    available_amount: Money
    completed_cycles: int
    required_cycles: int


class MonthlyStats(ApiModel):
    total_deposited: Money
    restock_spend: Money
    group_savings: Money
    completed_orders: int


class OverviewResponse(ApiModel):
    pocket: OverviewPocket
    active_order: OrderRead | None
    eligibility: OverviewEligibility
    monthly_stats: MonthlyStats
    recent_activity: list[TransactionRead]
    meta: DemoMetadata


class OperationsAlertRead(ApiModel):
    id: str
    severity: Literal["critical", "warning", "info"]
    title: str
    detail: str
    entity_label: str
    created_at: datetime
    status: Literal["open", "investigating", "resolved"]
    owner: str | None


class AgentHealth(ApiModel):
    id: str
    name: str
    location: str
    status: Literal["online", "degraded", "offline"]
    last_seen_at: datetime
    cash_in_today: Money
    unresolved_count: int


class SupplierHealth(ApiModel):
    id: str
    name: str
    status: Literal["healthy", "watch", "suspended"]
    fulfillment_rate: float
    open_orders: int
    delayed_orders: int


class ReconciliationRow(ApiModel):
    id: str
    reference: str
    type: Literal[
        "cash_in", "supplier_settlement", "repayment", "reversal"
    ]
    amount: Money
    ledger_state: str
    external_state: str
    status: Literal["matched", "pending", "exception"]
    occurred_at: datetime


class MarketSummary(ApiModel):
    id: str
    name: str


class OperationsMetrics(ApiModel):
    active_merchants: int
    cash_in_today: Money
    orders_in_flight: int
    fulfillment_rate: float
    exceptions_open: int
    fraud_loss_bps: int


class OperationsDashboard(ApiModel):
    market: MarketSummary
    metrics: OperationsMetrics
    alerts: list[OperationsAlertRead]
    agents: list[AgentHealth]
    suppliers: list[SupplierHealth]
    reconciliations: list[ReconciliationRow]
    meta: DemoMetadata


class AdapterResponse(ApiModel):
    operation: str
    reference: str
    result: str
    meta: DemoMetadata
