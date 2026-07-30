from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.config import Settings, get_settings
from app.database import Database
from app.domain import DomainConflict, DomainNotFound, DomainValidation
from app.routes import router
from app.schemas import ErrorDetail, ErrorResponse, HealthResponse
from app.seed import seed_database


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        database = Database(resolved_settings)
        app.state.database = database
        app.state.settings = resolved_settings
        await database.create_schema()
        async with database.sessions() as session:
            await seed_database(session)
            await session.commit()
        try:
            yield
        finally:
            await database.close()

    app = FastAPI(
        title="Wema MarketFlow Demo API",
        version="1.0.0",
        summary="Verified PPMV restocking workflow demonstration",
        description=(
            "A simulated, hackathon-grade API. It is not a live Wema Bank "
            "product, credit offer, payment rail, SCIDaR integration, identity "
            "service, bureau connection, or Open Banking connection. Seeded "
            "data is fictional and contains no patient or prescription data."
        ),
        lifespan=lifespan,
        openapi_tags=[
            {"name": "merchant", "description": "Fictional merchant views."},
            {
                "name": "catalogue",
                "description": "Simulated generic/OTC supplier catalogue.",
            },
            {"name": "orders", "description": "Restock order queries."},
            {
                "name": "order transitions",
                "description": "Strict, idempotent order-state commands.",
            },
            {
                "name": "restock pocket",
                "description": "Optional 2-5% reserve settings and previews.",
            },
            {
                "name": "finance",
                "description": "Deterministic demo eligibility and credit.",
            },
            {
                "name": "receipts",
                "description": "Idempotent simulated receipt allocation.",
            },
            {
                "name": "operations",
                "description": "Demo reconciliation and pilot control summary.",
            },
            {
                "name": "demo adapters",
                "description": "Explicitly simulated adapter surfaces.",
            },
        ],
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(resolved_settings.cors_origins),
        # Frontend uses header-based demo roles, not cookies.
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=[
            "Accept",
            "Authorization",
            "Content-Type",
            "Idempotency-Key",
            "X-Actor-Role",
            "X-Merchant-ID",
        ],
        expose_headers=["*"],
    )

    @app.exception_handler(DomainNotFound)
    async def not_found_handler(
        _request: Request, exc: DomainNotFound
    ) -> JSONResponse:
        payload = ErrorResponse(
            code=exc.code,
            message=exc.message,
            detail=ErrorDetail(code=exc.code, message=exc.message)
        )
        return JSONResponse(
            status_code=404,
            content=payload.model_dump(mode="json", by_alias=True),
        )

    @app.exception_handler(DomainConflict)
    async def conflict_handler(
        _request: Request, exc: DomainConflict
    ) -> JSONResponse:
        payload = ErrorResponse(
            code=exc.code,
            message=exc.message,
            detail=ErrorDetail(code=exc.code, message=exc.message)
        )
        return JSONResponse(
            status_code=409,
            content=payload.model_dump(mode="json", by_alias=True),
        )

    @app.exception_handler(DomainValidation)
    async def validation_handler(
        _request: Request, exc: DomainValidation
    ) -> JSONResponse:
        payload = ErrorResponse(
            code=exc.code,
            message=exc.message,
            detail=ErrorDetail(code=exc.code, message=exc.message)
        )
        return JSONResponse(
            status_code=422,
            content=payload.model_dump(mode="json", by_alias=True),
        )

    async def health_payload(request: Request) -> HealthResponse:
        database: Database = request.app.state.database
        async with database.sessions() as session:
            await session.execute(text("SELECT 1"))
        return HealthResponse(
            status="ok",
            environment=resolved_settings.environment,
            database="reachable",
            demo_mode=resolved_settings.is_demo,
            timestamp=datetime.now(timezone.utc),
        )

    app.get("/health", response_model=HealthResponse, tags=["health"])(
        health_payload
    )
    app.get(
        "/api/v1/health",
        response_model=HealthResponse,
        include_in_schema=False,
    )(health_payload)
    app.include_router(router)
    return app


app = create_app()
