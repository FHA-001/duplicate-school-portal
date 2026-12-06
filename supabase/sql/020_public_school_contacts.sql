-- =====================================================================
-- 020_public_school_contacts.sql
-- Purpose : the public landing page / login page may show the school's contact details.
--           Extends get_public_branding() (callable before login) with address, phone, email and website.
--           These are the details a school publishes anyway; nothing private is added.
-- Depends : 019. Safe to re-run.
-- =====================================================================
create or replace function public.get_public_branding()
returns jsonb language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('school_name', school_name, 'short_name', short_name, 'motto', motto,
                            'logo_path', logo_path, 'login_background_path', login_background_path,
                            'primary_color', primary_color,
                            'address', address, 'phone', phone, 'email', email, 'website', website)
  from public.school_settings where id
$$;
grant execute on function public.get_public_branding() to anon, authenticated;
