export type IntegrationMode = "simulated" | "live";

export type ActorRole = "merchant" | "agent" | "supplier" | "wema_ops";

export interface DemoMetadata {
  mode: IntegrationMode;
  productionConnection: boolean;
  generatedAt: string;
  source?: string;
}

export interface MerchantProfile {
  id: string;
  firstName: string;
  businessName: string;
  businessType: string;
  marketName: string;
  stallLabel: string;
  phoneMasked: string;
  licenceStatus?: "verified" | "review" | "expired";
  licenceReferenceMasked?: string;
  channelPartner?: string;
  kycTier: 1 | 2 | 3;
  kycStatus: "verified" | "review" | "action_required";
  language: string;
  lastLoginAt: string;
  meta: DemoMetadata;
}

export type OrderStatus =
  | "DRAFT"
  | "AWAITING_FUNDING"
  | "FUNDED"
  | "DISPATCHED"
  | "DELIVERED"
  | "VERIFIED"
  | "REFUND_PENDING"
  | "CANCELLED"
  | "DISPUTED"
  | "RESOLVED";

export interface MoneyBreakdown {
  subtotal: number;
  deliveryFee: number;
  groupSavings: number;
  total: number;
}

export interface OrderLine {
  skuId: string;
  sku: string;
  name: string;
  packSize: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface TimelineEvent {
  id: string;
  status: OrderStatus;
  label: string;
  detail: string;
  occurredAt: string | null;
  current?: boolean;
}

export interface Order {
  id: string;
  reference: string;
  status: OrderStatus;
  createdAt: string;
  expectedAt: string | null;
  supplierId: string;
  supplierName: string;
  deliveryLocation: string;
  items: OrderLine[];
  totals: MoneyBreakdown;
  funding: {
    pocketAmount: number;
    settlementAmount?: number;
    topUpAmount: number;
    shortfall: number;
  };
  timeline: TimelineEvent[];
  deliveryOtpAvailable: boolean;
  tradeRecord?: TradeRecord | null;
  meta: DemoMetadata;
}

export interface Overview {
  pocket: {
    balance: number;
    reserved: number;
    available: number;
    targetAmount: number;
    targetLabel: string;
  };
  activeOrder: Order | null;
  eligibility: {
    status: "NOT_ELIGIBLE" | "ELIGIBLE" | "OFFERED" | "ACTIVE";
    availableAmount: number;
    completedCycles: number;
    requiredCycles: number;
  };
  monthlyStats: {
    totalDeposited: number;
    restockSpend: number;
    groupSavings: number;
    completedOrders: number;
  };
  recentActivity: Transaction[];
  meta: DemoMetadata;
}

export type StockStatus = "in_stock" | "low_stock" | "out_of_stock";

export interface CatalogueItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  packSize: string;
  unitPrice: number;
  previousPrice: number | null;
  minimumQuantity: number;
  maximumQuantity: number;
  stockStatus: StockStatus;
  supplierId: string;
  supplierName: string;
  priceValidUntil: string;
}

export interface SupplierSummary {
  id: string;
  name: string;
  fulfillmentLabel: string;
  minimumOrder: number;
}

export interface CatalogueResponse {
  items: CatalogueItem[];
  categories: string[];
  suppliers: SupplierSummary[];
  updatedAt: string;
  scopeNotice?: string;
  meta: DemoMetadata;
}

export interface Pocket {
  balance: number;
  reserved: number;
  available: number;
  protectedMinimum: number;
  depositAlias: string;
  autoReserve: {
    enabled: boolean;
    percentage: 0 | 2 | 3 | 4 | 5;
    scope: "qualifying_business_receipts_only";
    dailyCap: number;
  };
  goal: {
    label: string;
    currentAmount: number;
    targetAmount: number;
    targetDate: string | null;
  };
  lastDepositAt: string | null;
  meta: DemoMetadata;
}

export type TransactionType =
  | "DEPOSIT"
  | "RESERVE"
  | "ORDER_PAYMENT"
  | "RELEASE"
  | "REPAYMENT"
  | "REVERSAL"
  | "ADJUSTMENT";

