import {
  Check,
  ChevronDown,
  Minus,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Truck
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../App";
import { api, apiRuntime, enablePreviewData } from "../api";
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  PageSkeleton,
  SectionHeading,
  SimulationTag,
  Spinner,
  StockStatusBadge,
  formatMoney,
  formatRelative
} from "../components/ui";
import { useResource } from "../hooks";
import type { CatalogueItem } from "../types";

type QuantityMap = Record<string, number>;

export function CatalogueView() {
  const { navigate, notify } = useApp();
  const resource = useResource(api.getCatalogue, []);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [quantities, setQuantities] = useState<QuantityMap>({});
  const [fulfillment, setFulfillment] = useState<
    "market_pickup" | "cluster_delivery"
  >("cluster_delivery");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [builderInView, setBuilderInView] = useState(false);
  const builderRef = useRef<HTMLElement>(null);

  const items = resource.data?.items ?? [];
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCategory =
        category === "All" || item.category === category;
      const matchesQuery =
        !term ||
        [item.name, item.sku, item.packSize, item.category].some((value) =>
          value.toLowerCase().includes(term)
        );
      return matchesCategory && matchesQuery;
    });
  }, [category, items, query]);

  const selectedItems = useMemo(
    () =>
      items
        .filter((item) => (quantities[item.id] ?? 0) > 0)
        .map((item) => ({ item, quantity: quantities[item.id] ?? 0 })),
    [items, quantities]
  );
  const activeSupplierId = selectedItems[0]?.item.supplierId ?? null;
  const subtotal = selectedItems.reduce(
    (sum, selection) =>
      sum + selection.item.unitPrice * selection.quantity,
    0
  );
  const estimatedSavings = selectedItems.reduce(
    (sum, selection) =>
      sum +
      Math.max(
        (selection.item.previousPrice ?? selection.item.unitPrice) -
          selection.item.unitPrice,
        0
      ) *
        selection.quantity,
    0
  );
  const deliveryFee =
    fulfillment === "cluster_delivery" && subtotal > 0 ? 2_500 : 0;
  const total = subtotal + deliveryFee - estimatedSavings;
  const selectedPackCount = selectedItems.reduce(
    (sum, selection) => sum + selection.quantity,
    0
  );

  useEffect(() => {
    const builder = builderRef.current;
    if (!builder || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(
      ([entry]) => setBuilderInView(entry.isIntersecting),
      { threshold: 0.2 }
    );
    observer.observe(builder);
    return () => observer.disconnect();
  }, [resource.data]);

  function reviewOrder() {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    builderRef.current?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "start"
    });
    window.setTimeout(
      () => builderRef.current?.focus({ preventScroll: true }),
      reducedMotion ? 0 : 250
    );
  }

  function updateQuantity(item: CatalogueItem, next: number) {
    const bounded = Math.min(
      item.maximumQuantity,
      Math.max(0, next)
    );
    setQuantities((current) => ({
      ...current,
      [item.id]: bounded
    }));
  }

  async function submitOrder() {
    if (!selectedItems.length || !activeSupplierId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const order = await api.createOrder({
        supplierId: activeSupplierId,
        items: selectedItems.map(({ item, quantity }) => ({
          skuId: item.id,
          quantity
        })),
        fulfillmentMethod: fulfillment
      });
      notify("Restock order created", {
        detail: `${order.reference} is now ${order.status
          .toLowerCase()
          .replaceAll("_", " ")}.`
      });
      navigate("orders");
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "The order could not be created."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (resource.loading) return <PageSkeleton rows={7} />;
  if (resource.error || !resource.data) {
    return (
      <ErrorState
        title="Catalogue could not load"
        error={resource.error ?? new Error("Catalogue data is unavailable.")}
        onRetry={() => void resource.reload()}
        onPreview={
          apiRuntime.previewEnabled ? undefined : enablePreviewData
        }
      />
    );
  }

  return (
    <div className="page-stack">
      <InlineNotice title="Approved demo catalogue" tone="info">
        Products, prices and the approved supplier shown here are simulated. This
        workflow records stock and settlement only; it holds no patient,
        prescription or clinical data.
      </InlineNotice>

      <div className="catalogue-layout">
        <section className="catalogue-workspace">
          <SectionHeading
            title="Essential-health stock"
            description={`Updated ${formatRelative(
              resource.data.updatedAt
            )}. Prices remain subject to the displayed validity window.`}
            action={
              <SimulationTag
                mode={resource.data.meta.mode}
                source={resource.data.meta.source}
              />
            }
          />

          <div className="catalogue-toolbar">
            <label className="search-field">
              <Search size={18} aria-hidden="true" />
              <span className="sr-only">Search approved catalogue</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search item, pack size or SKU"
              />
            </label>
            <label className="select-field">
              <span className="sr-only">Filter by category</span>
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {resource.data.categories.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
              <ChevronDown size={17} aria-hidden="true" />
            </label>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No approved stock matches"
              description="Change the search or category filter. Products outside the approved catalogue cannot be ordered here."
              icon={Search}
              action={
                <button
                  className="button button-secondary"
                  onClick={() => {
                    setQuery("");
                    setCategory("All");
                  }}
                >
                  Clear filters
                </button>
              }
            />
          ) : (
            <div className="product-grid">
              {filtered.map((item) => {
                const quantity = quantities[item.id] ?? 0;
                const supplierConflict =
                  activeSupplierId !== null &&
                  activeSupplierId !== item.supplierId;
                const unavailable =
                  item.stockStatus === "out_of_stock" || supplierConflict;
                return (
                  <article
                    className={`product-card ${
                      quantity > 0 ? "selected" : ""
                    }`}
                    key={item.id}
                  >
                    <div className="product-visual" aria-hidden="true">
                      <Package />
                      <span>{item.sku}</span>
                    </div>
                    <div className="product-content">
                      <div className="product-meta">
                        <span>{item.category}</span>
                        <StockStatusBadge status={item.stockStatus} />
                      </div>
                      <h3>{item.name}</h3>
                      <p>{item.packSize}</p>
                      <div className="product-supplier">
                        <ShieldCheck size={15} aria-hidden="true" />
                        <span>{item.supplierName}</span>
                      </div>
                      <div className="product-price">
                        <div>
                          <strong>{formatMoney(item.unitPrice)}</strong>
                          {item.previousPrice && (
                            <span>{formatMoney(item.previousPrice)}</span>
                          )}
                        </div>
                        <small>
                          Price valid {formatRelative(item.priceValidUntil)}
                        </small>
                      </div>
                    </div>
                    <div className="quantity-control">
                      {quantity === 0 ? (
                        <button
                          type="button"
                          className="button button-secondary button-full"
                          onClick={() =>
                            updateQuantity(item, item.minimumQuantity)
                          }
                          disabled={unavailable}
                        >
                          <Plus size={17} aria-hidden="true" />
                          {supplierConflict
                            ? "Different supplier"
                            : item.stockStatus === "out_of_stock"
                              ? "Unavailable"
                              : "Add to order"}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => updateQuantity(item, quantity - 1)}
                            aria-label={`Remove one ${item.name}`}
                            title="Decrease quantity"
                          >
                            <Minus size={18} aria-hidden="true" />
                          </button>
                          <span aria-live="polite">
                            <strong>{quantity}</strong>
                            <small>packs</small>
                          </span>
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => updateQuantity(item, quantity + 1)}
                            disabled={quantity >= item.maximumQuantity}
                            aria-label={`Add one ${item.name}`}
                            title="Increase quantity"
                          >
                            <Plus size={18} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside
          className="order-builder"
          aria-label="Restock order summary"
          id="restock-order-summary"
          ref={builderRef}
          tabIndex={-1}
        >
          <div className="order-builder-title">
            <ShoppingBasket size={20} aria-hidden="true" />
            <div>
              <h2>Order summary</h2>
              <span>
                {selectedItems.length}{" "}
                {selectedItems.length === 1 ? "item" : "items"} selected
              </span>
            </div>
          </div>

          {selectedItems.length === 0 ? (
            <div className="order-builder-empty">
              <Package aria-hidden="true" />
              <p>Select stock to see the order total.</p>
            </div>
          ) : (
            <div className="order-lines">
              {selectedItems.map(({ item, quantity }) => (
                <div className="order-line" key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <span>
                      {quantity} × {formatMoney(item.unitPrice)}
                    </span>
                  </div>
                  <strong>{formatMoney(item.unitPrice * quantity)}</strong>
                </div>
              ))}
            </div>
          )}

          <fieldset className="segmented-field">
            <legend>Fulfilment</legend>
            <label
              className={
                fulfillment === "cluster_delivery" ? "selected" : ""
              }
            >
              <input
                type="radio"
                name="fulfillment"
                value="cluster_delivery"
                checked={fulfillment === "cluster_delivery"}
                onChange={() => setFulfillment("cluster_delivery")}
              />
              <Truck size={17} aria-hidden="true" />
              Cluster delivery
            </label>
            <label
              className={fulfillment === "market_pickup" ? "selected" : ""}
            >
              <input
                type="radio"
                name="fulfillment"
                value="market_pickup"
                checked={fulfillment === "market_pickup"}
                onChange={() => setFulfillment("market_pickup")}
              />
              <Package size={17} aria-hidden="true" />
              Facility pickup
            </label>
          </fieldset>

          <dl className="order-totals">
            <div>
              <dt>Stock subtotal</dt>
              <dd>{formatMoney(subtotal)}</dd>
            </div>
            <div>
              <dt>Cluster delivery</dt>
              <dd>{formatMoney(deliveryFee)}</dd>
            </div>
            <div className="savings-row">
              <dt>Recorded catalogue saving</dt>
              <dd>-{formatMoney(estimatedSavings)}</dd>
            </div>
            <div className="total-row">
              <dt>Estimated total</dt>
              <dd>{formatMoney(total)}</dd>
            </div>
          </dl>

          {submitError && (
            <div className="form-error" role="alert">
              {submitError}
            </div>
          )}

          <p className="fine-print">
            This creates a draft only. In Orders, confirm the price and choose
            how to fund it. The simulated supplier is settled only after
            delivery verification. Any saving shown is the exact difference
            from the seeded prior catalogue price, not a promised rate.
          </p>
          <button
            type="button"
            className="button button-primary button-full"
            onClick={() => void submitOrder()}
            disabled={selectedItems.length === 0 || submitting}
          >
            {submitting ? (
              <Spinner label="Creating order" />
            ) : (
              <>
                <Check size={18} aria-hidden="true" />
                Create draft order
              </>
            )}
          </button>
        </aside>
      </div>

      {selectedItems.length > 0 && !builderInView && (
        <div
          className="catalogue-mobile-dock"
          aria-live="polite"
          aria-label={`${selectedPackCount} packs selected, ${formatMoney(
            total
          )} estimated total`}
        >
          <div>
            <span>
              {selectedPackCount}{" "}
              {selectedPackCount === 1 ? "pack" : "packs"} selected
            </span>
            <strong>{formatMoney(total)}</strong>
          </div>
          <button
            type="button"
            className="button"
            onClick={reviewOrder}
            aria-controls="restock-order-summary"
          >
            <ShoppingBasket size={17} aria-hidden="true" />
            Review order
          </button>
        </div>
      )}
    </div>
  );
}
