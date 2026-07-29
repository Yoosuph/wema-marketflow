from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Any, TypeVar

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain import DomainConflict
from app.models import IdempotencyRecord


ResponseT = TypeVar("ResponseT", bound=BaseModel)


def request_fingerprint(payload: BaseModel | dict[str, Any] | None) -> str:
    if isinstance(payload, BaseModel):
        value: Any = payload.model_dump(mode="json", by_alias=True)
    else:
        value = payload or {}
    canonical = json.dumps(value, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def replay_if_present(
    session: AsyncSession,
    *,
    scope: str,
    key: str,
    fingerprint: str,
    response_type: type[ResponseT],
) -> ResponseT | None:
    record = (
        await session.execute(
            select(IdempotencyRecord).where(
                IdempotencyRecord.scope == scope,
                IdempotencyRecord.key == key,
            )
        )
    ).scalar_one_or_none()
    if record is None:
        return None
    if record.request_hash != fingerprint:
        raise DomainConflict(
            "IDEMPOTENCY_KEY_REUSED",
            "This idempotency key was already used with a different request.",
        )
    return response_type.model_validate_json(record.response_json)


async def store_response(
    session: AsyncSession,
    *,
    scope: str,
    key: str,
    fingerprint: str,
    response: BaseModel,
    status_code: int = 200,
) -> None:
    session.add(
        IdempotencyRecord(
            id=f"idem_{uuid.uuid4().hex}",
            scope=scope,
            key=key,
            request_hash=fingerprint,
            response_json=response.model_dump_json(by_alias=True),
            status_code=status_code,
            created_at=datetime.now(timezone.utc),
        )
    )
