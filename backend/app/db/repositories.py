import uuid

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.db.models import AppUser, Role, Subject


class SubjectRepository:
    def __init__(self, db: Session, user: AppUser) -> None:
        self.db = db
        self.user = user

    def _scoped(self) -> Select[Subject]:
        q = select(Subject).where(Subject.institution_id == self.user.institution_id)
        if self.user.role != Role.ADMIN:
            q = q.where(Subject.department_id == self.user.department_id)
        return q

    def list(self) -> list[Subject]:
        return list(self.db.scalars(self._scoped()).all())

    def get(self, subject_id: uuid.UUID) -> Subject | None:
        return self.db.scalars(self._scoped().where(Subject.id == subject_id)).first()
