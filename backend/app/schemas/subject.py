import uuid

from pydantic import BaseModel, ConfigDict, Field


class SubjectCreate(BaseModel):
    code: str = Field(min_length=1)
    name: str = Field(min_length=1)


class SubjectUpdate(BaseModel):
    code: str | None = Field(default=None, min_length=1)
    name: str | None = Field(default=None, min_length=1)


class AssignedLecturerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str


class SubjectAssignmentIn(BaseModel):
    lecturer_id: uuid.UUID


class SubjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    institution_id: uuid.UUID
    department_id: uuid.UUID
    code: str
    name: str
    owner_id: uuid.UUID
    assigned_lecturers: list[AssignedLecturerOut] = []
