from __future__ import annotations

import uuid
from datetime import datetime

from app.models import LedgerEntry, LedgerEvent


def make_balanced_event(
    *,
    reference: str,
    merchant_id: str,
    entity_type: str,
    entity_id: str,
    event_type: str,
    customer_direction: str,
    amount_kobo: int,
    description: str,
    channel: str,
    status: str,
    occurred_at: datetime,
    debit_account: str,
    credit_account: str,
) -> LedgerEvent:
    if amount_kobo <= 0:
        raise ValueError("Ledger postings must have a positive amount.")
    event = LedgerEvent(
        id=f"led_{uuid.uuid4().hex}",
        reference=reference,
        merchant_id=merchant_id,
        entity_type=entity_type,
        entity_id=entity_id,
        event_type=event_type,
        direction=customer_direction,
        amount_kobo=amount_kobo,
        description=description,
        channel=channel,
        status=status,
        occurred_at=occurred_at,
    )
    event.entries.extend(
        [
            LedgerEntry(
                id=f"entry_{uuid.uuid4().hex}",
                account_code=debit_account,
                side="debit",
                amount_kobo=amount_kobo,
            ),
            LedgerEntry(
                id=f"entry_{uuid.uuid4().hex}",
                account_code=credit_account,
                side="credit",
                amount_kobo=amount_kobo,
            ),
        ]
    )
    assert_event_balanced(event)
    return event


def assert_event_balanced(event: LedgerEvent) -> None:
    debit_kobo = sum(
        entry.amount_kobo for entry in event.entries if entry.side == "debit"
    )
    credit_kobo = sum(
        entry.amount_kobo for entry in event.entries if entry.side == "credit"
    )
    if debit_kobo != credit_kobo:
        raise ValueError(
            f"Ledger event {event.reference} is not balanced: "
            f"debits={debit_kobo}, credits={credit_kobo}."
        )
