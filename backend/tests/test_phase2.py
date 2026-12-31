from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import AppUser, Department, Institution, Role, Subject


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/auth/login", data={"username": email, "password": password})
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _seed_org(db: Session, inst_name: str, dept_name: str) -> tuple[Institution, Department]:
    inst = Institution(name=inst_name)
    db.add(inst)
    db.flush()
    dept = Department(institution_id=inst.id, name=dept_name)
    db.add(dept)
    db.flush()
    return inst, dept


def _make_user(
    db: Session,
    inst: Institution,
    dept: Department | None,
    email: str,
    password: str,
    role: Role,
    *,
    is_active: bool = True,
) -> AppUser:
    user = AppUser(
        institution_id=inst.id,
        department_id=dept.id if dept else None,
        email=email,
        password_hash=hash_password(password),
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.flush()
    return user


def test_login_success_and_failures(client: TestClient, db: Session) -> None:
    inst, dept = _seed_org(db, "Inst A", "CS")
    _make_user(db, inst, dept, "lec@a.edu", "strongpass123", Role.LECTURER)

    ok = client.post("/auth/login", data={"username": "lec@a.edu", "password": "strongpass123"})
    assert ok.status_code == 200
    token = ok.json()["access_token"]

    me = client.get("/me", headers=_auth_header(token))
    assert me.status_code == 200
    assert me.json()["email"] == "lec@a.edu"
    assert "password_hash" not in me.json()

    wrong_pw = client.post(
        "/auth/login", data={"username": "lec@a.edu", "password": "wrongpassword"}
    )
    unknown = client.post(
        "/auth/login", data={"username": "nobody@a.edu", "password": "strongpass123"}
    )
    assert wrong_pw.status_code == 401
    assert unknown.status_code == 401
    assert wrong_pw.json()["detail"] == unknown.json()["detail"]


def test_deactivated_user_refused(client: TestClient, db: Session) -> None:
    inst, dept = _seed_org(db, "Inst B", "ECE")
    user = _make_user(db, inst, dept, "inactive@b.edu", "strongpass123", Role.LECTURER)
    token = _login(client, "inactive@b.edu", "strongpass123")

    user.is_active = False
    db.flush()

    login_resp = client.post(
        "/auth/login", data={"username": "inactive@b.edu", "password": "strongpass123"}
    )
    assert login_resp.status_code == 401

    me_resp = client.get("/me", headers=_auth_header(token))
    assert me_resp.status_code == 401


def test_lecturer_gets_403_on_create_user(client: TestClient, db: Session) -> None:
    inst, dept = _seed_org(db, "Inst C", "ME")
    _make_user(db, inst, dept, "lec@c.edu", "strongpass123", Role.LECTURER)
    token = _login(client, "lec@c.edu", "strongpass123")

    resp = client.post(
        "/users",
        headers=_auth_header(token),
        json={
            "email": "new@c.edu",
            "password": "strongpass123",
            "role": "LECTURER",
            "department_id": str(dept.id),
        },
    )
    assert resp.status_code == 403


def test_admin_gets_403_on_subjects(client: TestClient, db: Session) -> None:
    inst, _ = _seed_org(db, "Inst D", "CE")
    _make_user(db, inst, None, "admin@d.edu", "strongpass123", Role.ADMIN)
    token = _login(client, "admin@d.edu", "strongpass123")

    resp = client.get("/subjects", headers=_auth_header(token))
    assert resp.status_code == 403


def test_cross_institution_and_cross_department_subject_404(
    client: TestClient, db: Session
) -> None:
    inst1, dept1 = _seed_org(db, "Inst 1", "CS")
    dept1_other = Department(institution_id=inst1.id, name="Math")
    db.add(dept1_other)
    db.flush()
    inst2, dept2 = _seed_org(db, "Inst 2", "CS")

    lec1 = _make_user(db, inst1, dept1, "lec1@i1.edu", "strongpass123", Role.LECTURER)
    hod1_other = _make_user(db, inst1, dept1_other, "hod@i1.edu", "strongpass123", Role.HOD)
    lec2 = _make_user(db, inst2, dept2, "lec2@i2.edu", "strongpass123", Role.LECTURER)

    subj = Subject(
        institution_id=inst1.id,
        department_id=dept1.id,
        code="CS101",
        name="Intro to CS",
        owner_id=lec1.id,
    )
    db.add(subj)
    db.flush()

    tok_other_inst = _login(client, lec2.email, "strongpass123")
    tok_other_dept = _login(client, hod1_other.email, "strongpass123")

    r1 = client.get(f"/subjects/{subj.id}", headers=_auth_header(tok_other_inst))
    r2 = client.get(f"/subjects/{subj.id}", headers=_auth_header(tok_other_dept))
    assert r1.status_code == 404
    assert r2.status_code == 404


def test_duplicate_email_409_and_duplicate_subject_code_409(
    client: TestClient, db: Session
) -> None:
    inst, dept = _seed_org(db, "Inst E", "IT")
    _make_user(db, inst, None, "admin@e.edu", "strongpass123", Role.ADMIN)
    _make_user(db, inst, dept, "hod@e.edu", "strongpass123", Role.HOD)
    _make_user(db, inst, dept, "lec@e.edu", "strongpass123", Role.LECTURER)

    admin_tok = _login(client, "admin@e.edu", "strongpass123")
    dup_email = client.post(
        "/users",
        headers=_auth_header(admin_tok),
        json={
            "email": "lec@e.edu",
            "password": "strongpass123",
            "role": "LECTURER",
            "department_id": str(dept.id),
        },
    )
    assert dup_email.status_code == 409

    lec_tok = _login(client, "lec@e.edu", "strongpass123")
    lec_create = client.post(
        "/subjects",
        headers=_auth_header(lec_tok),
        json={"code": "IT101", "name": "Networking"},
    )
    assert lec_create.status_code == 403

    hod_tok = _login(client, "hod@e.edu", "strongpass123")
    s1 = client.post(
        "/subjects",
        headers=_auth_header(hod_tok),
        json={"code": "IT101", "name": "Networking"},
    )
    assert s1.status_code == 201
    s2 = client.post(
        "/subjects",
        headers=_auth_header(hod_tok),
        json={"code": "IT101", "name": "Networking II"},
    )
    assert s2.status_code == 409


def test_hod_subject_crud_and_multiple_assignments(
    client: TestClient, db: Session
) -> None:
    inst, dept = _seed_org(db, "Inst S", "CS")
    other_dept = Department(institution_id=inst.id, name="Math")
    db.add(other_dept)
    db.flush()

    hod = _make_user(db, inst, dept, "hod@s.edu", "strongpass123", Role.HOD)
    lec = _make_user(db, inst, dept, "lec@s.edu", "strongpass123", Role.LECTURER)
    other_lec = _make_user(db, inst, other_dept, "olec@s.edu", "strongpass123", Role.LECTURER)

    hod_tok = _login(client, hod.email, "strongpass123")
    lec_tok = _login(client, lec.email, "strongpass123")

    # HOD creates two subjects
    r1 = client.post(
        "/subjects",
        headers=_auth_header(hod_tok),
        json={"code": "CS201", "name": "Algorithms"},
    )
    r2 = client.post(
        "/subjects",
        headers=_auth_header(hod_tok),
        json={"code": "CS202", "name": "Operating Systems"},
    )
    assert r1.status_code == 201
    assert r2.status_code == 201
    s1_id = r1.json()["id"]
    s2_id = r2.json()["id"]

    # Lecturer cannot edit, delete, or manage assignments
    assert (
        client.patch(
            f"/subjects/{s1_id}",
            headers=_auth_header(lec_tok),
            json={"name": "Blocked"},
        ).status_code
        == 403
    )
    assert client.delete(f"/subjects/{s1_id}", headers=_auth_header(lec_tok)).status_code == 403
    assert (
        client.post(
            f"/subjects/{s1_id}/assignments",
            headers=_auth_header(lec_tok),
            json={"lecturer_id": str(lec.id)},
        ).status_code
        == 403
    )

    # Lecturer sees 0 subjects before assignment, 404 on unassigned subject
    assert client.get("/subjects", headers=_auth_header(lec_tok)).json() == []
    assert client.get(f"/subjects/{s1_id}", headers=_auth_header(lec_tok)).status_code == 404

    # HOD edits subject
    upd = client.patch(
        f"/subjects/{s1_id}",
        headers=_auth_header(hod_tok),
        json={"name": "Data Structures & Algorithms"},
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Data Structures & Algorithms"

    # HOD assigns both subjects to the same lecturer
    a1 = client.post(
        f"/subjects/{s1_id}/assignments",
        headers=_auth_header(hod_tok),
        json={"lecturer_id": str(lec.id)},
    )
    a2 = client.post(
        f"/subjects/{s2_id}/assignments",
        headers=_auth_header(hod_tok),
        json={"lecturer_id": str(lec.id)},
    )
    assert a1.status_code == 200
    assert a2.status_code == 200
    assert len(a1.json()["assigned_lecturers"]) == 1

    # HOD cannot assign a lecturer from another department
    cross_dept = client.post(
        f"/subjects/{s1_id}/assignments",
        headers=_auth_header(hod_tok),
        json={"lecturer_id": str(other_lec.id)},
    )
    assert cross_dept.status_code == 404

    # Lecturer sees both assigned subjects
    lec_list = client.get("/subjects", headers=_auth_header(lec_tok))
    assert lec_list.status_code == 200
    assert {s["id"] for s in lec_list.json()} == {s1_id, s2_id}

    # HOD removes one assignment
    rem = client.delete(
        f"/subjects/{s1_id}/assignments/{lec.id}",
        headers=_auth_header(hod_tok),
    )
    assert rem.status_code == 200
    assert rem.json()["assigned_lecturers"] == []
    assert client.get(f"/subjects/{s1_id}", headers=_auth_header(lec_tok)).status_code == 404

    # HOD deletes subject
    assert client.delete(f"/subjects/{s1_id}", headers=_auth_header(hod_tok)).status_code == 204
    assert client.get(f"/subjects/{s1_id}", headers=_auth_header(hod_tok)).status_code == 404
