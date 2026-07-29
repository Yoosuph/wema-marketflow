# Wema Hackaholics 7.0 Solution Blueprint

## Executive decision

Build **Wema MarketFlow**, a Wema-owned restock rail for cash-heavy micro-retailers.

> Every completed restock becomes a verified business record. That record helps the
> merchant fund the next restock safely.

MarketFlow is not a new wallet, POS terminal, inventory application, marketplace, or
generic loan. It is an orchestration 

layer over Wema's existing accounts, `*945#`,
BankPass agents, ALATPay, POS/NQR, lending systems, and supplier relationships.

The first controlled launch should be with community pharmacies and licensed Patent
and Proprietary Medicine Vendors (PPMVs) already reachable through Wema's automated
SCIDaR Health Financing Facility. This gives Wema a real distribution wedge, known
inventory cycles, approved suppliers, and an essential-goods outcome. After proving
the model, Wema can extend it to women-led provisions/FMCG traders through SARA.

Submit the idea primarily under the **Financial Inclusion** track. Open Banking is the
intelligence layer and future scale advantage, not a second product.

## The problem the PDF is actually asking teams to solve

The document rejects two shallow answers:

1. Open Banking must produce an action, not another balance dashboard.
2. Financial inclusion must create recurring utility, not another account or wallet.

MarketFlow answers both:

- **After APIs connect:** transaction data helps identify obligations and cash-flow
  volatility, size a safe restock gap, prevent over-lending, and adjust a reserve or
  repayment instruction.
- **Why people do not participate fully:** their earnings are irregular and cash-heavy,
  while their most important business expense is a periodic lump-sum restock. Formal
  accounts do not currently translate that cycle into a useful record or timely stock.

There is an important cold-start truth: a genuinely unbanked person has no external
bank data to aggregate. MarketFlow therefore creates useful first-party trade data from
a real supplier order first, then enriches it with Open Banking data when available.

## Evidence behind the choice

EFInA's 2023 survey reports:

- Formal inclusion reached 64%, but 26% of adults remained excluded.
- 87% of adults received income mainly in cash and 97% used cash for goods/services.
- Little or irregular income became a barrier for 49% of unbanked adults.
- Mobile-phone access reached 93%, but smartphone use was only 27%.
- Rural exclusion was 37%, versus 17% in urban areas.
- 85% had run out of money for essentials during the preceding year.
- Among adults pursuing a goal, 55% wanted to start or grow a business, but only 1%
  used formal credit for that goal.

This means a smartphone-only product, a fixed daily saving rule, or a fixed daily loan
instalment is structurally mismatched to the intended user.

## Ideas screened

| Concept | Decision | Critical reason |
|---|---|---|
| Generic merchant wallet or QR rewards | Reject | It moves money but does not improve the restock outcome. |
| Digital ajo/cooperative wallet | Later only | It introduces pooled custody, payout-order, default, and governance disputes. |
| USSD bookkeeping plus an AI score | Reject | Self-entered sales are easy to fabricate and offer weak immediate value. |
| Generic cross-bank finance coach | Reject | Advice is not a daily operating workflow and national APIs are not fully live. |
| Farm input/off-taker finance | Later vertical | High value, but weather, seasonality, logistics, and off-taker risk expand the pilot. |
| Supplier-linked restock rail | Select | It ends in verified goods delivered, not merely data displayed or money moved. |

## Initial user and use case

**Persona:** Amina runs a licensed medicine outlet in a peri-urban community. She sells
mostly for cash, receives some transfers into two personal accounts, restocks approved
products every few days, and has no reliable financial statements. A stockout loses a
sale and can leave a customer without a nearby source of an essential product.

**Her job to be done is not "manage my finances."** It is:

> Help me obtain the right stock at a fair delivered price without trapping household
> money or giving me a loan I cannot repay.

The product must work on a feature phone. ALAT adds richer views for smartphone users,
but it cannot be the only channel.

## Product structure

