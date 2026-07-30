import {
  ArrowRight,
  Check,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  Clock3,
  Copy,
  Download,
  Eye,
  KeyRound,
  Landmark,
  MapPin,
  Package,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  Truck
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../App";
import { api, apiRuntime, enablePreviewData } from "../api";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  OrderStatusBadge,
  PageSkeleton,
  SectionHeading,
  SimulationTag,
  Spinner,
  formatDate,
  formatMoney,
  formatRelative,
  handleTabListKeyDown
} from "../components/ui";
import { useCopyToClipboard, useResource } from "../hooks";
import type { ActorRole, Order, OrderStatus } from "../types";

type OrderFilter = "active" | "completed" | "all";

const activeStatuses: OrderStatus[] = [
  "DRAFT",
  "AWAITING_FUNDING",
  "FUNDED",
  "DISPATCHED",
  "DELIVERED",
  "DISPUTED",
  "REFUND_PENDING"
];

const actorLabels: Record<ActorRole, string> = {
  merchant: "Amina, merchant",
  agent: "Chinedu, Wema agent",
  supplier: "Bisi, supplier",
  wema_ops: "Kemi, Wema operations"
};

const nextActionActors: Partial<Record<OrderStatus, ActorRole>> = {
  DRAFT: "merchant",
  AWAITING_FUNDING: "merchant",
  FUNDED: "supplier",
  DISPATCHED: "merchant",
  DELIVERED: "wema_ops"
};

