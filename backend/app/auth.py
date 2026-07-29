from __future__ import annotations

from collections.abc import Callable, Coroutine
from enum import StrEnum
from typing import Annotated, Any

from fastapi import Header, HTTPException, status


class ActorRole(StrEnum):
    MERCHANT = "merchant"
    AGENT = "agent"
    SUPPLIER = "supplier"
    WEMA_OPS = "wema_ops"
    AUDITOR = "auditor"
    PRODUCT = "product"


ActorRoleHeader = Annotated[
    ActorRole,
    Header(
        alias="X-Actor-Role",
        description="Explicit fictional actor used to enforce the demo role matrix.",
    ),
]


def require_actor(
    *allowed: ActorRole,
) -> Callable[[ActorRoleHeader], Coroutine[Any, Any, ActorRole]]:
    async def dependency(actor_role: ActorRoleHeader) -> ActorRole:
        if actor_role not in allowed:
            permitted = ", ".join(role.value for role in allowed)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "ACTOR_ROLE_FORBIDDEN",
                    "message": (
                        f"The {actor_role.value} demo actor cannot perform this "
                        f"action. Switch to: {permitted}."
                    ),
                },
            )
        return actor_role

    return dependency