Each merchant has:

- An individual Wema account at the appropriate KYC tier.
- A visible, individually owned **Restock Pocket** or earmarked sub-ledger.
- A designated business-receipt stream for POS, NQR, ALATPay, transfers, or cash-in.
- Access to approved supplier catalogues through `*945#`, an existing compliant Wema
  terminal menu, ALAT, or assisted agent service.

The association, SCIDaR partner, or distributor may educate and coordinate. It cannot
see member balances, debit funds, approve credit, or hold pooled customer money.

## Exact merchant workflow

1. **Partner setup**
   Wema selects one state/cluster, 2 approved distributors, 200 licensed outlets, and
   3-5 fixed Wema-exclusive agent points. Suppliers are KYB-checked; permitted SKUs,
   normal price bands, dispatch rules, refunds, and service levels are agreed.

2. **Onboarding**
   BankPass/Wema validates NIN or BVN electronically and opens or upgrades the
   appropriate account. Merchants whose normal restock exceeds Tier-1 limits must be
   upgraded properly. Deposits must never be split to evade a tier limit.

3. **Reserve**
   The merchant chooses whether and how much to reserve. A user-selected 2-5% split can
   apply only to the designated Wema business-receipt stream. It has a naira cap and a
   protected balance floor. Household transfers, remittances, and external accounts are
   never silently swept. The merchant can pause or release optional savings through
   USSD without losing principal.

4. **Order**
   The merchant selects a standard SKU basket or accepts a supplier invoice. The system
   creates an immutable `order_id`, supplier, invoice, amount, SKU category, and state.

5. **Funding**
   The order can be funded from account balance or cash deposited at a registered Wema
   agent against the order reference. A network outage may queue an order intent, but
   no receipt may claim that funds moved until Wema confirms posting independently by
   SMS, USSD balance, IVR, or bank receipt.

6. **Fulfilment**
   The supplier dispatches or presents the goods. The merchant inspects them and
   confirms a single-use delivery code personally. Wema then settles under the agreed
   supplier rule and records the fulfilled trade event.

7. **Verified history**
   A verified event requires an approved invoice, Wema settlement, and merchant
   delivery confirmation. A cash deposit alone proves only a deposit. A self-entered
   sale receives zero underwriting weight.

8. **Later stock top-up**
   Only after 6-8 successfully funded and delivered cycles may Wema offer a small,
   disclosed inventory facility. Wema pays the supplier, never the merchant. There is
   no group guarantee and no cash refund.

9. **Repayment**
   The merchant separately accepts a mandate that routes a capped percentage of
   qualifying Wema business receipts to repayment. Zero-sales days produce no sweep,
   but the loan still has a clear maturity, total-cost cap, and fallback treatment.
   Read-only Open Banking consent never authorizes a debit from another bank.

## What the intelligence actually does

The first version should use deterministic, explainable rules, not an LLM.

### Reserve rule

For an explicitly designated business receipt:

```text
reserve_amount =
  min(
    merchant_selected_rate * qualifying_receipt,
    daily_naira_cap,
    remaining_restock_goal
  )
```

Do not move funds if the post-split available balance would fall below the merchant's
protected floor. Reverse the split if the triggering payment reverses.

### Initial credit rule

Wema Credit Risk must set final policy. A conservative example for testing is:

```text
initial_limit =
  min(
    25% of trailing 90-day verified business inflows,
    amount repayable from at most 15% of expected Wema business receipts,
    70% of the approved supplier invoice,
    NGN 150,000
  )
```

The engine must also check:

- KYC tier and account limits.
- Completed verified restock cycles.
- Existing Wema and bureau-reported debt.
- Cash-flow volatility and recent adverse decline.
- Fraud/watchlist and related-account signals.
- Supplier concentration and invoice price anomalies.

A low score produces a reason code and human-review route, not an opaque rejection.

### Open Banking enhancement

When official production endpoints are available, explicit customer consent can add:

