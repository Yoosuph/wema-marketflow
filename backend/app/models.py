from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    type_annotation_map = {dict[str, Any]: Text}


class Merchant(Base):
    __tablename__ = "merchants"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    first_name: Mapped[str] = mapped_column(String(80))
    business_name: Mapped[str] = mapped_column(String(160))
    market_name: Mapped[str] = mapped_column(String(160))
    stall_label: Mapped[str] = mapped_column(String(80))
    phone_masked: Mapped[str] = mapped_column(String(40))
    business_type: Mapped[str] = mapped_column(String(100))
    kyc_tier: Mapped[int] = mapped_column(Integer)
    kyc_status: Mapped[str] = mapped_column(String(32))
    language: Mapped[str] = mapped_column(String(32), default="English")
    last_login_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    settlement_balance_kobo: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    pocket: Mapped["RestockPocket"] = relationship(
        back_populates="merchant",
        uselist=False,
        cascade="all, delete-orphan",
    )
    orders: Mapped[list["Order"]] = relationship(back_populates="merchant")
    receipts: Mapped[list["Receipt"]] = relationship(back_populates="merchant")
    credit_offers: Mapped[list["CreditOffer"]] = relationship(
        back_populates="merchant"
    )
    open_banking_consent: Mapped["OpenBankingConsent | None"] = relationship(
        back_populates="merchant",
        uselist=False,
        cascade="all, delete-orphan",
    )


class RestockPocket(Base):
    __tablename__ = "restock_pockets"

    merchant_id: Mapped[str] = mapped_column(
        ForeignKey("merchants.id"), primary_key=True
    )
    balance_kobo: Mapped[int] = mapped_column(Integer, default=0)
    reserved_kobo: Mapped[int] = mapped_column(Integer, default=0)
    protected_minimum_kobo: Mapped[int] = mapped_column(Integer, default=0)
    auto_reserve_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    reserve_percentage: Mapped[int] = mapped_column(Integer, default=5)
    daily_cap_kobo: Mapped[int] = mapped_column(Integer, default=10_000_00)
    goal_label: Mapped[str] = mapped_column(String(120))
    goal_target_kobo: Mapped[int] = mapped_column(Integer)
    goal_target_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    deposit_alias: Mapped[str] = mapped_column(String(100))
    last_deposit_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    merchant: Mapped[Merchant] = relationship(back_populates="pocket")


