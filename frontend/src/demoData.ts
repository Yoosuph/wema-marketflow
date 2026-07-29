import type {
  CatalogueResponse,
  FinanceResponse,
  MerchantProfile,
  OperationsDashboard,
  Order,
  Overview,
  Pocket,
  Transaction
} from "./types";

const now = Date.now();
const ago = (minutes: number) =>
  new Date(now - minutes * 60_000).toISOString();
const ahead = (minutes: number) =>
  new Date(now + minutes * 60_000).toISOString();

export const demoMeta = {
  mode: "simulated" as const,
  generatedAt: new Date(now).toISOString(),
  source: "MarketFlow seeded adapters"
};

export const demoProfile: MerchantProfile = {
  id: "merchant_demo_001",
  firstName: "Kemi",
  businessName: "Kemi Daily Needs",
  marketName: "Abeokuta Market Cluster",
  stallLabel: "Block C, Stall 18",
  phoneMasked: "0803 *** 1842",
  kycTier: 2,
  kycStatus: "verified",
  language: "English",
  lastLoginAt: ago(18),
  meta: demoMeta
};

const activeOrder: Order = {
  id: "order_demo_2048",
  reference: "MF-2048-0728",
  status: "DISPATCHED",
  createdAt: ago(1_680),
  expectedAt: ahead(190),
  supplierId: "supplier_prime",
  supplierName: "Prime Distribution Depot",
  deliveryLocation: "Cluster collection point, Gate 2",
  items: [
    {
      skuId: "sku_rice_10",
      sku: "RIC-010",
      name: "Golden Grain Rice",
      packSize: "10 kg bag",
      quantity: 2,
      unitPrice: 18_750,
      lineTotal: 37_500
    },
    {
      skuId: "sku_oil_4",
      sku: "OIL-004",
      name: "Pure Vegetable Oil",
      packSize: "4 × 5 L carton",
      quantity: 1,
      unitPrice: 31_200,
      lineTotal: 31_200
    }
  ],
  totals: {
    subtotal: 68_700,
    deliveryFee: 1_500,
    groupSavings: 2_400,
    total: 67_800
  },
  funding: {
    pocketAmount: 60_000,
    topUpAmount: 7_800,
    shortfall: 0
  },
  timeline: [
    {
      id: "event_1",
      status: "AWAITING_FUNDING",
      label: "Order confirmed",
      detail: "Stock and price held for this cluster order.",
      occurredAt: ago(1_680)
    },
    {
      id: "event_2",
      status: "FUNDED",
      label: "Funds reserved",
      detail: "₦67,800 reserved. Supplier is not paid until delivery confirmation.",
      occurredAt: ago(1_610)
    },
    {
      id: "event_3",
      status: "DISPATCHED",
      label: "Stock dispatched",
      detail: "Vehicle PMD-417 is heading to the Gate 2 collection point.",
      occurredAt: ago(85),
      current: true
    },
    {
      id: "event_4",
      status: "DELIVERED",
      label: "Inspect delivery",
      detail: "Check quantities and condition before sharing the delivery OTP.",
      occurredAt: null
    },
    {
      id: "event_5",
      status: "VERIFIED",
      label: "Trade record verified",
      detail: "Wema settles the supplier after your confirmation.",
      occurredAt: null
    }
  ],
  deliveryOtpAvailable: true,
  meta: demoMeta
};

const completedOrder: Order = {
  ...activeOrder,
  id: "order_demo_1987",
  reference: "MF-1987-0721",
  status: "VERIFIED",
  createdAt: ago(11_520),
  expectedAt: ago(9_860),
  totals: {
    subtotal: 49_600,
    deliveryFee: 1_200,
    groupSavings: 1_800,
    total: 49_000
  },
  funding: {
    pocketAmount: 49_000,
    topUpAmount: 0,
    shortfall: 0
  },
  timeline: [
    {
      id: "completed_1",
      status: "AWAITING_FUNDING",
      label: "Order confirmed",
      detail: "Stock and price held for this cluster order.",
      occurredAt: ago(11_520)
    },
    {
      id: "completed_2",
      status: "FUNDED",
      label: "Funds reserved",
      detail: "₦49,000 reserved for settlement.",
      occurredAt: ago(11_430)
    },
    {
      id: "completed_3",
      status: "DISPATCHED",
      label: "Stock dispatched",
      detail: "Supplier dispatched the order.",
      occurredAt: ago(10_100)
    },
    {
      id: "completed_4",
      status: "DELIVERED",
      label: "Delivery inspected",
      detail: "Merchant confirmed quantity and condition.",
      occurredAt: ago(9_940)
    },
    {
      id: "completed_5",
      status: "VERIFIED",
      label: "Trade record verified",
      detail: "Supplier settlement and delivery evidence matched.",
      occurredAt: ago(9_920),
      current: true
    }
  ],
  deliveryOtpAvailable: false
};

