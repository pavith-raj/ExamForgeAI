import type {
  DepartmentCreate,
  DepartmentOut,
  PreviousQuestionOut,
  QuestionCreate,
  QuestionOut,
  QuestionPaperConfirmIn,
  QuestionPaperConfirmOut,
  QuestionPaperExtractOut,
  QuestionUpdate,
  SearchResultOut,
  SubjectCreate,
  SubjectOut,
  SubjectUpdate,
  SyllabusConfirmOut,
  SyllabusOut,
  SyllabusStructure,
  SyllabusSummaryOut,
  TokenOut,
  UserCreate,
  UserOut,
  UserUpdate,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const TOKEN_KEY = "examforge_access_token";

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(TOKEN_KEY);
}

function extractDetail(payload: unknown, fallback: string): string {
  if (typeof payload !== "object" || payload === null) return fallback;
  const record = payload as Record<string, unknown>;
  const detail = record.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === "object" && item !== null && "msg" in item) {
          const msg = (item as Record<string, unknown>).msg;
          return typeof msg === "string" ? msg : "";
        }
        return "";
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join("; ");
  }
  return fallback;
}

interface RequestOptions {
  method?: string;
  body?: BodyInit | null;
  headers?: Record<string, string>;
  skipAuthRedirect?: boolean;
  signal?: AbortSignal;
}

async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body ?? null,
    signal: options.signal,
  });

  if (res.status === 401 && !options.skipAuthRedirect) {
    clearStoredToken();
    if (unauthorizedHandler) {
      unauthorizedHandler();
    } else if (typeof window !== "undefined" && window.location.pathname !== "/login") {
      window.location.href = "/login";
    }
    throw new ApiError(401, "Session expired. Please sign in again.");
  }

  if (res.status === 204) {
    return undefined as T;
  }

  let parsed: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const fallback = `Request failed (${res.status})`;
    throw new ApiError(res.status, extractDetail(parsed, fallback));
  }

  return parsed as T;
}

export function prewarmBackend(): void {
  void fetch(`${API_BASE}/health/live`).catch(() => {});
}

export async function login(email: string, password: string): Promise<TokenOut> {
  const form = new URLSearchParams();
  form.set("username", email);
  form.set("password", password);

  try {
    return await apiFetch<TokenOut>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      skipAuthRedirect: true,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      throw new ApiError(401, "Incorrect email or password");
    }
    throw err;
  }
}

export function getMe(): Promise<UserOut> {
  return apiFetch<UserOut>("/me");
}

export function listUsers(): Promise<UserOut[]> {
  return apiFetch<UserOut[]>("/users");
}