export interface Transaction {
  id: string;
  reference: string;
  type: TransactionType;
  direction: "credit" | "debit";
  amount: number;
  description: string;
  channel: string;
  status: "posted" | "pending" | "reversed";
  occurredAt: string;
}

export interface Repayment {
  id: string;
  reference: string;
  facilityReference: string;
  amount: number;
  principalAmount: number;
  feeAmount: number;
  source: string;
  status: "posted" | "pending" | "failed";
  occurredAt: string;
}

export type ReceiptSource =
  | "wema_settlement"
  | "agent_cash_in"
  | "external_read_only"
  | "other";

export interface ReceiptRecord {
  id: string;
  reference: string;
  merchantId: string;
  externalReference: string;
  amount: number;
  source: ReceiptSource;
  businessPurpose: boolean;
  qualifying: boolean;
  status: "posted" | "reversed";
  allocation: {
    repayment: number;
    reserve: number;
    settlementNet: number;
  };
  facilityReference: string | null;
  postedAt: string;
  reversedAt: string | null;
  reversalReason: string | null;
  meta: DemoMetadata;
}

export interface CreateReceiptPayload {
  externalReference: string;
  amount: number;
  source: ReceiptSource;
  businessPurpose: boolean;
}

export interface FundingIntent {
  id: string;
  reference: string;
  orderId: string;
  orderReference: string;
  agentId: string;
  agentName: string;
  amount: number;
  status: "POSTING_PENDING" | "POSTED" | "FAILED";
  postingReference: string | null;
  createdAt: string;
  postedAt: string | null;
  customerMessage: string;
  meta: DemoMetadata;
}

export interface FinanceResponse {
  eligibility: EligibilityDecision;
  transactions: Transaction[];
  repayments: Repayment[];
  nextCursor: string | null;
  meta: DemoMetadata;
}

export interface DecisionInput {
  label: string;
  value: string;
  status: "positive" | "neutral" | "attention";
  source: string;
}

export interface EligibilityDecision {
  status:
    | "NOT_ELIGIBLE"
    | "ELIGIBLE"
    | "OFFERED"
    | "ACCEPTED"
    | "ACTIVE"
    | "REPAID"
    | "EXPIRED"
    | "PAST_DUE";
  offerId: string | null;
  facilityReference: string | null;
  offerOrderId: string | null;
  orderTotal: number;
  pocketContribution: number;
  limitAmount: number;
  proposedPrincipal: number;
  feeAmount: number;
  totalRepayment: number;
  receiptRepaymentPercentage: number;
  maximumTermDays: number;
  feeRatePercent?: number;
  effectiveAnnualRatePercent?: number;
  pricingBasis?: string;
  lateTreatment?: string;
  earlyRepaymentTreatment?: string;
  complaintRoute?: string;
  validUntil: string | null;
  completedCycles: number;
  requiredCycles: number;
  reasons: string[];
  inputs: DecisionInput[];
  safeguards: string[];
  openBanking: {
    consentStatus: "not_requested" | "active" | "revoked" | "expired";
    dataUse: "affordability_read_only";
    lastRefreshedAt: string | null;
  };
  repaymentMandateStatus?: "not_granted" | "active";
  repaymentMandateReference?: string | null;
}

export interface OpenBankingConsentEvent {
  id: string;
  eventType:
    | "EXTERNAL_DATA_READ_GRANTED"
    | "EXTERNAL_DATA_READ_REVOKED";
  previousStatus: "not_requested" | "active" | "revoked";
  newStatus: "not_requested" | "active" | "revoked";
  purpose: "affordability_read_only";
  idempotencyKey: string;
  evidenceReference: string | null;
  reason: string | null;
  occurredAt: string;
}

export interface OpenBankingConsent {
  id: string;
  merchantId: string;
  consentType: "EXTERNAL_DATA_READ";
  purpose: "affordability_read_only";
  status: "not_requested" | "active" | "revoked";
  version: number;
  debitAuthority: false;
  grantedAt: string | null;
  revokedAt: string | null;
  events: OpenBankingConsentEvent[];
  meta: DemoMetadata;
}

