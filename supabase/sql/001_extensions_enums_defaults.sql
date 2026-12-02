-- =====================================================================
-- 001_extensions_enums_defaults.sql
-- Purpose : Shared enums, updated_at trigger function, and a SAFE default
--           privilege baseline (no automatic table access for anon/authenticated).
-- Depends : nothing (run first)
-- Safe to re-run: yes (guarded)
-- =====================================================================

do $$ begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('admin','teacher','accountant','parent','student');
  end if;
  if not exists (select 1 from pg_type where typname = 'lifecycle_status') then
    create type public.lifecycle_status as enum ('active','inactive','graduated','withdrawn');
  end if;
  if not exists (select 1 from pg_type where typname = 'result_status') then
    create type public.result_status as enum ('draft','submitted','rejected','approved','published','reopened');
  end if;
  if not exists (select 1 from pg_type where typname = 'payment_status') then
    create type public.payment_status as enum ('pending','approved','rejected');
  end if;
end $$;

create or replace function public.set_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Supabase grants broad default privileges to anon/authenticated on new objects.
-- We remove that so every table needs an explicit GRANT (see 010).
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- ROLLBACK NOTE: drop the types only on an empty database.
