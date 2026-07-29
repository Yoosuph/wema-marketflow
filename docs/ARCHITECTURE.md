# MarketFlow MVP Architecture

## Runtime

```text
React + TypeScript (Vite)
        |
        | JSON over /api/v1
        v
FastAPI + Pydantic 2
        |
        | async SQLAlchemy
        v
SQLite demo database
```

The browser never talks directly to a bank-core, identity, bureau, Open Banking or
supplier system. FastAPI exposes simulated adapters with explicit `demo` metadata so
the UI cannot mistake seeded events for production integrations.

## Domain boundaries

- **Merchant:** identity, KYC tier and protected-balance preferences.
- **Restock pocket:** opt-in rule for qualifying Wema business receipts.
- **Supplier catalogue:** approved suppliers, SKUs and price bands.
- **Order:** immutable commercial intent and lifecycle state.
- **Ledger event:** idempotent funding, settlement, receipt, reserve, repayment and
  reversal record.
- **Trade record:** created only after invoice, Wema settlement and delivery evidence.
- **Eligibility decision:** deterministic inputs, limit and human-readable reason codes.
- **Credit facility:** separately accepted, supplier-paid and receipt-serviced.
- **Operations:** exceptions, reconciliation state, pilot metrics and audit trail.

## Order state machine

```text
DRAFT
  -> AWAITING_FUNDING
  -> FUNDED
  -> DISPATCHED
  -> DELIVERED
  -> VERIFIED

AWAITING_FUNDING -> CANCELLED
FUNDED -> REFUND_PENDING -> CANCELLED
DISPATCHED -> DISPUTED -> RESOLVED
```

An endpoint may apply only its named transition. Duplicate calls with the same
idempotency key return the prior result. Invalid transitions return `409 Conflict`.

## Credit state machine

```text
NOT_ELIGIBLE
  -> ELIGIBLE
  -> OFFERED
  -> ACCEPTED
  -> ACTIVE
  -> REPAID

OFFERED -> EXPIRED
ACTIVE -> PAST_DUE
```

The MVP does not use an LLM, a self-reported sale, a cash-in by itself, contact data or
social data for eligibility. An eligibility response must expose every input and
reason code used by the demonstration rule.

## Receipt allocation

For a qualifying receipt:

1. Reverse an earlier allocation first when `reversal_of` is present.
2. Preserve the merchant's protected available-balance floor.
3. Apply a separately authorized credit repayment percentage when a facility is active.
4. Apply the optional restock reserve percentage.
5. Cap the reserve at its daily cap and remaining goal.
6. Record each movement as a balanced, immutable ledger event.

Non-business receipts do not trigger reserve or repayment. Read-only Open Banking data
never triggers a debit.

## Demo adapters

The following integrations are deliberately simulated:

- Wema core account and ledger events
- BankPass identity and KYC tier status
- Wema lending and credit-bureau response
- Supplier catalogue, dispatch and settlement
- NIBSS/NIP settlement
- Open Banking cross-bank obligations

Each adapter response carries `mode: "simulated"` and the UI shows a persistent demo
environment label.

