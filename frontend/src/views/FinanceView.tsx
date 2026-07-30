import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Database,
  Info,
  Landmark,
  Printer,
  ReceiptText,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  WalletCards,
  X
} from "lucide-react";
import { useState } from "react";
import { useApp } from "../App";
import { api, apiRuntime, enablePreviewData } from "../api";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  Modal,
  PageSkeleton,
  ProgressBar,
  SectionHeading,
  SimulationTag,
  Spinner,
  StatusBadge,
  formatDate,
  formatMoney,
  handleTabListKeyDown
} from "../components/ui";
import { useResource } from "../hooks";
import type {
  DecisionInput,
  EligibilityDecision,
  ReceiptRecord,
  TransactionType
} from "../types";

type LedgerTab = "receipts" | "repayments";

const transactionLabels: Record<TransactionType, string> = {
  DEPOSIT: "Deposit",
  RESERVE: "Receipt reserve",
  ORDER_PAYMENT: "Order reserve",
  RELEASE: "Pocket release",
  REPAYMENT: "Repayment",
  REVERSAL: "Reversal",
  ADJUSTMENT: "Adjustment"
};

function InputStatus({ input }: { input: DecisionInput }) {
  const configuration = {
    positive: { icon: CheckCircle2, tone: "success" as const },
    neutral: { icon: Info, tone: "neutral" as const },
    attention: { icon: Info, tone: "warning" as const }
  }[input.status];
  const Icon = configuration.icon;
  return (
    <div className="decision-input">
      <Icon className={`input-${configuration.tone}`} aria-hidden="true" />
      <div>
        <span>{input.label}</span>
        <strong>{input.value}</strong>
        <small>{input.source}</small>
      </div>
    </div>
  );
}

const eligibilityStatusCopy: Record<
  EligibilityDecision["status"],
  { label: string; tone: "brand" | "success" | "danger" | "neutral" | "info" | "warning" }
> = {
  NOT_ELIGIBLE: { label: "Not ready for top-up", tone: "neutral" },
  ELIGIBLE: { label: "Ready for top-up", tone: "success" },
  OFFERED: { label: "Offer ready to review", tone: "brand" },
  ACCEPTED: { label: "Top-up accepted", tone: "success" },
  ACTIVE: { label: "Top-up active", tone: "success" },
  REPAID: { label: "Top-up repaid", tone: "success" },
  EXPIRED: { label: "Offer expired", tone: "warning" },
  PAST_DUE: { label: "Past due", tone: "danger" }
};

const reasonLabels: Record<string, string> = {
  KYC_TIER_CONFIRMED: "KYC tier is high enough for this demo facility",
  KYC_TIER_UPGRADE_REQUIRED: "KYC tier still needs an upgrade",
  VERIFIED_CYCLES_CONFIRMED: "Enough verified restock cycles completed",
  INSUFFICIENT_VERIFIED_CYCLES:
    "Need more fully verified restock cycles (not just funded or delivered)",
  TRAILING_INFLOW_MINIMUM_MET:
    "Enough qualifying Wema business receipts in the last 90 days",
  INSUFFICIENT_VERIFIED_TRAILING_INFLOW:
    "Need more qualifying business receipts (household transfers do not count)",
  APPROVED_INVOICE_CONFIRMED:
    "A restock invoice is waiting for funding and can receive a top-up",
  APPROVED_INVOICE_REQUIRED:
    "Create and submit a new restock order, then leave it in Awaiting funding",
  NO_ACTIVE_FACILITY: "No open top-up facility is blocking a new offer",
  ACTIVE_FACILITY_EXISTS: "An accepted or active top-up is already open",
  CAP_TRAILING_INFLOW_25_PERCENT: "Limit cap: 25% of recent verified inflows",
  CAP_EXPECTED_RECEIPTS_15_PERCENT: "Limit cap: 15% of expected receipts",
  CAP_APPROVED_INVOICE_70_PERCENT: "Limit cap: 70% of the open invoice",
  CAP_HARD_LIMIT_NGN_150000: "Hard demo limit: ₦150,000",
  SIMULATED_TWO_BUREAU_CHECKS_CLEAR: "Simulated bureau checks are clear"
};

