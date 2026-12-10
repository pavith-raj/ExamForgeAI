import type { HTMLAttributes } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "muted" | "soft";
  padding?: "none" | "sm" | "md" | "lg";
}

const VARIANT_CLASSES = {
  default: "bg-surface border border-border shadow-xs",
  muted: "bg-surface-muted border border-border",
  soft: "bg-primary-soft border border-primary/15",
};

const PADDING_CLASSES = {
  none: "",
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
};

export function Card({
  variant = "default",
  padding = "md",
  className = "",
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={["rounded-2xl", VARIANT_CLASSES[variant], PADDING_CLASSES[padding], className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={["flex flex-wrap items-start justify-between gap-3 mb-4", className].join(" ")} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={["text-base font-semibold tracking-tight text-text-primary leading-snug", className].join(" ")}
      {...props}
    >
      {children}
    </h2>
  );
}

export function CardDescription({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={["mt-1 text-sm text-text-secondary leading-relaxed", className].join(" ")} {...props}>
      {children}
    </p>
  );
}
