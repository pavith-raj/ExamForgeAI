import enum
import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase): ...

class Role(enum.StrEnum):
    LECTURER = "LECTURER"
    HOD = "HOD"
    ADMIN = "ADMIN"


def uid() -> uuid.UUID:
    return uuid.uuid4()

class Institution(Base):
    __tablename__ = "institution"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String, unique=True)

class Department(Base):
    __tablename__ = "department"
    __table_args__ = (UniqueConstraint("institution_id", "name"),)
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    institution_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("institution.id"), index=True)
    name: Mapped[str] = mapped_column(String)

class AppUser(Base):
    __tablename__ = "app_user"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    institution_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("institution.id"), index=True)
    department_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("department.id"))
    email: Mapped[str] = mapped_column(String, unique=True)   # globally unique for the MVP
    password_hash: Mapped[str] = mapped_column(String)
    role: Mapped[Role] = mapped_column(Enum(Role))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

class Subject(Base):
    __tablename__ = "subject"
    __table_args__ = (UniqueConstraint("institution_id", "code"),)
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    institution_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("institution.id"), index=True)
    department_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("department.id"), index=True)
    code: Mapped[str] = mapped_column(String)
    name: Mapped[str] = mapped_column(String)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id"))


class SubjectAssignment(Base):
    __tablename__ = "subject_assignment"
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subject.id", ondelete="CASCADE"), primary_key=True
    )
    lecturer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class Syllabus(Base):
    __tablename__ = "syllabus"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subject.id"), index=True)
    filename: Mapped[str] = mapped_column(String)
    storage_path: Mapped[str] = mapped_column(String)
    status: Mapped[str] = mapped_column(String, default="draft")   # draft | confirmed
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

class Module(Base):
    __tablename__ = "module"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    syllabus_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("syllabus.id"), index=True)
    number: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String)

class Topic(Base):
    __tablename__ = "topic"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    module_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("module.id"), index=True)
    title: Mapped[str] = mapped_column(String)
    description: Mapped[str] = mapped_column(Text, default="")

class Chunk(Base):
    __tablename__ = "chunk"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    institution_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("institution.id"), index=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subject.id"), index=True)
    topic_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("topic.id"))
    text: Mapped[str] = mapped_column(Text)
    embedding: Mapped[list[float]] = mapped_column(Vector(384))

class Question(Base):
    __tablename__ = "question"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    institution_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("institution.id"), index=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("subject.id"), index=True)
    topic_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("topic.id"))
    text: Mapped[str] = mapped_column(Text)
    marks: Mapped[int] = mapped_column(Integer)
    embedding: Mapped[list[float]] = mapped_column(Vector(384))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class PreviousQuestion(Base):
    __tablename__ = "previous_question"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uid)
    institution_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("institution.id"), index=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subject.id", ondelete="CASCADE"), index=True
    )
    source_filename: Mapped[str] = mapped_column(String)
    question_number: Mapped[str] = mapped_column(String, default="")
    text: Mapped[str] = mapped_column(Text)
    marks: Mapped[int] = mapped_column(Integer)
    suggested_topic_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("topic.id", ondelete="SET NULL")
    )
    similarity_score: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )