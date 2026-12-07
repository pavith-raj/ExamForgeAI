import uuid

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.db.models import AppUser, Department, Role, Subject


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
