# MarketFlow Blueprint Alignment

This document traces the executable repository against
[`Wema_Hackaholics_MarketFlow_Blueprint.md`](../Wema_Hackaholics_MarketFlow_Blueprint.md).
It is an implementation inventory, not a claim that simulated integrations or seeded
figures are production evidence. A requirement described only in
[`PRODUCT_SPEC.md`](./PRODUCT_SPEC.md) is not counted as implemented.

## Status Key

| Status | Meaning |
|---|---|
| `Implemented` | Executable behavior exists in the current API or frontend and has direct evidence. |
| `Implemented in this alignment pass` | Executable behavior was added during the final blueprint-alignment work and verified before this document was finalized. |
| `Simulated demo boundary` | The local behavior is intentionally fictional or adapter-backed; production assurance depends on Wema or a named partner. |
| `Pilot dependency` | The requirement needs real partners, regulated infrastructure, field data or governance and cannot be proven by the local build. |
| `Gap` | The blueprint requires the behavior or evidence, but the current executable product does not provide it. |

## Product And Journey Alignment

| Blueprint requirement | Blueprint reference | Executable evidence and boundary | Status |
|---|---|---|---|
| Wema-owned restock rail, not a wallet, POS, marketplace, inventory suite or generic cash loan | [lines 3-21](../Wema_Hackaholics_MarketFlow_Blueprint.md#L3-L21) | The application is organized around a Wema restock pocket, approved catalogue, order lifecycle and supplier-paid top-up; all external connections are declared simulated in [README.md:3-22](../README.md#L3-L22). | `Implemented` |
| Start with licensed community-pharmacy/PPMV stock and keep patient data out | [lines 14-18](../Wema_Hackaholics_MarketFlow_Blueprint.md#L14-L18), [336-339](../Wema_Hackaholics_MarketFlow_Blueprint.md#L336-L339) | The seeded merchant is a fictional Tier-2 health retailer and catalogue rows are restricted to approved generic/OTC stock in [backend/app/seed.py:53-109](../backend/app/seed.py#L53-L109); tests reject patient and prescription fields in [backend/tests/test_api.py:49-67](../backend/tests/test_api.py#L49-L67). Licensing, KYB and permitted-product validation remain fictional. | `Simulated demo boundary` |
| Individual account, restock pocket and designated business-receipt stream; no pooled money or group authority | [lines 85-96](../Wema_Hackaholics_MarketFlow_Blueprint.md#L85-L96) | Merchant, settlement balance and individual pocket are separate domain records in [backend/app/models.py](../backend/app/models.py); receipt qualification is restricted to Wema settlement plus business purpose in [backend/app/finance_service.py:705-746](../backend/app/finance_service.py#L705-L746). No group-wallet or group-debit entity exists. | `Implemented` |
| Wema/BankPass onboarding and tier enforcement | [lines 105-108](../Wema_Hackaholics_MarketFlow_Blueprint.md#L105-L108) | The UI/API expose a fictional verified KYC tier and the order service protects the seeded account floor. NIN/BVN verification, tier upgrade and production account limits are Wema integrations, not local services. | `Simulated demo boundary` |
| Optional 2-5% reserve, daily cap, remaining goal, protected floor, pause/release and exact reversal | [lines 110-115](../Wema_Hackaholics_MarketFlow_Blueprint.md#L110-L115), [152-166](../Wema_Hackaholics_MarketFlow_Blueprint.md#L152-L166) | The deterministic allocation, settings and reversal logic exist in [backend/app/domain.py:150-192](../backend/app/domain.py#L150-L192) and [backend/app/finance_service.py](../backend/app/finance_service.py). It applies only to qualifying business receipts and now calculates the reserve from the gross receipt independently from repayment; [backend/tests/test_domain.py:46-60](../backend/tests/test_domain.py#L46-L60) verifies that distinction. | `Implemented in this alignment pass` |
| Approved basket, immutable order identity, supplier, prices and explicit states | [lines 117-119](../Wema_Hackaholics_MarketFlow_Blueprint.md#L117-L119) | Catalogue scope, quantity and supplier checks plus immutable line snapshots are enforced in [backend/app/order_service.py:80-177](../backend/app/order_service.py#L80-L177); the state machine is in [backend/app/domain.py:80-113](../backend/app/domain.py#L80-L113). | `Implemented` |
| Account-funded order is held before delivery rather than presented as supplier settlement | [lines 121-125](../Wema_Hackaholics_MarketFlow_Blueprint.md#L121-L125) | Exact pocket or settlement funding creates a hold and blocks premature dispatch in [backend/app/order_service.py:193-283](../backend/app/order_service.py#L193-L283); API assertions are in [backend/tests/test_api.py:91-145](../backend/tests/test_api.py#L91-L145). | `Implemented` |
| Agent cash is tied to an order and remains pending until independent Wema confirmation | [lines 121-125](../Wema_Hackaholics_MarketFlow_Blueprint.md#L121-L125), [345](../Wema_Hackaholics_MarketFlow_Blueprint.md#L345) | An agent-only command creates an exact order-linked `POSTING_PENDING` intent without changing order or money state; a separate Wema-Ops-only command creates the balanced posting and hold in [backend/app/funding_service.py:116-265](../backend/app/funding_service.py#L116-L265) and [backend/app/routes.py:321-370](../backend/app/routes.py#L321-L370). Role denial, pending-state invariants, idempotency and balanced posting are covered in [backend/tests/test_funding_intent.py:18-289](../backend/tests/test_funding_intent.py#L18-L289). | `Implemented in this alignment pass` |
| Supplier dispatch, merchant-only one-time delivery confirmation and post-confirmation settlement | [lines 127-130](../Wema_Hackaholics_MarketFlow_Blueprint.md#L127-L130) | Dispatch, hashed demo OTP, confirmation and verification are enforced in [backend/app/order_service.py:285-416](../backend/app/order_service.py#L285-L416). The supplier settlement is a clearly simulated ledger event. | `Implemented` |
| Verified trade requires invoice, Wema settlement and delivery evidence; cash-in/self-report receives no underwriting weight | [lines 132-135](../Wema_Hackaholics_MarketFlow_Blueprint.md#L132-L135) | Verification refuses incomplete proof and creates the three-reference trade record in [backend/app/order_service.py:323-416](../backend/app/order_service.py#L323-L416); the API test asserts all three evidence types in [backend/tests/test_api.py:171-184](../backend/tests/test_api.py#L171-L184). Eligibility counts verified orders and qualifying Wema inflows, not cash-in or self-report. | `Implemented` |
| Downloadable merchant trade record | [lines 205-215](../Wema_Hackaholics_MarketFlow_Blueprint.md#L205-L215) | [frontend/src/views/OrdersView.tsx:250-283](../frontend/src/views/OrdersView.tsx#L250-L283) exports a labelled demonstration JSON containing the frozen order, supplier, items, totals and three verification references; the action is available only for an order with a trade record at [frontend/src/views/OrdersView.tsx:655-680](../frontend/src/views/OrdersView.tsx#L655-L680). | `Implemented in this alignment pass` |
| Top-up only after repeat trade, supplier paid directly and no cash refund | [lines 137-140](../Wema_Hackaholics_MarketFlow_Blueprint.md#L137-L140) | Six verified cycles, a 90-day window and supplier-linked invoice are required in [backend/app/finance_service.py:49-165](../backend/app/finance_service.py#L49-L165). Acceptance holds the merchant contribution and facility commitment; settlement activates only after verified delivery in [backend/app/finance_service.py:419-506](../backend/app/finance_service.py#L419-L506). | `Implemented` |
| Explainable four-cap limit and disclosed offer | [lines 168-191](../Wema_Hackaholics_MarketFlow_Blueprint.md#L168-L191), [325-329](../Wema_Hackaholics_MarketFlow_Blueprint.md#L325-L329) | The four caps are calculated in [backend/app/domain.py:195-219](../backend/app/domain.py#L195-L219); reasons and inputs are exposed in [backend/app/finance_service.py:123-345](../backend/app/finance_service.py#L123-L345). Principal, fee, total, annualized rate, sweep, term, late/early treatment and complaint route block incomplete acceptance in [frontend/src/views/FinanceView.tsx](../frontend/src/views/FinanceView.tsx). | `Implemented` |
| Separate repayment instruction; qualifying-receipt sweep is capped and preserves the floor | [lines 142-146](../Wema_Hackaholics_MarketFlow_Blueprint.md#L142-L146) | Offer acceptance persists a repayment-mandate reference and acceptance time separately from terms and Open Banking consent in [backend/app/models.py:375-410](../backend/app/models.py#L375-L410) and [backend/app/finance_service.py:440-470](../backend/app/finance_service.py#L440-L470). Only a facility with that mandate can receive the 8% qualifying-receipt allocation; [backend/tests/test_api.py:279-295](../backend/tests/test_api.py#L279-L295) verifies the evidence. | `Implemented in this alignment pass` |
| Wema Ops posts a qualifying receipt; its repayment and reserve allocations reverse exactly and idempotently | [lines 142-146](../Wema_Hackaholics_MarketFlow_Blueprint.md#L142-L146), [494-495](../Wema_Hackaholics_MarketFlow_Blueprint.md#L494-L495) | Source and purpose controls, balanced allocations and exact reversal exist in [backend/app/finance_service.py:676-939](../backend/app/finance_service.py#L676-L939). The receipt route is Wema-Ops-only and API tests cover role denial, allocation and replay-safe reversal in [backend/tests/test_api.py:329-389](../backend/tests/test_api.py#L329-L389). | `Implemented in this alignment pass` |
| Household/external receipts allocate zero | [lines 113-115](../Wema_Hackaholics_MarketFlow_Blueprint.md#L113-L115), [142-146](../Wema_Hackaholics_MarketFlow_Blueprint.md#L142-L146) | A non-qualifying household transfer posts with `qualifying=false`, zero repayment/reserve, full settlement net, and unchanged facility outstanding in [backend/tests/test_api.py:391-416](../backend/tests/test_api.py#L391-L416). | `Implemented in this alignment pass` |
| Final receipt closes the facility and later receipts stop servicing it | [line 496](../Wema_Hackaholics_MarketFlow_Blueprint.md#L496) | A capped qualifying receipt reduces outstanding to zero and sets `REPAID`; a later business receipt allocates zero repayment and carries no facility reference in [backend/tests/test_api.py:418-461](../backend/tests/test_api.py#L418-L461). | `Implemented in this alignment pass` |

## Channels, Authority And Data

| Blueprint requirement | Blueprint reference | Executable evidence and boundary | Status |
|---|---|---|---|
| Feature-phone access and a `*945#` order demonstration | [lines 82-93](../Wema_Hackaholics_MarketFlow_Blueprint.md#L82-L93), [486-488](../Wema_Hackaholics_MarketFlow_Blueprint.md#L486-L488) | [frontend/src/views/ChannelsView.tsx:259-900](../frontend/src/views/ChannelsView.tsx#L259-L900) provides a six-step browser simulator: fictional KYC, approved standard basket, frozen commercial confirmation, server-checked order submission, agent cash intent and independent Wema posting. The shared contract typechecks and the funding leg has backend tests. | `Implemented in this alignment pass` |
| Production `*945#`, SMS/IVR confirmation and fixed-agent terminal integration | [lines 82-93](../Wema_Hackaholics_MarketFlow_Blueprint.md#L82-L93), [121-125](../Wema_Hackaholics_MarketFlow_Blueprint.md#L121-L125) | The browser reproduces the decision flow only. Session state, telco/USSD gateway, Wema identity, independent SMS/IVR receipt and certified terminal deployment are not local integrations. | `Pilot dependency` |
| Merchant, agent, supplier and Wema Ops actions are visibly separated in the demonstration | [lines 95-96](../Wema_Hackaholics_MarketFlow_Blueprint.md#L95-L96), [266](../Wema_Hackaholics_MarketFlow_Blueprint.md#L266) | The application exposes a fictional actor switcher, hides commands from the wrong actor and sends `X-Actor-Role`; the cash-intent API specifically enforces agent creation and Wema-Ops confirmation through [backend/app/auth.py:10-46](../backend/app/auth.py#L10-L46) and [backend/app/routes.py:128-136](../backend/app/routes.py#L128-L136). | `Implemented in this alignment pass` |
| Route-level fictional actor authorization across orders, delivery, verification, reserve, consent, credit, receipts and operations | [lines 95-96](../Wema_Hackaholics_MarketFlow_Blueprint.md#L95-L96), [292-300](../Wema_Hackaholics_MarketFlow_Blueprint.md#L292-L300) | Command routes now declare merchant, agent, supplier or Wema-Ops dependencies in [backend/app/routes.py:248-605](../backend/app/routes.py#L248-L605) and [backend/app/routes.py:693-1037](../backend/app/routes.py#L693-L1037). Tests exercise representative denials for dispatch, verification, core receipts, operations and cash-intent confirmation in [backend/tests/test_api.py](../backend/tests/test_api.py) and [backend/tests/test_funding_intent.py](../backend/tests/test_funding_intent.py). | `Implemented in this alignment pass` |
| Production authentication, RBAC and maker-checker | [lines 292-300](../Wema_Hackaholics_MarketFlow_Blueprint.md#L292-L300) | `X-Actor-Role` is a fictional demonstration header, not authenticated identity. Wema IAM, scoped service credentials, segregation of duties and two-person supplier/refund approval remain required. | `Pilot dependency` |
| Optional purpose-specific Open Banking consent, revocation and before/after obligation comparison; never debit authority | [lines 193-203](../Wema_Hackaholics_MarketFlow_Blueprint.md#L193-L203), [304-313](../Wema_Hackaholics_MarketFlow_Blueprint.md#L304-L313) | Persisted `EXTERNAL_DATA_READ` consent, append-only grant/revoke events and an isolated synthetic obligation comparison are implemented in [backend/app/models.py:83-175](../backend/app/models.py#L83-L175), [backend/app/open_banking_service.py:24-250](../backend/app/open_banking_service.py#L24-L250) and [backend/app/routes.py:611-686](../backend/app/routes.py#L611-L686). Tests prove idempotency, revocation, `debitAuthority=false`, unchanged primary eligibility and unchanged balances, receipts and ledger counts in [backend/tests/test_open_banking.py:22-297](../backend/tests/test_open_banking.py#L22-L297). | `Implemented in this alignment pass` |
| Separate visible Open Banking sandbox screen | [lines 497-498](../Wema_Hackaholics_MarketFlow_Blueprint.md#L497-L498) | [frontend/src/views/OpenBankingView.tsx:31-439](../frontend/src/views/OpenBankingView.tsx#L31-L439) walks through optional grant, Wema-only limit, synthetic external obligation, reduced comparison and revocation. It states that the comparison cannot create an offer or change primary eligibility and was verified by frontend typecheck. | `Implemented in this alignment pass` |
| External read consent and repayment instruction remain distinct | [lines 331-334](../Wema_Hackaholics_MarketFlow_Blueprint.md#L331-L334) | Open Banking consent has its own versioned record/events, while the accepted credit offer stores a separate repayment mandate reference and time; neither grants the other authority. | `Implemented in this alignment pass` |
| Optional reserve is a separately versioned consent/mandate record | [lines 110-115](../Wema_Hackaholics_MarketFlow_Blueprint.md#L110-L115), [331-334](../Wema_Hackaholics_MarketFlow_Blueprint.md#L331-L334) | Reserve settings and merchant controls are persisted on the pocket, but there is no separate versioned reserve-mandate evidence record with grant/pause/revoke events. | `Gap` |
| No direct vendor connection to Wema core, NIBSS/NIMC, bureau, supplier or production Open Banking | [lines 271-290](../Wema_Hackaholics_MarketFlow_Blueprint.md#L271-L290) | The React client calls FastAPI only; every unavailable connection returns simulation metadata and the persistent UI banner states “No real money” in [frontend/src/components/Shell.tsx:144-161](../frontend/src/components/Shell.tsx#L144-L161). | `Implemented` |
| Production identity, mTLS, HSM keys, signed events, tokenization, DPIA and registered-participant controls | [lines 292-339](../Wema_Hackaholics_MarketFlow_Blueprint.md#L292-L339) | These are explicitly outside the local demonstration in [README.md:88-98](../README.md#L88-L98) and [docs/ARCHITECTURE.md:84-96](./ARCHITECTURE.md#L84-L96). They require Wema Security, Compliance and production platforms. | `Pilot dependency` |

## Fraud, Operations And Partner Controls

| Blueprint requirement | Blueprint reference | Executable evidence and boundary | Status |
|---|---|---|---|
| Replay protection, explicit state machines and balanced shadow ledger | [lines 292-300](../Wema_Hackaholics_MarketFlow_Blueprint.md#L292-L300) | Command idempotency is centralized in [backend/app/idempotency.py](../backend/app/idempotency.py); order/credit transitions are in [backend/app/domain.py](../backend/app/domain.py); balanced entries and reconciliation are asserted in [backend/app/ledger.py](../backend/app/ledger.py) and [backend/tests/test_api.py](../backend/tests/test_api.py). | `Implemented` |
| Approved SKU scope, quantity controls and no patient/prescription data | [lines 336-339](../Wema_Hackaholics_MarketFlow_Blueprint.md#L336-L339), [346](../Wema_Hackaholics_MarketFlow_Blueprint.md#L346) | The order service enforces supplier, allowed-product, stock and quantity constraints. Catalogue values and supplier approval are fictional fixtures. | `Simulated demo boundary` |
| Duplicate invoice hash, price-band anomalies and maker-checker supplier/refund control | [lines 292-300](../Wema_Hackaholics_MarketFlow_Blueprint.md#L292-L300), [346](../Wema_Hackaholics_MarketFlow_Blueprint.md#L346) | Request idempotency is not invoice-duplicate detection. No complete supplier invoice hash registry, anomaly decision or two-actor maker-checker path is executable. | `Gap` |
| Collusion, related-account, circular-transfer, SIM-swap, concentration and field-audit controls | [lines 341-352](../Wema_Hackaholics_MarketFlow_Blueprint.md#L341-L352) | Supplier-direct settlement and OTP reduce diversion, but the graph, device, concentration, watchlist and field-audit controls are not implemented locally. | `Pilot dependency` |
| Direct complaint and human review/appeal with outcome audit | [lines 191](../Wema_Hackaholics_MarketFlow_Blueprint.md#L191), [325-329](../Wema_Hackaholics_MarketFlow_Blueprint.md#L325-L329) | The offer exposes reason codes and a demonstration complaint route. There is no executable complaint case or human-review/appeal workflow. | `Gap` |
| One cluster, two approved distributors, 200 licensed outlets and 3-5 compliant fixed agents | [lines 100-103](../Wema_Hackaholics_MarketFlow_Blueprint.md#L100-L103), [406-415](../Wema_Hackaholics_MarketFlow_Blueprint.md#L406-L415) | The live seed contains one fictional merchant, one supplier and two demo agents in [backend/app/seed.py](../backend/app/seed.py). Real KYB, licensing, contracts, SLAs, refunds, price bands and agent geo-fencing must precede a pilot. | `Pilot dependency` |

## Value, Economics And Pilot Evidence

| Blueprint requirement | Blueprint reference | Executable evidence and boundary | Status |
|---|---|---|---|
| Merchant receives a documented supplier-funded price, delivery or stock-priority benefit | [lines 205-218](../Wema_Hackaholics_MarketFlow_Blueprint.md#L205-L218) | Order savings now use the positive difference between fictional catalogue `previous_price` and current price rather than an unconditional percentage in [backend/app/order_service.py:90-160](../backend/app/order_service.py#L90-L160). This improves demo truthfulness but is still not evidence of supplier funding, normalized landed-cost reduction or benefit exceeding deposit friction. | `Gap` |
| Fewer stockout days and more predictable fulfilment | [lines 205-218](../Wema_Hackaholics_MarketFlow_Blueprint.md#L205-L218) | Order status and supplier fulfilment are visible, but treatment/comparison stockout observations are not collected. | `Pilot dependency` |
| Wema gains active accounts, balances, payment volume, safer supplier-directed credit and reusable trade data | [lines 220-237](../Wema_Hackaholics_MarketFlow_Blueprint.md#L220-L237) | The trade and ledger graph demonstrates how Wema could capture these outcomes. The demo does not calculate deposit lift, incremental TPV, acquisition cost, loss-adjusted margin or cross-segment revenue. | `Gap` |
| Per-merchant contribution model and economic scale gates | [lines 354-392](../Wema_Hackaholics_MarketFlow_Blueprint.md#L354-L392) | Assumptions are documented, but no executable economics endpoint or UI exposes payment revenue, funds value, supplier contribution, variable service cost, CAC, contribution or payback. Treasury, Finance and Risk must replace the assumptions. | `Gap` |
| Stage 1 proves utility before credit; Stage 2 is manual, controlled and conditional | [lines 394-432](../Wema_Hackaholics_MarketFlow_Blueprint.md#L394-L432) | The demo intentionally shows both pay-now and finance journeys, but has no cohort stage, delayed-start comparison, shadow-credit mode, manual-review gate or automatic stop switch. | `Gap` |
| Pilot scorecard exposes customer, operations, trust, economics, risk and fairness outcomes | [lines 434-466](../Wema_Hackaholics_MarketFlow_Blueprint.md#L434-L466) | Existing overview and Ops views show activity and reconciliation, not the blueprint scorecard with auditable numerators, denominators, periods and sources. The required synthetic fixture is specified in [PRODUCT_SPEC.md:691-714](./PRODUCT_SPEC.md#L691-L714), but not executable. | `Gap` |
| Kill criteria control continuation and scale | [lines 468-480](../Wema_Hackaholics_MarketFlow_Blueprint.md#L468-L480) | Kill rules are documented only; no gate evaluator prevents Stage 2 or scale based on value, retention, loss, servicing cost or ownership. | `Gap` |

## Executable Metric Contract

These formulas are the minimum implementation contract for a pilot scorecard. Each
runtime metric must return `value`, `numerator`, `denominator`, `unit`,
`period_start`, `period_end`, `formula_version`, `data_source`, `target`, `status`
and `is_synthetic`. The definitions align with
[PRODUCT_SPEC.md:800-855](./PRODUCT_SPEC.md#L800-L855).

| Metric | Executable formula | Required source and current status |
|---|---|---|
| Monthly verified participation | `distinct enrolled merchants with >=1 TradeRecord.verified_at in period / merchants enrolled and not withdrawn before period_end` | MarketFlow enrolment and trade records; `Gap` |
| Three-cycle completion | `Stage-1 merchants with >=3 verified orders in 12 weeks / all Stage-1 enrolled merchants` | Cohort registry and trade records; `Gap` |
| Second-order retention | `merchants with a second verified order / first-order merchants old enough to observe the repeat window` | Trade records and explicit observation window; `Gap` |
| Repeat spend captured by Wema | `Wema-settled wholesale value after first order / validated total wholesale spend after first order` | Wema settlement plus supplier/audit evidence of external spend; `Pilot dependency` |
| Stockout-day reduction | `1 - mean treatment stockout days / mean delayed-start stockout days` | Preselected tracer SKUs and matched field observations; `Pilot dependency` |
| Delivered-cost change | `1 - median treatment normalized landed basket cost / comparison median landed basket cost` | Supplier invoices plus delivery, transport and fee evidence; `Pilot dependency` |
| Reserve stress | `(pauses + emergency releases + opt-outs) / active reserve mandates` with reason distribution | Versioned reserve events; `Gap` |
| Cash posting success | `agent intents matched to exact core posting within SLA / all agent intents due` | Pending-intent and simulated/production core events; `Gap` |
| Next-day reconciliation | `orders fully reconciled by next business day / all orders due, including exceptions` | Order, funding, delivery and settlement events; `Gap` |
| Delivery dispute rate | `orders entering DISPUTED / dispatched orders` | Order events; `Gap` |
| One-day complaint closure | `complaints closed within one business day / complaints due` | Complaint cases and business calendar; `Gap` |
| Fraud/reconciliation loss | `(confirmed unrecovered fraud + reconciliation loss) / Stage-1 settled throughput * 10,000` | Confirmed loss cases and ledger throughput; `Gap` |
| Fulfilled-order contribution | `payment contribution + supplier contribution - API/USSD/SMS/agent/support/fraud variable cost`, excluding lending and subsidy | Finance-approved revenue/cost inputs; `Pilot dependency` |
| Wema-captured TPV | `sum settled MarketFlow order value / active merchants in month` | Settlement and activity records; `Gap` |
| Average Wema balance | `sum daily closing Wema balances / observed merchant-days` | Wema core daily balances; `Pilot dependency` |
| Net payment contribution | `(payment revenue - direct payment cost) / settled payment volume` | Wema Finance and payment-cost ledger; `Pilot dependency` |
| Activated CAC | `eligible acquisition and onboarding cost / merchants completing first verified order` | Acquisition cost and trade records; `Pilot dependency` |
| Monthly merchant contribution | `(non-lending contribution + separately reported lending contribution) / active merchants` | Finance-approved economics inputs; `Pilot dependency` |
| PAR30 | `principal >30 days past due / total outstanding principal` | Facility schedule and repayment ledger; `Gap` |
| Annualized net credit loss | `(charge-offs - recoveries) / average credit book * 365 / observed days` | Wema lending loss and recovery records; `Pilot dependency` |

No scorecard may infer external wholesale spend, stockout days, customer acquisition
cost or production loss from the current synthetic transaction ledger alone.

## Deliberate Non-Features

The current design remains aligned with the exclusions in
[blueprint lines 256-269](../Wema_Hackaholics_MarketFlow_Blueprint.md#L256-L269):

- no wallet or pooled cooperative custody outside Wema;
- no new mass POS fleet, logistics operation or open supplier marketplace;
- no underwriting of self-entered sales or cash deposits as verified commerce;
- no sweep from every transfer or from an external account;
- no agent authority to price, promise or approve credit;
- no contacts, call logs, patient data or social-shaming collections;
- no LLM approval or autonomous money movement; and
- no claim that an offline or simulated payment succeeded.

These are `Implemented` as architectural and data-contract boundaries. Enforcement
against real users and integrations remains part of Wema's production controls.

## Launch Decision

### Hackathon demonstration: conditionally ready

The executable product is ready to demonstrate the core thesis: an approved restock
order is funded, held, dispatched, merchant-confirmed, supplier-settled and converted
into a three-proof trade record; deterministic caps can then create a disclosed,
supplier-paid top-up whose receipt allocation and reversal are auditable.

“Ready” is limited to a fictional, no-real-money environment. Before the final
presentation, the build must pass backend tests, frontend typecheck/build and the
strict smoke journey, and every item marked `Implemented in this alignment pass` must
be exercised rather than shown as a static screen. The presentation must not claim
that merchant savings, stockout reduction, Wema contribution or Open Banking
production connectivity has been proven.

### Controlled pilot: no-go

A controlled pilot is not ready for approval. Wema should not release customer funds
or credit until all of the following are satisfied:

1. Discovery validates actual baskets, landed cost, stockout baseline, deposit
   friction, supplier benefit and willingness to reserve or accept a sweep.
2. Two suppliers, 200 licensed outlets and 3-5 compliant fixed agents complete KYB,
   licensing, contracts, price bands, service levels and refund procedures.
3. Wema owns production authentication, core posting, settlement, lending, bureau,
   complaint, human-review, reconciliation, fraud, privacy and security controls.
4. Stage 1 operates without live credit, with a delayed-start comparison group and
   the executable scorecard above.
5. Stage 2 remains disabled until customer utility, operations, economics and risk
   gates pass and one Wema GM owns the P&L and risk decision.

The correct current decision is therefore **hackathon mechanics ready after final
verification; controlled-pilot no-go until partner, control, outcome and economics
evidence exists**.
