from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.core.security import create_access_token, verify_password
from app.db.models import AppUser
from app.db.repositories import get_user_by_email
from app.schemas.auth import TokenOut
from app.schemas.user import UserOut

router = APIRouter(tags=["auth"])

_LOGIN_ERROR = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Invalid email or password",
    headers={"WWW-Authenticate": "Bearer"},
)


@router.post("/auth/login", response_model=TokenOut)
def login(
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: Annotated[Session, Depends(get_db)],
) -> TokenOut:
    user = get_user_by_email(db, form.username)
    if user is None or not user.is_active or not verify_password(form.password, user.password_hash):
        raise _LOGIN_ERROR
    token = create_access_token(
        user_id=str(user.id),
        role=user.role.value,
        institution_id=str(user.institution_id),
        department_id=str(user.department_id) if user.department_id is not None else None,
    )
    return TokenOut(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(current_user: Annotated[AppUser, Depends(get_current_user)]) -> AppUser:
    return current_user
