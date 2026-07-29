from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class OrderStatus(StrEnum):
    DRAFT = "DRAFT"
    AWAITING_FUNDING = "AWAITING_FUNDING"
    FUNDED = "FUNDED"
    DISPATCHED = "DISPATCHED"
    DELIVERED = "DELIVERED"
    VERIFIED = "VERIFIED"
    REFUND_PENDING = "REFUND_PENDING"
    CANCELLED = "CANCELLED"
    DISPUTED = "DISPUTED"
    RESOLVED = "RESOLVED"


class CreditStatus(StrEnum):
    NOT_ELIGIBLE = "NOT_ELIGIBLE"
    ELIGIBLE = "ELIGIBLE"
    OFFERED = "OFFERED"
    ACCEPTED = "ACCEPTED"
    ACTIVE = "ACTIVE"
    REPAID = "REPAID"
    EXPIRED = "EXPIRED"
    PAST_DUE = "PAST_DUE"


class FundingSource(StrEnum):
    POCKET = "pocket"
    SETTLEMENT_BALANCE = "settlement_balance"
    SUPPLIER_CREDIT = "supplier_credit"


class ReceiptSource(StrEnum):
    WEMA_SETTLEMENT = "wema_settlement"
    AGENT_CASH_IN = "agent_cash_in"
    EXTERNAL_READ_ONLY = "external_read_only"
    OTHER = "other"


class ReceiptStatus(StrEnum):
    POSTED = "posted"
    REVERSED = "reversed"


class LedgerType(StrEnum):
    DEPOSIT = "DEPOSIT"
    RESERVE = "RESERVE"
    ORDER_PAYMENT = "ORDER_PAYMENT"
    RELEASE = "RELEASE"
    REPAYMENT = "REPAYMENT"
    REVERSAL = "REVERSAL"
    ADJUSTMENT = "ADJUSTMENT"


class DomainConflict(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class DomainNotFound(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class DomainValidation(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


ORDER_TRANSITIONS: dict[OrderStatus, frozenset[OrderStatus]] = {
    OrderStatus.DRAFT: frozenset({OrderStatus.AWAITING_FUNDING}),
    OrderStatus.AWAITING_FUNDING: frozenset(
        {OrderStatus.FUNDED, OrderStatus.CANCELLED}
    ),
    OrderStatus.FUNDED: frozenset(
        {OrderStatus.DISPATCHED, OrderStatus.REFUND_PENDING}
    ),
    OrderStatus.DISPATCHED: frozenset(
        {OrderStatus.DELIVERED, OrderStatus.DISPUTED}
    ),
    OrderStatus.DELIVERED: frozenset({OrderStatus.VERIFIED}),
    OrderStatus.DISPUTED: frozenset({OrderStatus.RESOLVED}),
    OrderStatus.REFUND_PENDING: frozenset({OrderStatus.CANCELLED}),
    OrderStatus.VERIFIED: frozenset(),
    OrderStatus.CANCELLED: frozenset(),
    OrderStatus.RESOLVED: frozenset(),
}


CREDIT_TRANSITIONS: dict[CreditStatus, frozenset[CreditStatus]] = {
    CreditStatus.NOT_ELIGIBLE: frozenset({CreditStatus.ELIGIBLE}),
    CreditStatus.ELIGIBLE: frozenset({CreditStatus.OFFERED}),
    CreditStatus.OFFERED: frozenset(
        {CreditStatus.ACCEPTED, CreditStatus.EXPIRED}
    ),
    CreditStatus.ACCEPTED: frozenset({CreditStatus.ACTIVE}),
    CreditStatus.ACTIVE: frozenset(
        {CreditStatus.REPAID, CreditStatus.PAST_DUE}
    ),
    CreditStatus.PAST_DUE: frozenset({CreditStatus.REPAID}),
    CreditStatus.REPAID: frozenset(),
    CreditStatus.EXPIRED: frozenset(),
}


def transition_order(current: OrderStatus, target: OrderStatus) -> OrderStatus:
    if target not in ORDER_TRANSITIONS[current]:
        raise DomainConflict(
            "INVALID_ORDER_TRANSITION",
            f"Order cannot move from {current.value} to {target.value}.",
        )
    return target


def transition_credit(current: CreditStatus, target: CreditStatus) -> CreditStatus:
    if target not in CREDIT_TRANSITIONS[current]:
        raise DomainConflict(
            "INVALID_CREDIT_TRANSITION",
            f"Credit cannot move from {current.value} to {target.value}.",
        )
    return target


@dataclass(frozen=True, slots=True)
class Allocation:
    repayment_kobo: int
    reserve_kobo: int
    settlement_after_kobo: int


@dataclass(frozen=True, slots=True)
class EligibilityCaps:
    trailing_inflow_cap_kobo: int
    expected_receipts_cap_kobo: int
    approved_invoice_cap_kobo: int
    hard_cap_kobo: int
    resulting_limit_kobo: int


def allocate_qualifying_receipt(
    *,
    receipt_kobo: int,
    settlement_before_kobo: int,
    protected_floor_kobo: int,
    repayment_percentage: int,
    facility_outstanding_kobo: int,
    reserve_enabled: bool,
    reserve_percentage: int,
    reserve_daily_remaining_kobo: int,
    reserve_goal_remaining_kobo: int,
) -> Allocation:
    if receipt_kobo <= 0:
        raise ValueError("receipt_kobo must be positive")

    settlement_after_credit = settlement_before_kobo + receipt_kobo
    movable_kobo = max(settlement_after_credit - protected_floor_kobo, 0)

    repayment_target = receipt_kobo * repayment_percentage // 100
    repayment_kobo = min(
        repayment_target,
        facility_outstanding_kobo,
        movable_kobo,
    )
    movable_kobo -= repayment_kobo

    reserve_target = (
        max(receipt_kobo - repayment_kobo, 0) * reserve_percentage // 100
        if reserve_enabled
        else 0
    )
    reserve_kobo = min(
        reserve_target,
        max(reserve_daily_remaining_kobo, 0),
        max(reserve_goal_remaining_kobo, 0),
        movable_kobo,
    )

    return Allocation(
        repayment_kobo=repayment_kobo,
        reserve_kobo=reserve_kobo,
        settlement_after_kobo=(
            settlement_after_credit - repayment_kobo - reserve_kobo
        ),
    )


def eligibility_caps(
    *,
    verified_trailing_inflow_kobo: int,
    expected_qualifying_receipts_kobo: int,
    approved_invoice_kobo: int,
    hard_cap_kobo: int = 150_000_00,
) -> EligibilityCaps:
    values = (
        verified_trailing_inflow_kobo * 25 // 100,
        expected_qualifying_receipts_kobo * 15 // 100,
        approved_invoice_kobo * 70 // 100,
        hard_cap_kobo,
    )
    one_thousand_naira_kobo = 1_000_00
    resulting_limit = min(values)
    resulting_limit = (
        resulting_limit // one_thousand_naira_kobo * one_thousand_naira_kobo
    )
    return EligibilityCaps(
        trailing_inflow_cap_kobo=values[0],
        expected_receipts_cap_kobo=values[1],
        approved_invoice_cap_kobo=values[2],
        hard_cap_kobo=values[3],
        resulting_limit_kobo=resulting_limit,
    )
