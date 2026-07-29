from __future__ import annotations

import asyncio
import tempfile
import unittest
from pathlib import Path

from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.config import Settings
from app.ledger import assert_event_balanced
from app.main import create_app
from app.models import LedgerEvent


class MarketFlowApiTests(unittest.TestCase):
    def test_api_journeys(self) -> None:
        asyncio.run(self._run_api_journeys())

    async def _run_api_journeys(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "marketflow-test.db"
            self.app = create_app(
                Settings(
                    environment="test",
                    database_url=f"sqlite+aiosqlite:///{database_path}",
                    cors_origins=(),
                )
            )
            lifespan = self.app.router.lifespan_context(self.app)
            await lifespan.__aenter__()
            self.client = AsyncClient(
                transport=ASGITransport(app=self.app),
                base_url="http://test",
            )
            try:
                await self._health_openapi_and_safe_health_vertical_seed()
                await self.client.post("/api/v1/demo/reset")
                await self._funding_holds_before_delivery_and_verify_settles()
                await self.client.post("/api/v1/demo/reset")
                await self._four_cap_credit_receipt_and_reversal_are_idempotent()
                await self._demo_reset_restores_seed()
            finally:
                await self.client.aclose()
                await lifespan.__aexit__(None, None, None)

    async def _health_openapi_and_safe_health_vertical_seed(self) -> None:
        health = await self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.json()["demoMode"])

        openapi = await self.client.get("/openapi.json")
        self.assertEqual(openapi.status_code, 200)
        self.assertIn("/api/v1/receipts/{receipt_id}/reverse", openapi.json()["paths"])

        catalogue = await self.client.get("/api/v1/catalogue")
        self.assertEqual(catalogue.status_code, 200)
        payload = catalogue.json()
        self.assertIn("generic/OTC", payload["scopeNotice"])
        self.assertEqual(payload["meta"]["mode"], "simulated")
        self.assertFalse(payload["meta"]["productionConnection"])
        serialized = catalogue.text.lower()
        self.assertNotIn("patient_id", serialized)
        self.assertNotIn("prescription_id", serialized)

        frontend_orders = await self.client.get(
            "/api/v1/merchants/merchant_demo_001/orders"
        )
        self.assertEqual(frontend_orders.status_code, 200)
        self.assertIsInstance(frontend_orders.json(), list)

        settings = await self.client.patch(
            "/api/v1/merchants/merchant_demo_001/pocket/settings",
            headers={"Idempotency-Key": "frontend-pocket-settings"},
            json={
                "autoReserveEnabled": True,
                "reservePercentage": 3,
                "dailyCap": 20_000,
                "protectedMinimum": 25_000,
            },
        )
        self.assertEqual(settings.status_code, 200)
        self.assertEqual(settings.json()["autoReserve"]["percentage"], 3)

        operations = await self.client.get("/api/v1/operations/dashboard")
        self.assertEqual(operations.status_code, 200)
        self.assertFalse(operations.json()["meta"]["productionConnection"])

    async def _funding_holds_before_delivery_and_verify_settles(self) -> None:
        invalid = await self.client.post(
            "/api/v1/orders/ord_active_01/dispatch",
            headers={"Idempotency-Key": "dispatch-before-funding"},
            json={},
        )
        self.assertEqual(invalid.status_code, 409)
        self.assertEqual(
            invalid.json()["detail"]["code"],
            "FUNDING_HOLD_EVIDENCE_MISSING",
        )
        self.assertEqual(
            invalid.json()["code"],
            "FUNDING_HOLD_EVIDENCE_MISSING",
        )

        fund_payload = {
            "fundingSource": "pocket",
            "pocketAmount": 39_100,
            "settlementAmount": 0,
        }
        first = await self.client.post(
            "/api/v1/orders/ord_active_01/fund",
            headers={"Idempotency-Key": "fund-active-order-001"},
            json=fund_payload,
        )
        replay = await self.client.post(
            "/api/v1/orders/ord_active_01/fund",
            headers={"Idempotency-Key": "fund-active-order-001"},
            json=fund_payload,
        )
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json(), replay.json())
        self.assertEqual(first.json()["status"], "FUNDED")
        self.assertEqual(first.json()["timeline"][-1]["label"], "Funds held")
        held_pocket = (
            await self.client.get(
                "/api/v1/merchants/merchant_demo_001/pocket"
            )
        ).json()
        self.assertEqual(held_pocket["balance"], 62_750)
        self.assertEqual(held_pocket["reserved"], 39_100)
        self.assertEqual(held_pocket["available"], 23_650)

        second_command = await self.client.post(
            "/api/v1/orders/ord_active_01/fund",
            headers={"Idempotency-Key": "fund-active-order-002"},
            json=fund_payload,
        )
        self.assertEqual(second_command.status_code, 409)
        self.assertEqual(
            second_command.json()["detail"]["code"],
            "INVALID_ORDER_TRANSITION",
        )

        dispatched = await self.client.post(
            "/api/v1/orders/ord_active_01/dispatch",
            headers={"Idempotency-Key": "dispatch-active-order"},
            json={},
        )
        self.assertEqual(dispatched.status_code, 200)
        otp = (
            await self.client.get(
                "/api/v1/orders/ord_active_01/demo-delivery-otp"
            )
        ).json()["deliveryOtp"]

        wrong_otp = await self.client.post(
            "/api/v1/orders/ord_active_01/confirm-delivery",
            headers={"Idempotency-Key": "delivery-wrong-otp"},
            json={"otp": "111111"},
        )
        self.assertEqual(wrong_otp.status_code, 422)
        delivered = await self.client.post(
            "/api/v1/orders/ord_active_01/confirm-delivery",
            headers={"Idempotency-Key": "delivery-correct-otp"},
            json={"otp": otp},
        )
        self.assertEqual(delivered.json()["status"], "DELIVERED")

        verified = await self.client.post(
            "/api/v1/orders/ord_active_01/verify",
            headers={"Idempotency-Key": "verify-active-order"},
        )
        replayed_verify = await self.client.post(
            "/api/v1/orders/ord_active_01/verify",
            headers={"Idempotency-Key": "verify-active-order"},
        )
        self.assertEqual(verified.status_code, 200)
        self.assertEqual(verified.json(), replayed_verify.json())
        self.assertEqual(
            verified.json()["evidence"],
            ["invoice", "settlement", "delivery"],
        )
        settled_pocket = (
            await self.client.get(
                "/api/v1/merchants/merchant_demo_001/pocket"
            )
        ).json()
        self.assertEqual(settled_pocket["balance"], 23_650)
        self.assertEqual(settled_pocket["reserved"], 0)
        await self._assert_all_ledger_events_balance()

    async def _four_cap_credit_receipt_and_reversal_are_idempotent(self) -> None:
        eligibility = (
            await self.client.get(
            "/api/v1/merchants/merchant_demo_001/eligibility"
            )
        ).json()
        self.assertEqual(eligibility["status"], "ELIGIBLE")
        for reason in (
            "CAP_TRAILING_INFLOW_25_PERCENT",
            "CAP_EXPECTED_RECEIPTS_15_PERCENT",
            "CAP_APPROVED_INVOICE_70_PERCENT",
            "CAP_HARD_LIMIT_NGN_150000",
        ):
            self.assertIn(reason, eligibility["reasons"])
        self.assertEqual(eligibility["limitAmount"], 27_000)

        offer = await self.client.post(
            "/api/v1/orders/ord_active_01/credit-offers",
            headers={"Idempotency-Key": "offer-active-order-001"},
            json={"requestedPrincipal": 27_000, "pocketContribution": 12_100},
        )
        self.assertEqual(offer.status_code, 201, offer.text)
        offer_id = offer.json()["id"]
        accepted = await self.client.post(
            f"/api/v1/credit-offers/{offer_id}/accept",
            headers={"Idempotency-Key": "accept-active-offer-001"},
            json={
                "acceptTerms": True,
                "authorizationReference": "DEMO-MFA-ACCEPTED",
            },
        )
        self.assertEqual(accepted.status_code, 200, accepted.text)
        self.assertEqual(accepted.json()["status"], "ACCEPTED")
        self.assertIsNone(accepted.json()["supplierPaidAt"])
        original_outstanding = accepted.json()["outstanding"]

        await self.client.post(
            "/api/v1/orders/ord_active_01/dispatch",
            headers={"Idempotency-Key": "credit-order-dispatch"},
            json={},
        )
        otp = (
            await self.client.get(
                "/api/v1/orders/ord_active_01/demo-delivery-otp"
            )
        ).json()["deliveryOtp"]
        await self.client.post(
            "/api/v1/orders/ord_active_01/confirm-delivery",
            headers={"Idempotency-Key": "credit-order-delivery"},
            json={"otp": otp},
        )
        verified = await self.client.post(
            "/api/v1/orders/ord_active_01/verify",
            headers={"Idempotency-Key": "credit-order-verify"},
        )
        self.assertEqual(verified.status_code, 200, verified.text)
        active = await self.client.get(f"/api/v1/credit-offers/{offer_id}")
        self.assertEqual(active.json()["status"], "ACTIVE")
        self.assertIsNotNone(active.json()["supplierPaidAt"])

        receipt_payload = {
            "merchantId": "merchant_demo_001",
            "externalReference": "CORE-TEST-RECEIPT-01",
            "amount": 50_000,
            "source": "wema_settlement",
            "businessPurpose": True,
        }
        posted = await self.client.post(
            "/api/v1/receipts",
            headers={"Idempotency-Key": "receipt-core-test-001"},
            json=receipt_payload,
        )
        replayed = await self.client.post(
            "/api/v1/receipts",
            headers={"Idempotency-Key": "receipt-core-test-001"},
            json=receipt_payload,
        )
        self.assertEqual(posted.status_code, 201, posted.text)
        self.assertEqual(posted.json(), replayed.json())
        self.assertEqual(posted.json()["allocation"]["repayment"], 4_000)
        self.assertEqual(posted.json()["allocation"]["reserve"], 2_300)
        receipt_id = posted.json()["id"]

        reversal_payload = {"reason": "Simulated upstream credit reversal"}
        reversed_receipt = await self.client.post(
            f"/api/v1/receipts/{receipt_id}/reverse",
            headers={"Idempotency-Key": "reverse-core-test-001"},
            json=reversal_payload,
        )
        replayed_reversal = await self.client.post(
            f"/api/v1/receipts/{receipt_id}/reverse",
            headers={"Idempotency-Key": "reverse-core-test-001"},
            json=reversal_payload,
        )
        self.assertEqual(reversed_receipt.status_code, 200, reversed_receipt.text)
        self.assertEqual(reversed_receipt.json(), replayed_reversal.json())
        self.assertEqual(reversed_receipt.json()["status"], "reversed")

        restored_offer = (
            await self.client.get(f"/api/v1/credit-offers/{offer_id}")
        ).json()
        self.assertEqual(restored_offer["outstanding"], original_outstanding)
        await self._assert_all_ledger_events_balance()

    async def _demo_reset_restores_seed(self) -> None:
        reset = await self.client.post("/api/v1/demo/reset")
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(reset.json()["merchantId"], "mer_amara")
        overview = await self.client.get(
            "/api/v1/merchants/merchant_demo_001/overview"
        )
        self.assertEqual(
            overview.json()["activeOrder"]["status"],
            "AWAITING_FUNDING",
        )

    async def _assert_all_ledger_events_balance(self) -> None:
        database = self.app.state.database
        async with database.sessions() as session:
            events = (
                (
                    await session.execute(
                        select(LedgerEvent).options(
                            selectinload(LedgerEvent.entries)
                        )
                    )
                )
                .scalars()
                .all()
            )
            self.assertGreater(len(events), 0)
            for event in events:
                assert_event_balanced(event)


if __name__ == "__main__":
    unittest.main()