export const demoOrders: Order[] = [activeOrder, completedOrder];

export const demoTransactions: Transaction[] = [
  {
    id: "txn_001",
    reference: "RCPT-820174",
    type: "DEPOSIT",
    direction: "credit",
    amount: 12_000,
    description: "Confirmed cash deposit at Gate 2 kiosk",
    channel: "Wema agent kiosk",
    status: "posted",
    occurredAt: ago(210)
  },
  {
    id: "txn_002",
    reference: "RSV-2048",
    type: "ORDER_PAYMENT",
    direction: "debit",
    amount: 60_000,
    description: "Reserved for order MF-2048-0728",
    channel: "Restock pocket",
    status: "posted",
    occurredAt: ago(1_610)
  },
  {
    id: "txn_003",
    reference: "RCPT-817304",
    type: "RESERVE",
    direction: "credit",
    amount: 2_500,
    description: "10% of qualifying business receipt",
    channel: "Wema business receipt",
    status: "posted",
    occurredAt: ago(2_880)
  },
  {
    id: "txn_004",
    reference: "RPY-03041",
    type: "REPAYMENT",
    direction: "debit",
    amount: 1_250,
    description: "MarketFlow top-up repayment",
    channel: "Qualifying business receipt",
    status: "posted",
    occurredAt: ago(4_320)
  },
  {
    id: "txn_005",
    reference: "RCPT-811226",
    type: "DEPOSIT",
    direction: "credit",
    amount: 8_000,
    description: "Confirmed cash deposit at Block C kiosk",
    channel: "Wema agent kiosk",
    status: "posted",
    occurredAt: ago(5_760)
  }
];

export const demoOverview: Overview = {
  pocket: {
    balance: 86_400,
    reserved: 60_000,
    available: 26_400,
    targetAmount: 120_000,
    targetLabel: "Next FMCG restock"
  },
  activeOrder,
  eligibility: {
    status: "OFFERED",
    availableAmount: 18_000,
    completedCycles: 8,
    requiredCycles: 6
  },
  monthlyStats: {
    totalDeposited: 168_500,
    restockSpend: 116_800,
    groupSavings: 4_200,
    completedOrders: 3
  },
  recentActivity: demoTransactions.slice(0, 4),
  meta: demoMeta
};

