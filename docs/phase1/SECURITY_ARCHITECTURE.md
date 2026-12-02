# SECURITY_ARCHITECTURE.md
Status: **PROPOSED (Phase 1)**.

## 1. Findings in the reference code that the new backend must NOT inherit
| # | Finding | Evidence | Severity |
|---|---|---|---|
| S1 | Students authenticate with a **custom session system** (own password hash, `custom_sessions`), unlike other roles | `loginStudent`, `CustomSessionGuard role="student"`, `hashPassword` in `auth-utils.ts` | High (dual auth surface) |
| S2 | Client-side password hashing code present in browser bundle | `auth-utils.ts` L38/L74 [U: still used?] | Medium |
| S3 | Accountants stored in `teachers` table; role differentiated by a column | `20240727_add_role_to_teachers.sql`, `provision-portal-user` | Medium (privilege confusion) |
| S4 | Admin inactivity timeout enforced only in `localStorage` | `protected-route.tsx` | Low–Medium |
| S5 | Per-page guards instead of one route guard; `ProtectedRoute` lacks accountant | `App.tsx`, `protected-route.tsx` | Medium |
| S6 | Migration history includes RLS **disabled** and broad anon storage policies, later patched by ~40 hardening files | `*disable_rls*`, `20240907_storage_security_hardening.sql` | Not reusable as a baseline |
| S7 | Results visible to students/parents immediately on save (no publish gate) | `get_student_grades`, `get_parent_child_grades` | High (business) |
| S8 | `SECURITY_AUDIT_REPORT.md` embeds the original Supabase project URL and a truncated anon key; `docs/AI_HANDOFF.md` contains a real teacher UUID and local Windows path | those files | **Exclude both from the new repo** |
| S9 | Duplicated flat copies of files at ZIP root alongside `src/` | ZIP layout | Hygiene |
| S10 | Grade scale/max scores hard-coded client-side | `auth-utils.ts` | Integrity (must be server-side) |
| S11 | Hard-coded school identity incl. logo hosted on a third-party image host | `app-config.ts` | Branding |

## 2. Target design
- **Auth**: Supabase Auth for all roles; email+password for staff/parents; students via username→synthetic email created by an Edge Function (D1). Disable public signups at the Auth level; accounts provisioned by admin Edge Functions (service role only inside functions, secrets in Supabase function env, never in repo/frontend).
- **Role integrity**: role/active flags only in `profiles`, updatable solely by an admin-only SECURITY DEFINER function; no UPDATE grant on those columns; trigger blocks self-escalation. JWT claims are **not** trusted for role—DB lookups only.
- **RLS**: enabled and forced on all `public` tables; default deny; one policy per (table, command, role-group); helper functions STABLE, `search_path=''`. No `USING (true)` for `authenticated`.
- **Workflow safety**: scores writable only through RLS + trigger conditions on sheet status and teacher assignment; approvals/publishing only via RPCs; `audit_log` and `result_sheet_events` append-only.
- **Data exposure**: parents/students read published results through views/RPCs that join the status gate; accountants have no grants on score tables; teachers see only assigned classes; student directory for teachers limited to columns needed.
- **Storage**: private by default; path-prefix policies tied to `auth.uid()`; MIME and size limits; signed URLs with short expiry for proofs.
- **Sessions**: Supabase JWT expiry/refresh; server-enforced admin re-auth for sensitive actions (reopen, role change) instead of localStorage timers; sign-out clears TanStack Query cache (already done in the reference app—retain).
- **Hardening**: rate-limit logins/password resets (Auth settings + Edge Function checks), CSP headers in `vercel.json`, no `dangerouslySetInnerHTML` with user data, input validation duplicated in DB constraints.

## 3. Critical decisions needing approval
D1 student auth · D5 separate accountant profile · D8 admin tiers · D13 Edge Function deployment method (manual dashboard paste vs CLI) · D14 email delivery for resets.

## 4. Security test cases (to be formalised in TESTING_PLAN, Phase 2)
1. Anon key + direct REST call to every table → expect 0 rows/denied.
2. Teacher A reads/writes scores for a class_subject assigned to Teacher B → denied.
3. Teacher edits scores after submit/approve → denied; after reject → allowed.
4. Teacher calls `approve_sheet`/`publish` → denied.
5. Parent requests unlinked child's results/fees/payments/proofs → denied; linked child unpublished results → denied.
6. Student reads another student's profile/results → denied; own unpublished → denied.
7. Accountant selects from score tables / calls result RPCs → denied.
8. Any user UPDATEs own `profiles.role` / `is_active` → denied (direct and via RPC).
9. Parent uploads to another parent's proof folder; downloads another's proof → denied.
10. Inactive user token still valid → all reads denied.
11. SECURITY DEFINER functions: callable by anon? → must be denied; search_path injection test.
12. Admin reopen without reason → rejected; audit row written for every transition.
