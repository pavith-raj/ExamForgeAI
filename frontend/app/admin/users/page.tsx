"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtectedLayout } from "@/components/ProtectedLayout";
import { PageHeader, StatCard } from "@/components/shared/PageHeader";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  FormField,
  Input,
  LoadingState,
  Select,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, createUser, listDepartments, listUsers, updateUser } from "@/lib/api";
import type { DepartmentOut, Role, UserOut } from "@/lib/types";

const ROLES: Role[] = ["LECTURER", "HOD", "ADMIN"];

function UsersContent() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserOut[]>([]);
  const [departments, setDepartments] = useState<DepartmentOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Role>("LECTURER");
  const [departmentId, setDepartmentId] = useState("");

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [deptError, setDeptError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Deactivate/reactivate confirmation
  const [confirmTarget, setConfirmTarget] = useState<UserOut | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [uData, dData] = await Promise.all([listUsers(), listDepartments()]);
      setUsers(uData);
      setDepartments(dData);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.detail : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [uData, dData] = await Promise.all([listUsers(), listDepartments()]);
        if (!active) return;
        setUsers(uData);
        setDepartments(dData);
      } catch (err) {
        if (active) {
          setLoadError(err instanceof ApiError ? err.detail : "Failed to load users.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const deptMap: Record<string, string> = {};
  for (const d of departments) {
    deptMap[d.id] = d.name;
  }

  const needsDepartment = role === "LECTURER" || role === "HOD";
  const noDepartmentsForRole = needsDepartment && departments.length === 0;
  const activeCount = users.filter((u) => u.is_active).length;

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEmailError(null);
    setPasswordError(null);
    setDeptError(null);
    setSubmitError(null);
    setSubmitSuccess(null);

    const trimmedEmail = email.trim();
    let valid = true;

    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setEmailError("Enter a valid email address.");
      valid = false;
    }
    if (password.length < 10) {
      setPasswordError("Password must be at least 10 characters.");
      valid = false;
    }
    if (needsDepartment && !departmentId) {
      setDeptError("Department is required for LECTURER and HOD roles.");
      valid = false;
    }
    if (!valid) return;

    setSubmitting(true);
    try {
      const created = await createUser({
        email: trimmedEmail,
        password,
        role,
        department_id: needsDepartment ? departmentId : null,
      });
      setEmail("");
      setPassword("");
      setShowPassword(false);
      setDepartmentId("");
      setSubmitSuccess(`Created user ${created.email}.`);
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setSubmitError("A user with this email already exists");
        } else {
          setSubmitError(err.detail);
        }
      } else {
        setSubmitError("Failed to create user.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmToggle(target: UserOut) {
    setTogglingId(target.id);
    setToggleError(null);
    try {
      await updateUser(target.id, { is_active: !target.is_active });
      setConfirmTarget(null);
      await loadAll();
    } catch (err) {
      setToggleError(err instanceof ApiError ? err.detail : "Failed to update user.");
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage institutional accounts, roles, and department assignments."
      />

      {!loading && !loadError && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Total users" value={users.length} />
          <StatCard label="Active accounts" value={activeCount} />
          <StatCard label="Departments" value={departments.length} />
        </div>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Add user</CardTitle>
            <CardDescription>Create a new Administrator, HOD, or Lecturer account.</CardDescription>
          </div>
        </CardHeader>

        {!loading && departments.length === 0 && (
          <Alert variant="warning" className="mb-4">
            No departments exist yet. Create a department before adding lecturers or HODs.{" "}
            <Link href="/admin/departments" className="font-semibold underline underline-offset-4">
              Go to Departments
            </Link>
          </Alert>
        )}

        <form onSubmit={handleCreate} noValidate className="grid gap-4 sm:grid-cols-2">
          <FormField id="u-email" label="Email" error={emailError} errorId="u-email-error">
            <Input
              id="u-email"
              type="email"
              value={email}
              hasError={Boolean(emailError)}
              aria-describedby={emailError ? "u-email-error" : undefined}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@institution.edu"
            />
          </FormField>

          <FormField
            id="u-password"
            label="Temporary password (min 10 chars)"
            error={passwordError}
            errorId="u-password-error"
          >
            <div className="flex gap-2">
              <Input
                id="u-password"
                type={showPassword ? "text" : "password"}
                value={password}
                hasError={Boolean(passwordError)}
                aria-describedby={passwordError ? "u-password-error" : undefined}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? "Hide" : "Show"}
              </Button>
            </div>
          </FormField>

          <FormField id="u-role" label="Role">
            <Select
              id="u-role"
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as Role;
                setRole(nextRole);
                if (nextRole === "ADMIN") {
                  setDepartmentId("");
                  setDeptError(null);
                }
              }}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="u-dept" label="Department" error={deptError} errorId="u-dept-error">
            <Select
              id="u-dept"
              disabled={!needsDepartment || departments.length === 0}
              value={needsDepartment ? departmentId : ""}
              hasError={Boolean(deptError)}
              aria-describedby={deptError ? "u-dept-error" : undefined}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              <option value="">
                {needsDepartment ? "Select a department" : "Not required for ADMIN"}
              </option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" disabled={submitting || noDepartmentsForRole}>
              {submitting ? "Creating..." : "Create user"}
            </Button>
            {noDepartmentsForRole && (
              <span className="text-xs text-text-secondary">
                Create a department before adding LECTURER or HOD users.
              </span>
            )}
          </div>
        </form>

        {submitError && (
          <Alert variant="error" className="mt-4">
            {submitError}
          </Alert>
        )}
        {submitSuccess && (
          <Alert variant="success" className="mt-4">
            {submitSuccess}
          </Alert>
        )}
      </Card>

      <Card className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Directory</CardTitle>
            <CardDescription>All registered user accounts across the institution.</CardDescription>
          </div>
        </CardHeader>

        {toggleError && <Alert variant="error">{toggleError}</Alert>}

        <ConfirmDialog
          open={Boolean(confirmTarget)}
          title="Confirm user status change"
          tone="warning"
          busy={Boolean(confirmTarget && togglingId === confirmTarget.id)}
          onClose={() => setConfirmTarget(null)}
          description={
            confirmTarget ? (
              <span>
                {confirmTarget.is_active ? "Deactivate" : "Reactivate"} user{" "}
                <span className="font-semibold text-text-primary">{confirmTarget.email}</span>?
              </span>
            ) : null
          }
          actions={
            confirmTarget ? (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={togglingId === confirmTarget.id}
                  onClick={() => void handleConfirmToggle(confirmTarget)}
                >
                  {togglingId === confirmTarget.id ? "Updating..." : "Confirm"}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={togglingId === confirmTarget.id}
                  onClick={() => setConfirmTarget(null)}
                >
                  Cancel
                </Button>
              </>
            ) : null
          }
        />

        {loading ? (
          <LoadingState label="Loading users..." />
        ) : loadError ? (
          <Alert
            variant="error"
            action={
              <Button variant="secondary" size="xs" onClick={() => void loadAll()}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : users.length === 0 ? (
          <EmptyState title="No users yet." description="Create the first user account above." />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Email</TableHeaderCell>
                  <TableHeaderCell>Role</TableHeaderCell>
                  <TableHeaderCell>Department</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Action</TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  const deptName = u.department_id ? (deptMap[u.department_id] ?? "None") : "None";
                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">{u.email}</TableCell>
                      <TableCell className="text-text-secondary">{u.role}</TableCell>
                      <TableCell className="text-text-secondary">{deptName}</TableCell>
                      <TableCell>
                        <Badge variant={u.is_active ? "active" : "inactive"}>
                          {u.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {isSelf ? (
                          <span className="text-xs text-text-muted">Current user</span>
                        ) : (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => {
                              setConfirmTarget(u);
                              setToggleError(null);
                            }}
                          >
                            {u.is_active ? "Deactivate" : "Reactivate"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </Card>
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <ProtectedLayout allowedRoles={["ADMIN"]}>
      <UsersContent />
    </ProtectedLayout>
  );
}
