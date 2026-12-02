# PROJECT_BLUEPRINT.md — Independent School Portal (reference: TIS Portal)
Document status: **Phase 1 – PROPOSED, awaiting approval.** Nothing below is implemented.

## 1. Understanding
Build a separate, independent school management system for another school, using TIS Portal only as a reference for features/UX/stack. New GitHub repo, new Supabase project, new schema/RLS/storage/env vars/deployment. TIS production is never touched. Manual ZIP-based delivery; you run SQL manually; four approval-gated phases.

## 2. How the ZIP was inspected, and limitations
Extracted with a script (the archive uses Windows backslash paths, so standard `unzip` flattens it). 1,036 files. **Canonical code = `src/` and `supabase/`.** The root also holds flat duplicate copies of many files (e.g. root `App.tsx` is byte-identical to `src/App.tsx`) — ignored as duplicates.
Method: read `package.json`, `App.tsx`, routes/config, auth libs, protected-route, base schema, grade logic, and key migrations (grades, payments, storage, lifecycle, enrollment, notifications, admin foundation), Edge Function entry points (partial), `docs/AI_HANDOFF.md`, `SECURITY_AUDIT_REPORT.md`; extracted table/function/bucket inventories by pattern search across all 137 migrations.
Limitations: (1) static inspection only — I did not run `npm install`, build, typecheck, or any SQL; (2) I did not read every page line-by-line (see [I]/[U] labels in FEATURE_INVENTORY); (3) the schema is **reconstructed from 137 incremental migrations**, which include patches/removals, so the "current" live schema is inferred, not authoritative; (4) no `.env`, tests or live data are included (good); (5) no direct Supabase access, as intended.

## 3. Current architecture (confirmed)
React 19 + Vite 6 + TypeScript, Tailwind 4, shadcn/Radix UI, wouter router, TanStack Query 5, react-hook-form + zod, framer-motion, recharts, jsPDF/autotable (report cards, receipts), jszip, supabase-js 2. Deploy configs for Vercel (`vercel.json`), Netlify (`netlify.toml`, `_redirects`). Pattern: pages call hooks (`src/hooks/use-*.ts`) → Supabase RPCs (SECURITY DEFINER) → RLS-protected tables; privileged user management in 6 Edge Functions (`provision-portal-user`, `update-portal-user`, `manage-portal-user-status`, `reset-portal-password`, `send-parent-notification`, `teacher-manage-student-parent`). Routes: 5 public, 16 admin, 8 teacher, 7 accountant, 6 student, 8 parent.
Roles/auth, grading, payments, storage: see ROLE_PERMISSION_MATRIX §A, RESULT_APPROVAL_WORKFLOW §1, and below.

## 4. Payments (confirmed)
Parent submits payment proof (`create_payment_submission`, private `payment-proofs` bucket, ≤10 MB jpg/png/pdf) → accountant reviews (`approve_/reject_payment_submission`, status pending/approved/rejected, remarks, reviewer, timestamp) → approval creates `fee_payments` record with `receipt_number`. Parent deletion was changed to preserve payment history. No online gateway exists. Fee schedules in `school_fees`; accountant manages fee configuration.

## 5. Student lifecycle (confirmed)
`enrollment_status` ∈ active/inactive/graduated/withdrawn, separate from approval `status` (signup). Admission numbers auto-generated or optionally manual. Added fields: state/LGA of origin, weight, height. CSV import/export: **not found**.

## 6. Existing bugs / debt / incomplete (evidence-based)
Dual auth (custom student sessions) · accountants in `teachers` table · unrouted pages (`admin-register`, `admin/student-enrollments`) · `student/timetable` page without a located backing table [U] · per-page guards · localStorage admin timeout · hard-coded school config and grade scale · `staleTime: 0` refetch-everything default · 33 `as any` casts · recurring grading-page defects (ambiguous SQL column, render loop) documented in AI_HANDOFF · no automated tests · migration history with insecure intermediate states · duplicate files · credentials-adjacent info inside two doc files (S8).

## 7. Retain / Improve / Redesign / Remove / Investigate (summary)
- **Retain**: stack, UI components/layout, role dashboards, classes/subjects/class-subjects, announcements/newsletters, lifecycle statuses, payment-proof workflow, notifications, report-card PDF, receipt generator.
- **Improve**: students/teachers/parents admin UX, fee screens, dashboards (pending review widgets), notifications.
- **Redesign**: authentication (unified), role storage, grade storage & calculation (server-side), grading → submission/approval/publication, admin grade pages → review console, grade scale/config.
- **Remove**: legacy custom-session code for non-students, `admin-register`, hard-coded TIS branding, attendance remnants, `docs/AI_HANDOFF.md`, `SECURITY_AUDIT_REPORT.md`, root duplicate files.
- **Investigate**: timetable, admin reports/settings content, student signup flow, CSV import need, Edge Function details.

## 8. Decisions requiring your approval
| ID | Decision | Options | My recommendation |
|---|---|---|---|
| D1 | Student authentication | A) Supabase Auth w/ synthetic email from username (admin-provisioned) · B) keep custom sessions | **A** |
| D2 | Keep React/Vite/TS/Tailwind/wouter/TanStack/Supabase unchanged | Yes / specify changes | **Yes, no major upgrades** |
| D3 | Result unit & publication | (a) approval per class-subject×term, publish per class×term · (b) per class · (c) per teacher; also 3b teacher recall allowed? 3c publish rule (manual admin / auto when class complete)? 3d "absent/exempt" marker? | **(a)**, recall allowed pre-review, manual publish, exempt marker yes |
| D4 | Academic period model | Proper `academic_sessions` + `terms` tables vs TEXT | **Tables** |
| D5 | Accountants as own profile type, not in teachers table | Yes/No | **Yes** |
| D6 | Grading rules for the new school | Same tiers, A1–F9 scale and 20/20/10/10/40 & 10/10/5/5/70 splits? Or different? Stored as DB config | **Please supply the new school's rules** |
| D7 | Feature scope | Carry over: homework, lesson planning, timetable, announcements, newsletters, student signup requests, notifications — which? | Retain announcements/newsletters/notifications; **you decide** others |
| D8 | Admin tiers | Single admin role vs also super-admin / principal (approver) | Single admin + optional super-admin |
| D9 | Accountant/admin access to payments | Admin read-only on payments vs full | Read-only |
| D10 | Tenancy | Single-tenant (as briefed) | **Single-tenant** (confirm) |
| D11 | Online payment gateway | Out of scope vs add later | **Out of scope** (proof-upload only) |
| D12 | New school's data | Name, motto, tiers/classes, terms, fee structure, logo, contact details, domain | Needed before Phase 2c/3a |
| D13 | Edge Function deployment | Supabase dashboard paste vs CLI | Your choice; I'll document both |
| D14 | Email for resets/notifications | Supabase default SMTP vs custom provider | Custom SMTP recommended for production |

## 9. Next step
Reply with decisions (at minimum D1, D3, D4, D5, D6, D7, D10). Then I do checkpoint 1c (read the [I]/[U] pages and Edge Functions fully) and issue revised documents for Phase 1 approval. I will not generate SQL or code before that.
