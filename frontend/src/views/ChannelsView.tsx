import {
  Banknote,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FlaskConical,
  Hash,
  Landmark,
  LockKeyhole,
  PackageCheck,
  Phone,
  RotateCcw,
  ShieldCheck,
  Store,
  Truck,
  UserRoundCheck,
  type LucideIcon
} from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../App";
import { api } from "../api";
import {
  Spinner,
  StatusBadge,
  formatDate,
  formatMoney
} from "../components/ui";
import type {
  CatalogueItem,
  FundingIntent,
  MerchantProfile,
  Order
} from "../types";

type ActorRole = "merchant" | "agent" | "supplier" | "wema_ops";
type StepNumber = 1 | 2 | 3 | 4 | 5 | 6;

interface BasketSelection {
  item: CatalogueItem;
  quantity: number;
}

interface ConfirmedOrderSnapshot {
  supplierId: string;
  supplierName: string;
  fulfillmentMethod: "cluster_delivery";
  subtotal: number;
  deliveryFee: number;
  catalogueSaving: number;
  total: number;
  items: ReadonlyArray<{
    skuId: string;
    sku: string;
    name: string;
    packSize: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
}

interface RoleDefinition {
  id: ActorRole;
  label: string;
  shortLabel: string;
  detail: string;
  icon: LucideIcon;
}

interface StepDefinition {
  number: StepNumber;
  title: string;
  shortTitle: string;
  actor: ActorRole;
  icon: LucideIcon;
}

const STANDARD_BASKET = [
  {
    skus: ["OTC-ORS-100-DEMO", "ORS-100"],
    label: "oral rehydration salts",
    quantity: 2
  },
  {
    skus: ["OTC-PARA-500-DEMO", "PAR-100"],
    label: "paracetamol",
    quantity: 1
  }
] as const;

const FIXED_AGENT = {
  id: "agt_oyingbo_01",
  name: "Oyingbo Wema Agent 01"
} as const;

const roles: RoleDefinition[] = [
  {
    id: "merchant",
    label: "Merchant",
    shortLabel: "Amina",
    detail: "Own order and KYC view",
    icon: Store
  },
  {
    id: "agent",
    label: "Fixed Wema agent",
    shortLabel: "Agent",
    detail: "Records cash intent only",
    icon: UserRoundCheck
  },
  {
    id: "supplier",
    label: "Approved supplier",
    shortLabel: "Supplier",
    detail: "View only in this funding leg",
    icon: Truck
  },
  {
    id: "wema_ops",
    label: "Wema operations",
    shortLabel: "Wema Ops",
    detail: "Injects core posting",
    icon: Landmark
  }
];

const steps: StepDefinition[] = [
  {
    number: 1,
    title: "Check simulated KYC",
    shortTitle: "KYC response",
    actor: "merchant",
    icon: ShieldCheck
  },
  {
    number: 2,
    title: "Load standard basket",
    shortTitle: "Standard basket",
    actor: "merchant",
    icon: PackageCheck
  },
  {
    number: 3,
    title: "Confirm commercial facts",
    shortTitle: "Order confirmation",
    actor: "merchant",
    icon: LockKeyhole
  },
  {
    number: 4,
    title: "Create and submit",
    shortTitle: "Immutable order",
    actor: "merchant",
    icon: Hash
  },
  {
    number: 5,
    title: "Record cash intent",
    shortTitle: "Agent cash intent",
    actor: "agent",
    icon: Banknote
  },
  {
    number: 6,
    title: "Post core confirmation",
    shortTitle: "Independent posting",
    actor: "wema_ops",
    icon: Landmark
  }
];

function roleDefinition(role: ActorRole) {
  return roles.find((item) => item.id === role) ?? roles[0];
}

function statusForStep(
  step: StepNumber,
  profile: MerchantProfile | null,
  basket: BasketSelection[],
  confirmedOrder: ConfirmedOrderSnapshot | null,
  order: Order | null,
  intent: FundingIntent | null
) {
  if (step === 1) return profile ? "complete" : "current";
  if (step === 2) {
    if (basket.length > 0) return "complete";
    return profile ? "current" : "locked";
  }
  if (step === 3) {
    if (confirmedOrder) return "complete";
    return basket.length > 0 ? "current" : "locked";
  }
  if (step === 4) {
    if (order?.status === "AWAITING_FUNDING" || intent) return "complete";
    return confirmedOrder ? "current" : "locked";
  }
  if (step === 5) {
    if (intent?.status === "POSTING_PENDING" || intent?.status === "POSTED") {
      return "complete";
    }
    return order?.status === "AWAITING_FUNDING" ? "current" : "locked";
  }
  if (intent?.status === "POSTED") return "complete";
  return intent ? "current" : "locked";
}

function commercialFactsMatch(
  order: Order,
  snapshot: ConfirmedOrderSnapshot
) {
  if (
    order.supplierId !== snapshot.supplierId ||
    order.totals.total !== snapshot.total ||
    order.items.length !== snapshot.items.length
  ) {
    return false;
  }

  return snapshot.items.every((confirmedLine) => {
    const orderLine = order.items.find(
      (candidate) => candidate.skuId === confirmedLine.skuId
    );
    return Boolean(
      orderLine &&
        orderLine.quantity === confirmedLine.quantity &&
        orderLine.unitPrice === confirmedLine.unitPrice &&
        orderLine.lineTotal === confirmedLine.lineTotal
    );
  });
}

function PhoneKeypad() {
  return (
    <div className="channel-phone-keypad" aria-hidden="true">
      {[
        ["1", ""],
        ["2", "ABC"],
        ["3", "DEF"],
        ["4", "GHI"],
        ["5", "JKL"],
        ["6", "MNO"],
        ["7", "PQRS"],
        ["8", "TUV"],
        ["9", "WXYZ"],
        ["*", ""],
        ["0", "+"],
        ["#", ""]
      ].map(([number, letters]) => (
        <span key={number}>
          <strong>{number}</strong>
          {letters && <small>{letters}</small>}
        </span>
      ))}
    </div>
  );
}

export function ChannelsView() {
  const { actorRole, setActorRole, notify } = useApp();
  const [activeStep, setActiveStep] = useState<StepNumber>(1);
  const [profile, setProfile] = useState<MerchantProfile | null>(null);
  const [basket, setBasket] = useState<BasketSelection[]>([]);
  const [confirmedOrder, setConfirmedOrder] =
    useState<ConfirmedOrderSnapshot | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [fundingIntent, setFundingIntent] = useState<FundingIntent | null>(
    null
  );
  const [busyStep, setBusyStep] = useState<StepNumber | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeDefinition = steps[activeStep - 1];
  const requiredActor = activeDefinition.actor;
  const requiredRole = roleDefinition(requiredActor);
  const actorMatches = actorRole === requiredActor;
  const activeRole = roleDefinition(actorRole);

  const basketSubtotal = useMemo(
    () =>
      basket.reduce(
        (sum, selection) =>
          sum + selection.item.unitPrice * selection.quantity,
        0
      ),
    [basket]
  );
  const basketCatalogueSaving = useMemo(
    () =>
      basket.reduce(
        (sum, selection) =>
          sum +
          Math.max(
            (selection.item.previousPrice ?? selection.item.unitPrice) -
              selection.item.unitPrice,
            0
          ) *
            selection.quantity,
        0
      ),
    [basket]
  );
  const completedCount = steps.filter(
    (step) =>
      statusForStep(
        step.number,
        profile,
        basket,
        confirmedOrder,
        order,
        fundingIntent
      ) === "complete"
  ).length;

  async function runStep(
    step: StepNumber,
    action: () => Promise<void>
  ) {
    if (actorRole !== steps[step - 1].actor) return;
    setBusyStep(step);
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "The channel simulation could not complete this step."
      );
    } finally {
      setBusyStep(null);
    }
  }

  async function checkKyc() {
    await runStep(1, async () => {
      const response = await api.getProfile();
      setProfile(response);
      setActiveStep(2);
      notify("Simulated KYC response received", {
        detail: `Status ${response.kycStatus.replaceAll("_", " ")} · Tier ${
          response.kycTier
        }.`
      });
    });
  }

  async function loadStandardBasket() {
    await runStep(2, async () => {
      const catalogue = await api.getCatalogue();
      const selections = STANDARD_BASKET.map((standardLine) => {
        const item = catalogue.items.find(
          (candidate) =>
            standardLine.skus.some((sku) => candidate.sku === sku)
        );
        if (!item || item.stockStatus === "out_of_stock") {
          throw new Error(
            `The approved standard basket is unavailable because ${standardLine.label} cannot be supplied.`
          );
        }
        return { item, quantity: standardLine.quantity };
      });

      const supplierIds = new Set(
        selections.map((selection) => selection.item.supplierId)
      );
      if (supplierIds.size !== 1) {
        throw new Error(
          "The approved standard basket must come from one supplier."
        );
      }

      setBasket(selections);
      setActiveStep(3);
    });
  }

  async function confirmCommercialFacts() {
    await runStep(3, async () => {
      const firstItem = basket[0]?.item;
      if (!firstItem) {
        throw new Error("Load the approved standard basket first.");
      }

      const deliveryFee = 2_500;
      const catalogueSaving = basketCatalogueSaving;
      const items = basket.map(({ item, quantity }) =>
        Object.freeze({
          skuId: item.id,
          sku: item.sku,
          name: item.name,
          packSize: item.packSize,
          quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.unitPrice * quantity
        })
      );
      const snapshot = Object.freeze({
        supplierId: firstItem.supplierId,
        supplierName: firstItem.supplierName,
        fulfillmentMethod: "cluster_delivery" as const,
        subtotal: basketSubtotal,
        deliveryFee,
        catalogueSaving,
        total: basketSubtotal + deliveryFee - catalogueSaving,
        items: Object.freeze(items)
      });

      setConfirmedOrder(snapshot);
      setActiveStep(4);
    });
  }

  async function createAndSubmitOrder() {
    await runStep(4, async () => {
      if (!confirmedOrder) {
        throw new Error("Confirm the order details before submission.");
      }

      let currentOrder = order;
      if (!currentOrder) {
        currentOrder = await api.createOrder({
          supplierId: confirmedOrder.supplierId,
          items: confirmedOrder.items.map((item) => ({
            skuId: item.skuId,
            quantity: item.quantity
          })),
          fulfillmentMethod: confirmedOrder.fulfillmentMethod
        });
        setOrder(currentOrder);
      }

      if (!commercialFactsMatch(currentOrder, confirmedOrder)) {
        throw new Error(
          "The server-priced draft differs from the confirmed screen. It was not submitted."
        );
      }

      if (currentOrder.status === "DRAFT") {
        currentOrder = await api.submitOrder(currentOrder.id);
        setOrder(currentOrder);
      }

      const refreshed = await api.getOrder(currentOrder.id);
      setOrder(refreshed);
      if (refreshed.status !== "AWAITING_FUNDING") {
        throw new Error(
          `The order returned ${refreshed.status.replaceAll(
            "_",
            " "
          )}; no cash intent was created.`
        );
      }

      setActiveStep(5);
      notify("Feature-phone order submitted", {
        detail: `${refreshed.reference} is waiting for independently posted funds.`
      });
    });
  }

  async function recordCashIntent() {
    await runStep(5, async () => {
      if (!order || order.status !== "AWAITING_FUNDING") {
        throw new Error("The submitted order is not waiting for funding.");
      }

      const intent = await api.createAgentFundingIntent(order.id, {
        agentId: FIXED_AGENT.id,
        amount: order.totals.total
      });
      setFundingIntent(intent);
      if (intent.status !== "POSTING_PENDING") {
        throw new Error(
          "Safety check failed: an agent cash intent must remain posting pending."
        );
      }

      setActiveStep(6);
      notify("Cash intent recorded, not paid", {
        detail: `${intent.reference} is waiting for independent Wema confirmation.`
      });
    });
  }

  async function injectCorePosting() {
    await runStep(6, async () => {
      if (!fundingIntent) {
        throw new Error("The agent must record a cash intent first.");
      }

      const posted = await api.confirmAgentFundingIntent(fundingIntent.id);
      setFundingIntent(posted);
      if (posted.status !== "POSTED") {
        throw new Error(
          `The simulated core returned ${posted.status.replaceAll(
            "_",
            " "
          )}; the order remains unconfirmed.`
        );
      }

      if (order) {
        setOrder(await api.getOrder(order.id));
      }
      notify("Independent posting confirmed", {
        detail: `${posted.reference} is now posted in the simulated Wema core.`
      });
    });
  }

  function resetChannel() {
    setActiveStep(1);
    setProfile(null);
    setBasket([]);
    setConfirmedOrder(null);
    setOrder(null);
    setFundingIntent(null);
    setBusyStep(null);
    setActionError(null);
    setActorRole("merchant");
  }

  function renderStepBody() {
    if (activeStep === 1) {
      return (
        <>
          <div className="channel-ussd-copy">
            <strong>WELCOME TO MARKETFLOW</strong>
            <p>Check if this outlet can use the restock service.</p>
            <span>No NIN or BVN will be entered on this demo screen.</span>
          </div>
          <button
            type="button"
            className="channel-ussd-action"
            disabled={!actorMatches || busyStep !== null}
            onClick={() => void checkKyc()}
          >
            {busyStep === 1 ? (
              <Spinner label="Checking simulated KYC" />
            ) : (
              <>
                <ShieldCheck size={17} aria-hidden="true" />
                1 · Check outlet
              </>
            )}
          </button>
        </>
      );
    }

    if (activeStep === 2) {
      return (
        <>
          <div className="channel-ussd-result">
            <CheckCircle2 aria-hidden="true" />
            <div>
              <span>SIMULATED KYC RESPONSE</span>
              <strong>{profile?.kycStatus.replaceAll("_", " ")}</strong>
              <small>
                Tier {profile?.kycTier} · {profile?.businessName}
              </small>
            </div>
          </div>
          <div className="channel-ussd-copy">
            <strong>STANDARD BASKET</strong>
            <p>Load the fixed approved essential-health basket.</p>
            <span>One supplier · permitted stock only</span>
          </div>
          <button
            type="button"
            className="channel-ussd-action"
            disabled={!actorMatches || busyStep !== null}
            onClick={() => void loadStandardBasket()}
          >
            {busyStep === 2 ? (
              <Spinner label="Loading basket" />
            ) : (
              <>
                <PackageCheck size={17} aria-hidden="true" />
                1 · Load basket
              </>
            )}
          </button>
        </>
      );
    }

    if (activeStep === 3) {
      return (
        <>
          <div className="channel-ussd-copy channel-ussd-basket">
            <strong>APPROVED BASKET</strong>
            {basket.map(({ item, quantity }) => (
              <span key={item.id}>
                {quantity} × {item.name}
                <b>{formatMoney(item.unitPrice * quantity)}</b>
              </span>
            ))}
          </div>
          <dl className="channel-ussd-totals">
            <div>
              <dt>Stock</dt>
              <dd>{formatMoney(basketSubtotal)}</dd>
            </div>
            <div>
              <dt>Delivery</dt>
              <dd>{formatMoney(2_500)}</dd>
            </div>
            <div>
              <dt>Recorded price saving</dt>
              <dd>-{formatMoney(basketCatalogueSaving)}</dd>
            </div>
            <div>
              <dt>Confirm total</dt>
              <dd>
                {formatMoney(
                  basketSubtotal +
                    2_500 -
                    basketCatalogueSaving
                )}
              </dd>
            </div>
          </dl>
          <span className="channel-screen-warning">
            Supplier, stock, quantity and amount cannot change after submit.
          </span>
          <button
            type="button"
            className="channel-ussd-action"
            disabled={!actorMatches || busyStep !== null}
            onClick={() => void confirmCommercialFacts()}
          >
            {busyStep === 3 ? (
              <Spinner label="Confirming details" />
            ) : (
              <>
                <LockKeyhole size={17} aria-hidden="true" />
                1 · Confirm details
              </>
            )}
          </button>
        </>
      );
    }

    if (activeStep === 4) {
      return (
        <>
          <div className="channel-ussd-copy">
            <strong>SUBMIT ORDER</strong>
            <p>{confirmedOrder?.supplierName}</p>
            <span>{confirmedOrder?.items.length} approved stock lines</span>
          </div>
          <dl className="channel-ussd-totals">
            <div>
              <dt>Exact total</dt>
              <dd>{formatMoney(confirmedOrder?.total ?? 0)}</dd>
            </div>
            <div>
              <dt>Collection</dt>
              <dd>Gate 2 cluster point</dd>
            </div>
          </dl>
          {order?.status === "DRAFT" && (
            <span className="channel-screen-warning">
              Draft {order.reference} exists but is not submitted. Retry is
              safe.
            </span>
          )}
          <button
            type="button"
            className="channel-ussd-action"
            disabled={!actorMatches || busyStep !== null}
            onClick={() => void createAndSubmitOrder()}
          >
            {busyStep === 4 ? (
              <Spinner label="Submitting order" />
            ) : (
              <>
                <Hash size={17} aria-hidden="true" />
                1 · Create & submit
              </>
            )}
          </button>
        </>
      );
    }

    if (activeStep === 5) {
      return (
        <>
          <div className="channel-ussd-result">
            <CheckCircle2 aria-hidden="true" />
            <div>
              <span>ORDER SUBMITTED</span>
              <strong>{order?.reference}</strong>
              <small>Waiting for funds · {formatMoney(order?.totals.total ?? 0)}</small>
            </div>
          </div>
          <div className="channel-ussd-copy">
            <strong>AGENT CASH INTENT</strong>
            <p>{FIXED_AGENT.name}</p>
            <span>Cash is returned if Wema does not confirm posting.</span>
          </div>
          <button
            type="button"
            className="channel-ussd-action"
            disabled={!actorMatches || busyStep !== null}
            onClick={() => void recordCashIntent()}
          >
            {busyStep === 5 ? (
              <Spinner label="Recording intent" />
            ) : (
              <>
                <Banknote size={17} aria-hidden="true" />
                1 · Record cash intent
              </>
            )}
          </button>
        </>
      );
    }

    return (
      <>
        <div
          className={`channel-ussd-result ${
            fundingIntent?.status === "POSTED"
              ? "channel-ussd-result-posted"
              : "channel-ussd-result-pending"
          }`}
        >
          {fundingIntent?.status === "POSTED" ? (
            <CheckCircle2 aria-hidden="true" />
          ) : (
            <Clock3 aria-hidden="true" />
          )}
          <div>
            <span>AGENT INTENT</span>
            <strong>
              {fundingIntent?.status.replaceAll("_", " ") ??
                "WAITING FOR INTENT"}
            </strong>
            <small>{fundingIntent?.reference ?? order?.reference}</small>
          </div>
        </div>
        {fundingIntent?.status === "POSTED" ? (
          <>
            <div className="channel-ussd-copy">
              <strong>WEMA POSTING CONFIRMED</strong>
              <p>{fundingIntent.customerMessage}</p>
              <span>
                {fundingIntent.postingReference} ·{" "}
                {formatDate(fundingIntent.postedAt, true)}
              </span>
            </div>
            <div className="channel-screen-complete">
              <Check aria-hidden="true" />
              Order is funded
            </div>
          </>
        ) : (
          <>
            <div className="channel-ussd-copy">
              <strong>INDEPENDENT CORE EVENT</strong>
              <p>
                Wema Ops now injects a simulated bank-core posting. The agent
                cannot perform this step.
              </p>
              <span>No posted event means no payment confirmation.</span>
            </div>
            <button
              type="button"
              className="channel-ussd-action"
              disabled={!actorMatches || busyStep !== null || !fundingIntent}
              onClick={() => void injectCorePosting()}
            >
              {busyStep === 6 ? (
                <Spinner label="Posting core event" />
              ) : (
                <>
                  <Landmark size={17} aria-hidden="true" />
                  1 · Inject core posting
                </>
              )}
            </button>
          </>
        )}
      </>
    );
  }

  return (
    <div className="page-stack channels-page">
      <section className="channel-truth-band">
        <div className="channel-truth-primary">
          <span className="channel-truth-icon">
            <Phone aria-hidden="true" />
          </span>
          <div>
            <span>Channel simulation</span>
            <strong>*945# feature-phone restock</strong>
            <small>Six actions · no real identity check or money movement</small>
          </div>
        </div>
        <div className="channel-truth-status">
          <StatusBadge label="Simulated" tone="brand" />
          <StatusBadge label="No real money" tone="warning" />
          <button
            type="button"
            className="button button-secondary"
            onClick={resetChannel}
          >
            <RotateCcw size={17} aria-hidden="true" />
            Restart channel
          </button>
        </div>
      </section>

      <section className="channel-role-band" aria-label="Simulation actor">
        <div className="channel-role-heading">
          <div>
            <span>Acting as</span>
            <strong>{activeRole.label}</strong>
          </div>
          <small>
            Role changes the permitted command; it does not change history.
          </small>
        </div>
        <div className="channel-role-switcher">
          {roles.map((role) => {
            const Icon = role.icon;
            return (
              <button
                type="button"
                key={role.id}
                className={actorRole === role.id ? "active" : ""}
                aria-pressed={actorRole === role.id}
                onClick={() => {
                  setActorRole(role.id);
                  setActionError(null);
                }}
              >
                <Icon size={18} aria-hidden="true" />
                <span>
                  <strong>{role.shortLabel}</strong>
                  <small>{role.detail}</small>
                </span>
              </button>
            );
          })}
        </div>
        {actorRole === "supplier" && (
          <div className="channel-role-note">
            <Truck size={16} aria-hidden="true" />
            Supplier dispatch begins after funding and is intentionally outside
            this cash-posting channel.
          </div>
        )}
      </section>

      <div className="channel-simulator-layout">
        <section className="channel-phone-stage" aria-label="USSD simulator">
          <div className="channel-phone">
            <div className="channel-phone-speaker" aria-hidden="true" />
            <div
              className="channel-phone-screen"
              aria-live="polite"
              aria-busy={busyStep === activeStep}
            >
              <header>
                <span>*945# · MARKETFLOW</span>
                <strong>
                  {activeStep}/6
                </strong>
              </header>
              <div className="channel-screen-title">
                <activeDefinition.icon aria-hidden="true" />
                <div>
                  <span>Step {activeStep}</span>
                  <strong>{activeDefinition.title}</strong>
                </div>
              </div>

              <div
                className={`channel-actor-gate ${
                  actorMatches ? "actor-match" : ""
                }`}
              >
                <requiredRole.icon aria-hidden="true" />
                <span>
                  Required actor
                  <strong>{requiredRole.label}</strong>
                </span>
                {actorMatches ? (
                  <CheckCircle2 aria-label="Correct actor selected" />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActorRole(requiredActor);
                      setActionError(null);
                    }}
                  >
                    Switch
                  </button>
                )}
              </div>

              <div className="channel-phone-content">{renderStepBody()}</div>

              {actionError && (
                <div className="channel-screen-error" role="alert">
                  <CircleAlert aria-hidden="true" />
                  <span>{actionError}</span>
                </div>
              )}
              <footer>
                <FlaskConical size={13} aria-hidden="true" />
                CHANNEL SIMULATION · NO REAL MONEY
              </footer>
            </div>
            <div className="channel-phone-navigation" aria-hidden="true">
              <span />
              <span className="channel-phone-dpad">
                <i />
              </span>
              <span />
            </div>
            <PhoneKeypad />
          </div>
        </section>

        <section className="channel-journey-panel">
          <header className="channel-journey-heading">
            <div>
              <span>Auditable channel journey</span>
              <strong>{completedCount} of 6 outcomes complete</strong>
            </div>
            <div
              className="channel-journey-progress"
              role="progressbar"
              aria-label="Channel journey completion"
              aria-valuemin={0}
              aria-valuemax={6}
              aria-valuenow={completedCount}
            >
              <span style={{ width: `${(completedCount / 6) * 100}%` }} />
            </div>
          </header>

          <ol className="channel-step-list">
            {steps.map((step) => {
              const state = statusForStep(
                step.number,
                profile,
                basket,
                confirmedOrder,
                order,
                fundingIntent
              );
              const StepIcon = step.icon;
              const actor = roleDefinition(step.actor);
              return (
                <li
                  key={step.number}
                  className={`channel-step channel-step-${state} ${
                    activeStep === step.number ? "is-active" : ""
                  }`}
                >
                  <span className="channel-step-index">
                    {state === "complete" ? (
                      <Check size={15} aria-hidden="true" />
                    ) : (
                      step.number
                    )}
                  </span>
                  <span className="channel-step-icon">
                    <StepIcon aria-hidden="true" />
                  </span>
                  <span className="channel-step-copy">
                    <strong>{step.shortTitle}</strong>
                    <small>{actor.label}</small>
                  </span>
                  <span className="channel-step-state">
                    {step.number === 5 && fundingIntent ? (
                      <StatusBadge
                        label={fundingIntent.status.replaceAll("_", " ")}
                        tone={
                          fundingIntent.status === "POSTED"
                            ? "success"
                            : fundingIntent.status === "FAILED"
                              ? "danger"
                              : "warning"
                        }
                      />
                    ) : (
                      <span>
                        {state === "complete"
                          ? "Done"
                          : state === "current"
                            ? "Next"
                            : "Locked"}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="channel-evidence">
            <div>
              <span>KYC</span>
              <strong>
                {profile
                  ? `${profile.kycStatus.replaceAll("_", " ")} · Tier ${
                      profile.kycTier
                    }`
                  : "Not checked"}
              </strong>
              <small>Simulated identity response</small>
            </div>
            <div>
              <span>Order</span>
              <strong>{order?.reference ?? "Not created"}</strong>
              <small>
                {order
                  ? order.status.replaceAll("_", " ")
                  : "No immutable reference"}
              </small>
            </div>
            <div>
              <span>Cash posting</span>
              <strong>
                {fundingIntent?.status.replaceAll("_", " ") ?? "No intent"}
              </strong>
              <small>
                {fundingIntent?.postedAt
                  ? `Posted ${formatDate(fundingIntent.postedAt, true)}`
                  : "Agent intent is not proof of payment"}
              </small>
            </div>
          </div>
        </section>
      </div>

      <section className="channel-control-strip">
        <div>
          <UserRoundCheck aria-hidden="true" />
          <span>
            <strong>Agent records intent</strong>
            The fixed agent cannot declare the cash posted.
          </span>
        </div>
        <div>
          <Clock3 aria-hidden="true" />
          <span>
            <strong>Pending means unpaid</strong>
            The merchant sees a waiting state and keeps the order reference.
          </span>
        </div>
        <div>
          <Landmark aria-hidden="true" />
          <span>
            <strong>Wema confirms independently</strong>
            Only the simulated bank-core event can fund the order.
          </span>
        </div>
      </section>
    </div>
  );
}
