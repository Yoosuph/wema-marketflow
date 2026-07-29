import {
  Activity,
  AlertTriangle,
  Banknote,
  Check,
  Clock3,
  Landmark,
  Radio,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Store,
  Truck,
  UserRoundCheck,
  Wifi,
  WifiOff
} from "lucide-react";
import { useState } from "react";
import { useApp } from "../App";
import { api, apiRuntime, enablePreviewData } from "../api";
import {
  ErrorState,
  InlineNotice,
  PageSkeleton,
  SectionHeading,
  SeverityIcon,
  SimulationTag,
  Spinner,
  StatusBadge,
  formatDate,
  formatMoney,
  formatRelative
} from "../components/ui";
import { useResource } from "../hooks";
import type {
  AgentHealth,
  OperationsAlert,
  ReconciliationRow,
  SupplierHealth
} from "../types";

type OpsTab = "exceptions" | "reconciliation" | "network";

function AlertRow({
  alert,
  resolving,
  resolutionEnabled,
  onResolve
}: {
  alert: OperationsAlert;
  resolving: boolean;
  resolutionEnabled: boolean;
  onResolve: () => void;
}) {
  return (
    <article className={`alert-row severity-${alert.severity}`}>
      <span className="alert-icon">
        <SeverityIcon severity={alert.severity} />
      </span>
      <div className="alert-content">
        <div>
          <strong>{alert.title}</strong>
          <StatusBadge
            label={alert.status}
            tone={
              alert.status === "resolved"
                ? "success"
                : alert.severity === "critical"
                  ? "danger"
                  : alert.severity === "warning"
                    ? "warning"
                    : "info"
            }
          />
        </div>
        <p>{alert.detail}</p>
        <span>
          {alert.entityLabel} · {formatRelative(alert.createdAt)}
          {alert.owner && ` · ${alert.owner}`}
        </span>
      </div>
      {alert.status !== "resolved" && (
        <button
          type="button"
          className="button button-secondary"
          onClick={onResolve}
          disabled={resolving || !resolutionEnabled}
          title={
            resolutionEnabled
              ? "Mark exception resolved"
              : "Resolution endpoint is not connected"
          }
        >
          {resolving ? (
            <Spinner label="Resolving" />
          ) : (
            <>
              <Check size={17} aria-hidden="true" />
              {resolutionEnabled ? "Mark resolved" : "Read-only"}
            </>
          )}
        </button>
      )}
    </article>
  );
}

