from pathlib import Path

import fitz
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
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
)
from app.schemas.syllabus import ModuleIn, SyllabusStructure, TopicIn


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _make_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    if text:
        page.insert_text((72, 72), text)
    return bytes(doc.tobytes())


def _fake_structure(_text: str) -> SyllabusStructure:
    return SyllabusStructure(
        modules=[
            ModuleIn(
                number=1,
                title="Foundations",
                topics=[
                    TopicIn(title="Logic", description="Propositional logic"),
                    TopicIn(title="Sets", description="Set theory basics"),
                ],
            )
        ]
    )


def _fake_embed(texts: list[str]) -> list[list[float]]:
    return [[0.1] * 384 for _ in texts]


def _setup_subject(db: Session) -> tuple[Institution, Department, AppUser, Subject]:
    inst = Institution(name="Phase3 Inst")
    db.add(inst)
    db.flush()
    dept = Department(institution_id=inst.id, name="CS")
    db.add(dept)
    db.flush()
    user = AppUser(
        institution_id=inst.id,
        department_id=dept.id,
        email="lec@p3.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.LECTURER,
        is_active=True,
    )
    db.add(user)
    db.flush()
    subj = Subject(
        institution_id=inst.id,
        department_id=dept.id,
        code="CS301",
        name="Discrete Math",
        owner_id=user.id,
    )
    db.add(subj)
    db.flush()
    db.add(SubjectAssignment(subject_id=subj.id, lecturer_id=user.id))
    db.flush()
    return inst, dept, user, subj


