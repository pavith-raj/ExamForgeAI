import os
from collections.abc import Iterator

# Configure test environment before importing app modules.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://examforge:examforge@localhost:5432/examforge_test",
)
if len(os.environ.get("JWT_SECRET", "")) < 32:
    os.environ["JWT_SECRET"] = "test-jwt-secret-key-at-least-32-chars"
os.environ.setdefault("GROQ_API_KEY", "test-groq-key")

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.api.deps import get_db  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.main import app  # noqa: E402

_parsed_url = make_url(os.environ["DATABASE_URL"])
if not (_parsed_url.database or "").endswith("_test"):
    raise RuntimeError(f"Refusing to run tests against non-test database: {_parsed_url.database}")
if _parsed_url.host not in ("localhost", "127.0.0.1", "::1", None):
    raise RuntimeError(f"Refusing to run tests against non-local host: {_parsed_url.host}")


@pytest.fixture(scope="session", autouse=True)
def migrate_db() -> None:
    alembic_cfg = Config("alembic.ini")
    command.upgrade(alembic_cfg, "head")


@pytest.fixture()
def db() -> Iterator[Session]:
    engine = create_engine(settings.database_url, pool_pre_ping=True)
    conn = engine.connect()
    trans = conn.begin()
    session = Session(bind=conn, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        trans.rollback()
        conn.close()
        engine.dispose()


@pytest.fixture()
def client(db: Session) -> Iterator[TestClient]:
    def _override_get_db() -> Iterator[Session]:
        yield db

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