function ReconciliationTable({
  rows
}: {
  rows: ReconciliationRow[];
}) {
  return (
    <div className="responsive-table">
      <table>
        <thead>
          <tr>
            <th>Reference</th>
            <th>Flow</th>
            <th>MarketFlow ledger</th>
            <th>Simulated adapter</th>
            <th>Status</th>
            <th className="number-cell">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label="Reference">
                <strong>{row.reference}</strong>
                <span>{formatDate(row.occurredAt, true)}</span>
              </td>
              <td data-label="Flow">
                {row.type.replaceAll("_", " ")}
              </td>
              <td data-label="MarketFlow ledger">{row.ledgerState}</td>
              <td data-label="Simulated adapter">{row.externalState}</td>
              <td data-label="Status">
                <StatusBadge
                  label={row.status}
                  tone={
                    row.status === "matched"
                      ? "success"
                      : row.status === "exception"
                        ? "danger"
                        : "warning"
                  }
                />
              </td>
              <td data-label="Amount" className="number-cell">
                <strong>{formatMoney(row.amount)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AgentRow({ agent }: { agent: AgentHealth }) {
  const Icon =
    agent.status === "online"
      ? Wifi
      : agent.status === "degraded"
        ? Radio
        : WifiOff;
  return (
    <article className="health-row">
      <span className={`health-icon health-${agent.status}`}>
        <Icon aria-hidden="true" />
      </span>
      <div className="health-identity">
        <strong>{agent.name}</strong>
        <span>{agent.location}</span>
      </div>
      <div>
        <span>Last seen</span>
        <strong>{formatRelative(agent.lastSeenAt)}</strong>
      </div>
      <div>
        <span>Cash-in today</span>
        <strong>{formatMoney(agent.cashInToday)}</strong>
      </div>
      <div>
        <span>Unresolved</span>
        <strong>{agent.unresolvedCount}</strong>
      </div>
      <StatusBadge
        label={agent.status}
        tone={
          agent.status === "online"
            ? "success"
            : agent.status === "degraded"
              ? "warning"
              : "danger"
        }
      />
    </article>
  );
}

function SupplierRow({ supplier }: { supplier: SupplierHealth }) {
  return (
    <article className="health-row supplier-row">
      <span className={`health-icon health-${supplier.status}`}>
        <Truck aria-hidden="true" />
      </span>
      <div className="health-identity">
        <strong>{supplier.name}</strong>
        <span>Approved demo facility</span>
      </div>
      <div>
        <span>Fulfilment rate</span>
        <strong>{supplier.fulfillmentRate}%</strong>
      </div>
      <div>
        <span>Open orders</span>
        <strong>{supplier.openOrders}</strong>
      </div>
      <div>
        <span>Delayed</span>
        <strong>{supplier.delayedOrders}</strong>
      </div>
      <StatusBadge
        label={supplier.status}
        tone={
          supplier.status === "healthy"
            ? "success"
            : supplier.status === "watch"
              ? "warning"
              : "danger"
        }
      />
    </article>
  );
}

export function OperationsView() {
  const { notify } = useApp();
  const resource = useResource(api.getOperations, []);
  const [activeTab, setActiveTab] = useState<OpsTab>("exceptions");
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolveError, setResolveError] = useState<string | null>(null);

  async function resolveAlert(alertId: string) {
    setResolvingId(alertId);
    setResolveError(null);
    try {
      const updated = await api.resolveAlert(alertId);
      resource.setData(updated);
      notify("Exception marked resolved", {
        detail: "The simulated audit trail now records the operator action."
      });
    } catch (error) {
      setResolveError(
        error instanceof Error
          ? error.message
          : "The exception could not be resolved."
      );
    } finally {
      setResolvingId(null);
    }
  }

  if (resource.loading) return <PageSkeleton rows={8} />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="Operations console could not load"
        error={
          resource.error ?? new Error("Operations data is unavailable.")
        }
        onRetry={() => void resource.reload()}
        onPreview={
          apiRuntime.previewEnabled ? undefined : enablePreviewData
        }
      />
    );
  }

  const data = resource.data;
  const openAlerts = data.alerts.filter(
    (alert) => alert.status !== "resolved"
  );

  return (
    <div className="page-stack operations-page">
      <section className="operations-toolbar">
        <div>
          <Store size={19} aria-hidden="true" />
          <span>Market cluster</span>
          <strong>{data.market.name}</strong>
        </div>
        <div>
          <SimulationTag mode={data.meta.mode} source={data.meta.source} />
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void resource.reload()}
            disabled={resource.refreshing}
          >
            <RefreshCw
              size={17}
              className={resource.refreshing ? "spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </section>

      <InlineNotice title="Trade operations only" tone="info">
        This console contains merchant identity, orders, ledger events and
        supplier fulfilment. It does not collect patient, prescription or
        clinical data.
      </InlineNotice>

      <section className="ops-metric-grid" aria-label="Pilot operations metrics">
        <article>
          <span className="metric-icon icon-brand">
            <UserRoundCheck aria-hidden="true" />
          </span>
          <div>
            <span>Active merchants</span>
            <strong>{data.metrics.activeMerchants}</strong>
            <small>Verified outlets in pilot</small>
          </div>
        </article>
        <article>
          <span className="metric-icon icon-success">
            <Banknote aria-hidden="true" />
          </span>
          <div>
            <span>Cash-in today</span>
            <strong>{formatMoney(data.metrics.cashInToday, true)}</strong>
            <small>Confirmed kiosk postings</small>
          </div>
        </article>
        <article>
          <span className="metric-icon icon-neutral">
            <Truck aria-hidden="true" />
          </span>
          <div>
            <span>Orders in flight</span>
            <strong>{data.metrics.ordersInFlight}</strong>
            <small>{data.metrics.fulfillmentRate}% fulfilment rate</small>
          </div>
        </article>
        <article>
          <span className="metric-icon icon-warning">
            <AlertTriangle aria-hidden="true" />
          </span>
          <div>
            <span>Open exceptions</span>
            <strong>{data.metrics.exceptionsOpen}</strong>
            <small>Operator action required</small>
          </div>
        </article>
        <article>
          <span className="metric-icon icon-danger">
            <ShieldAlert aria-hidden="true" />
          </span>
          <div>
            <span>Fraud/recon loss</span>
            <strong>{data.metrics.fraudLossBps} bps</strong>
            <small>Demo throughput basis</small>
          </div>
        </article>
      </section>

      <div className="tabs ops-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "exceptions"}
          className={activeTab === "exceptions" ? "active" : ""}
          onClick={() => setActiveTab("exceptions")}
        >
          <ShieldAlert size={17} aria-hidden="true" />
          Exceptions
          <span>{openAlerts.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "reconciliation"}
          className={activeTab === "reconciliation" ? "active" : ""}
          onClick={() => setActiveTab("reconciliation")}
        >
          <Scale size={17} aria-hidden="true" />
          Reconciliation
          <span>
            {
              data.reconciliations.filter(
                (row) => row.status !== "matched"
              ).length
            }
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "network"}
          className={activeTab === "network" ? "active" : ""}
          onClick={() => setActiveTab("network")}
        >
          <Activity size={17} aria-hidden="true" />
          Agent & supplier health
        </button>
      </div>

      {activeTab === "exceptions" && (
        <section className="flat-section">
          <SectionHeading
            title="Exception queue"
            description="Resolve only after the underlying ledger or fulfilment evidence has been checked."
          />
          {resolveError && (
            <div className="form-error" role="alert">
              {resolveError}
            </div>
          )}
          <div className="alert-list">
            {data.alerts.map((alert) => (
              <AlertRow
                key={alert.id}
                alert={alert}
                resolving={resolvingId === alert.id}
                resolutionEnabled
                onResolve={() => void resolveAlert(alert.id)}
              />
            ))}
          </div>
        </section>
      )}

      {activeTab === "reconciliation" && (
        <section className="flat-section">
          <SectionHeading
            title="Ledger reconciliation"
            description="MarketFlow records are compared with simulated bank, NIP and supplier adapters."
            action={
              <StatusBadge
                label={`${
                  data.reconciliations.filter(
                    (row) => row.status === "matched"
                  ).length
                } matched`}
                tone="success"
              />
            }
          />
          <ReconciliationTable rows={data.reconciliations} />
        </section>
      )}

      {activeTab === "network" && (
        <div className="network-sections">
          <section className="flat-section">
            <SectionHeading
              title="Fixed Wema kiosks"
              description="Agent devices are represented as fixed-location and real-time only."
            />
            <div className="health-list">
              {data.agents.map((agent) => (
                <AgentRow key={agent.id} agent={agent} />
              ))}
            </div>
          </section>
          <section className="flat-section">
            <SectionHeading
              title="Approved supplier facility"
              description="Fulfilment data is commercial stock evidence, not clinical activity."
            />
            <div className="health-list">
              {data.suppliers.map((supplier) => (
                <SupplierRow key={supplier.id} supplier={supplier} />
              ))}
            </div>
          </section>
        </div>
      )}

      <section className="ops-control-strip">
        <div>
          <Landmark aria-hidden="true" />
          <span>
            <strong>Dedicated agent ledgers</strong>
            Every demo kiosk movement has a separate reference.
          </span>
        </div>
        <div>
          <Clock3 aria-hidden="true" />
          <span>
            <strong>Real-time confirmation</strong>
            No offline cash posting is represented as settled.
          </span>
        </div>
        <div>
          <ShieldCheck aria-hidden="true" />
          <span>
            <strong>Evidence before settlement</strong>
            Delivery confirmation completes the trade record.
          </span>
        </div>
      </section>
    </div>
  );
}