def test_upload_wrong_extension_and_magic_bytes_415(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    monkeypatch.setattr("app.services.ingestion.extract.extract_structure", _fake_structure)
    _, _, user, subj = _setup_subject(db)
    tok = _login(client, user.email, "strongpass123")

    r_ext = client.post(
        f"/subjects/{subj.id}/syllabus",
        headers=_auth_header(tok),
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert r_ext.status_code == 415

    r_magic_pdf = client.post(
        f"/subjects/{subj.id}/syllabus",
        headers=_auth_header(tok),
        files={"file": ("fake.pdf", b"NOTAPDFcontent", "application/pdf")},
    )
    assert r_magic_pdf.status_code == 415

    r_magic_docx = client.post(
        f"/subjects/{subj.id}/syllabus",
        headers=_auth_header(tok),
        files={"file": ("fake.docx", b"NOTAZIPcontent", "application/octet-stream")},
    )
    assert r_magic_docx.status_code == 415


def test_upload_oversized_413(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    _, _, user, subj = _setup_subject(db)
    tok = _login(client, user.email, "strongpass123")

    big_payload = b"%PDF-" + (b"a" * (10 * 1024 * 1024))
    resp = client.post(
        f"/subjects/{subj.id}/syllabus",
        headers=_auth_header(tok),
        files={"file": ("big.pdf", big_payload, "application/pdf")},
    )
    assert resp.status_code == 413


def test_upload_other_institution_and_department_404(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    inst1, _, _, subj = _setup_subject(db)

    dept_other = Department(institution_id=inst1.id, name="Math")
    db.add(dept_other)
    db.flush()
    hod_other_dept = AppUser(
        institution_id=inst1.id,
        department_id=dept_other.id,
        email="hod_other@p3.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.HOD,
        is_active=True,
    )
    inst2 = Institution(name="Other Inst")
    db.add(inst2)
    db.flush()
    dept2 = Department(institution_id=inst2.id, name="CS")
    db.add(dept2)
    db.flush()
    lec_other_inst = AppUser(
        institution_id=inst2.id,
        department_id=dept2.id,
        email="lec2@other.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.LECTURER,
        is_active=True,
    )
    db.add_all([hod_other_dept, lec_other_inst])
    db.flush()

    pdf_bytes = _make_pdf_bytes("Module 1: Intro. " * 10)
    for other_email in (hod_other_dept.email, lec_other_inst.email):
        tok = _login(client, other_email, "strongpass123")
        resp = client.post(
            f"/subjects/{subj.id}/syllabus",
            headers=_auth_header(tok),
            files={"file": ("syl.pdf", pdf_bytes, "application/pdf")},
        )
        assert resp.status_code == 404


def test_upload_scanned_pdf_422_leaves_no_rows(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    monkeypatch.setattr("app.services.ingestion.extract.extract_structure", _fake_structure)
    _, _, user, subj = _setup_subject(db)
    tok = _login(client, user.email, "strongpass123")

    blank_pdf = _make_pdf_bytes("")
    resp = client.post(
        f"/subjects/{subj.id}/syllabus",
        headers=_auth_header(tok),
        files={"file": ("scanned.pdf", blank_pdf, "application/pdf")},
    )
    assert resp.status_code == 422
    assert db.scalars(select(Syllabus).where(Syllabus.subject_id == subj.id)).first() is None
    assert db.scalars(select(Module)).first() is None
    assert list(tmp_path.iterdir()) == []


def test_upload_edit_confirm_and_double_confirm_409(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    monkeypatch.setattr("app.services.ingestion.extract.extract_structure", _fake_structure)
    monkeypatch.setattr("app.services.embeddings.embed_texts", _fake_embed)
    _, _, user, subj = _setup_subject(db)
    tok = _login(client, user.email, "strongpass123")

    pdf_bytes = _make_pdf_bytes("Module 1: Foundations. Logic and Sets. " * 5)
    up = client.post(
        f"/subjects/{subj.id}/syllabus",
        headers=_auth_header(tok),
        files={"file": ("syllabus.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 201
    assert list(tmp_path.iterdir()) == []
    body = up.json()
    syl_id = body["id"]
    assert body["status"] == "draft"
    assert len(body["modules"]) == 1
    assert len(body["modules"][0]["topics"]) == 2

    got = client.get(f"/syllabus/{syl_id}", headers=_auth_header(tok))
    assert got.status_code == 200
    assert got.json()["id"] == syl_id

    put_resp = client.put(
        f"/syllabus/{syl_id}",
        headers=_auth_header(tok),
        json={
            "modules": [
                {
                    "number": 1,
                    "title": "Updated Module",
                    "topics": [{"title": "Graphs", "description": "Trees and paths"}],
                }
            ]
        },
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["modules"][0]["title"] == "Updated Module"

    conf = client.post(f"/syllabus/{syl_id}/confirm", headers=_auth_header(tok))
    assert conf.status_code == 200
    assert conf.json()["status"] == "confirmed"
    assert conf.json()["chunks_created"] == 1

    chunks = list(db.scalars(select(Chunk).where(Chunk.subject_id == subj.id)).all())
    assert len(chunks) == 1
    assert "Module 1: Updated Module. Topic: Graphs. Trees and paths" in chunks[0].text

    double_conf = client.post(f"/syllabus/{syl_id}/confirm", headers=_auth_header(tok))
    assert double_conf.status_code == 409

    put_after = client.put(
        f"/syllabus/{syl_id}",
        headers=_auth_header(tok),
        json={"modules": []},
    )
    assert put_after.status_code == 409


def test_confirm_when_embedding_fails_stays_draft(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    monkeypatch.setattr("app.services.ingestion.extract.extract_structure", _fake_structure)

    def _boom(_texts: list[str]) -> list[list[float]]:
        raise RuntimeError("embedding failure")

    monkeypatch.setattr("app.services.embeddings.embed_texts", _boom)
    _, _, user, subj = _setup_subject(db)
    tok = _login(client, user.email, "strongpass123")

    pdf_bytes = _make_pdf_bytes("Module 1: Foundations. Logic and Sets. " * 5)
    up = client.post(
        f"/subjects/{subj.id}/syllabus",
        headers=_auth_header(tok),
        files={"file": ("syllabus.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 201
    syl_id = up.json()["id"]

    with pytest.raises(RuntimeError, match="embedding failure"):
        client.post(f"/syllabus/{syl_id}/confirm", headers=_auth_header(tok))

    got = client.get(f"/syllabus/{syl_id}", headers=_auth_header(tok))
    assert got.status_code == 200
    assert got.json()["status"] == "draft"
    assert db.scalars(select(Chunk).where(Chunk.subject_id == subj.id)).first() is None
