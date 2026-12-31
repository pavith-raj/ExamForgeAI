import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import (
    AppUser,
    Department,
    Institution,
    Module,
    Question,
    Role,
    Subject,
    SubjectAssignment,
    Syllabus,
    Topic,
)


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _seed_subject_with_topic(
    db: Session,
    inst_name: str,
    dept_name: str,
    email: str,
    code: str,
) -> tuple[Institution, Department, AppUser, Subject, Topic]:
    inst = Institution(name=inst_name)
    db.add(inst)
    db.flush()
    dept = Department(institution_id=inst.id, name=dept_name)
    db.add(dept)
    db.flush()
    user = AppUser(
        institution_id=inst.id,
        department_id=dept.id,
        email=email,
        password_hash=hash_password("strongpass123"),
        role=Role.LECTURER,
        is_active=True,
    )
    db.add(user)
    db.flush()
    subj = Subject(
        institution_id=inst.id,
        department_id=dept.id,
        code=code,
        name=f"Subject {code}",
        owner_id=user.id,
    )
    db.add(subj)
    db.flush()
    db.add(SubjectAssignment(subject_id=subj.id, lecturer_id=user.id))
    db.flush()
    syl = Syllabus(
        subject_id=subj.id,
        filename="syl.pdf",
        storage_path="storage/syl.pdf",
        status="confirmed",
    )
    db.add(syl)
    db.flush()
    mod = Module(syllabus_id=syl.id, number=1, title="M1")
    db.add(mod)
    db.flush()
    topic = Topic(module_id=mod.id, title="Topic 1", description="Desc")
    db.add(topic)
    db.flush()
    return inst, dept, user, subj, topic


