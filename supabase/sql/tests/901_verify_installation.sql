-- =====================================================================
-- 901_verify_installation.sql  (read-only; safe to run any time)
-- Every row should show ok = true. Send me a screenshot/copy of the result if any row is false.
-- =====================================================================
select 'all public tables have RLS enabled' as check_name,
       coalesce(bool_and(c.relrowsecurity), false) as ok,
       coalesce(string_agg(c.relname, ', ') filter (where not c.relrowsecurity), 'none missing') as detail
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
union all
select 'anon has NO table privileges in public', count(*) = 0, coalesce(string_agg(distinct table_name, ', '), 'none')
from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'
union all
select 'anon can execute ONLY get_public_branding', coalesce(bool_and(routine_name = 'get_public_branding'), true), coalesce(string_agg(distinct routine_name, ', '), 'none')
from information_schema.routine_privileges where routine_schema = 'public' and grantee = 'anon'
union all
select 'PUBLIC pseudo-role has no function access', count(*) = 0, coalesce(string_agg(distinct routine_name, ', '), 'none')
from information_schema.routine_privileges where routine_schema = 'public' and grantee = 'PUBLIC'
union all
select 'authenticated cannot write result tables directly', count(*) = 0, coalesce(string_agg(table_name||':'||privilege_type, ', '), 'none')
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'authenticated'
  and table_name in ('result_sheets','score_entries','result_sheet_events','payment_submissions','payments','audit_log','assessment_components')
  and privilege_type in ('INSERT','UPDATE','DELETE')
union all
select 'profiles: only full_name/phone updatable by users', coalesce(string_agg(column_name, ',' order by column_name), '') = 'full_name,phone', coalesce(string_agg(column_name, ', '), 'none')
from information_schema.column_privileges where table_schema = 'public' and table_name = 'profiles' and grantee = 'authenticated' and privilege_type = 'UPDATE'
union all
select 'SECURITY DEFINER functions all have fixed search_path', count(*) = 0, coalesce(string_agg(p.proname, ', '), 'none')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
union all
select 'levels seeded (4)', (select count(*) from public.levels) = 4, (select count(*)::text from public.levels)
union all
select 'each level totals 100 marks', coalesce(bool_and(t = 100), false), string_agg(code||'='||t, ', ')
from (select l.code, sum(ac.max_score) t from public.levels l join public.assessment_components ac on ac.level_id = l.id group by l.code) x
union all
select 'grade bands seeded (9)', (select count(*) from public.grading_bands) = 9, (select count(*)::text from public.grading_bands)
union all
select 'storage buckets exist (3)', (select count(*) from storage.buckets where id in ('branding','payment-proofs','newsletters')) = 3, 'branding, payment-proofs, newsletters'
union all
select 'payment-proofs bucket is private', (select not public from storage.buckets where id = 'payment-proofs'), ''
union all
select 'school_settings row exists', (select count(*) from public.school_settings) = 1, ''
union all
select 'service_role can use tables (needed by Edge Functions)', has_table_privilege('service_role', 'public.profiles', 'SELECT') and has_table_privilege('service_role', 'public.audit_log', 'INSERT'), 'run 017 if false';
