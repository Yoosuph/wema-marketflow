import {
  demoCatalogue,
  demoFinance,
  demoMeta,
  demoOperations,
  demoOrders,
  demoOverview,
  demoPocket,
  demoProfile
} from "./demoData";
import type {
  CatalogueResponse,
  CreateOrderPayload,
  FinanceResponse,
  MerchantProfile,
  OperationsDashboard,
  Order,
  Overview,
  Pocket,
  ReleasePocketPayload,
  UpdatePocketSettingsPayload
} from "./types";

const configuredBaseUrl =
  import.meta.env.VITE_API_URL?.trim() || "/api/v1";
const API_BASE_URL = configuredBaseUrl.replace(/\/+$/, "");
const MERCHANT_ID =
  import.meta.env.VITE_MERCHANT_ID?.trim() || "merchant_demo_001";
const API_TOKEN = import.meta.env.VITE_API_TOKEN?.trim();
const PREVIEW_STORAGE_KEY = "marketflow:preview-enabled";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(
    message: string,
    status = 0,
    code = "network_error",
    details: unknown = null
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ApiErrorBody {
  message?: string;
  detail?: string | { message?: string };
  code?: string;
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

const hasWindow = typeof window !== "undefined";
const envPreview = import.meta.env.VITE_ENABLE_PREVIEW === "true";

export const apiRuntime = {
  baseUrl: API_BASE_URL,
  merchantId: MERCHANT_ID,
  get previewEnabled() {
    return (
      envPreview ||
      (hasWindow &&
        window.localStorage.getItem(PREVIEW_STORAGE_KEY) === "true")
    );
  }
};

export function enablePreviewData() {
  if (!hasWindow) return;
  window.localStorage.setItem(PREVIEW_STORAGE_KEY, "true");
  window.location.reload();
}

export function disablePreviewData() {
  if (!hasWindow) return;
  window.localStorage.removeItem(PREVIEW_STORAGE_KEY);
  window.location.reload();
}

function endpoint(path: string) {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

function unwrap<T>(value: unknown): T {
  if (
    value &&
    typeof value === "object" &&
    "data" in value &&
    (value as { data?: unknown }).data !== undefined
  ) {
    return (value as { data: T }).data;
  }
  return value as T;
}

async function request<T>(path: string, options: RequestOptions = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15_000);
  const method = options.method?.toUpperCase() ?? "GET";
  const headers = new Headers(options.headers);

  headers.set("Accept", "application/json");
  headers.set("X-Merchant-ID", MERCHANT_ID);
  if (API_TOKEN) headers.set("Authorization", `Bearer ${API_TOKEN}`);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (method !== "GET" && method !== "HEAD") {
    headers.set("Idempotency-Key", crypto.randomUUID());
  }

  try {
    const response = await fetch(endpoint(path), {
      ...options,
      headers,
      credentials: "include",
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal
    });

    if (!response.ok) {
      let body: ApiErrorBody | null = null;
      try {
        body = (await response.json()) as ApiErrorBody;
      } catch {
        body = null;
      }
      const nestedDetail =
        body?.detail && typeof body.detail === "object"
          ? body.detail.message
          : body?.detail;
      throw new ApiError(
        body?.message ||
          nestedDetail ||
          `MarketFlow request failed (${response.status}).`,
        response.status,
        body?.code || `http_${response.status}`,
        body
      );
    }

    if (response.status === 204) return undefined as T;
    return unwrap<T>(await response.json());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(
        "The service took too long to respond. No money movement was assumed.",
        0,
        "timeout"
      );
    }
    throw new ApiError(
      "MarketFlow could not reach the API. Check the service and try again.",
      0,
      "network_error",
      error
    );
  } finally {
    window.clearTimeout(timeout);
  }
}

const wait = (milliseconds = 420) =>
  new Promise((resolve) => window.setTimeout(resolve, milliseconds));

let previewOrders = structuredClone(demoOrders);
let previewPocket = structuredClone(demoPocket);
let previewFinance = structuredClone(demoFinance);
let previewOperations = structuredClone(demoOperations);

async function preview<T>(factory: () => T, milliseconds?: number) {
  await wait(milliseconds);
  return structuredClone(factory());
}

const previewApi = {
  getProfile: () => preview(() => demoProfile, 260),
  getOverview: () =>
    preview(() => ({
      ...demoOverview,
      activeOrder:
        previewOrders.find((order) =>
          ["FUNDED", "DISPATCHED", "DELIVERED"].includes(order.status)
        ) ?? null,
      pocket: {
        ...demoOverview.pocket,
        balance: previewPocket.balance,
        reserved: previewPocket.reserved,
        available: previewPocket.available
      }
    })),
  getCatalogue: () => preview(() => demoCatalogue),
  getOrders: () => preview(() => previewOrders),
  getOrder: (orderId: string) =>
    preview(() => {
      const order = previewOrders.find((item) => item.id === orderId);
      if (!order) {
        throw new ApiError("Order not found.", 404, "order_not_found");
      }
      return order;
    }),
  createOrder: async (payload: CreateOrderPayload) => {
    await wait(650);
    const selected = payload.items.map((line) => {
      const item = demoCatalogue.items.find(
        (candidate) => candidate.id === line.skuId
      );
      if (!item) {
        throw new ApiError(
          "One catalogue item is no longer available.",
          409,
          "catalogue_changed"
        );
      }
      return {
        skuId: item.id,
        sku: item.sku,
        name: item.name,
        packSize: item.packSize,
        quantity: line.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.unitPrice * line.quantity
      };
    });
    const subtotal = selected.reduce((sum, item) => sum + item.lineTotal, 0);
    const groupSavings = Math.round(subtotal * 0.025);
    const deliveryFee =
      payload.fulfillmentMethod === "cluster_delivery" ? 1_500 : 0;
    const total = subtotal + deliveryFee - groupSavings;
    const supplier =
      demoCatalogue.suppliers.find(
        (item) => item.id === payload.supplierId
      ) ?? demoCatalogue.suppliers[0];
    const pocketAmount = Math.min(total, previewPocket.available);
    const newOrder: Order = {
      id: `order_preview_${Date.now()}`,
      reference: `MF-${String(Date.now()).slice(-6)}`,
      status: pocketAmount >= total ? "FUNDED" : "AWAITING_FUNDING",
      createdAt: new Date().toISOString(),
      expectedAt: aheadFromNow(240),
      supplierId: supplier?.id ?? payload.supplierId,
      supplierName: supplier?.name ?? "Approved supplier",
      deliveryLocation:
        payload.fulfillmentMethod === "cluster_delivery"
          ? "Cluster collection point, Gate 2"
          : "Supplier market pickup",
      items: selected,
      totals: {
        subtotal,
        deliveryFee,
        groupSavings,
        total
      },
      funding: {
        pocketAmount,
        topUpAmount: 0,
        shortfall: Math.max(0, total - pocketAmount)
      },
      timeline: [
        {
          id: crypto.randomUUID(),
          status: "AWAITING_FUNDING",
          label: "Order confirmed",
          detail: "The approved catalogue price is recorded.",
          occurredAt: new Date().toISOString(),
          current: pocketAmount < total
        },
        {
          id: crypto.randomUUID(),
          status: "FUNDED",
          label: "Funds reserved",
          detail:
            pocketAmount >= total
              ? "Funds are reserved until delivery confirmation."
              : "This step completes when the funding shortfall is cleared.",
          occurredAt: pocketAmount >= total ? new Date().toISOString() : null,
          current: pocketAmount >= total
        },
        {
          id: crypto.randomUUID(),
          status: "DISPATCHED",
          label: "Stock dispatched",
          detail: "The supplier shares dispatch evidence.",
          occurredAt: null
        },
        {
          id: crypto.randomUUID(),
          status: "DELIVERED",
          label: "Inspect delivery",
          detail: "Inspect the stock before sharing the delivery OTP.",
          occurredAt: null
        },
        {
          id: crypto.randomUUID(),
          status: "VERIFIED",
          label: "Trade record verified",
          detail: "Settlement and delivery evidence are matched.",
          occurredAt: null
        }
      ],
      deliveryOtpAvailable: false,
      meta: demoMeta
    };
    if (pocketAmount >= total) {
      previewPocket.available -= total;
      previewPocket.reserved += total;
    }
    previewOrders = [newOrder, ...previewOrders];
    return structuredClone(newOrder);
  },
  confirmDelivery: async (orderId: string, otp: string) => {
    await wait(620);
    if (otp !== "482913") {
      throw new ApiError(
        "That delivery code was not accepted. Inspect the goods and try again.",
        422,
        "invalid_delivery_otp"
      );
    }
    const index = previewOrders.findIndex((item) => item.id === orderId);
    if (index < 0) {
      throw new ApiError("Order not found.", 404, "order_not_found");
    }
    const order = previewOrders[index];
    if (!order) {
      throw new ApiError("Order not found.", 404, "order_not_found");
    }
    const updated: Order = {
      ...order,
      status: "VERIFIED",
      deliveryOtpAvailable: false,
      timeline: order.timeline.map((event) => ({
        ...event,
        occurredAt:
          event.occurredAt ??
          (event.status === "DELIVERED" || event.status === "VERIFIED"
            ? new Date().toISOString()
            : event.occurredAt),
        current: event.status === "VERIFIED"
      }))
    };
    previewOrders[index] = updated;
    previewPocket.reserved = Math.max(
      0,
      previewPocket.reserved - updated.totals.total
    );
    previewPocket.balance = Math.max(
      0,
      previewPocket.balance - updated.totals.total
    );
    return structuredClone(updated);
  },
  getPocket: () => preview(() => previewPocket),
  updatePocketSettings: async (payload: UpdatePocketSettingsPayload) => {
    await wait(520);
    previewPocket = {
      ...previewPocket,
      protectedMinimum: payload.protectedMinimum,
      autoReserve: {
        ...previewPocket.autoReserve,
        enabled: payload.autoReserveEnabled,
        percentage: payload.reservePercentage,
        dailyCap: payload.dailyCap
      }
    };
    return structuredClone(previewPocket);
  },
  releasePocket: async (payload: ReleasePocketPayload) => {
    await wait(620);
    if (payload.amount > previewPocket.available) {
      throw new ApiError(
        "The release amount is above your available pocket balance.",
        422,
        "insufficient_available_balance"
      );
    }
    previewPocket.available -= payload.amount;
    previewPocket.balance -= payload.amount;
    return structuredClone(previewPocket);
  },
  getFinance: () => preview(() => previewFinance),
  acceptOffer: async (offerId: string) => {
    await wait(720);
    if (previewFinance.eligibility.offerId !== offerId) {
      throw new ApiError("This offer is no longer available.", 409, "offer_changed");
    }
    previewFinance = {
      ...previewFinance,
      eligibility: {
        ...previewFinance.eligibility,
        status: "ACCEPTED",
        facilityReference: `MF-TOPUP-${String(Date.now()).slice(-5)}`
      }
    };
    return structuredClone(previewFinance.eligibility);
  },
  declineOffer: async (offerId: string) => {
    await wait(480);
    if (previewFinance.eligibility.offerId !== offerId) {
      throw new ApiError("This offer is no longer available.", 409, "offer_changed");
    }
    previewFinance = {
      ...previewFinance,
      eligibility: {
        ...previewFinance.eligibility,
        status: "ELIGIBLE",
        offerId: null,
        proposedPrincipal: 0,
        feeAmount: 0,
        totalRepayment: 0
      }
    };
    return structuredClone(previewFinance.eligibility);
  },
  getOperations: () => preview(() => previewOperations, 560),
  resolveAlert: async (alertId: string) => {
    await wait(520);
    previewOperations = {
      ...previewOperations,
      alerts: previewOperations.alerts.map((alert) =>
        alert.id === alertId
          ? { ...alert, status: "resolved" as const, owner: "Current operator" }
          : alert
      )
    };
    return structuredClone(previewOperations);
  }
};

function aheadFromNow(minutes: number) {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function select<T>(
  liveRequest: () => Promise<T>,
  previewRequest: () => Promise<T>
) {
  return apiRuntime.previewEnabled ? previewRequest() : liveRequest();
}

// Endpoint paths are intentionally centralized in this object. If the backend
// contract changes, views do not need to know.
export const api = {
  getProfile: () =>
    select(
      () => request<MerchantProfile>(`/merchants/${MERCHANT_ID}`),
      previewApi.getProfile
    ),
  getOverview: () =>
    select(
      () => request<Overview>(`/merchants/${MERCHANT_ID}/overview`),
      previewApi.getOverview
    ),
  getCatalogue: () =>
    select(
      () => request<CatalogueResponse>("/catalogue"),
      previewApi.getCatalogue
    ),
  getOrders: () =>
    select(
      () => request<Order[]>(`/merchants/${MERCHANT_ID}/orders`),
      previewApi.getOrders
    ),
  getOrder: (orderId: string) =>
    select(
      () => request<Order>(`/orders/${orderId}`),
      () => previewApi.getOrder(orderId)
    ),
  createOrder: (payload: CreateOrderPayload) =>
    select(
      () =>
        request<Order>("/orders", {
          method: "POST",
          body: { merchantId: MERCHANT_ID, ...payload }
        }),
      () => previewApi.createOrder(payload)
    ),
  confirmDelivery: (orderId: string, otp: string) =>
    select(
      () =>
        request<Order>(`/orders/${orderId}/confirm-delivery`, {
          method: "POST",
          body: { otp }
        }),
      () => previewApi.confirmDelivery(orderId, otp)
    ),
  getPocket: () =>
    select(
      () => request<Pocket>(`/merchants/${MERCHANT_ID}/pocket`),
      previewApi.getPocket
    ),
  updatePocketSettings: (payload: UpdatePocketSettingsPayload) =>
    select(
      () =>
        request<Pocket>(`/merchants/${MERCHANT_ID}/pocket/settings`, {
          method: "PATCH",
          body: payload
        }),
      () => previewApi.updatePocketSettings(payload)
    ),
  releasePocket: (payload: ReleasePocketPayload) =>
    select(
      () =>
        request<Pocket>(`/merchants/${MERCHANT_ID}/pocket/release`, {
          method: "POST",
          body: payload
        }),
      () => previewApi.releasePocket(payload)
    ),
  getFinance: () =>
    select(
      () => request<FinanceResponse>(`/merchants/${MERCHANT_ID}/finance`),
      previewApi.getFinance
    ),
  acceptOffer: (offerId: string) =>
    select(
      () =>
        request<FinanceResponse["eligibility"]>(`/offers/${offerId}/accept`, {
          method: "POST",
          body: { merchantId: MERCHANT_ID }
        }),
      () => previewApi.acceptOffer(offerId)
    ),
  declineOffer: (offerId: string) =>
    select(
      () =>
        request<FinanceResponse["eligibility"]>(`/offers/${offerId}/decline`, {
          method: "POST",
          body: { merchantId: MERCHANT_ID }
        }),
      () => previewApi.declineOffer(offerId)
    ),
  getOperations: () =>
    select(
      () => request<OperationsDashboard>("/operations/dashboard"),
      previewApi.getOperations
    ),
  resolveAlert: (alertId: string) =>
    select(
      () =>
        request<OperationsDashboard>(`/operations/alerts/${alertId}/resolve`, {
          method: "POST"
        }),
      () => previewApi.resolveAlert(alertId)
    )
};

