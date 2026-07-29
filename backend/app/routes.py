from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, Header, Query, Request, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import ActorRole, require_actor
from app.database import Database
from app.domain import DomainConflict, DomainNotFound, OrderStatus
from app.finance_service import (
    accept_credit_offer,
    create_credit_offer,
    decline_credit_offer,
    evaluate_eligibility,
    post_receipt,
    release_pocket,
    reverse_receipt,
    simulate_receipt_allocation,
    update_pocket_settings,
)
from app.idempotency import (
    replay_if_present,
    request_fingerprint,
    store_response,
)
from app.funding_service import (
    confirm_agent_funding_posting,
    create_agent_funding_intent,
)
from app.models import OperationsAlert
from app.open_banking_service import (
    grant_external_read_consent,
    open_banking_comparison,
    revoke_external_read_consent,
)
from app.order_service import (
    cancel_order,
    confirm_delivery,
    create_order,
    delivery_otp_for_order,
    dispatch_order,
    dispute_order,
    fund_order,
    request_refund,
    resolve_order,
    submit_order,
    verify_order,
)
from app.queries import require_merchant, require_offer, require_order, require_receipt
from app.read_service import (
    catalogue_response,
    finance_response,
    operations_response,
    orders_response,
    overview_response,
)
from app.schemas import (
    AcceptCreditOfferRequest,
    CatalogueResponse,
    CreateCreditOfferRequest,
    CreateFundingIntentRequest,
    CreateOrderRequest,
    CreateReceiptRequest,
    CreditOfferRead,
    DeliveryConfirmationRequest,
    DemoResetResponse,
    DemoOtpResponse,
    DispatchOrderRequest,
    DisputeRequest,
    EligibilityDecision,
    FinanceResponse,
    FrontendOfferActionRequest,
    FundOrderRequest,
    FundingIntentRead,
    GrantOpenBankingConsentRequest,
    MerchantProfile,
    OpenBankingComparisonResponse,
    OpenBankingConsentRead,
    OperationsDashboard,
    OrderListResponse,
    OrderRead,
    OverviewResponse,
    PocketRead,
    PocketSimulationRequest,
    PocketSimulationResponse,
    ReceiptRead,
    ReleasePocketRequest,
    ResolveDisputeRequest,
    RevokeOpenBankingConsentRequest,
    ReverseReceiptRequest,
    TradeRecordRead,
    UpdatePocketSettingsRequest,
)
from app.views import (
    credit_offer_to_read,
    demo_meta,
    merchant_to_profile,
    order_to_read,
    pocket_to_read,
    receipt_to_read,
    trade_record_to_read,
)


router = APIRouter(prefix="/api/v1")
ResponseT = TypeVar("ResponseT", bound=BaseModel)
IdempotencyHeader = Annotated[
    str,
    Header(
        alias="Idempotency-Key",
        min_length=8,
        max_length=120,
        description="Unique replay key for this command.",
    ),
]


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    database: Database = request.app.state.database
    async for session in database.session():
        yield session


SessionDep = Annotated[AsyncSession, Depends(get_session)]
AgentActorDep = Annotated[
    ActorRole,
    Depends(require_actor(ActorRole.AGENT)),
]
WemaOpsActorDep = Annotated[
    ActorRole,
    Depends(require_actor(ActorRole.WEMA_OPS)),
]


def _require_open_banking_sandbox(request: Request) -> None:
    if not request.app.state.settings.is_demo:
        raise DomainConflict(
            "OPEN_BANKING_SANDBOX_DISABLED",
            (
                "The optional Open Banking comparison is a synthetic future "
                "sandbox and is disabled outside a demo environment."
            ),
        )


async def _idempotent(
    session: AsyncSession,
    *,
    scope: str,
    key: str,
    payload: BaseModel | dict | None,
    response_type: type[ResponseT],
    operation: Callable[[], Awaitable[ResponseT]],
    status_code: int = 200,
) -> ResponseT:
    fingerprint = request_fingerprint(payload)
    replay = await replay_if_present(
        session,
        scope=scope,
        key=key,
        fingerprint=fingerprint,
        response_type=response_type,
    )
    if replay is not None:
        return replay
    response = await operation()
    await store_response(
        session,
        scope=scope,
        key=key,
        fingerprint=fingerprint,
        response=response,
        status_code=status_code,
    )
    return response


@router.get(
    "/merchants/{merchant_id}",
    response_model=MerchantProfile,
    tags=["merchant"],
)
async def get_merchant(
    merchant_id: str,
    session: SessionDep,
) -> MerchantProfile:
    return merchant_to_profile(await require_merchant(session, merchant_id))


@router.get(
    "/merchants/{merchant_id}/overview",
    response_model=OverviewResponse,
    tags=["merchant"],
)
async def get_overview(
    merchant_id: str,
    session: SessionDep,
) -> OverviewResponse:
    return await overview_response(session, merchant_id)


@router.get(
    "/catalogue",
    response_model=CatalogueResponse,
    tags=["catalogue"],
)
async def get_catalogue(session: SessionDep) -> CatalogueResponse:
    return await catalogue_response(session)


@router.get(
    "/orders",
    response_model=OrderListResponse,
    tags=["orders"],
)
async def list_orders(
    session: SessionDep,
    merchant_id: Annotated[str, Query(alias="merchantId")] = "merchant_demo_001",
) -> OrderListResponse:
    return await orders_response(session, merchant_id)


@router.get(
    "/merchants/{merchant_id}/orders",
    response_model=list[OrderRead],
    tags=["orders"],
)
async def list_merchant_orders(
    merchant_id: str,
    session: SessionDep,
) -> list[OrderRead]:
    return (await orders_response(session, merchant_id)).items


@router.get(
    "/orders/{order_id}",
    response_model=OrderRead,
    tags=["orders"],
)
async def get_order(order_id: str, session: SessionDep) -> OrderRead:
    return order_to_read(await require_order(session, order_id))


