# PROJECT_CHANGELOG.md
## Package 1 (2026-12-02)
- Implemented: clean repo base from the reference (old SQL, edge functions, audit/handoff docs, Netlify files, TIS logo/photo, timetable and signup pages removed); generic branding config; .env.example; .gitignore.
- Tested locally (PostgreSQL 16 with a Supabase stub, NOT real Supabase): SQL 001-016, 901 verification, 900 security tests (all pass), re-run of 010/013/014/015.
- Verified: `npm run build` succeeds. `tsc --noEmit` reports 37 errors that exist identically in the reference code (not introduced here); to be cleaned in Phase 3.
- NOT done yet: Edge Functions (create user, reset password, activate/deactivate), frontend reconnection, Settings page, force-password-change wiring, Vercel deployment.

## Package 2 (2026-12-02)
- Implemented: new auth layer (Supabase Auth for all roles incl. students), AuthProvider, single RequireRole guard (old ProtectedRoute/CustomSessionGuard now wrap it), new Login page (school name, logo, background from database), forced Change Password page, dashboard layout wired to new auth + notifications table, branding hook, publishable-key support, Admin Settings page (school details, logo, login background, assessment structure per level, academic calendar).
- Implemented + type-checked only: Edge Functions create-user, reset-password, set-user-active (NOT deployed/tested yet).
- Verified: `npm run build` succeeds; no TypeScript errors in new/changed files.
- NOT done: all other pages still use the old data layer and will not show data until Phase 3 packages reconnect them.

## Package 3 (2026-12-02)
- Changed: Edge Functions now generate a unique random temporary password for every created/reset account (returned once, never stored); DEFAULT_PASSWORD secret removed.
- Implemented: one-time temporary password dialog (copy/print); admin pages rewritten on the new backend: Classes, Subjects, Class-Subject Assignments (teacher per subject), Students (search, filter, add, edit, lifecycle status, reset password, enable/disable), Teachers & Staff (teacher/accountant accounts), Parents (create, link/unlink children); Teacher > Students (own classes only, add student). Student Directory merged into Students.
- Verified: `npm run build` succeeds; no TypeScript errors in new/changed files. NOT tested against the live project yet.
- NOT done: accountant 'add student' screen (function already allows it), SSS subject-enrollment page, grading/result workflow pages, finance pages, homework/lesson plans/announcements/newsletters, dashboards.

## Package 3B (2026-12-03)
- Fixed/hardened: Edge Functions now pick the first secret key that can really read the database (APP_SECRET_KEY, SUPABASE_SECRET_KEYS, legacy), and return a clear reason code instead of a bare 'Not authenticated'. The browser now sends the signed-in user's own token explicitly.
- NOT verified on the live project (cannot run Supabase Edge Functions here); type-checked only.

## Package 3C (2026-12-03)
- Fixed: new SQL 017 grants the server-side role (service_role) table access; newer Supabase projects do not do this automatically, which made every Edge Function fail with `server_key`. Reproduced and fixed on the local test database; security tests still pass.
- Improved: Edge Function errors now include the real database error text after 'Detail:'.
- Added a check for this to tests/901_verify_installation.sql.

## Package 4 (2026-12-03) - result workflow screens
- Implemented: Teacher > Grading (class/subject + term, score grid, absent marker, live totals/grades, save draft, submit with missing-score highlighting, recall); Admin > Result Review (counts per status, view scores + history, approve, reject with reason, reopen with reason, unpublish, publish per class for a term); shared published-results view used by Student > Results and Parent > Children's Results (per child, per term). Old Grade Management page removed; nav shows 'Result Review'.
- Verified here: build succeeds; no TypeScript errors in these files (remaining 17 errors are in older, not-yet-reconnected pages). The database rules behind the workflow were already covered by the 900 security tests.
- NOT verified on the live project yet - follow docs/TEST_GRADING_FLOW.md.
- NOT done: report card PDF, admin dashboard 'pending review' widget, class positions, notifications screen details.

## Package 5 (2026-12-04) - parent, student and finance screens + Vercel fix
- Cause of the parent/student 'hit and miss': several pages were still the OLD reference pages calling database functions that do not exist in the new backend (so they showed 0). Rewritten on the new backend: Parent Dashboard, My Children, School Fees (child + term selector, fee breakdown, balance, bank details, receipts), Payment Submissions (upload proof, status, remarks), Payment History; Student Dashboard (class, subjects offered, current-term average); Accountant Payment Review (view proof, approve with receipt, reject with reason) and Fee Configuration (class fees, bank accounts). Parent menu now has Results and School Fees.
- Vercel: vercel.json now sets outputDirectory to dist/public (the build output folder), plus basic security headers. See docs/DEPLOYMENT_GUIDE.md.
- Verified here: build succeeds and dist/public/index.html is produced; no TypeScript errors in the new files. NOT tested against the live project yet.
- Still on old pages (will look empty/hit-and-miss until reconnected): Announcements, Newsletters and Homework (all roles), Lesson planning, Teacher dashboard/classes, Admin dashboard/reports/school fees/enrollments, Accountant dashboard/classes/financial reports, Student enrollments (SSS).