export function createUser(body: UserCreate): Promise<UserOut> {
  return apiFetch<UserOut>("/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateUser(userId: string, body: UserUpdate): Promise<UserOut> {
  return apiFetch<UserOut>(`/users/${userId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function listDepartments(): Promise<DepartmentOut[]> {
  return apiFetch<DepartmentOut[]>("/departments");
}

export function createDepartment(body: DepartmentCreate): Promise<DepartmentOut> {
  return apiFetch<DepartmentOut>("/departments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function listSubjects(): Promise<SubjectOut[]> {
  return apiFetch<SubjectOut[]>("/subjects");
}

export function getSubject(subjectId: string): Promise<SubjectOut> {
  return apiFetch<SubjectOut>(`/subjects/${subjectId}`);
}

export function createSubject(body: SubjectCreate): Promise<SubjectOut> {
  return apiFetch<SubjectOut>("/subjects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateSubject(subjectId: string, body: SubjectUpdate): Promise<SubjectOut> {
  return apiFetch<SubjectOut>(`/subjects/${subjectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteSubject(subjectId: string): Promise<void> {
  return apiFetch<void>(`/subjects/${subjectId}`, {
    method: "DELETE",
  });
}

export function listDepartmentLecturers(): Promise<UserOut[]> {
  return apiFetch<UserOut[]>("/subjects/lecturers");
}

export function assignSubjectLecturer(subjectId: string, lecturerId: string): Promise<SubjectOut> {
  return apiFetch<SubjectOut>(`/subjects/${subjectId}/assignments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lecturer_id: lecturerId }),
  });
}

export function unassignSubjectLecturer(
  subjectId: string,
  lecturerId: string
): Promise<SubjectOut> {
  return apiFetch<SubjectOut>(`/subjects/${subjectId}/assignments/${lecturerId}`, {
    method: "DELETE",
  });
}

export function listSubjectSyllabi(subjectId: string): Promise<SyllabusSummaryOut[]> {
  return apiFetch<SyllabusSummaryOut[]>(`/subjects/${subjectId}/syllabus`);
}

export function uploadSyllabus(subjectId: string, file: File): Promise<SyllabusOut> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<SyllabusOut>(`/subjects/${subjectId}/syllabus`, {
    method: "POST",
    body: form,
  });
}

export function getSyllabus(syllabusId: string): Promise<SyllabusOut> {
  return apiFetch<SyllabusOut>(`/syllabus/${syllabusId}`);
}

export function updateSyllabus(syllabusId: string, body: SyllabusStructure): Promise<SyllabusOut> {
  return apiFetch<SyllabusOut>(`/syllabus/${syllabusId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function confirmSyllabus(syllabusId: string): Promise<SyllabusConfirmOut> {
  return apiFetch<SyllabusConfirmOut>(`/syllabus/${syllabusId}/confirm`, {
    method: "POST",
  });
}

export function searchSubject(
  subjectId: string,
  q: string,
  k: number,
  signal?: AbortSignal,
): Promise<SearchResultOut[]> {
  const params = new URLSearchParams({ q, k: String(k) });
  return apiFetch<SearchResultOut[]>(`/subjects/${subjectId}/search?${params.toString()}`, {
    signal,
  });
}

export function listQuestions(
  subjectId: string,
  params: { topic_id?: string; limit?: number; offset?: number } = {},
): Promise<QuestionOut[]> {
  const qs = new URLSearchParams();
  if (params.topic_id) qs.set("topic_id", params.topic_id);
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  if (params.offset !== undefined) qs.set("offset", String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<QuestionOut[]>(`/subjects/${subjectId}/questions${suffix}`);
}

export function createQuestion(subjectId: string, body: QuestionCreate): Promise<QuestionOut> {
  return apiFetch<QuestionOut>(`/subjects/${subjectId}/questions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateQuestion(questionId: string, body: QuestionUpdate): Promise<QuestionOut> {
  return apiFetch<QuestionOut>(`/questions/${questionId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteQuestion(questionId: string): Promise<void> {
  return apiFetch<void>(`/questions/${questionId}`, {
    method: "DELETE",
  });
}

export function extractQuestionPaper(
  subjectId: string,
  file: File,
): Promise<QuestionPaperExtractOut> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<QuestionPaperExtractOut>(`/subjects/${subjectId}/question-paper/extract`, {
    method: "POST",
    body: form,
  });
}

export function confirmQuestionPaper(
  subjectId: string,
  body: QuestionPaperConfirmIn,
): Promise<QuestionPaperConfirmOut> {
  return apiFetch<QuestionPaperConfirmOut>(`/subjects/${subjectId}/question-paper/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function listPreviousQuestions(subjectId: string): Promise<PreviousQuestionOut[]> {
  return apiFetch<PreviousQuestionOut[]>(`/subjects/${subjectId}/previous-questions`);
}

export function promotePreviousQuestion(
  pqId: string,
  body: { text?: string; marks?: number; topic_id: string | null },
): Promise<QuestionOut> {
  return apiFetch<QuestionOut>(`/previous-questions/${pqId}/promote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deletePreviousQuestion(pqId: string): Promise<void> {
  return apiFetch<void>(`/previous-questions/${pqId}`, {
    method: "DELETE",
  });
}
