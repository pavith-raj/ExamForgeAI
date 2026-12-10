import type { ReactNode } from "react";

export type AlertVariant = "error" | "success" | "warning" | "info";

export interface AlertProps {
  variant?: AlertVariant;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

const ALERT_CLASSES: Record<AlertVariant, string> = {
  error: "border-danger-border bg-danger-bg text-danger",
  success: "border-success-border bg-success-bg text-success",
  warning: "border-warning-border bg-warning-bg text-warning",
  info: "border-info-border bg-info-bg text-info",
};

export function Alert({ variant = "info", children, action, className = "" }: AlertProps) {
  const role = variant === "error" || variant === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      className={[
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed",
        ALERT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex-1 min-w-0">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