export const demoCatalogue: CatalogueResponse = {
  items: [
    {
      id: "sku_rice_10",
      sku: "RIC-010",
      name: "Golden Grain Rice",
      category: "Food staples",
      packSize: "10 kg bag",
      unitPrice: 18_750,
      previousPrice: 19_400,
      minimumQuantity: 1,
      maximumQuantity: 10,
      stockStatus: "in_stock",
      supplierId: "supplier_prime",
      supplierName: "Prime Distribution Depot",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_oil_4",
      sku: "OIL-004",
      name: "Pure Vegetable Oil",
      category: "Food staples",
      packSize: "4 × 5 L carton",
      unitPrice: 31_200,
      previousPrice: 32_000,
      minimumQuantity: 1,
      maximumQuantity: 6,
      stockStatus: "in_stock",
      supplierId: "supplier_prime",
      supplierName: "Prime Distribution Depot",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_sugar_20",
      sku: "SUG-020",
      name: "Refined Sugar Sachets",
      category: "Food staples",
      packSize: "20 × 500 g carton",
      unitPrice: 16_850,
      previousPrice: null,
      minimumQuantity: 1,
      maximumQuantity: 8,
      stockStatus: "low_stock",
      supplierId: "supplier_prime",
      supplierName: "Prime Distribution Depot",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_milk_48",
      sku: "MLK-048",
      name: "Filled Milk Sachets",
      category: "Beverages",
      packSize: "48 sachet carton",
      unitPrice: 14_600,
      previousPrice: 15_100,
      minimumQuantity: 1,
      maximumQuantity: 10,
      stockStatus: "in_stock",
      supplierId: "supplier_prime",
      supplierName: "Prime Distribution Depot",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_malt_24",
      sku: "MLT-024",
      name: "Malt Drink",
      category: "Beverages",
      packSize: "24 × 33 cl crate",
      unitPrice: 12_900,
      previousPrice: null,
      minimumQuantity: 2,
      maximumQuantity: 12,
      stockStatus: "in_stock",
      supplierId: "supplier_central",
      supplierName: "Central Drinks Wholesale",
      priceValidUntil: ahead(720)
    },
    {
      id: "sku_soap_48",
      sku: "SOP-048",
      name: "Laundry Bar Soap",
      category: "Household",
      packSize: "48 bar carton",
      unitPrice: 20_400,
      previousPrice: 21_100,
      minimumQuantity: 1,
      maximumQuantity: 8,
      stockStatus: "in_stock",
      supplierId: "supplier_home",
      supplierName: "HomeCare Partners",
      priceValidUntil: ahead(2_880)
    },
    {
      id: "sku_detergent_80",
      sku: "DET-080",
      name: "Detergent Sachets",
      category: "Household",
      packSize: "80 sachet bag",
      unitPrice: 13_250,
      previousPrice: 13_900,
      minimumQuantity: 1,
      maximumQuantity: 12,
      stockStatus: "in_stock",
      supplierId: "supplier_home",
      supplierName: "HomeCare Partners",
      priceValidUntil: ahead(2_880)
    },
    {
      id: "sku_tissue_12",
      sku: "TIS-012",
      name: "Toilet Tissue",
      category: "Household",
      packSize: "12 × 10 roll bale",
      unitPrice: 17_700,
      previousPrice: null,
      minimumQuantity: 1,
      maximumQuantity: 8,
      stockStatus: "out_of_stock",
      supplierId: "supplier_home",
      supplierName: "HomeCare Partners",
      priceValidUntil: ahead(2_880)
    }
  ],
  categories: ["All", "Food staples", "Beverages", "Household"],
  suppliers: [
    {
      id: "supplier_prime",
      name: "Prime Distribution Depot",
      fulfillmentLabel: "Gate 2 cluster delivery",
      minimumOrder: 25_000
    },
    {
      id: "supplier_central",
      name: "Central Drinks Wholesale",
      fulfillmentLabel: "Market pickup",
      minimumOrder: 20_000
    },
    {
      id: "supplier_home",
      name: "HomeCare Partners",
      fulfillmentLabel: "Block C cluster delivery",
      minimumOrder: 20_000
    }
  ],
  updatedAt: ago(12),
  meta: demoMeta
};

export const demoPocket: Pocket = {
  balance: 86_400,
  reserved: 60_000,
  available: 26_400,
  protectedMinimum: 5_000,
  depositAlias: "KEMI-RESTOCK-18",
  autoReserve: {
    enabled: true,
    percentage: 10,
    scope: "qualifying_business_receipts_only",
    dailyCap: 8_000
  },
  goal: {
    label: "Next FMCG restock",
    currentAmount: 86_400,
    targetAmount: 120_000,
    targetDate: ahead(10_080)
  },
  lastDepositAt: ago(210),
  meta: demoMeta
};

export const demoFinance: FinanceResponse = {
  eligibility: {
    status: "OFFERED",
    offerId: "offer_demo_018",
    facilityReference: null,
    limitAmount: 18_000,
    proposedPrincipal: 15_000,
    feeAmount: 900,
    totalRepayment: 15_900,
    receiptRepaymentPercentage: 8,
    maximumTermDays: 42,
    validUntil: ahead(4_320),
    completedCycles: 8,
    requiredCycles: 6,
    reasons: [
      "Eight supplier-settled restock cycles were verified.",
      "No unresolved delivery dispute was found.",
      "The proposed amount is below 15% of recent verified restock value."
    ],
    inputs: [
      {
        label: "Verified restock cycles",
        value: "8 completed",
        status: "positive",
        source: "MarketFlow trade ledger"
      },
      {
        label: "Average restock value",
        value: "₦56,300",
        status: "positive",
        source: "Supplier-settled orders"
      },
      {
        label: "Existing obligations",
        value: "No conflict found",
        status: "neutral",
        source: "Simulated bureau and read-only Open Banking"
      },
      {
        label: "Delivery exceptions",
        value: "0 unresolved",
        status: "positive",
        source: "Supplier fulfilment records"
      }
    ],
    safeguards: [
      "Funds are paid only to the approved supplier.",
      "Only qualifying business receipts service repayment.",
      "Read-only Open Banking consent cannot authorize a debit.",
      "The total repayment never exceeds the amount shown here."
    ],
    openBanking: {
      consentStatus: "active",
      dataUse: "affordability_read_only",
      lastRefreshedAt: ago(1_440)
    }
  },
  transactions: demoTransactions,
  repayments: [
    {
      id: "repay_001",
      reference: "RPY-03041",
      facilityReference: "MF-TOPUP-0091",
      amount: 1_250,
      principalAmount: 1_180,
      feeAmount: 70,
      source: "Qualifying business receipt",
      status: "posted",
      occurredAt: ago(4_320)
    },
    {
      id: "repay_002",
      reference: "RPY-02988",
      facilityReference: "MF-TOPUP-0091",
      amount: 900,
      principalAmount: 850,
      feeAmount: 50,
      source: "Restock pocket deposit",
      status: "posted",
      occurredAt: ago(8_640)
    }
  ],
  nextCursor: null,
  meta: demoMeta
};

