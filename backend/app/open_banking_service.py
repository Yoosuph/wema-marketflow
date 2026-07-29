from __future__ import annotations

import hashlib
import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain import DomainConflict
from app.finance_service import evaluate_eligibility
from app.models import OpenBankingConsent, OpenBankingConsentEvent
from app.queries import require_merchant
from app.schemas import (
    GrantOpenBankingConsentRequest,
    OpenBankingComparisonResponse,
    OpenBankingConsentEventRead,
    OpenBankingConsentRead,
    RevokeOpenBankingConsentRequest,
)
from app.views import as_utc, demo_meta, naira, now_utc


CONSENT_TYPE = "EXTERNAL_DATA_READ"
CONSENT_PURPOSE = "affordability_read_only"
NOT_REQUESTED = "not_requested"
ACTIVE = "active"
REVOKED = "revoked"
SYNTHETIC_MONTHLY_EXTERNAL_DEBT_KOBO = 8_000_00
DEMO_SOURCE = "optional_future_open_banking_sandbox"


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex}"


def _consent_id(merchant_id: str) -> str:
    digest = hashlib.sha256(merchant_id.encode("utf-8")).hexdigest()[:24]
    return f"obc_{digest}"


async def _get_or_create_consent(
    session: AsyncSession,
    merchant_id: str,
) -> OpenBankingConsent:
    merchant = await require_merchant(session, merchant_id)
    consent = (
        await session.execute(
            select(OpenBankingConsent)
            .where(
                OpenBankingConsent.merchant_id == merchant.id,
                OpenBankingConsent.consent_type == CONSENT_TYPE,
            )
            .options(selectinload(OpenBankingConsent.events))
        )
    ).scalar_one_or_none()
    if consent is not None:
        return consent

    created_at = now_utc()
    consent = OpenBankingConsent(
        id=_consent_id(merchant.id),
        merchant=merchant,
        consent_type=CONSENT_TYPE,
        purpose=CONSENT_PURPOSE,
        status=NOT_REQUESTED,
        version=0,
        synthetic_monthly_external_debt_kobo=(
            SYNTHETIC_MONTHLY_EXTERNAL_DEBT_KOBO
        ),
        created_at=created_at,
        updated_at=created_at,
    )
    session.add(consent)
    await session.flush()
    return consent


def consent_to_read(consent: OpenBankingConsent) -> OpenBankingConsentRead:
    events = sorted(
        consent.events,
        key=lambda event: as_utc(event.occurred_at),
    )
    return OpenBankingConsentRead(
        id=consent.id,
        merchant_id=consent.merchant_id,
        consent_type=consent.consent_type,
        purpose=consent.purpose,
        status=consent.status,
        version=consent.version,
        debit_authority=False,
        granted_at=(
            as_utc(consent.granted_at)
            if consent.granted_at is not None
            else None
        ),
        revoked_at=(
            as_utc(consent.revoked_at)
            if consent.revoked_at is not None
            else None
        ),
        events=[
            OpenBankingConsentEventRead(
                id=event.id,
                event_type=event.event_type,
                previous_status=event.previous_status,
                new_status=event.new_status,
                purpose=event.purpose,
                idempotency_key=event.idempotency_key,
                evidence_reference=event.evidence_reference,
                reason=event.reason,
                occurred_at=as_utc(event.occurred_at),
            )
            for event in events
        ],
        meta=demo_meta(DEMO_SOURCE),
    )


