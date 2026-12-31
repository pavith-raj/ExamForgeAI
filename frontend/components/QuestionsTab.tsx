"use client";

import { useCallback, useEffect, useState } from "react";
import { QuestionPaperUpload } from "@/components/QuestionPaperUpload";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  FormField,
  Input,
  LoadingState,
  Select,
  Textarea,
} from "@/components/ui";
import {
  ApiError,
  createQuestion,
  deleteQuestion,
  getSyllabus,
  listQuestions,
  listSubjectSyllabi,
  updateQuestion,
} from "@/lib/api";
import type { QuestionCreate, QuestionOut, QuestionUpdate } from "@/lib/types";

const PAGE_SIZE = 20;

interface TopicOption {
  id: string;
  label: string;
}

function validateQuestionFields(
  rawText: string,
  rawMarks: string,
): { textError: string | null; marksError: string | null; text: string; marks: number } {
  const trimmed = rawText.trim();
  let textError: string | null = null;
  if (trimmed.length < 5 || trimmed.length > 2000) {
    textError = "Question text must be between 5 and 2000 characters.";
  }

  const parsedMarks = Number(rawMarks.trim());
  let marksError: string | null = null;
  if (!Number.isInteger(parsedMarks) || parsedMarks < 1 || parsedMarks > 100) {
    marksError = "Marks must be a whole number between 1 and 100.";
  }

  return { textError, marksError, text: trimmed, marks: parsedMarks };
}

