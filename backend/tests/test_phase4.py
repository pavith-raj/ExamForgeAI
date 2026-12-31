import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import (
    AppUser,
    Chunk,
    Department,
    Institution,
    Module,
    Role,
    Subject,
    SubjectAssignment,
    Syllabus,
    Topic,
)


def _vec(x: float, y: float = 0.0) -> list[float]:
    return [x, y] + [0.0] * 382


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _seed_subject_with_chunks(
    db: Session,
    inst_name: str,
    dept_name: str,
    email: str,
    code: str,
    chunks_spec: list[tuple[int, str, str, list[float]]],
) -> tuple[Institution, Department, AppUser, Subject]:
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

    if chunks_spec:
        syl = Syllabus(
            subject_id=subj.id,
            filename="syl.pdf",
            storage_path="storage/syl.pdf",
            status="confirmed",
        )
        db.add(syl)
        db.flush()
        for mod_num, topic_title, chunk_text, vec in chunks_spec:
            mod = Module(syllabus_id=syl.id, number=mod_num, title=f"Module {mod_num}")
            db.add(mod)
            db.flush()
            topic = Topic(module_id=mod.id, title=topic_title, description="")
            db.add(topic)
            db.flush()
            db.add(
                Chunk(
                    institution_id=inst.id,
                    subject_id=subj.id,
                    topic_id=topic.id,
                    text=chunk_text,
                    embedding=vec,
                )
            )
        db.flush()

    return inst, dept, user, subj


def test_search_ordered_best_match_first(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embeddings.embed_texts", lambda _t: [_vec(1.0, 0.0)])
    _, _, user, subj = _seed_subject_with_chunks(
        db,
        "Search Inst",
        "CS",
        "lec@search.edu",
        "CS401",
        [
            (3, "Graphs", "Graph algorithms", _vec(0.0, 1.0)),
            (1, "Logic", "Propositional logic", _vec(1.0, 0.0)),
            (2, "Sets", "Set operations", _vec(0.8, 0.6)),
        ],
    )
    tok = _login(client, user.email, "strongpass123")

    resp = client.get(f"/subjects/{subj.id}/search?q=logic&k=5", headers=_auth_header(tok))
    assert resp.status_code == 200
    data = resp.json()
    assert [item["topic_title"] for item in data] == ["Logic", "Sets", "Graphs"]
    assert [item["module_number"] for item in data] == [1, 2, 3]
    assert [item["score"] for item in data] == [1.0, 0.8, 0.0]
    assert all("chunk_id" in item and "topic_id" in item and "text" in item for item in data)


def test_search_permissions_and_subject_isolation(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embeddings.embed_texts", lambda _t: [_vec(1.0, 0.0)])
    inst1, dept1, lec1, subj1 = _seed_subject_with_chunks(
        db,
        "Iso Inst 1",
        "CS",
        "lec1@iso.edu",
        "CS101",
        [(1, "Intro", "Subject 1 chunk", _vec(1.0, 0.0))],
    )

    # Another subject in the same department with its own chunk
    subj_same_dept = Subject(
        institution_id=inst1.id,
        department_id=dept1.id,
        code="CS102",
        name="Other Subject",
        owner_id=lec1.id,
    )
    db.add(subj_same_dept)
    db.flush()
    syl2 = Syllabus(
        subject_id=subj_same_dept.id,
        filename="s2.pdf",
        storage_path="storage/s2.pdf",
        status="confirmed",
    )
    db.add(syl2)
    db.flush()
    mod2 = Module(syllabus_id=syl2.id, number=1, title="M1")
    db.add(mod2)
    db.flush()
    top2 = Topic(module_id=mod2.id, title="OtherTopic", description="")
    db.add(top2)
    db.flush()
    db.add(
        Chunk(
            institution_id=inst1.id,
            subject_id=subj_same_dept.id,
            topic_id=top2.id,
            text="Subject 2 chunk",
            embedding=_vec(1.0, 0.0),
        )
    )

    dept_other = Department(institution_id=inst1.id, name="Math")
    db.add(dept_other)
    db.flush()
    hod_other_dept = AppUser(
        institution_id=inst1.id,
        department_id=dept_other.id,
        email="hod_math@iso.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.HOD,
        is_active=True,
    )
    admin = AppUser(
        institution_id=inst1.id,
        department_id=None,
        email="admin@iso.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.ADMIN,
        is_active=True,
    )
    db.add_all([hod_other_dept, admin])

    _, _, lec_other_inst, _ = _seed_subject_with_chunks(
        db, "Iso Inst 2", "CS", "lec2@iso2.edu", "CS201", []
    )
    db.flush()

    tok_lec1 = _login(client, lec1.email, "strongpass123")
    res = client.get(f"/subjects/{subj1.id}/search?q=chunk", headers=_auth_header(tok_lec1))
    assert res.status_code == 200
    assert len(res.json()) == 1
    assert res.json()[0]["text"] == "Subject 1 chunk"

    tok_other_inst = _login(client, lec_other_inst.email, "strongpass123")
    assert (
        client.get(f"/subjects/{subj1.id}/search?q=chunk", headers=_auth_header(tok_other_inst))
        .status_code
        == 404
    )

    tok_other_dept = _login(client, hod_other_dept.email, "strongpass123")
    assert (
        client.get(f"/subjects/{subj1.id}/search?q=chunk", headers=_auth_header(tok_other_dept))
        .status_code
        == 404
    )

    tok_admin = _login(client, admin.email, "strongpass123")
    assert (
        client.get(f"/subjects/{subj1.id}/search?q=chunk", headers=_auth_header(tok_admin))
        .status_code
        == 403
    )


def test_search_validation_422(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embeddings.embed_texts", lambda _t: [_vec(1.0, 0.0)])
    _, _, user, subj = _seed_subject_with_chunks(
        db, "Val Inst", "CS", "lec@val.edu", "CS501", []
    )
    tok = _login(client, user.email, "strongpass123")

    assert (
        client.get(f"/subjects/{subj.id}/search?q=test&k=21", headers=_auth_header(tok)).status_code
        == 422
    )
    assert (
        client.get(f"/subjects/{subj.id}/search?q=test&k=0", headers=_auth_header(tok)).status_code
        == 422
    )
    assert (
        client.get(f"/subjects/{subj.id}/search?q=", headers=_auth_header(tok)).status_code == 422
    )
    assert (
        client.get(f"/subjects/{subj.id}/search?q=%20%20%20", headers=_auth_header(tok)).status_code
        == 422
    )


def test_search_empty_subject_returns_empty_list(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.services.embeddings.embed_texts", lambda _t: [_vec(1.0, 0.0)])
    _, _, user, subj = _seed_subject_with_chunks(
        db, "Empty Inst", "CS", "lec@empty.edu", "CS601", []
    )
    tok = _login(client, user.email, "strongpass123")

    resp = client.get(f"/subjects/{subj.id}/search?q=anything", headers=_auth_header(tok))
    assert resp.status_code == 200
    assert resp.json() == []
