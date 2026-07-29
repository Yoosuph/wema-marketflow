# Wema MarketFlow MVP Product and Acceptance Specification

| Field | Value |
|---|---|
| Status | Build contract for the hackathon MVP |
| Product | Wema MarketFlow |
| Version | 1.0 |
| Last updated | 2026-07-29 |
| Initial vertical | Licensed community pharmacies and PPMVs |
| Initial geography | One fictional pilot cluster |
| Primary user | Cash-heavy micro-retailer using an individual Wema account |
| Decision owner in production | A single Wema GM with named Product, Risk, Operations, Compliance, Treasury and Customer Experience owners |

## 1. Product Decision

### 1.1 Problem

A cash-heavy merchant can make frequent, legitimate wholesale purchases and still have
no usable formal trade history. Paying cash at a wholesaler does not create a reliable
link between an approved invoice, payment, delivery and repayment. This leaves the
merchant exposed to stockouts and makes safe inventory finance difficult for Wema to
underwrite.

The merchant's job is:

> Help me obtain the right approved stock at a fair delivered price without trapping
> household money or giving me a loan I cannot repay.

### 1.2 Product

MarketFlow is a Wema-owned restock rail over existing Wema accounts, BankPass, agents,
`*945#`, ALAT, ALATPay, POS/NQR, supplier relationships and lending infrastructure. It:

1. ties merchant funds to an immutable approved supplier order;
2. confirms delivery before recording a completed trade;
3. creates a verified trade event only when invoice, Wema settlement and merchant
   delivery evidence all agree;
4. lets a merchant optionally reserve a small amount from designated Wema business
   receipts for a restock goal; and
5. after sufficient verified cycles, can present an explainable, supplier-paid Wema
   inventory facility serviced from a separately authorized share of qualifying Wema
   business receipts.

It is not a wallet, POS fleet, inventory application, marketplace, logistics service or
generic cash loan.

### 1.3 MVP decision

The MVP must prove one complete and auditable journey with deterministic local domain
logic. It must not imply that unavailable Wema, NIBSS, NIMC, bureau, supplier or
nationwide Open Banking connections are live.

Open Banking is optional future enrichment. The core proposition must work using Wema
first-party events and approved supplier data. If a production pilot cannot create
repeat value before credit, MarketFlow should not launch.

### 1.4 Value that the demo must prove

| Stakeholder | Evidence required in the MVP |
|---|---|
| Merchant | A completed order has a known supplier, price, funding status, delivery evidence and downloadable trade record. The merchant controls the optional reserve and sees every loan term before accepting it. |
| Wema | The same journey produces attributable settlement volume, retained balance, an auditable trade graph and a supplier-paid credit opportunity without a new wallet or cash disbursement. |
| Supplier | An approved, funded order has an unambiguous state, delivery proof and controlled settlement/refund path. |
| Operations and Risk | Duplicate invoices, duplicate callbacks, invalid transitions, failed posting, receipt reversal and consent boundaries are visible and handled deterministically. |
| Inclusion | The primary flow is usable through a feature-phone simulator or assisted Wema agent route; a smartphone is not a prerequisite. |

The dashboard must keep user value, bank value and credit performance separate. Lending
income must never conceal an uncompetitive pay-now service.

## 2. Demo Truth Contract

### 2.1 What is and is not real

| Capability | MVP implementation | Production dependency | Required presentation |
|---|---|---|---|
| Order, consent and facility state machines | Real deterministic code in the local MVP | Wema product approval and integration | May be described as working demo logic |
| Idempotency, validation, reason codes and audit events | Real deterministic code in the local MVP | Production security hardening and durable infrastructure | May be demonstrated directly |
| Shadow double-entry ledger and reversal logic | Real local demonstration ledger | Wema core ledger, settlement and reconciliation | Label `Demonstration ledger - no real money moved` |
| BankPass identity and KYC status | Seeded simulated adapter | Wema/BankPass and NIN/BVN verification | Label `Simulated identity response` |
| Wema account, cash-in and receipt events | Seeded simulated adapter | Wema core and registered agent systems | Label `Simulated Wema core event` |
| Supplier catalogue, acceptance, dispatch and settlement | Seeded simulated adapter | Contracted supplier API or operating process | Label `Simulated supplier event` |
| Credit bureau and Wema lending | Seeded simulated adapter | Wema Credit Risk, bureau and lending/core systems | Label `Illustrative eligibility - not a credit offer` until an offer is explicitly shown |
| NIP/NIBSS settlement | Seeded simulated adapter | Wema-controlled NIP connection | Label `Simulated settlement` |
| SMS, IVR and USSD | Browser simulators | Wema channel integration | Label `Channel simulation` |
| Cross-bank Open Banking data | Separate synthetic sandbox | Registered participants and confirmed production endpoints | Label `Optional future Open Banking simulation` |
| Pilot outcomes and unit economics | Seeded synthetic dataset and assumptions | Measured controlled pilot | Label `Synthetic pilot data - not Wema results or forecast` |

### 2.2 Non-negotiable truth rules

1. A persistent `DEMO - SIMULATED INTEGRATIONS - NO REAL MONEY` indicator is visible on
   every screen, including narrow/mobile views.
2. Every external adapter response includes:

   ```json
   {
     "demo": {
       "mode": "simulated",
       "source": "wema_core",
       "production_connection": false
     }
   }
   ```

3. The UI must use `simulated`, `seeded` or `illustrative`; it must not use `live`,
   `production connected`, `verified by NIMC`, `sent through NIBSS` or equivalent
   language.
4. All people, accounts, suppliers, identifiers, events and outcomes are fictional.
   Demo IDs use recognizable prefixes such as `DEMO-MER-`, `DEMO-ORD-` and
   `DEMO-FAC-`.
5. The application never requests a real BVN, NIN, bank credential, card detail or PIN.
6. A queued or offline funding intent is never presented as paid. Only a simulated
   independently posted core event can move funding to `POSTED`.
7. Read-only Open Banking consent is never treated as a debit or repayment mandate.
8. Resetting the demo restores the same seed and the same decisions. There is no random
   credit outcome.
9. No LLM approves credit, changes a limit, moves money or produces an adverse-action
   reason.

Failure to meet any rule above is a release blocker.

## 3. Personas and Permissions

### 3.1 Amina Bello - merchant

- Runs a fictional licensed medicine outlet in a peri-urban cluster.
- Uses a feature phone, accepts some Wema transfers and handles substantial cash.
- Restocks approved items every few days and has no formal financial statements.
- Wants fewer stockouts, a safe payment route and finance only when affordable.
- Can see only her account aliases, orders, reserve, trade records, offers, facilities,
  receipts, complaints and consent records.

### 3.2 Chinedu Okafor - registered Wema agent

- Accepts cash against a merchant-provided order reference at one registered location.
- Can record a funding intent and see whether Wema independently posted it.
- Cannot see the merchant's full balance, reserve, debt, external data or credit result.
- Cannot collect a Wema PIN, change an order, price a loan, promise approval, override
  a decision or confirm delivery.

