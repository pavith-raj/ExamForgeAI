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
import { ROLE_META } from "@/config/theme";
import { useAuth } from "@/contexts/AuthContext";
import {
  ApiError,
  assignSubjectLecturer,
  createSubject,
  deleteSubject,
  listDepartmentLecturers,
  listSubjects,
  unassignSubjectLecturer,
  updateSubject,
} from "@/lib/api";
import type { SubjectOut, UserOut } from "@/lib/types";

function SubjectsContent() {
  const { user } = useAuth();
  const isHod = user?.role === "HOD";

  const [subjects, setSubjects] = useState<SubjectOut[]>([]);
  const [lecturers, setLecturers] = useState<UserOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SubjectOut | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [selectedLecturerBySubject, setSelectedLecturerBySubject] = useState<
    Record<string, string>
  >({});
  const [assigningSubjectId, setAssigningSubjectId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [subjs, lecs] = await Promise.all([
        listSubjects(),
        isHod ? listDepartmentLecturers() : Promise.resolve([]),
      ]);
      setSubjects(subjs);
      setLecturers(lecs);
    } catch (err) {
      if (err instanceof ApiError) {
        setLoadError(err.detail);
      } else {
        setLoadError("Failed to load subjects.");
      }
    } finally {
      setLoading(false);
    }
  }, [isHod]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [subjs, lecs] = await Promise.all([
          listSubjects(),
          isHod ? listDepartmentLecturers() : Promise.resolve([]),
        ]);
        if (active) {
          setSubjects(subjs);
          setLecturers(lecs);
        }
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
  }, [isHod]);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isHod) return;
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
      await loadData();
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

  function startEdit(subject: SubjectOut) {
    setActionError(null);
    setEditingId(subject.id);
    setEditCode(subject.code);
    setEditName(subject.name);
  }

  async function handleSaveEdit(subjectId: string) {
    const trimmedCode = editCode.trim();
    const trimmedName = editName.trim();
    if (!trimmedCode || !trimmedName) {
      setActionError("Subject code and name cannot be empty.");
      return;
    }
    setActionError(null);
    setSavingEdit(true);
    try {
      const updated = await updateSubject(subjectId, {
        code: trimmedCode,
        name: trimmedName,
      });
      setSubjects((prev) => prev.map((s) => (s.id === subjectId ? updated : s)));
      setEditingId(null);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : "Failed to update subject.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setActionError(null);
    setDeleting(true);
    try {
      await deleteSubject(deleteTarget.id);
      setSubjects((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : "Failed to delete subject.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleAssignLecturer(subjectId: string) {
    const lecturerId = selectedLecturerBySubject[subjectId];
    if (!lecturerId) return;
    setActionError(null);
    setAssigningSubjectId(subjectId);
    try {
      const updated = await assignSubjectLecturer(subjectId, lecturerId);
      setSubjects((prev) => prev.map((s) => (s.id === subjectId ? updated : s)));
      setSelectedLecturerBySubject((prev) => ({ ...prev, [subjectId]: "" }));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : "Failed to assign lecturer.");
    } finally {
      setAssigningSubjectId(null);
    }
  }

  async function handleUnassignLecturer(subjectId: string, lecturerId: string) {
    setActionError(null);
    setAssigningSubjectId(subjectId);
    try {
      const updated = await unassignSubjectLecturer(subjectId, lecturerId);
      setSubjects((prev) => prev.map((s) => (s.id === subjectId ? updated : s)));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.detail : "Failed to remove lecturer.");
    } finally {
      setAssigningSubjectId(null);
    }
  }

  const roleInfo = user ? ROLE_META[user.role] : null;
  const pageDescription = isHod
    ? "Create, edit, delete, and assign department subjects to lecturers."
    : (roleInfo?.description ?? "Access your assigned subjects, syllabi, and question banks.");

  return (
    <div className="space-y-6">
      <PageHeader title="Subjects" description={pageDescription} />

      {!loading && !loadError && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label={isHod ? "Department subjects" : "Assigned subjects"}
            value={subjects.length}
          />
          {isHod && <StatCard label="Department lecturers" value={lecturers.length} />}
        </div>
      )}

      {isHod && (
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
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Subject catalog</CardTitle>
            <CardDescription>
              {isHod
                ? "Manage department subjects and assign lecturers."
                : "Select an assigned subject to manage its syllabus, questions, and semantic search."}
            </CardDescription>
          </div>
        </CardHeader>

        {actionError && (
          <Alert variant="error" className="mb-4">
            {actionError}
          </Alert>
        )}

        {loading ? (
          <LoadingState label="Loading subjects..." />
        ) : loadError ? (
          <Alert
            variant="error"
            action={
              <Button variant="secondary" size="xs" onClick={() => void loadData()}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : subjects.length === 0 ? (
          <EmptyState
            title={isHod ? "No subjects yet." : "No assigned subjects yet."}
            description={
              isHod
                ? "Create your first subject using the form above."
                : "Ask your HOD to assign subjects to your account."
            }
          />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Code</TableHeaderCell>
                  <TableHeaderCell>Name</TableHeaderCell>
                  {isHod && <TableHeaderCell>Assigned lecturers</TableHeaderCell>}
                  <TableHeaderCell className="text-right">
                    {isHod ? "Actions" : "Workspace"}
                  </TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {subjects.map((subject) => {
                  const isEditing = editingId === subject.id;
                  const assignedIds = new Set(subject.assigned_lecturers.map((l) => l.id));
                  const availableLecturers = lecturers.filter((l) => !assignedIds.has(l.id));
                  const selectedLecturer = selectedLecturerBySubject[subject.id] ?? "";
                  const busyAssign = assigningSubjectId === subject.id;

                  return (
                    <TableRow key={subject.id}>
                      <TableCell>
                        {isEditing ? (
                          <Input
                            type="text"
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                            className="w-28"
                            aria-label="Edit subject code"
                          />
                        ) : (
                          <Link
                            href={`/subjects/${subject.id}`}
                            className="inline-flex items-center hover:opacity-80"
                          >
                            <Badge variant="primary" showDot={false}>
                              {subject.code}
                            </Badge>
                          </Link>
                        )}
                      </TableCell>
                      <TableCell className="font-medium">
                        {isEditing ? (
                          <Input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            aria-label="Edit subject name"
                          />
                        ) : (
                          <Link
                            href={`/subjects/${subject.id}`}
                            className="text-text-primary hover:text-primary hover:underline underline-offset-4 transition-colors"
                          >
                            {subject.name}
                          </Link>
                        )}
                      </TableCell>
                      {isHod && (
                        <TableCell>
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {subject.assigned_lecturers.length === 0 ? (
                                <span className="text-xs text-text-tertiary">Unassigned</span>
                              ) : (
                                subject.assigned_lecturers.map((lec) => (
                                  <span
                                    key={lec.id}
                                    className="inline-flex items-center gap-1 rounded-full bg-background-secondary px-2.5 py-0.5 text-xs text-text-secondary border border-border"
                                  >
                                    {lec.email}
                                    <button
                                      type="button"
                                      disabled={busyAssign}
                                      onClick={() =>
                                        void handleUnassignLecturer(subject.id, lec.id)
                                      }
                                      className="ml-0.5 text-text-tertiary hover:text-danger disabled:opacity-50"
                                      aria-label={`Remove ${lec.email} from ${subject.code}`}
                                    >
                                      &times;
                                    </button>
                                  </span>
                                ))
                              )}
                            </div>
                            {availableLecturers.length > 0 && (
                              <div className="flex items-center gap-2">
                                <Select
                                  value={selectedLecturer}
                                  disabled={busyAssign}
                                  onChange={(e) =>
                                    setSelectedLecturerBySubject((prev) => ({
                                      ...prev,
                                      [subject.id]: e.target.value,
                                    }))
                                  }
                                  aria-label={`Assign lecturer to ${subject.code}`}
                                  className="max-w-xs text-xs"
                                >
                                  <option value="">Assign lecturer...</option>
                                  {availableLecturers.map((lec) => (
                                    <option key={lec.id} value={lec.id}>
                                      {lec.email}
                                    </option>
                                  ))}
                                </Select>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="secondary"
                                  disabled={busyAssign || !selectedLecturer}
                                  onClick={() => void handleAssignLecturer(subject.id)}
                                >
                                  Assign
                                </Button>
                              </div>
                            )}
                          </div>
                        </TableCell>
                      )}
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-2 justify-end">
                          {isHod && isEditing ? (
                            <>
                              <Button
                                type="button"
                                size="xs"
                                disabled={savingEdit}
                                onClick={() => void handleSaveEdit(subject.id)}
                              >
                                {savingEdit ? "Saving..." : "Save"}
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                disabled={savingEdit}
                                onClick={() => setEditingId(null)}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <>
                              <Link
                                href={`/subjects/${subject.id}`}
                                className="text-xs font-medium text-primary hover:text-primary-hover hover:underline underline-offset-4"
                              >
                                Open &rarr;
                              </Link>
                              {isHod && (
                                <>
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="secondary"
                                    onClick={() => startEdit(subject)}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="danger"
                                    onClick={() => setDeleteTarget(subject)}
                                  >
                                    Delete
                                  </Button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete subject"
        description={
          deleteTarget
            ? `Delete ${deleteTarget.code} (${deleteTarget.name})? This will also remove its syllabi, questions, and lecturer assignments.`
            : ""
        }
        tone="danger"
        busy={deleting}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        actions={
          <>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </>
        }
      />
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
