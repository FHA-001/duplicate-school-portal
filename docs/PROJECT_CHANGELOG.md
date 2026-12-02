# PROJECT_CHANGELOG.md
## Package 1 (2026-12-02)
- Implemented: clean repo base from the reference (old SQL, edge functions, audit/handoff docs, Netlify files, TIS logo/photo, timetable and signup pages removed); generic branding config; .env.example; .gitignore.
- Tested locally (PostgreSQL 16 with a Supabase stub, NOT real Supabase): SQL 001-016, 901 verification, 900 security tests (all pass), re-run of 010/013/014/015.
- Verified: `npm run build` succeeds. `tsc --noEmit` reports 37 errors that exist identically in the reference code (not introduced here); to be cleaned in Phase 3.
- NOT done yet: Edge Functions (create user, reset password, activate/deactivate), frontend reconnection, Settings page, force-password-change wiring, Vercel deployment.
