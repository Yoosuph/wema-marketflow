import { CheckCircle2, CircleAlert, ShieldCheck, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { api, apiRuntime } from "./api";
import { Shell, routes, type RouteKey } from "./components/Shell";
import { useResource } from "./hooks";
import type { ActorRole, MerchantProfile } from "./types";
import { CatalogueView } from "./views/CatalogueView";
import { ChannelsView } from "./views/ChannelsView";
import { FinanceView } from "./views/FinanceView";
import { OpenBankingView } from "./views/OpenBankingView";
import { OperationsView } from "./views/OperationsView";
import { OrdersView } from "./views/OrdersView";
import { OverviewView } from "./views/OverviewView";
import { PocketView } from "./views/PocketView";

interface ToastMessage {
  id: number;
  tone: "success" | "error";
  title: string;
  detail?: string;
  exiting?: boolean;
}

interface AppContextValue {
  navigate: (route: RouteKey) => void;
  notify: (
    title: string,
    options?: { tone?: "success" | "error"; detail?: string }
  ) => void;
  profile: MerchantProfile | null;
  actorRole: ActorRole;
  setActorRole: (role: ActorRole) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used within MarketFlow.");
  return value;
}

function routeFromHash(): RouteKey {
  const candidate = window.location.hash.replace(/^#\/?/, "") as RouteKey;
  return routes.some((route) => route.key === candidate)
    ? candidate
    : "overview";
}

export default function App() {
  const [route, setRoute] = useState<RouteKey>(routeFromHash);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimers = useRef(new Map<number, number>());
  const profile = useResource(api.getProfile, []);
  const [actorRole, setActorRoleState] = useState<ActorRole>(
    () => apiRuntime.actorRole
  );

  const setActorRole = useCallback((nextRole: ActorRole) => {
    window.localStorage.setItem("marketflow:actor-role", nextRole);
    setActorRoleState(nextRole);
  }, []);

  useEffect(() => {
    const update = () => setRoute(routeFromHash());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  const navigate = useCallback((next: RouteKey) => {
    if (window.location.hash !== `#/${next}`) {
      window.location.hash = `/${next}`;
    } else {
      setRoute(next);
    }
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    window.scrollTo({
      top: 0,
      behavior: reducedMotion ? "auto" : "smooth"
    });
  }, []);

  const removeToast = useCallback((id: number) => {
    const timer = toastTimers.current.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const dismissToast = useCallback(
    (id: number) => {
      const timer = toastTimers.current.get(id);
      if (timer) window.clearTimeout(timer);
      setToasts((current) =>
        current.map((toast) =>
          toast.id === id ? { ...toast, exiting: true } : toast
        )
      );
      const exitTimer = window.setTimeout(() => removeToast(id), 180);
      toastTimers.current.set(id, exitTimer);
    },
    [removeToast]
  );

  const scheduleToast = useCallback(
    (id: number, delay = 4_500) => {
      const current = toastTimers.current.get(id);
      if (current) window.clearTimeout(current);
      const timer = window.setTimeout(() => dismissToast(id), delay);
      toastTimers.current.set(id, timer);
    },
    [dismissToast]
  );

  const notify = useCallback(
    (
      title: string,
      options: { tone?: "success" | "error"; detail?: string } = {}
    ) => {
      const id = Date.now();
      setToasts((current) =>
        [
          ...current,
          {
            id,
            tone: options.tone ?? "success",
            title,
            detail: options.detail
          }
        ].slice(-4)
      );
      scheduleToast(id);
    },
    [scheduleToast]
  );

  const resetDemo = useCallback(async () => {
    try {
      await api.resetDemo();
      window.location.hash = "/overview";
      window.location.reload();
    } catch (error) {
      notify("Demo reset failed", {
        tone: "error",
        detail:
          error instanceof Error
            ? error.message
            : "The seeded demo could not be restored."
      });
    }
  }, [notify]);

  useEffect(
    () => () => {
      toastTimers.current.forEach((timer) => window.clearTimeout(timer));
      toastTimers.current.clear();
    },
    []
  );

  const context = useMemo(
    () => ({
      navigate,
      notify,
      profile: profile.data,
      actorRole,
      setActorRole
    }),
    [actorRole, navigate, notify, profile.data, setActorRole]
  );

  const view = {
    overview: <OverviewView />,
    catalogue: <CatalogueView />,
    orders: <OrdersView />,
    channels: <ChannelsView />,
    pocket: <PocketView />,
    finance: <FinanceView />,
    open_banking: <OpenBankingView />,
    operations:
      actorRole === "wema_ops" ? (
        <OperationsView />
      ) : (
        <section className="permission-gate">
          <span className="permission-gate-icon">
            <ShieldCheck aria-hidden="true" />
          </span>
          <div>
            <span className="eyebrow">Restricted demo workspace</span>
            <h2>Wema operations access required</h2>
            <p>
              Reconciliation, settlement exceptions and alert resolution are
              separated from merchant, agent and supplier controls.
            </p>
          </div>
          <button
            type="button"
            className="button button-primary"
            onClick={() => setActorRole("wema_ops")}
          >
            Switch to Kemi, Wema operations
          </button>
        </section>
      )
  }[route];

  return (
    <AppContext.Provider value={context}>
      <Shell
        activeRoute={route}
        onNavigate={navigate}
        profile={profile.data}
        profileError={profile.error}
        onRetryProfile={() => void profile.reload()}
        onResetDemo={resetDemo}
        actorRole={actorRole}
        onActorRoleChange={setActorRole}
      >
        <div className="route-stage" key={route}>
          {view}
        </div>
      </Shell>
      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {toasts.map((toast) => (
          <div
            className={`toast toast-${toast.tone}${
              toast.exiting ? " is-leaving" : ""
            }`}
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            onMouseEnter={() => {
              const timer = toastTimers.current.get(toast.id);
              if (timer) window.clearTimeout(timer);
              toastTimers.current.delete(toast.id);
            }}
            onMouseLeave={() => scheduleToast(toast.id, 2_000)}
            onFocus={() => {
              const timer = toastTimers.current.get(toast.id);
              if (timer) window.clearTimeout(timer);
              toastTimers.current.delete(toast.id);
            }}
            onBlur={() => scheduleToast(toast.id, 2_000)}
          >
            {toast.tone === "success" ? (
              <CheckCircle2 aria-hidden="true" />
            ) : (
              <CircleAlert aria-hidden="true" />
            )}
            <div>
              <strong>{toast.title}</strong>
              {toast.detail && <span>{toast.detail}</span>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