### 3.3 Bisi Adeyemi - supplier operations

- Works for an approved fictional distributor.
- Can view only orders assigned to that supplier, accept them, dispatch permitted SKUs
  and submit a controlled refund request.
- Cannot view merchant balances, reserve settings, external data or credit reasoning.
- Cannot change a submitted invoice amount or settle itself.

### 3.4 Kemi Adebayo - Wema operations and credit reviewer

- Monitors reconciliation, disputes, duplicate invoices and rule-engine decisions.
- Can route an ambiguous credit case to human review and record a reasoned outcome.
- Uses maker-checker for supplier activation and refunds.
- Cannot edit an immutable event or silently change a previously issued decision.

### 3.5 Tunde Balogun - Wema product owner

- Reviews user utility, operations, bank economics and risk as separate scorecards.
- Can see only aggregated pilot metrics and drill down to fictional demo evidence.
- Cannot reinterpret a seeded assumption as an observed Wema result.

### 3.6 Ada Nwosu - compliance/audit reviewer

- Can read consent versions, decision inputs, payment events, reversals and access logs.
- Cannot create or alter a commercial transaction.
- Can verify that external-read consent, reserve mandate and repayment mandate are
  distinct records.

### 3.7 Role matrix

| Action | Merchant | Agent | Supplier | Wema Ops/Credit | Product | Auditor |
|---|---:|---:|---:|---:|---:|---:|
| Create/submit own order | Yes | Assisted input only | No | No | No | Read |
| Record cash funding intent | No | Yes | No | Yes | No | Read |
| Confirm a posted core event | No | No | No | Simulated adapter only | No | Read |
| Accept/dispatch assigned order | No | No | Yes | Exception only | No | Read |
| Confirm delivery | Yes | No | No | Dispute handling only | No | Read |
| Configure optional reserve | Yes | No | No | Support with merchant authentication | No | Read |
| Assess or review credit | View result | No | No | Yes | Aggregate only | Read |
| Accept offer/mandate | Yes | No | No | No | No | Read |
| Approve supplier/refund | No | No | Request only | Maker-checker | No | Read |
| View pilot dashboard | Own summary | No | Own service levels | Yes | Yes | Yes |

API authorization must enforce the matrix even if the demo offers a role switcher.
Hiding a button is not authorization.

## 4. Scope and User Stories

### 4.1 P0 functional scope

- Deterministic scenario reset and role switching.
- Merchant onboarding with simulated KYC status and tier.
- Separate optional reserve mandate with rate, daily cap, goal and protected floor.
- Approved supplier catalogue and immutable submitted order.
- Account-funded or registered-agent cash-in funding intent.
- Independent simulated posting event and idempotent shadow-ledger entries.
- Supplier acceptance/dispatch, merchant delivery code and controlled exception states.
- Verified trade record with all three required proofs.
- Explainable eligibility assessment using verified Wema and supplier data.
- Transparent offer, separate repayment mandate and supplier-direct payment.
- Qualifying receipt allocation, non-qualifying receipt protection and exact reversal.
- Synthetic Open Banking comparison isolated from the primary decision.
- Operations queue, audit timeline and pilot KPI dashboard.

### 4.2 User stories and product acceptance

| ID | Story | Acceptance |
|---|---|---|
| ONB-01 | As Amina, I need to know whether I can use MarketFlow without entering live identity data. | Choosing Amina calls a simulated KYC adapter, returns `VERIFIED` and a seeded tier, displays the simulation label and stores no new sensitive identifier. |
| ONB-02 | As Wema Ops, I need account-tier limits respected. | Submitting an order or funding event over the seeded tier limit returns a blocking reason code; the UI never suggests splitting a deposit. |
| RSV-01 | As Amina, I can opt into a 2-5% restock reserve that protects household liquidity. | Rate, naira daily cap, goal and available-balance floor are shown before acceptance; the mandate can be paused, resumed or released without affecting principal or credit eligibility. |
| RSV-02 | As Amina, I can distinguish saving from repayment. | Reserve and repayment have separate controls, consent text, ledger entries and balances. Pausing the reserve does not pause or create a loan mandate. |
| ORD-01 | As Amina, I can create an approved restock order from a feature-phone flow. | A standard basket can be selected in no more than six primary steps; amount, supplier and delivery terms are confirmed before submission. |
| ORD-02 | As Supplier Ops, I receive an immutable, non-duplicated commercial order. | Submission fixes supplier, invoice hash, amount and SKU lines. Reusing the invoice hash or changing commercial fields is rejected and audited. |
| FND-01 | As Chinedu, I can record cash against an order reference without claiming it posted. | An intent begins `POSTING_PENDING`; the merchant sees `Waiting for simulated Wema confirmation`, not `Paid`. |
| FND-02 | As Amina, I receive independent posting evidence. | Only a matching simulated core event changes funding to `POSTED` and the order to `FUNDED`; duplicate callbacks do not duplicate money or events. |
| SUP-01 | As Bisi, I can dispatch an assigned funded order. | Dispatch is blocked for unapproved supplier, disallowed SKU, price-band failure, unfunded order or invalid state. |
| DLV-01 | As Amina, I personally confirm inspected delivery. | A single-use, expiring delivery code is validated; agent and supplier roles are denied. Invalid and reused codes do not advance state. |
| TRD-01 | As Amina and Wema, we receive a trustworthy trade record. | The record is created exactly once only after an approved invoice, posted Wema settlement and valid merchant delivery evidence all match the order. |
| CRD-01 | As Amina, I understand whether a future top-up is affordable. | The response shows input values, rule version, each cap, final limit and reason codes. A low result offers a human-review route; it is never an opaque score. |
| CRD-02 | As Wema Risk, I do not underwrite deposits or self-entered sales as trade. | Cash-in and self-reported sale values have zero weight in `verified_trade_cycles` and verified-inflow caps. |
| OPN-01 | As Amina, I can compare optional cross-bank enrichment without giving debit authority. | The sandbox requires a separate read consent, shows synthetic obligations and a before/after limit; revocation prevents future use and never affects Wema debits. |
| OFF-01 | As Amina, I see a complete offer before accepting. | Principal, APR/effective rate label, fees, total repayment, sweep rate, maturity, late treatment, early-repayment treatment and complaint route are visible together. |
| OFF-02 | As Wema, any inventory top-up goes to the supplier. | Acceptance creates a separate repayment mandate; activation requires a simulated supplier payment. No endpoint can disburse the facility to the merchant or agent. |
| RCP-01 | As Amina, only qualifying Wema business receipts service the facility or reserve. | The allocation preserves the protected floor, caps repayment and reserve, shows the net available amount and creates balanced entries. |
| RCP-02 | As Amina, my household transfer remains untouched. | A `HOUSEHOLD`, `REMITTANCE`, `EXTERNAL_READ_ONLY` or otherwise non-qualifying event allocates zero to reserve and repayment. |
| REV-01 | As Operations, I can reverse a reversed receipt exactly once. | Reversal creates linked contra entries for the original receipt, repayment and reserve; facility outstanding and reserve balance return to their prior values. A duplicate reversal is a no-op. |
| CLS-01 | As Amina, I receive proof when the facility is fully repaid. | The final capped allocation sets outstanding to zero, state to `REPAID`, stops future sweeps for that facility and exposes a closure receipt. |
| OPS-01 | As Kemi, I can see and resolve exceptions without editing history. | Posting mismatch, duplicate invoice, reconciliation hold, delivery dispute, refund request and adverse decision appear with age, owner, SLA and append-only actions. |
| KPI-01 | As Tunde, I can decide whether to continue the pilot. | Every KPI displays numerator, denominator, period, source, target and synthetic-data label; user utility is shown before credit economics. |
| AUD-01 | As Ada, I can reconstruct any outcome. | One correlation ID traces consent, order, funding, delivery, settlement, decision, offer, receipt and reversal events with actor, timestamp and rule version. |