function humanReason(reason: string): string {
  if (reasonLabels[reason]) return reasonLabels[reason];
  if (reason.startsWith("BINDING_CAP_")) {
    return `Binding affordability cap: ${reason
      .replace("BINDING_CAP_", "")
      .replaceAll("_", " ")
      .toLowerCase()}`;
  }
  return reason.replaceAll("_", " ").toLowerCase();
}

function OfferStatus({ decision }: { decision: EligibilityDecision }) {
  const copy =
    eligibilityStatusCopy[decision.status] ?? {
      label: decision.status.replaceAll("_", " "),
      tone: "info" as const
    };
  return <StatusBadge label={copy.label} tone={copy.tone} />;
}

function EligibilityGuidance({
  decision,
  onGoOrders
}: {
  decision: EligibilityDecision;
  onGoOrders: () => void;
}) {
  const cyclesMet = decision.completedCycles >= decision.requiredCycles;
  const needsInvoice = decision.reasons.includes("APPROVED_INVOICE_REQUIRED");
  const needsCycles = decision.reasons.includes("INSUFFICIENT_VERIFIED_CYCLES");
  const needsInflow = decision.reasons.includes(
    "INSUFFICIENT_VERIFIED_TRAILING_INFLOW"
  );
  const hasActiveFacility = decision.reasons.includes("ACTIVE_FACILITY_EXISTS");

  if (decision.status === "ELIGIBLE") {
    return (
      <InlineNotice title="You are ready — one more step" tone="success">
        History checks passed ({decision.completedCycles} verified cycles). An
        approved restock invoice is waiting. Go to <strong>Orders</strong> and
        choose <strong>Prepare supplier-paid top-up</strong> (not “Set aside
        order funds”) to create a disclosed offer for that invoice.
        <button
          type="button"
          className="button button-primary eligibility-cta"
          onClick={onGoOrders}
        >
          Open Orders to prepare top-up
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </InlineNotice>
    );
  }

  if (decision.status === "OFFERED") {
    return (
      <InlineNotice title="Offer created — review before accepting" tone="info">
        A disclosed top-up is ready. Accepting it does not pay cash to the
        merchant; Wema pays the supplier after delivery is verified. Review the
        amounts, fee, and repayment mandate below.
      </InlineNotice>
    );
  }

  if (decision.status === "NOT_ELIGIBLE") {
    let title = "Not ready for a supplier-paid top-up yet";
    let body =
      "Top-up eligibility needs verified restock history, qualifying business receipts, and a new invoice waiting for funding.";
    if (needsInvoice && cyclesMet) {
      title = "History is strong — open a new invoice";
      body =
        "You already have enough verified restock cycles. Create a new catalogue order, submit it, and leave it in Awaiting funding. Then return here or use Prepare supplier-paid top-up on Orders.";
    } else if (needsCycles) {
      title = "Need more verified restock cycles";
      body = `Complete full cycles through Verify trade (not only fund or deliver). Progress: ${decision.completedCycles} of ${decision.requiredCycles}.`;
    } else if (needsInflow) {
      title = "Need more qualifying business receipts";
      body =
        "Only Wema business receipts count. Household or external transfers do not build this score.";
    } else if (hasActiveFacility) {
      title = "A top-up facility is already open";
      body =
        "Finish or repay the current facility before a new eligibility window opens.";
    }
    return (
      <InlineNotice title={title} tone="warning">
        {body}
        {(needsInvoice || needsCycles) && (
          <button
            type="button"
            className="button button-secondary eligibility-cta"
            onClick={onGoOrders}
          >
            Go to Orders
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        )}
      </InlineNotice>
    );
  }

  if (decision.status === "ACCEPTED" || decision.status === "ACTIVE") {
    return (
      <InlineNotice title="Top-up linked to an approved order" tone="success">
        Continue fulfilment in Orders. The supplier is paid only after delivery
        confirmation and Wema verification.
      </InlineNotice>
    );
  }

  return null;
}

