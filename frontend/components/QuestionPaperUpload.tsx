"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  FormField,
  Input,
  LoadingState,
  Select,
  Textarea,
} from "@/components/ui";
import {
  ApiError,
  confirmQuestionPaper,
  deletePreviousQuestion,
  extractQuestionPaper,
  listPreviousQuestions,
  promotePreviousQuestion,
} from "@/lib/api";
import type {
  ExtractedQuestionItem,
  PreviousQuestionOut,
  QuestionPaperDecision,
} from "@/lib/types";

interface TopicOption {
  id: string;
  label: string;
}

interface ReviewItem extends ExtractedQuestionItem {
  topicId: string;
  decision: QuestionPaperDecision;
}

interface QuestionPaperUploadProps {
  subjectId: string;
  topicOptions: TopicOption[];
  topicMap: Record<string, string>;
  hasConfirmedSyllabus: boolean;
  onQuestionsAdded: () => void;
}

export function QuestionPaperUpload({
  subjectId,
  topicOptions,
  topicMap,
  hasConfirmedSyllabus,
  onQuestionsAdded,
}: QuestionPaperUploadProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [usedOcr, setUsedOcr] = useState(false);
  const [sourceFilename, setSourceFilename] = useState("");
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);

  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmSummary, setConfirmSummary] = useState<string | null>(null);

  const [previousQuestions, setPreviousQuestions] = useState<PreviousQuestionOut[]>([]);
  const [loadingPrev, setLoadingPrev] = useState(true);
  const [prevError, setPrevError] = useState<string | null>(null);
  const [promoteTopics, setPromoteTopics] = useState<Record<string, string>>({});
  const [busyPrevId, setBusyPrevId] = useState<string | null>(null);

  const loadPrevious = useCallback(async () => {
    setLoadingPrev(true);
    setPrevError(null);
    try {
      const rows = await listPreviousQuestions(subjectId);
      setPreviousQuestions(rows);
    } catch (err) {
      setPrevError(err instanceof ApiError ? err.detail : "Failed to load reference questions.");
    } finally {
      setLoadingPrev(false);
    }
  }, [subjectId]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const rows = await listPreviousQuestions(subjectId);
        if (active) setPreviousQuestions(rows);
      } catch (err) {
        if (active) {
          setPrevError(
            err instanceof ApiError ? err.detail : "Failed to load reference questions.",
          );
        }
      } finally {
        if (active) setLoadingPrev(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [subjectId]);

  async function handleExtract(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile) {
      setExtractError("Please select a PDF question paper to upload.");
      return;
    }
    setExtractError(null);
    setConfirmError(null);
    setConfirmSummary(null);
    setExtracting(true);
    try {
      const out = await extractQuestionPaper(subjectId, selectedFile);
      setSourceFilename(out.filename);
      setUsedOcr(out.used_ocr);
      setReviewItems(
        out.questions.map((q) => ({
          ...q,
          topicId: q.suggested_topic_id ?? "",
          decision: q.is_duplicate
            ? "reject"
            : q.category === "syllabus_matched"
              ? "approve"
              : "reference",
        })),
      );
      if (out.questions.length === 0) {
        setExtractError("No questions were detected in the uploaded PDF.");
      }
    } catch (err) {
      setExtractError(
        err instanceof ApiError ? err.detail : "Failed to extract questions from PDF.",
      );
    } finally {
      setExtracting(false);
    }
  }

  function updateReviewItem(index: number, patch: Partial<ReviewItem>) {
    setReviewItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  }

  async function handleConfirmReview() {
    if (reviewItems.length === 0) return;
    for (const item of reviewItems) {
      if (item.decision !== "reject") {
        const len = item.text.trim().length;
        if (len < 5 || len > 2000) {
          setConfirmError("Each approved or reference question must be 5 to 2000 characters.");
          return;
        }
        if (!Number.isInteger(item.marks) || item.marks < 1 || item.marks > 100) {
          setConfirmError("Marks must be a whole number between 1 and 100.");
          return;
        }
      }
    }

    setConfirmError(null);
    setConfirmSummary(null);
    setConfirming(true);
    try {
      const res = await confirmQuestionPaper(subjectId, {
        source_filename: sourceFilename || "question_paper.pdf",
        items: reviewItems.map((item) => ({
          question_number: item.question_number,
          text: item.text.trim(),
          marks: item.marks,
          decision: item.decision,
          topic_id: item.topicId || null,
          similarity_score: item.similarity_score,
        })),
      });
      setReviewItems([]);
      setSelectedFile(null);
      setConfirmSummary(
        `Added ${res.approved_created} to Question Bank, saved ${res.references_saved} to Reference, skipped ${res.duplicates_skipped} duplicates, rejected ${res.rejected_count}.`,
      );
      if (res.approved_created > 0) {
        onQuestionsAdded();
      }
      if (res.references_saved > 0) {
        await loadPrevious();
      }
    } catch (err) {
      setConfirmError(err instanceof ApiError ? err.detail : "Failed to save reviewed questions.");
    } finally {
      setConfirming(false);
    }
  }

  async function handlePromote(pq: PreviousQuestionOut) {
    setPrevError(null);
    setBusyPrevId(pq.id);
    const chosenTopic = promoteTopics[pq.id] ?? pq.suggested_topic_id ?? "";
    try {
      await promotePreviousQuestion(pq.id, { topic_id: chosenTopic || null });
      setPreviousQuestions((prev) => prev.filter((item) => item.id !== pq.id));
      onQuestionsAdded();
    } catch (err) {
      setPrevError(
        err instanceof ApiError ? err.detail : "Failed to promote reference question.",
      );
    } finally {
      setBusyPrevId(null);
    }
  }

  async function handleDeletePrevious(pqId: string) {
    setPrevError(null);
    setBusyPrevId(pqId);
    try {
      await deletePreviousQuestion(pqId);
      setPreviousQuestions((prev) => prev.filter((item) => item.id !== pqId));
    } catch (err) {
      setPrevError(
        err instanceof ApiError ? err.detail : "Failed to delete reference question.",
      );
    } finally {
      setBusyPrevId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border border-border rounded-xl p-4 sm:p-5 bg-surface space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-text-primary">
              Upload Previous Question Paper
            </h3>
            <p className="text-xs text-text-secondary">
              Upload a text-based or scanned PDF. Questions are extracted, matched against the
              syllabus, and checked for duplicates before saving.
            </p>
          </div>
          {usedOcr && reviewItems.length > 0 && (
            <Badge variant="primary" showDot={false}>
              OCR Used
            </Badge>
          )}
        </div>

        <form onSubmit={handleExtract} className="flex flex-wrap items-end gap-3">
          <FormField id="qp-pdf-upload" label="Question Paper (PDF)" className="flex-1 min-w-60">
            <Input
              id="qp-pdf-upload"
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            />
          </FormField>
          <Button type="submit" disabled={extracting || !selectedFile}>
            {extracting ? "Extracting..." : "Extract Questions"}
          </Button>
        </form>

        {extractError && <Alert variant="error">{extractError}</Alert>}
        {confirmError && <Alert variant="error">{confirmError}</Alert>}
        {confirmSummary && <Alert variant="success">{confirmSummary}</Alert>}

        {reviewItems.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-border">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium text-text-primary">
                Review Extracted Questions ({reviewItems.length}) — {sourceFilename}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={confirming}
                  onClick={() => setReviewItems([])}
                >
                  Discard All
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={confirming}
                  onClick={() => void handleConfirmReview()}
                >
                  {confirming ? "Saving..." : "Confirm Review"}
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {reviewItems.map((item, idx) => (
                <div
                  key={`${idx}-${item.question_number}`}
                  className="border border-border rounded-xl p-4 bg-background-secondary space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.question_number && (
                        <Badge variant="neutral" showDot={false}>
                          Q{item.question_number}
                        </Badge>
                      )}
                      <Badge
                        variant={item.category === "syllabus_matched" ? "approved" : "pending"}
                        showDot={false}
                      >
                        {item.category === "syllabus_matched"
                          ? "Syllabus Matched"
                          : "Out of Syllabus"}
                      </Badge>
                      {item.similarity_score !== null && (
                        <span className="text-xs text-text-tertiary">
                          {Math.round(item.similarity_score * 100)}% match
                        </span>
                      )}
                      {item.is_duplicate && (
                        <Badge variant="rejected" showDot={false}>
                          Duplicate Detected
                        </Badge>
                      )}
                    </div>
                  </div>

                  <Textarea
                    rows={2}
                    value={item.text}
                    onChange={(e) => updateReviewItem(idx, { text: e.target.value })}
                    aria-label={`Question ${idx + 1} text`}
                  />

                  <div className="grid gap-3 sm:grid-cols-3">
                    <FormField id={`qp-marks-${idx}`} label="Marks">
                      <Input
                        id={`qp-marks-${idx}`}
                        type="number"
                        min={1}
                        max={100}
                        value={item.marks}
                        onChange={(e) =>
                          updateReviewItem(idx, { marks: Number(e.target.value) || 1 })
                        }
                      />
                    </FormField>

                    <FormField id={`qp-topic-${idx}`} label="Syllabus Topic">
                      <Select
                        id={`qp-topic-${idx}`}
                        value={item.topicId}
                        disabled={!hasConfirmedSyllabus}
                        onChange={(e) => updateReviewItem(idx, { topicId: e.target.value })}
                      >
                        <option value="">No topic</option>
                        {topicOptions.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </Select>
                    </FormField>

                    <FormField id={`qp-decision-${idx}`} label="Action">
                      <Select
                        id={`qp-decision-${idx}`}
                        value={item.decision}
                        onChange={(e) =>
                          updateReviewItem(idx, {
                            decision: e.target.value as QuestionPaperDecision,
                          })
                        }
                      >
                        <option value="approve">Approve to Question Bank</option>
                        <option value="reference">Save to Reference (Out of Syllabus)</option>
                        <option value="reject">Reject / Discard</option>
                      </Select>
                    </FormField>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border border-border rounded-xl p-4 sm:p-5 bg-surface space-y-3">
        <div>
          <h3 className="text-base font-semibold text-text-primary">
            Previous Questions / Reference ({previousQuestions.length})
          </h3>
          <p className="text-xs text-text-secondary">
            Out-of-syllabus or saved reference questions from previous papers for future review
            and reuse.
          </p>
        </div>

        {prevError && <Alert variant="error">{prevError}</Alert>}

        {loadingPrev ? (
          <LoadingState label="Loading reference questions..." />
        ) : previousQuestions.length === 0 ? (
          <EmptyState
            title="No reference questions saved."
            description="Unmatched questions saved during question paper review appear here."
          />
        ) : (
          <div className="space-y-3">
            {previousQuestions.map((pq) => {
              const busy = busyPrevId === pq.id;
              const selectedTopic = promoteTopics[pq.id] ?? pq.suggested_topic_id ?? "";
              return (
                <div
                  key={pq.id}
                  className="border border-border rounded-xl p-4 bg-background-secondary space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {pq.question_number && (
                        <Badge variant="neutral" showDot={false}>
                          Q{pq.question_number}
                        </Badge>
                      )}
                      <Badge variant="pending" showDot={false}>
                        {pq.marks} marks
                      </Badge>
                      <span className="text-xs text-text-tertiary">{pq.source_filename}</span>
                      {pq.suggested_topic_id && topicMap[pq.suggested_topic_id] && (
                        <Badge variant="primary" showDot={false}>
                          {topicMap[pq.suggested_topic_id]}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-text-primary whitespace-pre-wrap">{pq.text}</p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Select
                      value={selectedTopic}
                      disabled={busy || !hasConfirmedSyllabus}
                      onChange={(e) =>
                        setPromoteTopics((prev) => ({ ...prev, [pq.id]: e.target.value }))
                      }
                      aria-label="Topic for promoting reference question"
                      className="max-w-xs text-xs"
                    >
                      <option value="">No topic</option>
                      {topicOptions.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      size="xs"
                      disabled={busy}
                      onClick={() => void handlePromote(pq)}
                    >
                      {busy ? "Promoting..." : "Add to Question Bank"}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="danger"
                      disabled={busy}
                      onClick={() => void handleDeletePrevious(pq.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
