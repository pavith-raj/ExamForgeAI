from fastapi import FastAPI
from sqlalchemy import text

from app.db.session import engine

app = FastAPI(title="ExamForge AI")

@app.get("/health/live")
def live() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready")
def ready() -> dict[str, str]:
    with engine.connect() as c:
        c.execute(text("SELECT 1"))
    return {"status": "ready"}