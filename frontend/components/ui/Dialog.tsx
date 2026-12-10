"use client";

import { useEffect, useRef, type ReactNode } from "react";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  tone?: "warning" | "danger" | "default";
  busy?: boolean;
  onClose: () => void;
  actions: ReactNode;
}

const TONE_CLASSES = {
  warning: "border-warning-border bg-warning-bg text-text-primary",
  danger: "border-danger-border bg-danger-bg text-text-primary",
  default: "border-border-strong bg-surface text-text-primary shadow-md",
};

export function ConfirmDialog({
  open,
  title,
  description,
  tone = "default",
  busy = false,
  onClose,
  actions,
}: ConfirmDialogProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      containerRef.current?.focus();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) {
          onClose();
        }
      }}
      className={[
        "rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4",
        "focus:outline-none focus:ring-2 focus:ring-primary",
        TONE_CLASSES[tone],
      ].join(" ")}
    >
      <div className="space-y-1 flex-1 min-w-56">
        <p className="text-sm font-semibold text-text-primary">{title}</p>
        <div className="text-sm text-text-secondary">{description}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
    </div>
  );
}
