import type { HTMLAttributes } from "react";
import type { SemanticStatus } from "@/config/theme";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: SemanticStatus;
  showDot?: boolean;
}

const BADGE_CLASSES: Record<SemanticStatus, string> = {
  approved: "bg-success-bg text-success border-success-border",
  published: "bg-success-bg text-success border-success-border",
  confirmed: "bg-success-bg text-success border-success-border",
  active: "bg-success-bg text-success border-success-border",
  pending: "bg-warning-bg text-warning border-warning-border",
  draft: "bg-warning-bg text-warning border-warning-border",
  rejected: "bg-danger-bg text-danger border-danger-border",
  inactive: "bg-surface-muted text-text-secondary border-border-strong",
  neutral: "bg-surface-muted text-text-secondary border-border",
  primary: "bg-primary-light text-primary border-primary/20",
};

const DOT_CLASSES: Record<SemanticStatus, string> = {
  approved: "bg-success",
  published: "bg-success",
  confirmed: "bg-success",
  active: "bg-success",
  pending: "bg-warning",
  draft: "bg-warning",
  rejected: "bg-danger",
  inactive: "bg-text-muted",
  neutral: "bg-text-secondary",
  primary: "bg-primary",
};

export function Badge({
  variant = "neutral",
  showDot = true,
  className = "",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize leading-tight",
        BADGE_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {showDot && (
        <span aria-hidden="true" className={["h-1.5 w-1.5 rounded-full", DOT_CLASSES[variant]].join(" ")} />
      )}
      {children}
    </span>
  );
}