- Cross-bank inflow regularity.
- Existing loan repayments and recurring obligations.
- Unexplained transfer loops or double-borrowing risk.
- A better protected-balance and affordability estimate.

External data does not prove cash sales, must not be used for unrelated marketing, and
must never be obtained through credential sharing or screen scraping.

## Immediate user value

MarketFlow has to work before credit is introduced:

- A flexible reserve linked to a concrete stock basket rather than abstract saving.
- A safer route than carrying a large cash amount to a wholesaler.
- Automatic receipts and a downloadable trade record.
- Aggregated ordering that produces a documented supplier-funded price, delivery, or
  stock-priority benefit.
- Fewer stockout days and more predictable fulfilment.
- A path to first formal business finance based on fulfilled trade, not collateral.

If the supplier benefit does not exceed the time, fee, and trust cost of depositing
cash, using cash remains rational and Wema should not launch.

## Value to Wema

This is a core banking growth proposition, not a CSR application:

- More active settlement accounts and low-cost balances.
- ALATPay/POS/NQR/transfer and supplier-settlement volume.
- Merchant acquisition through an existing vertical relationship.
- Better use-of-funds evidence and lower diversion risk on inventory credit.
- A merchant-supplier-delivery-repayment graph that improves underwriting over time.
- Cross-segment revenue: retail merchants, SME distributors, and corporate suppliers.
- A reusable action layer for SARA traders, FMCG, agro-dealers, and other verticals.

Wema's 2025 annual report shows strong assets to reuse: 3.75 million actively
transacting digital customers, 1.9 million active ALAT users, 84,121 agents, 110,000
POS terminals/decals issued in 2025, BankPass tiered onboarding, and an existing
automated SCIDaR facility for community pharmacists and PPMVs. It also states that
2026 priorities include deeper ecosystem engagement across retail, SME, and corporate
segments. MarketFlow directly connects those priorities.

## Why this is not a copy of existing products

Wema already has RetailPay, ALATPay, POS/NQR, SARA, savings goals, and SME/microloans.
Competitors already offer POS-led credit, bookkeeping, and distributor-paid inventory
finance. Inventory credit alone is not differentiated.

MarketFlow is defensible only if it provides all four:

1. **Verified trade graph:** approved invoice + settlement + delivery + repayment.
2. **Action:** detects a restock gap, sizes it, pays the supplier, and services it.
3. **Inclusive channels:** feature-phone and compliant fixed-agent access, not a new app.
4. **Portable affordability:** consented cross-bank context when the national system is
   live, without forcing months of activity on a single new platform.

The long-term moat is the consented trade and repayment graph plus distributor
integration. Raw Open Banking data is portable and is not a moat.

## Deliberate non-features

MarketFlow should not:

- Build another wallet or hold funds outside Wema.
- Deploy a separate mass fleet of POS devices.
- Become a supplier marketplace or logistics company.
- Pool ajo/cooperative money under a leader.
- Underwrite self-reported cash sales.
- Auto-save from every incoming transfer.
- Let agents price, promise, approve, or override credit.
- Use contact lists, call logs, photos, or social shaming for collections.
- Use an LLM to approve credit or initiate money movement.
- Claim an offline payment succeeded.

## Production architecture

```text
USSD / ALAT / Agent terminal
        |
Wema API Gateway and Identity
        |
MarketFlow Order Service
        |
Wema Core Event Feed
        |
Rules / Credit Orchestrator
        |
Wema Lending and Core Banking
        |
NIP settlement -> Approved supplier
```

The hackathon team/vendor is a Wema processor. It never holds customer money and never
calls NIBSS, NIMC, or credit bureaus directly.

Minimum controls include:

- mTLS and signed, replay-protected events.
- HSM-backed keys and tokenized customer identifiers.
- Idempotency keys and explicit order/payment state machines.
- Double-entry shadow ledger and daily reconciliation to Wema core.
- Immutable consent, decision, mandate, payment, and reversal logs.
- Role-based access and maker-checker supplier/refund controls.
- Real-time fraud/velocity monitoring.

