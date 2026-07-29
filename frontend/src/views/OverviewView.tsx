import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CircleDollarSign,
  PackageCheck,
  PackagePlus,
  PiggyBank,
  ShieldCheck,
  TrendingUp
} from "lucide-react";
import { api, apiRuntime, enablePreviewData } from "../api";
import {
  ErrorState,
  IconLink,
  OrderStatusBadge,
  PageSkeleton,
  ProgressBar,
  SectionHeading,
  SimulationTag,
  StatusBadge,
  formatDate,
  formatMoney,
  formatRelative
} from "../components/ui";
import { useResource } from "../hooks";
import { useApp } from "../App";

export function OverviewView() {
  const { navigate, profile } = useApp();
  const resource = useResource(api.getOverview, []);

  if (resource.loading) return <PageSkeleton rows={5} />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        error={resource.error ?? new Error("Overview data is unavailable.")}
        onRetry={() => void resource.reload()}
        onPreview={
          apiRuntime.previewEnabled ? undefined : enablePreviewData
        }
      />
    );
  }

  const data = resource.data;
  const goalRemaining = Math.max(
    0,
    data.pocket.targetAmount - data.pocket.balance
  );

  return (
    <div className="page-stack">
      <section className="identity-strip" aria-label="Merchant verification">
        <div>
          <ShieldCheck size={18} aria-hidden="true" />
          <span>
            {profile?.businessType
              .toLowerCase()
              .includes("community pharmacy")
              ? "Community pharmacy"
              : "Licensed PPMV"}
          </span>
          <strong>
            {profile?.licenceReferenceMasked ??
              profile?.stallLabel ??
              "Simulated outlet record"}
          </strong>
        </div>
        <div>
          <StatusBadge
            label={
              !profile
                ? "Verification unavailable"
                : profile.licenceStatus
                ? profile.licenceStatus === "verified"
                  ? "Licence verified"
                  : "Licence review"
                : profile.kycStatus === "verified"
                  ? "KYC verified"
                  : "KYC review"
            }
            tone={
              !profile
                ? "neutral"
                : profile.licenceStatus === "verified" ||
                    (!profile.licenceStatus &&
                      profile.kycStatus === "verified")
                ? "success"
                : "warning"
            }
          />
          <SimulationTag
            mode={data.meta.mode}
            source={profile?.channelPartner}
          />
        </div>
      </section>

      <section className="balance-band">
        <div className="balance-primary">
          <span className="eyebrow">Restock pocket</span>
          <strong>{formatMoney(data.pocket.balance)}</strong>
          <span>
            {formatMoney(data.pocket.available)} available ·{" "}
            {formatMoney(data.pocket.reserved)} reserved
          </span>
        </div>
        <div className="balance-goal">
          <div>
            <span>{data.pocket.targetLabel}</span>
            <strong>
              {goalRemaining === 0
                ? "Goal reached"
                : `${formatMoney(goalRemaining)} to go`}
            </strong>
          </div>
          <ProgressBar
            value={data.pocket.balance}
            max={data.pocket.targetAmount}
            label="Restock goal progress"
          />
          <small>
            {Math.round(
              Math.min(
                100,
                (data.pocket.balance / data.pocket.targetAmount) * 100
              )
            )}
            % of {formatMoney(data.pocket.targetAmount)}
          </small>
        </div>
        <div className="balance-actions">
          <button
            className="button button-primary"
            onClick={() => navigate("catalogue")}
          >
            <PackagePlus size={18} aria-hidden="true" />
            Create restock
          </button>
          <button
            className="button button-on-dark"
            onClick={() => navigate("pocket")}
          >
            <PiggyBank size={18} aria-hidden="true" />
            Pocket controls
          </button>
        </div>
      </section>

      <section className="metric-grid" aria-label="This month">
        <article className="metric">
          <span className="metric-icon icon-brand">
            <ArrowDownLeft aria-hidden="true" />
          </span>
          <div>
            <span>Deposited this month</span>
            <strong>{formatMoney(data.monthlyStats.totalDeposited)}</strong>
          </div>
        </article>
        <article className="metric">
          <span className="metric-icon icon-neutral">
            <PackageCheck aria-hidden="true" />
          </span>
          <div>
            <span>Verified restock spend</span>
            <strong>{formatMoney(data.monthlyStats.restockSpend)}</strong>
          </div>
        </article>
        <article className="metric">
          <span className="metric-icon icon-success">
            <TrendingUp aria-hidden="true" />
          </span>
          <div>
            <span>Recorded catalogue savings</span>
            <strong>{formatMoney(data.monthlyStats.groupSavings)}</strong>
          </div>
        </article>
        <article className="metric">
          <span className="metric-icon icon-warning">
            <CalendarClock aria-hidden="true" />
          </span>
          <div>
            <span>Completed orders</span>
            <strong>{data.monthlyStats.completedOrders}</strong>
          </div>
        </article>
      </section>

      <div className="overview-columns">
        <section className="flat-section">
          <SectionHeading
            title="Active order"
            description="Supplier payment stays on hold until delivery is confirmed and the evidence is verified."
            action={
              <IconLink label="All orders" onClick={() => navigate("orders")} />
            }
          />
          {data.activeOrder ? (
            <article className="order-card order-card-active">
              <div className="order-card-header">
                <div>
                  <span>{data.activeOrder.reference}</span>
                  <strong>{data.activeOrder.supplierName}</strong>
                </div>
                <OrderStatusBadge status={data.activeOrder.status} />
              </div>
              <div className="order-card-summary">
                <div>
                  <span>Order value</span>
                  <strong>{formatMoney(data.activeOrder.totals.total)}</strong>
                </div>
                <div>
                  <span>Items</span>
                  <strong>
                    {data.activeOrder.items.reduce(
                      (sum, line) => sum + line.quantity,
                      0
                    )}{" "}
                    packs
                  </strong>
                </div>
                <div>
                  <span>Expected</span>
                  <strong>
                    {data.activeOrder.expectedAt
                      ? formatRelative(data.activeOrder.expectedAt)
                      : "Pending dispatch"}
                  </strong>
                </div>
              </div>
              <div className="order-next-step">
                <span className="timeline-marker" aria-hidden="true" />
                <div>
                  <strong>
                    {data.activeOrder.timeline.find((event) => event.current)
                      ?.label ?? "Order in progress"}
                  </strong>
                  <span>
                    {data.activeOrder.timeline.find((event) => event.current)
                      ?.detail ?? data.activeOrder.deliveryLocation}
                  </span>
                </div>
              </div>
              <button
                className="button button-secondary order-card-action"
                onClick={() => navigate("orders")}
              >
                Track delivery
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </article>
          ) : (
            <div className="compact-empty">
              <PackagePlus aria-hidden="true" />
              <div>
                <strong>No active restock order</strong>
                <span>
                  Your approved essential-health catalogue is ready.
                </span>
              </div>
              <button
                className="button button-secondary"
                onClick={() => navigate("catalogue")}
              >
                Create order
              </button>
            </div>
          )}
        </section>

        <section className="flat-section eligibility-summary">
          <SectionHeading
            title="Top-up eligibility"
            description="Based on verified supplier-settled trade cycles."
          />
          <div className="eligibility-amount">
            <CircleDollarSign aria-hidden="true" />
            <div>
              <span>Available supplier-paid top-up</span>
              <strong>
                {formatMoney(data.eligibility.availableAmount)}
              </strong>
            </div>
          </div>
          <div className="eligibility-cycle">
            <div>
              <span>Verified cycles</span>
              <strong>
                {data.eligibility.completedCycles} of{" "}
                {data.eligibility.requiredCycles} required
              </strong>
            </div>
            <ProgressBar
              value={data.eligibility.completedCycles}
              max={data.eligibility.requiredCycles}
              label="Verified restock cycles"
            />
          </div>
          <p className="fine-print">
            A top-up is paid to an approved supplier. It is not a cash loan and
            does not use patient or prescription data.
          </p>
          <button
            className="button button-secondary button-full"
            onClick={() => navigate("finance")}
          >
            Review full offer
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </section>
      </div>

      <section className="flat-section">
        <SectionHeading
          title="Recent receipts"
          description="Every movement has a reference and posting state."
          action={
            <IconLink
              label="View statement"
              onClick={() => navigate("finance")}
            />
          }
        />
        <div className="activity-list">
          {data.recentActivity.map((transaction) => (
            <article className="activity-row" key={transaction.id}>
              <span
                className={`activity-icon activity-${transaction.direction}`}
              >
                {transaction.direction === "credit" ? (
                  <ArrowDownLeft aria-hidden="true" />
                ) : (
                  <ArrowUpRight aria-hidden="true" />
                )}
              </span>
              <div className="activity-main">
                <strong>{transaction.description}</strong>
                <span>
                  {transaction.reference} · {transaction.channel}
                </span>
              </div>
              <div className="activity-amount">
                <strong>
                  {transaction.direction === "credit" ? "+" : "-"}
                  {formatMoney(transaction.amount)}
                </strong>
                <span>{formatDate(transaction.occurredAt, true)}</span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
