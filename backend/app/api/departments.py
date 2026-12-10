from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.db.models import AppUser, Department, Role
from app.db.repositories import DepartmentRepository
from app.schemas.department import DepartmentCreate, DepartmentOut

router = APIRouter(prefix="/departments", tags=["departments"])

_ADMIN_ONLY = require_roles(Role.ADMIN)


@router.get("", response_model=list[DepartmentOut])
def list_departments(
    admin: Annotated[AppUser, Depends(_ADMIN_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> list[Department]:
    return DepartmentRepository(db, admin).list()


@router.post("", response_model=DepartmentOut, status_code=status.HTTP_201_CREATED)
def create_department(
    body: DepartmentCreate,
    admin: Annotated[AppUser, Depends(_ADMIN_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> Department:
    repo = DepartmentRepository(db, admin)
    if repo.get_by_name(body.name) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Department already exists",
        )
    return repo.create(body.name)
