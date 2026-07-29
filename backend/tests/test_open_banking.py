from __future__ import annotations

import asyncio
import tempfile
import unittest
from pathlib import Path

from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.config import Settings
from app.main import create_app
from app.models import (
    LedgerEvent,
    Merchant,
    OpenBankingConsentEvent,
    Receipt,
)


class OpenBankingSandboxTests(unittest.TestCase):
    def test_consent_comparison_and_revocation_are_isolated(self) -> None:
        asyncio.run(self._run_consent_journey())

    async def _run_consent_journey(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "open-banking-test.db"
            app = create_app(
                Settings(
                    environment="test",
                    database_url=f"sqlite+aiosqlite:///{database_path}",
                    cors_origins=(),
                )
            )
            lifespan = app.router.lifespan_context(app)
            await lifespan.__aenter__()
            client = AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://test",
                headers={"X-Actor-Role": "merchant"},
            )
            try:
                merchant_id = "merchant_demo_001"
                base_path = (
                    f"/api/v1/merchants/{merchant_id}/open-banking"
                )
                eligibility_path = (
                    f"/api/v1/merchants/{merchant_id}/eligibility"
                )

                primary_before_response = await client.get(eligibility_path)
                self.assertEqual(primary_before_response.status_code, 200)
                primary_before = primary_before_response.json()
                money_before = await self._money_state(app)

                unavailable = await client.get(base_path)
                self.assertEqual(unavailable.status_code, 200)
                unavailable_body = unavailable.json()
                self.assertEqual(
                    unavailable_body["meta"]["source"],
                    "optional_future_open_banking_sandbox",
                )
                self.assertFalse(
                    unavailable_body["meta"]["productionConnection"]
                )
                self.assertFalse(unavailable_body["comparisonAvailable"])
                self.assertEqual(
                    unavailable_body["externalDataStatus"], "unavailable"
                )
                self.assertEqual(
                    unavailable_body["wemaOnlyLimit"],
                    primary_before["limitAmount"],
                )
                self.assertIsNone(
                    unavailable_body[
                        "syntheticMonthlyExternalDebtObligation"
                    ]
                )
                self.assertIsNone(unavailable_body["beforeLimit"])
                self.assertIsNone(unavailable_body["afterLimit"])
                self.assertIsNone(unavailable_body["reduction"])
                self.assertIsNone(unavailable_body["reason"])
                self.assertFalse(unavailable_body["debitAuthority"])
                self.assertTrue(
                    unavailable_body["primaryEligibilityUnchanged"]
                )
                self.assertEqual(
                    unavailable_body["consent"]["status"], "not_requested"
                )
                self.assertEqual(
                    unavailable_body["consent"]["consentType"],
                    "EXTERNAL_DATA_READ",
                )
                self.assertEqual(
                    unavailable_body["consent"]["purpose"],
                    "affordability_read_only",
                )
                self.assertFalse(
                    unavailable_body["consent"]["debitAuthority"]
                )
                self.assertEqual(unavailable_body["consent"]["events"], [])

                revoke_without_consent = await client.post(
                    f"{base_path}/consent/revoke",
                    headers={
                        "Idempotency-Key": "ob-revoke-before-active"
                    },
                    json={"reason": "No longer required"},
                )
                self.assertEqual(revoke_without_consent.status_code, 409)
                self.assertEqual(
                    revoke_without_consent.json()["code"],
                    "OPEN_BANKING_CONSENT_NOT_ACTIVE",
                )

                grant_payload = {
                    "purpose": "affordability_read_only",
                    "acceptConsent": True,
                    "authorizationReference": "DEMO-OB-MFA-001",
                }
                grant_headers = {
                    "Idempotency-Key": "ob-consent-grant-001"
                }
                granted = await client.post(
                    f"{base_path}/consent",
                    headers=grant_headers,
                    json=grant_payload,
                )
                replayed_grant = await client.post(
                    f"{base_path}/consent",
                    headers=grant_headers,
                    json=grant_payload,
                )
                self.assertEqual(granted.status_code, 200, granted.text)
                self.assertEqual(granted.json(), replayed_grant.json())
                granted_body = granted.json()
                self.assertEqual(granted_body["status"], "active")
                self.assertEqual(granted_body["version"], 1)
                self.assertFalse(granted_body["debitAuthority"])
                self.assertEqual(len(granted_body["events"]), 1)
                grant_event = granted_body["events"][0]
                self.assertEqual(
                    grant_event["eventType"],
                    "EXTERNAL_DATA_READ_GRANTED",
                )
                self.assertEqual(
                    grant_event["previousStatus"], "not_requested"
                )
                self.assertEqual(grant_event["newStatus"], "active")
                self.assertEqual(
                    grant_event["idempotencyKey"],
                    grant_headers["Idempotency-Key"],
                )

                active = (await client.get(base_path)).json()
                self.assertTrue(active["comparisonAvailable"])
                self.assertEqual(
                    active["externalDataStatus"], "synthetic_available"
                )
                self.assertEqual(
                    active["beforeLimit"], primary_before["limitAmount"]
                )
                self.assertEqual(
                    active["syntheticMonthlyExternalDebtObligation"], 8_000
                )
                expected_after = max(
                    float(active["beforeLimit"]) - 8_000,
                    0,
                )
                self.assertEqual(float(active["afterLimit"]), expected_after)
                self.assertEqual(
                    float(active["reduction"]),
                    float(active["beforeLimit"]) - expected_after,
                )
                self.assertEqual(
                    active["reason"], "LIMITED_BY_EXTERNAL_OBLIGATIONS"
                )

                semantic_replay = await client.post(
                    f"{base_path}/consent",
                    headers={
                        "Idempotency-Key": "ob-consent-grant-002"
                    },
                    json=grant_payload,
                )
                self.assertEqual(semantic_replay.status_code, 200)
                self.assertEqual(len(semantic_replay.json()["events"]), 1)

                primary_while_active = (await client.get(eligibility_path)).json()
                self.assertEqual(primary_while_active, primary_before)
                self.assertEqual(await self._money_state(app), money_before)

                revoke_payload = {
                    "reason": "Merchant withdrew synthetic read consent"
                }
                revoke_headers = {
                    "Idempotency-Key": "ob-consent-revoke-001"
                }
                revoked = await client.post(
                    f"{base_path}/consent/revoke",
                    headers=revoke_headers,
                    json=revoke_payload,
                )
                replayed_revoke = await client.post(
                    f"{base_path}/consent/revoke",
                    headers=revoke_headers,
                    json=revoke_payload,
                )
                self.assertEqual(revoked.status_code, 200, revoked.text)
                self.assertEqual(revoked.json(), replayed_revoke.json())
                revoked_body = revoked.json()
                self.assertEqual(revoked_body["status"], "revoked")
                self.assertEqual(revoked_body["version"], 2)
                self.assertEqual(len(revoked_body["events"]), 2)
                revoke_event = revoked_body["events"][1]
                self.assertEqual(
                    revoke_event["eventType"],
                    "EXTERNAL_DATA_READ_REVOKED",
                )
                self.assertEqual(revoke_event["previousStatus"], "active")
                self.assertEqual(revoke_event["newStatus"], "revoked")
                self.assertEqual(
                    revoke_event["reason"], revoke_payload["reason"]
                )

                unavailable_after_revoke = (await client.get(base_path)).json()
                self.assertFalse(
                    unavailable_after_revoke["comparisonAvailable"]
                )
                self.assertEqual(
                    unavailable_after_revoke["externalDataStatus"],
                    "unavailable",
                )
                self.assertIsNone(
                    unavailable_after_revoke[
                        "syntheticMonthlyExternalDebtObligation"
                    ]
                )
                self.assertIsNone(unavailable_after_revoke["beforeLimit"])
                self.assertIsNone(unavailable_after_revoke["afterLimit"])
                self.assertIsNone(unavailable_after_revoke["reduction"])
                self.assertIsNone(unavailable_after_revoke["reason"])

                regrant = await client.post(
                    f"{base_path}/consent",
                    headers={
                        "Idempotency-Key": "ob-consent-regrant-001"
                    },
                    json=grant_payload,
                )
                self.assertEqual(regrant.status_code, 409)
                self.assertEqual(
                    regrant.json()["code"],
                    "OPEN_BANKING_CONSENT_REVOKED",
                )

                primary_after = (await client.get(eligibility_path)).json()
                self.assertEqual(primary_after, primary_before)
                self.assertEqual(await self._money_state(app), money_before)
                self.assertEqual(await self._consent_event_count(app), 2)
            finally:
                await client.aclose()
                await lifespan.__aexit__(None, None, None)

    async def _money_state(self, app) -> tuple[int, int, int, int, int]:
        database = app.state.database
        async with database.sessions() as session:
            merchant = (
                await session.execute(
                    select(Merchant)
                    .where(Merchant.id == "mer_amara")
                    .options(selectinload(Merchant.pocket))
                )
            ).scalar_one()
            ledger_count = (
                await session.execute(select(func.count(LedgerEvent.id)))
            ).scalar_one()
            receipt_count = (
                await session.execute(select(func.count(Receipt.id)))
            ).scalar_one()
            return (
                merchant.settlement_balance_kobo,
                merchant.pocket.balance_kobo,
                merchant.pocket.reserved_kobo,
                int(ledger_count),
                int(receipt_count),
            )

    async def _consent_event_count(self, app) -> int:
        database = app.state.database
        async with database.sessions() as session:
            count = (
                await session.execute(
                    select(func.count(OpenBankingConsentEvent.id))
                )
            ).scalar_one()
            return int(count)


if __name__ == "__main__":
    unittest.main()
