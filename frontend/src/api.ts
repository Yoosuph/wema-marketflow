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
  ActorRole,
  CatalogueResponse,
  CreateReceiptPayload,
  CreateOrderPayload,
  CreditOffer,
  DemoOtpResponse,
  FinanceResponse,
  FundingIntent,
  FundOrderPayload,
  MerchantProfile,
  OpenBankingComparison,
  OpenBankingConsent,
  OperationsDashboard,
  Order,
  Overview,
  Pocket,
  ReleasePocketPayload,
  ReceiptRecord,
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
const ACTOR_ROLE_STORAGE_KEY = "marketflow:actor-role";
// Render free tier cold-starts often exceed 15s; keep request alive longer.
const REQUEST_TIMEOUT_MS = 90_000;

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
const usesRemoteApi =
  /^https?:\/\//i.test(API_BASE_URL) &&
  !/localhost|127\.0\.0\.1/i.test(API_BASE_URL);

// When built against a remote API, clear a sticky offline preview flag so the
// browser does not keep serving seeded demo data after a prior network failure.
if (hasWindow && usesRemoteApi && !envPreview) {
  window.localStorage.removeItem(PREVIEW_STORAGE_KEY);
}

export const apiRuntime = {
  baseUrl: API_BASE_URL,
  merchantId: MERCHANT_ID,
  get actorRole(): ActorRole {
    if (!hasWindow) return "merchant";
    const stored = window.localStorage.getItem(ACTOR_ROLE_STORAGE_KEY);
    return ["merchant", "agent", "supplier", "wema_ops"].includes(stored ?? "")
      ? (stored as ActorRole)
      : "merchant";
  },
  get previewEnabled() {
    // Remote production builds always prefer the live API unless the build
    // explicitly enables preview mode via VITE_ENABLE_PREVIEW=true.
    if (usesRemoteApi && !envPreview) return false;
    return (
      envPreview ||
      (hasWindow &&
        window.localStorage.getItem(PREVIEW_STORAGE_KEY) === "true")
    );
  }
};

