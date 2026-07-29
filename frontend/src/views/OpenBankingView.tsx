import {
  ArrowDown,
  BookOpenCheck,
  Check,
  Database,
  Eye,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Unplug
} from "lucide-react";
import { useState } from "react";
import { useApp } from "../App";
import { api, apiRuntime, enablePreviewData } from "../api";
import {
  ErrorState,
  InlineNotice,
  Modal,
  PageSkeleton,
  SectionHeading,
  SimulationTag,
  Spinner,
  StatusBadge,
  formatDate,
  formatMoney
} from "../components/ui";
import { useResource } from "../hooks";

export function OpenBankingView() {
  const { actorRole, notify, setActorRole } = useApp();
  const resource = useResource(api.getOpenBankingComparison, []);
  const [acceptedScope, setAcceptedScope] = useState(false);
  const [revocationOpen, setRevocationOpen] = useState(false);
  const [mutating, setMutating] = useState<"grant" | "revoke" | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  async function grantConsent() {
    if (!acceptedScope) return;
    setMutating("grant");
    setMutationError(null);
    try {
      await api.grantOpenBankingConsent();
      await resource.reload();
      setAcceptedScope(false);
      notify("Read-only consent recorded", {
        detail:
          "The synthetic comparison is visible. No payment or debit authority was created."
      });
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "The synthetic read consent could not be recorded."
      );
    } finally {
      setMutating(null);
    }
  }

  async function revokeConsent() {
    setMutating("revoke");
    setMutationError(null);
    try {
      await api.revokeOpenBankingConsent();
      await resource.reload();
      setRevocationOpen(false);
      notify("Read-only consent revoked", {
        detail:
          "Synthetic external data is unavailable again. The primary Wema-only decision remains unchanged."
      });
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "The synthetic read consent could not be revoked."
      );
    } finally {
      setMutating(null);
    }
  }

  if (resource.loading) {
    return <PageSkeleton rows={6} label="Loading Open Banking sandbox" />;
  }
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="Open Banking sandbox could not load"
        error={
          resource.error ?? new Error("The consent record is unavailable.")
        }
        onRetry={() => void resource.reload()}
        onPreview={
          apiRuntime.previewEnabled ? undefined : enablePreviewData
        }
      />
    );
  }

  const comparison = resource.data;
  const { consent } = comparison;
  const active = consent.status === "active";
  const afterWidth =
    comparison.beforeLimit && comparison.afterLimit !== null
      ? Math.max(
          Math.min(
            (comparison.afterLimit / comparison.beforeLimit) * 100,
            100
          ),
          3
        )
      : 0;

  return (
    <div className="page-stack open-banking-page">
      <section className="open-banking-intro">
        <div className="open-banking-intro-icon">
          <BookOpenCheck aria-hidden="true" />
        </div>
        <div>
          <span className="eyebrow">Optional future sandbox</span>
          <h2>External affordability comparison</h2>
          <p>
            Compare a Wema-only limit with one synthetic external obligation.
            The main eligibility record is isolated from this experiment.
          </p>
        </div>
        <div className="open-banking-truth">
          <SimulationTag
            mode={comparison.meta.mode}
            source={comparison.meta.source}
          />
          <StatusBadge
            label={consent.status.replaceAll("_", " ")}
            tone={
              active
                ? "success"
                : consent.status === "revoked"
                  ? "neutral"
                  : "warning"
            }
          />
        </div>
      </section>

      <div className="open-banking-columns">
        <section className="flat-section consent-contract">
          <SectionHeading
            title="Consent contract"
            description="One narrow purpose, versioned evidence and immediate revocation."
          />
          <dl className="consent-contract-grid">
            <div>
              <dt>Permission</dt>
              <dd>External data read</dd>
            </div>
            <div>
              <dt>Purpose</dt>
              <dd>Affordability only</dd>
            </div>
            <div>
              <dt>Debit authority</dt>
              <dd>None</dd>
            </div>
            <div>
              <dt>Consent version</dt>
              <dd>{consent.version}</dd>
            </div>
          </dl>
          <ul className="open-banking-scope">
            <li>
              <Eye aria-hidden="true" />
              Synthetic obligation read for one comparison
            </li>
            <li>
              <ShieldCheck aria-hidden="true" />
              No balance, ledger, repayment or supplier-payment access
            </li>
            <li>
              <LockKeyhole aria-hidden="true" />
              No patient, prescription, contact or social data
            </li>
          </ul>

          {consent.status === "not_requested" && actorRole !== "merchant" && (
            <div className="actor-gate-inline" role="status">
              <ShieldCheck size={18} aria-hidden="true" />
              <span>
                <strong>Amina, merchant, controls this consent</strong>
                Agents, suppliers and bank operators cannot grant it.
              </span>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setActorRole("merchant")}
              >
                Switch actor
              </button>
            </div>
          )}

          {consent.status === "not_requested" && actorRole === "merchant" && (
            <div className="consent-action">
              <label className="confirmation-check">
                <input
                  type="checkbox"
                  checked={acceptedScope}
                  onChange={(event) => setAcceptedScope(event.target.checked)}
                />
                <span>
                  I allow this demonstration to read one synthetic external
                  monthly obligation for affordability comparison only.
                </span>
              </label>
              <button
                type="button"
                className="button button-primary"
                disabled={!acceptedScope || mutating !== null}
                onClick={() => void grantConsent()}
              >
                {mutating === "grant" ? (
                  <Spinner label="Recording consent" />
                ) : (
                  <>
                    <Check size={18} aria-hidden="true" />
                    Grant read-only consent
                  </>
                )}
              </button>
            </div>
          )}

          {active && (
            <div className="consent-active-action">
              <span>
                Granted {formatDate(consent.grantedAt, true)}
                <strong>No debit authority</strong>
              </span>
              {actorRole === "merchant" ? (
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => setRevocationOpen(true)}
                >
                  <Unplug size={17} aria-hidden="true" />
                  Revoke access
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setActorRole("merchant")}
                >
                  Switch to merchant to revoke
                </button>
              )}
            </div>
          )}

          {consent.status === "revoked" && (
            <InlineNotice title="Consent revoked" tone="info">
              External fields are hidden again. A production design would
              require a fresh, versioned consent journey before any new read.
            </InlineNotice>
          )}
          {mutationError && (
            <div className="form-error" role="alert">
              {mutationError}
            </div>
          )}
        </section>

        <section className="flat-section open-banking-comparison">
          <SectionHeading
            title="Limit comparison"
            description="The result can only reduce or preserve the Wema-only amount."
            action={
              <StatusBadge
                label={
                  comparison.primaryEligibilityUnchanged
                    ? "Primary decision unchanged"
                    : "Decision changed"
                }
                tone="info"
              />
            }
          />
          {active && comparison.comparisonAvailable ? (
            <>
              <div className="limit-comparison-bars">
                <div>
                  <span>
                    Wema-only limit
                    <strong>{formatMoney(comparison.beforeLimit ?? 0)}</strong>
                  </span>
                  <div className="limit-track">
                    <span style={{ width: "100%" }} />
                  </div>
                </div>
                <ArrowDown aria-hidden="true" />
                <div>
                  <span>
                    After synthetic obligation
                    <strong>{formatMoney(comparison.afterLimit ?? 0)}</strong>
                  </span>
                  <div className="limit-track limit-track-after">
                    <span style={{ width: `${afterWidth}%` }} />
                  </div>
                </div>
              </div>
              <div className="comparison-numbers">
                <div>
                  <span>Synthetic monthly obligation</span>
                  <strong>
                    {formatMoney(
                      comparison.syntheticMonthlyExternalDebtObligation ?? 0
                    )}
                  </strong>
                </div>
                <div>
                  <span>Limit reduction</span>
                  <strong>{formatMoney(comparison.reduction ?? 0)}</strong>
                </div>
              </div>
              <InlineNotice
                title="Limited by external obligations"
                tone="warning"
              >
                This comparison is visible evidence only. It does not overwrite
                the Wema-only decision or create a real offer.
              </InlineNotice>
            </>
          ) : (
            <div className="comparison-locked">
              <Database aria-hidden="true" />
              <div>
                <h3>External comparison unavailable</h3>
                <p>
                  Synthetic debt, before/after amounts and reason codes remain
                  hidden until active consent exists.
                </p>
              </div>
              <StatusBadge label="No external read" tone="neutral" />
            </div>
          )}
        </section>
      </div>

      <section className="flat-section">
        <SectionHeading
          title="Consent evidence"
          description="Grant and revoke events are append-only in the demonstration database."
          action={
            <button
              type="button"
              className="icon-button"
              onClick={() => void resource.reload()}
              aria-label="Refresh consent evidence"
              title="Refresh consent evidence"
            >
              <RefreshCw
                size={17}
                className={resource.refreshing ? "spin" : ""}
                aria-hidden="true"
              />
            </button>
          }
        />
        {consent.events.length === 0 ? (
          <div className="consent-event-empty">
            No external-read authority has been recorded.
          </div>
        ) : (
          <ol className="consent-event-list">
            {[...consent.events].reverse().map((event) => (
              <li key={event.id}>
                <span
                  className={
                    event.newStatus === "active"
                      ? "event-granted"
                      : "event-revoked"
                  }
                  aria-hidden="true"
                />
                <div>
                  <strong>
                    {event.eventType === "EXTERNAL_DATA_READ_GRANTED"
                      ? "Read-only consent granted"
                      : "Read-only consent revoked"}
                  </strong>
                  <span>{formatDate(event.occurredAt, true)}</span>
                </div>
                <div>
                  <span>Evidence</span>
                  <strong>
                    {event.evidenceReference ?? event.reason ?? "Recorded"}
                  </strong>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <Modal
        open={revocationOpen}
        onClose={() => mutating === null && setRevocationOpen(false)}
        title="Revoke external data read?"
        description="The synthetic comparison will be hidden immediately."
        footer={
          <>
            <button
              type="button"
              className="button button-quiet"
              disabled={mutating !== null}
              onClick={() => setRevocationOpen(false)}
            >
              Keep consent
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={mutating !== null}
              onClick={() => void revokeConsent()}
            >
              {mutating === "revoke" ? (
                <Spinner label="Revoking consent" />
              ) : (
                <>
                  <Unplug size={17} aria-hidden="true" />
                  Revoke read access
                </>
              )}
            </button>
          </>
        }
      >
        <InlineNotice title="What remains unchanged" tone="info">
          Revocation does not alter the Wema-only eligibility decision, ledger,
          balances, orders or any separately accepted repayment mandate.
        </InlineNotice>
      </Modal>
    </div>
  );
}
