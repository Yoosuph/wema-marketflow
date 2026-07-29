# MarketFlow frontend API contract

The frontend reads `VITE_API_URL` (default `/api/v1`) and
`VITE_MERCHANT_ID` (default `mer_amara`). It sends JSON, `X-Merchant-ID`, and
cookie credentials. Every non-GET request receives a unique
`Idempotency-Key`.

All integration metadata rendered by the product must retain:

```json
{
  "mode": "simulated",
  "productionConnection": false,
  "generatedAt": "ISO-8601 timestamp",
  "source": "adapter label"
}
```

## Read endpoints

| Method | Endpoint | Frontend expectation |
| --- | --- | --- |
| GET | `/merchants/{merchantId}` | `MerchantProfile` |
| GET | `/merchants/{merchantId}/overview` | `OverviewResponse` |
| GET | `/catalogue` | `CatalogueResponse` |
| GET | `/orders?merchantId={merchantId}` | `{ items: OrderRead[], meta }` |
| GET | `/orders/{orderId}` | `OrderRead` |
| GET | `/orders/{orderId}/demo-delivery-otp` | `DemoOtpResponse`; demo only and only while `DISPATCHED` |
| GET | `/merchants/{merchantId}/pocket` | `PocketRead` |
| GET | `/merchants/{merchantId}/finance` | `FinanceResponse` |
| GET | `/operations/summary` | `OperationsDashboard` |

## Commands

| Method | Endpoint | Request | Response |
| --- | --- | --- | --- |
| POST | `/orders` | `{ merchantId, supplierId, items: [{ skuId, quantity }], fulfillmentMethod }` | `OrderRead` in `DRAFT` |
| POST | `/orders/{id}/submit` | no body | `OrderRead` in `AWAITING_FUNDING` |
| POST | `/orders/{id}/fund` | `{ fundingSource, pocketAmount, settlementAmount }`; one source must equal the exact order total | `OrderRead` in `FUNDED` |
| POST | `/orders/{id}/dispatch` | `{}` | `OrderRead` in `DISPATCHED` |
| POST | `/orders/{id}/confirm-delivery` | `{ otp }` | `OrderRead` in `DELIVERED` |
| POST | `/orders/{id}/verify` | no body | `TradeRecordRead`; frontend then reloads `OrderRead` |
| PUT | `/merchants/{merchantId}/pocket/settings` | `{ autoReserveEnabled, reservePercentage, dailyCap, protectedMinimum }` | `PocketRead` |
| POST | `/merchants/{merchantId}/pocket/release` | `{ amount, reason }` | `PocketRead` |
| POST | `/credit-offers/{offerId}/accept` | `{ acceptTerms: true, authorizationReference }` | `CreditOfferRead`; frontend then reloads `FinanceResponse` |

Pocket `reservePercentage` is `0` when disabled and one of `2`, `3`, `4`, or
`5` when enabled. Open Banking state is read-only affordability evidence and
never represents payment or debit authority.

## Deliberately read-only

The current API exposes no offer-decline or operations-alert-resolution
command. The frontend does not call invented endpoints:

- Offer decline is available only in local preview mode.
- Operations alerts show a disabled `Read-only` action against the live API.

## Errors and data boundaries

The client accepts direct JSON payloads or an outer `{ "data": ... }` wrapper.
Errors should use a top-level `code` and `message`; an optional
`detail.message` is also displayed. Expected state and validation failures use
`409` or `422`.

Catalogue and order payloads contain approved fictional generic/OTC trade
stock only. No patient, prescription, diagnosis, clinical, or social-contact
data belongs in this contract.
