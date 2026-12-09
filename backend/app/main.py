from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import text

from app.api import auth, subjects, syllabus, users
from app.core.security import validate_jwt_secret
from app.db.session import engine


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    validate_jwt_secret()
    yield


app = FastAPI(title="ExamForge AI", lifespan=lifespan)
app.include_router(auth.router)
app.include_router(users.router)
app.include_router(subjects.router)
app.include_router(syllabus.router)


@app.get("/health/live")
def live() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready")
def ready() -> dict[str, str]:
    with engine.connect() as c:
        c.execute(text("SELECT 1"))
    return {"status": "ready"}
