-- =====================================================================
-- 016_bootstrap_first_admin.sql
-- Purpose : Create the FIRST admin profile for an auth user you created in
--           Supabase Dashboard > Authentication > Users (email + password, "Auto confirm").
--           The function refuses to run if any admin already exists, and is callable only
--           from the SQL Editor (owner), never from the API.
-- =====================================================================

create or replace function public.bootstrap_first_admin(p_auth_user uuid, p_full_name text, p_email text)
returns text language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'An admin already exists. Bootstrap is disabled.'; end if;
  if not exists (select 1 from auth.users where id = p_auth_user) then
    raise exception 'No auth user with that id'; end if;
  insert into public.profiles (id, role, full_name, email, must_change_password)
    values (p_auth_user, 'admin', p_full_name, p_email, true);
  insert into public.admins (id, title) values (p_auth_user, 'Principal');
  return 'First admin created. You can now sign in.';
end $$;
revoke execute on function public.bootstrap_first_admin(uuid, text, text) from public, anon, authenticated;

-- USAGE (run ONCE in SQL Editor, replacing the three values):
--   select public.bootstrap_first_admin('<auth-user-uuid>', 'Principal Full Name', 'principal@email.com');
