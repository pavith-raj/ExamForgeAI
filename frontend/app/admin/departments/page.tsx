"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedLayout } from "@/components/ProtectedLayout";
import { PageHeader, StatCard } from "@/components/shared/PageHeader";
import {
  Alert,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  FormField,
  Input,
  LoadingState,
} from "@/components/ui";
import { ApiError, createDepartment, listDepartments } from "@/lib/api";
import type { DepartmentOut } from "@/lib/types";

function DepartmentsContent() {
  const [departments, setDepartments] = useState<DepartmentOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listDepartments();
      setDepartments(data);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.detail : "Failed to load departments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const data = await listDepartments();
        if (active) setDepartments(data);
      } catch (err) {
        if (active) {
          setLoadError(err instanceof ApiError ? err.detail : "Failed to load departments.");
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

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNameError(null);
    setSubmitError(null);
    setSubmitSuccess(null);

    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 100) {
      setNameError("Department name must be between 1 and 100 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await createDepartment({ name: trimmed });
      setName("");
      setSubmitSuccess(`Created department "${created.name}".`);
      await loadDepartments();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setSubmitError("A department with this name already exists");
        } else {
          setSubmitError(err.detail);
        }
      } else {
        setSubmitError("Failed to create department.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Departments"
        description="Organize academic departments across your institution."
      />

      {!loading && !loadError && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Total departments" value={departments.length} />
        </div>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Create department</CardTitle>
            <CardDescription>Add a new academic department for lecturers and HODs.</CardDescription>
          </div>
        </CardHeader>

        <form onSubmit={handleCreate} noValidate className="flex flex-wrap items-start gap-3">
          <div className="flex-1 min-w-56">
            <FormField
              id="dept-name"
              label="Department name"
              error={nameError}
              errorId="dept-name-error"
            >
              <Input
                id="dept-name"
                type="text"
                value={name}
                hasError={Boolean(nameError)}
                aria-describedby={nameError ? "dept-name-error" : undefined}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Computer Science"
              />
            </FormField>
          </div>

          <div className="sm:pt-6">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create department"}
            </Button>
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

      <Card>
        <CardHeader>
          <div>
            <CardTitle>All departments</CardTitle>
            <CardDescription>Active academic departments in your institution.</CardDescription>
          </div>
        </CardHeader>

        {loading ? (
          <LoadingState label="Loading departments..." />
        ) : loadError ? (
          <Alert
            variant="error"
            action={
              <Button variant="secondary" size="xs" onClick={() => void loadDepartments()}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : departments.length === 0 ? (
          <EmptyState
            title="No departments yet."
            description="Create your first department using the form above."
          />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            {departments.map((dept) => (
              <li
                key={dept.id}
                className="flex items-center justify-between bg-surface px-4 py-3.5 text-sm font-medium text-text-primary hover:bg-surface-muted/60 transition-colors"
              >
                <span>{dept.name}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function AdminDepartmentsPage() {
  return (
    <ProtectedLayout allowedRoles={["ADMIN"]}>
      <DepartmentsContent />
    </ProtectedLayout>
  );
}
