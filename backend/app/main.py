from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api import auth, departments, question_papers, questions, search, subjects, syllabus, users
from app.core.config import settings
from app.core.security import validate_jwt_secret
from app.db.session import engine


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    validate_jwt_secret()
    yield


app = FastAPI(title="ExamForge AI", lifespan=lifespan)

_allowed_origins = [
    o.strip() for o in settings.cors_origins.split(",") if o.strip() and o.strip() != "*"
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=86400,
)

app.include_router(auth.router)
app.include_router(departments.router)
app.include_router(users.router)
app.include_router(subjects.router)
app.include_router(syllabus.router)
app.include_router(search.router)
app.include_router(questions.router)
app.include_router(question_papers.router)


@app.get("/health/live")
def live() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready")
def ready() -> dict[str, str]:
    with engine.connect() as c:
        c.execute(text("SELECT 1"))
    return {"status": "ready"}