async def grant_external_read_consent(
    session: AsyncSession,
    merchant_id: str,
    payload: GrantOpenBankingConsentRequest,
    *,
    idempotency_key: str,
) -> OpenBankingConsentRead:
    consent = await _get_or_create_consent(session, merchant_id)
    if consent.status == ACTIVE:
        return consent_to_read(consent)
    if consent.status == REVOKED:
        raise DomainConflict(
            "OPEN_BANKING_CONSENT_REVOKED",
            (
                "The prior read-only consent was revoked. A new versioned consent "
                "flow is required before synthetic external data can be used again."
            ),
        )

    occurred_at = now_utc()
    previous_status = consent.status
    consent.status = ACTIVE
    consent.version += 1
    consent.grant_evidence_reference = payload.authorization_reference
    consent.granted_at = occurred_at
    consent.updated_at = occurred_at
    consent.events.append(
        OpenBankingConsentEvent(
            id=_new_id("obevt"),
            event_type="EXTERNAL_DATA_READ_GRANTED",
            previous_status=previous_status,
            new_status=ACTIVE,
            purpose=CONSENT_PURPOSE,
            idempotency_key=idempotency_key,
            evidence_reference=payload.authorization_reference,
            reason=None,
            occurred_at=occurred_at,
        )
    )
    await session.flush()
    return consent_to_read(consent)


async def revoke_external_read_consent(
    session: AsyncSession,
    merchant_id: str,
    payload: RevokeOpenBankingConsentRequest,
    *,
    idempotency_key: str,
) -> OpenBankingConsentRead:
    consent = await _get_or_create_consent(session, merchant_id)
    if consent.status == REVOKED:
        return consent_to_read(consent)
    if consent.status != ACTIVE:
        raise DomainConflict(
            "OPEN_BANKING_CONSENT_NOT_ACTIVE",
            "No active read-only Open Banking consent is available to revoke.",
        )

    occurred_at = now_utc()
    previous_status = consent.status
    consent.status = REVOKED
    consent.version += 1
    consent.revoked_at = occurred_at
    consent.updated_at = occurred_at
    consent.events.append(
        OpenBankingConsentEvent(
            id=_new_id("obevt"),
            event_type="EXTERNAL_DATA_READ_REVOKED",
            previous_status=previous_status,
            new_status=REVOKED,
            purpose=CONSENT_PURPOSE,
            idempotency_key=idempotency_key,
            evidence_reference=None,
            reason=payload.reason,
            occurred_at=occurred_at,
        )
    )
    await session.flush()
    return consent_to_read(consent)


def _money_to_kobo(value: int | float) -> int:
    return int(Decimal(str(value)) * 100)


async def open_banking_comparison(
    session: AsyncSession,
    merchant_id: str,
) -> OpenBankingComparisonResponse:
    consent = await _get_or_create_consent(session, merchant_id)
    primary_decision = await evaluate_eligibility(session, merchant_id)
    wema_only_limit_kobo = _money_to_kobo(primary_decision.limit_amount)
    comparison_available = consent.status == ACTIVE

    if comparison_available:
        obligation_kobo = consent.synthetic_monthly_external_debt_kobo
        after_limit_kobo = max(wema_only_limit_kobo - obligation_kobo, 0)
        reduction_kobo = wema_only_limit_kobo - after_limit_kobo
        reason = (
            "LIMITED_BY_EXTERNAL_OBLIGATIONS"
            if reduction_kobo > 0
            else "EXTERNAL_OBLIGATION_NO_LIMIT_CHANGE"
        )
    else:
        obligation_kobo = None
        after_limit_kobo = None
        reduction_kobo = None
        reason = None

    return OpenBankingComparisonResponse(
        consent=consent_to_read(consent),
        comparison_available=comparison_available,
        external_data_status=(
            "synthetic_available" if comparison_available else "unavailable"
        ),
        wema_only_limit=naira(wema_only_limit_kobo),
        synthetic_monthly_external_debt_obligation=(
            naira(obligation_kobo) if obligation_kobo is not None else None
        ),
        before_limit=(
            naira(wema_only_limit_kobo) if comparison_available else None
        ),
        after_limit=(
            naira(after_limit_kobo)
            if after_limit_kobo is not None
            else None
        ),
        reduction=(
            naira(reduction_kobo) if reduction_kobo is not None else None
        ),
        reason=reason,
        debit_authority=False,
        primary_eligibility_unchanged=True,
        notice=(
            "Optional future Open Banking sandbox comparison using synthetic "
            "external obligations. It is not a production connection, payment "
            "instruction, repayment mandate or debit authority."
        ),
        meta=demo_meta(DEMO_SOURCE),
    )
