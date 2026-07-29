import {
  ArrowDownToLine,
  Check,
  Copy,
  Landmark,
  LockKeyhole,
  PauseCircle,
  PiggyBank,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  WalletCards
} from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../App";
import { api, apiRuntime, enablePreviewData } from "../api";
import {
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
import { useCopyToClipboard, useResource } from "../hooks";
import type { ReleasePocketPayload } from "../types";

type EnabledReservePercentage = 2 | 3 | 4 | 5;

export function PocketView() {
  const { notify } = useApp();
  const resource = useResource(api.getPocket, []);
  const [reserveEnabled, setReserveEnabled] = useState(true);
  const [percentage, setPercentage] =
    useState<EnabledReservePercentage>(3);
  const [dailyCap, setDailyCap] = useState("8000");
  const [protectedMinimum, setProtectedMinimum] = useState("5000");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseAmount, setReleaseAmount] = useState("");
  const [releaseReason, setReleaseReason] =
    useState<ReleasePocketPayload["reason"]>("emergency");
  const [releasing, setReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const { copied, copy } = useCopyToClipboard();

  useEffect(() => {
    if (!resource.data) return;
    setReserveEnabled(resource.data.autoReserve.enabled);
    const current = resource.data.autoReserve.percentage;
    setPercentage(current === 0 ? 3 : current);
    setDailyCap(String(resource.data.autoReserve.dailyCap));
    setProtectedMinimum(String(resource.data.protectedMinimum));
  }, [resource.data]);

  async function saveSettings() {
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await api.updatePocketSettings({
        autoReserveEnabled: reserveEnabled,
        reservePercentage: reserveEnabled ? percentage : 0,
        dailyCap: Number(dailyCap),
        protectedMinimum: Number(protectedMinimum)
      });
      resource.setData(updated);
      notify("Pocket controls updated", {
        detail: reserveEnabled
          ? `${percentage}% applies only to qualifying business receipts.`
          : "Automatic reserves are paused."
      });
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Pocket controls could not be saved."
      );
    } finally {
      setSaving(false);
    }
  }

  async function releaseFunds() {
    const amount = Number(releaseAmount);
    if (!amount || amount <= 0) return;
    setReleasing(true);
    setReleaseError(null);
    try {
      const updated = await api.releasePocket({
        amount,
        reason: releaseReason
      });
      resource.setData(updated);
      setReleaseOpen(false);
      setReleaseAmount("");
      notify("Pocket funds released", {
        detail: `${formatMoney(amount)} is available in your main account.`
      });
    } catch (error) {
      setReleaseError(
        error instanceof Error
          ? error.message
          : "Funds could not be released."
      );
    } finally {
      setReleasing(false);
    }
  }

  if (resource.loading) return <PageSkeleton rows={6} />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="Pocket controls could not load"
        error={resource.error ?? new Error("Pocket data is unavailable.")}
        onRetry={() => void resource.reload()}
        onPreview={
          apiRuntime.previewEnabled ? undefined : enablePreviewData
        }
      />
    );
  }

  const pocket = resource.data;
  const goalRemaining = Math.max(
    0,
    pocket.goal.targetAmount - pocket.goal.currentAmount
  );
  const sampleAllocation = Math.round(50_000 * (percentage / 100));

  return (
    <div className="page-stack">
      <section className="pocket-balance-band">
        <div className="pocket-balance-main">
          <span className="balance-icon">
            <PiggyBank aria-hidden="true" />
          </span>
          <div>
            <span>Restock pocket balance</span>
            <strong>{formatMoney(pocket.balance)}</strong>
            <small>
              Last confirmed deposit{" "}
              {pocket.lastDepositAt
                ? formatDate(pocket.lastDepositAt, true)
                : "not recorded"}
            </small>
          </div>
        </div>
        <dl className="balance-split">
          <div>
            <dt>Available</dt>
            <dd>{formatMoney(pocket.available)}</dd>
          </div>
          <div>
            <dt>Reserved for orders</dt>
            <dd>{formatMoney(pocket.reserved)}</dd>
          </div>
        </dl>
        <button
          className="button button-on-dark"
          onClick={() => {
            setReleaseError(null);
            setReleaseOpen(true);
          }}
        >
          <Unlock size={18} aria-hidden="true" />
          Release available funds
        </button>
      </section>

      <div className="pocket-columns">
        <section className="flat-section pocket-goal">
          <SectionHeading
            title={pocket.goal.label}
            description="Your target guides reserves; it does not lock your saved money."
            action={
              <SimulationTag
                mode={pocket.meta.mode}
                source={pocket.meta.source}
              />
            }
          />
          <div className="goal-amounts">
            <div>
              <span>Saved</span>
              <strong>{formatMoney(pocket.goal.currentAmount)}</strong>
            </div>
            <div>
              <span>Target</span>
              <strong>{formatMoney(pocket.goal.targetAmount)}</strong>
            </div>
          </div>
          <ProgressBar
            value={pocket.goal.currentAmount}
            max={pocket.goal.targetAmount}
            label="Essential-health restock goal"
          />
          <div className="goal-footer">
            <span>
              {goalRemaining === 0
                ? "Goal reached"
                : `${formatMoney(goalRemaining)} remaining`}
            </span>
            <span>
              {pocket.goal.targetDate
                ? `Target ${formatDate(pocket.goal.targetDate)}`
                : "No target date"}
            </span>
          </div>

          <div className="deposit-alias">
            <Landmark aria-hidden="true" />
            <div>
              <span>Business receipt alias</span>
              <strong>{pocket.depositAlias}</strong>
              <small>
                Only receipts tagged to this business stream can qualify for an
                automatic reserve.
              </small>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => void copy(pocket.depositAlias)}
              aria-label="Copy business receipt alias"
              title="Copy alias"
            >
              {copied ? (
                <Check size={18} aria-hidden="true" />
              ) : (
                <Copy size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </section>

        <section className="flat-section reserve-settings">
          <SectionHeading
            title="Receipt reserve"
            description="A small, opt-in split from qualifying Wema business receipts."
          />

          <label className="switch-row">
            <span className="switch-control">
              <input
                type="checkbox"
                role="switch"
                checked={reserveEnabled}
                onChange={(event) => setReserveEnabled(event.target.checked)}
              />
              <span aria-hidden="true" />
            </span>
            <span>
              <strong>Automatic restock reserve</strong>
              <small>
                {reserveEnabled
                  ? "Active for qualifying business receipts"
                  : "Paused; no receipt will be reserved"}
              </small>
            </span>
            <StatusBadge
              label={reserveEnabled ? "On" : "Paused"}
              tone={reserveEnabled ? "success" : "neutral"}
            />
          </label>

          <fieldset
            className="percentage-control"
            disabled={!reserveEnabled}
          >
            <legend>Reserve percentage</legend>
            <div>
              {([2, 3, 4, 5] as EnabledReservePercentage[]).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={percentage === value ? "selected" : ""}
                  onClick={() => setPercentage(value)}
                  aria-pressed={percentage === value}
                >
                  {value}%
                </button>
              ))}
            </div>
            <small>
              At {percentage}%, a qualifying {formatMoney(50_000)} receipt
              reserves {formatMoney(sampleAllocation)}.
            </small>
          </fieldset>

          <div className="form-grid">
            <label>
              <span>Daily reserve cap</span>
              <div className="money-input">
                <span>₦</span>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={dailyCap}
                  onChange={(event) => setDailyCap(event.target.value)}
                  disabled={!reserveEnabled}
                />
              </div>
              <small>No more than this amount is reserved in one day.</small>
            </label>
            <label>
              <span>Protected available balance</span>
              <div className="money-input">
                <span>₦</span>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={protectedMinimum}
                  onChange={(event) =>
                    setProtectedMinimum(event.target.value)
                  }
                />
              </div>
              <small>Reserves stop before your available balance falls below this.</small>
            </label>
          </div>

          <InlineNotice title="Read consent is not payment consent" tone="info">
            Open Banking may be used to assess obligations only. It cannot
            reserve, repay or transfer money. Those actions require separate
            instructions.
          </InlineNotice>

          {saveError && (
            <div className="form-error" role="alert">
              {saveError}
            </div>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={() => void saveSettings()}
              disabled={saving}
            >
              {saving ? (
                <Spinner label="Saving controls" />
              ) : (
                <>
                  <SlidersHorizontal size={18} aria-hidden="true" />
                  Save controls
                </>
              )}
            </button>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => {
                setReserveEnabled(pocket.autoReserve.enabled);
                setPercentage(
                  pocket.autoReserve.percentage === 0
                    ? 3
                    : pocket.autoReserve.percentage
                );
                setDailyCap(String(pocket.autoReserve.dailyCap));
                setProtectedMinimum(String(pocket.protectedMinimum));
              }}
            >
              <RotateCcw size={17} aria-hidden="true" />
              Reset
            </button>
          </div>
        </section>
      </div>

      <section className="control-principles">
        <div>
          <LockKeyhole aria-hidden="true" />
          <strong>Orders reserve funds</strong>
          <span>Supplier payment waits for delivery verification.</span>
        </div>
        <div>
          <PauseCircle aria-hidden="true" />
          <strong>Pause at any time</strong>
          <span>Future receipts stop reserving immediately.</span>
        </div>
        <div>
          <ShieldCheck aria-hidden="true" />
          <strong>Your saved money remains yours</strong>
          <span>Available funds can be released for an emergency.</span>
        </div>
      </section>

      <Modal
        open={releaseOpen}
        onClose={() => !releasing && setReleaseOpen(false)}
        title="Release pocket funds"
        description={`Up to ${formatMoney(
          pocket.available
        )} is currently available. Reserved order funds are not included.`}
        footer={
          <>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => setReleaseOpen(false)}
              disabled={releasing}
            >
              Keep in pocket
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void releaseFunds()}
              disabled={
                releasing ||
                !Number(releaseAmount) ||
                Number(releaseAmount) > pocket.available
              }
            >
              {releasing ? (
                <Spinner label="Releasing funds" />
              ) : (
                <>
                  <ArrowDownToLine size={18} aria-hidden="true" />
                  Release {formatMoney(Number(releaseAmount) || 0)}
                </>
              )}
            </button>
          </>
        }
      >
        <div className="release-form">
          <label>
            <span>Amount</span>
            <div className="money-input">
              <span>₦</span>
              <input
                type="number"
                min="1"
                max={pocket.available}
                step="500"
                value={releaseAmount}
                onChange={(event) => setReleaseAmount(event.target.value)}
                autoFocus
              />
            </div>
          </label>
          <label>
            <span>Reason</span>
            <select
              value={releaseReason}
              onChange={(event) =>
                setReleaseReason(
                  event.target.value as ReleasePocketPayload["reason"]
                )
              }
            >
              <option value="emergency">Emergency need</option>
              <option value="business_expense">Other business expense</option>
              <option value="goal_changed">Restock goal changed</option>
              <option value="other">Other</option>
            </select>
          </label>
          <div className="release-destination">
            <WalletCards aria-hidden="true" />
            <span>
              Released funds return to the merchant’s main Wema account.
            </span>
          </div>
          {releaseError && (
            <div className="form-error" role="alert">
              {releaseError}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
