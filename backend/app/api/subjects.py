import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.db.models import AppUser, Role, Subject
from app.db.repositories import SubjectRepository
from app.schemas.subject import SubjectCreate, SubjectOut

router = APIRouter(prefix="/subjects", tags=["subjects"])

_SUBJECT_ROLES = require_roles(Role.LECTURER, Role.HOD)


@router.get("", response_model=list[SubjectOut])
def list_subjects(
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> list[Subject]:
    return SubjectRepository(db, user).list()


@router.get("/{subject_id}", response_model=SubjectOut)
def get_subject(
    subject_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> Subject:
    subject = SubjectRepository(db, user).get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return subject


@router.post("", response_model=SubjectOut, status_code=status.HTTP_201_CREATED)
def create_subject(
    body: SubjectCreate,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> Subject:
    repo = SubjectRepository(db, user)
    if repo.get_by_code(body.code) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Subject code already exists",
        )
    return repo.create(code=body.code, name=body.name)
