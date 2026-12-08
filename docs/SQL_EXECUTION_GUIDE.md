# SQL_EXECUTION_GUIDE.md  (status: written + locally tested; not yet run on the real project)

Where: Supabase Dashboard > **SQL Editor** > New query. Paste ONE file at a time, press **Run**, wait for "Success".
Open each file from `supabase/sql/` in Notepad/VS Code, copy all, paste, Run.

| Order | File | What it does |
|---|---|---|
| 1 | 001_extensions_enums_defaults.sql | enums, updated_at trigger, safe default privileges |
| 2 | 002_identity_and_settings.sql | profiles (roles), admins/teachers/accountants/parents, school_settings |
| 3 | 003_academic_structure.sql | levels, sessions, terms, classes, subjects, class_subjects |
| 4 | 004_students_and_links.sql | students, parent links, SSS subject enrollment, admission numbers |
| 5 | 005_grading_config.sql | grade bands, assessment components |
| 6 | 006_result_workflow.sql | result sheets, score entries, history, totals view |
| 7 | 007_finance.sql | fees, bank accounts, payment submissions, payments/receipts |
| 8 | 008_content_notifications_audit.sql | announcements, newsletters, homework, lesson plans, notifications, audit log |
| 9 | 009_security_helper_functions.sql | permission helper functions |
| 10 | 010_rls_policies_and_grants.sql | RLS on every table + minimum grants |
| 11 | 011_result_workflow_functions.sql | submit/approve/reject/publish/reopen, assessment structure |
| 12 | 012_finance_functions.sql | payment submission + review, fee summary |
| 13 | 013_function_grants.sql | who may execute which function |
| 14 | 014_storage.sql | buckets + storage policies |
| 15 | 015_seed_defaults.sql | 4 levels, score structures, A1-F9 bands |
| 16 | 017_service_role_grants.sql | lets the server-side Edge Functions read/write tables (REQUIRED on newer Supabase projects) |
| 17 | 018_communication_notifications.sql | removes lesson planning; adds automatic notifications for announcements, newsletters, homework |
| 18 | 019_report_card_branding.sql | brand colour + signature, brand presets, class position, report remarks |
| 19 | 020_public_school_contacts.sql | public landing/login page can show the school's published contact details |
| 20 | 021_promotion_and_history.sql | past results stay visible after promotion; class position follows the results' class; end-of-session promotion function |
| - | **Create the first admin user (below)** | |
| 18 | 016_bootstrap_first_admin.sql | creates the first admin profile (one-time) |
| 19 | tests/901_verify_installation.sql | read-only check: every row must show `ok = true` |
| 20 | tests/900_security_tests.sql | role-by-role security tests (rolls back); must end "ALL TESTS PASSED" |

## Create the first admin (between 15 and 16)
1. Dashboard > **Authentication > Users > Add user > Create new user**: your principal's email + a strong password, tick **Auto Confirm User**.
2. Copy the new user's **UID**.
3. Run 016 first (it only defines the function), then run this (replace the 3 values):
   `select public.bootstrap_first_admin('UID-HERE', 'Principal Full Name', 'principal@email.com');`
   It refuses to run if an admin already exists.

## Rules
- Run files in order. If a file errors, **stop and send me the exact error text**; do not skip ahead.
- Files 010, 013, 014, 015, 017, 018, 019, 020, 021 are safe to re-run. NOTE: re-running 010 wipes and rebuilds all table policies, so run 019 and 021 again afterwards (and 013 if you added functions). (If you already ran 016, just run 018 now: order only matters for a fresh install.) After adding any new function later, re-run 013.
- Do not edit tables by hand in the Table Editor (it bypasses the workflow rules).

## Recovery
Nothing is dropped by these files. If something goes wrong on a *fresh, empty* project, the simplest recovery is to
reset the database in Project Settings and re-run from file 001. Never do that after real data exists.
| 21 | tests/902_communication_tests.sql | tests announcements, newsletters, homework rules + notifications (rolls back); must end 'ALL TESTS PASSED' |
| 22 | tests/903_report_card_tests.sql | tests positions, remarks, presets, colour rules (rolls back); must end 'ALL TESTS PASSED' |
| 23 | tests/904_promotion_tests.sql | tests promotion + history rules (rolls back); must end 'ALL TESTS PASSED' |
