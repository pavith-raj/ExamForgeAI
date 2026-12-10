from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import AppUser, Department, Institution, Role


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_admin_cannot_deactivate_self_or_change_own_role(
    client: TestClient, db: Session
) -> None:
    inst = Institution(name="F6 Inst 1")
    db.add(inst)
    db.flush()
    dept = Department(institution_id=inst.id, name="CS")
    db.add(dept)
    db.flush()
    admin1 = AppUser(
        institution_id=inst.id,
        department_id=None,
        email="admin1@f6.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.ADMIN,
        is_active=True,
    )
    admin2 = AppUser(
        institution_id=inst.id,
        department_id=None,
        email="admin2@f6.edu",
        password_hash=hash_password("strongpass123"),
        role=Role.ADMIN,
        is_active=True,
    )
    db.add_all([admin1, admin2])
    db.flush()

    tok1 = _login(client, admin1.email, "strongpass123")

    self_deact = client.patch(
        f"/users/{admin1.id}",
        headers=_auth_header(tok1),
        json={"is_active": False},
    )
    assert self_deact.status_code == 409

    self_demote = client.patch(
        f"/users/{admin1.id}",
        headers=_auth_header(tok1),
        json={"role": "LECTURER", "department_id": str(dept.id)},
    )
    assert self_demote.status_code == 409

    # Can deactivate another admin when 2 active admins exist
    other_deact = client.patch(
        f"/users/{admin2.id}",
        headers=_auth_header(tok1),
        json={"is_active": False},
    )
    assert other_deact.status_code == 200
    assert other_deact.json()["is_active"] is False

    # Now admin1 is the last active admin and still cannot deactivate/demote self
    last_deact = client.patch(
        f"/users/{admin1.id}",
        headers=_auth_header(tok1),
        json={"is_active": False},
    )
    assert last_deact.status_code == 409