export interface OpenBankingComparison {
  consent: OpenBankingConsent;
  comparisonAvailable: boolean;
  externalDataStatus: "unavailable" | "synthetic_available";
  wemaOnlyLimit: number;
  syntheticMonthlyExternalDebtObligation: number | null;
  beforeLimit: number | null;
  afterLimit: number | null;
  reduction: number | null;
  reason:
    | "LIMITED_BY_EXTERNAL_OBLIGATIONS"
    | "EXTERNAL_OBLIGATION_NO_LIMIT_CHANGE"
    | null;
  debitAuthority: false;
  primaryEligibilityUnchanged: true;
  notice: string;
  meta: DemoMetadata;
}

export type AlertSeverity = "critical" | "warning" | "info";

export interface OperationsAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  entityLabel: string;
  createdAt: string;
  status: "open" | "investigating" | "resolved";
  owner: string | null;
}

export interface AgentHealth {
  id: string;
  name: string;
  location: string;
  status: "online" | "degraded" | "offline";
  lastSeenAt: string;
  cashInToday: number;
  unresolvedCount: number;
}

export interface SupplierHealth {
  id: string;
  name: string;
  status: "healthy" | "watch" | "suspended";
  fulfillmentRate: number;
  openOrders: number;
  delayedOrders: number;
}

export interface ReconciliationRow {
  id: string;
  reference: string;
  type: "cash_in" | "supplier_settlement" | "repayment" | "reversal";
  amount: number;
  ledgerState: string;
  externalState: string;
  status: "matched" | "pending" | "exception";
  occurredAt: string;
}

export interface OperationsDashboard {
  market: {
    id: string;
    name: string;
  };
  metrics: {
    activeMerchants: number;
    cashInToday: number;
    ordersInFlight: number;
    fulfillmentRate: number;
    exceptionsOpen: number;
    fraudLossBps: number;
  };
  alerts: OperationsAlert[];
  agents: AgentHealth[];
  suppliers: SupplierHealth[];
  reconciliations: ReconciliationRow[];
  meta: DemoMetadata;
}

export interface CreateOrderPayload {
  supplierId: string;
  items: Array<{
    skuId: string;
    quantity: number;
  }>;
  fulfillmentMethod: "market_pickup" | "cluster_delivery";
}

export interface UpdatePocketSettingsPayload {
  autoReserveEnabled: boolean;
  reservePercentage: 0 | 2 | 3 | 4 | 5;
  dailyCap: number;
  protectedMinimum: number;
}

export interface ReleasePocketPayload {
  amount: number;
  reason: "emergency" | "business_expense" | "goal_changed" | "other";
}

export interface FundOrderPayload {
  fundingSource: "pocket" | "settlement_balance";
  pocketAmount: number;
  settlementAmount: number;
}

export interface DemoOtpResponse {
  orderId: string;
  deliveryOtp: string;
  expiresWhenOrderLeavesStatus: "DISPATCHED";
  warning: string;
  meta: DemoMetadata;
}

export interface TradeRecord {
  id: string;
  orderId: string;
  invoiceReference: string;
  settlementReference: string;
  deliveryReference: string;
  verifiedAt: string;
  evidence: Array<"invoice" | "settlement" | "delivery">;
  meta: DemoMetadata;
}

export interface CreditOffer {
  id: string;
  reference: string;
  facilityReference: string | null;
  merchantId: string;
  orderId: string;
  supplierId: string;
  supplierName: string;
  orderTotal: number;
  pocketContribution: number;
  status: EligibilityDecision["status"];
  principal: number;
  fee: number;
  totalRepayment: number;
  outstanding: number;
  receiptRepaymentPercentage: number;
  maximumTermDays: number;
  validUntil: string;
  acceptedAt: string | null;
  supplierPaidAt: string | null;
  feeRatePercent: number;
  effectiveAnnualRatePercent: number;
  pricingBasis: string;
  lateTreatment: string;
  earlyRepaymentTreatment: string;
  complaintRoute: string;
  supplierPayment: DemoMetadata | null;
  meta: DemoMetadata;
}
