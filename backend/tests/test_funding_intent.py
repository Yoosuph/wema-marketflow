from __future__ import annotations

import asyncio
import tempfile
import unittest
from pathlib import Path

from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.config import Settings
from app.ledger import assert_event_balanced
from app.main import create_app
from app.models import DemoAgent, FundingIntent, LedgerEvent, Merchant, Receipt


class FundingIntentTests(unittest.TestCase):
    def test_agent_intent_requires_independent_posting(self) -> None:
        asyncio.run(self._run_funding_journey())

    async def _run_funding_journey(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "funding-intent-test.db"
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
            )
            try:
                order_id = "ord_active_01"
                order_path = f"/api/v1/orders/{order_id}"
                intent_path = f"{order_path}/funding-intents"
                order_before = (await client.get(order_path)).json()
                amount = int(order_before["totals"]["total"])
                state_before = await self._financial_state(app)

                wrong_role = await client.post(
                    intent_path,
                    headers={
                        "Idempotency-Key": "intent-wrong-role-001",
                        "X-Actor-Role": "merchant",
                    },
                    json={
                        "agentId": "agt_oyingbo_01",
                        "amount": amount,
                    },
                )
                self.assertEqual(wrong_role.status_code, 403)
                self.assertEqual(
                    wrong_role.json()["detail"]["code"],
                    "ACTOR_ROLE_FORBIDDEN",
                )

                offline_agent = await client.post(
                    intent_path,
                    headers={
                        "Idempotency-Key": "intent-offline-agent-001",
                        "X-Actor-Role": "agent",
                    },
                    json={
                        "agentId": "agt_oyingbo_02",
                        "amount": amount,
                    },
                )
                self.assertEqual(offline_agent.status_code, 409)
                self.assertEqual(
                    offline_agent.json()["code"],
                    "AGENT_NOT_ONLINE",
                )

                mismatched = await client.post(
                    intent_path,
                    headers={
                        "Idempotency-Key": "intent-amount-mismatch-001",
                        "X-Actor-Role": "agent",
                    },
                    json={
                        "agentId": "agt_oyingbo_01",
                        "amount": amount - 1,
                    },
                )
                self.assertEqual(mismatched.status_code, 422)
                self.assertEqual(
                    mismatched.json()["code"],
                    "FUNDING_INTENT_AMOUNT_MISMATCH",
                )

                intent_payload = {
                    "agentId": "agt_oyingbo_01",
                    "amount": amount,
                }
                create_headers = {
                    "Idempotency-Key": "intent-create-valid-001",
                    "X-Actor-Role": "agent",
                }
                pending = await client.post(
                    intent_path,
                    headers=create_headers,
                    json=intent_payload,
                )
                replayed_pending = await client.post(
                    intent_path,
                    headers=create_headers,
                    json=intent_payload,
                )
                self.assertEqual(pending.status_code, 201, pending.text)
                self.assertEqual(pending.json(), replayed_pending.json())
                pending_body = pending.json()
                self.assertEqual(pending_body["orderId"], order_id)
                self.assertEqual(
                    pending_body["orderReference"],
                    order_before["reference"],
                )
                self.assertEqual(
                    pending_body["agentId"], "agt_oyingbo_01"
                )
                self.assertEqual(
                    pending_body["agentName"], "Oyingbo Wema Agent 01"
                )
                self.assertEqual(pending_body["amount"], amount)
                self.assertEqual(pending_body["status"], "POSTING_PENDING")
                self.assertIsNone(pending_body["postingReference"])
                self.assertIsNone(pending_body["postedAt"])
                self.assertIn(
                    "No money has moved",
                    pending_body["customerMessage"],
                )
                self.assertEqual(
                    pending_body["meta"]["source"],
                    "simulated_wema_agent_cash_posting",
                )
                self.assertFalse(
                    pending_body["meta"]["productionConnection"]
                )

                duplicate = await client.post(
                    intent_path,
                    headers={
                        "Idempotency-Key": "intent-create-duplicate-002",
                        "X-Actor-Role": "agent",
                    },
                    json=intent_payload,
                )
                self.assertEqual(duplicate.status_code, 409)
                self.assertEqual(
                    duplicate.json()["code"],
                    "FUNDING_INTENT_ALREADY_EXISTS",
                )

                order_pending = (await client.get(order_path)).json()
                self.assertEqual(
                    order_pending["status"], "AWAITING_FUNDING"
                )
                self.assertEqual(order_pending["funding"]["shortfall"], amount)
                state_pending = await self._financial_state(app)
                for field in (
                    "settlement_balance_kobo",
                    "agent_cash_in_today_kobo",
                    "ledger_count",
                    "receipt_count",
                ):
                    self.assertEqual(state_pending[field], state_before[field])
                self.assertEqual(state_pending["intent_count"], 1)

                dispatch_pending = await client.post(
                    f"{order_path}/dispatch",
                    headers={
                        "Idempotency-Key": "intent-dispatch-pending-001",
                        "X-Actor-Role": "supplier",
                    },
                    json={},
                )
                self.assertEqual(dispatch_pending.status_code, 409)
                self.assertEqual(
                    dispatch_pending.json()["code"],
                    "FUNDING_HOLD_EVIDENCE_MISSING",
                )

                intent_id = pending_body["id"]
                confirmation_path = (
                    f"/api/v1/funding-intents/{intent_id}/confirm-posting"
                )
                wrong_confirmation_role = await client.post(
                    confirmation_path,
                    headers={
                        "Idempotency-Key": "intent-confirm-wrong-role-001",
                        "X-Actor-Role": "agent",
                    },
                )
                self.assertEqual(wrong_confirmation_role.status_code, 403)
                self.assertEqual(
                    wrong_confirmation_role.json()["detail"]["code"],
                    "ACTOR_ROLE_FORBIDDEN",
                )

                confirm_headers = {
                    "Idempotency-Key": "intent-confirm-valid-001",
                    "X-Actor-Role": "wema_ops",
                }
                posted = await client.post(
                    confirmation_path,
                    headers=confirm_headers,
                )
                replayed_posting = await client.post(
                    confirmation_path,
                    headers=confirm_headers,
                )
                self.assertEqual(posted.status_code, 200, posted.text)
                self.assertEqual(posted.json(), replayed_posting.json())
                posted_body = posted.json()
                self.assertEqual(posted_body["status"], "POSTED")
                self.assertIsNotNone(posted_body["postingReference"])
                self.assertTrue(
                    posted_body["postingReference"].startswith("CORE-DEMO-")
                )
                self.assertIsNotNone(posted_body["postedAt"])
                self.assertIn(
                    "Exact order funds are held",
                    posted_body["customerMessage"],
                )
                self.assertIn(
                    "supplier has not been paid",
                    posted_body["customerMessage"],
                )

                order_posted = (await client.get(order_path)).json()
                self.assertEqual(order_posted["status"], "FUNDED")
                self.assertEqual(order_posted["funding"]["shortfall"], 0)
                self.assertEqual(
                    order_posted["funding"]["settlementAmount"], amount
                )
                self.assertEqual(
                    order_posted["timeline"][-1]["label"],
                    "Agent cash posting confirmed",
                )

                state_posted = await self._financial_state(app)
                self.assertEqual(
                    state_posted["settlement_balance_kobo"],
                    state_before["settlement_balance_kobo"],
                )
                self.assertEqual(
                    state_posted["agent_cash_in_today_kobo"],
                    state_before["agent_cash_in_today_kobo"] + amount * 100,
                )
                self.assertEqual(
                    state_posted["ledger_count"],
                    state_before["ledger_count"] + 2,
                )
                self.assertEqual(
                    state_posted["receipt_count"],
                    state_before["receipt_count"],
                )
                self.assertEqual(state_posted["intent_count"], 1)

                funding_events = await self._funding_events(app, intent_id)
                self.assertEqual(len(funding_events), 2)
                self.assertEqual(
                    {event.event_type for event in funding_events},
                    {"DEPOSIT", "ADJUSTMENT"},
                )
                for event in funding_events:
                    assert_event_balanced(event)

                semantic_replay = await client.post(
                    confirmation_path,
                    headers={
                        "Idempotency-Key": "intent-confirm-valid-002",
                        "X-Actor-Role": "wema_ops",
                    },
                )
                self.assertEqual(semantic_replay.status_code, 200)
                self.assertEqual(
                    semantic_replay.json()["postingReference"],
                    posted_body["postingReference"],
                )
                self.assertEqual(
                    await self._financial_state(app),
                    state_posted,
                )
            finally:
                await client.aclose()
                await lifespan.__aexit__(None, None, None)

    async def _financial_state(self, app) -> dict[str, int]:
        database = app.state.database
        async with database.sessions() as session:
            merchant = (
                await session.execute(
                    select(Merchant).where(Merchant.id == "mer_amara")
                )
            ).scalar_one()
            agent = (
                await session.execute(
                    select(DemoAgent).where(
                        DemoAgent.id == "agt_oyingbo_01"
                    )
                )
            ).scalar_one()
            ledger_count = (
                await session.execute(select(func.count(LedgerEvent.id)))
            ).scalar_one()
            receipt_count = (
                await session.execute(select(func.count(Receipt.id)))
            ).scalar_one()
            intent_count = (
                await session.execute(select(func.count(FundingIntent.id)))
            ).scalar_one()
            return {
                "settlement_balance_kobo": merchant.settlement_balance_kobo,
                "agent_cash_in_today_kobo": agent.cash_in_today_kobo,
                "ledger_count": int(ledger_count),
                "receipt_count": int(receipt_count),
                "intent_count": int(intent_count),
            }

    async def _funding_events(
        self,
        app,
        intent_id: str,
    ) -> list[LedgerEvent]:
        database = app.state.database
        async with database.sessions() as session:
            return list(
                (
                    await session.execute(
                        select(LedgerEvent)
                        .where(
                            LedgerEvent.entity_type == "funding_intent",
                            LedgerEvent.entity_id == intent_id,
                        )
                        .options(selectinload(LedgerEvent.entries))
                    )
                )
                .scalars()
                .all()
            )


if __name__ == "__main__":
    unittest.main()
