import { CheckCircle2, CircleAlert, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { api } from "./api";
import { Shell, routes, type RouteKey } from "./components/Shell";
import { useResource } from "./hooks";
import type { MerchantProfile } from "./types";
import { CatalogueView } from "./views/CatalogueView";
import { FinanceView } from "./views/FinanceView";
import { OperationsView } from "./views/OperationsView";
import { OrdersView } from "./views/OrdersView";
import { OverviewView } from "./views/OverviewView";
import { PocketView } from "./views/PocketView";

interface ToastMessage {
  id: number;
  tone: "success" | "error";
  title: string;
  detail?: string;
}

interface AppContextValue {
  navigate: (route: RouteKey) => void;
  notify: (
    title: string,
    options?: { tone?: "success" | "error"; detail?: string }
  ) => void;
  profile: MerchantProfile | null;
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
  const profile = useResource(api.getProfile, []);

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
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const removeToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (
      title: string,
      options: { tone?: "success" | "error"; detail?: string } = {}
    ) => {
      const id = Date.now();
      setToasts((current) => [
        ...current,
        {
          id,
          tone: options.tone ?? "success",
          title,
          detail: options.detail
        }
      ]);
      window.setTimeout(() => removeToast(id), 4_500);
    },
    [removeToast]
  );

  const context = useMemo(
    () => ({
      navigate,
      notify,
      profile: profile.data
    }),
    [navigate, notify, profile.data]
  );

  const view = {
    overview: <OverviewView />,
    catalogue: <CatalogueView />,
    orders: <OrdersView />,
    pocket: <PocketView />,
    finance: <FinanceView />,
    operations: <OperationsView />
  }[route];

  return (
    <AppContext.Provider value={context}>
      <Shell
        activeRoute={route}
        onNavigate={navigate}
        profile={profile.data}
      >
        {view}
      </Shell>
      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {toasts.map((toast) => (
          <div className={`toast toast-${toast.tone}`} key={toast.id}>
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
              onClick={() => removeToast(toast.id)}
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