## 5. Domain Data Contract

### 5.1 Conventions

- IDs are opaque strings with a demo prefix.
- Timestamps are ISO 8601 UTC and server-generated.
- Money is stored as integer kobo in `amount_minor` and displayed in naira; floats are
  prohibited for balances and ledger calculations.
- Every mutable resource has `version`; stale writes return `409 VERSION_CONFLICT`.
- Every event has `event_id`, `event_type`, `occurred_at`, `received_at`,
  `correlation_id`, `idempotency_key`, `actor_type`, `actor_id`, `mode` and
  `payload_hash`.
- Sensitive identifiers are aliases or tokens. The MVP seed contains no real NIN, BVN,
  account number, PIN, patient or prescription data.
- Submitted commercial facts and posted ledger events are append-only. Corrections use
  a superseding event or reversal, never an in-place edit.

### 5.2 Core entities

| Entity | Minimum fields | Invariants |
|---|---|---|
| `Merchant` | `merchant_id`, display name, MSISDN alias, outlet type, cluster, account alias, status | Individual owner; no pooled group balance or group debit authority |
| `KycProfile` | merchant, adapter status, tier, tier limits, checked time | Simulated; Wema is the production verifier |
| `ConsentGrant` | type, purpose, scopes, data sources, version, granted/expires/revoked times, evidence | `EXTERNAL_DATA_READ`, `RESERVE_MANDATE` and `REPAYMENT_MANDATE` are distinct |
| `ReserveMandate` | merchant, rate, daily cap, goal, protected floor, status | Rate 2-5%; designated Wema business receipts only; user can pause/release |
| `Supplier` | supplier ID, KYB status, settlement alias, maker/checker status, service area | Must be active and approved before order submission |
| `CatalogItem` | supplier, SKU, category, unit, permitted flag, min/max price | No patient data; catalogue approval is not a production regulatory determination |
| `Order` | order ID, merchant, supplier, invoice reference/hash, lines, total, state, version | Commercial fields become immutable at submission |
| `FundingIntent` | intent ID, order, method, requested amount, state, posting reference | Intent is not proof of payment |
| `LedgerTransaction` | transaction ID, event link, debit entries, credit entries, reversal link | Debits equal credits; original rows never change |
| `DeliveryEvidence` | order, hashed code, expiry, used time, merchant actor, simulated time/location evidence | Single use; supplier and agent cannot confirm |
| `TradeRecord` | order, invoice proof, settlement proof, delivery proof, verified time | Exactly one per order; all three proof references required |
| `EligibilityDecision` | merchant, invoice, input snapshot, caps, external-data status, result, reason codes, rule version | Deterministic and reproducible from snapshot |
| `CreditOffer` | decision, principal, charges, APR label, total due, sweep rate, maturity, terms version, status | Must not exist when result is ineligible; expires explicitly |
| `RepaymentMandate` | offer/facility, qualifying stream, rate, cap/floor, accepted time, terms hash | Separate from external-read and reserve consent |
| `Facility` | facility ID, offer, supplier payment reference, principal, total due, outstanding, state | Supplier-paid only; outstanding never below zero |
| `ReceiptEvent` | merchant, source, classification, amount, reversal reference | Only designated Wema business classification can allocate |
| `Allocation` | receipt, facility repayment, reserve, available amount, floor/cap reasons | Sum of components equals receipt; linked contra allocation on reversal |
| `ExceptionCase` | type, severity, resource, owner, opened/due/closed times, resolution | Closure appends evidence; it does not erase the triggering event |
| `Complaint` | merchant, category, channel, opened/due/closed times, outcome | Direct route; no association or agent gatekeeping |
| `AuditEvent` | actor, action, resource, prior/new state, reason, correlation ID | Append-only and readable by authorized audit role |

### 5.3 Verified trade predicate

The system may create a `TradeRecord` only when:

```text
supplier is approved
AND invoice hash is unique for that supplier
AND every SKU is permitted and within the configured price band
AND settlement.status == POSTED
AND settlement.order_id == order.order_id
AND settlement.amount == order.total
AND delivery.status == CONFIRMED
AND delivery.confirmed_by == order.merchant_id
```

Cash-in, an account credit, supplier dispatch or delivery code alone is insufficient.
The database must enforce one trade record per order.

## 6. State Machines and Transition Guards

### 6.1 Order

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

| Transition | Command/event | Guard | Side effect |
|---|---|---|---|
| `DRAFT -> AWAITING_FUNDING` | Merchant submits | Active merchant and supplier; unique invoice hash; permitted SKU; valid price; tier limit respected | Freeze commercial snapshot and append audit event |
| `AWAITING_FUNDING -> FUNDED` | Matching core posting | Funding is `POSTED`; exact order and amount; event signature/replay check passes in adapter | Balanced funding transaction |
| `AWAITING_FUNDING -> CANCELLED` | Merchant cancels/expiry | No posted funding | Cancellation audit event |
| `FUNDED -> DISPATCHED` | Supplier dispatches | Assigned supplier, valid SLA window, no hold | Dispatch evidence |
| `FUNDED -> REFUND_PENDING` | Authorized cancellation | No dispatch; maker-checker refund case opened | Freeze settlement |
| `REFUND_PENDING -> CANCELLED` | Refund posts | Exact linked refund reconciled | Contra ledger transaction |
| `DISPATCHED -> DELIVERED` | Merchant delivery code | Correct unexpired unused code; merchant authenticated; no active dispute | Consume code and store delivery evidence |
| `DISPATCHED -> DISPUTED` | Merchant dispute | Reason and evidence provided before confirmation/within policy | Stop settlement and open case |
| `DISPUTED -> RESOLVED` | Wema Ops outcome | Named owner, resolution reason and maker-checker where money is affected | Either controlled refund or a new authorized fulfilment instruction |
| `DELIVERED -> VERIFIED` | Settlement reconciliation | Verified trade predicate passes | Create exactly one trade record |

