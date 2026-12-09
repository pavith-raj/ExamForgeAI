import uuid

from sqlalchemy import Select, delete, select
from sqlalchemy.orm import Session

from app.db.models import AppUser, Chunk, Department, Module, Role, Subject, Syllabus, Topic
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

    def get_department(self, department_id: uuid.UUID) -> Department | None:
        q = select(Department).where(
            Department.id == department_id,
            Department.institution_id == self.user.institution_id,
        )
        return self.db.scalars(q).first()

    def email_exists(self, email: str) -> bool:
        return self.db.scalars(select(AppUser.id).where(AppUser.email == email)).first() is not None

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


class SubjectRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user

    def _scoped(self) -> Select[Subject]:
        return select(Subject).where(
            Subject.institution_id == self.user.institution_id,
            Subject.department_id == self.user.department_id,
        )

    def list(self) -> list[Subject]:
        return list(self.db.scalars(self._scoped()).all())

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