export function FinanceView() {
  const { actorRole, navigate, notify, setActorRole } = useApp();
  const resource = useResource(api.getFinance, []);
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>("receipts");
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [acceptedDisclosure, setAcceptedDisclosure] = useState(false);
  const [acceptedMandate, setAcceptedMandate] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [receiptAction, setReceiptAction] = useState<
    "business" | "household" | "close" | "reverse" | null
  >(null);
  const [lastDemoReceipt, setLastDemoReceipt] =
    useState<ReceiptRecord | null>(null);

  async function acceptOffer() {
    const offerId = resource.data?.eligibility.offerId;
    if (!offerId || !acceptedDisclosure || !acceptedMandate) return;
    setMutating(true);
    setMutationError(null);
    try {
      const finance = await api.acceptOffer(offerId);
      resource.setData(finance);
      setAcceptOpen(false);
      setAcceptedDisclosure(false);
      setAcceptedMandate(false);
      notify("Top-up offer accepted", {
        detail:
          "The top-up can be used only for the linked approved supplier order."
      });
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "The offer could not be accepted."
      );
    } finally {
      setMutating(false);
    }
  }

  async function declineOffer() {
    const offerId = resource.data?.eligibility.offerId;
    if (!offerId) return;
    setMutating(true);
    setMutationError(null);
    try {
      const eligibility = await api.declineOffer(offerId);
      resource.setData((current) =>
        current ? { ...current, eligibility } : current
      );
      notify("Offer declined", {
        detail: "Your pocket and verified trade record are unchanged."
      });
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "The offer could not be declined."
      );
    } finally {
      setMutating(false);
    }
  }

  async function postDemoReceipt(
    kind: "business" | "household" | "close"
  ) {
    const finance = resource.data;
    if (!finance) return;

    const repaymentRate =
      finance.eligibility.receiptRepaymentPercentage / 100;
    const paid = finance.repayments.reduce(
      (sum, repayment) => sum + repayment.amount,
      0
    );
    const outstanding = Math.max(
      finance.eligibility.totalRepayment - paid,
      0
    );
    const amount =
      kind === "close" && repaymentRate > 0
        ? Math.min(Math.ceil(outstanding / repaymentRate), 5_000_000)
        : kind === "household"
          ? 25_000
          : 50_000;

    setReceiptAction(kind);
    setMutationError(null);
    try {
      const receipt = await api.postReceipt({
        externalReference: `CORE-DEMO-${kind.toUpperCase()}-${crypto.randomUUID()}`,
        amount,
        source: kind === "household" ? "other" : "wema_settlement",
        businessPurpose: kind !== "household"
      });
      setLastDemoReceipt(receipt);
      await resource.reload();
      setLedgerTab("receipts");
      notify(
        kind === "household"
          ? "Household transfer protected"
          : kind === "close"
            ? "Final receipt posted"
            : "Business receipt posted",
        {
          detail:
            kind === "household"
              ? "The full transfer remained available; reserve and repayment were both zero."
              : `${formatMoney(receipt.allocation.repayment)} repaid and ${formatMoney(
                  receipt.allocation.reserve
                )} moved to the optional pocket.`
        }
      );
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "The simulated receipt could not be posted."
      );
    } finally {
      setReceiptAction(null);
    }
  }

  async function reverseLastReceipt() {
    if (!lastDemoReceipt) return;
    setReceiptAction("reverse");
    setMutationError(null);
    try {
      const receipt = await api.reverseReceipt(lastDemoReceipt.id);
      setLastDemoReceipt(receipt);
      await resource.reload();
      setLedgerTab("receipts");
      notify("Receipt reversal applied once", {
        detail: `${receipt.reference} restored its exact repayment and pocket allocations. A replay has no additional effect.`
      });
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "The simulated reversal could not be applied."
      );
    } finally {
      setReceiptAction(null);
    }
  }

  if (resource.loading) return <PageSkeleton rows={7} />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="Finance record could not load"
        error={resource.error ?? new Error("Finance data is unavailable.")}
        onRetry={() => void resource.reload()}
        onPreview={
          apiRuntime.previewEnabled ? undefined : enablePreviewData
        }
      />
    );
  }

  const { eligibility, transactions, repayments, meta } = resource.data;
  const isOffered = eligibility.status === "OFFERED" && eligibility.offerId;
  const isAccepted = ["ACCEPTED", "ACTIVE", "REPAID"].includes(
    eligibility.status
  );
  const completeOfferTerms = Boolean(
    eligibility.lateTreatment &&
      eligibility.earlyRepaymentTreatment &&
      eligibility.complaintRoute &&
      eligibility.effectiveAnnualRatePercent !== undefined
  );
  const facilityCanRepay = ["ACTIVE", "PAST_DUE"].includes(
    eligibility.status
  );

  return (
    <div className="page-stack">
      <section className="offer-section" aria-busy={mutating}>
        <header className="offer-heading">
          <div>
            <span className="eyebrow">Supplier-paid stock top-up</span>
            <h2>
              {isOffered
                ? `${formatMoney(
                    eligibility.proposedPrincipal
                  )} available for approved stock`
                : isAccepted
                  ? "Top-up accepted"
                  : eligibility.status === "ELIGIBLE"
                    ? "Ready for a supplier-paid top-up"
                    : "Top-up eligibility"}
            </h2>
            <p>
              Eligible means history checks passed for a top-up on an open
              restock invoice. It is not automatic credit and does not pay cash
              to the merchant — only the supplier after verification.
            </p>
          </div>
          <div className="offer-heading-status">
            <OfferStatus decision={eligibility} />
            <SimulationTag mode={meta.mode} source={meta.source} />
          </div>
        </header>

        <EligibilityGuidance
          decision={eligibility}
          onGoOrders={() => navigate("orders")}
        />

        <div className="eligibility-progress">
          <div>
            <span>Verified restock cycles</span>
            <strong>
              {eligibility.completedCycles} of {eligibility.requiredCycles}{" "}
              required
            </strong>
          </div>
          <ProgressBar
            value={eligibility.completedCycles}
            max={Math.max(eligibility.requiredCycles, 1)}
            label="Verified restock cycles toward top-up"
          />
          <p className="eligibility-progress-note">
            Only orders that reach <strong>Verified</strong> count. Funded,
            dispatched, or delivered alone is not enough.
          </p>
        </div>

        {(isOffered ||
          isAccepted ||
          (eligibility.orderTotal > 0 &&
            eligibility.status !== "NOT_ELIGIBLE")) && (
          <div className="offer-terms">
            <div>
              <span>Linked restock invoice</span>
              <strong>{formatMoney(eligibility.orderTotal)}</strong>
            </div>
            <div>
              <span>Your expected contribution</span>
              <strong>{formatMoney(eligibility.pocketContribution)}</strong>
            </div>
            <div>
              <span>Supplier-paid top-up</span>
              <strong>{formatMoney(eligibility.proposedPrincipal)}</strong>
            </div>
            <div>
              <span>Fixed fee</span>
              <strong>{formatMoney(eligibility.feeAmount)}</strong>
            </div>
            <div className="offer-total">
              <span>Total repayment</span>
              <strong>{formatMoney(eligibility.totalRepayment)}</strong>
            </div>
            <div>
              <span>Business-receipt repayment share</span>
              <strong>{eligibility.receiptRepaymentPercentage}%</strong>
            </div>
            <div>
              <span>Maximum term</span>
              <strong>{eligibility.maximumTermDays} days</strong>
            </div>
            <div>
              <span>Fee rate</span>
              <strong>
                {eligibility.feeRatePercent !== undefined
                  ? `${eligibility.feeRatePercent}%`
                  : "See fixed fee"}
              </strong>
            </div>
            <div>
              <span>Effective annual rate</span>
              <strong>
                {eligibility.effectiveAnnualRatePercent !== undefined
                  ? `${eligibility.effectiveAnnualRatePercent}%`
                  : "Not supplied"}
              </strong>
            </div>
            <div>
              <span>Offer valid until</span>
              <strong>{formatDate(eligibility.validUntil)}</strong>
            </div>
          </div>
        )}

        <div className="offer-actions">
          {eligibility.status === "ELIGIBLE" && actorRole === "merchant" && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => navigate("orders")}
            >
              <Banknote size={18} aria-hidden="true" />
              Prepare top-up on Orders
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
          {isOffered && (
            actorRole === "merchant" ? (
              <>
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  setMutationError(null);
                  setAcceptOpen(true);
                }}
              >
                <Check size={18} aria-hidden="true" />
                Review and accept offer
              </button>
              <button
                type="button"
                className="button button-quiet"
                onClick={() => void declineOffer()}
                disabled={mutating}
              >
                <X size={17} aria-hidden="true" />
                Decline offer
              </button>
              </>
            ) : (
              <div className="actor-gate-inline" role="status">
                <ShieldCheck size={18} aria-hidden="true" />
                <span>
                  <strong>Amina, merchant, decides</strong>
                  Credit cannot be accepted or declined by {actorRole.replace("_", " ")}.
                </span>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setActorRole("merchant")}
                >
                  Switch actor
                </button>
              </div>
            )
          )}
          {isAccepted && eligibility.facilityReference && (
            <div className="accepted-offer-next">
              <div className="facility-reference">
                <CheckCircle2 aria-hidden="true" />
                <span>
                  Top-up reference
                  <strong>{eligibility.facilityReference}</strong>
                </span>
              </div>
              <button
                type="button"
                className="button button-primary"
                onClick={() => navigate("orders")}
              >
                Continue fulfilment in Orders
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        {mutationError && (
          <div className="form-error" role="alert">
            {mutationError}
          </div>
        )}
      </section>

      <div className="finance-columns">
        <section className="flat-section">
          <SectionHeading
            title="Why this result"
            description="Plain-language checks from the deterministic demo rule. Codes are translated for clarity."
          />
          <div className="decision-inputs">
            {eligibility.inputs.map((input) => (
              <InputStatus key={input.label} input={input} />
            ))}
          </div>
          <div className="decision-reasons">
            <h3>What the rule checked</h3>
            <ul>
              {eligibility.reasons.map((reason) => {
                const failed =
                  reason.includes("REQUIRED") ||
                  reason.includes("INSUFFICIENT") ||
                  reason.includes("EXISTS");
                return (
                  <li key={reason} className={failed ? "reason-attention" : undefined}>
                    <Check size={16} aria-hidden="true" />
                    <span>
                      {humanReason(reason)}
                      <small className="reason-code">{reason}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="flat-section consent-section">
          <SectionHeading
            title="Data and payment authority"
            description="Affordability data and money movement are separate permissions."
            action={
              <button
                type="button"
                className="button button-secondary"
                onClick={() => navigate("open_banking")}
              >
                <BookOpenCheck size={17} aria-hidden="true" />
                Open consent sandbox
              </button>
            }
          />
          <div className="consent-status">
            <span className="consent-icon">
              <Database aria-hidden="true" />
            </span>
            <div>
              <span>Read-only Open Banking consent</span>
              <strong>
                {eligibility.openBanking.consentStatus.replaceAll("_", " ")}
              </strong>
              <small>
                Last simulated refresh{" "}
                {formatDate(
                  eligibility.openBanking.lastRefreshedAt,
                  true
                )}
              </small>
            </div>
            <StatusBadge label="No debit authority" tone="info" />
          </div>
          <div className="consent-status repayment-mandate-status">
            <span className="consent-icon">
              <Landmark aria-hidden="true" />
            </span>
            <div>
              <span>Qualifying-receipt repayment mandate</span>
              <strong>
                {(
                  eligibility.repaymentMandateStatus ??
                  (isAccepted ? "active" : "not_granted")
                ).replaceAll("_", " ")}
              </strong>
              <small>
                {eligibility.repaymentMandateReference ??
                  "Granted only during separate offer acceptance"}
              </small>
            </div>
            <StatusBadge
              label="No household sweep"
              tone={
                eligibility.repaymentMandateStatus === "active"
                  ? "success"
                  : "neutral"
              }
            />
          </div>
          <ul className="safeguard-list">
            {eligibility.safeguards.map((safeguard) => (
              <li key={safeguard}>
                <ShieldCheck size={17} aria-hidden="true" />
                {safeguard}
              </li>
            ))}
          </ul>
          <InlineNotice title="No real credit in this demo" tone="warning">
            Accepting this simulated offer cannot move money or create a real
            debt.
          </InlineNotice>
        </section>
      </div>

      <section className="flat-section receipt-demo">
        <SectionHeading
          title="Receipt allocation demonstration"
          description="Inject an independently labelled Wema-core event and inspect the deterministic ledger result."
          action={
            <SimulationTag mode={meta.mode} source="simulated_wema_core" />
          }
        />
        {actorRole !== "wema_ops" ? (
          <div className="actor-gate-inline" role="status">
            <ShieldCheck size={18} aria-hidden="true" />
            <span>
              <strong>Kemi, Wema operations, posts core events</strong>
              Merchant controls cannot manufacture a qualifying receipt or its
              reversal.
            </span>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setActorRole("wema_ops")}
            >
              Switch actor
            </button>
          </div>
        ) : (
          <div className="receipt-demo-grid">
          <button
            type="button"
            className="receipt-demo-action"
            onClick={() => void postDemoReceipt("business")}
            disabled={receiptAction !== null}
          >
            <span className="receipt-demo-icon receipt-demo-icon-business">
              <WalletCards aria-hidden="true" />
            </span>
            <span>
              <strong>Post NGN 50,000 business receipt</strong>
              <small>Uses the accepted repayment mandate, then the optional reserve.</small>
            </span>
            {receiptAction === "business" ? (
              <Spinner label="Posting receipt" />
            ) : (
              <ArrowRight aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="receipt-demo-action"
            onClick={() => void postDemoReceipt("household")}
            disabled={receiptAction !== null}
          >
            <span className="receipt-demo-icon receipt-demo-icon-household">
              <ShieldCheck aria-hidden="true" />
            </span>
            <span>
              <strong>Post NGN 25,000 household transfer</strong>
              <small>Proves that non-business money is not reserved or swept.</small>
            </span>
            {receiptAction === "household" ? (
              <Spinner label="Posting protected transfer" />
            ) : (
              <ArrowRight aria-hidden="true" />
            )}
          </button>
          {facilityCanRepay && (
            <button
              type="button"
              className="receipt-demo-action"
              onClick={() => void postDemoReceipt("close")}
              disabled={receiptAction !== null}
            >
              <span className="receipt-demo-icon receipt-demo-icon-close">
                <Sparkles aria-hidden="true" />
              </span>
              <span>
                <strong>Post final capped receipt</strong>
                <small>Applies only the amount still required, then closes the facility.</small>
              </span>
              {receiptAction === "close" ? (
                <Spinner label="Closing facility" />
              ) : (
                <ArrowRight aria-hidden="true" />
              )}
            </button>
          )}
          {lastDemoReceipt && lastDemoReceipt.status === "posted" && (
            <button
              type="button"
              className="receipt-demo-action"
              onClick={() => void reverseLastReceipt()}
              disabled={receiptAction !== null}
            >
              <span className="receipt-demo-icon receipt-demo-icon-reverse">
                <RefreshCcw aria-hidden="true" />
              </span>
              <span>
                <strong>Reverse {lastDemoReceipt.reference}</strong>
                <small>Creates exact contra entries once; replay is idempotent.</small>
              </span>
              {receiptAction === "reverse" ? (
                <Spinner label="Reversing receipt" />
              ) : (
                <ArrowRight aria-hidden="true" />
              )}
            </button>
          )}
          </div>
        )}
        {!facilityCanRepay && (
          <InlineNotice title="Repayment is not active" tone="info">
            A business receipt can still test the optional reserve. Complete and
            verify a separately accepted supplier-paid order before any repayment
            allocation is allowed.
          </InlineNotice>
        )}
        {lastDemoReceipt && (
          <div className="receipt-result" aria-live="polite">
            <div>
              <span>Latest event</span>
              <strong>{lastDemoReceipt.reference}</strong>
            </div>
            <div>
              <span>Repayment</span>
              <strong>{formatMoney(lastDemoReceipt.allocation.repayment)}</strong>
            </div>
            <div>
              <span>Optional reserve</span>
              <strong>{formatMoney(lastDemoReceipt.allocation.reserve)}</strong>
            </div>
            <StatusBadge
              label={lastDemoReceipt.status}
              tone={
                lastDemoReceipt.status === "posted" ? "success" : "neutral"
              }
            />
          </div>
        )}
        {mutationError && (
          <div className="form-error" role="alert">
            {mutationError}
          </div>
        )}
      </section>

      <section className="flat-section ledger-section">
        <SectionHeading
          title="Receipts and repayments"
          description="Immutable references make deposits, allocations and reversals traceable."
          action={
            <button
              type="button"
              className="button button-secondary"
              onClick={() => window.print()}
            >
              <Printer size={17} aria-hidden="true" />
              Print statement
            </button>
          }
        />
        <div
          className="tabs"
          role="tablist"
          aria-label="Finance ledger"
          onKeyDown={handleTabListKeyDown}
        >
          <button
            type="button"
            id="finance-receipts-tab"
            role="tab"
            aria-selected={ledgerTab === "receipts"}
            aria-controls="finance-receipts-panel"
            tabIndex={ledgerTab === "receipts" ? 0 : -1}
            className={ledgerTab === "receipts" ? "active" : ""}
            onClick={() => setLedgerTab("receipts")}
          >
            <ReceiptText size={17} aria-hidden="true" />
            Receipts
            <span>{transactions.length}</span>
          </button>
          <button
            type="button"
            id="finance-repayments-tab"
            role="tab"
            aria-selected={ledgerTab === "repayments"}
            aria-controls="finance-repayments-panel"
            tabIndex={ledgerTab === "repayments" ? 0 : -1}
            className={ledgerTab === "repayments" ? "active" : ""}
            onClick={() => setLedgerTab("repayments")}
          >
            <Landmark size={17} aria-hidden="true" />
            Repayments
            <span>{repayments.length}</span>
          </button>
        </div>

        {ledgerTab === "receipts" && (
          <div
            id="finance-receipts-panel"
            role="tabpanel"
            aria-labelledby="finance-receipts-tab"
            className="tab-panel"
          >
            {transactions.length === 0 ? (
            <EmptyState
              title="No posted receipts"
              description="Confirmed pocket deposits and allocations will appear here."
              icon={ReceiptText}
            />
          ) : (
            <div className="responsive-table ledger-table">
              <table>
                <thead>
                  <tr>
                    <th>Movement</th>
                    <th>Reference</th>
                    <th>Channel</th>
                    <th>Status</th>
                    <th className="number-cell">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td data-label="Movement">
                        <span
                          className={`ledger-direction ledger-${transaction.direction}`}
                        >
                          {transaction.direction === "credit" ? (
                            <ArrowDownLeft aria-hidden="true" />
                          ) : (
                            <ArrowUpRight aria-hidden="true" />
                          )}
                        </span>
                        <span>
                          <strong>
                            {transactionLabels[transaction.type]}
                          </strong>
                          <small>
                            {formatDate(transaction.occurredAt, true)}
                          </small>
                        </span>
                      </td>
                      <td data-label="Reference">
                        <strong>{transaction.reference}</strong>
                        <span>{transaction.description}</span>
                      </td>
                      <td data-label="Channel">{transaction.channel}</td>
                      <td data-label="Status">
                        <StatusBadge
                          label={transaction.status}
                          tone={
                            transaction.status === "posted"
                              ? "success"
                              : transaction.status === "pending"
                                ? "warning"
                                : "neutral"
                          }
                        />
                      </td>
                      <td data-label="Amount" className="number-cell">
                        <strong>
                          {transaction.direction === "credit" ? "+" : "-"}
                          {formatMoney(transaction.amount)}
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </div>
        )}

        {ledgerTab === "repayments" && (
          <div
            id="finance-repayments-panel"
            role="tabpanel"
            aria-labelledby="finance-repayments-tab"
            className="tab-panel"
          >
            {repayments.length === 0 ? (
            <EmptyState
              title="No repayments recorded"
              description="A repayment appears only after a separately accepted supplier-paid top-up becomes active."
              icon={Banknote}
            />
          ) : (
            <div className="responsive-table ledger-table">
              <table>
                <thead>
                  <tr>
                    <th>Posted</th>
                    <th>Reference</th>
                    <th>Source</th>
                    <th className="number-cell">Principal</th>
                    <th className="number-cell">Fee</th>
                    <th className="number-cell">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {repayments.map((repayment) => (
                    <tr key={repayment.id}>
                      <td data-label="Posted">
                        {formatDate(repayment.occurredAt, true)}
                      </td>
                      <td data-label="Reference">
                        <strong>{repayment.reference}</strong>
                        <span>{repayment.facilityReference}</span>
                      </td>
                      <td data-label="Source">{repayment.source}</td>
                      <td data-label="Principal" className="number-cell">
                        {formatMoney(repayment.principalAmount)}
                      </td>
                      <td data-label="Fee" className="number-cell">
                        {formatMoney(repayment.feeAmount)}
                      </td>
                      <td data-label="Total" className="number-cell">
                        <strong>{formatMoney(repayment.amount)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </div>
        )}
      </section>

      <Modal
        open={acceptOpen}
        onClose={() => !mutating && setAcceptOpen(false)}
        title="Accept supplier-paid top-up"
        description="Review the full cost and authority before confirming."
        footer={
          <>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => setAcceptOpen(false)}
              disabled={mutating}
            >
              Not now
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void acceptOffer()}
              disabled={
                !acceptedDisclosure ||
                !acceptedMandate ||
                mutating ||
                !completeOfferTerms
              }
            >
              {mutating ? (
                <Spinner label="Accepting offer" />
              ) : (
                <>
                  <Check size={18} aria-hidden="true" />
                  Accept simulated offer
                </>
              )}
            </button>
          </>
        }
      >
        <div className="accept-summary">
          <dl>
            <div>
              <dt>Approved order total</dt>
              <dd>{formatMoney(eligibility.orderTotal)}</dd>
            </div>
            <div>
              <dt>Your pocket contribution</dt>
              <dd>{formatMoney(eligibility.pocketContribution)}</dd>
            </div>
            <div>
              <dt>Supplier payment limit</dt>
              <dd>{formatMoney(eligibility.proposedPrincipal)}</dd>
            </div>
            <div>
              <dt>Fixed fee</dt>
              <dd>{formatMoney(eligibility.feeAmount)}</dd>
            </div>
            <div>
              <dt>Total repayment</dt>
              <dd>{formatMoney(eligibility.totalRepayment)}</dd>
            </div>
            <div>
              <dt>Qualifying receipt allocation</dt>
              <dd>{eligibility.receiptRepaymentPercentage}%</dd>
            </div>
            <div>
              <dt>Maximum term</dt>
              <dd>{eligibility.maximumTermDays} days</dd>
            </div>
            <div>
              <dt>Effective annualized rate</dt>
              <dd>
                {eligibility.effectiveAnnualRatePercent !== undefined
                  ? `${eligibility.effectiveAnnualRatePercent}%`
                  : "Unavailable"}
              </dd>
            </div>
          </dl>
          <div className="accept-treatment-grid">
            <div>
              <strong>Late payment treatment</strong>
              <p>{eligibility.lateTreatment ?? "Term unavailable."}</p>
            </div>
            <div>
              <strong>Early repayment</strong>
              <p>
                {eligibility.earlyRepaymentTreatment ?? "Term unavailable."}
              </p>
            </div>
            <div>
              <strong>Questions or complaints</strong>
              <p>{eligibility.complaintRoute ?? "Route unavailable."}</p>
            </div>
          </div>
          {!completeOfferTerms && (
            <InlineNotice title="Offer terms are incomplete" tone="warning">
              Acceptance is disabled until pricing, repayment treatment and the
              complaint route are available.
            </InlineNotice>
          )}
          <label className="confirmation-check">
            <input
              type="checkbox"
              checked={acceptedDisclosure}
              onChange={(event) =>
                setAcceptedDisclosure(event.target.checked)
              }
            />
            <span>
              I understand this is demonstration-only, the amount is
              supplier-paid, and only qualifying business receipts can service
              repayment.
            </span>
          </label>
          <label className="confirmation-check">
            <input
              type="checkbox"
              checked={acceptedMandate}
              onChange={(event) => setAcceptedMandate(event.target.checked)}
            />
            <span>
              I separately authorize the disclosed capped allocation from
              qualifying business receipts for this facility. Household and
              unrelated transfers remain excluded.
            </span>
          </label>
          <div className="authority-separation">
            <BookOpenCheck aria-hidden="true" />
            <span>
              {eligibility.openBanking.consentStatus === "active"
                ? "Read-only Open Banking data was used for the simulated affordability comparison; it grants no debit authority."
                : "No external Open Banking data was used for this decision. Any future read consent remains optional and separate."}
            </span>
          </div>
          {mutationError && (
            <div className="form-error" role="alert">
              {mutationError}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
