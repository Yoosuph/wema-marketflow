import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Copy,
  Eye,
  KeyRound,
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
  formatRelative
} from "../components/ui";
import { useCopyToClipboard, useResource } from "../hooks";
import type { Order, OrderStatus } from "../types";

type OrderFilter = "active" | "completed" | "all";

const activeStatuses: OrderStatus[] = [
  "AWAITING_FUNDING",
  "FUNDED",
  "DISPATCHED",
  "DELIVERED",
  "DISPUTED",
  "REFUND_PENDING"
];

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
  const { navigate, notify } = useApp();
  const resource = useResource(api.getOrders, []);
  const [filter, setFilter] = useState<OrderFilter>("active");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deliveryOtp, setDeliveryOtp] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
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

  async function confirmDelivery() {
    if (!selected || deliveryOtp.length !== 6) return;
    setConfirming(true);
    setConfirmError(null);
    try {
      const updated = await api.confirmDelivery(selected.id, deliveryOtp);
      resource.setData((current) =>
        current?.map((order) =>
          order.id === updated.id ? updated : order
        ) ?? null
      );
      setDeliveryOtp("");
      notify("Delivery verified", {
        detail:
          "Supplier settlement and the verified trade record were created."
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
      <InlineNotice title="Delivery OTP releases settlement" tone="warning">
        Inspect every item first. Entering the OTP confirms delivery and allows
        Wema to settle the simulated supplier.
      </InlineNotice>

      <div className="order-workspace">
        <aside className="order-index">
          <div className="tabs tabs-contained" role="tablist">
            {(["active", "completed", "all"] as OrderFilter[]).map((item) => (
              <button
                type="button"
                key={item}
                role="tab"
                aria-selected={filter === item}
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

            {selected.deliveryOtpAvailable && (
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
                        Confirm and settle
                      </>
                    )}
                  </button>
                  {apiRuntime.previewEnabled && (
                    <button
                      type="button"
                      className="button button-quiet"
                      onClick={() => setDeliveryOtp("482913")}
                    >
                      <Eye size={17} aria-hidden="true" />
                      Use simulated OTP
                    </button>
                  )}
                </div>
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

