# ROLE_PERMISSION_MATRIX.md
Status: **PROPOSED (Phase 1, awaiting approval)**. Part A = existing (from source). Part B = proposed for the new instance.

## A. Existing roles (confirmed from source)
- `PortalRole` in `lib/portal-auth.ts`: `admin | teacher | accountant | parent` (Supabase Auth). **Student** is separate (custom session via `loginStudent`, `custom_sessions` table). [C]
- Admin identity = row in `admin_users`, checked by `is_admin()`. [C]
- **Accountants are stored in the `teachers` table with a `role` column** (`20240727_add_role_to_teachers.sql`; `provision-portal-user` writes both to `teachers`). [C]
- `ProtectedRoute` only accepts `admin|teacher|student|parent` (no accountant); pages wrap themselves in `CustomSessionGuard role="..."`. Route guarding is per-page, not centralised. [C]
- Existing security model: SECURITY DEFINER RPCs per role + RLS; history shows insecure earlier phases (RLS disabled, anon storage policies) later hardened. [C]

## B. Proposed roles
| Role | Keep? | Notes |
|---|---|---|
| admin | Yes | Optional sub-tier decision D8 (e.g. `super_admin` for user/role management & reopen) |
| teacher | Yes | "Class teacher" = an assignment, not a role |
| accountant | Yes | Separate profile type, **not** in teachers table |
| parent | Yes | |
| student | Yes | Move to Supabase Auth (decision D1) |
No further roles are justified by the source. Principal/head approver is **open question D8**.

## C. Proposed matrix (database-level). Legend: ✔ allowed · ◐ allowed only on own/assigned/linked rows · ✖ none · RPC = only via controlled function
| Table / feature | admin | teacher | accountant | parent | student |
|---|---|---|---|---|---|
| profiles (own row) | S,U(non-role cols) | S,U(non-role) ◐ | S,U ◐ | S,U ◐ | S,U ◐ |
| profiles.role / is_active | RPC only | ✖ | ✖ | ✖ | ✖ |
| students | S,I,U (D: soft) | S ◐ assigned classes | S ◐ minimal (name, class, adm. no.) | S ◐ linked | S ◐ self |
| parents / parent_students | S,I,U,D | ✖ (S ◐ guardian contact for own students—to confirm) | S ◐ for payers | S ◐ self | ✖ |
| teachers | S,I,U | S ◐ self | ✖ | ✖ | ✖ (name only via view) |
| classes, subjects | S,I,U | S ◐ assigned | S (read-only) | S ◐ via child | S ◐ own class |
| class_subjects (assignments) | S,I,U,D | S ◐ own | ✖ | ✖ | S ◐ own class |
| score_entries (draft) | S (view) · no edit while teacher-owned | S,I,U ◐ own assignment & sheet in draft/rejected | ✖ | ✖ | ✖ |
| result_sheets (workflow) | S; approve/reject/publish/reopen RPC | S ◐ own; submit RPC | ✖ | ✖ | ✖ |
| published results | S | S ◐ own subjects | ✖ | S ◐ linked child, published only | S ◐ self, published only |
| report cards (download) | ✔ | ◐ class teacher | ✖ | ◐ linked, published | ◐ self, published |
| fee schedule | S,I,U | ✖ | S,I,U | S ◐ child's class | S ◐ own (read) |
| payment_submissions | S (read-only, per D9) | ✖ | S, review RPC (approve/reject) | I ◐ own child, S ◐ own | ✖ |
| payments (ledger) | S | ✖ | S,I | S ◐ own child | ✖ |
| proof files (Storage) | download ✔ | ✖ | download ✔ | upload/download ◐ own folder | ✖ |
| announcements / newsletters | S,I,U,D | S,I ◐ (audience-limited—D7) | S,I ◐ | S | S |
| notifications | S ◐ own | S ◐ own | S ◐ own | S ◐ own | S ◐ own |
| audit_log | S | ✖ | ✖ | ✖ | ✖ |
| school settings / grading config | S,U | S | S | ✖ | ✖ |

Operation-level (Submission / Approval / Rejection / Publication / Reopening / Upload / Download / Export / Admin ops):
- **Submit result sheet**: teacher (assigned only), via RPC with completeness validation.
- **Approve / Reject (reason mandatory) / Publish / Unpublish / Reopen (reason mandatory)**: admin only, via RPC; each writes `result_sheet_events` + `audit_log`.
- **Upload**: parent → payment proofs (own folder, ≤10 MB, jpg/png/pdf); admin → newsletters (PDF). **Download**: proofs only accountant/admin/owning parent.
- **Export** (CSV/PDF reports): admin; accountant for finance only; parent/student only own published report card.
- **Administrative operations** (create/disable users, reset passwords, change roles): admin via Edge Functions with service role, never from the browser.

Hard rules (enforced in DB, not UI): no user can change own role/active flag; teacher access derives from `class_subjects.teacher_id` (+ class-teacher assignment) evaluated server-side; parent access derives from `parent_students`; student access from `auth.uid()` ↔ `students.profile_id`; accountant has zero access to scores; students/parents never see non-published results.

Open items needing your input are in PROJECT_BLUEPRINT.md §8 (D3, D8, D9, D10).
