import os

from dotenv import load_dotenv
from sqlalchemy import select

from app.core.security import hash_password
from app.db.models import AppUser, Department, Institution, Role
from app.db.session import SessionLocal

_REQUIRED_VARS = (
    "SEED_INSTITUTION",
    "SEED_DEPARTMENT",
    "SEED_ADMIN_EMAIL",
    "SEED_ADMIN_PASSWORD",
)


def seed() -> None:
    load_dotenv()
    missing = [k for k in _REQUIRED_VARS if not os.environ.get(k)]
    if missing:
        raise SystemExit(
            f"Missing required environment variables: {', '.join(missing)}. "
            "Set them in backend/.env or your shell environment."
        )

    inst_name = os.environ["SEED_INSTITUTION"]
    dept_name = os.environ["SEED_DEPARTMENT"]
    admin_email = os.environ["SEED_ADMIN_EMAIL"]
    admin_password = os.environ["SEED_ADMIN_PASSWORD"]

    if len(admin_password) < 10:
        raise ValueError("SEED_ADMIN_PASSWORD must be at least 10 characters long.")

    with SessionLocal() as db:
        inst = db.scalars(select(Institution).where(Institution.name == inst_name)).first()
        if inst is None:
            inst = Institution(name=inst_name)
            db.add(inst)
            db.flush()

        dept = db.scalars(
            select(Department).where(
                Department.institution_id == inst.id,
                Department.name == dept_name,
            )
        ).first()
        if dept is None:
            dept = Department(institution_id=inst.id, name=dept_name)
            db.add(dept)
            db.flush()

        user = db.scalars(select(AppUser).where(AppUser.email == admin_email)).first()
        if user is None:
            user = AppUser(
                institution_id=inst.id,
                department_id=None,
                email=admin_email,
                password_hash=hash_password(admin_password),
                role=Role.ADMIN,
                is_active=True,
            )
            db.add(user)

        db.commit()
        print(f"Seeded institution={inst.name}, department={dept.name}, admin={user.email}")


if __name__ == "__main__":
    seed()
