"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Badge, Button } from "@/components/ui";
import { BRAND_CONFIG, ROLE_META } from "@/config/theme";
import type { UserOut } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: "users" | "building" | "book";
}

interface AppShellProps {
  user: UserOut;
  homeHref: string;
  navItems: NavItem[];
  onLogout: () => void;
  children: ReactNode;
}

function NavIcon({ icon }: { icon: NavItem["icon"] }) {
  if (icon === "users") {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  if (icon === "building") {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <path d="M9 22v-4h6v4" />
        <path d="M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
    </svg>
  );
}

export function AppShell({ user, homeHref, navItems, onLogout, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const roleMeta = ROLE_META[user.role];

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <Link
          href={homeHref}
          className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-xs"
          >
            E
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-text-primary">
              {BRAND_CONFIG.name}
            </p>
            <p className="truncate text-xs text-text-secondary">{roleMeta.label}</p>
          </div>
        </Link>

        <nav aria-label="Main navigation" className="space-y-1">
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-text-muted">
            Workspace
          </p>
          {navItems.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={[
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors duration-150",
                  active
                    ? "bg-primary-light font-semibold text-primary"
                    : "font-medium text-text-secondary hover:bg-surface-muted hover:text-text-primary",
                ].join(" ")}
              >
                <NavIcon icon={item.icon} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="rounded-2xl border border-border bg-surface-muted/70 p-3.5 space-y-2">
        <p className="text-xs font-medium text-text-primary truncate" title={user.email}>
          {user.email}
        </p>
        <div className="flex items-center justify-between gap-2">
          <Badge variant="primary" showDot={false}>
            {user.role}
          </Badge>
          <button
            type="button"
            onClick={onLogout}
            className="text-xs font-medium text-text-secondary hover:text-text-primary cursor-pointer"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background-secondary text-text-primary">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-border bg-surface">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop + Panel */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-text-primary/30 backdrop-blur-[1px]"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-50 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-surface shadow-lg"
          >
            <div className="flex items-center justify-end px-4 pt-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                Close
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-xl border border-border-strong bg-surface text-text-primary hover:bg-surface-muted cursor-pointer"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M3 12h18M3 6h18M3 18h18" />
                </svg>
              </button>
              <span className="truncate text-sm font-medium text-text-secondary">
                {roleMeta.workspaceTitle}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden sm:inline text-sm text-text-secondary truncate max-w-56">
                {user.email}
              </span>
              <Badge variant="neutral" showDot={false} className="hidden sm:inline-flex">
                {user.role}
              </Badge>
              <Button variant="secondary" size="sm" onClick={onLogout}>
                Log out
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
