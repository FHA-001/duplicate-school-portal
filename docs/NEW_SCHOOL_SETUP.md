# NEW_SCHOOL_SETUP.md - pitching and onboarding schools

## A. Demo / pitch mode (one portal, many school identities)
1. Admin > Settings > School details: enter the school's name, short name, motto, address, phone, email, website, principal and **brand colour**.
2. Settings > Logo & login background: upload the logo, a login background photo, and the **principal signature**.
3. Settings > Brand presets: type a name and **Save preset**. Repeat for School B, C...
4. Before each pitch open Settings > Brand presets and press **Apply** on that school. The login page, menus, buttons, report cards and receipts all switch to that school.
5. Demo data (students, results) is shared by all presets; use made-up names for a demo, and never use real pupils' data in a pitch.

## B. A dedicated portal for a school that signs
Each school gets its own copy so their data is fully separate:
1. New GitHub repository (copy this project, no secrets inside) and a new Supabase project.
2. Run the SQL files in docs/SQL_EXECUTION_GUIDE.md in order; create the first admin; run the tests (900-903) and 901.
3. Deploy the 3 Edge Functions (docs/EDGE_FUNCTIONS_GUIDE.md).
4. New Vercel project with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (docs/DEPLOYMENT_GUIDE.md); set Supabase Site URL.
5. In the portal: Settings (identity, logo, colour, signature, assessment structure for each level, academic session + current term), then Classes, Subjects, Class-Subject Assignments, Fee Configuration, then staff, students, parents.
6. Hand over: give each user their one-time login sheet (the temporary-password pop-up has Copy and Print).

## C. What changes per school and what never does
Changes: name, logo, colour, signature, contacts, grading structure, classes, fees. Never changes: the code, the security rules, the workflow.
