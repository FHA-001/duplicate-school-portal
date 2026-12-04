# DEPLOYMENT_GUIDE.md - Vercel (status: written; first deployment not yet confirmed by you)

## Why the first attempt showed "404 NOT_FOUND"
The build writes the website to `dist/public`, but Vercel looks in `dist` by default, finds no `index.html`, and answers 404.
`vercel.json` now says `"outputDirectory": "dist/public"`, so this is fixed once you push the new `vercel.json`.

## Steps
1. Push the latest code to GitHub (commands are in the chat message with this package).
2. Vercel > **Add New > Project** > pick `duplicate-school-portal` (if it is not listed: GitHub > Settings > Applications > Vercel > Configure > give it access to that repository).
3. Leave "Framework Preset" as **Vite**. The build command, install command and output directory come from `vercel.json`; do not change them.
4. **Environment Variables** (Production, Preview and Development):
   - `VITE_SUPABASE_URL` = your Supabase project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the **publishable** key (`sb_publishable_...`)
   Never add a secret key or the old service_role key here.
5. Click **Deploy**. If you already have a failed project, open it > Settings > Build & Deployment, check Output Directory is empty/`dist/public`, then Deployments > Redeploy (without cache).
6. Supabase > Authentication > URL Configuration: set **Site URL** to your Vercel address (e.g. `https://duplicate-school-portal.vercel.app`) and add it under Redirect URLs.
7. Open the Vercel address, sign in as the principal, and run the checks in `docs/TEST_GRADING_FLOW.md`.

## Keep the repository private
The code contains no keys, but a school system's code and database design are better private. A private repo works with Vercel as long as the Vercel GitHub app has access to it (step 2).

## Rolling back
Vercel > Deployments > pick an earlier good deployment > Promote to Production.