`RESOLVED` is terminal in the MVP. Continuing fulfilment requires a new linked order so
history remains unambiguous.

### 6.2 Funding intent

```text
INTENT_RECORDED -> POSTING_PENDING -> POSTED
                                  -> FAILED
POSTED -> REVERSED
```

- `INTENT_RECORDED` records the requested method and amount but moves no money.
- Network loss may retain `POSTING_PENDING`; it may not synthesize `POSTED`.
- Only an independently sourced simulated core event can post or reverse.
- A reversal links to the original posting and moves the order to the appropriate
  refund/reconciliation exception. It does not delete funding history.

### 6.3 Consent and mandates

```text
DRAFT -> ACTIVE -> REVOKED
                -> EXPIRED
ACTIVE <-> PAUSED          (reserve only)
```

- Scope or rate change creates a new version and requires fresh acceptance.
- Revocation prevents future processing immediately.
- Revoking external-read consent does not alter the reserve or repayment mandate.
- Pausing/releasing an optional reserve has no adverse credit reason code.
- An active facility mandate can be changed only under disclosed loan terms and Wema
  servicing policy; it is not hidden behind the reserve control.

### 6.4 Credit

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

| Transition | Guard |
|---|---|
| `NOT_ELIGIBLE -> ELIGIBLE` | Current KYC/tier valid, 6-8 policy threshold met, no blocking risk/control code, positive calculated limit |
| `ELIGIBLE -> OFFERED` | Human review completed when required; terms and rule versions fixed |
| `OFFERED -> ACCEPTED` | Offer unexpired; merchant separately accepts disclosures and repayment mandate using demo MFA |
| `ACCEPTED -> ACTIVE` | Full supplier contribution plus top-up equals invoice; simulated Wema payment posts to approved supplier; no merchant cash disbursement |
| `ACTIVE -> REPAID` | Posted repayment allocations reduce total outstanding to exactly zero |
| `OFFERED -> EXPIRED` | Offer expiry passes or a material input changes before acceptance |
| `ACTIVE -> PAST_DUE` | Contractual maturity passes with positive outstanding; future treatment follows disclosed policy, not social pressure |

An assessment may remain `NOT_ELIGIBLE` with `REVIEW_AVAILABLE`. Human review records a
new decision event; it never edits the first one.

### 6.5 Receipt and reversal

```text
RECEIVED -> CLASSIFIED -> ALLOCATED
                         -> NO_ALLOCATION
ALLOCATED -> REVERSED
```

- Classification is explicit and auditable.
- Receipt reversal reverses only allocations caused by that receipt.
- Same reversal twice returns the first result.
- A later reversal may reopen a `REPAID` facility to `ACTIVE` if the original payment
  was reversed and maturity has not passed; otherwise it opens an operations case.

## 7. Deterministic Business Rules

### 7.1 Reserve

For a designated Wema business receipt:

```text
raw_reserve = floor(receipt_amount * selected_rate)
reserve_amount = min(
  raw_reserve,
  remaining_daily_cap,
  remaining_restock_goal,
  max(0, available_balance_before + receipt_amount - protected_floor)
)
```

The calculation occurs after any separately mandated repayment allocation. Reserve is
zero when the mandate is missing, paused, expired or revoked; the receipt is not a
designated business receipt; the goal is complete; or the protected floor would be
breached. Reversing the receipt reverses its reserve amount exactly.

### 7.2 Demonstration eligibility

Wema Credit Risk owns any production policy. The MVP rule is an illustrative,
versioned test rule:

```text
verified_inflow_cap = floor(0.25 * trailing_90_day_verified_business_inflows)

expected_30_day_receipts =
  median(qualifying_Wema_business_receipts for each of the last 3 complete 30-day windows)

cashflow_cap = floor(0.15 * expected_30_day_receipts)

external_obligation_adjusted_cap =
  if active_external_read_consent and synthetic_data_available:
    max(0, cashflow_cap - synthetic_monthly_external_debt_service)
  else:
    cashflow_cap

invoice_cap = floor(0.70 * approved_supplier_invoice)

initial_limit = min(
  verified_inflow_cap,
  external_obligation_adjusted_cap,
  invoice_cap,
  NGN 150,000
)
```

The demonstration assumes a 30-day first facility solely to make the affordability
window concrete. This is not proposed Wema pricing or policy.

Blocking reason codes:

| Code | Meaning |
|---|---|
| `KYC_TIER_INSUFFICIENT` | Order/facility would breach configured account tier |
| `VERIFIED_CYCLES_BELOW_MINIMUM` | Fewer than the configured 6-8 completed trade records |
| `NO_APPROVED_INVOICE` | No current invoice from an approved supplier |
| `UNRESOLVED_RECONCILIATION` | Money/order/delivery evidence is unresolved |
| `WATCHLIST_OR_FRAUD_HOLD` | Seeded risk control blocks automated progression |
| `DUPLICATE_OR_PRICE_ANOMALOUS_INVOICE` | Invoice identity or price fails supplier controls |
| `AFFORDABILITY_CAP_ZERO` | Obligations/floor leave no positive test limit |
| `RECENT_ADVERSE_CASHFLOW` | Seeded verified business flow materially declined |

Non-blocking/explanatory reason codes:

| Code | Meaning |
|---|---|
| `LIMITED_BY_VERIFIED_INFLOWS` | Verified-inflow cap is the minimum |
| `LIMITED_BY_RECEIPT_AFFORDABILITY` | Receipt-based affordability cap is the minimum |
| `LIMITED_BY_EXTERNAL_OBLIGATIONS` | Consented synthetic obligation reduced the comparison limit |
| `LIMITED_BY_INVOICE_PERCENTAGE` | Supplier invoice cap is the minimum |
| `LIMITED_BY_FIRST_FACILITY_CAP` | NGN 150,000 cap is the minimum |
| `EXTERNAL_DATA_NOT_USED` | No active consent/data; decision used Wema and supplier facts only |
| `HUMAN_REVIEW_AVAILABLE` | Merchant can request a reasoned manual review |

Self-entered sales have no input field in the calculation. Agent cash-in is visible as
funding provenance but has zero verified-sales weight.

### 7.3 Receipt allocation

For each posted receipt:

1. If it is a reversal, reverse the original linked allocation and stop.
2. If it is not a designated Wema business receipt, allocate zero.
3. Calculate the amount available above the protected floor.
4. If an active facility and repayment mandate exist, allocate:

   ```text
   repayment = min(
     floor(receipt_amount * repayment_rate),
     amount_available_above_floor,
     facility_outstanding
   )
   ```

5. Calculate the optional reserve target from the gross qualifying receipt using the
   reserve rule, then cap it by the amount remaining above the protected floor.
6. Credit the residual to merchant available balance.
7. Post one balanced, immutable ledger transaction with allocation components.

A zero-sales day produces no sweep. It does not extend maturity automatically.

## 8. API Contract

