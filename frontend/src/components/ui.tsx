import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  CircleOff,
  FlaskConical,
  Inbox,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
  type LucideIcon
} from "lucide-react";
import type {
  AlertSeverity,
  IntegrationMode,
  OrderStatus,
  StockStatus
} from "../types";

export function formatMoney(value: number, compact = false) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
    notation: compact ? "compact" : "standard"
  }).format(value);
}

export function formatDate(value: string | null, includeTime = false) {
  if (!value) return "Not yet";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: includeTime ? undefined : "numeric",
    hour: includeTime ? "numeric" : undefined,
    minute: includeTime ? "2-digit" : undefined
  }).format(new Date(value));
}

export function formatRelative(value: string) {
  const delta = new Date(value).getTime() - Date.now();
  const minutes = Math.round(delta / 60_000);
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
}

type StatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"
  | "brand";

interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  dot?: boolean;
}

export function StatusBadge({
  label,
  tone = "neutral",
  dot = true
}: StatusBadgeProps) {
  return (
    <span className={`status-badge status-${tone}`}>
      {dot && <span className="status-dot" aria-hidden="true" />}
      {label}
    </span>
  );
}

const orderLabels: Record<OrderStatus, string> = {
  DRAFT: "Draft",
  AWAITING_FUNDING: "Needs funding",
  FUNDED: "Funded",
  DISPATCHED: "In transit",
  DELIVERED: "Delivered",
  VERIFIED: "Verified",
  REFUND_PENDING: "Refund pending",
  CANCELLED: "Cancelled",
  DISPUTED: "Disputed",
  RESOLVED: "Resolved"
};

const orderTones: Record<OrderStatus, StatusTone> = {
  DRAFT: "neutral",
  AWAITING_FUNDING: "warning",
  FUNDED: "info",
  DISPATCHED: "brand",
  DELIVERED: "warning",
  VERIFIED: "success",
  REFUND_PENDING: "warning",
  CANCELLED: "neutral",
  DISPUTED: "danger",
  RESOLVED: "success"
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <StatusBadge label={orderLabels[status]} tone={orderTones[status]} />
  );
}

export function StockStatusBadge({ status }: { status: StockStatus }) {
  const configuration: Record<
    StockStatus,
    { label: string; tone: StatusTone }
  > = {
    in_stock: { label: "In stock", tone: "success" },
    low_stock: { label: "Low stock", tone: "warning" },
    out_of_stock: { label: "Out of stock", tone: "neutral" }
  };
  const current = configuration[status];
  return <StatusBadge label={current.label} tone={current.tone} />;
}

export function SeverityIcon({
  severity
}: {
  severity: AlertSeverity;
}) {
  const map: Record<AlertSeverity, LucideIcon> = {
    critical: AlertCircle,
    warning: TriangleAlert,
    info: AlertCircle
  };
  const Icon = map[severity];
  return <Icon aria-hidden="true" />;
}

interface SectionHeadingProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function SectionHeading({
  title,
  description,
  action
}: SectionHeadingProps) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="section-action">{action}</div>}
    </div>
  );
}

export function PageSkeleton({
  rows = 4,
  label = "Loading MarketFlow data"
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div className="skeleton-page" role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div className="skeleton skeleton-title" />
      <div className="skeleton-metrics">
        <div className="skeleton skeleton-metric" />
        <div className="skeleton skeleton-metric" />
        <div className="skeleton skeleton-metric" />
      </div>
      {Array.from({ length: rows }).map((_, index) => (
        <div className="skeleton skeleton-row" key={index} />
      ))}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  error: Error;
  onRetry: () => void;
  onPreview?: () => void;
}

export function ErrorState({
  title = "This view could not load",
  error,
  onRetry,
  onPreview
}: ErrorStateProps) {
  return (
    <div className="state-panel state-error" role="alert">
      <CircleOff aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{error.message}</p>
        <div className="state-actions">
          <button className="button button-secondary" onClick={onRetry}>
            <RefreshCw size={17} aria-hidden="true" />
            Try again
          </button>
          {onPreview && (
            <button className="button button-quiet" onClick={onPreview}>
              <FlaskConical size={17} aria-hidden="true" />
              Load preview data
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox
}: EmptyStateProps) {
  return (
    <div className="state-panel state-empty">
      <Icon aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        {action}
      </div>
    </div>
  );
}

export function ProgressBar({
  value,
  max,
  label
}: {
  value: number;
  max: number;
  label: string;
}) {
  const percentage = max <= 0 ? 0 : Math.min(100, (value / max) * 100);
  return (
    <div
      className="progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      aria-label={label}
    >
      <span style={{ width: `${percentage}%` }} />
    </div>
  );
}

export function InlineNotice({
  title,
  children,
  tone = "info"
}: {
  title: string;
  children: React.ReactNode;
  tone?: "info" | "warning" | "success";
}) {
  const Icon = tone === "success" ? CheckCircle2 : TriangleAlert;
  return (
    <div className={`inline-notice notice-${tone}`}>
      <Icon aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </div>
  );
}

export function SimulationTag({
  mode,
  source
}: {
  mode: IntegrationMode;
  source?: string;
}) {
  if (mode !== "simulated") return null;
  return (
    <span
      className="simulation-tag"
      title={source ? `Simulated source: ${source}` : "Simulated data"}
    >
      <FlaskConical size={13} aria-hidden="true" />
      Simulated
    </span>
  );
}

export function IconLink({
  label,
  onClick
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button className="text-link" onClick={onClick}>
      {label}
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}

export function Spinner({ label = "Working" }: { label?: string }) {
  return (
    <>
      <LoaderCircle className="spin" size={17} aria-hidden="true" />
      <span>{label}</span>
    </>
  );
}

interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  children: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
}

export function Modal({
  open,
  title,
  description,
  children,
  onClose,
  footer
}: ModalProps) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <div>
            <h2 id="modal-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
            title="Close"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </section>
    </div>
  );
}

