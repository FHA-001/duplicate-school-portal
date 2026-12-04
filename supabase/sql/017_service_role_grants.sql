-- =====================================================================
-- 017_service_role_grants.sql
-- Purpose : Newer Supabase projects do NOT automatically give the server-side role (service_role)
--           access to tables you create. Our Edge Functions (create user, reset password, ...) run as
--           service_role, so they need explicit privileges. service_role is only ever used inside
--           Supabase (never in the browser), and it already bypasses row-level security by design.
-- Depends : 002-008 (tables exist). Safe to re-run.
-- =====================================================================

grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- keep this true for tables/sequences/functions created later by this role
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- storage: the functions never touch storage objects, so nothing is granted there.
