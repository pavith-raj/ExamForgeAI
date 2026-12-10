import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.db.models import Role


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10)
    role: Role
    department_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def check_department_for_role(self) -> "UserCreate":
        if self.role in (Role.LECTURER, Role.HOD) and self.department_id is None:
            raise ValueError("department_id is required for LECTURER and HOD roles")
        return self


class UserUpdate(BaseModel):
    is_active: bool | None = None
    role: Role | None = None
    department_id: uuid.UUID | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    institution_id: uuid.UUID
    department_id: uuid.UUID | None
    email: str
    role: Role
    is_active: bool
