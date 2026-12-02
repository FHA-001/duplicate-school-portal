# FEATURE_INVENTORY.md
Status: **Phase 1 – PROPOSED (not yet approved)** · Source: TIS Portal reference ZIP (static inspection)

Evidence labels: **[C]** Confirmed (route/code/migration read directly) · **[I]** Inferred (from file names, migration names, RPC names; not read line-by-line) · **[U]** Uncertain / needs investigation.
Recommendation: **Retain / Improve / Redesign / Remove / Investigate**.

## 1. Public & Auth
| Feature | Route | Roles | Evidence | Notes (deps) | Rec. |
|---|---|---|---|---|---|
| Landing page | `/` (pages/home.tsx) | public | C | Hard-coded school content in `lib/app-config.ts` | Improve (config-driven branding) |
| Login (role-tabbed) | `/login` | all | C | Supabase Auth `signInWithPassword` + RPC `get_portal_identity` for admin/teacher/accountant/parent; **students use `loginStudent` (custom session)** | Redesign (unify auth) |
| Student self-signup request | `/signup` | public | C | RPCs `student_signup`, `approve_student_signup`, `reject_student_signup`, view `pending_student_signups` | Investigate (do we want open signup?) |
| Admin self-register page | `pages/auth/admin-register.tsx` | – | C: file exists, **not routed in App.tsx** | Dead code | Remove |
| Change password | `/change-password` | all | C | `complete_portal_password_change`, `must_change_password` flag | Retain |
| Public school-fees page | `/school-fees` | public | C | `school_fees` table | Improve |
| Privacy policy | `/privacy-policy` | public | C | Static | Retain (re-write for new school) |
| Dev report-card preview | `/dev/report-preview` | dev only (`import.meta.env.DEV`) | C | | Retain (dev only) |

## 2. Admin (16 routes, all C)
| Feature | Route | What it does | DB/RPC deps | Rec. |
|---|---|---|---|---|
| Dashboard | `/admin` | Stats, notifications | `get_admin_notifications` (+ table reads) | Improve (add pending-review widgets) |
| Students | `/admin/students` | Create/edit students, class assignment, lifecycle, state/LGA of origin, weight/height | `students`, `enrollment_status`, `generate_admission_number`, optional manual admission no. | Improve |
| Student directory | `/admin/student-directory` | Search/browse students | `students` | Retain |
| Student enrollments | `/admin/student-enrollments` (page exists in `pages/admin/`; **no route in App.tsx**) | SSS per-subject enrollment | `student_subject_enrollments`, `upsert_student_enrollment`, `bulk_upsert_enrollments` | Investigate (page unrouted) |
| Teachers | `/admin/teachers` | Provision teacher/accountant accounts, status, reset password | Edge fns `provision-portal-user`, `update-portal-user`, `manage-portal-user-status`, `reset-portal-password` | Improve |
| Parents | `/admin/parents` | Create parents, link children | `parents`, `parent_students`, `get_parent_children_by_admin` | Improve |
| Classes | `/admin/classes` | CRUD classes, class teacher | `classes` (+ phase5a class-teacher assignment) | Retain |
| Subjects | `/admin/subjects` | CRUD subjects, lifecycle | `subjects`, `delete_subject_if_unused` | Retain |
| Class-subjects | `/admin/class-subjects` | Assign subject↔class↔teacher | `class_subjects`, `admin_unassign_class_subject_teacher`, trigger `handle_class_subject_teacher_change` | Retain |
| Grade management | `/admin/grade-management` | Admin grade entry/edit (since 2026-10-26) | `get_admin_grades`, `save_admin_grades` | Redesign (becomes approval console) |
| Grades | `/admin/grades` | View grades / report cards | `get_admin_grades` | Redesign |
| Reports | `/admin/reports` | Reports (content not fully read) | [U] | Investigate |
| School fees | `/admin/school-fees` | Fee schedule per class | `school_fees` | Retain |
| Announcements / Newsletters | `/admin/announcements`, `/admin/newsletters` | Posts; newsletters = PDF to public `newsletters` bucket | `announcements`, `newsletters`, notification triggers | Retain / Improve |
| Settings | `/admin/settings` | Settings (content not fully read) | [U] | Investigate |
| Signup requests | `/admin/signup-requests` | Approve/reject student signups | RPCs above | Investigate |

## 3. Teacher (8 routes, C)
Dashboard · **Classes** (`get_teacher_classes`, `get_teacher_class_subjects`) · **Grading** (`get_teacher_grades`, `save_teacher_grades`; 620-line page; history of render-loop/ambiguous-column bugs per `docs/AI_HANDOFF.md`) · **Students** (`get_students_by_teacher`, `create_student_by_teacher_auth`, edge fn `teacher-manage-student-parent`) · Announcements · **Lesson planning** (`lesson_plans`) · **Homework** (`homework`, `*_teacher_homework` RPCs) · Newsletters.
Recommendations: Retain all; Redesign Grading (draft/submit); Investigate whether teachers should create students (existing capability, unusual).

## 4. Accountant (7 routes, C)
Dashboard · Classes (`get_accountant_classes_fee_summary`, `get_accountant_class_fee_overview`) · **Payment review** (`get_all_payment_submissions`, `approve_payment_submission`, `reject_payment_submission`) · Financial reports · **Fee configuration** (`update_accountant_school_fee`) · Announcements · Newsletters. Retain; Improve (audit log, receipts).

## 5. Parent (8 routes, C)
Dashboard · Children (`get_parent_children`) · **Grades** (`get_parent_child_grades`) · Fees (`get_parent_fee_payments`, `get_parent_school_account_details`) · **Payment submissions** (`create_payment_submission`, proof upload to private `payment-proofs`) · Payment history · Announcements · Newsletters. Retain; Improve (grades must be published-only).

## 6. Student (6 routes, C)
Dashboard · **Grades** (`get_student_grades`) · Timetable (page exists; backing table not found in migrations → **[U]**) · Announcements · Homework (`get_student_homework`) · Newsletters. Retain; Investigate timetable data source.

## 7. Cross-cutting
| Feature | Evidence | Rec. |
|---|---|---|
| Report-card PDF (887-line `reportCardPdf.ts`, jsPDF) incl. auto remarks (`remarks.ts`) | C | Retain; Improve (published-only, school branding) |
| Receipt generator (`receipt-generator.ts`, `generate_receipt_number`) | C | Retain |
| Notifications (`notifications` table, `user_type` ∈ admin/teacher/accountant/student/parent; event triggers for announcements, homework, newsletters, signups, results posted, sessions) | C | Retain; Improve |
| CSV import/export of students | **Not found** (no CSV import code located) | Investigate / new feature needs approval |
| Attendance | Table created 2024-07-19 then removed (`20240908_remove_obsolete_attendance.sql`) | Do not carry over |
| Student lifecycle: `enrollment_status` ∈ active/inactive/graduated/withdrawn (separate from approval `status`) | C | Retain |
| Grade scale A1–F9 (≥75 A1 … <40 F9), max scores Primary/JSS 20/20/10/10/40; SSS 10/10/5/5/70; hard-coded in `auth-utils.ts` | C | Redesign (move to DB config) |
| Admin 30-min inactivity timeout (client `localStorage` only) | C | Redesign |

## 8. Not verified
I did not read every page body. Pages not opened line-by-line: admin reports/settings, parent/student secondary pages, announcements/newsletters, lesson planning, timetable. Their rows above are [I]/[U] where noted.
