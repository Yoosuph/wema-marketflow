import {
  ArrowDownLeft,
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
  ShieldCheck,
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
  formatMoney
} from "../components/ui";
import { useResource } from "../hooks";
import type {
  DecisionInput,
  EligibilityDecision,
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

function OfferStatus({ decision }: { decision: EligibilityDecision }) {
  const tone =
    decision.status === "OFFERED"
      ? "brand"
      : decision.status === "ACTIVE" || decision.status === "REPAID"
        ? "success"
        : decision.status === "PAST_DUE"
          ? "danger"
          : decision.status === "NOT_ELIGIBLE"
            ? "neutral"
            : "info";
  return (
    <StatusBadge
      label={decision.status.replaceAll("_", " ").toLowerCase()}
      tone={tone}
    />
  );
}

export function FinanceView() {
  const { notify } = useApp();
  const resource = useResource(api.getFinance, []);
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>("receipts");
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [acceptedDisclosure, setAcceptedDisclosure] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  async function acceptOffer() {
    const offerId = resource.data?.eligibility.offerId;
    if (!offerId || !acceptedDisclosure) return;
    setMutating(true);
    setMutationError(null);
    try {
      const finance = await api.acceptOffer(offerId);
      resource.setData(finance);
      setAcceptOpen(false);
      setAcceptedDisclosure(false);
      notify("Top-up offer accepted", {
        detail:
          "The facility can be applied only to an approved supplier order."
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

  return (
    <div className="page-stack">
      <section className="offer-section">
        <header className="offer-heading">
          <div>
            <span className="eyebrow">Supplier-paid stock top-up</span>
            <h2>
              {isOffered
                ? `${formatMoney(
                    eligibility.proposedPrincipal
                  )} available for approved stock`
                : isAccepted
                  ? "Top-up facility accepted"
                  : "Eligibility record"}
            </h2>
            <p>
              The decision uses verified restock behaviour and declared
              obligations, never patient, prescription, contact or social data.
            </p>
          </div>
          <div className="offer-heading-status">
            <OfferStatus decision={eligibility} />
            <SimulationTag mode={meta.mode} source={meta.source} />
          </div>
        </header>

        <div className="offer-terms">
          <div>
            <span>Stock top-up</span>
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
            <span>Receipt allocation</span>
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

        {eligibility.status === "NOT_ELIGIBLE" && (
          <div className="eligibility-progress">
            <div>
              <span>Verified restock cycles</span>
              <strong>
                {eligibility.completedCycles} of {eligibility.requiredCycles}
              </strong>
            </div>
            <ProgressBar
              value={eligibility.completedCycles}
              max={eligibility.requiredCycles}
              label="Top-up eligibility progress"
            />
          </div>
        )}

        <div className="offer-actions">
          {isOffered && (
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
                Review and accept
              </button>
              {apiRuntime.previewEnabled && (
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => void declineOffer()}
                  disabled={mutating}
                >
                  <X size={17} aria-hidden="true" />
                  Decline preview offer
                </button>
              )}
            </>
          )}
          {isAccepted && eligibility.facilityReference && (
            <div className="facility-reference">
              <CheckCircle2 aria-hidden="true" />
              <span>
                Facility reference
                <strong>{eligibility.facilityReference}</strong>
              </span>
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
            description="Every input used by the demonstration rule is visible."
          />
          <div className="decision-inputs">
            {eligibility.inputs.map((input) => (
              <InputStatus key={input.label} input={input} />
            ))}
          </div>
          <div className="decision-reasons">
            <h3>Decision reasons</h3>
            <ul>
              {eligibility.reasons.map((reason) => (
                <li key={reason}>
                  <Check size={16} aria-hidden="true" />
                  {reason}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="flat-section consent-section">
          <SectionHeading
            title="Data and payment authority"
            description="Affordability data and money movement are separate permissions."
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
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={ledgerTab === "receipts"}
            className={ledgerTab === "receipts" ? "active" : ""}
            onClick={() => setLedgerTab("receipts")}
          >
            <ReceiptText size={17} aria-hidden="true" />
            Receipts
            <span>{transactions.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={ledgerTab === "repayments"}
            className={ledgerTab === "repayments" ? "active" : ""}
            onClick={() => setLedgerTab("repayments")}
          >
            <Landmark size={17} aria-hidden="true" />
            Repayments
            <span>{repayments.length}</span>
          </button>
        </div>

        {ledgerTab === "receipts" &&
          (transactions.length === 0 ? (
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
          ))}

        {ledgerTab === "repayments" &&
          (repayments.length === 0 ? (
            <EmptyState
              title="No repayments recorded"
              description="A repayment appears only after a separately accepted supplier-paid facility becomes active."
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
          ))}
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
              disabled={!acceptedDisclosure || mutating}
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
              <dt>Maximum term</dt>
              <dd>{eligibility.maximumTermDays} days</dd>
            </div>
          </dl>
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
          <div className="authority-separation">
            <BookOpenCheck aria-hidden="true" />
            <span>
              Open Banking read consent was used only for simulated
              affordability. This acceptance is the separate facility
              instruction.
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
