import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.db.models import AppUser, Question, Role
from app.db.repositories import QuestionRepository, SubjectRepository
from app.schemas.question import QuestionCreate, QuestionOut, QuestionUpdate
from app.services import embeddings

router = APIRouter(tags=["questions"])

_SUBJECT_ROLES = require_roles(Role.LECTURER, Role.HOD)


def _embed_one(text: str) -> list[float]:
    try:
        return embeddings.embed_texts([text])[0]
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Embedding service unavailable",
        ) from exc


@router.post(
    "/subjects/{subject_id}/questions",
    response_model=QuestionOut,
    status_code=status.HTTP_201_CREATED,
)
def create_question(
    subject_id: uuid.UUID,
    body: QuestionCreate,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> Question:
    subject = SubjectRepository(db, user).get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    repo = QuestionRepository(db, user)
    if body.topic_id is not None and not repo.topic_belongs_to_confirmed_subject(
        body.topic_id, subject.id
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Topic does not belong to a confirmed syllabus of this subject",
        )

    vector = _embed_one(body.text)
    return repo.create(subject, body.text, body.marks, body.topic_id, vector)


@router.get("/subjects/{subject_id}/questions", response_model=list[QuestionOut])
def list_questions(
    subject_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
    topic_id: uuid.UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[Question]:
    items = QuestionRepository(db, user).list_for_subject(subject_id, topic_id, limit, offset)
    if items is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return items


@router.put("/questions/{question_id}", response_model=QuestionOut)
def update_question(
    question_id: uuid.UUID,
    body: QuestionUpdate,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> Question:
    repo = QuestionRepository(db, user)
    question = repo.get(question_id)
    if question is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")

    if body.topic_id is not None and not repo.topic_belongs_to_confirmed_subject(
        body.topic_id, question.subject_id
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Topic does not belong to a confirmed syllabus of this subject",
        )

    new_vector = _embed_one(body.text) if body.text != question.text else None
    return repo.update(question, body.text, body.marks, body.topic_id, new_vector)


@router.delete("/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(
    question_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    repo = QuestionRepository(db, user)
    question = repo.get(question_id)
    if question is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")
    repo.delete(question)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
