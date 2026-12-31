import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

_QuestionText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=5, max_length=2000),
]


class ExtractedQuestionItem(BaseModel):
    question_number: str = ""
    text: str
    marks: int = Field(ge=1, le=100)
    category: Literal["syllabus_matched", "out_of_syllabus"]
    suggested_topic_id: uuid.UUID | None = None
    suggested_topic_title: str | None = None
    suggested_module_number: int | None = None
    similarity_score: float | None = None
    is_duplicate: bool = False
    duplicate_question_id: uuid.UUID | None = None


class QuestionPaperExtractOut(BaseModel):
    filename: str
    used_ocr: bool
    questions: list[ExtractedQuestionItem]


class QuestionPaperConfirmItem(BaseModel):
    question_number: str = ""
    text: _QuestionText
    marks: int = Field(ge=1, le=100)
    decision: Literal["approve", "reference", "reject"]
    topic_id: uuid.UUID | None = None
    similarity_score: float | None = None


class QuestionPaperConfirmIn(BaseModel):
    source_filename: str = Field(min_length=1, max_length=255)
    items: list[QuestionPaperConfirmItem] = Field(min_length=1)


class QuestionPaperConfirmOut(BaseModel):
    approved_created: int
    references_saved: int
    duplicates_skipped: int
    rejected_count: int


class PreviousQuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    subject_id: uuid.UUID
    source_filename: str
    question_number: str
    text: str
    marks: int
    suggested_topic_id: uuid.UUID | None
    similarity_score: float | None
    created_at: datetime


class PreviousQuestionPromoteIn(BaseModel):
    text: _QuestionText | None = None
    marks: int | None = Field(default=None, ge=1, le=100)
    topic_id: uuid.UUID | None = None