def test_question_crud_and_reembed_behavior(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[list[str]] = []

    def _fake_embed(texts: list[str]) -> list[list[float]]:
        calls.append(texts)
        return [[0.25] * 384 for _ in texts]

    monkeypatch.setattr("app.services.embeddings.embed_texts", _fake_embed)
    _, _, user, subj, topic = _seed_subject_with_topic(
        db, "Q Inst", "CS", "lec@q.edu", "CS701"
    )
    tok = _login(client, user.email, "strongpass123")

    created = client.post(
        f"/subjects/{subj.id}/questions",
        headers=_auth_header(tok),
        json={"text": "Explain binary search trees.", "marks": 10, "topic_id": str(topic.id)},
    )
    assert created.status_code == 201
    q_data = created.json()
    assert "embedding" not in q_data
    assert q_data["marks"] == 10
    assert len(calls) == 1

    q_row = db.scalars(select(Question).where(Question.id == uuid.UUID(q_data["id"]))).one()
    assert len(q_row.embedding) == 384

    listed = client.get(f"/subjects/{subj.id}/questions", headers=_auth_header(tok))
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert "embedding" not in listed.json()[0]

    # Update with same text -> should NOT call embed_texts again
    same_text = client.put(
        f"/questions/{q_data['id']}",
        headers=_auth_header(tok),
        json={"text": "Explain binary search trees.", "marks": 15, "topic_id": str(topic.id)},
    )
    assert same_text.status_code == 200
    assert same_text.json()["marks"] == 15
    assert "embedding" not in same_text.json()
    assert len(calls) == 1

    # Update with changed text -> SHOULD call embed_texts
    diff_text = client.put(
        f"/questions/{q_data['id']}",
        headers=_auth_header(tok),
        json={"text": "Explain AVL tree rotations.", "marks": 15, "topic_id": None},
    )
    assert diff_text.status_code == 200
    assert len(calls) == 2

    deleted = client.delete(f"/questions/{q_data['id']}", headers=_auth_header(tok))
    assert deleted.status_code == 204
    listed_after = client.get(f"/subjects/{subj.id}/questions", headers=_auth_header(tok))
    assert listed_after.json() == []


def test_question_permissions_and_isolation(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embeddings.embed_texts", lambda t: [[0.1] * 384 for _ in t])
    inst1, _, lec1, subj1, _ = _seed_subject_with_topic(
        db, "Q Iso 1", "CS", "lec1@qiso.edu", "CS702"
    )
    dept_other = Department(institution_id=inst1.id, name="Math")
    db.add(dept_other)
    db.flush()
    hod_other_dept = AppUser(
        institution_id=inst1.id,
        department_id=dept_other.id,
        email="hod@qiso.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.HOD,
        is_active=True,
    )
    admin = AppUser(
        institution_id=inst1.id,
        department_id=None,
        email="admin@qiso.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.ADMIN,
        is_active=True,
    )
    db.add_all([hod_other_dept, admin])
    _, _, lec2, _, _ = _seed_subject_with_topic(db, "Q Iso 2", "CS", "lec2@qiso.edu", "CS703")
    db.flush()

    tok_lec1 = _login(client, lec1.email, "strongpass123")
    q_resp = client.post(
        f"/subjects/{subj1.id}/questions",
        headers=_auth_header(tok_lec1),
        json={"text": "Define a Turing machine.", "marks": 5},
    )
    qid = q_resp.json()["id"]

    for email in (lec2.email, hod_other_dept.email):
        tok = _login(client, email, "strongpass123")
        assert (
            client.get(f"/subjects/{subj1.id}/questions", headers=_auth_header(tok)).status_code
            == 404
        )
        assert (
            client.post(
                f"/subjects/{subj1.id}/questions",
                headers=_auth_header(tok),
                json={"text": "Define a DFA.", "marks": 5},
            ).status_code
            == 404
        )
        assert (
            client.put(
                f"/questions/{qid}",
                headers=_auth_header(tok),
                json={"text": "Updated question.", "marks": 5},
            ).status_code
            == 404
        )
        assert client.delete(f"/questions/{qid}", headers=_auth_header(tok)).status_code == 404

    tok_admin = _login(client, admin.email, "strongpass123")
    assert (
        client.get(f"/subjects/{subj1.id}/questions", headers=_auth_header(tok_admin)).status_code
        == 403
    )
    assert client.delete(f"/questions/{qid}", headers=_auth_header(tok_admin)).status_code == 403


def test_question_topic_from_different_subject_and_validation_422(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embeddings.embed_texts", lambda t: [[0.1] * 384 for _ in t])
    inst, dept, lec, subj1, _ = _seed_subject_with_topic(
        db, "Q Val Inst", "CS", "lec@qval.edu", "CS704"
    )
    subj2 = Subject(
        institution_id=inst.id,
        department_id=dept.id,
        code="CS705",
        name="Other Subject",
        owner_id=lec.id,
    )
    db.add(subj2)
    db.flush()
    syl2 = Syllabus(
        subject_id=subj2.id,
        filename="s2.pdf",
        storage_path="storage/s2.pdf",
        status="confirmed",
    )
    db.add(syl2)
    db.flush()
    mod2 = Module(syllabus_id=syl2.id, number=1, title="M1")
    db.add(mod2)
    db.flush()
    other_topic = Topic(module_id=mod2.id, title="Other", description="")
    db.add(other_topic)
    db.flush()

    tok = _login(client, lec.email, "strongpass123")

    bad_topic = client.post(
        f"/subjects/{subj1.id}/questions",
        headers=_auth_header(tok),
        json={"text": "Explain Dijkstra algorithm.", "marks": 10, "topic_id": str(other_topic.id)},
    )
    assert bad_topic.status_code == 422

    for payload in (
        {"text": "Valid question text.", "marks": 0},
        {"text": "Valid question text.", "marks": 101},
        {"text": "", "marks": 5},
    ):
        r = client.post(
            f"/subjects/{subj1.id}/questions",
            headers=_auth_header(tok),
            json=payload,
        )
        assert r.status_code == 422


def test_question_embedding_failure_503_saves_nothing(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _boom(_texts: list[str]) -> list[list[float]]:
        raise RuntimeError("embed down")

    monkeypatch.setattr("app.services.embeddings.embed_texts", _boom)
    _, _, lec, subj, _ = _seed_subject_with_topic(db, "Q 503 Inst", "CS", "lec@q503.edu", "CS706")
    tok = _login(client, lec.email, "strongpass123")

    resp = client.post(
        f"/subjects/{subj.id}/questions",
        headers=_auth_header(tok),
        json={"text": "Explain quicksort complexity.", "marks": 10},
    )
    assert resp.status_code == 503
    assert db.scalars(select(Question).where(Question.subject_id == subj.id)).first() is None