## Regulatory boundaries

1. **Open Banking**
   PIFT and PAST data require registered participants, explicit purpose-specific
   consent, bank-side authentication, revocation, and audit records. Consent to read
   data is not consent to debit.

2. **Current implementation reality**
   As of July 2026, the intended nationwide Open Banking launch has not been confirmed
   as fully live. The production pilot must work on Wema first-party and supplier data.
   The hackathon may show a standards-aligned sandbox connector, clearly labelled as
   future optional enrichment.

3. **KYC**
   Wema, not the hackathon vendor, performs NIN/BVN verification. Tier 1 requires the
   applicable validated identifier; higher tiers require the enhanced identifiers and
   CDD. Tier limits must be enforced.

4. **Agents**
   Agent location and exclusivity requirements have been effective since April 1, 2026.
   Use Wema-exclusive agents at registered, geo-fenced premises with dedicated agent
   accounts. Keep agent cash-in separate from merchant acquiring.

5. **Lending**
   An "inventory advance" is still credit. Wema owns the facility, bureau checks,
   affordability policy, offer, disclosures, AML controls, complaints, and human
   appeal. Show principal, APR/charge, all fees, total repayment, sweep percentage,
   maturity, late treatment, and early-repayment terms before acceptance.

6. **Privacy**
   Maintain separate records for external-data consent, optional reserve mandate, and
   loan agreement. Complete a DPIA before profiling or automated decisions. The vendor
   has no secondary-use or model-training right over customer data.

7. **Health vertical**
   Validate outlet and supplier licensing and restrict the pilot catalogue to permitted,
   regulator-approved products. MarketFlow stores trade data, not patient or
   prescription data.

## Fraud controls

| Risk | Required control |
|---|---|
| Agent keeps cash | Independent real-time posting confirmation; no confirmation means cash is returned; daily reconciliation. |
| Fake or repeated invoice | Approved catalogue, invoice hash, duplicate detection, price bands, maker-checker supplier setup. |
| Supplier/merchant collusion | Delivery OTP, time/location evidence, concentration caps, random field audit, no cash refunds. |
| Circular transfer score inflation | Counterparty graph and related-account detection; cash-in alone has no sales weight. |
| SIM swap/social engineering | Registered MSISDN, Wema PIN/MFA, device-change cooling period, user limits, no PIN on agent device. |
| Leader coercion | Individual account, no group debit authority, no balance visibility, direct complaint route. |
| Over-indebtedness | Bureau checks, external obligations when available, small first limit, human review, hard maturity. |
| Inventory diversion | Supplier-direct payment, permitted SKU list, verified delivery, refund to Wema against principal. |

## Economics

The following is a sensitivity model, not Wema pricing or a forecast.

### Per active merchant per month

| Driver | Assumption | Contribution |
|---|---:|---:|
| Wema-captured payment volume | NGN 300,000 at 0.25% net | NGN 750 |
| Average Wema balance | NGN 60,000 at 8% annual funds value | NGN 400 |
| Average credit outstanding | NGN 97,500 | - |
| Credit margin after funding/capital and expected loss | Assumed | NGN 813 |
| Supplier service contribution | 0.25% of NGN 97,500 | NGN 244 |
| API, USSD, SMS | Assumed | (NGN 150) |
| Agent/field servicing | Assumed | (NGN 250) |
| Support, fraud, collections | Assumed | (NGN 300) |
| **Illustrative monthly contribution** |  | **about NGN 1,507** |

At an assumed NGN 5,000 activated-merchant acquisition cost, payback is about 3.3
active months. At 10,000 steady-state active merchants, the same assumptions imply:

- About NGN 3 billion monthly Wema-captured payment volume.
- About NGN 600 million average deposits.
- About NGN 975 million average credit book.
- About NGN 181 million annual contribution before platform fixed cost.