### 8.1 General contract

- Base path: `/api/v1`.
- JSON request/response bodies.
- Mutating requests require `Idempotency-Key`.
- Demo role is supplied by the local authenticated scenario, never trusted from an
  arbitrary body field.
- Success envelope:

  ```json
  {
    "data": {},
    "request_id": "DEMO-REQ-...",
    "demo": {
      "mode": "simulated",
      "source": "marketflow_local",
      "production_connection": false
    }
  }
  ```

- Error envelope:

  ```json
  {
    "error": {
      "code": "INVALID_STATE_TRANSITION",
      "message": "Order must be FUNDED before dispatch.",
      "reason_codes": ["ORDER_NOT_FUNDED"],
      "request_id": "DEMO-REQ-..."
    }
  }
  ```

- Repeating a key with an identical payload returns the original status/body and
  `Idempotent-Replayed: true`.
- Reusing a key with a different payload returns `409 IDEMPOTENCY_KEY_REUSED`.
- Invalid state transition returns `409`; validation `422`; unauthorized role `403`;
  missing resource `404`; duplicate invoice `409`; unavailable simulated adapter `503`.
- Lists have stable ordering and explicit pagination.

### 8.2 P0 endpoints

| Method and path | Purpose | Authorized actor |
|---|---|---|
| `POST /demo/reset` | Restore deterministic seed | Demo controller |
| `GET /demo/context` | Truth metadata, scenario and role choices | All |
| `POST /merchants/{id}/kyc-checks` | Return seeded KYC/tier response | Merchant/Wema Ops |
| `PUT /merchants/{id}/reserve-mandate` | Create/version/pause/revoke optional reserve | Merchant |
| `GET /catalogue` | Approved suppliers, baskets and price bands | Merchant/Wema Ops |
| `POST /orders` | Create draft | Merchant |
| `POST /orders/{id}/submit` | Freeze and await funding | Merchant |
| `POST /orders/{id}/funding-intents` | Record account or agent intent | Merchant/Agent |
| `POST /demo/core-events` | Inject signed-style posting/receipt/reversal event | Demo adapter |
| `POST /supplier/orders/{id}/dispatch` | Accept and dispatch assigned order | Supplier |
| `POST /orders/{id}/delivery-confirmations` | Validate merchant delivery code | Merchant |
| `POST /orders/{id}/settlements` | Inject simulated supplier settlement/reconciliation | Wema Ops/demo adapter |
| `GET /merchants/{id}/trade-records` | List proof-backed history | Merchant/Wema Ops/Auditor |
| `POST /credit/assessments` | Produce deterministic decision snapshot | Merchant/Wema Credit |
| `POST /credit/assessments/{id}/external-comparison` | Apply consented synthetic external obligations | Merchant/Wema Credit |
| `POST /credit/offers/{id}/accept` | Accept fixed offer and separate mandate | Merchant |
| `POST /credit/offers/{id}/supplier-payment` | Inject simulated supplier-direct payment | Wema Ops/demo adapter |
| `GET /facilities/{id}` | Terms, allocations and outstanding | Merchant/Wema Ops/Auditor |
| `POST /demo/receipts` | Inject classified synthetic Wema receipt | Demo adapter |
| `POST /demo/receipts/{id}/reverse` | Reverse linked receipt and allocations | Demo adapter/Wema Ops |
| `GET /operations/exceptions` | Exception queue and SLA | Wema Ops/Auditor |
| `GET /audit-events` | Correlated append-only timeline | Authorized scoped roles |
| `GET /dashboard/pilot` | KPI definitions, inputs and synthetic results | Product/Wema Ops/Auditor |

The browser must never call external bank, identity, supplier or Open Banking systems
directly.

### 8.3 API acceptance cases

| ID | Given / when | Expected result |
|---|---|---|
| API-001 Truth metadata | Any endpoint returns a simulated adapter result | `demo.mode=simulated`, source and `production_connection=false` are present |
| API-002 Order idempotency | Same order create key and payload are sent twice | One order exists; second response repeats the first and is marked replayed |
| API-003 Key misuse | Same key is reused with a changed amount | `409 IDEMPOTENCY_KEY_REUSED`; original order unchanged |
| API-004 Immutable order | Submitted order amount/SKU/supplier is patched | `409 ORDER_IMMUTABLE`; an audit rejection exists |
| API-005 Duplicate invoice | Same supplier invoice hash is submitted for another order | `409 DUPLICATE_INVOICE`; no funding intent can be added |
| API-006 Tier breach | Seeded Tier-1 limit is exceeded | `422 KYC_TIER_INSUFFICIENT`; no advice to split payment |
| API-007 Offline cash-in | Agent records an intent while core adapter is unavailable | Intent remains `POSTING_PENDING`; order is not funded; UI cannot print/show success |
| API-008 Posting replay | Identical core posting event arrives twice | One funding ledger transaction; same order state/version after replay |
| API-009 Posting mismatch | Event order reference or amount differs | Funding not posted; exception `POSTING_MISMATCH` opens |
| API-010 Supplier isolation | Supplier B requests Supplier A order | `403`; response reveals no merchant financial fields |
| API-011 Premature dispatch | Supplier dispatches `AWAITING_FUNDING` order | `409 INVALID_STATE_TRANSITION` |
| API-012 Delivery authority | Agent or supplier submits delivery code | `403 DELIVERY_CONFIRMATION_MERCHANT_ONLY` |
| API-013 Delivery code safety | Code is wrong, expired or reused | State unchanged; attempts audited; valid reused code returns conflict |
| API-014 Verified predicate | Delivery exists but settlement does not | Order remains `DELIVERED`; no trade record |
| API-015 Exactly-once trade | Matching settlement callback is replayed | One trade record and one settlement transaction |
| API-016 Insufficient cycles | Yusuf with two verified cycles requests assessment | `NOT_ELIGIBLE`, limit zero, `VERIFIED_CYCLES_BELOW_MINIMUM`, review route |
| API-017 Explainable limit | Amina requests assessment | All cap inputs and winning reason code are returned; recomputation matches final limit |
| API-018 Self-report exclusion | A seeded self-entered sale is added | Assessment inputs and limit do not change |
| API-019 External consent absent | External comparison is requested without active read consent | `403 EXTERNAL_DATA_CONSENT_REQUIRED`; primary decision unchanged |
| API-020 External comparison | Ngozi grants read consent and synthetic obligation is supplied | Comparison limit falls deterministically; `LIMITED_BY_EXTERNAL_OBLIGATIONS`; no debit authority/entry |
| API-021 Consent revocation | External consent is revoked and assessment reruns | External data is not fetched/used; reserve and facility mandate remain unchanged |
| API-022 Offer disclosure | Offer is requested from eligible decision | Complete fixed disclosures and expiry returned before any acceptance |
| API-023 Expired offer | Merchant accepts after expiry/material input change | `409 OFFER_EXPIRED`; no mandate/facility |
| API-024 Supplier-direct only | Accepted offer activates | Supplier settlement alias is credited in shadow ledger; merchant and agent receive no cash credit |
| API-025 Qualifying receipt | Active facility receives designated Wema business receipt | Capped repayment, reserve and residual calculate exactly; floor preserved; balanced entries |
| API-026 Household receipt | Household transfer posts | Zero repayment and reserve; full receipt remains available |
| API-027 Low-balance receipt | Allocation would breach protected floor | Repayment/reserve reduce to allowable amount and return a floor reason |
| API-028 Receipt reversal | Allocated receipt reverses | Exact linked repayment/reserve/residual contra entries; prior balances restored |
| API-029 Reversal replay | Same reversal is sent twice | No second contra entry or balance change |
| API-030 Closure | Final receipt covers outstanding | Facility `REPAID`, outstanding zero, future receipts allocate no repayment |
| API-031 RBAC | Agent calls assessment, reserve or offer endpoint | `403`; attempt audited |
| API-032 Audit reconstruction | Auditor filters by journey correlation ID | Ordered events show actor, state change, reason, rule/terms version and reversal links |
| API-033 KPI arithmetic | Dashboard loads seeded snapshot | Each displayed result equals returned numerator/denominator/formula and says synthetic |

