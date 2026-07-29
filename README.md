# Wema MarketFlow

Wema MarketFlow is a hackathon-grade, full-stack demonstration of a verified
restocking rail for cash-heavy micro-retailers.

The demo proves one complete workflow:

1. A merchant selects approved stock.
2. Funds are attached to an immutable order.
3. The supplier dispatches the order.
4. The merchant confirms delivery.
5. MarketFlow creates a verified trade record.
6. Explainable rules assess a future supplier-paid top-up.
7. Qualifying business receipts service an accepted facility.

All bank-core, identity, bureau, NIBSS, supplier and Open Banking connections are
simulated adapters. No screen represents a live Wema Bank product or credit offer.

## Project layout

```text
backend/   FastAPI, Pydantic 2, SQLAlchemy and SQLite
frontend/  React, TypeScript and Vite
docs/      Product specification and acceptance criteria
```

## Run locally

The backend uses the active Conda environment.

```bash
cd backend
python -m uvicorn app.main:app --reload --port 8000
```

In a second terminal:

```bash
cd frontend
pnpm install
pnpm dev
```

The frontend is served at `http://localhost:5173`, the API at
`http://localhost:8000`, and OpenAPI at `http://localhost:8000/docs`.

## Demo safety

- Seeded data is fictional.
- Eligibility uses deterministic demonstration rules and reason codes.
- No LLM approves credit or initiates a payment.
- External Open Banking data is optional synthetic enrichment.
- Read-only data consent never authorizes repayment or another debit.