This model collapses if payment capture is low, balances remain external, supplier
benefits disappear, or annualized credit loss rises materially. Treasury, Finance, and
Credit Risk must replace every assumption before approval.

### Economic scale gates

- Wema-captured payment volume at least NGN 250,000 per active merchant/month.
- Average Wema balance at least NGN 50,000.
- Net payment contribution at least 0.20%.
- Annualized net credit loss no more than 8-10%.
- Activated merchant acquisition cost no more than NGN 5,000.
- Monthly contribution at least NGN 1,000 by month six.
- A supplier-funded fee, price benefit, delivery benefit, or equivalent value.

## Pilot design

### Discovery: 2 weeks

- Observe 50 merchants through complete sale, cash handling, ordering, payment,
  delivery, and stockout cycles.
- Interview merchants, agents, distributors, SCIDaR, Wema Credit, Operations,
  Compliance, Treasury, and Customer Experience.
- Establish actual order basket, frequency, margins, transport cost, cash-in friction,
  outage handling, and willingness to reserve or accept a sweep.
- Do not invent nationwide averages from the pilot.

### Stage 1: 12 weeks, utility before credit

- 200 licensed merchants.
- 2 approved distributors.
- 3-5 fixed Wema agent points.
- Delayed-start comparison group receiving normal Wema services first.
- Balance-funded and cash-funded orders.
- Optional, breakable Restock Pocket.
- Full order/payment/delivery reconciliation.
- Credit decisions run in shadow mode only.

### Stage 2: controlled top-up

Start only if Stage 1 proves repeat value without subsidized lending:

- Invite merchants with at least 6-8 verified fulfilment cycles.
- Begin with a small Wema-approved cap and manual review.
- Pay suppliers directly.
- Use a disclosed, capped Wema settlement sweep.
- Stop credit immediately for unresolved reconciliation, collusion, cash-limit breach,
  unexplained adverse decisions, or a material control incident.

### Scale

Expand toward 1,000 merchants and then another vertical only after user outcome,
economics, risk, and operational gates pass. SARA/FMCG is the logical second vertical;
Wema should integrate with distributors rather than build logistics.

## Pilot scorecard

**North star:** percentage of enrolled merchants completing at least one verified formal
restock cycle per month.

Customer and inclusion:

- At least 60% complete 3 verified restock cycles during Stage 1.
- At least 40% of repeat wholesale spend moves through Wema settlement.
- At least 20% reduction in stockout days versus the delayed-start group.
- Median delivered stock cost falls by at least 2%, or fulfilment time improves enough
  to create an equivalent documented benefit.
- Measure emergency releases, pauses, and opt-outs; high household-driven release
  means the reserve rule is too aggressive.

Operations and trust:

- Cash posting success above 99.5%.
- No unmatched agent deposit older than 24 hours.
- At least 95% next-day order/payment/delivery reconciliation.
- Delivery disputes below 2%.
- At least 90% of complaints closed within one business day.
- Fraud/reconciliation loss below 10 basis points of Stage-1 throughput.
- Zero critical privacy or security incidents.

Bank economics and risk:

- Contribution per fulfilled order positive before lending income and ongoing subsidy.
- CAC and balance/payment gates above are met by month six.
- For the credit cohort, PAR30 no more than 6% and annualized net credit loss no more
  than 8-10%.
- Report decline, appeal, repayment, and complaint outcomes by gender, geography, and
  onboarding tier.

## Kill criteria

Stop or redesign if any of these holds:

- Supplier price/delivery benefit does not exceed the merchant's deposit friction.
- Fewer than 50% of activated users complete a second verified order.
- The pay-now rail cannot retain users without promising credit.
- Supplier/merchant collusion cannot be contained below the approved loss threshold.
- Merchants routinely route receipts away to avoid a fair, disclosed mandate.
- Open Banking remains unavailable and Wema-only data cannot produce safe economics.
- Credit loss or servicing cost eliminates the monthly contribution.
- Wema starts duplicating RetailPay, ALATPay, POS, or supplier logistics.
- Product ownership remains split across teams without one GM, P&L, and risk owner.