## 9. Seed Data and Demonstration Narrative

### 9.1 Seed safety

The database seed is deterministic and entirely fictional. Real company names,
customer identifiers and production Wema product terms are prohibited. Health SKUs are
illustrative approved-catalogue placeholders; their presence is not a licensing or
regulatory assertion.

### 9.2 Cluster and partners

| Seed object | Values |
|---|---|
| Cluster | `DEMO-CLUSTER-01`, fictional peri-urban pilot |
| Suppliers | `DEMO-SUP-MED-01` and `DEMO-SUP-MED-02`, both maker-checker approved |
| Agent points | 3 fictional fixed Wema-exclusive locations with dedicated aliases |
| Catalogue | ORS sachet, zinc tablet and paracetamol placeholder SKUs with configured units and price bands |
| Pilot cohort | Synthetic 200-merchant Stage-1 snapshot; never presented as observed performance |

### 9.3 Primary journey - Amina

At reset:

- `DEMO-MER-AMINA` has simulated `VERIFIED`, Tier 2 status.
- She has seven historic `TradeRecord` rows, each backed by seeded invoice, settlement
  and delivery proof.
- Reserve mandate: active at 3%, NGN 2,500 daily cap, NGN 45,000 goal and NGN 15,000
  protected floor.
- Trailing 90-day verified business inflows: NGN 1,080,000.
- Three complete 30-day qualifying Wema receipt windows have a median of NGN 360,000.
- No external data is used in the primary decision.

Pay-now order:

1. Amina creates `DEMO-ORD-AMINA-008` for an approved NGN 80,000 basket.
2. Chinedu records a cash funding intent. It remains pending until a simulated Wema
   event posts NGN 80,000 against the exact reference.
3. The assigned supplier dispatches. Amina confirms the seeded one-time code.
4. A simulated supplier settlement posts and reconciles.
5. The system creates the eighth verified cycle and shows its three proof references.

Top-up order and decision:

1. Amina creates `DEMO-ORD-AMINA-009` with an approved NGN 120,000 invoice and NGN
   66,000 merchant contribution.
2. The decision calculates:

   | Cap | Calculation | Result |
   |---|---|---:|
   | Verified inflow | 25% x NGN 1,080,000 | NGN 270,000 |
   | Receipt affordability | 15% x NGN 360,000 | NGN 54,000 |
   | Invoice | 70% x NGN 120,000 | NGN 84,000 |
   | First facility | Fixed cap | NGN 150,000 |
   | **Illustrative limit** | Minimum | **NGN 54,000** |

3. The seeded offer must disclose a 12% qualifying-receipt sweep, 30-day maturity and
   illustrative fixed terms. Any fee/APR values shown are demo disclosure fixtures,
   not recommended or approved Wema pricing.
4. Amina separately accepts the offer and repayment mandate. The simulated Wema
   lending adapter pays NGN 54,000 to the approved supplier, completing the invoice.
5. A NGN 100,000 qualifying receipt allocates NGN 12,000 to repayment and up to NGN
   2,500 to reserve.
6. A separate NGN 50,000 receipt allocates NGN 6,000 to repayment and NGN 1,500 to
   reserve; reversing that receipt restores those exact amounts.
7. A final qualifying receipt applies only the amount required to close the remaining
   total outstanding. No later receipt is swept for this facility.

### 9.4 Negative and comparison personas

| Persona/scenario | Seed facts | Expected proof |
|---|---|---|
| Yusuf - too early | Valid KYC but only two verified cycles; several cash-ins and a self-entered sales figure | Limit zero; cash-ins/self-report do not repair `VERIFIED_CYCLES_BELOW_MINIMUM` |
| Ngozi - optional external comparison | Wema-only caps produce NGN 45,000; active synthetic external-read consent reveals NGN 20,000 monthly external debt service | Comparison limit NGN 25,000 and reason code; revocation stops future use; no debit event |
| Offline agent intent | NGN 80,000 intent with adapter unavailable | `POSTING_PENDING`, visible retry/reference, no success receipt |
| Duplicate invoice | Same supplier and normalized invoice payload/hash on a second order | Rejected before funding; operations alert |
| Delivery dispute | Dispatched order with damaged-item reason | Settlement held; `DISPUTED`; maker-checker refund/resolution path |
| Reversed receipt | Posted business receipt with repayment and reserve allocations | Exact contra entries and idempotent replay |
| Household transfer | Seeded family support credit | No reserve or repayment allocation |

### 9.5 Synthetic dashboard fixture

The dashboard may use a pre-aggregated deterministic fixture only when it returns the
underlying numerator, denominator and source label. Suggested values exercise both pass
and fail states:

| Metric | Seed inputs | Expected display |
|---|---|---:|
| Monthly verified participation | 132 / 200 | 66.0% |
| Three verified Stage-1 cycles | 124 / 200 | 62.0% |
| Second verified order | 110 / 180 activated | 61.1% |
| Repeat wholesale spend through Wema | NGN 36m / NGN 80m validated repeat spend | 45.0% |
| Stockout-day reduction | Treatment 4.0 days; comparison 5.2 | 23.1% |
| Normalized delivered-cost reduction | Treatment index 96.8; comparison 100 | 3.2% |
| Cash posting success | 995 / 998 intents due | 99.70% |
| Unmatched deposits older than 24h | 0 | 0 |
| Next-day reconciliation | 190 / 198 orders due | 95.96% |
| Delivery dispute rate | 3 / 198 dispatched | 1.52% |
| Complaints closed in one business day | 19 / 21 due complaints | 90.48% |
| Fraud/reconciliation loss | NGN 12,000 / NGN 15m throughput | 8 bps |
| PAR30 | NGN 108,000 / NGN 2.4m outstanding | 4.5% |

