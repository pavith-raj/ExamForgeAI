import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

_QuestionText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=5, max_length=2000),
]


class QuestionCreate(BaseModel):
    text: _QuestionText
    marks: int = Field(ge=1, le=100)
    topic_id: uuid.UUID | None = None


class QuestionUpdate(BaseModel):
    text: _QuestionText
    marks: int = Field(ge=1, le=100)
    topic_id: uuid.UUID | None = None


class QuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    institution_id: uuid.UUID
    subject_id: uuid.UUID
    topic_id: uuid.UUID | None
    text: str
    marks: int
    created_at: datetime
