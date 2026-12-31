from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import (
    AppUser,
    Department,
    Institution,
    Question,
    Role,
    Subject,
    SubjectAssignment,
    Syllabus,
)


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _make_org_and_admin(
    db: Session, inst_name: str, dept_name: str, admin_email: str
) -> tuple[Institution, Department, AppUser]:
    inst = Institution(name=inst_name)
    db.add(inst)
    db.flush()
    dept = Department(institution_id=inst.id, name=dept_name)
    db.add(dept)
    db.flush()
    admin = AppUser(
        institution_id=inst.id,
        department_id=None,
        email=admin_email,
        password_hash=hash_password("strongpass123"),
        role=Role.ADMIN,
        is_active=True,
    )
    db.add(admin)
    db.flush()
    return inst, dept, admin


def test_departments_crud_and_isolation(client: TestClient, db: Session) -> None:
    inst1, _, admin1 = _make_org_and_admin(db, "F0 Inst 1", "CS", "admin1@f0.edu")
    inst2, _, admin2 = _make_org_and_admin(db, "F0 Inst 2", "EE", "admin2@f0.edu")

    dept1_id = db.query(Department).filter(Department.institution_id == inst1.id).one().id
    lec = AppUser(
        institution_id=inst1.id,
        department_id=dept1_id,
        email="lec@f0.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.LECTURER,
        is_active=True,
    )
    db.add(lec)
    db.flush()

    tok_a1 = _login(client, admin1.email, "strongpass123")
    tok_a2 = _login(client, admin2.email, "strongpass123")
    tok_lec = _login(client, lec.email, "strongpass123")

    assert client.get("/departments", headers=_auth_header(tok_lec)).status_code == 403
    assert (
        client.post("/departments", headers=_auth_header(tok_lec), json={"name": "Bio"}).status_code
        == 403
    )

    created = client.post(
        "/departments", headers=_auth_header(tok_a1), json={"name": "  Physics  "}
    )
    assert created.status_code == 201
    assert created.json()["name"] == "Physics"

    dup = client.post("/departments", headers=_auth_header(tok_a1), json={"name": "Physics"})
    assert dup.status_code == 409

    list_a1 = client.get("/departments", headers=_auth_header(tok_a1))
    assert [d["name"] for d in list_a1.json()] == ["CS", "Physics"]

    list_a2 = client.get("/departments", headers=_auth_header(tok_a2))
    assert [d["name"] for d in list_a2.json()] == ["EE"]
    assert inst2.id != inst1.id


def test_users_list_admin_only_and_isolation(client: TestClient, db: Session) -> None:
    inst1, dept1, admin1 = _make_org_and_admin(db, "F0 U1", "CS", "u_admin1@f0.edu")
    _, _, admin2 = _make_org_and_admin(db, "F0 U2", "CS", "u_admin2@f0.edu")
    lec = AppUser(
        institution_id=inst1.id,
        department_id=dept1.id,
        email="u_lec@f0.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.LECTURER,
        is_active=True,
    )
    db.add(lec)
    db.flush()

    tok_lec = _login(client, lec.email, "strongpass123")
    assert client.get("/users", headers=_auth_header(tok_lec)).status_code == 403

    tok_a1 = _login(client, admin1.email, "strongpass123")
    res = client.get("/users", headers=_auth_header(tok_a1))
    assert res.status_code == 200
    emails = [u["email"] for u in res.json()]
    assert "u_admin1@f0.edu" in emails
    assert "u_lec@f0.edu" in emails
    assert "u_admin2@f0.edu" not in emails
    assert all("password_hash" not in u for u in res.json())

    tok_a2 = _login(client, admin2.email, "strongpass123")
    res2 = client.get("/users", headers=_auth_header(tok_a2))
    assert [u["email"] for u in res2.json()] == ["u_admin2@f0.edu"]


def test_subject_syllabi_list_and_question_created_at_order(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embeddings.embed_texts", lambda t: [[0.1] * 384 for _ in t])
    inst1, dept1, admin1 = _make_org_and_admin(db, "F0 S1", "CS", "s_admin1@f0.edu")
    _, _, admin2 = _make_org_and_admin(db, "F0 S2", "CS", "s_admin2@f0.edu")
    lec1 = AppUser(
        institution_id=inst1.id,
        department_id=dept1.id,
        email="s_lec1@f0.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.LECTURER,
        is_active=True,
    )
    db.add(lec1)
    db.flush()
    subj = Subject(
        institution_id=inst1.id,
        department_id=dept1.id,
        code="CS801",
        name="Compilers",
        owner_id=lec1.id,
    )
    db.add(subj)
    db.flush()
    db.add(SubjectAssignment(subject_id=subj.id, lecturer_id=lec1.id))
    db.flush()

    t0 = datetime(2026, 1, 1, tzinfo=UTC)
    s_old = Syllabus(
        subject_id=subj.id,
        filename="old.pdf",
        storage_path="storage/old.pdf",
        status="draft",
        created_at=t0,
    )
    s_new = Syllabus(
        subject_id=subj.id,
        filename="new.pdf",
        storage_path="storage/new.pdf",
        status="confirmed",
        created_at=t0 + timedelta(hours=1),
    )
    db.add_all([s_old, s_new])

    q_old = Question(
        institution_id=inst1.id,
        subject_id=subj.id,
        topic_id=None,
        text="Old question text.",
        marks=5,
        embedding=[0.1] * 384,
        created_at=t0,
    )
    q_new = Question(
        institution_id=inst1.id,
        subject_id=subj.id,
        topic_id=None,
        text="New question text.",
        marks=10,
        embedding=[0.1] * 384,
        created_at=t0 + timedelta(hours=2),
    )
    db.add_all([q_old, q_new])
    db.flush()

    tok_lec1 = _login(client, lec1.email, "strongpass123")
    syl_resp = client.get(f"/subjects/{subj.id}/syllabus", headers=_auth_header(tok_lec1))
    assert syl_resp.status_code == 200
    assert [s["filename"] for s in syl_resp.json()] == ["new.pdf", "old.pdf"]
    assert set(syl_resp.json()[0].keys()) == {"id", "filename", "status"}

    q_resp = client.get(f"/subjects/{subj.id}/questions", headers=_auth_header(tok_lec1))
    assert q_resp.status_code == 200
    assert [q["text"] for q in q_resp.json()] == ["New question text.", "Old question text."]
    assert "created_at" in q_resp.json()[0]

    tok_a1 = _login(client, admin1.email, "strongpass123")
    assert (
        client.get(f"/subjects/{subj.id}/syllabus", headers=_auth_header(tok_a1)).status_code
        == 403
    )

    # Cross-institution lecturer gets 404
    inst2_dept = (
        db.query(Department).filter(Department.institution_id == admin2.institution_id).one()
    )
    lec2 = AppUser(
        institution_id=admin2.institution_id,
        department_id=inst2_dept.id,
        email="s_lec2@f0.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.LECTURER,
        is_active=True,
    )
    db.add(lec2)
    db.flush()
    tok_lec2 = _login(client, lec2.email, "strongpass123")
    assert (
        client.get(f"/subjects/{subj.id}/syllabus", headers=_auth_header(tok_lec2)).status_code
        == 404
    )


def test_cors_preflight(client: TestClient) -> None:
    allowed = client.options(
        "/auth/login",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"

    disallowed = client.options(
        "/auth/login",
        headers={
            "Origin": "http://evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in disallowed.headers