These values demonstrate dashboard behavior. They are not a prediction, pilot result
or claim about Wema.

## 10. End-to-End Demo Acceptance Script

The golden path must work from a clean `POST /api/v1/demo/reset` without manual
database changes:

1. Open the merchant feature-phone simulator. Confirm the persistent demo banner and
   select Amina without entering real identity data.
2. View the simulated verified Tier-2 response and the separate active reserve
   mandate. Pause and resume it to prove merchant control.
3. Submit `DEMO-ORD-AMINA-008`. Show the frozen invoice hash, allowed SKUs, price and
   state `AWAITING_FUNDING`.
4. Switch to agent role and create the cash intent. Show `POSTING_PENDING`; attempt
   dispatch and confirm it is blocked.
5. Inject the matching simulated Wema posting. Replay it and show one ledger
   transaction and state `FUNDED`.
6. Switch to supplier, dispatch, then attempt to confirm delivery as supplier and show
   denial.
7. Switch to Amina and confirm the one-time code. Inject settlement and show state
   `VERIFIED` plus invoice, delivery and settlement proof references.
8. Open the next approved invoice. Run the rule and show every cap, NGN 54,000 result,
   `LIMITED_BY_RECEIPT_AFFORDABILITY`, rule version and no external data.
9. Inspect all seeded offer disclosures, accept the offer and separate repayment
   mandate, then show the simulated NGN 54,000 supplier payment. The merchant balance
   must not receive loan cash.
10. Post one business receipt and one household receipt. Show proportional allocation
    for the first and zero allocation for the second.
11. Post and reverse a second business receipt twice. Show exact contra entries on the
    first reversal and no additional effect on replay.
12. Post the final receipt. Show `REPAID`, zero outstanding and no later facility
    allocation.
13. Open the separate Open Banking sandbox for Ngozi. Show Wema-only NGN 45,000 versus
    consented synthetic comparison NGN 25,000. Revoke consent and show that it is not a
    debit mandate.
14. Open the audit timeline using the journey correlation ID and reconstruct every
    transition.
15. Open the dashboard. Expand at least one customer, operations and bank metric to
    show numerator, denominator, formula, period and synthetic-data warning.

The demonstration is incomplete if it shows only screens or dashboard cards without
the state, audit and ledger consequences above.

## 11. Operational Controls and Acceptance Evidence

| Risk | Prevent | Detect | Resolve/evidence required |
|---|---|---|---|
| Agent keeps cash | Registered fixed agent, dedicated alias, exact order reference, no success before core posting | Pending-intent age and daily cash/core reconciliation | Merchant gets independent simulated confirmation; unmatched case owner and SLA |
| Fake/repeated invoice | Approved catalogue, normalized invoice hash, price bands, maker-checker supplier | Duplicate and price-anomaly alerts | Reject before funding; immutable evidence |
| Supplier/merchant collusion | Supplier-direct payment, single-use merchant code, time/location fixture, concentration cap, no cash refund | Supplier/merchant concentration and unusual velocity | Hold, field-audit route and controlled refund to Wema/principal |
| Circular score inflation | Verified trade predicate; related-counterparty fixture; cash-in/self-report weight zero | Repeated counterparties and loop alert | Exclude event and route review with reason |
| SIM swap/social engineering | Registered MSISDN alias, demo MFA, device-change cooling state, no PIN on agent screen | Failed delivery/offer attempts | Freeze sensitive action and direct complaint route |
| Leader/association coercion | Individual account, no pooled funds, no group debit/balance access | Access audit | Deny request and allow direct merchant complaint |
| Over-indebtedness | Small first cap, bureau fixture, optional consented obligations, disclosed maturity | Affordability and PAR30 reports | Human appeal/review; no opaque decision |
| Inventory diversion | Permitted SKU list, supplier payment, delivery proof, refund to Wema against principal | Missing confirmation and SKU/concentration exception | Hold settlement/facility and maker-checker resolution |
| Replay/double posting | Idempotency key, event ID, payload hash and state guards | Duplicate-event counter | Return prior response; one ledger/trade record |
| Ledger mismatch | Balanced entries and unique reversal links | Daily shadow-ledger/core fixture reconciliation | `RECONCILIATION_HOLD`; credit and settlement progression stop |
| Privacy misuse | Purpose-specific consent, field minimization, role scopes, no secondary/model-training use | Access and consent audit | Revoke future access, incident workflow and deletion/retention action |

Production controls outside the hackathon include mTLS, signed replay-protected events,
HSM-backed keys, tokenized identifiers, Wema core reconciliation, production RBAC,
real fraud monitoring, backup/recovery, penetration testing, incident response and a
DPIA. The local MVP may represent these controls in its domain contract but must not
claim to have production assurance.

### 11.1 Reconciliation gates

- Order, funding, delivery and settlement references must match before verification.
- Any unmatched money event older than 24 hours is a severity-high exception.
- A merchant with an unresolved reconciliation or material control case cannot receive
  a new automated offer.
- Refunds require two distinct Wema Ops demo actors and return money to its source or
  reduce facility principal; never cash to an agent or association.
- Daily reconciliation is measured against all events due that day, including failed
  and reversed events. Excluding exceptions from the denominator is prohibited.

### 11.2 Complaints and human review

- Merchant-facing errors include a reference, reason and direct Wema escalation path.
- Adverse decisions show reason codes and `Request human review`; they do not promise
  approval.
- An agent, supplier or association cannot file or withdraw a complaint for a merchant
  without separately authenticated authority.
- Review outcome, reviewer, evidence and timestamp are appended to the original
  decision.

## 12. Pilot KPI Dashboard Definitions

Every card exposes `value`, `numerator`, `denominator`, `unit`, `period_start`,
`period_end`, `formula_version`, `data_source`, `target`, `status` and
`is_synthetic=true` in the MVP.

### 12.1 Customer utility and inclusion

| Metric | Exact definition | Pilot gate |
|---|---|---:|
| Monthly verified participation - north star | Distinct enrolled merchants with at least one `TradeRecord.verified_at` in month / merchants enrolled and not withdrawn before month end | Report; seek durable upward trend |
| Three-cycle completion | Stage-1 merchants with at least three verified orders during the 12-week window / all Stage-1 enrolled merchants | >=60% |
| Second-order retention | Activated merchants with a second verified order / merchants with a first verified order early enough to observe the repeat window | >=50%; below is a kill criterion |
| Repeat spend captured by Wema | Wema-settled value after first verified order / all validated wholesale spend after first order for the same merchants | >=40% |
| Stockout-day reduction | `1 - mean treatment stockout days / mean delayed-start stockout days` for preselected tracer SKUs and same observation window | >=20% |
| Delivered-cost change | `1 - median treatment normalized landed basket cost / comparison median` including transport and fees | >=2% reduction, or documented equivalent fulfilment improvement |
| Reserve stress | Count and rate of pauses, emergency releases and opt-outs, with merchant reason | Diagnostic; high household-need release triggers redesign |

