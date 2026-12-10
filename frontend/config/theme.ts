import type { Role } from "@/lib/types";

/**
 * ExamForge AI — Centralized Theme & Typography Configuration
 *
 * All color values live in `frontend/styles/design-tokens.css` as CSS custom
 * properties and are mapped to Tailwind utilities in `frontend/app/globals.css`.
 * This file provides typed token references, typography presets, and semantic
 * status mappings for TypeScript components.
 */

export const BRAND_CONFIG = {
  name: "ExamForge AI",
  tagline: "Syllabus ingestion and question bank management",
} as const;

export const THEME_CSS_VARS = {
  primary: "var(--color-primary)",
  primaryHover: "var(--color-primary-hover)",
  primaryActive: "var(--color-primary-active)",
  primaryLight: "var(--color-primary-light)",
  primarySoft: "var(--color-primary-soft)",
  background: "var(--color-background)",
  backgroundSecondary: "var(--color-background-secondary)",
  surface: "var(--color-surface)",
  surfaceMuted: "var(--color-surface-muted)",
  textPrimary: "var(--color-text-primary)",
  textSecondary: "var(--color-text-secondary)",
  textMuted: "var(--color-text-muted)",
  border: "var(--color-border)",
  borderStrong: "var(--color-border-strong)",
  success: "var(--color-success)",
  warning: "var(--color-warning)",
  danger: "var(--color-danger)",
  info: "var(--color-info)",
} as const;

/**
 * Standardized typography utility classes for consistent hierarchy across
 * all dashboards, cards, forms, and tables.
 */
export const TYPOGRAPHY = {
  pageHeading: "text-xl sm:text-2xl font-semibold tracking-tight text-text-primary leading-tight",
  sectionHeading: "text-base sm:text-lg font-semibold tracking-tight text-text-primary leading-snug",
  cardTitle: "text-base font-semibold text-text-primary leading-snug",
  body: "text-sm text-text-primary leading-relaxed",
  bodySecondary: "text-sm text-text-secondary leading-relaxed",
  label: "text-sm font-medium text-text-primary leading-snug",
  helper: "text-xs text-text-secondary leading-normal",
  validationError: "text-xs font-medium text-danger leading-normal",
  tableHeader: "text-xs font-semibold uppercase tracking-wider text-text-secondary",
} as const;

export type SemanticStatus =
  | "draft"
  | "confirmed"
  | "published"
  | "approved"
  | "pending"
  | "rejected"
  | "active"
  | "inactive"
  | "neutral"
  | "primary";

/**
 * Maps raw domain status strings (case-insensitive) to semantic Badge variants.
 */
export function mapStatusToVariant(status: string): SemanticStatus {
  switch (status.toLowerCase()) {
    case "confirmed":
    case "published":
    case "approved":
    case "active":
      return "approved";
    case "pending":
    case "draft":
    case "processing":
      return "pending";
    case "rejected":
    case "failed":
      return "rejected";
    case "inactive":
      return "inactive";
    default:
      return "neutral";
  }
}

export const ROLE_META: Record<
  Role,
  { label: string; workspaceTitle: string; description: string }
> = {
  ADMIN: {
    label: "Administrator",
    workspaceTitle: "Institution Administration",
    description: "Manage departments, user accounts, and institutional access.",
  },
  HOD: {
    label: "Head of Department",
    workspaceTitle: "Department Oversight",
    description: "Oversee department subjects, syllabi, and question banks.",
  },
  LECTURER: {
    label: "Lecturer",
    workspaceTitle: "Teaching Workspace",
    description: "Manage your subjects, upload syllabi, and curate exam questions.",
  },
};
