# Manual Test Checklist

Use this walkthrough to verify the full ExamForge AI flow end to end.

## Prerequisites

- Docker PostgreSQL running (`docker compose -f deploy/docker-compose.yml up -d`)
- Backend migrations applied (`alembic upgrade head`) and seeded (`python -m scripts.seed`)
- Backend running on `http://localhost:8000`
- Frontend running on `http://localhost:3000`

## Walkthrough

1. **Admin Login & Department Creation**
   - [ ] Open `http://localhost:3000` → redirects to `/login`.
   - [ ] Sign in with the seeded `ADMIN` credentials → redirects to `/admin/users`; top nav shows `Users` and `Departments`.
   - [ ] Open `/admin/departments` and create a department (e.g., `Computer Science`) → appears in the list.
   - [ ] Submit `Computer Science` again → shows `"A department with this name already exists"`.

2. **Create Lecturer & HOD**
   - [ ] Open `/admin/users`. Try creating a `LECTURER` with a 9-character password → inline validation error appears.
   - [ ] Create a `LECTURER` and an `HOD` in `Computer Science` with 10+ character passwords → both appear in the table as `Active`; form and password clear.
   - [ ] Submit the lecturer's email again → shows `"A user with this email already exists"`.

3. **Role-Isolation Checks (Admin)**
   - [ ] As `ADMIN`, navigate directly to `/subjects` → redirects back to `/admin/users` without loading subjects.
   - [ ] Click `Log out` → redirects to `/login`.

4. **Lecturer Login & Subject Creation**
   - [ ] Sign in as the `LECTURER` → redirects to `/subjects`; top nav shows `Subjects` only (no admin links).
   - [ ] Navigate directly to `/admin/users` → redirects back to `/subjects`.
   - [ ] Create a subject (e.g., `CS101` / `Algorithms`) → appears in the table.
   - [ ] Submit `CS101` again → shows `"A subject with this code already exists"`.
   - [ ] Navigate to `/subjects/00000000-0000-0000-0000-000000000000` → shows `"Subject not found"` with a link back to `/subjects`.

5. **Syllabus Upload, Edit, Save & Confirm**
   - [ ] Open `CS101` (`Syllabus` tab). Try uploading a `.txt` file → rejected with `415` / extension error.
   - [ ] Upload a valid `.pdf` or `.docx` syllabus → shows extracting message, then opens the `draft` editor.
   - [ ] Edit a module title or add a topic → `"Unsaved changes"` badge appears and `Confirm` is disabled.
   - [ ] Click `Save` → `"Draft saved."` appears and `Confirm` enables.
   - [ ] Click `Confirm` → in-page confirmation dialog opens (press `Escape` to verify it cancels), then click `Confirm` again → `"Confirm and create index"` → status changes to `confirmed` and view becomes read-only.

6. **Question Bank (CRUD, Filter, Pagination)**
   - [ ] Switch to the `Questions` tab (`?tab=questions`; refresh to verify tab persists).
   - [ ] Create a question linked to a confirmed topic and one with `No topic` → both appear newest-first with local timestamps.
   - [ ] Edit a question → updates in place on the same page.
   - [ ] Filter by topic → list filters to that topic; reset to `All topics`.
   - [ ] Seed 21+ questions (e.g. via `/docs`) → verify `Next` and `Previous` pagination buttons work.
   - [ ] Delete a question → in-page confirmation opens (test `Escape` to cancel), then confirm delete → question is removed.

7. **Semantic Search**
   - [ ] Switch to the `Search` tab. Submit an empty query → inline validation error.
   - [ ] Search for an exact topic title and a paraphrased query with `Results = 5` → returns ordered chunks with `Similarity` scores to 3 decimals.
   - [ ] Change `Results` to `1` and `20` and verify result counts.

8. **Deactivate User**
   - [ ] Log out, sign in as `ADMIN`, go to `/admin/users`.
   - [ ] Verify your own admin row shows `Current user` (cannot deactivate self).
   - [ ] Deactivate the `LECTURER` (in-page confirmation) → status changes to `Inactive`.
   - [ ] Log out and try signing in as the deactivated `LECTURER` → shows `"Incorrect email or password"`.
