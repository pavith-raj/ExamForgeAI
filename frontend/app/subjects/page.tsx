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
  EmptyState,
  FormField,
  Input,
  LoadingState,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui";
import { ROLE_META } from "@/config/theme";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, createSubject, listSubjects } from "@/lib/api";
import type { SubjectOut } from "@/lib/types";

function SubjectsContent() {
  const { user } = useAuth();
  const [subjects, setSubjects] = useState<SubjectOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadSubjects = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listSubjects();
      setSubjects(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setLoadError(err.detail);
      } else {
        setLoadError("Failed to load subjects.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const data = await listSubjects();
        if (active) setSubjects(data);
      } catch (err) {
        if (active) {
          setLoadError(err instanceof ApiError ? err.detail : "Failed to load subjects.");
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
    setCodeError(null);
    setNameError(null);
    setSubmitError(null);
    setSubmitSuccess(null);

    const trimmedCode = code.trim();
    const trimmedName = name.trim();
    let valid = true;

    if (trimmedCode.length < 1 || trimmedCode.length > 20) {
      setCodeError("Code must be between 1 and 20 characters.");
      valid = false;
    }
    if (trimmedName.length < 1 || trimmedName.length > 200) {
      setNameError("Name must be between 1 and 200 characters.");
      valid = false;
    }
    if (!valid) return;

    setSubmitting(true);
    try {
      const created = await createSubject({ code: trimmedCode, name: trimmedName });
      setCode("");
      setName("");
      setSubmitSuccess(`Created subject ${created.code}.`);
      await loadSubjects();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setSubmitError("A subject with this code already exists");
        } else {
          setSubmitError(err.detail);
        }
      } else {
        setSubmitError("Failed to create subject.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const roleInfo = user ? ROLE_META[user.role] : null;
  const pageDescription =
    user?.role === "HOD"
      ? "Oversee department subjects, syllabi, and question banks."
      : (roleInfo?.description ?? "Manage your subjects, syllabi, and question banks.");

  return (
    <div className="space-y-6">
      <PageHeader title="Subjects" description={pageDescription} />

      {!loading && !loadError && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label={user?.role === "HOD" ? "Department subjects" : "My subjects"}
            value={subjects.length}
          />
        </div>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Create subject</CardTitle>
            <CardDescription>Register a new course code and subject title.</CardDescription>
          </div>
        </CardHeader>

        <form onSubmit={handleCreate} noValidate className="grid gap-4 sm:grid-cols-3">
          <FormField
            id="subject-code"
            label="Code"
            error={codeError}
            errorId="subject-code-error"
          >
            <Input
              id="subject-code"
              type="text"
              value={code}
              hasError={Boolean(codeError)}
              aria-describedby={codeError ? "subject-code-error" : undefined}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. CS101"
            />
          </FormField>

          <FormField
            id="subject-name"
            label="Name"
            error={nameError}
            errorId="subject-name-error"
          >
            <Input
              id="subject-name"
              type="text"
              value={name}
              hasError={Boolean(nameError)}
              aria-describedby={nameError ? "subject-name-error" : undefined}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Intro to Computer Science"
            />
          </FormField>

          <div className="flex items-start sm:pt-7">
            <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
              {submitting ? "Creating..." : "Create subject"}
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
            <CardTitle>Subject catalog</CardTitle>
            <CardDescription>Select a subject to manage its syllabus, questions, and semantic search.</CardDescription>
          </div>
        </CardHeader>

        {loading ? (
          <LoadingState label="Loading subjects..." />
        ) : loadError ? (
          <Alert
            variant="error"
            action={
              <Button variant="secondary" size="xs" onClick={() => void loadSubjects()}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : subjects.length === 0 ? (
          <EmptyState
            title="No subjects yet."
            description="Create your first subject using the form above."
          />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Code</TableHeaderCell>
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell className="text-right">Workspace</TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {subjects.map((subject) => (
                  <TableRow key={subject.id}>
                    <TableCell>
                      <Link
                        href={`/subjects/${subject.id}`}
                        className="inline-flex items-center hover:opacity-80"
                      >
                        <Badge variant="primary" showDot={false}>
                          {subject.code}
                        </Badge>
                      </Link>
                    </TableCell>
                    <TableCell className="font-medium">
                      <Link
                        href={`/subjects/${subject.id}`}
                        className="text-text-primary hover:text-primary hover:underline underline-offset-4 transition-colors"
                      >
                        {subject.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/subjects/${subject.id}`}
                        className="text-xs font-medium text-primary hover:text-primary-hover hover:underline underline-offset-4"
                      >
                        Open &rarr;
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </Card>
    </div>
  );
}

export default function SubjectsPage() {
  return (
    <ProtectedLayout allowedRoles={["LECTURER", "HOD"]}>
      <SubjectsContent />
    </ProtectedLayout>
  );
}
