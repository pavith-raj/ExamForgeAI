import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.core.security import hash_password
from app.db.models import AppUser, Role
from app.db.repositories import UserRepository
from app.schemas.user import UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])

_ADMIN_ONLY = require_roles(Role.ADMIN)


@router.get("", response_model=list[UserOut])
def list_users(
    admin: Annotated[AppUser, Depends(_ADMIN_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> list[AppUser]:
    return UserRepository(db, admin).list()


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    body: UserCreate,
    admin: Annotated[AppUser, Depends(_ADMIN_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> AppUser:
    repo = UserRepository(db, admin)
    if repo.email_exists(body.email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already exists")
    if body.department_id is not None and repo.get_department(body.department_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found")
    return repo.create(
        email=body.email,
        password_hash=hash_password(body.password),
        role=body.role,
        department_id=body.department_id,
    )


@router.patch("/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    body: UserUpdate,
    admin: Annotated[AppUser, Depends(_ADMIN_ONLY)],
    db: Annotated[Session, Depends(get_db)],
) -> AppUser:
    repo = UserRepository(db, admin)
    target = repo.get(user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    update_dept = "department_id" in body.model_fields_set
    new_role = body.role if body.role is not None else target.role
    new_dept = body.department_id if update_dept else target.department_id
    new_is_active = body.is_active if body.is_active is not None else target.is_active

    if target.id == admin.id:
        if body.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You cannot deactivate your own account",
            )
        if body.role is not None and body.role != target.role:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You cannot change your own role",
            )

    if (
        target.role == Role.ADMIN
        and target.is_active
        and (not new_is_active or new_role != Role.ADMIN)
        and repo.count_active_admins() <= 1
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot deactivate or demote the last active admin",
        )

    if new_role in (Role.LECTURER, Role.HOD) and new_dept is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="department_id is required for LECTURER and HOD roles",
        )
    if update_dept and body.department_id is not None:
        if repo.get_department(body.department_id) is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Department not found",
            )

    return repo.update(
        target,
        is_active=body.is_active,
        role=body.role,
        department_id=body.department_id,
        update_department=update_dept,
    )
