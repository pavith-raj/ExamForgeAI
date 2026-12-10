"use client";

import { useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { AppShell, type NavItem } from "@/components/layout/AppShell";
import { LoadingState } from "@/components/ui";
import { roleHomePath, useAuth } from "@/contexts/AuthContext";
import type { Role } from "@/lib/types";

interface ProtectedLayoutProps {
  children: React.ReactNode;
  allowedRoles?: Role[];
}

function ProtectedLayoutInner({ children, allowedRoles }: ProtectedLayoutProps) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      router.replace(roleHomePath(user.role));
    }
  }, [user, loading, allowedRoles, router]);

  if (loading || !user || (allowedRoles && !allowedRoles.includes(user.role))) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-secondary">
        <LoadingState label="Checking session..." />
      </div>
    );
  }

  const navItems: NavItem[] =
    user.role === "ADMIN"
      ? [
          { href: "/admin/users", label: "Users", icon: "users" },
          { href: "/admin/departments", label: "Departments", icon: "building" },
        ]
      : [{ href: "/subjects", label: "Subjects", icon: "book" }];

  return (
    <AppShell
      user={user}
      homeHref={roleHomePath(user.role)}
      navItems={navItems}
      onLogout={logout}
    >
      {children}
    </AppShell>
  );
}

export function ProtectedLayout({ children, allowedRoles }: ProtectedLayoutProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background-secondary">
          <LoadingState label="Checking session..." />
        </div>
      }
    >
      <ProtectedLayoutInner allowedRoles={allowedRoles}>{children}</ProtectedLayoutInner>
    </Suspense>
  );
}