function OrderListItem({
  order,
  selected,
  onSelect
}: {
  order: Order;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`order-list-item ${selected ? "selected" : ""}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <span className="order-list-icon" aria-hidden="true">
        {order.status === "VERIFIED" ? <PackageCheck /> : <Package />}
      </span>
      <span className="order-list-content">
        <span>
          <strong>{order.reference}</strong>
          <OrderStatusBadge status={order.status} />
        </span>
        <span>{order.supplierName}</span>
        <small>
          {formatDate(order.createdAt)} · {formatMoney(order.totals.total)}
        </small>
      </span>
      <ArrowRight size={17} aria-hidden="true" />
    </button>
  );
}

export function OrdersView() {
  const { actorRole, navigate, notify, setActorRole } = useApp();
  const resource = useResource(api.getOrders, []);
  const [filter, setFilter] = useState<OrderFilter>("active");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deliveryOtp, setDeliveryOtp] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [fundingSource, setFundingSource] = useState<
    "pocket" | "settlement_balance"
  >("settlement_balance");
  const [transitioning, setTransitioning] = useState<string | null>(null);
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [otpWarning, setOtpWarning] = useState<string | null>(null);
  const { copied, copy } = useCopyToClipboard();

  const orders = resource.data ?? [];
  const filteredOrders = useMemo(() => {
    if (filter === "active") {
      return orders.filter((order) => activeStatuses.includes(order.status));
    }
    if (filter === "completed") {
      return orders.filter((order) =>
        ["VERIFIED", "CANCELLED", "RESOLVED"].includes(order.status)
      );
    }
    return orders;
  }, [filter, orders]);

  useEffect(() => {
    if (
      filteredOrders.length > 0 &&
      !filteredOrders.some((order) => order.id === selectedId)
    ) {
      setSelectedId(filteredOrders[0]?.id ?? null);
    }
  }, [filteredOrders, selectedId]);

  const selected =
    orders.find((order) => order.id === selectedId) ??
    filteredOrders[0] ??
    null;
  const requiredActor = selected
    ? nextActionActors[selected.status] ?? null
    : null;

  function replaceOrder(updated: Order) {
    resource.setData((current) =>
      current?.map((order) =>
        order.id === updated.id ? updated : order
      ) ?? null
    );
  }

  async function runTransition(
    key: string,
    successTitle: string,
    successDetail: string,
    action: () => Promise<Order>
  ) {
    setTransitioning(key);
    setTransitionError(null);
    try {
      const updated = await action();
      replaceOrder(updated);
      notify(successTitle, { detail: successDetail });
    } catch (error) {
      setTransitionError(
        error instanceof Error
          ? error.message
          : "The order could not move to the next state."
      );
    } finally {
      setTransitioning(null);
    }
  }

  async function revealDemoOtp() {
    if (!selected) return;
    setTransitioning("otp");
    setTransitionError(null);
    try {
      const response = await api.getDemoDeliveryOtp(selected.id);
      setDeliveryOtp(response.deliveryOtp);
      setOtpWarning(response.warning);
      notify("Demo delivery code loaded", {
        detail: "Inspect the fictional stock before confirming delivery."
      });
    } catch (error) {
      setTransitionError(
        error instanceof Error
          ? error.message
          : "The demo delivery code could not be loaded."
      );
    } finally {
      setTransitioning(null);
    }
  }

  async function confirmDelivery() {
    if (!selected || deliveryOtp.length !== 6) return;
    setConfirming(true);
    setConfirmError(null);
    try {
      const updated = await api.confirmDelivery(selected.id, deliveryOtp);
      replaceOrder(updated);
      setDeliveryOtp("");
      setOtpWarning(null);
      notify("Delivery confirmed", {
        detail:
          "The demo OTP matched. Verify the three evidence records next."
      });
    } catch (error) {
      setConfirmError(
        error instanceof Error
          ? error.message
          : "Delivery could not be verified."
      );
    } finally {
      setConfirming(false);
    }
  }

  async function prepareTopUp() {
    if (!selected) return;
    setTransitioning("top-up");
    setTransitionError(null);
    try {
      const offer = await api.prepareTopUp(
        selected.id,
        selected.totals.total
      );
      notify("Transparent top-up offer prepared", {
        detail: `${formatMoney(
          offer.principal
        )} is available only for this approved supplier order.`
      });
      navigate("finance");
    } catch (error) {
      setTransitionError(
        error instanceof Error
          ? error.message
          : "The top-up offer could not be prepared."
      );
    } finally {
      setTransitioning(null);
    }
  }

  function downloadTradeRecord() {
    if (!selected?.tradeRecord) return;
    const document = {
      documentType: "MARKETFLOW_SIMULATED_TRADE_RECORD",
      generatedAt: new Date().toISOString(),
      disclaimer:
        "Hackathon demonstration only. This is not a live Wema statement, payment confirmation or credit record.",
      order: {
        id: selected.id,
        reference: selected.reference,
        supplier: {
          id: selected.supplierId,
          name: selected.supplierName
        },
        deliveryLocation: selected.deliveryLocation,
        items: selected.items,
        totals: selected.totals
      },
      verification: selected.tradeRecord
    };
    const blob = new Blob([JSON.stringify(document, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `${selected.reference}-trade-record.json`;
    link.click();
    URL.revokeObjectURL(url);
    notify("Trade record downloaded", {
      detail:
        "The file contains the frozen order and three simulated evidence references."
    });
  }

  if (resource.loading) return <PageSkeleton rows={6} />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="Orders could not load"
        error={resource.error ?? new Error("Order data is unavailable.")}
        onRetry={() => void resource.reload()}
        onPreview={
          apiRuntime.previewEnabled ? undefined : enablePreviewData
        }
      />
    );
  }

  if (orders.length === 0) {
    return (
      <EmptyState
        title="No restock orders yet"
        description="Create an order from the approved essential-health catalogue. Funds will remain reserved until delivery confirmation."
        icon={Package}
        action={
          <button
            className="button button-primary"
            onClick={() => navigate("catalogue")}
          >
            Create restock order
          </button>
        }
      />
    );
  }

  return (
    <div className="page-stack">
      <InlineNotice title="Delivery OTP records inspection" tone="warning">
        Inspect every fictional item first. The OTP confirms delivery; a
        separate verification step then matches invoice, held funds and
        delivery evidence before simulated settlement.
      </InlineNotice>

      <div className="order-workspace">
        <aside className="order-index">
          <div
            className="tabs tabs-contained"
            role="tablist"
            aria-label="Filter orders"
            onKeyDown={handleTabListKeyDown}
          >
            {(["active", "completed", "all"] as OrderFilter[]).map((item) => (
              <button
                type="button"
                key={item}
                id={`orders-${item}-tab`}
                role="tab"
                aria-selected={filter === item}
                aria-controls="orders-filter-panel"
                tabIndex={filter === item ? 0 : -1}
                className={filter === item ? "active" : ""}
                onClick={() => setFilter(item)}
              >
                {item === "active"
                  ? "In progress"
                  : item === "completed"
                    ? "History"
                    : "All"}
              </button>
            ))}
          </div>

          <div
            id="orders-filter-panel"
            role="tabpanel"
            aria-labelledby={`orders-${filter}-tab`}
            className="tab-panel"
            key={filter}
          >
            {filteredOrders.length > 0 ? (
              <div className="order-list">
                {filteredOrders.map((order) => (
                  <OrderListItem
                    key={order.id}
                    order={order}
                    selected={order.id === selected?.id}
                    onSelect={() => {
                      setSelectedId(order.id);
                      setDeliveryOtp("");
                      setConfirmError(null);
                      setTransitionError(null);
                      setOtpWarning(null);
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="order-filter-empty">
                <Clock3 aria-hidden="true" />
                <strong>No orders in this view</strong>
                <span>Choose a different status filter.</span>
              </div>
            )}
          </div>
        </aside>

        {selected && (
          <section className="order-detail">
            <header className="order-detail-header">
              <div>
                <div className="order-reference-line">
                  <span>{selected.reference}</span>
                  <button
                    type="button"
                    className="icon-button icon-button-small"
                    onClick={() => void copy(selected.reference)}
                    aria-label="Copy order reference"
                    title="Copy reference"
                  >
                    {copied ? (
                      <Check size={15} aria-hidden="true" />
                    ) : (
                      <Copy size={15} aria-hidden="true" />
                    )}
                  </button>
                </div>
                <h2>{selected.supplierName}</h2>
                <p>
                  Created {formatDate(selected.createdAt, true)}
                  {selected.expectedAt &&
                    ` · Expected ${formatRelative(selected.expectedAt)}`}
                </p>
              </div>
              <div className="order-detail-status">
                <OrderStatusBadge status={selected.status} />
                <SimulationTag
                  mode={selected.meta.mode}
                  source={selected.meta.source}
                />
              </div>
            </header>

            <div className="order-facts">
              <div>
                <MapPin aria-hidden="true" />
                <span>Fulfilment point</span>
                <strong>{selected.deliveryLocation}</strong>
              </div>
              <div>
                <Truck aria-hidden="true" />
                <span>Expected</span>
                <strong>
                  {selected.expectedAt
                    ? formatDate(selected.expectedAt, true)
                    : "Pending dispatch"}
                </strong>
              </div>
              <div>
                <ClipboardCheck aria-hidden="true" />
                <span>Order total</span>
                <strong>{formatMoney(selected.totals.total)}</strong>
              </div>
            </div>

            <section className="demo-order-controls">
              <div className="demo-order-controls-heading">
                <span className="demo-control-icon">
                  <Landmark aria-hidden="true" />
                </span>
                <div>
                  <strong>Order next step</strong>
                  <span>
                    Complete the next step in this simulated order journey.
                  </span>
                </div>
                <SimulationTag
                  mode={selected.meta.mode}
                  source={selected.meta.source}
                />
              </div>

              <div className="demo-order-actions">
                {requiredActor && actorRole !== requiredActor ? (
                  <div className="actor-gate-inline" role="status">
                    <ShieldAlert size={18} aria-hidden="true" />
                    <span>
                      <strong>{actorLabels[requiredActor]} acts next</strong>
                      This control is hidden from {actorLabels[actorRole]}.
                    </span>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setActorRole(requiredActor)}
                    >
                      Switch actor
                    </button>
                  </div>
                ) : (
                  <>
                {selected.status === "DRAFT" && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={transitioning !== null}
                    onClick={() =>
                      void runTransition(
                        "submit",
                        "Order submitted",
                        "The simulated supplier invoice is now frozen.",
                        () => api.submitOrder(selected.id)
                      )
                    }
                  >
                    {transitioning === "submit" ? (
                      <Spinner label="Submitting order" />
                    ) : (
                      <>
                        <ClipboardCheck size={18} aria-hidden="true" />
                        Submit demo order
                      </>
                    )}
                  </button>
                )}

                {selected.status === "AWAITING_FUNDING" && (
                  <>
                    <p className="demo-funding-help">
                      Choose <strong>one</strong> path. Supplier is paid only
                      after delivery is verified — not when you fund.
                    </p>
                    <div className="demo-funding-path">
                      <strong>Path A — Pay with your own Wema money</strong>
                      <span>
                        Hold the full order amount now from business balance or
                        restock pocket.
                      </span>
                    </div>
                    <label className="demo-funding-source">
                      <span>Hold funds from</span>
                      <select
                        value={fundingSource}
                        onChange={(event) =>
                          setFundingSource(
                            event.target.value as
                              | "pocket"
                              | "settlement_balance"
                          )
                        }
                        disabled={transitioning !== null}
                      >
                        <option value="settlement_balance">
                          Wema business balance
                        </option>
                        <option value="pocket">Restock pocket</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={transitioning !== null}
                      onClick={() =>
                        void runTransition(
                          "fund",
                          "Exact funds held",
                          `${formatMoney(
                            selected.totals.total
                          )} is set aside for this order. It is not yet paid to the supplier.`,
                          () =>
                            api.fundOrder(selected.id, {
                              fundingSource,
                              pocketAmount:
                                fundingSource === "pocket"
                                  ? selected.totals.total
                                  : 0,
                              settlementAmount:
                                fundingSource === "settlement_balance"
                                  ? selected.totals.total
                                  : 0
                            })
                        )
                      }
                    >
                      {transitioning === "fund" ? (
                        <Spinner label="Holding demo funds" />
                      ) : (
                        <>
                          <Landmark size={18} aria-hidden="true" />
                          Path A: Hold my full order funds
                        </>
                      )}
                    </button>
                    <span className="demo-action-divider">or</span>
                    <div className="demo-funding-path">
                      <strong>Path B — Supplier-paid top-up (credit)</strong>
                      <span>
                        Only if Finance shows you are ready. Creates a disclosed
                        offer; Wema pays the supplier later, not cash to you.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={transitioning !== null}
                      onClick={() => void prepareTopUp()}
                    >
                      {transitioning === "top-up" ? (
                        <Spinner label="Preparing offer" />
                      ) : (
                        <>
                          <CircleDollarSign
                            size={18}
                            aria-hidden="true"
                          />
                          Path B: Prepare supplier-paid top-up
                        </>
                      )}
                    </button>
                  </>
                )}

                {selected.status === "FUNDED" && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={transitioning !== null}
                    onClick={() =>
                      void runTransition(
                        "dispatch",
                        "Demo stock dispatched",
                        "The simulated supplier recorded dispatch evidence.",
                        () => api.dispatchOrder(selected.id)
                      )
                    }
                  >
                    {transitioning === "dispatch" ? (
                        <Spinner label="Dispatching stock" />
                    ) : (
                      <>
                        <Truck size={18} aria-hidden="true" />
                        Dispatch stock
                      </>
                    )}
                  </button>
                )}

                {selected.status === "DISPATCHED" && (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={transitioning !== null}
                    onClick={() => void revealDemoOtp()}
                  >
                    {transitioning === "otp" ? (
                      <Spinner label="Loading demo OTP" />
                    ) : (
                      <>
                        <Eye size={18} aria-hidden="true" />
                        Get delivery code
                      </>
                    )}
                  </button>
                )}

                {selected.status === "DELIVERED" && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={transitioning !== null}
                    onClick={() =>
                      void runTransition(
                        "verify",
                        "Trade evidence verified",
                        "The simulated settlement and immutable trade record are complete.",
                        () => api.verifyOrder(selected.id)
                      )
                    }
                  >
                    {transitioning === "verify" ? (
                      <Spinner label="Verifying evidence" />
                    ) : (
                      <>
                        <PackageCheck size={18} aria-hidden="true" />
                        Verify trade record
                      </>
                    )}
                    </button>
                )}

                  </>
                )}

                {selected.status === "VERIFIED" && (
                  <>
                    <span className="demo-workflow-complete">
                      <CheckCircle2 size={18} aria-hidden="true" />
                      Demo trade record complete
                    </span>
                    {selected.tradeRecord && (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={downloadTradeRecord}
                      >
                        <Download size={17} aria-hidden="true" />
                        Download proof
                      </button>
                    )}
                  </>
                )}
              </div>

              {selected.tradeRecord && (
                <dl className="trade-proof-strip">
                  <div>
                    <dt>Invoice</dt>
                    <dd>{selected.tradeRecord.invoiceReference}</dd>
                  </div>
                  <div>
                    <dt>Settlement</dt>
                    <dd>{selected.tradeRecord.settlementReference}</dd>
                  </div>
                  <div>
                    <dt>Delivery</dt>
                    <dd>{selected.tradeRecord.deliveryReference}</dd>
                  </div>
                </dl>
              )}

              {transitionError && (
                <div className="form-error" role="alert">
                  <ShieldAlert size={17} aria-hidden="true" />
                  {transitionError}
                </div>
              )}
            </section>

            <section className="order-detail-section">
              <SectionHeading
                title="Order timeline"
                description="A verified trade record is created only after settlement and delivery evidence match."
              />
              <ol className="timeline">
                {selected.timeline.map((event) => (
                  <li
                    key={event.id}
                    className={`${event.occurredAt ? "complete" : ""} ${
                      event.current ? "current" : ""
                    }`}
                  >
                    <span className="timeline-point" aria-hidden="true">
                      {event.occurredAt && <Check size={14} />}
                    </span>
                    <div>
                      <strong>{event.label}</strong>
                      <p>{event.detail}</p>
                      <span>
                        {event.occurredAt
                          ? formatDate(event.occurredAt, true)
                          : "Pending"}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {selected.deliveryOtpAvailable && actorRole === "merchant" && (
              <section className="delivery-confirmation">
                <div className="delivery-confirmation-heading">
                  <span className="delivery-icon">
                    <KeyRound aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Confirm inspected delivery</h3>
                    <p>
                      Use the six-digit code only after stock count and condition
                      are correct.
                    </p>
                  </div>
                </div>
                <label className="otp-field">
                  <span>Delivery OTP</span>
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={deliveryOtp}
                    onChange={(event) =>
                      setDeliveryOtp(
                        event.target.value.replace(/\D/g, "").slice(0, 6)
                      )
                    }
                    placeholder="000000"
                    aria-describedby="otp-help"
                  />
                </label>
                <div className="otp-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={deliveryOtp.length !== 6 || confirming}
                    onClick={() => void confirmDelivery()}
                  >
                    {confirming ? (
                      <Spinner label="Verifying delivery" />
                    ) : (
                      <>
                        <CheckCircle2 size={18} aria-hidden="true" />
                        Confirm demo delivery
                      </>
                    )}
                  </button>
                </div>
                {otpWarning && <small>{otpWarning}</small>}
                <small id="otp-help">
                  MarketFlow staff and agents must never ask for your banking
                  PIN.
                </small>
                {confirmError && (
                  <div className="form-error" role="alert">
                    <ShieldAlert size={17} aria-hidden="true" />
                    {confirmError}
                  </div>
                )}
              </section>
            )}

            <section className="order-detail-section">
              <SectionHeading title="Stock and funding" />
              <div className="responsive-table">
                <table>
                  <thead>
                    <tr>
                      <th>Stock item</th>
                      <th>Pack</th>
                      <th className="number-cell">Qty</th>
                      <th className="number-cell">Line total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.items.map((line) => (
                      <tr key={line.skuId}>
                        <td data-label="Stock item">
                          <strong>{line.name}</strong>
                          <span>{line.sku}</span>
                        </td>
                        <td data-label="Pack">{line.packSize}</td>
                        <td data-label="Qty" className="number-cell">
                          {line.quantity}
                        </td>
                        <td data-label="Line total" className="number-cell">
                          {formatMoney(line.lineTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="funding-breakdown">
                <div>
                  <dt>Restock pocket</dt>
                  <dd>{formatMoney(selected.funding.pocketAmount)}</dd>
                </div>
                <div>
                  <dt>Supplier-paid top-up</dt>
                  <dd>{formatMoney(selected.funding.topUpAmount)}</dd>
                </div>
                <div>
                  <dt>Settlement balance</dt>
                  <dd>
                    {formatMoney(selected.funding.settlementAmount ?? 0)}
                  </dd>
                </div>
                <div>
                  <dt>Cluster saving</dt>
                  <dd>-{formatMoney(selected.totals.groupSavings)}</dd>
                </div>
                <div className="funding-total">
                  <dt>Total</dt>
                  <dd>{formatMoney(selected.totals.total)}</dd>
                </div>
              </dl>
            </section>

            <button
              type="button"
              className="button button-quiet refresh-order"
              onClick={() => void resource.reload()}
            >
              <RefreshCw
                size={17}
                className={resource.refreshing ? "spin" : ""}
                aria-hidden="true"
              />
              Refresh order status
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