export function QuestionsTab({ subjectId }: { subjectId: string }) {
  const [topicOptions, setTopicOptions] = useState<TopicOption[]>([]);
  const [topicMap, setTopicMap] = useState<Record<string, string>>({});
  const [hasConfirmedSyllabus, setHasConfirmedSyllabus] = useState(false);

  const [questions, setQuestions] = useState<QuestionOut[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [offset, setOffset] = useState(0);
  const [filterTopicId, setFilterTopicId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create form state
  const [createText, setCreateText] = useState("");
  const [createMarks, setCreateMarks] = useState("10");
  const [createTopicId, setCreateTopicId] = useState("");
  const [createTextErr, setCreateTextErr] = useState<string | null>(null);
  const [createMarksErr, setCreateMarksErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createRetryPayload, setCreateRetryPayload] = useState<QuestionCreate | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editMarks, setEditMarks] = useState("");
  const [editTopicId, setEditTopicId] = useState("");
  const [editTextErr, setEditTextErr] = useState<string | null>(null);
  const [editMarksErr, setEditMarksErr] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editRetryPayload, setEditRetryPayload] = useState<{
    id: string;
    body: QuestionUpdate;
  } | null>(null);

  // Delete state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (targetOffset: number, targetTopicId: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await listQuestions(subjectId, {
          topic_id: targetTopicId || undefined,
          limit: PAGE_SIZE + 1,
          offset: targetOffset,
        });
        setHasNext(data.length > PAGE_SIZE);
        setQuestions(data.slice(0, PAGE_SIZE));
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.detail : "Failed to load questions.");
      } finally {
        setLoading(false);
      }
    },
    [subjectId],
  );

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [syllabi, qData] = await Promise.all([
          listSubjectSyllabi(subjectId),
          listQuestions(subjectId, { limit: PAGE_SIZE + 1, offset: 0 }),
        ]);
        if (!active) return;

        const confirmed = syllabi.filter((s) => s.status === "confirmed");
        setHasConfirmedSyllabus(confirmed.length > 0);
        if (confirmed.length > 0) {
          const details = await Promise.all(confirmed.map((s) => getSyllabus(s.id)));
          if (!active) return;
          const opts: TopicOption[] = [];
          const map: Record<string, string> = {};
          for (const syl of details) {
            for (const mod of syl.modules) {
              for (const topic of mod.topics) {
                const label = `Module ${mod.number}: ${topic.title}`;
                opts.push({ id: topic.id, label });
                map[topic.id] = label;
              }
            }
          }
          setTopicOptions(opts);
          setTopicMap(map);
        }

        setHasNext(qData.length > PAGE_SIZE);
        setQuestions(qData.slice(0, PAGE_SIZE));
      } catch (err) {
        if (active) {
          setLoadError(err instanceof ApiError ? err.detail : "Failed to load questions.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [subjectId]);

  async function submitCreate(payload: QuestionCreate) {
    setCreating(true);
    setCreateError(null);
    setCreateRetryPayload(null);
    setCreateSuccess(null);
    try {
      await createQuestion(subjectId, payload);
      setCreateText("");
      setCreateMarks("10");
      setCreateTopicId("");
      setCreateSuccess("Question added.");
      setOffset(0);
      await loadPage(0, filterTopicId);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 503) {
          setCreateError("The question was not saved because indexing failed. Please try again.");
          setCreateRetryPayload(payload);
        } else if (err.status === 404) {
          setCreateError(err.detail);
          await loadPage(offset, filterTopicId);
        } else {
          setCreateError(err.detail);
        }
      } else {
        setCreateError("Failed to create question.");
      }
    } finally {
      setCreating(false);
    }
  }

  function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { textError, marksError, text, marks } = validateQuestionFields(createText, createMarks);
    setCreateTextErr(textError);
    setCreateMarksErr(marksError);
    if (textError || marksError) return;
    void submitCreate({
      text,
      marks,
      topic_id: createTopicId || null,
    });
  }

  function startEdit(q: QuestionOut) {
    setEditingId(q.id);
    setEditText(q.text);
    setEditMarks(String(q.marks));
    setEditTopicId(q.topic_id ?? "");
    setEditTextErr(null);
    setEditMarksErr(null);
    setEditError(null);
    setEditRetryPayload(null);
  }

  async function submitEdit(questionId: string, payload: QuestionUpdate) {
    setSavingEdit(true);
    setEditError(null);
    setEditRetryPayload(null);
    try {
      await updateQuestion(questionId, payload);
      setEditingId(null);
      await loadPage(offset, filterTopicId);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 503) {
          setEditError("The question was not saved because indexing failed. Please try again.");
          setEditRetryPayload({ id: questionId, body: payload });
        } else if (err.status === 404) {
          setEditingId(null);
          setEditError(err.detail);
          await loadPage(offset, filterTopicId);
        } else {
          setEditError(err.detail);
        }
      } else {
        setEditError("Failed to update question.");
      }
    } finally {
      setSavingEdit(false);
    }
  }

  function handleEditSubmit(e: React.FormEvent<HTMLFormElement>, questionId: string) {
    e.preventDefault();
    const { textError, marksError, text, marks } = validateQuestionFields(editText, editMarks);
    setEditTextErr(textError);
    setEditMarksErr(marksError);
    if (textError || marksError) return;
    void submitEdit(questionId, {
      text,
      marks,
      topic_id: editTopicId || null,
    });
  }

  async function handleConfirmDelete(questionId: string) {
    setDeletingId(questionId);
    setDeleteError(null);
    try {
      await deleteQuestion(questionId);
      setConfirmDeleteId(null);
      const nextOffset = questions.length === 1 && offset > 0 ? Math.max(0, offset - PAGE_SIZE) : offset;
      setOffset(nextOffset);
      await loadPage(nextOffset, filterTopicId);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setConfirmDeleteId(null);
        await loadPage(offset, filterTopicId);
      } else {
        setDeleteError(err instanceof ApiError ? err.detail : "Failed to delete question.");
      }
    } finally {
      setDeletingId(null);
    }
  }

  function handleFilterChange(newTopicId: string) {
    setFilterTopicId(newTopicId);
    setOffset(0);
    void loadPage(0, newTopicId);
  }

  function topicLabel(topicId: string | null): string {
    if (!topicId) return "No topic";
    return topicMap[topicId] ?? "Unknown topic";
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreateSubmit} noValidate className="space-y-4 border-b border-border pb-6">
        <h2 className="text-base font-semibold text-text-primary">Add question</h2>

        <FormField
          id="q-text"
          label="Question text"
          error={createTextErr}
          errorId="q-text-error"
          labelRight={<span className="text-xs text-text-muted">{createText.trim().length} / 2000</span>}
        >
          <Textarea
            id="q-text"
            rows={3}
            value={createText}
            hasError={Boolean(createTextErr)}
            aria-describedby={createTextErr ? "q-text-error" : undefined}
            onChange={(e) => setCreateText(e.target.value)}
            placeholder="Enter the exam question (5 to 2000 characters)"
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-3">
          <FormField
            id="q-marks"
            label="Marks"
            error={createMarksErr}
            errorId="q-marks-error"
          >
            <Input
              id="q-marks"
              type="number"
              min={1}
              max={100}
              value={createMarks}
              hasError={Boolean(createMarksErr)}
              aria-describedby={createMarksErr ? "q-marks-error" : undefined}
              onChange={(e) => setCreateMarks(e.target.value)}
            />
          </FormField>

          <div className="sm:col-span-2">
            <FormField
              id="q-topic"
              label="Topic (optional)"
              hint={!hasConfirmedSyllabus ? "Confirm a syllabus to link questions to topics" : undefined}
            >
              <Select
                id="q-topic"
                value={createTopicId}
                onChange={(e) => setCreateTopicId(e.target.value)}
              >
                <option value="">No topic</option>
                {topicOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </div>

        <Button type="submit" disabled={creating}>
          {creating ? "Saving..." : "Add question"}
        </Button>

        {createError && (
          <Alert
            variant="error"
            action={
              createRetryPayload ? (
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={creating}
                  onClick={() => void submitCreate(createRetryPayload)}
                >
                  Retry
                </Button>
              ) : undefined
            }
          >
            {createError}
          </Alert>
        )}
        {createSuccess && <Alert variant="success">{createSuccess}</Alert>}
      </form>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-text-primary">Questions</h2>
          <div className="flex items-center gap-2.5">
            <label htmlFor="filter-topic" className="text-sm text-text-secondary">
              Filter by topic:
            </label>
            <Select
              id="filter-topic"
              selectSize="sm"
              className="w-auto min-w-48"
              value={filterTopicId}
              onChange={(e) => handleFilterChange(e.target.value)}
            >
              <option value="">All topics</option>
              {topicOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {deleteError && <Alert variant="error">{deleteError}</Alert>}

        {loading ? (
          <LoadingState label="Loading questions..." />
        ) : loadError ? (
          <Alert
            variant="error"
            action={
              <Button variant="secondary" size="xs" onClick={() => void loadPage(offset, filterTopicId)}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : questions.length === 0 ? (
          <EmptyState
            title="No questions yet."
            description="Add your first question to this subject's bank above."
          />
        ) : (
          <div className="space-y-3">
            {questions.map((q) => (
              <div
                key={q.id}
                className="rounded-xl border border-border bg-surface p-4 sm:p-5 space-y-3"
              >
                {editingId === q.id ? (
                  <form
                    onSubmit={(e) => handleEditSubmit(e, q.id)}
                    noValidate
                    className="space-y-4"
                  >
                    <FormField
                      id={`edit-text-${q.id}`}
                      label="Question text"
                      error={editTextErr}
                      errorId={`edit-text-err-${q.id}`}
                      labelRight={
                        <span className="text-xs text-text-muted">{editText.trim().length} / 2000</span>
                      }
                    >
                      <Textarea
                        id={`edit-text-${q.id}`}
                        rows={3}
                        value={editText}
                        hasError={Boolean(editTextErr)}
                        aria-describedby={editTextErr ? `edit-text-err-${q.id}` : undefined}
                        onChange={(e) => setEditText(e.target.value)}
                      />
                    </FormField>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <FormField
                        id={`edit-marks-${q.id}`}
                        label="Marks"
                        error={editMarksErr}
                        errorId={`edit-marks-err-${q.id}`}
                      >
                        <Input
                          id={`edit-marks-${q.id}`}
                          type="number"
                          min={1}
                          max={100}
                          inputSize="sm"
                          value={editMarks}
                          hasError={Boolean(editMarksErr)}
                          aria-describedby={editMarksErr ? `edit-marks-err-${q.id}` : undefined}
                          onChange={(e) => setEditMarks(e.target.value)}
                        />
                      </FormField>

                      <div className="sm:col-span-2">
                        <FormField id={`edit-topic-${q.id}`} label="Topic">
                          <Select
                            id={`edit-topic-${q.id}`}
                            selectSize="sm"
                            value={editTopicId}
                            onChange={(e) => setEditTopicId(e.target.value)}
                          >
                            <option value="">No topic</option>
                            {topicOptions.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </Select>
                        </FormField>
                      </div>
                    </div>

                    {editError && (
                      <Alert
                        variant="error"
                        action={
                          editRetryPayload ? (
                            <Button
                              variant="secondary"
                              size="xs"
                              disabled={savingEdit}
                              onClick={() =>
                                void submitEdit(editRetryPayload.id, editRetryPayload.body)
                              }
                            >
                              Retry
                            </Button>
                          ) : undefined
                        }
                      >
                        {editError}
                      </Alert>
                    )}

                    <div className="flex items-center gap-2">
                      <Button type="submit" size="sm" disabled={savingEdit}>
                        {savingEdit ? "Saving..." : "Save"}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={savingEdit}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="text-sm text-text-primary whitespace-pre-wrap break-words leading-relaxed">
                      {q.text}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-text-secondary">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Badge variant="neutral" showDot={false}>
                          {q.marks} {q.marks === 1 ? "mark" : "marks"}
                        </Badge>
                        <span>{topicLabel(q.topic_id)}</span>
                        <span className="text-text-muted">
                          {new Date(q.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="secondary" size="xs" onClick={() => startEdit(q)}>
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="text-danger hover:bg-danger-bg hover:text-danger"
                          onClick={() => {
                            setConfirmDeleteId(q.id);
                            setDeleteError(null);
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>

                    <ConfirmDialog
                      open={confirmDeleteId === q.id}
                      title="Confirm delete question"
                      tone="danger"
                      busy={deletingId === q.id}
                      onClose={() => setConfirmDeleteId(null)}
                      description="Delete this question? This cannot be undone."
                      actions={
                        <>
                          <Button
                            variant="danger"
                            size="xs"
                            disabled={deletingId === q.id}
                            onClick={() => void handleConfirmDelete(q.id)}
                          >
                            {deletingId === q.id ? "Deleting..." : "Confirm delete"}
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={deletingId === q.id}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      }
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {(offset > 0 || hasNext) && (
          <div className="flex items-center justify-between pt-2">
            {offset > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={() => {
                  const prev = Math.max(0, offset - PAGE_SIZE);
                  setOffset(prev);
                  void loadPage(prev, filterTopicId);
                }}
              >
                Previous
              </Button>
            ) : (
              <span />
            )}
            {hasNext && (
              <Button
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={() => {
                  const next = offset + PAGE_SIZE;
                  setOffset(next);
                  void loadPage(next, filterTopicId);
                }}
              >
                Next
              </Button>
            )}
          </div>
        )}
      </div>

      <QuestionPaperUpload
        subjectId={subjectId}
        topicOptions={topicOptions}
        topicMap={topicMap}
        hasConfirmedSyllabus={hasConfirmedSyllabus}
        onQuestionsAdded={() => void loadPage(0, filterTopicId)}
      />
    </div>
  );
}
