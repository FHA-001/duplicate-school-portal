# EDGE_FUNCTIONS_GUIDE.md  (status: written + type-checked; NOT yet deployed or tested on your project)

Three server-side functions do the things the browser must never do (create accounts, reset passwords, disable accounts).
They run inside Supabase and use its **secret key**, which is never in your code or your browser.
Source: `supabase/functions/<name>/index.ts`.

| Function | Who may call it | What it does |
|---|---|---|
| create-user | admin (any role); teacher (students in own classes only); accountant (students only) | creates login + profile + role rows; generates a UNIQUE random temporary password; rolls back on any error |
| reset-password | admin only | generates a NEW unique random temporary password, forces a change at next login |
| set-user-active | admin only | enables/disables an account (cannot disable yourself or the last admin) |

## Passwords
- Every account gets its own random 10-character password (no look-alike characters such as 0/O or 1/l/I).
- It is shown **once** to the person who created/reset the account (copy or print), is **never stored**, and is not logged.
- The user must choose their own password at first sign-in. There is **no shared default password** and no `DEFAULT_PASSWORD` secret to set.

## Deploying (Supabase Dashboard, no command line)
1. **Project Settings > API Keys**: if you see "Create new API keys", click it (safe; old keys keep working). Use the **publishable** key in your local `.env`. Never copy the secret key anywhere.
2. For EACH function (create-user, reset-password, set-user-active), one at a time:
   - **Edge Functions > Deploy a new function > Via Editor**. Function name EXACTLY as in the table (lowercase, with hyphens).
   - Delete the sample code, paste the whole content of `supabase/functions/<name>/index.ts`, click **Deploy**.
   - Open that function's settings and turn **OFF "Verify JWT"** (the new API keys are not JWTs so the platform check would block every call). The function verifies the caller itself and rejects anyone who is not signed in, active and allowed.
3. Tell me when all three show **Active**, or send the exact error text.

## Quick test after deploying (as the principal/admin)
1. Admin > Classes: add a class (pick a level). 2. Admin > Students > Add student: pick the class, save, and a one-time password box appears.
3. Sign out, sign in with that username and password: you must be asked to set a new password, then land on the student area.

## Security notes
- The role is always re-read from the database, never trusted from the request.
- A teacher can only add a student to a class they teach (or are class teacher of). An accountant can add students to any class. Neither can create staff, parents or admins.
- If anything fails halfway, the new login is deleted so no half-created accounts remain.
- Student login = username (default is the admission number in lower case, e.g. `adm-2026-0001`; stored internally as `username@portal.local`). Staff and parents sign in with the email typed by the admin, or a username if no email was given.

## If you get an error (Package 3B)
The error message now ends with a short code in brackets. Meaning:
| Code | Meaning | Fix |
|---|---|---|
| `no_token` | the browser sent no login token | sign out, sign in again |
| `invalid_session` | Supabase rejected the login token | sign out, sign in again; if it keeps happening, check Edge Functions > (function) > Logs |
| `no_profile` | this login has no row in `profiles` | the principal account was not bootstrapped (run SQL 016) |
| `inactive` | account is disabled | enable it |
| `server_key` | the function could not use its secret key to read the database. The message now includes the real reason after "Detail:" | most often "permission denied for table ...": run SQL file `017_service_role_grants.sql`. If the detail says the key is invalid, add `APP_SECRET_KEY` (below) |
| `not_admin` | only admins can do this | use an admin account |

### Optional: give the functions the secret key explicitly (fixes `server_key`)
1. Supabase > Project Settings > API Keys > **Secret keys**: reveal/copy the key (starts with `sb_secret_`).
2. Edge Functions > Secrets > Add new secret: name `APP_SECRET_KEY`, value = that key. (Secret names cannot start with `SUPABASE_`.)
3. Try again (no redeploy needed). This key lives only inside Supabase; never put it in `.env` or code.

Always check **Edge Functions > (function name) > Logs** and send me the last red line if something still fails.
