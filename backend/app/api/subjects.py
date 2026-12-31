import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.db.models import AppUser, Role, Subject
from app.db.repositories import SubjectRepository
from app.schemas.subject import (
    AssignedLecturerOut,
    SubjectAssignmentIn,
    SubjectCreate,
    SubjectOut,
    SubjectUpdate,
)
from app.schemas.user import UserOut

router = APIRouter(prefix="/subjects", tags=["subjects"])

_SUBJECT_ROLES = require_roles(Role.LECTURER, Role.HOD)
_HOD_ONLY = require_roles(Role.HOD)


def _to_subject_out(subject: Subject, lecturers: list[AppUser]) -> SubjectOut:
    return SubjectOut(
        id=subject.id,
        institution_id=subject.institution_id,
        department_id=subject.department_id,
        code=subject.code,
        name=subject.name,
        owner_id=subject.owner_id,
        assigned_lecturers=[AssignedLecturerOut.model_validate(u) for u in lecturers],
    )


@router.get("", response_model=list[SubjectOut])
def list_subjects(
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> list[SubjectOut]:
    repo = SubjectRepository(db, user)
    subjects = repo.list()
    assign_map = repo.list_assignments_map([s.id for s in subjects])
    return [_to_subject_out(s, assign_map.get(s.id, [])) for s in subjects]


@router.get("/lecturers", response_model=list[UserOut])
def list_department_lecturers(
    user: Annotated[AppUser, Depends(_HOD_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> list[AppUser]:
    return SubjectRepository(db, user).list_department_lecturers()


@router.get("/{subject_id}", response_model=SubjectOut)
def get_subject(
    subject_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
) -> SubjectOut:
    repo = SubjectRepository(db, user)
    subject = repo.get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return _to_subject_out(subject, repo.list_assignments(subject.id))


@router.post("", response_model=SubjectOut, status_code=status.HTTP_201_CREATED)
def create_subject(
    body: SubjectCreate,
    user: Annotated[AppUser, Depends(_HOD_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> SubjectOut:
    repo = SubjectRepository(db, user)
    if repo.get_by_code(body.code) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Subject code already exists",
        )
    subject = repo.create(code=body.code, name=body.name)
    return _to_subject_out(subject, [])


@router.patch("/{subject_id}", response_model=SubjectOut)
def update_subject(
    subject_id: uuid.UUID,
    body: SubjectUpdate,
    user: Annotated[AppUser, Depends(_HOD_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> SubjectOut:
    repo = SubjectRepository(db, user)
    subject = repo.get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    if body.code is not None and body.code != subject.code:
        if repo.get_by_code(body.code) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Subject code already exists",
            )
    updated = repo.update(subject, code=body.code, name=body.name)
    return _to_subject_out(updated, repo.list_assignments(updated.id))


@router.delete("/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(
    subject_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_HOD_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    repo = SubjectRepository(db, user)
    subject = repo.get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    repo.delete(subject)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{subject_id}/assignments", response_model=SubjectOut)
def assign_subject_lecturer(
    subject_id: uuid.UUID,
    body: SubjectAssignmentIn,
    user: Annotated[AppUser, Depends(_HOD_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> SubjectOut:
    repo = SubjectRepository(db, user)
    subject = repo.get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    lecturer = repo.get_department_lecturer(body.lecturer_id)
    if lecturer is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lecturer not found in your department",
        )
    if lecturer.role != Role.LECTURER or not lecturer.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Target user must be an active lecturer",
        )

    repo.assign_lecturer(subject, lecturer.id)
    return _to_subject_out(subject, repo.list_assignments(subject.id))


@router.delete("/{subject_id}/assignments/{lecturer_id}", response_model=SubjectOut)
def unassign_subject_lecturer(
    subject_id: uuid.UUID,
    lecturer_id: uuid.UUID,
    user: Annotated[AppUser, Depends(_HOD_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> SubjectOut:
    repo = SubjectRepository(db, user)
    subject = repo.get(subject_id)
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    if not repo.unassign_lecturer(subject, lecturer_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignment not found",
        )
    return _to_subject_out(subject, repo.list_assignments(subject.id))
