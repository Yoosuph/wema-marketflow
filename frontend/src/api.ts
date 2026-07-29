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
  CreditOffer,
  DemoOtpResponse,
  FinanceResponse,
  FundOrderPayload,
  MerchantProfile,
  OperationsDashboard,
  Order,
  Overview,
  Pocket,
  ReleasePocketPayload,
  TradeRecord,
  UpdatePocketSettingsPayload
} from "./types";

const configuredBaseUrl =
  import.meta.env.VITE_API_URL?.trim() || "/api/v1";
const API_BASE_URL = configuredBaseUrl.replace(/\/+$/, "");
const MERCHANT_ID =
  import.meta.env.VITE_MERCHANT_ID?.trim() || "mer_amara";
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
        typeof body?.detail === "string"
          ? body.detail
          : body?.detail?.message;
      const errorMessage =
        typeof body?.message === "string"
          ? body.message
          : typeof nestedDetail === "string"
            ? nestedDetail
            : `MarketFlow request failed (${response.status}).`;
      throw new ApiError(
        errorMessage,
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

function requirePreviewOrder(orderId: string) {
  const index = previewOrders.findIndex((item) => item.id === orderId);
  const order = previewOrders[index];
  if (index < 0 || !order) {
    throw new ApiError("Order not found.", 404, "order_not_found");
  }
  return { index, order };
}

function advancePreviewOrder(
  orderId: string,
  expected: Order["status"],
  status: Order["status"],
  label: string,
  detail: string,
  updates: Partial<Order> = {}
) {
  const { index, order } = requirePreviewOrder(orderId);
  if (order.status !== expected) {
    throw new ApiError(
      `Order must be ${expected.toLowerCase().replaceAll("_", " ")} first.`,
      409,
      "invalid_state_transition"
    );
  }

  const occurredAt = new Date().toISOString();
  const hasTargetEvent = order.timeline.some((event) => event.status === status);
  const timeline = order.timeline.map((event) => ({
    ...event,
    occurredAt: event.status === status ? occurredAt : event.occurredAt,
    current: event.status === status
  }));
  if (!hasTargetEvent) {
    timeline.push({
      id: crypto.randomUUID(),
      status,
      label,
      detail,
      occurredAt,
      current: true
    });
  }

  const updated: Order = {
    ...order,
    ...updates,
    status,
    timeline
  };
  previewOrders[index] = updated;
  return structuredClone(updated);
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
    const newOrder: Order = {
      id: `order_preview_${Date.now()}`,
      reference: `MF-${String(Date.now()).slice(-6)}`,
      status: "DRAFT",
      createdAt: new Date().toISOString(),
      expectedAt: null,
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
        pocketAmount: 0,
        settlementAmount: 0,
        topUpAmount: 0,
        shortfall: total
      },
      timeline: [
        {
          id: crypto.randomUUID(),
          status: "DRAFT",
          label: "Order drafted",
          detail: "The selected catalogue stock is ready for review.",
          occurredAt: new Date().toISOString(),
          current: true
        },
        {
          id: crypto.randomUUID(),
          status: "AWAITING_FUNDING",
          label: "Invoice attached",
          detail: "Submit to freeze the approved catalogue price.",
          occurredAt: null
        },
        {
          id: crypto.randomUUID(),
          status: "FUNDED",
          label: "Funds reserved",
          detail: "This step completes when the exact order total is held.",
          occurredAt: null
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
    previewOrders = [newOrder, ...previewOrders];
    return structuredClone(newOrder);
  },
  submitOrder: async (orderId: string) => {
    await wait(420);
    return advancePreviewOrder(
      orderId,
      "DRAFT",
      "AWAITING_FUNDING",
      "Invoice attached",
      "A simulated supplier invoice is attached and immutable."
    );
  },
  fundOrder: async (orderId: string, payload: FundOrderPayload) => {
    await wait(560);
    const { order } = requirePreviewOrder(orderId);
    const requested = payload.pocketAmount + payload.settlementAmount;
    if (requested !== order.totals.total) {
      throw new ApiError(
        "Pocket and settlement amounts must equal the exact order total.",
        422,
        "funding_total_mismatch"
      );
    }
    const usesPocket = payload.fundingSource === "pocket";
    if (
      (usesPocket && payload.settlementAmount !== 0) ||
      (!usesPocket && payload.pocketAmount !== 0)
    ) {
      throw new ApiError(
        "The selected source must fund the full order.",
        422,
        "funding_source_mismatch"
      );
    }
    if (usesPocket && payload.pocketAmount > previewPocket.available) {
      throw new ApiError(
        "Available restock-pocket funds are insufficient.",
        409,
        "insufficient_pocket_balance"
      );
    }
    if (usesPocket) {
      previewPocket.balance -= payload.pocketAmount;
      previewPocket.available -= payload.pocketAmount;
    }
    return advancePreviewOrder(
      orderId,
      "AWAITING_FUNDING",
      "FUNDED",
      "Funds held",
      "Exact order funds were moved into an internal simulated hold.",
      {
        funding: {
          pocketAmount: payload.pocketAmount,
          settlementAmount: payload.settlementAmount,
          topUpAmount: 0,
          shortfall: 0
        }
      }
    );
  },
  dispatchOrder: async (orderId: string) => {
    await wait(520);
    return advancePreviewOrder(
      orderId,
      "FUNDED",
      "DISPATCHED",
      "Order dispatched",
      "The simulated supplier facility marked the order dispatched.",
      {
        expectedAt: aheadFromNow(1_440),
        deliveryOtpAvailable: true
      }
    );
  },
  getDemoDeliveryOtp: async (orderId: string): Promise<DemoOtpResponse> => {
    await wait(300);
    const { order } = requirePreviewOrder(orderId);
    if (order.status !== "DISPATCHED") {
      throw new ApiError(
        "A demo OTP is available only for a dispatched order.",
        409,
        "delivery_otp_not_available"
      );
    }
    return structuredClone({
      orderId,
      deliveryOtp: "482913",
      expiresWhenOrderLeavesStatus: "DISPATCHED",
      warning: "Demo-only code; no live SMS or delivery service is connected.",
      meta: demoMeta
    });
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
    return advancePreviewOrder(
      orderId,
      "DISPATCHED",
      "DELIVERED",
      "Delivery confirmed",
      "Merchant confirmation matched the simulated delivery OTP.",
      { deliveryOtpAvailable: false }
    );
  },
  verifyOrder: async (orderId: string) => {
    await wait(620);
    return advancePreviewOrder(
      orderId,
      "DELIVERED",
      "VERIFIED",
      "Trade record verified",
      "Invoice, settlement and delivery evidence are all present."
    );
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
  prepareTopUp: async (
    orderId: string,
    orderTotal: number
  ): Promise<CreditOffer> => {
    await wait(620);
    const { order } = requirePreviewOrder(orderId);
    if (order.status !== "AWAITING_FUNDING") {
      throw new ApiError(
        "A top-up offer can only be prepared for an order awaiting funding.",
        409,
        "order_not_awaiting_funding"
      );
    }
    const principal = Math.min(
      previewFinance.eligibility.limitAmount,
      orderTotal
    );
    const pocketContribution = orderTotal - principal;
    if (principal <= 0) {
      throw new ApiError(
        "The deterministic eligibility rules did not produce a top-up limit.",
        409,
        "merchant_not_eligible"
      );
    }
    if (pocketContribution > previewPocket.available) {
      throw new ApiError(
        "The restock pocket cannot cover the required contribution.",
        409,
        "insufficient_pocket_balance"
      );
    }
    const offerId = `offer_preview_${Date.now()}`;
    const fee = Math.round(principal * 0.025);
    const validUntil = aheadFromNow(2_880);
    previewFinance = {
      ...previewFinance,
      eligibility: {
        ...previewFinance.eligibility,
        status: "OFFERED",
        offerId,
        proposedPrincipal: principal,
        feeAmount: fee,
        totalRepayment: principal + fee,
        validUntil
      }
    };
    return structuredClone({
      id: offerId,
      reference: `OFR-${String(Date.now()).slice(-8)}`,
      facilityReference: null,
      merchantId: apiRuntime.merchantId,
      orderId,
      supplierId: order.supplierId,
      supplierName: order.supplierName,
      status: "OFFERED",
      principal,
      fee,
      totalRepayment: principal + fee,
      outstanding: principal + fee,
      receiptRepaymentPercentage: 8,
      maximumTermDays: 30,
      validUntil,
      acceptedAt: null,
      supplierPaidAt: null,
      feeRatePercent: 2.5,
      effectiveAnnualRatePercent: 30.42,
      pricingBasis:
        "Demo simple annualized rate from a 2.5% fixed fee over 30 days.",
      lateTreatment:
        "No automatic demo late fee; a past-due state requires human review.",
      earlyRepaymentTreatment:
        "Early repayment is permitted without a demo penalty.",
      complaintRoute: "Demo route: MarketFlow support in ALAT Help.",
      supplierPayment: null,
      meta: demoMeta
    });
  },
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
    return structuredClone(previewFinance);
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
      async () => {
        const response = await request<{ items: Order[] }>(
          `/orders?merchantId=${encodeURIComponent(MERCHANT_ID)}`
        );
        return response.items;
      },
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
  submitOrder: (orderId: string) =>
    select(
      () =>
        request<Order>(`/orders/${orderId}/submit`, {
          method: "POST"
        }),
      () => previewApi.submitOrder(orderId)
    ),
  fundOrder: (orderId: string, payload: FundOrderPayload) =>
    select(
      () =>
        request<Order>(`/orders/${orderId}/fund`, {
          method: "POST",
          body: payload
        }),
      () => previewApi.fundOrder(orderId, payload)
    ),
  dispatchOrder: (orderId: string) =>
    select(
      () =>
        request<Order>(`/orders/${orderId}/dispatch`, {
          method: "POST",
          body: {}
        }),
      () => previewApi.dispatchOrder(orderId)
    ),
  getDemoDeliveryOtp: (orderId: string) =>
    select(
      () =>
        request<DemoOtpResponse>(
          `/orders/${orderId}/demo-delivery-otp`
        ),
      () => previewApi.getDemoDeliveryOtp(orderId)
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
  verifyOrder: (orderId: string) =>
    select(
      async () => {
        await request<TradeRecord>(`/orders/${orderId}/verify`, {
          method: "POST"
        });
        return request<Order>(`/orders/${orderId}`);
      },
      () => previewApi.verifyOrder(orderId)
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
          method: "PUT",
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
  prepareTopUp: (orderId: string, orderTotal: number) =>
    select(
      async () => {
        const finance = await request<FinanceResponse>(
          `/merchants/${MERCHANT_ID}/finance`
        );
        const principal = Math.min(
          finance.eligibility.limitAmount,
          orderTotal
        );
        if (
          finance.eligibility.status !== "ELIGIBLE" ||
          principal <= 0
        ) {
          throw new ApiError(
            "This merchant does not currently meet the disclosed top-up rules.",
            409,
            "merchant_not_eligible"
          );
        }
        return request<CreditOffer>(
          `/orders/${orderId}/credit-offers`,
          {
            method: "POST",
            body: {
              requestedPrincipal: principal,
              pocketContribution: orderTotal - principal
            }
          }
        );
      },
      () => previewApi.prepareTopUp(orderId, orderTotal)
    ),
  acceptOffer: (offerId: string) =>
    select(
      async () => {
        await request<CreditOffer>(`/credit-offers/${offerId}/accept`, {
          method: "POST",
          body: {
            acceptTerms: true,
            authorizationReference: `DEMO-MANDATE-${crypto.randomUUID()}`
          }
        });
        return request<FinanceResponse>(
          `/merchants/${MERCHANT_ID}/finance`
        );
      },
      () => previewApi.acceptOffer(offerId)
    ),
  declineOffer: (offerId: string) =>
    select(
      () =>
        request<FinanceResponse["eligibility"]>(
          `/offers/${offerId}/decline`,
          {
            method: "POST",
            body: { merchantId: MERCHANT_ID }
          }
        ),
      () => previewApi.declineOffer(offerId)
    ),
  getOperations: () =>
    select(
      () => request<OperationsDashboard>("/operations/summary"),
      previewApi.getOperations
    ),
  resolveAlert: (alertId: string) =>
    select(
      () =>
        request<OperationsDashboard>(
          `/operations/alerts/${alertId}/resolve`,
          { method: "POST" }
        ),
      () => previewApi.resolveAlert(alertId)
    )
};
