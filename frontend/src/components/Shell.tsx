import {
  AlertCircle,
  BookOpenCheck,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  PackagePlus,
  PiggyBank,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Store,
  Smartphone,
  UserCog,
  type LucideIcon
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiRuntime, disablePreviewData } from "../api";
import type { ActorRole, MerchantProfile } from "../types";
import { StatusBadge } from "./ui";

export type RouteKey =
  | "overview"
  | "catalogue"
  | "orders"
  | "channels"
  | "pocket"
  | "finance"
  | "open_banking"
  | "operations";

export interface RouteDefinition {
  key: RouteKey;
  label: string;
  shortLabel: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

export const routes: RouteDefinition[] = [
  {
    key: "overview",
    label: "Overview",
    shortLabel: "Home",
    title: "Good day",
    description: "Your restock position and next actions.",
    icon: LayoutDashboard
  },
  {
    key: "catalogue",
    label: "Create restock",
    shortLabel: "Restock",
    title: "Create restock order",
    description: "Approved stock with recorded prices and suppliers.",
    icon: PackagePlus
  },
  {
    key: "orders",
    label: "Orders",
    shortLabel: "Orders",
    title: "Orders",
    description: "Track funding, dispatch, delivery and verification.",
    icon: ClipboardList
  },
  {
    key: "channels",
    label: "USSD & agent",
    shortLabel: "USSD",
    title: "Feature-phone restocking",
    description: "Simulate USSD ordering and independently posted agent cash-in.",
    icon: Smartphone
  },
  {
    key: "pocket",
    label: "Restock pocket",
    shortLabel: "Pocket",
    title: "Restock pocket",
    description: "Control reserves without losing emergency access.",
    icon: PiggyBank
  },
  {
    key: "finance",
    label: "Receipts & top-up",
    shortLabel: "Finance",
    title: "Receipts & top-up",
    description: "Review the ledger, repayments and any transparent offer.",
    icon: CircleDollarSign
  },
  {
    key: "open_banking",
    label: "Open Banking sandbox",
    shortLabel: "Data",
    title: "Open Banking sandbox",
    description: "Control an optional read-only affordability comparison.",
    icon: BookOpenCheck
  },
  {
    key: "operations",
    label: "Operations console",
    shortLabel: "Ops",
    title: "Market operations",
    description: "Reconciliation, fulfilment and exception control.",
    icon: ShieldCheck
  }
];

interface ShellProps {
  activeRoute: RouteKey;
  onNavigate: (route: RouteKey) => void;
  profile: MerchantProfile | null;
  profileError?: Error | null;
  onRetryProfile?: () => void;
  onResetDemo?: () => Promise<void>;
  actorRole: ActorRole;
  onActorRoleChange: (role: ActorRole) => void;
  children: React.ReactNode;
}

export function Shell({
  activeRoute,
  onNavigate,
  profile,
  profileError,
  onRetryProfile,
  onResetDemo,
  actorRole,
  onActorRoleChange,
  children
}: ShellProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const route = routes.find((item) => item.key === activeRoute) ?? routes[0];
  const merchantRoutes = routes.filter((item) => item.key !== "operations");
  const mobileRoutes = merchantRoutes.filter(
    (item) => item.key !== "open_banking"
  );
  const isOperations = activeRoute === "operations";

  useEffect(() => {
    setProfileOpen(false);
  }, [activeRoute]);

  useEffect(() => {
    if (!profileOpen) return;

    function closeOnOutsidePress(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !profileMenuRef.current?.contains(event.target)
      ) {
        setProfileOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setProfileOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileOpen]);

  return (
    <div className="app-shell">
      <div className="demo-bar">
        <FlaskConical size={15} aria-hidden="true" />
        <strong>Demo environment</strong>
        <span className="demo-truth">Simulated integrations · No real money</span>
        <span className="demo-detail">
          Bank, identity, supplier and Open Banking data are simulated.
        </span>
        {apiRuntime.previewEnabled && (
          <>
            <span className="demo-divider" aria-hidden="true" />
            <span>Local preview data active</span>
            <button type="button" onClick={disablePreviewData}>
              Reconnect API
            </button>
          </>
        )}
      </div>

      <aside className="sidebar">
        <button
          type="button"
          className="brand"
          onClick={() => onNavigate("overview")}
          aria-label="MarketFlow overview"
        >
          <span className="brand-mark" aria-hidden="true">
            M
          </span>
          <span className="brand-copy">
            <strong>MarketFlow</strong>
            <small>by Wema</small>
          </span>
        </button>

        <nav className="primary-nav" aria-label="Merchant navigation">
          <span className="nav-label">Merchant workspace</span>
          {merchantRoutes.map((item) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                key={item.key}
                className={activeRoute === item.key ? "active" : ""}
                onClick={() => onNavigate(item.key)}
                aria-current={activeRoute === item.key ? "page" : undefined}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <nav className="ops-nav" aria-label="Operations navigation">
          <span className="nav-label">Bank workspace</span>
          <button
            type="button"
            className={isOperations ? "active" : ""}
            onClick={() => onNavigate("operations")}
            aria-current={isOperations ? "page" : undefined}
          >
            <ShieldCheck size={19} aria-hidden="true" />
            <span>Operations console</span>
          </button>
        </nav>

        <div className="sidebar-context">
          <Store size={18} aria-hidden="true" />
          <div>
            <span>Current cluster</span>
            <strong>{profile?.marketName ?? "Loading market…"}</strong>
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand-mark" aria-hidden="true">
              M
            </span>
            <strong>MarketFlow</strong>
          </div>
          <div className="page-heading">
            <div className="page-title-row">
              <h1>
                {activeRoute === "overview" && profile
                  ? `Good day, ${profile.firstName}`
                  : route?.title}
              </h1>
              {isOperations && (
                <StatusBadge label="Operator view" tone="brand" />
              )}
            </div>
            <p>{route?.description}</p>
          </div>
          <div className="topbar-actions">
            <label className="actor-switcher">
              <UserCog size={17} aria-hidden="true" />
              <span>Demo actor</span>
              <select
                value={actorRole}
                onChange={(event) =>
                  onActorRoleChange(event.target.value as ActorRole)
                }
                aria-label="Choose demo actor"
              >
                <option value="merchant">Amina · merchant</option>
                <option value="agent">Chinedu · Wema agent</option>
                <option value="supplier">Bisi · supplier</option>
                <option value="wema_ops">Kemi · Wema operations</option>
              </select>
            </label>
            <button
              type="button"
              className="icon-button mobile-ops-button"
              onClick={() =>
                onNavigate(isOperations ? "overview" : "operations")
              }
              aria-label={
                isOperations
                  ? "Return to merchant workspace"
                  : "Open operations console"
              }
              title={
                isOperations
                  ? "Merchant workspace"
                  : "Operations console"
              }
            >
              {isOperations ? (
                <Store size={20} aria-hidden="true" />
              ) : (
                <ShieldCheck size={20} aria-hidden="true" />
              )}
            </button>
            <div className="profile-menu" ref={profileMenuRef}>
              <button
                type="button"
                className="profile-trigger"
                onClick={() => setProfileOpen((value) => !value)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                aria-controls="merchant-profile-menu"
              >
                <span className="avatar">
                  {profile?.firstName?.slice(0, 1) ?? "M"}
                </span>
                <span className="profile-copy">
                  <strong>{profile?.businessName ?? "Merchant account"}</strong>
                  <small>{profile?.stallLabel ?? "Loading profile…"}</small>
                </span>
                <ChevronDown
                  className="profile-chevron"
                  size={16}
                  aria-hidden="true"
                />
              </button>
              {profileOpen && (
                <div
                  className="profile-popover"
                  id="merchant-profile-menu"
                  role="menu"
                >
                  <div>
                    <strong>{profile?.businessName ?? "Merchant"}</strong>
                    <span>{profile?.phoneMasked ?? "Profile unavailable"}</span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => onNavigate("finance")}
                  >
                    <BookOpenCheck size={17} aria-hidden="true" />
                    KYC tier {profile?.kycTier ?? "—"}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => onNavigate("operations")}
                  >
                    <ShieldCheck size={17} aria-hidden="true" />
                    Operations console
                  </button>
                  {onResetDemo && (
                    <button
                      type="button"
                      role="menuitem"
                      className="profile-reset"
                      disabled={resetting}
                      onClick={async () => {
                        setResetting(true);
                        await onResetDemo();
                        setResetting(false);
                      }}
                    >
                      <RotateCcw
                        className={resetting ? "spin" : ""}
                        size={17}
                        aria-hidden="true"
                      />
                      {resetting ? "Resetting demo" : "Reset demo data"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="page-content">
          {profileError && (
            <div className="global-profile-error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>
                <strong>Merchant profile is temporarily unavailable.</strong>
                Transaction views remain available, but verification details
                may be incomplete.
              </span>
              {onRetryProfile && (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={onRetryProfile}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  Retry profile
                </button>
              )}
            </div>
          )}
          {children}
        </div>
      </main>

      {!isOperations && (
        <nav className="mobile-nav" aria-label="Mobile merchant navigation">
          {mobileRoutes.map((item) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                key={item.key}
                className={activeRoute === item.key ? "active" : ""}
                onClick={() => onNavigate(item.key)}
                aria-current={activeRoute === item.key ? "page" : undefined}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