class OpenBankingConsent(Base):
    __tablename__ = "open_banking_consents"
    __table_args__ = (
        UniqueConstraint(
            "merchant_id",
            "consent_type",
            name="uq_open_banking_consent_merchant_type",
        ),
        CheckConstraint(
            "consent_type = 'EXTERNAL_DATA_READ'",
            name="ck_open_banking_consent_type",
        ),
        CheckConstraint(
            "purpose = 'affordability_read_only'",
            name="ck_open_banking_consent_purpose",
        ),
        CheckConstraint(
            "status IN ('not_requested', 'active', 'revoked')",
            name="ck_open_banking_consent_status",
        ),
        CheckConstraint(
            "synthetic_monthly_external_debt_kobo >= 0",
            name="ck_open_banking_synthetic_debt_nonnegative",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"))
    consent_type: Mapped[str] = mapped_column(
        String(40), default="EXTERNAL_DATA_READ"
    )
    purpose: Mapped[str] = mapped_column(
        String(64), default="affordability_read_only"
    )
    status: Mapped[str] = mapped_column(String(24), default="not_requested")
    version: Mapped[int] = mapped_column(Integer, default=0)
    synthetic_monthly_external_debt_kobo: Mapped[int] = mapped_column(
        Integer, default=0
    )
    grant_evidence_reference: Mapped[str | None] = mapped_column(
        String(120), nullable=True
    )
    granted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    merchant: Mapped[Merchant] = relationship(
        back_populates="open_banking_consent"
    )
    events: Mapped[list["OpenBankingConsentEvent"]] = relationship(
        back_populates="consent",
        cascade="all, delete-orphan",
    )


class OpenBankingConsentEvent(Base):
    __tablename__ = "open_banking_consent_events"
    __table_args__ = (
        CheckConstraint(
            "purpose = 'affordability_read_only'",
            name="ck_open_banking_event_purpose",
        ),
        CheckConstraint(
            "previous_status IN ('not_requested', 'active', 'revoked')",
            name="ck_open_banking_event_previous_status",
        ),
        CheckConstraint(
            "new_status IN ('not_requested', 'active', 'revoked')",
            name="ck_open_banking_event_new_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    consent_id: Mapped[str] = mapped_column(
        ForeignKey("open_banking_consents.id")
    )
    event_type: Mapped[str] = mapped_column(String(48))
    previous_status: Mapped[str] = mapped_column(String(24))
    new_status: Mapped[str] = mapped_column(String(24))
    purpose: Mapped[str] = mapped_column(String(64))
    idempotency_key: Mapped[str] = mapped_column(String(120))
    evidence_reference: Mapped[str | None] = mapped_column(
        String(120), nullable=True
    )
    reason: Mapped[str | None] = mapped_column(String(240), nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    consent: Mapped[OpenBankingConsent] = relationship(back_populates="events")


class Supplier(Base):
    __tablename__ = "suppliers"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    facility_label: Mapped[str] = mapped_column(String(160))
    fulfillment_label: Mapped[str] = mapped_column(String(120))
    minimum_order_kobo: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(32), default="healthy")
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    catalogue_items: Mapped[list["CatalogItem"]] = relationship(
        back_populates="supplier"
    )
    orders: Mapped[list["Order"]] = relationship(back_populates="supplier")


class CatalogItem(Base):
    __tablename__ = "catalog_items"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    sku: Mapped[str] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(80))
    pack_size: Mapped[str] = mapped_column(String(100))
    unit_price_kobo: Mapped[int] = mapped_column(Integer)
    previous_price_kobo: Mapped[int | None] = mapped_column(
        Integer, nullable=True
    )
    minimum_quantity: Mapped[int] = mapped_column(Integer, default=1)
    maximum_quantity: Mapped[int] = mapped_column(Integer, default=20)
    stock_status: Mapped[str] = mapped_column(String(32))
    price_valid_until: Mapped[date] = mapped_column(Date)
    approved_otc_only: Mapped[bool] = mapped_column(Boolean, default=True)
    supplier_id: Mapped[str] = mapped_column(ForeignKey("suppliers.id"))

    supplier: Mapped[Supplier] = relationship(back_populates="catalogue_items")
    order_lines: Mapped[list["OrderLine"]] = relationship(
        back_populates="catalog_item"
    )


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    reference: Mapped[str] = mapped_column(String(40), unique=True)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"))
    supplier_id: Mapped[str] = mapped_column(ForeignKey("suppliers.id"))
    status: Mapped[str] = mapped_column(String(32))
    fulfillment_method: Mapped[str] = mapped_column(String(40))
    delivery_location: Mapped[str] = mapped_column(String(200))
    subtotal_kobo: Mapped[int] = mapped_column(Integer)
    delivery_fee_kobo: Mapped[int] = mapped_column(Integer)
    group_savings_kobo: Mapped[int] = mapped_column(Integer, default=0)
    total_kobo: Mapped[int] = mapped_column(Integer)
    pocket_amount_kobo: Mapped[int] = mapped_column(Integer, default=0)
    settlement_amount_kobo: Mapped[int] = mapped_column(Integer, default=0)
    top_up_amount_kobo: Mapped[int] = mapped_column(Integer, default=0)
    funded_amount_kobo: Mapped[int] = mapped_column(Integer, default=0)
    funding_source: Mapped[str | None] = mapped_column(String(40), nullable=True)
    funding_hold_reference: Mapped[str | None] = mapped_column(
        String(80), nullable=True
    )
    invoice_reference: Mapped[str | None] = mapped_column(
        String(80), nullable=True
    )
    settlement_reference: Mapped[str | None] = mapped_column(
        String(80), nullable=True
    )
    dispatch_reference: Mapped[str | None] = mapped_column(
        String(80), nullable=True
    )
    delivery_otp_hash: Mapped[str | None] = mapped_column(
        String(128), nullable=True
    )
    delivery_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expected_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    merchant: Mapped[Merchant] = relationship(back_populates="orders")
    supplier: Mapped[Supplier] = relationship(back_populates="orders")
    lines: Mapped[list["OrderLine"]] = relationship(
        back_populates="order",
        cascade="all, delete-orphan",
    )
    events: Mapped[list["OrderEvent"]] = relationship(
        back_populates="order",
        cascade="all, delete-orphan",
    )
    trade_record: Mapped["TradeRecord | None"] = relationship(
        back_populates="order",
        uselist=False,
    )
    credit_offer: Mapped["CreditOffer | None"] = relationship(
        back_populates="order",
        uselist=False,
    )
    funding_intent: Mapped["FundingIntent | None"] = relationship(
        back_populates="order",
        uselist=False,
        cascade="all, delete-orphan",
    )


class OrderLine(Base):
    __tablename__ = "order_lines"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"))
    catalog_item_id: Mapped[str] = mapped_column(ForeignKey("catalog_items.id"))
    sku_snapshot: Mapped[str] = mapped_column(String(60))
    name_snapshot: Mapped[str] = mapped_column(String(160))
    pack_size_snapshot: Mapped[str] = mapped_column(String(100))
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price_kobo: Mapped[int] = mapped_column(Integer)
    line_total_kobo: Mapped[int] = mapped_column(Integer)

    order: Mapped[Order] = relationship(back_populates="lines")
    catalog_item: Mapped[CatalogItem] = relationship(back_populates="order_lines")


class OrderEvent(Base):
    __tablename__ = "order_events"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"))
    status: Mapped[str] = mapped_column(String(32))
    label: Mapped[str] = mapped_column(String(100))
    detail: Mapped[str] = mapped_column(String(240))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    order: Mapped[Order] = relationship(back_populates="events")


class FundingIntent(Base):
    __tablename__ = "funding_intents"
    __table_args__ = (
        UniqueConstraint(
            "order_id",
            name="uq_funding_intent_order",
        ),
        CheckConstraint(
            "amount_kobo > 0",
            name="ck_funding_intent_amount_positive",
        ),
        CheckConstraint(
            "status IN ('POSTING_PENDING', 'POSTED', 'FAILED')",
            name="ck_funding_intent_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    reference: Mapped[str] = mapped_column(String(40), unique=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"))
    agent_id: Mapped[str] = mapped_column(ForeignKey("demo_agents.id"))
    amount_kobo: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(
        String(24), default="POSTING_PENDING"
    )
    posting_reference: Mapped[str | None] = mapped_column(
        String(80), nullable=True, unique=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    posted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    order: Mapped[Order] = relationship(back_populates="funding_intent")
    agent: Mapped["DemoAgent"] = relationship(back_populates="funding_intents")


class TradeRecord(Base):
    __tablename__ = "trade_records"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    order_id: Mapped[str] = mapped_column(
        ForeignKey("orders.id"), unique=True
    )
    invoice_reference: Mapped[str] = mapped_column(String(80))
    settlement_reference: Mapped[str] = mapped_column(String(80))
    delivery_reference: Mapped[str] = mapped_column(String(80))
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    order: Mapped[Order] = relationship(back_populates="trade_record")


class CreditOffer(Base):
    __tablename__ = "credit_offers"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    reference: Mapped[str] = mapped_column(String(40), unique=True)
    facility_reference: Mapped[str | None] = mapped_column(
        String(40), nullable=True, unique=True
    )
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"))
    order_id: Mapped[str] = mapped_column(
        ForeignKey("orders.id"), unique=True
    )
    status: Mapped[str] = mapped_column(String(32))
    principal_kobo: Mapped[int] = mapped_column(Integer)
    fee_kobo: Mapped[int] = mapped_column(Integer)
    total_repayment_kobo: Mapped[int] = mapped_column(Integer)
    outstanding_kobo: Mapped[int] = mapped_column(Integer)
    principal_outstanding_kobo: Mapped[int] = mapped_column(Integer)
    fee_outstanding_kobo: Mapped[int] = mapped_column(Integer)
    receipt_repayment_percentage: Mapped[int] = mapped_column(Integer)
    maximum_term_days: Mapped[int] = mapped_column(Integer)
    offered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    terms_accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    repayment_mandate_reference: Mapped[str | None] = mapped_column(
        String(120), nullable=True, unique=True
    )
    repayment_mandate_accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    supplier_paid_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    merchant: Mapped[Merchant] = relationship(back_populates="credit_offers")
    order: Mapped[Order] = relationship(back_populates="credit_offer")
    receipts: Mapped[list["Receipt"]] = relationship(back_populates="facility")


class Receipt(Base):
    __tablename__ = "receipts"
    __table_args__ = (
        UniqueConstraint(
            "merchant_id",
            "external_reference",
            name="uq_receipt_merchant_external_reference",
        ),
    )

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    reference: Mapped[str] = mapped_column(String(40), unique=True)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"))
    external_reference: Mapped[str] = mapped_column(String(100))
    source: Mapped[str] = mapped_column(String(40))
    business_purpose: Mapped[bool] = mapped_column(Boolean)
    gross_amount_kobo: Mapped[int] = mapped_column(Integer)
    repayment_amount_kobo: Mapped[int] = mapped_column(Integer, default=0)
    repayment_principal_kobo: Mapped[int] = mapped_column(Integer, default=0)
    repayment_fee_kobo: Mapped[int] = mapped_column(Integer, default=0)
    reserve_amount_kobo: Mapped[int] = mapped_column(Integer, default=0)
    net_settlement_amount_kobo: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(32))
    facility_id: Mapped[str | None] = mapped_column(
        ForeignKey("credit_offers.id"), nullable=True
    )
    posted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    reversed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    reversal_reason: Mapped[str | None] = mapped_column(
        String(240), nullable=True
    )

    merchant: Mapped[Merchant] = relationship(back_populates="receipts")
    facility: Mapped[CreditOffer | None] = relationship(back_populates="receipts")


class LedgerEvent(Base):
    __tablename__ = "ledger_events"
    __table_args__ = (
        Index("ix_ledger_merchant_occurred", "merchant_id", "occurred_at"),
    )

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    reference: Mapped[str] = mapped_column(String(60), unique=True)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"))
    entity_type: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str] = mapped_column(String(40))
    event_type: Mapped[str] = mapped_column(String(40))
    direction: Mapped[str] = mapped_column(String(16))
    amount_kobo: Mapped[int] = mapped_column(Integer)
    description: Mapped[str] = mapped_column(String(240))
    channel: Mapped[str] = mapped_column(String(80))
    status: Mapped[str] = mapped_column(String(24))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    entries: Mapped[list["LedgerEntry"]] = relationship(
        back_populates="event",
        cascade="all, delete-orphan",
    )


class LedgerEntry(Base):
    __tablename__ = "ledger_entries"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    event_id: Mapped[str] = mapped_column(ForeignKey("ledger_events.id"))
    account_code: Mapped[str] = mapped_column(String(80))
    side: Mapped[str] = mapped_column(String(8))
    amount_kobo: Mapped[int] = mapped_column(Integer)

    event: Mapped[LedgerEvent] = relationship(back_populates="entries")


class IdempotencyRecord(Base):
    __tablename__ = "idempotency_records"
    __table_args__ = (
        UniqueConstraint("scope", "key", name="uq_idempotency_scope_key"),
    )

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    scope: Mapped[str] = mapped_column(String(160))
    key: Mapped[str] = mapped_column(String(120))
    request_hash: Mapped[str] = mapped_column(String(64))
    response_json: Mapped[str] = mapped_column(Text)
    status_code: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class DemoAgent(Base):
    __tablename__ = "demo_agents"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    location: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(24))
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    cash_in_today_kobo: Mapped[int] = mapped_column(Integer, default=0)
    unresolved_count: Mapped[int] = mapped_column(Integer, default=0)

    funding_intents: Mapped[list[FundingIntent]] = relationship(
        back_populates="agent"
    )


class OperationsAlert(Base):
    __tablename__ = "operations_alerts"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    severity: Mapped[str] = mapped_column(String(24))
    title: Mapped[str] = mapped_column(String(160))
    detail: Mapped[str] = mapped_column(String(320))
    entity_label: Mapped[str] = mapped_column(String(160))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(24))
    owner: Mapped[str | None] = mapped_column(String(100), nullable=True)
