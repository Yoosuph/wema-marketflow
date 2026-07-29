# Wema MarketFlow

Wema MarketFlow is a full-stack demonstration of a verified restocking rail for
cash-heavy micro-retailers. It gives a merchant a protected restock pocket,
supplier catalogue, traceable order lifecycle, and a small supplier-paid top-up
that becomes available only after repeat verified trade.

The useful banking loop is concrete:

1. Qualifying Wema business receipts automatically reserve a merchant-selected
   percentage in a protected restock pocket.
2. The merchant orders approved essential inventory from a simulated supplier.
3. Exact funds are held internally; the supplier is not paid at this point.
4. Dispatch and merchant delivery confirmation create two-sided evidence.
5. Verification releases the supplier settlement and records the trade cycle.
6. After six verified cycles, deterministic rules may offer a capped,
   supplier-paid inventory top-up with full cost disclosure.
7. A fixed share of later qualifying business receipts services the accepted
   facility. Receipt reversals unwind both repayment and pocket-reserve effects.

Every bank-core, identity, bureau, NIBSS, supplier and Open Banking connection is
a simulated adapter. The product never presents simulated money movement as real.

## Stack

```text
backend/   FastAPI, Pydantic 2, async SQLAlchemy and SQLite
frontend/  React 18, TypeScript and Vite
docs/      Product specification, architecture and acceptance criteria
scripts/   End-to-end API smoke test
```

## Set Up

The backend intentionally uses the active Conda environment.

```bash
cd /home/consigliere/Downloads/wema-marketflow
make install
```

Start the API:

```bash
make backend-dev
```

Start the React app in a second terminal:

```bash
make frontend-dev
```

Open:

- Merchant experience: `http://127.0.0.1:5173`
- FastAPI: `http://127.0.0.1:8000`
- Interactive OpenAPI: `http://127.0.0.1:8000/docs`

## Demo Journey

1. Open **Orders**, create a basket, and submit it to attach the immutable
   simulated invoice.
2. Choose **Hold exact demo funds** for a pocket-funded journey, or **Prepare
   supplier-paid top-up** to review the capped offer and disclosures.
3. Dispatch the order, retrieve the demo delivery code, confirm delivery, then
   verify the trade. Supplier settlement appears only after verification.
4. Open **Receipts & top-up** to inspect eligibility, accept or decline an offer,
   post a qualifying receipt, and simulate a reversal.
5. Open **Operations** to reconcile balanced ledger entries, exceptions, and
   settlement evidence.

Use **Reset demo** in the merchant menu to restore the deterministic seed state.
The same reset is available through `POST /api/v1/demo/reset`.

## Verify

```bash
make test
make build
./scripts/smoke_api.py
```

`smoke_api.py` expects the API to be running on `127.0.0.1:8000`. It resets the
seed, exercises the complete order, top-up, receipt, reversal, and reconciliation
journey, and fails on an unbalanced ledger.

## Demo Safety

- All merchants, suppliers, stock, receipts, accounts and identity data are
  fictional.
- Eligibility is deterministic, explainable, and bounded by four independent
  affordability caps.
- No LLM approves credit, changes a limit, or initiates payment.
- Open Banking is read-only optional enrichment and is not required for the MVP.
- Read-only data consent never authorizes repayment or another debit.
- Production authentication, bank-core settlement, bureau, consent and supplier
  adapters remain explicit integration boundaries.
