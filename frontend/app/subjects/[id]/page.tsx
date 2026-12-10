"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ProtectedLayout } from "@/components/ProtectedLayout";
import { QuestionsTab } from "@/components/QuestionsTab";
import { SearchTab } from "@/components/SearchTab";
import { SyllabusTab } from "@/components/SyllabusTab";
import { Alert, Badge, Button, Card, LoadingState } from "@/components/ui";
import { ApiError, getSubject } from "@/lib/api";
import type { SubjectOut } from "@/lib/types";

type TabKey = "syllabus" | "questions" | "search";

const TABS: { key: TabKey; label: string }[] = [
  { key: "syllabus", label: "Syllabus" },
  { key: "questions", label: "Questions" },
  { key: "search", label: "Search" },
];

function parseTab(raw: string | null): TabKey {
  if (raw === "questions" || raw === "search") return raw;
  return "syllabus";
}

function SubjectDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const subjectId = params.id;
  const activeTab = parseTab(searchParams.get("tab"));

  const [subject, setSubject] = useState<SubjectOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSubject = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setError(null);
    try {
      const data = await getSubject(subjectId);
      setSubject(data);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setNotFound(true);
        } else {
          setError(err.detail);
        }
      } else {
        setError("Failed to load subject.");
      }
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const data = await getSubject(subjectId);
        if (active) setSubject(data);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError) {
          if (err.status === 404) {
            setNotFound(true);
          } else {
            setError(err.detail);
          }
        } else {
          setError("Failed to load subject.");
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

  function selectTab(tab: TabKey) {
    router.replace(`/subjects/${subjectId}?tab=${tab}`);
  }

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      selectTab(TABS[(idx + 1) % TABS.length].key);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      selectTab(TABS[(idx - 1 + TABS.length) % TABS.length].key);
    }
  }

  if (loading) {
    return (
      <Card>
        <LoadingState label="Loading subject..." />
      </Card>
    );
  }

  if (notFound) {
    return (
      <Card className="space-y-3">
        <h1 className="text-xl font-semibold text-text-primary">Subject not found</h1>
        <p className="text-sm text-text-secondary">
          This subject does not exist or is not accessible to your account.
        </p>
        <Link
          href="/subjects"
          className="inline-block text-sm font-medium text-primary hover:text-primary-hover hover:underline underline-offset-4"
        >
          &larr; Back to subjects
        </Link>
      </Card>
    );
  }

  if (error || !subject) {
    return (
      <Alert
        variant="error"
        action={
          <Button variant="secondary" size="xs" onClick={() => void loadSubject()}>
            Retry
          </Button>
        }
      >
        {error ?? "Failed to load subject."}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <Card padding="md" className="pb-0 sm:pb-0">
        <Link
          href="/subjects"
          className="inline-flex items-center gap-1 text-sm font-medium text-text-secondary hover:text-primary transition-colors"
        >
          &larr; Back to subjects
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Badge variant="primary" showDot={false}>
            {subject.code}
          </Badge>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-text-primary">
            {subject.name}
          </h1>
        </div>

        <div className="mt-5 flex border-b border-border gap-6 overflow-x-auto" role="tablist">
          {TABS.map((tab, idx) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(tab.key)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={[
                  "pb-3 text-sm whitespace-nowrap transition-colors cursor-pointer border-b-2 -mb-px",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-t",
                  active
                    ? "border-primary font-semibold text-primary"
                    : "border-transparent font-medium text-text-secondary hover:text-text-primary",
                ].join(" ")}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        {activeTab === "syllabus" && <SyllabusTab subjectId={subject.id} />}
        {activeTab === "questions" && <QuestionsTab subjectId={subject.id} />}
        {activeTab === "search" && <SearchTab subjectId={subject.id} />}
      </Card>
    </div>
  );
}

export default function SubjectDetailPage() {
  return (
    <ProtectedLayout allowedRoles={["LECTURER", "HOD"]}>
      <Suspense
        fallback={
          <Card>
            <LoadingState label="Loading subject..." />
          </Card>
        }
      >
        <SubjectDetailContent />
      </Suspense>
    </ProtectedLayout>
  );
}