Wholesale spend outside Wema and stockout days require supplier/audit or merchant
research evidence; they cannot be inferred solely from Wema transactions.

### 12.2 Operations and trust

| Metric | Exact definition | Pilot gate |
|---|---|---:|
| Cash posting success | Agent funding intents receiving an exact core posting within SLA / all agent funding intents due, including timeouts | >99.5% |
| Unmatched deposit age | Count of agent funding intents with evidence of cash acceptance but no matched posting/refund after 24 hours | 0 |
| Next-day reconciliation | Orders due whose funding, commercial order, delivery/exception and settlement/refund records reconcile by next business day / all orders due | >=95% |
| Delivery dispute rate | Orders entering `DISPUTED` / dispatched orders | <2% |
| One-day complaint closure | Complaints due in period closed within one business day / all complaints due in period | >=90% |
| Fraud/reconciliation loss bps | Confirmed unrecovered fraud plus reconciliation loss / Stage-1 settled throughput x 10,000 | <10 bps |
| Critical privacy/security incidents | Count using Wema severity taxonomy | 0 |

### 12.3 Bank economics and credit risk

| Metric | Exact definition | Pilot gate |
|---|---|---:|
| Fulfilled-order contribution | Payment contribution + supplier-funded contribution - variable API/USSD/SMS/agent/support/fraud costs, excluding lending income and temporary subsidy | Positive |
| Wema-captured TPV | Sum of settled MarketFlow order value per active merchant per calendar month | >=NGN 250,000 |
| Average Wema balance | Daily closing balance sum / observed days for active merchant cohort | >=NGN 50,000 |
| Net payment contribution | Payment revenue less direct payment cost / settled payment volume | >=0.20% |
| Activated CAC | Eligible acquisition/onboarding cost / merchants completing first verified order | <=NGN 5,000 |
| Monthly merchant contribution | Total contribution / active merchants, with lending and non-lending components separate | >=NGN 1,000 by month 6 |
| PAR30 | Outstanding principal more than 30 days past due / total outstanding principal | <=6% |
| Annualized net credit loss | `(charge-offs - recoveries) / average credit book x 365 / observed days` | <=8-10% |

Illustrative economics may show NGN 300,000 monthly payment volume, NGN 60,000 average
balance and approximately NGN 1,507 contribution per steady active merchant only when
the component assumptions are visible. They are not Wema pricing or a forecast.

### 12.4 Fairness and oversight slices

Decline, human-review, appeal, approval, repayment, complaint, dispute and loss outcomes
must be reportable by gender, geography and onboarding tier. Small cells are
suppressed. A difference is a review trigger, not proof of discrimination or a reason
to use protected characteristics in the limit rule.

## 13. Pilot Progression and Stop Rules

### Discovery - 2 weeks

- Observe 50 merchants through cash handling, ordering, payment, delivery and stockout
  cycles.
- Validate actual baskets, margins, transport cost, deposit friction, outages,
  supplier service benefit and willingness to reserve or accept a receipt sweep.

### Stage 1 - 12 weeks, utility before credit

- 200 licensed merchants, two approved distributors and three to five fixed
  Wema-exclusive agent points.
- Balance-funded and cash-funded orders, optional breakable reserve and full
  reconciliation.
- Delayed-start comparison group.
- Credit decisions in shadow mode only.

### Stage 2 - controlled top-up

Starts only if Stage 1 proves repeat value without subsidized lending. Invite merchants
with six to eight verified cycles, use small manually reviewed caps, pay suppliers
directly and stop new credit immediately for material control or reconciliation
incidents.

### Stop or redesign when

- supplier price, stock-priority or delivery benefit does not exceed deposit friction;
- fewer than 50% of activated merchants complete a second verified order;
- merchants use the pay-now rail only when promised credit;
- collusion cannot remain below Wema's approved loss threshold;
- merchants routinely route receipts away to avoid a fair disclosed mandate;
- Open Banking is unavailable and Wema-only data cannot produce safe economics;
- credit loss or servicing cost eliminates contribution;
- the build duplicates RetailPay, ALATPay, POS or supplier logistics; or
- no single Wema owner controls product, P&L and risk outcomes.

## 14. Explicit Non-Goals and Disclaimers

### 14.1 Non-goals

The MVP and proposed pilot do not:

- create or hold a wallet outside Wema;
- deploy a separate mass POS fleet;
- replace RetailPay inventory/customer management;
- become a supplier marketplace or logistics operator;
- pool ajo/cooperative money or use group liability;
- treat a cash deposit or self-entered sale as verified commerce;
- sweep every incoming transfer or any external account;
- let an agent, supplier or association price, promise, approve or override credit;
- use contacts, call logs, photos, patient records, prescription data or social shaming;
- use an LLM for eligibility, approval, collections or money movement;
- claim offline payment success;
- screen-scrape another bank or collect customer banking credentials;
- call NIBSS, NIMC, a bureau or a bank directly from the hackathon client;
- establish production product pricing, credit policy, health-product permission or
  legal/regulatory approval; or
- prove pilot impact from the synthetic dashboard.

### 14.2 Disclaimers shown in the product

- `Hackathon demonstration. All people, balances, payments and outcomes are fictional.`
- `No connection to Wema core banking, BankPass, NIMC, NIBSS, a credit bureau, supplier or production Open Banking endpoint.`
- `No real money is moved and no screen is a live Wema credit offer.`
- `Eligibility is an illustrative deterministic rule, not approved Wema credit policy.`
- `Open Banking data shown here is synthetic, read-only and optional; read consent is not debit consent.`
- `Synthetic pilot metrics are interface fixtures, not Wema results, pricing or forecasts.`

Production launch requires Wema approvals, registered-participant readiness where
applicable, confirmed Open Banking availability, KYC/AML controls, agent compliance,
supplier and outlet validation, credit/bureau policy, consumer disclosures, complaints
operations, security testing, a DPIA, data retention/deletion rules and core-ledger
reconciliation.

## 15. Definition of Done

The MVP is accepted only when:

1. the complete script in Section 10 runs after a deterministic reset;
2. all P0 user stories and API acceptance cases pass;
3. all simulated integrations are unmistakably labelled in API and UI;
4. order, funding, consent, credit and receipt state guards reject invalid transitions;
5. every posted movement balances in the shadow ledger and every reversal is linked and
   idempotent;
6. a trade record cannot exist without invoice, settlement and merchant delivery proof;
7. cash-in and self-entered sales do not change verified-cycle or credit inputs;
8. the offer is supplier-paid and reserve, external-read and repayment permissions are
   separate;
9. the protected floor, non-business receipt exclusion and reversal behavior are
   demonstrated;
10. the Open Banking comparison is optional, synthetic and not required for the
    primary journey;
11. the dashboard exposes formulas and synthetic source labels rather than unsupported
    claims; and
12. an auditor can reconstruct the golden path and each negative test from append-only
    evidence.
