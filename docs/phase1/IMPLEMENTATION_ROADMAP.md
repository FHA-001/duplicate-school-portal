# IMPLEMENTATION_ROADMAP.md
Status: **PROPOSED**. Exactly four phases; each ends at an approval gate. Nothing in Phases 2–4 starts without your explicit "approved".

## Phase 1 – Discovery, Audit, Architecture & Blueprint (current)
Deliverables: this document set (BLUEPRINT, FEATURE_INVENTORY, ROLE_PERMISSION_MATRIX, DATABASE_ARCHITECTURE, SECURITY_ARCHITECTURE, RESULT_APPROVAL_WORKFLOW, ROADMAP). Checkpoints: 1a first-pass audit (done) → 1b your answers to decisions D1–D14 → 1c deep-read of pages marked [U]/[I] and revised documents → **Gate: approve Phase 1**.

## Phase 2 – Backend foundation, database & security
Checkpoints: 2a final schema + RLS design review (no SQL yet) → 2b numbered SQL ZIP (001…013) + README + verify scripts → 2c you run SQL in new Supabase, send verification output → 2d security test run (ROLE tests, direct-API tests) → Edge Function code + deploy instructions → **Gate: approve backend**.

## Phase 3 – Application functionality & integration
Checkpoints (each a ZIP with manifest): 3a auth/identity/layout/guards + branding config → 3b people & academic structure (students, teachers, parents, classes, subjects, assignments) → 3c grading + result submission/approval/publication + report cards → 3d finance & uploads → 3e dashboards, notifications, announcements/newsletters, remaining approved features → **Gate: approve application**.

## Phase 4 – Testing, hardening, deployment, handover
Checkpoints: 4a role-by-role test pass & fixes → 4b security regression (all test cases) → 4c build/typecheck/responsive/loading/error states → 4d Vercel deployment guide, env var docs, SQL execution guide, security testing guide, HANDOVER → **Gate: final acceptance**.

## Risks
Reference code is large (≈137 migrations, 6 Edge Functions, ~55 pages) → scope creep; per-page auth guards may hide gaps; student auth redesign touches login flow; manual SQL execution invites ordering mistakes (mitigated by numbered files + verify scripts); Edge Functions need manual deployment; I cannot run your Supabase or build here, so Phase 2–4 verification relies on outputs you send back.
