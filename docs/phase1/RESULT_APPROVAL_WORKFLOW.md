# RESULT_APPROVAL_WORKFLOW.md
Status: **PROPOSED – DO NOT IMPLEMENT until approved.**

## 1. What exists today (confirmed)
- `grades` row = one student × class_subject × term × session with `test_1, test_2, project_1, assignment_1, exam, total, grade_letter, remark`. `term`/`session` are TEXT. [C]
- Teacher saves via `save_teacher_grades`; admin edits via `save_admin_grades`. Students/parents read via `get_student_grades` / `get_parent_child_grades`, which filter by student/term/session **only**. [C]
- **There is no status, submission, approval or publication concept.** Anything saved is immediately visible to students and parents. `notify_results_posted` exists as a notification helper. [C]
- Max scores by tier: Primary/JSS 20/20/10/10/40; SSS 10/10/5/5/70; scale A1–F9. Hard-coded client-side. [C]

## 2. Evaluation of your proposed states
`draft → submitted → (rejected → draft/resubmit) | approved → published` is sound. Gaps and recommendations:
1. Add **`reopened`** semantics: admin moves `approved`/`published` back to an editable state with a mandatory reason; teacher edits create a new **revision**; history is preserved. (Model as status `reopened`, treated like `draft` for teachers.)
2. Add **`withdrawn`**? Recommend **no** — teachers may edit a `submitted` sheet only if admin has not started review; simpler: allow teacher "recall" back to `draft` while status=`submitted` and no review action exists. Decision D3b.
3. Keep **approval ≠ publication** (agreed): approval = content is correct; publication = visible to students/parents (release date control, e.g. after all subjects in a class are approved).
4. Optional `unpublished` is just a controlled transition published → approved (admin, reason, audited).

Transitions (all via RPC, never direct table writes):
| From | To | Actor | Required |
|---|---|---|---|
| (none) | draft | teacher | assignment valid, period open |
| draft/reopened/rejected | submitted | teacher | validation: every enrolled student has all components, within max, no invalid values |
| submitted | draft | teacher | only if not yet reviewed |
| submitted | approved | admin | – (reviewer identity + timestamp) |
| submitted | rejected | admin | **reason required** |
| rejected | submitted | teacher | revalidated; increments resubmission count |
| approved | published | admin | publish rule (D3c) |
| approved/published | reopened | admin | **reason required**; new revision |
| published | approved | admin | reason required (unpublish) |

## 3. Organisation options (what is the "unit" being approved)
| Option | Pros | Cons |
|---|---|---|
| Per teacher | Few items | A teacher spans classes/subjects; one error blocks everything; poor traceability |
| Per class (all subjects) | Natural for publishing report cards | Blocks on slowest teacher; teacher ownership unclear |
| Per subject (across classes) | – | Ignores the class/term dimension; weak fit |
| Per academic period only | Simplest | Far too coarse |
| **Per class-subject × academic period ("result sheet")** | Matches teacher assignment exactly; independent review/rejection; clean audit; maps to existing `class_subjects` | More items to review (mitigate with class-level dashboards & bulk approve) |
**Recommendation:** approval unit = **result sheet (class_subject × term × session)**; publication unit = **class × term** (admin publishes a class once required sheets are approved), with optional per-sheet publish. Needs your decision (D3).

## 4. Data to record
Sheet: status, term/session ref, `submitted_at/by`, `reviewed_at/by`, `approved_at/by`, `rejected_at`, `rejection_reason`, `published_at/by`, `resubmission_count`, `current_revision`.
Events (append-only): every transition with actor, timestamp, reason, from/to status.
Scores: `student_id, result_sheet_id, components…, total (computed), grade (computed from config)`; totals and grades computed **in the database**, not trusted from the client.
Locking: scores are writable only while sheet status ∈ {draft, rejected, reopened} and only by the assigned teacher (RLS + trigger). Admin edits go through "correct" RPC that reopens-with-reason first.

## 5. Validation rules (proposed)
Complete for all enrolled students (SSS: per-subject enrollment), each component 0..max for the class tier, no nulls on submit (explicit "absent/exempt" marker – D3d), period must be open, teacher still assigned.

## 6. Notifications & dashboards
Notify admin on submit/resubmit; teacher on approve/reject; parents/students on publish. Admin dashboard: pending-review count by class/subject/teacher; teacher tracker: not-started / draft / submitted / rejected / approved / published per assignment.

## 7. Migration note
Existing `grades` rows are **not** migrated (new instance, new school). Legacy behaviour (instant visibility) is removed by design.