export function enablePreviewData() {
  if (!hasWindow) return;
  // Do not trap remote-API deployments in offline preview.
  if (usesRemoteApi && !envPreview) {
    window.localStorage.removeItem(PREVIEW_STORAGE_KEY);
    window.location.reload();
    return;
  }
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
  const timeout = window.setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );
  const method = options.method?.toUpperCase() ?? "GET";
  const headers = new Headers(options.headers);

  headers.set("Accept", "application/json");
  headers.set("X-Merchant-ID", MERCHANT_ID);
  headers.set("X-Actor-Role", apiRuntime.actorRole);
  if (API_TOKEN) headers.set("Authorization", `Bearer ${API_TOKEN}`);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (method !== "GET" && method !== "HEAD") {
    headers.set("Idempotency-Key", crypto.randomUUID());
  }

  try {
    const response = await fetch(endpoint(path), {
      ...options,
      headers,
      // No cookies are used; omit credentials to avoid brittle CORS edge cases.
      credentials: "omit",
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
const previewReceipts = new Map<string, ReceiptRecord>();
const previewFundingIntents = new Map<string, FundingIntent>();
const emptyPreviewOpenBankingConsent = (): OpenBankingConsent => ({
  id: "obc_preview",
  merchantId: MERCHANT_ID,
  consentType: "EXTERNAL_DATA_READ",
  purpose: "affordability_read_only",
  status: "not_requested",
  version: 0,
  debitAuthority: false,
  grantedAt: null,
  revokedAt: null,
  events: [],
  meta: {
    ...demoMeta,
    source: "optional_future_open_banking_sandbox"
  }
});
let previewOpenBankingConsent = emptyPreviewOpenBankingConsent();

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
    const groupSavings = payload.items.reduce((sum, line) => {
      const item = demoCatalogue.items.find(
        (candidate) => candidate.id === line.skuId
      );
      if (!item) return sum;
      return (
        sum +
        Math.max((item.previousPrice ?? item.unitPrice) - item.unitPrice, 0) *
          line.quantity
      );
    }, 0);
    const deliveryFee =
      payload.fulfillmentMethod === "cluster_delivery" ? 2_500 : 0;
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
  createAgentFundingIntent: async (
    orderId: string,
    payload: { agentId: string; amount: number }
  ) => {
    await wait(520);
    const { order } = requirePreviewOrder(orderId);
    if (order.status !== "AWAITING_FUNDING") {
      throw new ApiError(
        "The order is not waiting for independently posted funds.",
        409,
        "order_not_awaiting_funding"
      );
    }
    if (payload.amount !== order.totals.total) {
      throw new ApiError(
        "The cash intent must match the exact frozen order total.",
        422,
        "funding_intent_amount_mismatch"
      );
    }
    const existing = [...previewFundingIntents.values()].find(
      (intent) => intent.orderId === orderId
    );
    if (existing) return structuredClone(existing);

    const intent: FundingIntent = {
      id: `funding_intent_${crypto.randomUUID()}`,
      reference: `CFI-${String(Date.now()).slice(-8)}`,
      orderId,
      orderReference: order.reference,
      agentId: payload.agentId,
      agentName: "Oyingbo Wema Agent 01",
      amount: payload.amount,
      status: "POSTING_PENDING",
      postingReference: null,
      createdAt: new Date().toISOString(),
      postedAt: null,
      customerMessage:
        "Cash intent recorded. The order is not paid until Wema independently confirms posting.",
      meta: {
        ...demoMeta,
        source: "simulated_agent_cash_intent"
      }
    };
    previewFundingIntents.set(intent.id, intent);
    return structuredClone(intent);
  },
  confirmAgentFundingIntent: async (intentId: string) => {
    await wait(620);
    const intent = previewFundingIntents.get(intentId);
    if (!intent) {
      throw new ApiError(
        "The agent cash intent was not found.",
        404,
        "funding_intent_not_found"
      );
    }
    if (intent.status === "POSTED") return structuredClone(intent);

    advancePreviewOrder(
      intent.orderId,
      "AWAITING_FUNDING",
      "FUNDED",
      "Wema cash posting confirmed",
      "An independent simulated core posting created the exact internal order hold.",
      {
        funding: {
          pocketAmount: 0,
          settlementAmount: intent.amount,
          topUpAmount: 0,
          shortfall: 0
        }
      }
    );
    const postedAt = new Date().toISOString();
    const posted: FundingIntent = {
      ...intent,
      status: "POSTED",
      postingReference: `CORE-CASH-${String(Date.now()).slice(-8)}`,
      postedAt,
      customerMessage:
        "Wema posting confirmed. The exact order amount is now held for supplier settlement after delivery."
    };
    previewFundingIntents.set(intentId, posted);
    return structuredClone(posted);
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
    const { order } = requirePreviewOrder(orderId);
    return advancePreviewOrder(
      orderId,
      "DELIVERED",
      "VERIFIED",
      "Trade record verified",
      "Invoice, settlement and delivery evidence are all present.",
      {
        tradeRecord: {
          id: `trade_preview_${crypto.randomUUID()}`,
          orderId,
          invoiceReference: `INV-${order.reference}`,
          settlementReference: `NIP-DEMO-${order.reference}`,
          deliveryReference: `DLV-${order.reference}`,
          verifiedAt: new Date().toISOString(),
          evidence: ["invoice", "settlement", "delivery"],
          meta: {
            ...demoMeta,
            source: "simulated_trade_record"
          }
        }
      }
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
  getOpenBankingComparison: () =>
    preview((): OpenBankingComparison => {
      const active = previewOpenBankingConsent.status === "active";
      const wemaOnlyLimit = previewFinance.eligibility.limitAmount;
      const obligation = active ? 8_000 : null;
      const afterLimit =
        obligation === null ? null : Math.max(wemaOnlyLimit - obligation, 0);
      return {
        consent: previewOpenBankingConsent,
        comparisonAvailable: active,
        externalDataStatus: active ? "synthetic_available" : "unavailable",
        wemaOnlyLimit,
        syntheticMonthlyExternalDebtObligation: obligation,
        beforeLimit: active ? wemaOnlyLimit : null,
        afterLimit,
        reduction:
          afterLimit === null ? null : Math.max(wemaOnlyLimit - afterLimit, 0),
        reason:
          afterLimit === null
            ? null
            : afterLimit < wemaOnlyLimit
              ? "LIMITED_BY_EXTERNAL_OBLIGATIONS"
              : "EXTERNAL_OBLIGATION_NO_LIMIT_CHANGE",
        debitAuthority: false,
        primaryEligibilityUnchanged: true,
        notice:
          "Optional future Open Banking sandbox comparison using synthetic external obligations. It is not a production connection, payment instruction, repayment mandate or debit authority.",
        meta: {
          ...demoMeta,
          source: "optional_future_open_banking_sandbox"
        }
      };
    }, 480),
  grantOpenBankingConsent: async () => {
    await wait(620);
    if (previewOpenBankingConsent.status === "revoked") {
      throw new ApiError(
        "The prior consent was revoked. A new versioned consent flow is required.",
        409,
        "open_banking_consent_revoked"
      );
    }
    if (previewOpenBankingConsent.status !== "active") {
      const occurredAt = new Date().toISOString();
      const evidenceReference = `DEMO-OB-${crypto.randomUUID()}`;
      previewOpenBankingConsent = {
        ...previewOpenBankingConsent,
        status: "active",
        version: previewOpenBankingConsent.version + 1,
        grantedAt: occurredAt,
        events: [
          ...previewOpenBankingConsent.events,
          {
            id: crypto.randomUUID(),
            eventType: "EXTERNAL_DATA_READ_GRANTED",
            previousStatus: "not_requested",
            newStatus: "active",
            purpose: "affordability_read_only",
            idempotencyKey: crypto.randomUUID(),
            evidenceReference,
            reason: null,
            occurredAt
          }
        ]
      };
    }
    return structuredClone(previewOpenBankingConsent);
  },
  revokeOpenBankingConsent: async () => {
    await wait(520);
    if (previewOpenBankingConsent.status !== "active") {
      throw new ApiError(
        "No active read-only consent is available to revoke.",
        409,
        "open_banking_consent_not_active"
      );
    }
    const occurredAt = new Date().toISOString();
    previewOpenBankingConsent = {
      ...previewOpenBankingConsent,
      status: "revoked",
      version: previewOpenBankingConsent.version + 1,
      revokedAt: occurredAt,
      events: [
        ...previewOpenBankingConsent.events,
        {
          id: crypto.randomUUID(),
          eventType: "EXTERNAL_DATA_READ_REVOKED",
          previousStatus: "active",
          newStatus: "revoked",
          purpose: "affordability_read_only",
          idempotencyKey: crypto.randomUUID(),
          evidenceReference: null,
          reason: "Merchant withdrew synthetic read consent",
          occurredAt
        }
      ]
    };
    return structuredClone(previewOpenBankingConsent);
  },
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
        offerOrderId: orderId,
        orderTotal,
        pocketContribution,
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
      orderTotal,
      pocketContribution,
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
        facilityReference: `MF-TOPUP-${String(Date.now()).slice(-5)}`,
        repaymentMandateStatus: "active",
        repaymentMandateReference: `DEMO-MANDATE-${crypto.randomUUID()}`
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
  postReceipt: async (payload: CreateReceiptPayload) => {
    await wait(560);
    const qualifying =
      payload.source === "wema_settlement" && payload.businessPurpose;
    const active = ["ACTIVE", "PAST_DUE"].includes(
      previewFinance.eligibility.status
    );
    const repayment = qualifying && active
      ? Math.min(
          Math.floor(
            (payload.amount *
              previewFinance.eligibility.receiptRepaymentPercentage) /
              100
          ),
          Math.max(
            previewFinance.eligibility.totalRepayment -
              previewFinance.repayments.reduce(
                (sum, item) => sum + item.amount,
                0
              ),
            0
          )
        )
      : 0;
    const reserve = qualifying ? Math.floor(payload.amount * 0.03) : 0;
    const now = new Date().toISOString();
    const receipt: ReceiptRecord = {
      id: `receipt_preview_${Date.now()}`,
      reference: `RCPT-${String(Date.now()).slice(-8)}`,
      merchantId: apiRuntime.merchantId,
      externalReference: payload.externalReference,
      amount: payload.amount,
      source: payload.source,
      businessPurpose: payload.businessPurpose,
      qualifying,
      status: "posted",
      allocation: {
        repayment,
        reserve,
        settlementNet: payload.amount - repayment - reserve
      },
      facilityReference: active
        ? previewFinance.eligibility.facilityReference
        : null,
      postedAt: now,
      reversedAt: null,
      reversalReason: null,
      meta: demoMeta
    };
    previewReceipts.set(receipt.id, receipt);
    previewFinance = {
      ...previewFinance,
      eligibility: {
        ...previewFinance.eligibility,
        status:
          active &&
          repayment > 0 &&
          repayment >=
            Math.max(
              previewFinance.eligibility.totalRepayment -
                previewFinance.repayments.reduce(
                  (sum, item) => sum + item.amount,
                  0
                ),
              0
            )
            ? "REPAID"
            : previewFinance.eligibility.status
      },
      transactions: [
        {
          id: `${receipt.id}_deposit`,
          reference: receipt.reference,
          type: "DEPOSIT",
          direction: "credit",
          amount: payload.amount,
          description: qualifying
            ? "Qualifying Wema business receipt (simulated)"
            : "Protected non-business receipt (simulated)",
          channel: `simulated_${payload.source}`,
          status: "posted",
          occurredAt: now
        },
        ...previewFinance.transactions
      ],
      repayments:
        repayment > 0
          ? [
              {
                id: `${receipt.id}_repayment`,
                reference: `RPY-${String(Date.now()).slice(-6)}`,
                facilityReference:
                  previewFinance.eligibility.facilityReference ??
                  "FAC-DEMO-PREVIEW",
                amount: repayment,
                principalAmount: repayment,
                feeAmount: 0,
                source: "Qualifying business receipt",
                status: "posted",
                occurredAt: now
              },
              ...previewFinance.repayments
            ]
          : previewFinance.repayments
    };
    return structuredClone(receipt);
  },
  reverseReceipt: async (receiptId: string) => {
    await wait(520);
    const original = previewReceipts.get(receiptId);
    if (!original) {
      throw new ApiError(
        "Only a receipt posted in this preview session can be reversed.",
        404,
        "receipt_not_found"
      );
    }
    if (original.status === "reversed") return structuredClone(original);
    const reversed: ReceiptRecord = {
      ...original,
      status: "reversed",
      reversedAt: new Date().toISOString(),
      reversalReason: "Demonstration upstream payment reversal"
    };
    previewReceipts.set(receiptId, reversed);
    previewFinance = {
      ...previewFinance,
      eligibility: {
        ...previewFinance.eligibility,
        status:
          previewFinance.eligibility.status === "REPAID"
            ? "ACTIVE"
            : previewFinance.eligibility.status
      },
      transactions: [
        {
          id: `${receiptId}_reversal`,
          reference: `REV-${original.reference}`,
          type: "REVERSAL",
          direction: "debit",
          amount: original.amount,
          description: `Exact reversal of ${original.reference}`,
          channel: "simulated_wema_core_reversal",
          status: "posted",
          occurredAt: reversed.reversedAt ?? new Date().toISOString()
        },
        ...previewFinance.transactions
      ]
    };
    return structuredClone(reversed);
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
  },
  resetDemo: async () => {
    await wait(350);
    previewOrders = structuredClone(demoOrders);
    previewPocket = structuredClone(demoPocket);
    previewFinance = structuredClone(demoFinance);
    previewOperations = structuredClone(demoOperations);
    previewOpenBankingConsent = emptyPreviewOpenBankingConsent();
    previewReceipts.clear();
    previewFundingIntents.clear();
    return {
      status: "reset" as const,
      message: "Preview data was restored."
    };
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
  createAgentFundingIntent: (
    orderId: string,
    payload: { agentId: string; amount: number }
  ) =>
    select(
      () =>
        request<FundingIntent>(`/orders/${orderId}/funding-intents`, {
          method: "POST",
          body: payload
        }),
      () => previewApi.createAgentFundingIntent(orderId, payload)
    ),
  confirmAgentFundingIntent: (intentId: string) =>
    select(
      () =>
        request<FundingIntent>(
          `/funding-intents/${intentId}/confirm-posting`,
          { method: "POST", body: {} }
        ),
      () => previewApi.confirmAgentFundingIntent(intentId)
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
  getOpenBankingComparison: () =>
    select(
      () =>
        request<OpenBankingComparison>(
          `/merchants/${MERCHANT_ID}/open-banking`
        ),
      previewApi.getOpenBankingComparison
    ),
  grantOpenBankingConsent: () =>
    select(
      () =>
        request<OpenBankingConsent>(
          `/merchants/${MERCHANT_ID}/open-banking/consent`,
          {
            method: "POST",
            body: {
              purpose: "affordability_read_only",
              acceptConsent: true,
              authorizationReference: `DEMO-OB-${crypto.randomUUID()}`
            }
          }
        ),
      previewApi.grantOpenBankingConsent
    ),
  revokeOpenBankingConsent: () =>
    select(
      () =>
        request<OpenBankingConsent>(
          `/merchants/${MERCHANT_ID}/open-banking/consent/revoke`,
          {
            method: "POST",
            body: {
              reason: "Merchant withdrew synthetic read consent"
            }
          }
        ),
      previewApi.revokeOpenBankingConsent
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
  postReceipt: (payload: CreateReceiptPayload) =>
    select(
      () =>
        request<ReceiptRecord>("/receipts", {
          method: "POST",
          body: { merchantId: MERCHANT_ID, ...payload }
        }),
      () => previewApi.postReceipt(payload)
    ),
  reverseReceipt: (receiptId: string) =>
    select(
      () =>
        request<ReceiptRecord>(`/receipts/${receiptId}/reverse`, {
          method: "POST",
          body: { reason: "Demonstration upstream payment reversal" }
        }),
      () => previewApi.reverseReceipt(receiptId)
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
    ),
  resetDemo: () =>
    select(
      () =>
        request<{ status: "reset"; message: string }>("/demo/reset", {
          method: "POST",
          body: {}
        }),
      previewApi.resetDemo
    )
};
