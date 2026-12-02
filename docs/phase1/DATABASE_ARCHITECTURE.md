# DATABASE_ARCHITECTURE.md (includes DATABASE_RELATIONSHIPS)
Status: **PROPOSED – design only. No SQL is written in Phase 1.** Names are working names.

## 1. Principles
Single-tenant, fresh Supabase project · Supabase Auth for **every** human user · one `profiles` row per auth user (role lives only here, writable only by SECURITY DEFINER admin functions) · RLS on every table, deny-by-default · UUID PKs · soft-delete/lifecycle status instead of hard delete for people, academic and financial records · all workflow transitions through RPCs · school-specific values (name, tiers, scales, terms) stored as configuration rows, not hard-coded.

## 2. Tables
**Identity & config**
- `school_settings` (single row): name, short_name, motto, address, phone, email, logo_path, grading_scale_id, current_period_id.
- `profiles`: `id` = auth.users.id, `role` (enum admin|teacher|accountant|parent|student), `full_name`, `email`, `phone`, `is_active`, `must_change_password`, timestamps.
- `admins`/`teachers`/`accountants`/`parents`/`students`: role-specific extension tables keyed by `profile_id` (teachers: staff_no; students: admission_no UNIQUE, username UNIQUE, DOB, gender, address, state_of_origin, lga_of_origin, weight, height, `lifecycle_status` ∈ active|inactive|graduated|withdrawn, `class_id`, `approval_status` only if signup retained).
**Academic**
- `academic_sessions` (e.g. 2026/2027) and `terms` (session_id, name, start/end, `is_current`, `is_open_for_results`) — replaces TEXT term/session used by the reference app.
- `levels`/tiers (Primary, JSS, SSS… per school), `classes` (level_id, name, `class_teacher_id`), `subjects` (code UNIQUE, is_active), `class_subjects` (class, subject, `teacher_id`; UNIQUE(class,subject)), `student_subject_enrollments` (for elective/SSS subject selection).
- `parent_students` (parent_id, student_id, relationship; UNIQUE pair).
**Grading & results**
- `grading_scales` + `grade_bands` (min_score, letter, remark); `assessment_components` per level (name, max_score, order).
- `result_sheets` (class_subject_id, term_id, status, submitted/reviewed/approved/rejected/published timestamps & actors, rejection_reason, revision, resubmission_count; UNIQUE(class_subject, term)).
- `score_entries` (result_sheet_id, student_id, component_id, score, is_exempt; UNIQUE(sheet, student, component)); `result_totals` view/materialised computed total + grade.
- `result_sheet_events` (append-only history), `report_card_remarks` (class-teacher/principal remarks, if retained).
**Finance**
- `fee_items` (class/level, term, amount), `payment_accounts` (school bank details shown to parents), `payment_submissions` (student, parent, term, amount, date, reference, method, proof_path, status pending|approved|rejected, reviewed_by/at, remarks), `payments` (ledger entry created on approval, `receipt_number` via sequence, FK to submission; **preserved if parent deleted**), `receipt_counters`.
**Communication & content**
- `announcements` (audience role/class), `newsletters` (pdf_path), `notifications` (recipient profile_id, type, payload, read_at), `homework`, `lesson_plans` (retain per D7).
**Governance**
- `audit_log` (actor, action, table, record, old/new jsonb, at) — append-only; no UPDATE/DELETE grants.

## 3. Relationships (text diagram)
```
auth.users 1─1 profiles 1─0..1 {teachers|accountants|parents|students|admins}
academic_sessions 1─* terms
levels 1─* classes 1─* students
classes *─* subjects  via class_subjects (teacher_id → teachers)
students *─* class_subjects via student_subject_enrollments
parents *─* students via parent_students
class_subjects × terms 1─1 result_sheets 1─* score_entries *─1 students
result_sheets 1─* result_sheet_events
students 1─* payment_submissions 0..1─1 payments ; terms 1─* fee_items
```

## 4. Constraints/Indexes (highlights)
CHECK score ≥ 0 and ≤ component max (trigger, since max varies by level) · UNIQUE business keys above · FK `ON DELETE RESTRICT` for academic/financial history · indexes on every FK, `(class_subject_id, term_id)`, `(student_id)`, `(parent_id, student_id)`, `payment_submissions(status, created_at)`, `notifications(recipient, read_at)` · `updated_at` triggers · status-transition triggers on `result_sheets`.

## 5. Functions (categories)
Identity helpers (`current_role()`, `is_admin()`, `is_assigned_teacher(class_subject)`, `is_linked_parent(student)`, `current_student_id()`) · workflow RPCs (`save_scores`, `submit_sheet`, `approve_sheet`, `reject_sheet`, `publish_class_results`, `reopen_sheet`) · finance RPCs (`create_payment_submission`, `review_payment_submission`) · read RPCs/views for published results & report cards · admission/receipt number generators. All SECURITY DEFINER functions: `SET search_path = ''`, explicit schema qualification, REVOKE from PUBLIC/anon, GRANT to authenticated only.

## 6. Storage
`payment-proofs` (private, 10 MB, jpg/png/pdf, path `{parent_profile_id}/{submission_id}/…`; parent writes only own folder; accountant/admin read) · `newsletters` (admin write; read policy per D7—reference app made it public) · optional `branding` (admin write, public read) · optional `avatars` (own folder).

## 7. Migration structure (SQL will be written in Phase 2 only)
`001_extensions_enums_config` → `002_identity_profiles` → `003_academic_structure` → `004_people_extensions_links` → `005_grading_config` → `006_result_workflow` → `007_finance` → `008_content_notifications` → `009_audit` → `010_rls_policies` → `011_functions_grants` → `012_storage` → `013_seed_minimal` → `verify_*.sql` for each → `rollback_*.sql` notes. Each file idempotent where practical, non-destructive, with header documenting dependencies.
