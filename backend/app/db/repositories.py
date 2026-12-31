import builtins
import uuid

from sqlalchemy import Select, delete, func, select
from sqlalchemy.orm import Session

from app.db.models import (
    AppUser,
    Chunk,
    Department,
    Module,
    PreviousQuestion,
    Question,
    Role,
    Subject,
    SubjectAssignment,
    Syllabus,
    Topic,
)
from app.schemas.search import SearchResultOut
from app.schemas.syllabus import SyllabusStructure


def get_user_by_email(db: Session, email: str) -> AppUser | None:
    return db.scalars(select(AppUser).where(AppUser.email == email)).first()


def get_user_by_id(db: Session, user_id: uuid.UUID) -> AppUser | None:
    return db.scalars(select(AppUser).where(AppUser.id == user_id)).first()


class UserRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user

    def _scoped(self) -> Select[AppUser]:
        return select(AppUser).where(AppUser.institution_id == self.user.institution_id)

    def get(self, user_id: uuid.UUID) -> AppUser | None:
        return self.db.scalars(self._scoped().where(AppUser.id == user_id)).first()

    def list(self) -> list[AppUser]:
        return list(self.db.scalars(self._scoped().order_by(AppUser.email)).all())

    def get_department(self, department_id: uuid.UUID) -> Department | None:
        q = select(Department).where(
            Department.id == department_id,
            Department.institution_id == self.user.institution_id,
        )
        return self.db.scalars(q).first()

    def email_exists(self, email: str) -> bool:
        return self.db.scalars(select(AppUser.id).where(AppUser.email == email)).first() is not None

    def count_active_admins(self) -> int:
        q = (
            select(func.count())
            .select_from(AppUser)
            .where(
                AppUser.institution_id == self.user.institution_id,
                AppUser.role == Role.ADMIN,
                AppUser.is_active.is_(True),
            )
        )
        return int(self.db.scalar(q) or 0)

    def create(
        self,
        email: str,
        password_hash: str,
        role: Role,
        department_id: uuid.UUID | None,
    ) -> AppUser:
        new_user = AppUser(
            institution_id=self.user.institution_id,
            department_id=department_id,
            email=email,
            password_hash=password_hash,
            role=role,
            is_active=True,
        )
        self.db.add(new_user)
        self.db.commit()
        self.db.refresh(new_user)
        return new_user

    def update(
        self,
        target: AppUser,
        *,
        is_active: bool | None = None,
        role: Role | None = None,
        department_id: uuid.UUID | None = None,
        update_department: bool = False,
    ) -> AppUser:
        if is_active is not None:
            target.is_active = is_active
        if role is not None:
            target.role = role
        if update_department:
            target.department_id = department_id
        self.db.commit()
        self.db.refresh(target)
        return target


class DepartmentRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user

    def _scoped(self) -> Select[Department]:
        return select(Department).where(Department.institution_id == self.user.institution_id)

    def list(self) -> list[Department]:
        return list(self.db.scalars(self._scoped().order_by(Department.name)).all())

    def get_by_name(self, name: str) -> Department | None:
        return self.db.scalars(self._scoped().where(Department.name == name)).first()

    def create(self, name: str) -> Department:
        dept = Department(institution_id=self.user.institution_id, name=name)
        self.db.add(dept)
        self.db.commit()
        self.db.refresh(dept)
        return dept


class SubjectRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user

    def _scoped(self) -> Select[Subject]:
        q = select(Subject).where(
            Subject.institution_id == self.user.institution_id,
            Subject.department_id == self.user.department_id,
        )
        if self.user.role == Role.LECTURER:
            q = q.join(SubjectAssignment, SubjectAssignment.subject_id == Subject.id).where(
                SubjectAssignment.lecturer_id == self.user.id
            )
        return q

    def list(self) -> list[Subject]:
        return list(self.db.scalars(self._scoped().order_by(Subject.code)).all())

    def get(self, subject_id: uuid.UUID) -> Subject | None:
        return self.db.scalars(self._scoped().where(Subject.id == subject_id)).first()

    def get_by_code(self, code: str) -> Subject | None:
        q = select(Subject).where(
            Subject.institution_id == self.user.institution_id,
            Subject.code == code,
        )
        return self.db.scalars(q).first()

    def create(self, code: str, name: str) -> Subject:
        assert self.user.department_id is not None
        subject = Subject(
            institution_id=self.user.institution_id,
            department_id=self.user.department_id,
            code=code,
            name=name,
            owner_id=self.user.id,
        )
        self.db.add(subject)
        self.db.commit()
        self.db.refresh(subject)
        return subject

    def update(self, subject: Subject, *, code: str | None, name: str | None) -> Subject:
        if code is not None:
            subject.code = code
        if name is not None:
            subject.name = name
        self.db.commit()
        self.db.refresh(subject)
        return subject

    def delete(self, subject: Subject) -> None:
        syl_ids = select(Syllabus.id).where(Syllabus.subject_id == subject.id)
        mod_ids = select(Module.id).where(Module.syllabus_id.in_(syl_ids))
        self.db.execute(delete(Chunk).where(Chunk.subject_id == subject.id))
        self.db.execute(delete(Question).where(Question.subject_id == subject.id))
        self.db.execute(
            delete(PreviousQuestion).where(PreviousQuestion.subject_id == subject.id)
        )
        self.db.execute(delete(Topic).where(Topic.module_id.in_(mod_ids)))
        self.db.execute(delete(Module).where(Module.syllabus_id.in_(syl_ids)))
        self.db.execute(delete(Syllabus).where(Syllabus.subject_id == subject.id))
        self.db.execute(
            delete(SubjectAssignment).where(SubjectAssignment.subject_id == subject.id)
        )
        self.db.delete(subject)
        self.db.commit()

    def list_department_lecturers(self) -> builtins.list[AppUser]:
        q = (
            select(AppUser)
            .where(
                AppUser.institution_id == self.user.institution_id,
                AppUser.department_id == self.user.department_id,
                AppUser.role == Role.LECTURER,
                AppUser.is_active.is_(True),
            )
            .order_by(AppUser.email)
        )
        return list(self.db.scalars(q).all())

    def get_department_lecturer(self, lecturer_id: uuid.UUID) -> AppUser | None:
        q = select(AppUser).where(
            AppUser.id == lecturer_id,
            AppUser.institution_id == self.user.institution_id,
            AppUser.department_id == self.user.department_id,
        )
        return self.db.scalars(q).first()

    def list_assignments(self, subject_id: uuid.UUID) -> builtins.list[AppUser]:
        q = (
            select(AppUser)
            .join(SubjectAssignment, SubjectAssignment.lecturer_id == AppUser.id)
            .where(SubjectAssignment.subject_id == subject_id)
            .order_by(AppUser.email)
        )
        return list(self.db.scalars(q).all())

    def list_assignments_map(
        self, subject_ids: builtins.list[uuid.UUID]
    ) -> dict[uuid.UUID, builtins.list[AppUser]]:
        if not subject_ids:
            return {}
        q = (
            select(SubjectAssignment.subject_id, AppUser)
            .join(AppUser, SubjectAssignment.lecturer_id == AppUser.id)
            .where(SubjectAssignment.subject_id.in_(subject_ids))
            .order_by(AppUser.email)
        )
        result: dict[uuid.UUID, builtins.list[AppUser]] = {sid: [] for sid in subject_ids}
        for sid, lecturer in self.db.execute(q).all():
            result[sid].append(lecturer)
        return result

    def assign_lecturer(self, subject: Subject, lecturer_id: uuid.UUID) -> None:
        existing = self.db.scalars(
            select(SubjectAssignment).where(
                SubjectAssignment.subject_id == subject.id,
                SubjectAssignment.lecturer_id == lecturer_id,
            )
        ).first()
        if existing is None:
            self.db.add(SubjectAssignment(subject_id=subject.id, lecturer_id=lecturer_id))
            self.db.commit()

    def unassign_lecturer(self, subject: Subject, lecturer_id: uuid.UUID) -> bool:
        existing = self.db.scalars(
            select(SubjectAssignment).where(
                SubjectAssignment.subject_id == subject.id,
                SubjectAssignment.lecturer_id == lecturer_id,
            )
        ).first()
        if existing is None:
            return False
        self.db.delete(existing)
        self.db.commit()
        return True


class SyllabusRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user
        self.subjects = SubjectRepository(db, user)

    def get_with_subject(self, syllabus_id: uuid.UUID) -> tuple[Syllabus, Subject] | None:
        syllabus = self.db.scalars(select(Syllabus).where(Syllabus.id == syllabus_id)).first()
        if syllabus is None:
            return None
        subject = self.subjects.get(syllabus.subject_id)
        if subject is None:
            return None
        return syllabus, subject

    def get(self, syllabus_id: uuid.UUID) -> Syllabus | None:
        pair = self.get_with_subject(syllabus_id)
        return pair[0] if pair is not None else None

    def list_for_subject(self, subject_id: uuid.UUID) -> list[Syllabus] | None:
        subject = self.subjects.get(subject_id)
        if subject is None:
            return None
        q = (
            select(Syllabus)
            .where(Syllabus.subject_id == subject.id)
            .order_by(Syllabus.created_at.desc(), Syllabus.id.desc())
        )
        return list(self.db.scalars(q).all())

    def get_modules_with_topics(self, syllabus_id: uuid.UUID) -> list[tuple[Module, list[Topic]]]:
        modules = list(
            self.db.scalars(
                select(Module).where(Module.syllabus_id == syllabus_id).order_by(Module.number)
            ).all()
        )
        result: list[tuple[Module, list[Topic]]] = []
        for mod in modules:
            topics = list(
                self.db.scalars(select(Topic).where(Topic.module_id == mod.id)).all()
            )
            result.append((mod, topics))
        return result

    def create_with_structure(
        self,
        subject: Subject,
        filename: str,
        storage_path: str,
        structure: SyllabusStructure,
    ) -> Syllabus:
        syllabus = Syllabus(
            subject_id=subject.id,
            filename=filename,
            storage_path=storage_path,
            status="draft",
        )
        self.db.add(syllabus)
        self.db.flush()
        self._insert_modules(syllabus.id, structure)
        self.db.commit()
        self.db.refresh(syllabus)
        return syllabus

    def replace_structure(self, syllabus: Syllabus, structure: SyllabusStructure) -> None:
        mod_ids = select(Module.id).where(Module.syllabus_id == syllabus.id)
        self.db.execute(delete(Topic).where(Topic.module_id.in_(mod_ids)))
        self.db.execute(delete(Module).where(Module.syllabus_id == syllabus.id))
        self._insert_modules(syllabus.id, structure)
        self.db.commit()

    def confirm(
        self,
        syllabus: Syllabus,
        subject: Subject,
        chunks: list[tuple[uuid.UUID, str, list[float]]],
    ) -> None:
        try:
            for topic_id, text, vector in chunks:
                self.db.add(
                    Chunk(
                        institution_id=subject.institution_id,
                        subject_id=subject.id,
                        topic_id=topic_id,
                        text=text,
                        embedding=vector,
                    )
                )
            syllabus.status = "confirmed"
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

    def _insert_modules(self, syllabus_id: uuid.UUID, structure: SyllabusStructure) -> None:
        for mod_in in structure.modules:
            mod = Module(syllabus_id=syllabus_id, number=mod_in.number, title=mod_in.title)
            self.db.add(mod)
            self.db.flush()
            for top_in in mod_in.topics:
                self.db.add(
                    Topic(
                        module_id=mod.id,
                        title=top_in.title,
                        description=top_in.description,
                    )
                )


class ChunkRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user
        self.subjects = SubjectRepository(db, user)

    def search(
        self,
        subject_id: uuid.UUID,
        query_vector: list[float],
        k: int,
    ) -> list[SearchResultOut] | None:
        subject = self.subjects.get(subject_id)
        if subject is None:
            return None

        distance = Chunk.embedding.cosine_distance(query_vector).label("distance")
        q = (
            select(
                Chunk.id,
                Chunk.topic_id,
                Topic.title,
                Module.number,
                Chunk.text,
                distance,
            )
            .join(Topic, Chunk.topic_id == Topic.id)
            .join(Module, Topic.module_id == Module.id)
            .where(
                Chunk.subject_id == subject.id,
                Chunk.institution_id == subject.institution_id,
            )
            .order_by(distance)
            .limit(k)
        )
        rows = self.db.execute(q).all()
        return [
            SearchResultOut(
                chunk_id=row[0],
                topic_id=row[1],
                topic_title=row[2],
                module_number=row[3],
                text=row[4],
                score=round(1.0 - float(row[5]), 3),
            )
            for row in rows
        ]


class QuestionRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user
        self.subjects = SubjectRepository(db, user)

    def topic_belongs_to_confirmed_subject(
        self, topic_id: uuid.UUID, subject_id: uuid.UUID
    ) -> bool:
        q = (
            select(Topic.id)
            .join(Module, Topic.module_id == Module.id)
            .join(Syllabus, Module.syllabus_id == Syllabus.id)
            .where(
                Topic.id == topic_id,
                Syllabus.subject_id == subject_id,
                Syllabus.status == "confirmed",
            )
        )
        return self.db.scalars(q).first() is not None

    def get(self, question_id: uuid.UUID) -> Question | None:
        q = select(Question).where(
            Question.id == question_id,
            Question.institution_id == self.user.institution_id,
        )
        question = self.db.scalars(q).first()
        if question is None or self.subjects.get(question.subject_id) is None:
            return None
        return question

    def list_for_subject(
        self,
        subject_id: uuid.UUID,
        topic_id: uuid.UUID | None,
        limit: int,
        offset: int,
    ) -> list[Question] | None:
        subject = self.subjects.get(subject_id)
        if subject is None:
            return None
        q = select(Question).where(
            Question.subject_id == subject.id,
            Question.institution_id == subject.institution_id,
        )
        if topic_id is not None:
            q = q.where(Question.topic_id == topic_id)
        q = q.order_by(Question.created_at.desc(), Question.id.desc()).limit(limit).offset(offset)
        return list(self.db.scalars(q).all())

    def create(
        self,
        subject: Subject,
        text: str,
        marks: int,
        topic_id: uuid.UUID | None,
        embedding: list[float],
    ) -> Question:
        question = Question(
            institution_id=subject.institution_id,
            subject_id=subject.id,
            topic_id=topic_id,
            text=text,
            marks=marks,
            embedding=embedding,
        )
        self.db.add(question)
        self.db.commit()
        self.db.refresh(question)
        return question

    def update(
        self,
        question: Question,
        text: str,
        marks: int,
        topic_id: uuid.UUID | None,
        embedding: list[float] | None = None,
    ) -> Question:
        question.text = text
        question.marks = marks
        question.topic_id = topic_id
        if embedding is not None:
            question.embedding = embedding
        self.db.commit()
        self.db.refresh(question)
        return question

    def delete(self, question: Question) -> None:
        self.db.delete(question)
        self.db.commit()

    def find_duplicate(
        self,
        subject_id: uuid.UUID,
        text: str,
        embedding: list[float],
        similarity_threshold: float = 0.92,
    ) -> uuid.UUID | None:
        norm = " ".join(text.lower().split())
        existing_rows = self.db.execute(
            select(Question.id, Question.text).where(
                Question.subject_id == subject_id,
                Question.institution_id == self.user.institution_id,
            )
        ).all()
        for qid, qtext in existing_rows:
            if " ".join(qtext.lower().split()) == norm:
                return qid

        distance = Question.embedding.cosine_distance(embedding).label("distance")
        nearest = self.db.execute(
            select(Question.id, distance)
            .where(
                Question.subject_id == subject_id,
                Question.institution_id == self.user.institution_id,
            )
            .order_by(distance)
            .limit(1)
        ).first()
        if nearest is not None and (1.0 - float(nearest[1])) >= similarity_threshold:
            return uuid.UUID(str(nearest[0]))
        return None


class PreviousQuestionRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user
        self.subjects = SubjectRepository(db, user)

    def list_for_subject(self, subject_id: uuid.UUID) -> builtins.list[PreviousQuestion] | None:
        subject = self.subjects.get(subject_id)
        if subject is None:
            return None
        q = (
            select(PreviousQuestion)
            .where(
                PreviousQuestion.subject_id == subject.id,
                PreviousQuestion.institution_id == subject.institution_id,
            )
            .order_by(PreviousQuestion.created_at.desc(), PreviousQuestion.id.desc())
        )
        return list(self.db.scalars(q).all())

    def get(self, pq_id: uuid.UUID) -> PreviousQuestion | None:
        q = select(PreviousQuestion).where(
            PreviousQuestion.id == pq_id,
            PreviousQuestion.institution_id == self.user.institution_id,
        )
        pq = self.db.scalars(q).first()
        if pq is None or self.subjects.get(pq.subject_id) is None:
            return None
        return pq

    def create(
        self,
        subject: Subject,
        source_filename: str,
        question_number: str,
        text: str,
        marks: int,
        suggested_topic_id: uuid.UUID | None,
        similarity_score: float | None,
    ) -> PreviousQuestion:
        pq = PreviousQuestion(
            institution_id=subject.institution_id,
            subject_id=subject.id,
            source_filename=source_filename,
            question_number=question_number,
            text=text,
            marks=marks,
            suggested_topic_id=suggested_topic_id,
            similarity_score=similarity_score,
        )
        self.db.add(pq)
        self.db.commit()
        self.db.refresh(pq)
        return pq

    def delete(self, pq: PreviousQuestion) -> None:
        self.db.delete(pq)
        self.db.commit()
