from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain import DomainNotFound
from app.models import (
    CatalogItem,
    CreditOffer,
    Merchant,
    Order,
    Receipt,
    Supplier,
)


ORDER_OPTIONS = (
    selectinload(Order.supplier),
    selectinload(Order.lines),
    selectinload(Order.events),
    selectinload(Order.trade_record),
    selectinload(Order.credit_offer),
)


def canonical_merchant_id(merchant_id: str) -> str:
    return {
        "merchant_demo_001": "mer_amara",
    }.get(merchant_id, merchant_id)


async def require_merchant(
    session: AsyncSession,
    merchant_id: str,
) -> Merchant:
    canonical_id = canonical_merchant_id(merchant_id)
    merchant = (
        await session.execute(
            select(Merchant)
            .where(Merchant.id == canonical_id)
            .options(
                selectinload(Merchant.pocket),
                selectinload(Merchant.credit_offers),
            )
        )
    ).scalar_one_or_none()
    if merchant is None:
        raise DomainNotFound(
            "MERCHANT_NOT_FOUND",
            f"Merchant {merchant_id!r} was not found.",
        )
    return merchant


async def require_supplier(
    session: AsyncSession,
    supplier_id: str,
) -> Supplier:
    supplier = (
        await session.execute(
            select(Supplier).where(Supplier.id == supplier_id)
        )
    ).scalar_one_or_none()
    if supplier is None:
        raise DomainNotFound(
            "SUPPLIER_NOT_FOUND",
            f"Supplier {supplier_id!r} was not found.",
        )
    return supplier


async def require_catalogue_items(
    session: AsyncSession,
    item_ids: list[str],
) -> dict[str, CatalogItem]:
    items = (
        (
            await session.execute(
                select(CatalogItem)
                .where(CatalogItem.id.in_(item_ids))
                .options(selectinload(CatalogItem.supplier))
            )
        )
        .scalars()
        .all()
    )
    by_id = {item.id: item for item in items}
    missing = sorted(set(item_ids) - set(by_id))
    if missing:
        raise DomainNotFound(
            "CATALOGUE_ITEM_NOT_FOUND",
            f"Catalogue item(s) not found: {', '.join(missing)}.",
        )
    return by_id


async def require_order(session: AsyncSession, order_id: str) -> Order:
    order = (
        await session.execute(
            select(Order).where(Order.id == order_id).options(*ORDER_OPTIONS)
        )
    ).scalar_one_or_none()
    if order is None:
        raise DomainNotFound(
            "ORDER_NOT_FOUND",
            f"Order {order_id!r} was not found.",
        )
    return order


async def require_offer(session: AsyncSession, offer_id: str) -> CreditOffer:
    offer = (
        await session.execute(
            select(CreditOffer)
            .where(CreditOffer.id == offer_id)
            .options(
                selectinload(CreditOffer.merchant).selectinload(Merchant.pocket),
                selectinload(CreditOffer.order).selectinload(Order.supplier),
                selectinload(CreditOffer.order).selectinload(Order.events),
                selectinload(CreditOffer.order).selectinload(Order.lines),
            )
        )
    ).scalar_one_or_none()
    if offer is None:
        raise DomainNotFound(
            "CREDIT_OFFER_NOT_FOUND",
            f"Credit offer {offer_id!r} was not found.",
        )
    return offer


async def require_receipt(session: AsyncSession, receipt_id: str) -> Receipt:
    receipt = (
        await session.execute(
            select(Receipt)
            .where(Receipt.id == receipt_id)
            .options(
                selectinload(Receipt.merchant).selectinload(Merchant.pocket),
                selectinload(Receipt.facility),
            )
        )
    ).scalar_one_or_none()
    if receipt is None:
        raise DomainNotFound(
            "RECEIPT_NOT_FOUND",
            f"Receipt {receipt_id!r} was not found.",
        )
    return receipt
