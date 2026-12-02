# Duplicate School Portal

Independent school management portal (React 19 + Vite + TypeScript + Tailwind + Supabase).
Built from the TIS Portal reference design, with its own backend, security model and branding.

## Status (see docs/PROJECT_CHANGELOG.md)
- **Backend SQL (Phase 2, part 1): written + tested on a local PostgreSQL 16 stub. NOT yet run on your Supabase project.**
- **Frontend: reference UI base only.** Pages still call the OLD data layer and will not work against the new
  database until they are reconnected in Phase 3. The app builds, but do not expect working data yet.

## Quick start (local)
1. `copy .env.example .env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Supabase > Project Settings > API). Never use the service_role key here.
2. `npm install`
3. `npm run build` (should finish with "built in ...") then `npm run dev` for local development.

## Backend
Run the SQL files in `supabase/sql/` in numeric order. Full instructions: `docs/SQL_EXECUTION_GUIDE.md`.

## Rules
- No secrets in this repo (`.env` is git-ignored).
- Only the Supabase **anon** key is ever used in the browser. The service-role key lives only in Supabase Edge Function secrets.
