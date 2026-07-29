import {
  Bell,
  BookOpenCheck,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  PackagePlus,
  PiggyBank,
  ShieldCheck,
  Store,
  type LucideIcon
} from "lucide-react";
import { useState } from "react";
import { apiRuntime, disablePreviewData } from "../api";
import type { MerchantProfile } from "../types";
import { StatusBadge } from "./ui";

export type RouteKey =
  | "overview"
  | "catalogue"
  | "orders"
  | "pocket"
  | "finance"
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
  children: React.ReactNode;
}

export function Shell({
  activeRoute,
  onNavigate,
  profile,
  children
}: ShellProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const route = routes.find((item) => item.key === activeRoute) ?? routes[0];
  const merchantRoutes = routes.filter((item) => item.key !== "operations");
  const isOperations = activeRoute === "operations";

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
            <button
              type="button"
              className="icon-button notification-button"
              aria-label="Notifications"
              title="Notifications"
            >
              <Bell size={20} aria-hidden="true" />
              <span aria-hidden="true" />
            </button>
            <div className="profile-menu">
              <button
                type="button"
                className="profile-trigger"
                onClick={() => setProfileOpen((value) => !value)}
                aria-expanded={profileOpen}
              >
                <span className="avatar">
                  {profile?.firstName?.slice(0, 1) ?? "M"}
                </span>
                <span className="profile-copy">
                  <strong>{profile?.businessName ?? "Merchant account"}</strong>
                  <small>{profile?.stallLabel ?? "Loading profile…"}</small>
                </span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              {profileOpen && (
                <div className="profile-popover">
                  <div>
                    <strong>{profile?.businessName ?? "Merchant"}</strong>
                    <span>{profile?.phoneMasked ?? "Profile unavailable"}</span>
                  </div>
                  <button type="button" onClick={() => onNavigate("finance")}>
                    <BookOpenCheck size={17} aria-hidden="true" />
                    KYC tier {profile?.kycTier ?? "—"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("operations")}
                  >
                    <ShieldCheck size={17} aria-hidden="true" />
                    Operations console
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="page-content">{children}</div>
      </main>

      {!isOperations && (
        <nav className="mobile-nav" aria-label="Mobile merchant navigation">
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
