"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, EmptyState, FormField, Input, Select } from "@/components/ui";
import { ApiError, searchSubject } from "@/lib/api";
import type { SearchResultOut } from "@/lib/types";

const K_OPTIONS = Array.from({ length: 20 }, (_, i) => i + 1);

export function SearchTab({ subjectId }: { subjectId: string }) {
  const [query, setQuery] = useState("");
  const [k, setK] = useState(5);
  const [queryError, setQueryError] = useState<string | null>(null);

  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [results, setResults] = useState<SearchResultOut[]>([]);
  const [error, setError] = useState<{ status: number | null; message: string } | null>(null);
  const [lastSearch, setLastSearch] = useState<{ q: string; k: number } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function executeSearch(trimmedQ: string, selectedK: number) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    setLastSearch({ q: trimmedQ, k: selectedK });
    setSearching(true);
    setError(null);

    try {
      const data = await searchSubject(subjectId, trimmedQ, selectedK, controller.signal);
      if (seq !== requestSeqRef.current) return;
      setResults(data);
      setHasSearched(true);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (err instanceof DOMException && err.name === "AbortError") return;

      if (err instanceof ApiError) {
        if (err.status === 404) {
          setError({ status: 404, message: "Subject not found" });
        } else {
          setError({ status: err.status, message: err.detail });
        }
      } else {
        setError({ status: null, message: "Search failed. Please try again." });
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setSearching(false);
      }
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setQueryError(null);

    const trimmed = query.trim();
    if (trimmed.length < 1 || trimmed.length > 500) {
      setQueryError("Query must be between 1 and 500 characters.");
      return;
    }

    void executeSearch(trimmed, k);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} noValidate className="space-y-4 border-b border-border pb-6">
        <div className="grid gap-4 sm:grid-cols-12 items-start">
          <div className="sm:col-span-8">
            <FormField
              id="search-q"
              label="Search query"
              error={queryError}
              errorId="search-q-error"
              labelRight={<span className="text-xs text-text-muted">{query.trim().length} / 500</span>}
            >
              <Input
                id="search-q"
                type="text"
                value={query}
                hasError={Boolean(queryError)}
                aria-describedby={queryError ? "search-q-error" : undefined}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search confirmed syllabus topics..."
              />
            </FormField>
          </div>

          <div className="sm:col-span-2">
            <FormField id="search-k" label="Results">
              <Select
                id="search-k"
                value={k}
                onChange={(e) => setK(Number(e.target.value))}
              >
                {K_OPTIONS.map((val) => (
                  <option key={val} value={val}>
                    {val}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <div className="sm:col-span-2 sm:pt-7">
            <Button type="submit" disabled={searching} fullWidth>
              {searching ? "Searching..." : "Search"}
            </Button>
          </div>
        </div>

        {searching && (
          <Alert variant="info">
            Searching... the first search can take a minute while the model loads.
          </Alert>
        )}
      </form>

      {error ? (
        error.status === 404 ? (
          <Alert variant="error">
            <p>{error.message}</p>
            <Link
              href="/subjects"
              className="mt-2 inline-block font-semibold underline underline-offset-4"
            >
              Back to subjects
            </Link>
          </Alert>
        ) : (
          <Alert
            variant="error"
            action={
              error.status !== 422 && lastSearch ? (
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={searching}
                  onClick={() => void executeSearch(lastSearch.q, lastSearch.k)}
                >
                  Retry
                </Button>
              ) : undefined
            }
          >
            {error.message}
          </Alert>
        )
      ) : !hasSearched ? (
        <EmptyState
          title="Semantic syllabus search"
          description="Search looks across the confirmed syllabus topics of this subject."
        />
      ) : results.length === 0 ? (
        <EmptyState
          title="No matching topics"
          description="Make sure a syllabus is confirmed, or try different words."
        />
      ) : (
        <div className="space-y-3">
          {results.map((item) => (
            <div
              key={item.chunk_id}
              className="rounded-xl border border-border bg-surface p-4 space-y-2 hover:border-border-strong transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-text-primary">
                  Module {item.module_number}: {item.topic_title}
                </h3>
                <Badge variant="neutral" showDot={false}>
                  Similarity: {item.score.toFixed(3)}
                </Badge>
              </div>
              <p className="text-sm text-text-secondary whitespace-pre-wrap break-words leading-relaxed">
                {item.text}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