## Package 6 (2026-12-04) - announcements, newsletters, homework; lesson planning removed
- Implemented: Announcements for all five roles (admin: any audience/class; teacher: own classes, students/parents; accountant: parents; students/parents read-only; delete own, admin deletes any); Newsletters (admin uploads PDF, everyone opens through a short-lived private link); Teacher Homework (add/edit/delete per class-subject) and Student Homework (due dates, overdue/due-soon labels).
- Implemented: automatic in-app notifications for new announcements, newsletters and homework (SQL 018).
- Removed (owner decision): lesson planning - page, menu entry, hook and database table.
- Tested locally (PostgreSQL stub): SQL 018 + tests/902 (all pass), 900 and 901 still pass. Build succeeds; remaining TypeScript errors (5) are only in pages not yet reconnected.
- NOT tested on the live project yet.
- Still on old pages: Teacher dashboard/classes, Admin dashboard/reports/school fees/enrollments (SSS subject choice), Accountant dashboard/classes/financial reports.

## Package 7 (2026-12-05) - dashboards and remaining pages
- Implemented: Admin Dashboard (counts, results waiting for review, payments waiting, per-subject submission tracker for the current term); Admin Reports (Enrollment, Result progress, Fees; each with CSV download); Admin School Fees (read-only view of the accountant's fee schedule); Admin Subject Enrollment (SSS students choose subjects; new menu entry); Teacher Dashboard and My Classes (subjects, student counts, result status per subject, 'sent back for correction' alert); Accountant Dashboard, Class Fees (per student fees/paid/balance, search, only-owing filter, CSV) and Financial Reports (by class, receipt register with date range, CSV).
- Fixed: lists now load beyond Supabase's 1000-rows-per-request limit (students, parents' child list, teacher students).
- Verified here: build succeeds and the whole project now type-checks with 0 errors. NOT tested on the live project yet.
- NOT done: report card PDF, public landing page (/), removal of unused old reference code, final security/hardening review, handover documents.

## Package 8 (2026-12-05) - report card PDF, receipts, brand colour/presets, remarks, positions
- Implemented: Report card PDF built from Settings (school name, address, contacts, motto, logo, brand colour, principal signature), student details, subject table with the level's own score columns, total/grade/remark per subject, class position and average, class-teacher and principal/head-teacher remarks (automatic remark when none written), grading key, page numbers. Download for students (own), parents (linked children) and admin (single or whole class as a ZIP). Official receipt PDF (A5, amount in words) for parents and accountants. Brand colour theming of the portal; principal signature upload; Brand presets (save / apply a whole school identity). Report Remarks pages for class teachers and admin. Admin pages: Report Cards, Report Remarks.
- Database (SQL 019): brand colour and signature columns, brand_presets, report_remarks, get_class_position(), save_report_remark(). Tested on the local test database (tests/903, 22 checks) with 900/901/902 still passing.
- Verified here: build succeeds, 0 TypeScript errors; sample PDFs generated and inspected (normal, very long school name, 24 subjects over two pages, empty results, head-teacher wording).
- NOT verified on the live project yet (logo loading from storage, downloads in your browser).
- Not done: removal of unused old reference code, public landing page, phone-install, audit log page, CSV import, promotion tool, final hardening/handover.

## Package 9 (2026-12-06) - cleanup, landing page, install-on-phone, audit log
- Removed: ~30 unused files from the old reference app (old data hooks, old auth/report/receipt code, old public fees page, dev preview, leftover pages). Nothing the live app uses was removed (checked by tracing every import from the app entry point). The TIS-named logo component is now SchoolLogo.
- Implemented: public landing page at `/` using the school's name, motto, logo, colour, background and contact details (signed-in visitors go straight to their area); privacy policy now uses the school's own details; Admin > Audit Log (who did what, search, filter, CSV, load older); installable app (icons, manifest, minimal service worker that caches nothing); browser tab title and phone address-bar colour follow the school; page zoom no longer blocked.
- Performance: pages now load on demand; the first download is about half the size (main bundle 469 KB -> 213 KB gzip). PDF and ZIP libraries load only when a PDF is requested.
- Removed a refetch-everything-on-token-refresh behaviour left from the old app.
- Database (SQL 020): public branding now includes the school's published address, phone, email, website. Tests 900/902/903 still pass locally.
- Verified here: build succeeds, 0 TypeScript errors. NOT yet tested on the live project / on a phone.
- Not done: CSV import + login slips, promotion tool, final hardening/handover.

## Package 10 (2026-12-06) - bulk import, login slips, promotion
- Implemented: Admin > Student Import: download a CSV template, upload a file (up to 500 students), see a row-by-row check (class exists, dates, gender, duplicate admission numbers, parent email), import valid rows, optional parent accounts created and linked from parent_name/parent_phone/parent_email columns (one account per distinct email/phone, all their children linked). Printable login slips (8 per A4 page, school logo/name/colour) and a logins CSV; passwords exist only on that screen and a warning stops accidental page closing. 'Reset a class's passwords' gives every active student in a class a new unique password and prints slips.
- Implemented: Admin > Promotion: pick what happens to each class (stay / move to a class / graduate), 'Suggest next classes' from class names, per-class 'repeating' students, type-PROMOTE confirmation; one atomic database step (so JSS1->JSS2 and JSS2->JSS3 can run together); audited.
- Fixed (found while designing promotion): after a student moves class, their old published results/report cards would have disappeared and class positions would have been wrong. Visibility now follows 'this sheet holds my/my child's scores'; positions use the class the results were published for; the report card prints the class of that term. Verified by tests/904 (22 checks) with 900, 902, 903 still passing.
- Known limits (documented): fee figures use the student's CURRENT class, and unpaid balances are not carried forward (finish fee collection before promoting); after promotion the old class teacher's name may not show on an old report card for the student.
- Verified here: build succeeds, 0 TypeScript errors, CSV reader tested (quotes, commas, newlines, BOM, semicolons), login-slip PDF generated and inspected. NOT yet tested on the live project.
- Not done: final security/hardening pass and handover documents.
