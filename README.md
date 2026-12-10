# ExamForge AI

ExamForge AI is a multi-tenant web application where lecturers and heads of department upload course syllabi, review LLM-extracted modules and topics, embed confirmed topics for semantic search, and manage a per-subject question bank. It currently provides the FastAPI backend and Next.js frontend for user/department administration, syllabus ingestion, topic search, and question CRUD.

## Current Features

- **Authentication & Role-Based Access**: JWT login (`POST /auth/login`), active-user enforcement, and role-scoped views for `ADMIN`, `HOD`, and `LECTURER` across institutions and departments.
- **Admin Management**: Institution-scoped department creation/listing and user creation/activation/deactivation (`ADMIN` only, with self-lockout and last-admin protection).
- **Syllabus Ingestion & Review**: Upload `.pdf` / `.docx` files (up to 10 MB), extract modules and topics with Groq, edit drafts, and confirm to embed topic chunks into `pgvector`.
- **Semantic Topic Search**: Cosine-distance search over confirmed syllabus chunks per subject using FastEmbed (`BAAI/bge-small-en-v1.5`, 384 dimensions).
- **Question Bank**: Create, list (paginated, filterable by topic), edit, and delete subject questions with automatic embedding on create and text change.

## Architecture

The `backend/` is a synchronous FastAPI + SQLAlchemy 2.0 (`psycopg3`) service backed by PostgreSQL 16 with `pgvector` and Alembic migrations, isolating tenant data through repository classes (`UserRepository`, `DepartmentRepository`, `SubjectRepository`, `SyllabusRepository`, `ChunkRepository`, `QuestionRepository`). The `frontend/` is a Next.js App Router + TypeScript + Tailwind CSS client that authenticates via `sessionStorage` Bearer tokens and renders all backend text as plain text.

## Prerequisites

- Docker and Docker Compose
- Python 3.12+ (with `uv` or virtual environment in `backend/.venv`)
- Node.js 20+ and npm
- A Groq API key

## Local Setup

1. **Start PostgreSQL with pgvector**:
   ```bash
   docker compose -f deploy/docker-compose.yml up -d
   ```
2. **Configure backend environment**:
   Copy `backend/.env.example` to `backend/.env` and fill in your values.
3. **Run database migrations**:
   ```bash
   cd backend
   alembic upgrade head
   ```
4. **Seed the initial institution, department, and admin**:
   Set `SEED_INSTITUTION`, `SEED_DEPARTMENT`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD` (at least 10 characters) in `backend/.env` or your shell, then run:
   ```bash
   python -m scripts.seed
   ```
5. **Run the backend**:
   ```bash
   uvicorn app.main:app --reload
   ```
6. **Configure and run the frontend**:
   ```bash
   cd frontend
   npm install
   cp .env.example .env.local
   npm run dev
   ```
   Open `http://localhost:3000`.

## Environment Variables

- **Backend (`backend/.env`)**: `DATABASE_URL`, `JWT_SECRET` (minimum 32 characters), `JWT_ALGORITHM`, `ACCESS_TOKEN_MINUTES`, `GROQ_API_KEY`, `GROQ_MODEL`, `EMBEDDING_MODEL`, `EMBEDDING_DIM`, `STORAGE_DIR`, `CORS_ORIGINS`, plus `SEED_INSTITUTION`, `SEED_DEPARTMENT`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` for seeding.
- **Frontend (`frontend/.env.local`)**: `NEXT_PUBLIC_API_URL`.

## Running Backend Tests

With Docker PostgreSQL running (`examforge_test` database):

```bash
cd backend
ruff check .
mypy app
pytest -v
```

## Not Built Yet

- Automated question generation
- Exam paper / blueprint assembly
- Agentic workflows (e.g., LangGraph)
- Bloom taxonomy, difficulty, or CO tagging
- Export (PDF/DOCX)
- Cloud / production deployment setup
