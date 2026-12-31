import uuid
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.core.config import settings
from app.db.models import AppUser, PreviousQuestion, Question, Role
from app.db.repositories import (
    ChunkRepository,
    PreviousQuestionRepository,
    QuestionRepository,
    SubjectRepository,
)
from app.schemas.question import QuestionOut
from app.schemas.question_paper import (
    ExtractedQuestionItem,
    PreviousQuestionOut,
    PreviousQuestionPromoteIn,
    QuestionPaperConfirmIn,
    QuestionPaperConfirmOut,
    QuestionPaperExtractOut,
)
from app.services import embeddings
from app.services.ingestion import question_paper as qp_service

router = APIRouter(tags=["question-papers"])

_SUBJECT_ROLES = require_roles(Role.LECTURER, Role.HOD)
_MAX_BYTES = 10 * 1024 * 1024
_MATCH_THRESHOLD = 0.45


def _embed_batch(texts: list[str]) -> list[list[float]]:
    try:
        return embeddings.embed_texts(texts)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Embedding service unavailable",
        ) from exc


@router.post(
    "/subjects/{subject_id}/question-paper/extract",
    response_model=QuestionPaperExtractOut,
)
def extract_question_paper(
    subject_id: uuid.UUID,
    file: UploadFile,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> QuestionPaperExtractOut:
    subject = SubjectRepository(db, user).get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    orig_name = file.filename or "question_paper.pdf"
    if Path(orig_name).suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only .pdf files are supported",
        )

    data = file.file.read(_MAX_BYTES + 1)
    if len(data) > _MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds maximum size of 10 MB",
        )
    if not data.startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Invalid PDF file header",
        )

    storage_root = Path(settings.storage_dir)
    storage_root.mkdir(parents=True, exist_ok=True)
    dest_path = storage_root / f"{uuid.uuid4()}.pdf"
    dest_path.write_bytes(data)

    try:
        raw_text, used_ocr = qp_service.extract_pdf_text_with_ocr(dest_path)
        raw_questions = qp_service.extract_questions_from_text(raw_text)
    except Exception as exc:
        msg = str(exc) or "Failed to extract questions from PDF"
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=msg) from exc
    finally:
        dest_path.unlink(missing_ok=True)

    if not raw_questions:
        return QuestionPaperExtractOut(filename=orig_name, used_ocr=used_ocr, questions=[])

    vectors = _embed_batch([q.text for q in raw_questions])
    chunk_repo = ChunkRepository(db, user)
    q_repo = QuestionRepository(db, user)
    seen_norms: set[str] = set()
    items: list[ExtractedQuestionItem] = []

    for raw_q, vec in zip(raw_questions, vectors, strict=True):
        matches = chunk_repo.search(subject.id, vec, k=1) or []
        best = matches[0] if matches else None
        is_matched = best is not None and best.score >= _MATCH_THRESHOLD

        category: Literal["syllabus_matched", "out_of_syllabus"] = (
            "syllabus_matched" if is_matched else "out_of_syllabus"
        )
        norm = " ".join(raw_q.text.lower().split())
        dup_id = q_repo.find_duplicate(subject.id, raw_q.text, vec)
        is_dup = dup_id is not None or norm in seen_norms
        seen_norms.add(norm)

        items.append(
            ExtractedQuestionItem(
                question_number=raw_q.question_number,
                text=raw_q.text,
                marks=raw_q.marks,
                category=category,
                suggested_topic_id=best.topic_id if is_matched and best else None,
                suggested_topic_title=best.topic_title if is_matched and best else None,
                suggested_module_number=best.module_number if is_matched and best else None,
                similarity_score=best.score if best else None,
                is_duplicate=is_dup,
                duplicate_question_id=dup_id,
            )
        )

    return QuestionPaperExtractOut(filename=orig_name, used_ocr=used_ocr, questions=items)


@router.post(
    "/subjects/{subject_id}/question-paper/confirm",
    response_model=QuestionPaperConfirmOut,
    status_code=status.HTTP_201_CREATED,
)
def confirm_question_paper(
    subject_id: uuid.UUID,
    body: QuestionPaperConfirmIn,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> QuestionPaperConfirmOut:
    subject = SubjectRepository(db, user).get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    q_repo = QuestionRepository(db, user)
    pq_repo = PreviousQuestionRepository(db, user)

    for item in body.items:
        if item.decision == "approve" and item.topic_id is not None:
            if not q_repo.topic_belongs_to_confirmed_subject(item.topic_id, subject.id):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Topic does not belong to a confirmed syllabus of this subject",
                )

    approve_items = [item for item in body.items if item.decision == "approve"]
    approve_vectors = _embed_batch([item.text for item in approve_items]) if approve_items else []
    vec_iter = iter(approve_vectors)

    approved_created = 0
    references_saved = 0
    duplicates_skipped = 0
    rejected_count = 0

    for item in body.items:
        if item.decision == "reject":
            rejected_count += 1
        elif item.decision == "approve":
            vec = next(vec_iter)
            if q_repo.find_duplicate(subject.id, item.text, vec) is not None:
                duplicates_skipped += 1
                continue
            q_repo.create(subject, item.text, item.marks, item.topic_id, vec)
            approved_created += 1
        else:
            pq_repo.create(
                subject=subject,
                source_filename=body.source_filename,
                question_number=item.question_number.strip()[:32],
                text=item.text,
                marks=item.marks,
                suggested_topic_id=item.topic_id,
                similarity_score=item.similarity_score,
            )
            references_saved += 1

    return QuestionPaperConfirmOut(
        approved_created=approved_created,
        references_saved=references_saved,
        duplicates_skipped=duplicates_skipped,
        rejected_count=rejected_count,
    )


@router.get(
    "/subjects/{subject_id}/previous-questions",
    response_model=list[PreviousQuestionOut],
)
def list_previous_questions(
    subject_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> list[PreviousQuestion]:
    items = PreviousQuestionRepository(db, user).list_for_subject(subject_id)
    if items is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return items


@router.post("/previous-questions/{pq_id}/promote", response_model=QuestionOut)
def promote_previous_question(
    pq_id: uuid.UUID,
    body: PreviousQuestionPromoteIn,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> Question:
    pq_repo = PreviousQuestionRepository(db, user)
    pq = pq_repo.get(pq_id)
    if pq is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Reference question not found"
        )

    subject = SubjectRepository(db, user).get(pq.subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    q_repo = QuestionRepository(db, user)
    topic_id = body.topic_id if "topic_id" in body.model_fields_set else pq.suggested_topic_id
    if topic_id is not None and not q_repo.topic_belongs_to_confirmed_subject(topic_id, subject.id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Topic does not belong to a confirmed syllabus of this subject",
        )

    text = body.text or pq.text
    marks = body.marks if body.marks is not None else pq.marks
    vec = _embed_batch([text])[0]

    if q_repo.find_duplicate(subject.id, text, vec) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A duplicate or near-duplicate question already exists in the Question Bank",
        )

    created = q_repo.create(subject, text, marks, topic_id, vec)
    pq_repo.delete(pq)
    return created


@router.delete("/previous-questions/{pq_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_previous_question(
    pq_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    pq_repo = PreviousQuestionRepository(db, user)
    pq = pq_repo.get(pq_id)
    if pq is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Reference question not found"
        )
    pq_repo.delete(pq)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