## Hackathon demonstration

Build one complete, auditable journey, not a collection of dashboards:

1. Amina onboards with a mocked `verified/status/kyc_tier` response.
2. She creates an order through a USSD simulator.
3. A cash-in or Wema credit posts against the `order_id`.
4. The supplier accepts and dispatches.
5. Amina confirms delivery with an OTP.
6. Wema settlement creates a verified trade record.
7. The rules engine explains a reserve recommendation and a future safe top-up.
8. A transparent offer is accepted; Wema pays the supplier.
9. A qualifying Wema receipt triggers a proportional repayment.
10. A reversed receipt reverses the sweep idempotently.
11. The final receipt closes the facility.
12. A separate Open Banking sandbox screen shows how external obligations would reduce
    the offer, clearly labelled as optional future enrichment.

Mock only unavailable Wema/NIBSS/NIMC/bureau/supplier interfaces. Do not pretend the
nationwide Open Banking system or production credit integration is already live.

## 30-second pitch

> Wema MarketFlow turns an informal merchant's most important recurring action,
> restocking, into a formal financial utility. The merchant reserves any amount through
> USSD or a Wema agent, chooses approved stock, and confirms delivery before Wema
> settles the supplier. Every fulfilled order becomes a verified trade record. After a
> proven history, Wema can fill a small restock gap by paying the supplier directly and
> recovering a disclosed percentage only from designated business receipts. Open
> Banking later adds cross-bank obligations and affordability, so the API changes an
> action instead of producing another dashboard. The merchant gets reliable stock and a
> path to formal finance; suppliers get predictable orders and settlement; Wema gets
> deposits, payment volume, safer credit, and a reusable trade-data asset.

## Sources

- [Hackaholics 7.0 problem statement](./7d97817c-c622-4c7d-90b5-f3e326a1ce6d_Name%20of%20file.pdf)
- [EFInA Access to Financial Services in Nigeria 2023](https://a2f.ng/wp-content/uploads/2024/07/A2F-2023-SURVEY-REPORT-1.pdf)
- [Wema Bank 2025 Annual Report](https://prjdg-unstruc.s3.ca-central-1.amazonaws.com/Others/News/c667b2c7-0284-4f8f-b524-a63c47b8a6d7)
- [Wema SME services, including RetailPay and agent banking](https://www.wemabank.com/smes/services)
- [Wema collections and payments, including ALATPay, POS, and NQR](https://www.wemabank.com/smes/services/collections-and-payment)
- [Wema `*945#` USSD](https://www.wemabank.com/personal/e-banking/945-2/)
- [CBN Operational Guidelines for Open Banking](https://www.cbn.gov.ng/Out/2023/CCD/Operational%20Guidelines%20for%20Open%20Banking%20in%20Nigeria.pdf)
- [Current Open Banking implementation status](https://openbanking.ng/open-banking-in-nigeria/)
- [CBN 2026 Fintech Report](https://www.cbn.gov.ng/Out/2026/CCD/CBN_FINTECH_REPORT_.pdf)
- [CBN BVN and tiered onboarding requirements](https://www.cbn.gov.ng/PaymentsSystem/BVN.html)
- [CBN 2025 Agent Banking Guidelines](https://www.cbn.gov.ng/Out/2025/CCD/CIRCULAR%20AND%20GUIDELINES%20FOR%20THE%20OPERATIONS%20OF%20AGENT%20BANKING%20IN%20NIGERIA%20OCTOBER%206%202025.pdf)
- [CBN Consumer Protection Regulations](https://www.cbn.gov.ng/Out/2019/CCD/CBN%20Consumer%20Protection%20Regulations.pdf)
- [Nigeria Data Protection Act](https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf)
- [NIBSS Direct Debit](https://nibss-plc.com.ng/nibss-direct-debit-ndd/)

