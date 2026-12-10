"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SyllabusEditor } from "@/components/SyllabusEditor";
import { Alert, Badge, Button, EmptyState, LoadingState } from "@/components/ui";
import { mapStatusToVariant } from "@/config/theme";
import { ApiError, listSubjectSyllabi, uploadSyllabus } from "@/lib/api";
import type { SyllabusSummaryOut } from "@/lib/types";

const MAX_BYTES = 10 * 1024 * 1024;

export function SyllabusTab({ subjectId }: { subjectId: string }) {
  const [syllabi, setSyllabi] = useState<SyllabusSummaryOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadSyllabi = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listSubjectSyllabi(subjectId);
      setSyllabi(data);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.detail : "Failed to load syllabi.");
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const data = await listSubjectSyllabi(subjectId);
        if (active) setSyllabi(data);
      } catch (err) {
        if (active) {
          setLoadError(err instanceof ApiError ? err.detail : "Failed to load syllabi.");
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

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUploadError(null);

    if (!selectedFile) {
      setUploadError("Please choose a .pdf or .docx file.");
      return;
    }

    const lowerName = selectedFile.name.toLowerCase();
    if (!lowerName.endsWith(".pdf") && !lowerName.endsWith(".docx")) {
      setUploadError("Only .pdf and .docx files are supported.");
      return;
    }

    if (selectedFile.size > MAX_BYTES) {
      setUploadError("File exceeds maximum size of 10 MB.");
      return;
    }

    setUploading(true);
    try {
      const created = await uploadSyllabus(subjectId, selectedFile);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadSyllabi();
      setSelectedId(created.id);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setUploadError("Subject not found");
        } else {
          setUploadError(err.detail);
        }
      } else {
        setUploadError("Upload failed. Please try again.");
      }
    } finally {
      setUploading(false);
    }
  }

  if (selectedId) {
    return (
      <SyllabusEditor
        syllabusId={selectedId}
        onBack={() => setSelectedId(null)}
        onStatusChanged={() => void loadSyllabi()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleUpload} className="space-y-4 border-b border-border pb-6">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Upload syllabus</h2>
          <p className="mt-1 text-sm text-text-secondary">
            Upload a .pdf or .docx document (max 10 MB) to extract modules and topics.
          </p>
        </div>

        <div>
          <label htmlFor="syllabus-file" className="sr-only">
            Syllabus file (.pdf or .docx, max 10 MB)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <input
              id="syllabus-file"
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx"
              disabled={uploading}
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="text-sm text-text-secondary file:mr-3 file:rounded-xl file:border file:border-border-strong file:bg-surface-muted file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-text-primary hover:file:bg-border/60 file:cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            <Button type="submit" disabled={uploading}>
              {uploading ? "Uploading..." : "Upload"}
            </Button>
          </div>
        </div>

        {uploading && (
          <Alert variant="info">
            Extracting modules and topics, this can take up to a minute
          </Alert>
        )}
        {uploadError && <Alert variant="error">{uploadError}</Alert>}
      </form>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Uploaded syllabi</h2>
        {loading ? (
          <LoadingState label="Loading syllabi..." />
        ) : loadError ? (
          <Alert
            variant="error"
            action={
              <Button variant="secondary" size="xs" onClick={() => void loadSyllabi()}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : syllabi.length === 0 ? (
          <EmptyState
            title="No syllabi uploaded yet."
            description="Upload a PDF or DOCX syllabus above to get started."
          />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            {syllabi.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="flex w-full items-center justify-between gap-3 bg-surface px-4 py-3.5 text-left text-sm hover:bg-surface-muted/70 transition-colors cursor-pointer"
                >
                  <span className="font-medium text-primary hover:underline underline-offset-4 truncate">
                    {item.filename}
                  </span>
                  <Badge variant={mapStatusToVariant(item.status)}>{item.status}</Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
