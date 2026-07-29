from __future__ import annotations

import unittest
from datetime import datetime, timezone

from app.domain import (
    DomainConflict,
    OrderStatus,
    allocate_qualifying_receipt,
    eligibility_caps,
    transition_order,
)
from app.ledger import assert_event_balanced, make_balanced_event


class OrderStateMachineTests(unittest.TestCase):
    def test_permitted_transition(self) -> None:
        self.assertEqual(
            transition_order(OrderStatus.DRAFT, OrderStatus.AWAITING_FUNDING),
            OrderStatus.AWAITING_FUNDING,
        )

    def test_invalid_transition_raises_conflict(self) -> None:
        with self.assertRaises(DomainConflict) as context:
            transition_order(OrderStatus.DRAFT, OrderStatus.DISPATCHED)
        self.assertEqual(context.exception.code, "INVALID_ORDER_TRANSITION")


class AllocationTests(unittest.TestCase):
    def test_allocation_applies_repayment_then_reserve_and_floor(self) -> None:
        result = allocate_qualifying_receipt(
            receipt_kobo=50_000_00,
            settlement_before_kobo=20_000_00,
            protected_floor_kobo=60_000_00,
            repayment_percentage=20,
            facility_outstanding_kobo=30_000_00,
            reserve_enabled=True,
            reserve_percentage=5,
            reserve_daily_remaining_kobo=10_000_00,
            reserve_goal_remaining_kobo=50_000_00,
        )
        self.assertEqual(result.repayment_kobo, 10_000_00)
        self.assertEqual(result.reserve_kobo, 0)
        self.assertEqual(result.settlement_after_kobo, 60_000_00)

    def test_reserve_uses_gross_receipt_after_separate_repayment(self) -> None:
        result = allocate_qualifying_receipt(
            receipt_kobo=50_000_00,
            settlement_before_kobo=100_000_00,
            protected_floor_kobo=25_000_00,
            repayment_percentage=8,
            facility_outstanding_kobo=30_000_00,
            reserve_enabled=True,
            reserve_percentage=5,
            reserve_daily_remaining_kobo=20_000_00,
            reserve_goal_remaining_kobo=50_000_00,
        )
        self.assertEqual(result.repayment_kobo, 4_000_00)
        self.assertEqual(result.reserve_kobo, 2_500_00)
        self.assertEqual(result.settlement_after_kobo, 143_500_00)

    def test_four_cap_limit_exposes_binding_invoice_cap(self) -> None:
        caps = eligibility_caps(
            verified_trailing_inflow_kobo=400_000_00,
            expected_qualifying_receipts_kobo=200_000_00,
            approved_invoice_kobo=40_000_00,
        )
        self.assertEqual(caps.trailing_inflow_cap_kobo, 100_000_00)
        self.assertEqual(caps.expected_receipts_cap_kobo, 30_000_00)
        self.assertEqual(caps.approved_invoice_cap_kobo, 28_000_00)
        self.assertEqual(caps.hard_cap_kobo, 150_000_00)
        self.assertEqual(caps.resulting_limit_kobo, 28_000_00)


class BalancedLedgerTests(unittest.TestCase):
    def test_factory_creates_balanced_debit_and_credit_entries(self) -> None:
        event = make_balanced_event(
            reference="LED-UNIT-1",
            merchant_id="merchant",
            entity_type="unit",
            entity_id="unit",
            event_type="ADJUSTMENT",
            customer_direction="credit",
            amount_kobo=10_000,
            description="Unit test",
            channel="unit",
            status="posted",
            occurred_at=datetime.now(timezone.utc),
            debit_account="debit",
            credit_account="credit",
        )
        assert_event_balanced(event)
        event.entries[0].amount_kobo += 1
        with self.assertRaises(ValueError):
            assert_event_balanced(event)


if __name__ == "__main__":
    unittest.main()