@router.post(
    "/orders",
    response_model=OrderRead,
    status_code=status.HTTP_201_CREATED,
    tags=["orders"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_order(
    payload: CreateOrderRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await create_order(session, payload))

    return await _idempotent(
        session,
        scope="orders:create",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
        status_code=status.HTTP_201_CREATED,
    )


@router.post(
    "/orders/{order_id}/submit",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_submit_order(
    order_id: str,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await submit_order(session, order_id))

    payload = {"orderId": order_id, "target": "AWAITING_FUNDING"}
    return await _idempotent(
        session,
        scope=f"order:{order_id}:submit",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/fund",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_fund_order(
    order_id: str,
    payload: FundOrderRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await fund_order(session, order_id, payload))

    return await _idempotent(
        session,
        scope=f"order:{order_id}:fund",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/funding-intents",
    response_model=FundingIntentRead,
    status_code=status.HTTP_201_CREATED,
    tags=["demo adapters"],
)
async def post_agent_funding_intent(
    order_id: str,
    payload: CreateFundingIntentRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
    _actor: AgentActorDep,
) -> FundingIntentRead:
    async def operation() -> FundingIntentRead:
        return await create_agent_funding_intent(session, order_id, payload)

    return await _idempotent(
        session,
        scope=f"order:{order_id}:funding-intent:create",
        key=idempotency_key,
        payload=payload,
        response_type=FundingIntentRead,
        operation=operation,
        status_code=status.HTTP_201_CREATED,
    )


@router.post(
    "/funding-intents/{intent_id}/confirm-posting",
    response_model=FundingIntentRead,
    tags=["demo adapters"],
)
async def post_confirm_agent_funding_intent(
    intent_id: str,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
    _actor: WemaOpsActorDep,
) -> FundingIntentRead:
    async def operation() -> FundingIntentRead:
        return await confirm_agent_funding_posting(session, intent_id)

    payload = {"intentId": intent_id, "target": "POSTED"}
    return await _idempotent(
        session,
        scope=f"funding-intent:{intent_id}:confirm-posting",
        key=idempotency_key,
        payload=payload,
        response_type=FundingIntentRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/dispatch",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.SUPPLIER))],
)
async def post_dispatch_order(
    order_id: str,
    payload: DispatchOrderRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await dispatch_order(session, order_id, payload))

    return await _idempotent(
        session,
        scope=f"order:{order_id}:dispatch",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.get(
    "/orders/{order_id}/demo-delivery-otp",
    response_model=DemoOtpResponse,
    tags=["demo adapters"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def get_demo_delivery_otp(
    order_id: str,
    session: SessionDep,
    request: Request,
) -> DemoOtpResponse:
    if not request.app.state.settings.is_demo:
        raise DomainConflict(
            "DEMO_ENDPOINT_DISABLED",
            "The demo OTP endpoint is disabled outside a demo environment.",
        )
    order = await require_order(session, order_id)
    if (
        OrderStatus(order.status) != OrderStatus.DISPATCHED
        or order.delivery_otp_hash is None
    ):
        raise DomainConflict(
            "DELIVERY_OTP_NOT_AVAILABLE",
            "A demo OTP is only available for a dispatched order.",
        )
    return DemoOtpResponse(
        order_id=order.id,
        delivery_otp=delivery_otp_for_order(order),
        warning="Demo-only code; no live SMS, identity or delivery service is connected.",
        meta=demo_meta("simulated_supplier_delivery"),
    )


@router.post(
    "/orders/{order_id}/confirm-delivery",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_confirm_delivery(
    order_id: str,
    payload: DeliveryConfirmationRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(
            await confirm_delivery(session, order_id, payload)
        )

    return await _idempotent(
        session,
        scope=f"order:{order_id}:confirm-delivery",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/verify",
    response_model=TradeRecordRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.WEMA_OPS))],
)
async def post_verify_order(
    order_id: str,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> TradeRecordRead:
    async def operation() -> TradeRecordRead:
        return trade_record_to_read(await verify_order(session, order_id))

    payload = {"orderId": order_id, "target": "VERIFIED"}
    return await _idempotent(
        session,
        scope=f"order:{order_id}:verify",
        key=idempotency_key,
        payload=payload,
        response_type=TradeRecordRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/cancel",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_cancel_order(
    order_id: str,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await cancel_order(session, order_id))

    payload = {"orderId": order_id, "target": "CANCELLED"}
    return await _idempotent(
        session,
        scope=f"order:{order_id}:cancel",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/request-refund",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_request_refund(
    order_id: str,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await request_refund(session, order_id))

    payload = {"orderId": order_id, "target": "REFUND_PENDING"}
    return await _idempotent(
        session,
        scope=f"order:{order_id}:request-refund",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/dispute",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_dispute_order(
    order_id: str,
    payload: DisputeRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await dispute_order(session, order_id, payload))

    return await _idempotent(
        session,
        scope=f"order:{order_id}:dispute",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/resolve",
    response_model=OrderRead,
    tags=["order transitions"],
    dependencies=[Depends(require_actor(ActorRole.WEMA_OPS))],
)
async def post_resolve_order(
    order_id: str,
    payload: ResolveDisputeRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OrderRead:
    async def operation() -> OrderRead:
        return order_to_read(await resolve_order(session, order_id, payload))

    return await _idempotent(
        session,
        scope=f"order:{order_id}:resolve",
        key=idempotency_key,
        payload=payload,
        response_type=OrderRead,
        operation=operation,
    )


@router.get(
    "/merchants/{merchant_id}/pocket",
    response_model=PocketRead,
    tags=["restock pocket"],
)
async def get_pocket(merchant_id: str, session: SessionDep) -> PocketRead:
    return pocket_to_read((await require_merchant(session, merchant_id)).pocket)


@router.patch(
    "/merchants/{merchant_id}/pocket/settings",
    response_model=PocketRead,
    tags=["restock pocket"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
@router.put(
    "/merchants/{merchant_id}/pocket/settings",
    response_model=PocketRead,
    tags=["restock pocket"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def put_pocket_settings(
    merchant_id: str,
    payload: UpdatePocketSettingsRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> PocketRead:
    async def operation() -> PocketRead:
        merchant = await update_pocket_settings(
            session, merchant_id, payload
        )
        return pocket_to_read(merchant.pocket)

    return await _idempotent(
        session,
        scope=f"merchant:{merchant_id}:pocket-settings",
        key=idempotency_key,
        payload=payload,
        response_type=PocketRead,
        operation=operation,
    )


@router.post(
    "/merchants/{merchant_id}/pocket/simulate",
    response_model=PocketSimulationResponse,
    tags=["restock pocket"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_pocket_simulation(
    merchant_id: str,
    payload: PocketSimulationRequest,
    session: SessionDep,
) -> PocketSimulationResponse:
    return await simulate_receipt_allocation(session, merchant_id, payload)


@router.post(
    "/merchants/{merchant_id}/pocket/release",
    response_model=PocketRead,
    tags=["restock pocket"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_pocket_release(
    merchant_id: str,
    payload: ReleasePocketRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> PocketRead:
    async def operation() -> PocketRead:
        merchant = await release_pocket(session, merchant_id, payload)
        return pocket_to_read(merchant.pocket)

    return await _idempotent(
        session,
        scope=f"merchant:{merchant_id}:pocket-release",
        key=idempotency_key,
        payload=payload,
        response_type=PocketRead,
        operation=operation,
    )


@router.get(
    "/merchants/{merchant_id}/finance",
    response_model=FinanceResponse,
    tags=["finance"],
)
async def get_finance(
    merchant_id: str,
    session: SessionDep,
) -> FinanceResponse:
    return await finance_response(session, merchant_id)


@router.get(
    "/merchants/{merchant_id}/eligibility",
    response_model=EligibilityDecision,
    tags=["finance"],
)
async def get_eligibility(
    merchant_id: str,
    session: SessionDep,
) -> EligibilityDecision:
    return await evaluate_eligibility(session, merchant_id)


@router.get(
    "/merchants/{merchant_id}/open-banking",
    response_model=OpenBankingComparisonResponse,
    tags=["open banking sandbox"],
    dependencies=[
        Depends(
            require_actor(
                ActorRole.MERCHANT,
                ActorRole.WEMA_OPS,
                ActorRole.AUDITOR,
                ActorRole.PRODUCT,
            )
        )
    ],
)
async def get_open_banking_comparison(
    merchant_id: str,
    request: Request,
    session: SessionDep,
) -> OpenBankingComparisonResponse:
    _require_open_banking_sandbox(request)
    return await open_banking_comparison(session, merchant_id)


@router.post(
    "/merchants/{merchant_id}/open-banking/consent",
    response_model=OpenBankingConsentRead,
    tags=["open banking sandbox"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_open_banking_consent(
    merchant_id: str,
    payload: GrantOpenBankingConsentRequest,
    request: Request,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OpenBankingConsentRead:
    _require_open_banking_sandbox(request)

    async def operation() -> OpenBankingConsentRead:
        return await grant_external_read_consent(
            session,
            merchant_id,
            payload,
            idempotency_key=idempotency_key,
        )

    return await _idempotent(
        session,
        scope=f"merchant:{merchant_id}:open-banking-consent:grant",
        key=idempotency_key,
        payload=payload,
        response_type=OpenBankingConsentRead,
        operation=operation,
    )


@router.post(
    "/merchants/{merchant_id}/open-banking/consent/revoke",
    response_model=OpenBankingConsentRead,
    tags=["open banking sandbox"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_revoke_open_banking_consent(
    merchant_id: str,
    payload: RevokeOpenBankingConsentRequest,
    request: Request,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OpenBankingConsentRead:
    _require_open_banking_sandbox(request)

    async def operation() -> OpenBankingConsentRead:
        return await revoke_external_read_consent(
            session,
            merchant_id,
            payload,
            idempotency_key=idempotency_key,
        )

    return await _idempotent(
        session,
        scope=f"merchant:{merchant_id}:open-banking-consent:revoke",
        key=idempotency_key,
        payload=payload,
        response_type=OpenBankingConsentRead,
        operation=operation,
    )


@router.post(
    "/orders/{order_id}/credit-offers",
    response_model=CreditOfferRead,
    status_code=status.HTTP_201_CREATED,
    tags=["finance"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_credit_offer(
    order_id: str,
    payload: CreateCreditOfferRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> CreditOfferRead:
    async def operation() -> CreditOfferRead:
        offer = await create_credit_offer(session, order_id, payload)
        return credit_offer_to_read(offer)

    return await _idempotent(
        session,
        scope=f"order:{order_id}:credit-offer",
        key=idempotency_key,
        payload=payload,
        response_type=CreditOfferRead,
        operation=operation,
        status_code=status.HTTP_201_CREATED,
    )


@router.get(
    "/credit-offers/{offer_id}",
    response_model=CreditOfferRead,
    tags=["finance"],
)
async def get_credit_offer(
    offer_id: str,
    session: SessionDep,
) -> CreditOfferRead:
    return credit_offer_to_read(
        await require_offer(session, offer_id),
        include_supplier_payment=True,
    )


@router.post(
    "/credit-offers/{offer_id}/accept",
    response_model=CreditOfferRead,
    tags=["finance"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_accept_credit_offer(
    offer_id: str,
    payload: AcceptCreditOfferRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> CreditOfferRead:
    async def operation() -> CreditOfferRead:
        offer = await accept_credit_offer(
            session,
            offer_id,
            payload.authorization_reference,
        )
        return credit_offer_to_read(offer, include_supplier_payment=True)

    return await _idempotent(
        session,
        scope=f"credit-offer:{offer_id}:accept",
        key=idempotency_key,
        payload=payload,
        response_type=CreditOfferRead,
        operation=operation,
    )


@router.post(
    "/offers/{offer_id}/accept",
    response_model=EligibilityDecision,
    tags=["finance"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_frontend_accept_offer(
    offer_id: str,
    payload: FrontendOfferActionRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> EligibilityDecision:
    async def operation() -> EligibilityDecision:
        offer = await require_offer(session, offer_id)
        merchant = await require_merchant(session, payload.merchant_id)
        if offer.merchant_id != merchant.id:
            raise DomainConflict(
                "OFFER_MERCHANT_MISMATCH",
                "The offer does not belong to this demo merchant.",
            )
        if payload.authorization_reference is None:
            raise DomainConflict(
                "REPAYMENT_MANDATE_REQUIRED",
                "A separate repayment mandate reference is required.",
            )
        await accept_credit_offer(
            session,
            offer_id,
            payload.authorization_reference,
        )
        return await evaluate_eligibility(session, merchant.id)

    return await _idempotent(
        session,
        scope=f"frontend-offer:{offer_id}:accept",
        key=idempotency_key,
        payload=payload,
        response_type=EligibilityDecision,
        operation=operation,
    )


@router.post(
    "/offers/{offer_id}/decline",
    response_model=EligibilityDecision,
    tags=["finance"],
    dependencies=[Depends(require_actor(ActorRole.MERCHANT))],
)
async def post_frontend_decline_offer(
    offer_id: str,
    payload: FrontendOfferActionRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> EligibilityDecision:
    async def operation() -> EligibilityDecision:
        offer = await require_offer(session, offer_id)
        merchant = await require_merchant(session, payload.merchant_id)
        if offer.merchant_id != merchant.id:
            raise DomainConflict(
                "OFFER_MERCHANT_MISMATCH",
                "The offer does not belong to this demo merchant.",
            )
        await decline_credit_offer(session, offer_id)
        return await evaluate_eligibility(session, merchant.id)

    return await _idempotent(
        session,
        scope=f"frontend-offer:{offer_id}:decline",
        key=idempotency_key,
        payload=payload,
        response_type=EligibilityDecision,
        operation=operation,
    )


@router.post(
    "/receipts",
    response_model=ReceiptRead,
    status_code=status.HTTP_201_CREATED,
    tags=["receipts"],
    dependencies=[Depends(require_actor(ActorRole.WEMA_OPS))],
)
async def post_business_receipt(
    payload: CreateReceiptRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> ReceiptRead:
    async def operation() -> ReceiptRead:
        return receipt_to_read(await post_receipt(session, payload))

    return await _idempotent(
        session,
        scope=f"merchant:{payload.merchant_id}:receipt",
        key=idempotency_key,
        payload=payload,
        response_type=ReceiptRead,
        operation=operation,
        status_code=status.HTTP_201_CREATED,
    )


@router.get(
    "/receipts/{receipt_id}",
    response_model=ReceiptRead,
    tags=["receipts"],
)
async def get_receipt(receipt_id: str, session: SessionDep) -> ReceiptRead:
    return receipt_to_read(await require_receipt(session, receipt_id))


@router.post(
    "/receipts/{receipt_id}/reverse",
    response_model=ReceiptRead,
    tags=["receipts"],
    dependencies=[Depends(require_actor(ActorRole.WEMA_OPS))],
)
async def post_reverse_receipt(
    receipt_id: str,
    payload: ReverseReceiptRequest,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> ReceiptRead:
    async def operation() -> ReceiptRead:
        return receipt_to_read(
            await reverse_receipt(session, receipt_id, payload)
        )

    return await _idempotent(
        session,
        scope=f"receipt:{receipt_id}:reverse",
        key=idempotency_key,
        payload=payload,
        response_type=ReceiptRead,
        operation=operation,
    )


@router.get(
    "/operations/summary",
    response_model=OperationsDashboard,
    tags=["operations"],
    dependencies=[
        Depends(
            require_actor(
                ActorRole.WEMA_OPS,
                ActorRole.AUDITOR,
                ActorRole.PRODUCT,
            )
        )
    ],
)
async def get_operations_summary(
    session: SessionDep,
) -> OperationsDashboard:
    return await operations_response(session)


@router.get(
    "/operations/dashboard",
    response_model=OperationsDashboard,
    tags=["operations"],
    dependencies=[
        Depends(
            require_actor(
                ActorRole.WEMA_OPS,
                ActorRole.AUDITOR,
                ActorRole.PRODUCT,
            )
        )
    ],
)
async def get_operations_dashboard_alias(
    session: SessionDep,
) -> OperationsDashboard:
    return await operations_response(session)


@router.post(
    "/operations/alerts/{alert_id}/resolve",
    response_model=OperationsDashboard,
    tags=["operations"],
    dependencies=[Depends(require_actor(ActorRole.WEMA_OPS))],
)
async def post_resolve_alert(
    alert_id: str,
    session: SessionDep,
    idempotency_key: IdempotencyHeader,
) -> OperationsDashboard:
    async def operation() -> OperationsDashboard:
        alert = (
            await session.execute(
                select(OperationsAlert).where(OperationsAlert.id == alert_id)
            )
        ).scalar_one_or_none()
        if alert is None:
            raise DomainNotFound(
                "OPERATIONS_ALERT_NOT_FOUND",
                f"Operations alert {alert_id!r} was not found.",
            )
        alert.status = "resolved"
        alert.owner = "Current demo operator"
        await session.flush()
        return await operations_response(session)

    payload = {"alertId": alert_id, "target": "resolved"}
    return await _idempotent(
        session,
        scope=f"operations-alert:{alert_id}:resolve",
        key=idempotency_key,
        payload=payload,
        response_type=OperationsDashboard,
        operation=operation,
    )


@router.post(
    "/demo/reset",
    response_model=DemoResetResponse,
    tags=["demo adapters"],
)
async def post_demo_reset(request: Request) -> DemoResetResponse:
    if not request.app.state.settings.is_demo:
        raise DomainConflict(
            "DEMO_ENDPOINT_DISABLED",
            "The reset endpoint is disabled outside a demo environment.",
        )
    database: Database = request.app.state.database
    await database.reset()
    return DemoResetResponse(
        status="reset",
        merchant_id="mer_amara",
        message="Fictional demo data was restored to its seeded state.",
        meta=demo_meta("marketflow_demo_seed"),
    )
