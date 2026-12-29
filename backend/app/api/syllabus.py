import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.core.config import settings
from app.db.models import AppUser, Role, Syllabus
from app.db.repositories import SubjectRepository, SyllabusRepository
from app.schemas.syllabus import (
    ModuleOut,
    SyllabusConfirmOut,
    SyllabusOut,
    SyllabusStructure,
    SyllabusSummaryOut,
    TopicOut,
)
from app.services import embeddings
from app.services.ingestion import extract, parse

router = APIRouter(tags=["syllabus"])

_SUBJECT_ROLES = require_roles(Role.LECTURER, Role.HOD)
_MAX_BYTES = 10 * 1024 * 1024


def _build_syllabus_out(repo: SyllabusRepository, syllabus: Syllabus) -> SyllabusOut:
    mods_with_topics = repo.get_modules_with_topics(syllabus.id)
    modules = [
        ModuleOut(
            id=mod.id,
            number=mod.number,
            title=mod.title,
            topics=[TopicOut.model_validate(t) for t in topics],
        )
        for mod, topics in mods_with_topics
    ]
    return SyllabusOut(
        id=syllabus.id,
        subject_id=syllabus.subject_id,
        filename=syllabus.filename,
        status=syllabus.status,
        modules=modules,
    )


@router.post(
    "/subjects/{subject_id}/syllabus",
    response_model=SyllabusOut,
    status_code=status.HTTP_201_CREATED,
)
def upload_syllabus(
    subject_id: uuid.UUID,
    file: UploadFile,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> SyllabusOut:
    subject = SubjectRepository(db, user).get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    orig_name = file.filename or "syllabus"
    ext = Path(orig_name).suffix.lower()
    if ext not in {".pdf", ".docx"}:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only .pdf and .docx files are supported",
        )

    data = file.file.read(_MAX_BYTES + 1)
    if len(data) > _MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds maximum size of 10 MB",
        )

    if ext == ".pdf" and not data.startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Invalid PDF file header",
        )
    if ext == ".docx" and not data.startswith(b"PK"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Invalid DOCX file header",
        )

    storage_root = Path(settings.storage_dir)
    storage_root.mkdir(parents=True, exist_ok=True)
    dest_path = storage_root / f"{uuid.uuid4()}{ext}"
    dest_path.write_bytes(data)

    try:
        raw_text = parse.extract_text(dest_path)
        structure = extract.extract_structure(raw_text)
    except Exception as exc:
        msg = str(exc) or "Failed to extract syllabus content"
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=msg) from exc
    finally:
        dest_path.unlink(missing_ok=True)

    repo = SyllabusRepository(db, user)
    syllabus = repo.create_with_structure(subject, orig_name, str(dest_path), structure)
    return _build_syllabus_out(repo, syllabus)


@router.get("/subjects/{subject_id}/syllabus", response_model=list[SyllabusSummaryOut])
def list_subject_syllabi(
    subject_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> list[Syllabus]:
    items = SyllabusRepository(db, user).list_for_subject(subject_id)
    if items is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return items


@router.get("/syllabus/{syllabus_id}", response_model=SyllabusOut)
def get_syllabus(
    syllabus_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> SyllabusOut:
    repo = SyllabusRepository(db, user)
    syllabus = repo.get(syllabus_id)
    if syllabus is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Syllabus not found")
    return _build_syllabus_out(repo, syllabus)


@router.put("/syllabus/{syllabus_id}", response_model=SyllabusOut)
def update_syllabus(
    syllabus_id: uuid.UUID,
    body: SyllabusStructure,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> SyllabusOut:
    repo = SyllabusRepository(db, user)
    syllabus = repo.get(syllabus_id)
    if syllabus is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Syllabus not found")
    if syllabus.status == "confirmed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Confirmed syllabus cannot be modified",
        )
    repo.replace_structure(syllabus, body)
    return _build_syllabus_out(repo, syllabus)


@router.post("/syllabus/{syllabus_id}/confirm", response_model=SyllabusConfirmOut)
def confirm_syllabus(
    syllabus_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> SyllabusConfirmOut:
    repo = SyllabusRepository(db, user)
    pair = repo.get_with_subject(syllabus_id)
    if pair is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Syllabus not found")
    syllabus, subject = pair
    if syllabus.status == "confirmed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Syllabus is already confirmed",
        )

    mods_with_topics = repo.get_modules_with_topics(syllabus.id)
    items: list[tuple[uuid.UUID, str]] = []
    for mod, topics in mods_with_topics:
        for topic in topics:
            desc = f" {topic.description}".rstrip() if topic.description else ""
            text = f"Module {mod.number}: {mod.title}. Topic: {topic.title}.{desc}"
            items.append((topic.id, text))

    if not items:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cannot confirm syllabus with no topics",
        )

    vectors = embeddings.embed_texts([txt for _, txt in items])
    chunks = [(tid, txt, vec) for (tid, txt), vec in zip(items, vectors, strict=True)]
    repo.confirm(syllabus, subject, chunks)
    return SyllabusConfirmOut(
        id=syllabus.id,
        status=syllabus.status,
        chunks_created=len(chunks),
    )
