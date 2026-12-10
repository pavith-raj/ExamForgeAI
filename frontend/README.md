# ExamForge AI Frontend

Next.js (App Router) + TypeScript + Tailwind CSS frontend for the ExamForge AI FastAPI backend.

## Prerequisites

- Node.js 20 or newer (tested with Node v22.22.0 and npm 11.3.0)
- Running ExamForge AI backend (default `http://localhost:8000`)

## Setup

```bash
cd frontend
npm install
cp .env.example .env.local
```

Set `NEXT_PUBLIC_API_URL` in `.env.local` if your backend is not running on `http://localhost:8000`.

## Run & Build

```bash
npm run dev       # start development server on http://localhost:3000
npm run lint      # run ESLint
npx tsc --noEmit  # strict TypeScript type-check
npm run build     # production build
```

## How It Talks to the Backend

- All API calls go through `lib/api.ts` using `fetch` against `NEXT_PUBLIC_API_URL`.
- Login posts `application/x-www-form-urlencoded` (`username`, `password`) to `POST /auth/login`.
- Every authenticated request sends `Authorization: Bearer <token>`.
- `AuthContext` calls `GET /me` on mount to resolve the current user and role before rendering protected routes.

## Token Storage Trade-off

- The JWT access token is stored in `sessionStorage` under `examforge_access_token`.
- **Why**: `sessionStorage` is scoped to the browser tab and clears when the tab closes, avoiding persistent `localStorage` exposure while keeping the SPA stateless without cookie/CSRF setup or a refresh endpoint.
- **Trade-off**: `sessionStorage` is readable by same-origin JavaScript, so all backend text is rendered as plain text (never `dangerouslySetInnerHTML`) and tokens are short-lived. Any `401` (except on `/auth/login`) clears `sessionStorage` and redirects to `/login`.

## Role-Based Pages

- `ADMIN`: `/admin/users`, `/admin/departments` (cannot access `/subjects`).
- `LECTURER` and `HOD`: `/subjects`, `/subjects/[id]` (`Syllabus`, `Questions`, and `Search` tabs; cannot access `/admin/*`).

## Troubleshooting

- **CORS error in browser**: Ensure `CORS_ORIGINS` in `backend/.env` includes `http://localhost:3000` (no trailing slash) and restart the backend.
- **401 redirect loop**: Clear `sessionStorage` in DevTools (`examforge_access_token`) or log in again. Make sure `JWT_SECRET` in `backend/.env` is at least 32 characters and consistent across restarts.
- **`EPERM: operation not permitted, mkdir` during `npm run build` on Windows**: Re-run `npm run build` (or delete `.next` and run `npm run build` again); `next.config.ts` already sets `experimental.turbopackPluginRuntimeStrategy: "workerThreads"`.
