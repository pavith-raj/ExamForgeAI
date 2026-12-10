"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingState,
} from "@/components/ui";
import { mapStatusToVariant } from "@/config/theme";
import { ApiError, confirmSyllabus, getSyllabus, updateSyllabus } from "@/lib/api";
import type { SyllabusOut, SyllabusStructure } from "@/lib/types";

interface DraftTopic {
  key: string;
  title: string;
  description: string;
}

interface DraftModule {
  key: string;
  number: string;
  title: string;
  topics: DraftTopic[];
}

function toDraftModules(syl: SyllabusOut): DraftModule[] {
  return syl.modules.map((m) => ({
    key: m.id,
    number: String(m.number),
    title: m.title,
    topics: m.topics.map((t) => ({
      key: t.id,
      title: t.title,
      description: t.description,
    })),
  }));
}

interface SyllabusEditorProps {
  syllabusId: string;
  onBack: () => void;
  onStatusChanged: () => void;
}

export function SyllabusEditor({ syllabusId, onBack, onStatusChanged }: SyllabusEditorProps) {
  const [syllabus, setSyllabus] = useState<SyllabusOut | null>(null);
  const [modules, setModules] = useState<DraftModule[]>([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showConfirmBox, setShowConfirmBox] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const data = await getSyllabus(syllabusId);
        if (!active) return;
        setSyllabus(data);
        setModules(toDraftModules(data));
        setDirty(false);
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.detail : "Failed to load syllabus.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [syllabusId]);

  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [dirty]);

  async function reloadSyllabus() {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getSyllabus(syllabusId);
      setSyllabus(data);
      setModules(toDraftModules(data));
      setDirty(false);
      setShowConfirmBox(false);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.detail : "Failed to load syllabus.");
    } finally {
      setLoading(false);
    }
  }

  function handleBackClick() {
    if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) {
      return;
    }
    onBack();
  }

  function addModule() {
    const usedNums = modules
      .map((m) => Number.parseInt(m.number, 10))
      .filter((n) => Number.isInteger(n) && n > 0);
    const nextNum = usedNums.length > 0 ? Math.max(...usedNums) + 1 : 1;
    setModules((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        number: String(nextNum),
        title: "",
        topics: [{ key: crypto.randomUUID(), title: "", description: "" }],
      },
    ]);
    setDirty(true);
    setActionSuccess(null);
  }

  function removeModule(modKey: string) {
    setModules((prev) => prev.filter((m) => m.key !== modKey));
    setDirty(true);
    setActionSuccess(null);
  }

  function updateModuleField(modKey: string, field: "number" | "title", value: string) {
    setModules((prev) => prev.map((m) => (m.key === modKey ? { ...m, [field]: value } : m)));
    setDirty(true);
    setActionSuccess(null);
  }

  function addTopic(modKey: string) {
    setModules((prev) =>
      prev.map((m) =>
        m.key === modKey
          ? {
              ...m,
              topics: [
                ...m.topics,
                { key: crypto.randomUUID(), title: "", description: "" },
              ],
            }
          : m,
      ),
    );
    setDirty(true);
    setActionSuccess(null);
  }

  function removeTopic(modKey: string, topicKey: string) {
    setModules((prev) =>
      prev.map((m) =>
        m.key === modKey ? { ...m, topics: m.topics.filter((t) => t.key !== topicKey) } : m,
      ),
    );
    setDirty(true);
    setActionSuccess(null);
  }

  function updateTopicField(
    modKey: string,
    topicKey: string,
    field: "title" | "description",
    value: string,
  ) {
    setModules((prev) =>
      prev.map((m) =>
        m.key === modKey
          ? {
              ...m,
              topics: m.topics.map((t) => (t.key === topicKey ? { ...t, [field]: value } : t)),
            }
          : m,
      ),
    );
    setDirty(true);
    setActionSuccess(null);
  }

  function validateAndBuildStructure(): SyllabusStructure | null {
    const seenNumbers = new Set<number>();
    const outModules: SyllabusStructure["modules"] = [];

    for (let i = 0; i < modules.length; i++) {
      const m = modules[i];
      const num = Number(m.number.trim());
      if (!Number.isInteger(num) || num < 1) {
        setValidationError(`Module ${i + 1}: module number must be a positive integer.`);
        return null;
      }
      if (seenNumbers.has(num)) {
        setValidationError(`Duplicate module number ${num}. Module numbers must be unique.`);
        return null;
      }
      seenNumbers.add(num);

      const modTitle = m.title.trim();
      if (!modTitle) {
        setValidationError(`Module ${num}: module title cannot be empty.`);
        return null;
      }

      const outTopics: SyllabusStructure["modules"][number]["topics"] = [];
      for (let j = 0; j < m.topics.length; j++) {
        const t = m.topics[j];
        const topicTitle = t.title.trim();
        if (!topicTitle) {
          setValidationError(`Module ${num}, topic ${j + 1}: topic title cannot be empty.`);
          return null;
        }
        outTopics.push({ title: topicTitle, description: t.description.trim() });
      }

      outModules.push({ number: num, title: modTitle, topics: outTopics });
    }

    return { modules: outModules };
  }

  async function handleSave() {
    setValidationError(null);
    setActionError(null);
    setActionSuccess(null);

    const structure = validateAndBuildStructure();
    if (!structure) return;

    setSaving(true);
    try {
      const updated = await updateSyllabus(syllabusId, structure);
      setSyllabus(updated);
      setModules(toDraftModules(updated));
      setDirty(false);
      setActionSuccess("Draft saved.");
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.detail);
        if (err.status === 409) {
          await reloadSyllabus();
          onStatusChanged();
        }
      } else {
        setActionError("Failed to save syllabus.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirm() {
    setActionError(null);
    setActionSuccess(null);
    setConfirming(true);
    try {
      const res = await confirmSyllabus(syllabusId);
      setShowConfirmBox(false);
      await reloadSyllabus();
      onStatusChanged();
      setActionSuccess(`Syllabus confirmed. Created ${res.chunks_created} searchable chunks.`);
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.detail);
        if (err.status === 409) {
          await reloadSyllabus();
          onStatusChanged();
        }
      } else {
        setActionError("Failed to confirm syllabus.");
      }
    } finally {
      setConfirming(false);
    }
  }

  if (loading) {
    return <LoadingState label="Loading syllabus..." />;
  }

  if (loadError || !syllabus) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="text-sm font-medium text-text-secondary hover:text-primary transition-colors cursor-pointer"
        >
          &larr; Back to syllabi
        </button>
        <Alert
          variant="error"
          action={
            <Button variant="secondary" size="xs" onClick={() => void reloadSyllabus()}>
              Retry
            </Button>
          }
        >
          {loadError ?? "Failed to load syllabus."}
        </Alert>
      </div>
    );
  }

  const isConfirmed = syllabus.status === "confirmed";
  const totalTopics = modules.reduce((acc, m) => acc + m.topics.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleBackClick}
            className="text-sm font-medium text-text-secondary hover:text-primary transition-colors cursor-pointer"
          >
            &larr; Back to syllabi
          </button>
          <h2 className="text-lg font-semibold text-text-primary">{syllabus.filename}</h2>
          <Badge variant={mapStatusToVariant(syllabus.status)}>{syllabus.status}</Badge>
          {!isConfirmed && dirty && (
            <Badge variant="neutral" showDot={false}>
              Unsaved changes
            </Badge>
          )}
        </div>

        {!isConfirmed && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={addModule}
              disabled={saving || confirming}
            >
              Add module
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleSave()}
              disabled={saving || confirming}
            >
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button
              variant="success"
              size="sm"
              onClick={() => setShowConfirmBox(true)}
              disabled={dirty || totalTopics === 0 || saving || confirming}
              title={
                dirty
                  ? "Save your changes before confirming"
                  : totalTopics === 0
                    ? "Add at least one topic before confirming"
                    : "Confirm syllabus"
              }
            >
              Confirm
            </Button>
          </div>
        )}
      </div>

      {!isConfirmed && (dirty || totalTopics === 0) && (
        <p className="text-xs text-text-secondary">
          {dirty
            ? "Save your changes before confirming."
            : "Add at least one topic before confirming."}
        </p>
      )}

      {validationError && <Alert variant="error">{validationError}</Alert>}
      {actionError && <Alert variant="error">{actionError}</Alert>}
      {actionSuccess && <Alert variant="success">{actionSuccess}</Alert>}

      <ConfirmDialog
        open={showConfirmBox && !isConfirmed}
        title="Confirm syllabus"
        tone="warning"
        busy={confirming}
        onClose={() => setShowConfirmBox(false)}
        description={
          <div className="space-y-1.5">
            <p>
              Confirming creates the searchable index, and the syllabus structure can no longer be
              edited afterwards.
            </p>
            {confirming && (
              <p className="font-medium text-warning">
                Creating the search index. The first time can take a minute.
              </p>
            )}
          </div>
        }
        actions={
          <>
            <Button
              variant="success"
              size="sm"
              onClick={() => void handleConfirm()}
              disabled={confirming}
            >
              {confirming ? "Confirming..." : "Confirm and create index"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowConfirmBox(false)}
              disabled={confirming}
            >
              Cancel
            </Button>
          </>
        }
      />

      {isConfirmed ? (
        <div className="space-y-4">
          {syllabus.modules.map((mod) => (
            <div key={mod.id} className="rounded-xl border border-border bg-surface p-5">
              <h3 className="font-semibold text-text-primary">
                Module {mod.number}: {mod.title}
              </h3>
              <ul className="mt-3 space-y-1.5 pl-5 text-sm text-text-secondary list-disc">
                {mod.topics.map((topic) => (
                  <li key={topic.id}>
                    <span className="font-medium text-text-primary">{topic.title}</span>
                    {topic.description ? ` — ${topic.description}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : modules.length === 0 ? (
        <EmptyState
          title="No modules yet."
          description='Click "Add module" to begin structuring this syllabus.'
        />
      ) : (
        <div className="space-y-4">
          {modules.map((mod) => (
            <div key={mod.key} className="rounded-xl border border-border bg-surface p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-24">
                  <label
                    htmlFor={`mod-num-${mod.key}`}
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    Module #
                  </label>
                  <Input
                    id={`mod-num-${mod.key}`}
                    type="number"
                    min={1}
                    inputSize="sm"
                    value={mod.number}
                    onChange={(e) => updateModuleField(mod.key, "number", e.target.value)}
                  />
                </div>
                <div className="flex-1 min-w-48">
                  <label
                    htmlFor={`mod-title-${mod.key}`}
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    Module title
                  </label>
                  <Input
                    id={`mod-title-${mod.key}`}
                    type="text"
                    inputSize="sm"
                    value={mod.title}
                    onChange={(e) => updateModuleField(mod.key, "title", e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => addTopic(mod.key)}>
                    + Topic
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeModule(mod.key)}
                    className="text-danger hover:bg-danger-bg hover:text-danger"
                  >
                    Remove module
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5 pl-4 border-l-2 border-border">
                {mod.topics.map((topic) => (
                  <div key={topic.key} className="grid gap-2.5 sm:grid-cols-12 items-center">
                    <div className="sm:col-span-4">
                      <label htmlFor={`topic-title-${topic.key}`} className="sr-only">
                        Topic title
                      </label>
                      <Input
                        id={`topic-title-${topic.key}`}
                        type="text"
                        inputSize="sm"
                        placeholder="Topic title"
                        value={topic.title}
                        onChange={(e) =>
                          updateTopicField(mod.key, topic.key, "title", e.target.value)
                        }
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label htmlFor={`topic-desc-${topic.key}`} className="sr-only">
                        Topic description
                      </label>
                      <Input
                        id={`topic-desc-${topic.key}`}
                        type="text"
                        inputSize="sm"
                        placeholder="One-line description (optional)"
                        value={topic.description}
                        onChange={(e) =>
                          updateTopicField(mod.key, topic.key, "description", e.target.value)
                        }
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeTopic(mod.key, topic.key)}
                        className="text-danger hover:bg-danger-bg hover:text-danger"
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
