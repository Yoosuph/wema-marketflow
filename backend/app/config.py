from __future__ import annotations

import os
from dataclasses import dataclass


def _split_csv(value: str) -> tuple[str, ...]:
    return tuple(item.strip() for item in value.split(",") if item.strip())


@dataclass(frozen=True, slots=True)
class Settings:
    environment: str
    database_url: str
    cors_origins: tuple[str, ...]

    @property
    def is_demo(self) -> bool:
        return self.environment != "production"


def get_settings() -> Settings:
    return Settings(
        environment=os.getenv("MARKETFLOW_ENV", "development"),
        database_url=os.getenv(
            "MARKETFLOW_DATABASE_URL",
            "sqlite+aiosqlite:///./marketflow.db",
        ),
        cors_origins=_split_csv(
            os.getenv(
                "MARKETFLOW_CORS_ORIGINS",
                "http://localhost:5173,https://wema-marketflow-yoosuph.netlify.app",
            )
        ),
    )