export const demoOperations: OperationsDashboard = {
  market: {
    id: "market_abeokuta_01",
    name: "Abeokuta Market Cluster"
  },
  metrics: {
    activeMerchants: 184,
    cashInToday: 3_842_500,
    ordersInFlight: 27,
    fulfillmentRate: 96.4,
    exceptionsOpen: 5,
    fraudLossBps: 1.8
  },
  alerts: [
    {
      id: "alert_001",
      severity: "critical",
      title: "Cash confirmation mismatch",
      detail:
        "Customer confirmation is missing for one kiosk cash-in. Agent ledger is on hold.",
      entityLabel: "Gate 2 kiosk · ₦45,000",
      createdAt: ago(24),
      status: "open",
      owner: null
    },
    {
      id: "alert_002",
      severity: "warning",
      title: "Supplier delivery outside SLA",
      detail:
        "Three Central Drinks orders are more than 90 minutes beyond the dispatch estimate.",
      entityLabel: "Central Drinks Wholesale",
      createdAt: ago(72),
      status: "investigating",
      owner: "T. Adebayo"
    },
    {
      id: "alert_003",
      severity: "info",
      title: "Tier upgrade approaching",
      detail:
        "Four merchants are approaching their current account-tier activity limit.",
      entityLabel: "Merchant onboarding queue",
      createdAt: ago(140),
      status: "open",
      owner: "KYC desk"
    }
  ],
  agents: [
    {
      id: "agent_gate_2",
      name: "Wema Gate 2 kiosk",
      location: "Market Gate 2",
      status: "online",
      lastSeenAt: ago(2),
      cashInToday: 1_488_000,
      unresolvedCount: 1
    },
    {
      id: "agent_block_c",
      name: "Wema Block C kiosk",
      location: "Block C central aisle",
      status: "online",
      lastSeenAt: ago(1),
      cashInToday: 1_205_500,
      unresolvedCount: 0
    },
    {
      id: "agent_north",
      name: "Wema North kiosk",
      location: "North loading bay",
      status: "degraded",
      lastSeenAt: ago(18),
      cashInToday: 1_149_000,
      unresolvedCount: 2
    }
  ],
  suppliers: [
    {
      id: "supplier_prime",
      name: "Prime Distribution Depot",
      status: "healthy",
      fulfillmentRate: 98.2,
      openOrders: 14,
      delayedOrders: 0
    },
    {
      id: "supplier_central",
      name: "Central Drinks Wholesale",
      status: "watch",
      fulfillmentRate: 91.7,
      openOrders: 8,
      delayedOrders: 3
    },
    {
      id: "supplier_home",
      name: "HomeCare Partners",
      status: "healthy",
      fulfillmentRate: 97.5,
      openOrders: 5,
      delayedOrders: 0
    }
  ],
  reconciliations: [
    {
      id: "recon_001",
      reference: "RCPT-820183",
      type: "cash_in",
      amount: 45_000,
      ledgerState: "Agent debited",
      externalState: "Customer confirmation missing",
      status: "exception",
      occurredAt: ago(24)
    },
    {
      id: "recon_002",
      reference: "SET-2041",
      type: "supplier_settlement",
      amount: 118_400,
      ledgerState: "Posted",
      externalState: "NIP confirmed",
      status: "matched",
      occurredAt: ago(35)
    },
    {
      id: "recon_003",
      reference: "REV-819822",
      type: "reversal",
      amount: 12_500,
      ledgerState: "Reversal created",
      externalState: "Awaiting adapter response",
      status: "pending",
      occurredAt: ago(51)
    },
    {
      id: "recon_004",
      reference: "RPY-03045",
      type: "repayment",
      amount: 2_100,
      ledgerState: "Posted",
      externalState: "Facility allocated",
      status: "matched",
      occurredAt: ago(66)
    }
  ],
  meta: demoMeta
};

