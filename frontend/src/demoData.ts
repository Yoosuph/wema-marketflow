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
  productionConnection: false,
  generatedAt: new Date(now).toISOString(),
  source: "MarketFlow seeded adapters"
};

export const demoProfile: MerchantProfile = {
  id: "mer_amara",
  firstName: "Amina",
  businessName: "Amina Community Medicines Demo",
  businessType: "PPMV",
  marketName: "Abeokuta Health Retail Cluster",
  stallLabel: "Licensed PPMV outlet 18",
  phoneMasked: "0803 *** 1842",
  licenceStatus: "verified",
  licenceReferenceMasked: "PCN-PPMV-***-1842",
  channelPartner: "SCIDaR demo facility",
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
  supplierId: "supplier_bridgecare_demo",
  supplierName: "BridgeCare Essential Medicines Demo",
  deliveryLocation: "Licensed-outlet collection point, Gate 2",
  items: [
    {
      skuId: "sku_ors_100",
      sku: "ORS-100",
      name: "Oral rehydration salts",
      packSize: "100 sachet carton",
      quantity: 2,
      unitPrice: 12_800,
      lineTotal: 25_600
    },
    {
      skuId: "sku_para_100",
      sku: "PAR-100",
      name: "Paracetamol 500 mg",
      packSize: "100 × 10 tablet packs",
      quantity: 1,
      unitPrice: 38_600,
      lineTotal: 38_600
    }
  ],
  totals: {
    subtotal: 64_200,
    deliveryFee: 1_500,
    groupSavings: 1_900,
    total: 63_800
  },
  funding: {
    pocketAmount: 58_000,
    settlementAmount: 0,
    topUpAmount: 5_800,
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
      detail: "₦63,800 reserved. Supplier is not paid until delivery confirmation.",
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
    settlementAmount: 0,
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
    description: "3% of qualifying business receipt",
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
    targetLabel: "Next essential-health restock"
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
      id: "sku_ors_100",
      sku: "ORS-100",
      name: "Oral rehydration salts",
      category: "Essential medicines",
      packSize: "100 sachet carton",
      unitPrice: 12_800,
      previousPrice: 13_200,
      minimumQuantity: 1,
      maximumQuantity: 10,
      stockStatus: "in_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_para_100",
      sku: "PAR-100",
      name: "Paracetamol 500 mg",
      category: "Essential medicines",
      packSize: "100 × 10 tablet packs",
      unitPrice: 38_600,
      previousPrice: 39_400,
      minimumQuantity: 1,
      maximumQuantity: 6,
      stockStatus: "in_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_zinc_100",
      sku: "ZNC-100",
      name: "Zinc 20 mg dispersible tablets",
      category: "Essential medicines",
      packSize: "100 × 10 tablet packs",
      unitPrice: 29_500,
      previousPrice: null,
      minimumQuantity: 1,
      maximumQuantity: 8,
      stockStatus: "low_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_antacid_24",
      sku: "ANT-024",
      name: "Antacid suspension",
      category: "Approved OTC",
      packSize: "24 × 200 ml carton",
      unitPrice: 24_900,
      previousPrice: 25_600,
      minimumQuantity: 1,
      maximumQuantity: 10,
      stockStatus: "in_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(1_440)
    },
    {
      id: "sku_antiseptic_24",
      sku: "ASP-024",
      name: "Antiseptic solution",
      category: "First aid",
      packSize: "24 × 250 ml carton",
      unitPrice: 27_400,
      previousPrice: null,
      minimumQuantity: 1,
      maximumQuantity: 12,
      stockStatus: "in_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(720)
    },
    {
      id: "sku_gloves_100",
      sku: "GLV-100",
      name: "Disposable examination gloves",
      category: "Health supplies",
      packSize: "100 glove box",
      unitPrice: 9_800,
      previousPrice: 10_200,
      minimumQuantity: 1,
      maximumQuantity: 8,
      stockStatus: "in_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(2_880)
    },
    {
      id: "sku_thermometer_12",
      sku: "THM-012",
      name: "Digital thermometers",
      category: "Health supplies",
      packSize: "12 unit pack",
      unitPrice: 18_600,
      previousPrice: 19_100,
      minimumQuantity: 1,
      maximumQuantity: 12,
      stockStatus: "in_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(2_880)
    },
    {
      id: "sku_net_10",
      sku: "NET-010",
      name: "Long-lasting insecticidal nets",
      category: "Prevention",
      packSize: "10 net bale",
      unitPrice: 22_500,
      previousPrice: null,
      minimumQuantity: 1,
      maximumQuantity: 8,
      stockStatus: "out_of_stock",
      supplierId: "supplier_bridgecare_demo",
      supplierName: "BridgeCare Essential Medicines Demo",
      priceValidUntil: ahead(2_880)
    }
  ],
  categories: [
    "All",
    "Essential medicines",
    "Approved OTC",
    "First aid",
    "Health supplies",
    "Prevention"
  ],
  suppliers: [
    {
      id: "supplier_bridgecare_demo",
      name: "BridgeCare Essential Medicines Demo",
      fulfillmentLabel: "Licensed-outlet cluster delivery",
      minimumOrder: 25_000
    }
  ],
  updatedAt: ago(12),
  scopeNotice:
    "Fictional PPMV/community-pharmacy catalogue: approved generic/OTC stock only; no patient or prescription data.",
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
    percentage: 3,
    scope: "qualifying_business_receipts_only",
    dailyCap: 8_000
  },
  goal: {
    label: "Next essential-health restock",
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
    offerOrderId: "order_demo_2048",
    orderTotal: 63_800,
    pocketContribution: 48_800,
    limitAmount: 18_000,
    proposedPrincipal: 15_000,
    feeAmount: 900,
    totalRepayment: 15_900,
    receiptRepaymentPercentage: 8,
    maximumTermDays: 42,
    feeRatePercent: 6,
    effectiveAnnualRatePercent: 67.2,
    pricingBasis: "Fixed demo fee on supplier-paid principal",
    lateTreatment: "No compounding interest in the demonstration.",
    earlyRepaymentTreatment: "No early repayment penalty.",
    complaintRoute: "Wema MarketFlow demo support desk",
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
    id: "market_abeokuta_health_01",
    name: "Abeokuta Health Retail Cluster"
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
        "Three simulated facility orders are more than 90 minutes beyond the dispatch estimate.",
      entityLabel: "BridgeCare Essential Medicines Demo",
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
      id: "supplier_bridgecare_demo",
      name: "BridgeCare Essential Medicines Demo",
      status: "watch",
      fulfillmentRate: 96.4,
      openOrders: 27,
      delayedOrders: 3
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
