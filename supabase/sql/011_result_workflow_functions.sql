-- =====================================================================
-- 011_result_workflow_functions.sql
-- Purpose : identity RPCs, settings RPCs, and the full result workflow
--           (draft -> submitted -> approved/rejected -> published, reopen, recall).
--           These are the ONLY way to change result_sheets / score_entries.
-- Depends : 003-009
-- =====================================================================

-- ---------- identity & branding ----------
create or replace function public.get_my_identity()
returns jsonb language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('authenticated', true, 'role', p.role, 'profile_id', p.id,
            'full_name', p.full_name, 'email', p.email, 'is_active', p.is_active,
            'must_change_password', p.must_change_password)
     from public.profiles p where p.id = auth.uid()),
    jsonb_build_object('authenticated', auth.uid() is not null, 'error', 'portal_profile_not_found'))
$$;

-- Safe public subset for the login page (callable by anon)
create or replace function public.get_public_branding()
returns jsonb language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('school_name', school_name, 'short_name', short_name, 'motto', motto,
                            'logo_path', logo_path, 'login_background_path', login_background_path)
  from public.school_settings where id
$$;

create or replace function public.complete_password_change()
returns void language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.profiles set must_change_password = false where id = auth.uid();
end $$;

-- ---------- terms ----------
create or replace function public.set_current_term(p_term uuid)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_session uuid;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select session_id into v_session from public.terms where id = p_term;
  if v_session is null then raise exception 'term not found'; end if;
  update public.terms set is_current = false where is_current;
  update public.academic_sessions set is_current = false where is_current;
  update public.terms set is_current = true where id = p_term;
  update public.academic_sessions set is_current = true where id = v_session;
  perform public.write_audit('set_current_term', 'terms', p_term::text);
end $$;

-- ---------- assessment structure (per level; admin; must total 100) ----------
create or replace function public.save_assessment_structure(p_level uuid, p_components jsonb)
returns void language plpgsql security definer
set search_path = ''
as $$
declare
  v_total numeric; v_n int; v_codes text[]; r record; i int := 0;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if not exists (select 1 from public.levels where id = p_level) then raise exception 'level not found'; end if;
  if jsonb_typeof(p_components) <> 'array' or jsonb_array_length(p_components) = 0 then
    raise exception 'components must be a non-empty list'; end if;

  select sum((c->>'max_score')::numeric), count(*), array_agg(c->>'code')
    into v_total, v_n, v_codes from jsonb_array_elements(p_components) c;
  if v_total <> 100 then raise exception 'Component maximum scores must total 100 (currently %)', v_total; end if;
  if (select count(distinct x) from unnest(v_codes) x) <> v_n then raise exception 'Component codes must be unique'; end if;

  -- structure is frozen once results of this level are submitted/approved/published
  if exists (select 1 from public.result_sheets rs
             join public.class_subjects cs on cs.id = rs.class_subject_id
             join public.classes c on c.id = cs.class_id
             where c.level_id = p_level and rs.status in ('submitted','approved','published')) then
    raise exception 'Cannot change the structure while results for this level are submitted, approved or published. Reopen them first.';
  end if;

  -- cannot drop a component that already has scores
  if exists (select 1 from public.assessment_components ac
             where ac.level_id = p_level and ac.code <> all (v_codes)
               and exists (select 1 from public.score_entries se where se.component_id = ac.id)) then
    raise exception 'A removed component already has scores entered';
  end if;

  delete from public.assessment_components where level_id = p_level and code <> all (v_codes);

  for r in select c->>'code' as code, c->>'name' as name, (c->>'max_score')::numeric as max_score
           from jsonb_array_elements(p_components) c loop
    i := i + 1;
    if exists (select 1 from public.score_entries se join public.assessment_components ac on ac.id = se.component_id
               where ac.level_id = p_level and ac.code = r.code and se.score > r.max_score) then
      raise exception 'Existing scores exceed the new maximum for %', r.code; end if;
    insert into public.assessment_components (level_id, code, name, max_score, sort_order)
    values (p_level, r.code, r.name, r.max_score, i)
    on conflict (level_id, code) do update set name = excluded.name, max_score = excluded.max_score, sort_order = excluded.sort_order;
  end loop;
  perform public.write_audit('save_assessment_structure', 'levels', p_level::text, p_components);
end $$;

-- ---------- internal helpers ----------
create or replace function public.log_sheet_event(p_sheet uuid, p_type text, p_from public.result_status, p_to public.result_status, p_reason text default null)
returns void language sql security definer
set search_path = ''
as $$ insert into public.result_sheet_events (sheet_id, event_type, from_status, to_status, actor_id, reason)
      values (p_sheet, p_type, p_from, p_to, auth.uid(), p_reason) $$;

create or replace function public.notify_admins(p_type text, p_title text, p_body text, p_link text default null)
returns void language sql security definer
set search_path = ''
as $$ insert into public.notifications (recipient_id, type, title, body, link)
      select id, p_type, p_title, p_body, p_link from public.profiles where role = 'admin' and is_active $$;

-- ---------- sheets ----------
create or replace function public.get_or_create_result_sheet(p_class_subject uuid, p_term uuid)
returns uuid language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_open boolean;
begin
  if not (public.teaches_class_subject(p_class_subject) or public.is_admin()) then
    raise exception 'not allowed for this class/subject' using errcode = '42501'; end if;
  select results_open into v_open from public.terms where id = p_term;
  if v_open is null then raise exception 'term not found'; end if;
  select id into v_id from public.result_sheets where class_subject_id = p_class_subject and term_id = p_term;
  if v_id is not null then return v_id; end if;
  if not v_open then raise exception 'Result entry is closed for this term'; end if;
  insert into public.result_sheets (class_subject_id, term_id) values (p_class_subject, p_term) returning id into v_id;
  perform public.log_sheet_event(v_id, 'created', null, 'draft');
  return v_id;
end $$;

create or replace function public.save_scores(p_sheet uuid, p_entries jsonb)
returns int language plpgsql security definer
set search_path = ''
as $$
declare v_s public.result_sheets; v_open boolean; v_level uuid; v_n int := 0; r record; v_is_admin boolean := public.is_admin();
begin
  select * into v_s from public.result_sheets where id = p_sheet for update;
  if not found then raise exception 'sheet not found'; end if;
  if not (public.teaches_class_subject(v_s.class_subject_id) or v_is_admin) then
    raise exception 'not allowed for this class/subject' using errcode = '42501'; end if;
  if v_s.status not in ('draft','rejected','reopened') and not (v_is_admin and v_s.status = 'submitted') then
    raise exception 'Results are locked (status: %)', v_s.status using errcode = '42501'; end if;
  select results_open into v_open from public.terms where id = v_s.term_id;
  if not v_open and not v_is_admin then raise exception 'Result entry is closed for this term'; end if;
  select c.level_id into v_level from public.class_subjects cs join public.classes c on c.id = cs.class_id where cs.id = v_s.class_subject_id;

  for r in select * from jsonb_to_recordset(p_entries) as x(student_id uuid, component_id uuid, score numeric, is_exempt boolean) loop
    if not public.student_in_class_subject(r.student_id, v_s.class_subject_id) then
      raise exception 'Student % is not part of this class/subject', r.student_id; end if;
    if not exists (select 1 from public.assessment_components where id = r.component_id and level_id = v_level) then
      raise exception 'Invalid assessment component'; end if;
    insert into public.score_entries (sheet_id, student_id, component_id, score, is_exempt)
    values (p_sheet, r.student_id, r.component_id, case when coalesce(r.is_exempt,false) then null else r.score end, coalesce(r.is_exempt,false))
    on conflict (sheet_id, student_id, component_id)
    do update set score = excluded.score, is_exempt = excluded.is_exempt;
    v_n := v_n + 1;
  end loop;
  update public.result_sheets set updated_at = now() where id = p_sheet;
  if v_is_admin and v_s.status = 'submitted' then
    perform public.log_sheet_event(p_sheet, 'admin_edit', 'submitted', 'submitted', 'Scores edited by admin during review');
  end if;
  return v_n;
end $$;

create or replace function public.submit_sheet(p_sheet uuid)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare v_s public.result_sheets; v_open boolean; v_level uuid; v_missing jsonb; v_cnt int; v_label text;
begin
  select * into v_s from public.result_sheets where id = p_sheet for update;
  if not found then raise exception 'sheet not found'; end if;
  if not public.teaches_class_subject(v_s.class_subject_id) then raise exception 'only the assigned teacher can submit' using errcode = '42501'; end if;
  if v_s.status not in ('draft','rejected','reopened') then raise exception 'Sheet cannot be submitted from status %', v_s.status; end if;
  select results_open into v_open from public.terms where id = v_s.term_id;
  if not v_open then raise exception 'Result entry is closed for this term'; end if;
  select c.level_id, c.name || ' / ' || s.name into v_level, v_label
    from public.class_subjects cs join public.classes c on c.id = cs.class_id join public.subjects s on s.id = cs.subject_id
    where cs.id = v_s.class_subject_id;

  with gaps as (
    select st.id as student_id, ac.id as component_id
    from public.students st
    cross join public.assessment_components ac
    left join public.score_entries se on se.sheet_id = p_sheet and se.student_id = st.id and se.component_id = ac.id
    where ac.level_id = v_level and st.lifecycle_status = 'active'
      and public.student_in_class_subject(st.id, v_s.class_subject_id)
      and (se.id is null or (se.score is null and not se.is_exempt)))
  select (select count(*) from gaps),
         coalesce((select jsonb_agg(jsonb_build_object('student_id', g.student_id, 'component_id', g.component_id))
                   from (select * from gaps limit 50) g), '[]'::jsonb)
    into v_cnt, v_missing;
  if v_cnt = 0 and not exists (
      select 1 from public.students st where st.lifecycle_status = 'active' and public.student_in_class_subject(st.id, v_s.class_subject_id)) then
    return jsonb_build_object('ok', false, 'error', 'no_students');
  end if;
  if v_cnt > 0 then
    return jsonb_build_object('ok', false, 'error', 'incomplete', 'missing_count', v_cnt, 'missing_sample', v_missing);
  end if;

  update public.result_sheets set status = 'submitted', submitted_at = now(), submitted_by = auth.uid(),
         resubmission_count = resubmission_count + case when v_s.status in ('rejected','reopened') then 1 else 0 end,
         reviewed_at = null, reviewed_by = null
   where id = p_sheet;
  perform public.log_sheet_event(p_sheet, case when v_s.status = 'draft' then 'submitted' else 'resubmitted' end, v_s.status, 'submitted');
  perform public.notify_admins('result_submitted', 'Results submitted for review', v_label, '/admin/grades');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.recall_sheet(p_sheet uuid)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_s public.result_sheets;
begin
  select * into v_s from public.result_sheets where id = p_sheet for update;
  if not found then raise exception 'sheet not found'; end if;
  if not public.teaches_class_subject(v_s.class_subject_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_s.status <> 'submitted' then raise exception 'Only submitted sheets can be recalled'; end if;
  update public.result_sheets set status = 'draft' where id = p_sheet;
  perform public.log_sheet_event(p_sheet, 'recalled', 'submitted', 'draft');
end $$;

create or replace function public.approve_sheet(p_sheet uuid)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_s public.result_sheets; v_teacher uuid;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select * into v_s from public.result_sheets where id = p_sheet for update;
  if not found then raise exception 'sheet not found'; end if;
  if v_s.status <> 'submitted' then raise exception 'Only submitted sheets can be approved (status: %)', v_s.status; end if;
  update public.result_sheets set status = 'approved', approved_at = now(), approved_by = auth.uid(),
         reviewed_at = now(), reviewed_by = auth.uid() where id = p_sheet;
  perform public.log_sheet_event(p_sheet, 'approved', 'submitted', 'approved');
  perform public.write_audit('approve_sheet', 'result_sheets', p_sheet::text);
  select teacher_id into v_teacher from public.class_subjects where id = v_s.class_subject_id;
  if v_teacher is not null then perform public.push_notification(v_teacher, 'result_approved', 'Results approved', 'Your submitted results were approved.', '/teacher/grading'); end if;
end $$;

create or replace function public.reject_sheet(p_sheet uuid, p_reason text)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_s public.result_sheets; v_teacher uuid;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then raise exception 'A rejection reason (min 5 characters) is required'; end if;
  select * into v_s from public.result_sheets where id = p_sheet for update;
  if not found then raise exception 'sheet not found'; end if;
  if v_s.status <> 'submitted' then raise exception 'Only submitted sheets can be rejected (status: %)', v_s.status; end if;
  update public.result_sheets set status = 'rejected', rejected_at = now(), rejected_by = auth.uid(), rejection_reason = btrim(p_reason),
         reviewed_at = now(), reviewed_by = auth.uid() where id = p_sheet;
  perform public.log_sheet_event(p_sheet, 'rejected', 'submitted', 'rejected', btrim(p_reason));
  perform public.write_audit('reject_sheet', 'result_sheets', p_sheet::text, jsonb_build_object('reason', p_reason));
  select teacher_id into v_teacher from public.class_subjects where id = v_s.class_subject_id;
  if v_teacher is not null then perform public.push_notification(v_teacher, 'result_rejected', 'Results rejected', btrim(p_reason), '/teacher/grading'); end if;
end $$;

-- Publish every APPROVED sheet of a class for a term. Reports what is still not publishable.
create or replace function public.publish_class_results(p_class uuid, p_term uuid)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare v_pub int; v_pending int; v_nosheet int;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  with u as (
    update public.result_sheets rs set status = 'published', published_at = now(), published_by = auth.uid()
    from public.class_subjects cs
    where cs.id = rs.class_subject_id and cs.class_id = p_class and rs.term_id = p_term and rs.status = 'approved'
    returning rs.id),
  ev as (
    insert into public.result_sheet_events (sheet_id, event_type, from_status, to_status, actor_id)
    select id, 'published', 'approved', 'published', auth.uid() from u returning 1)
  select count(*) into v_pub from u;
  select count(*) into v_pending from public.result_sheets rs join public.class_subjects cs on cs.id = rs.class_subject_id
    where cs.class_id = p_class and rs.term_id = p_term and rs.status not in ('published');
  select count(*) into v_nosheet from public.class_subjects cs
    where cs.class_id = p_class and cs.is_active
      and not exists (select 1 from public.result_sheets rs where rs.class_subject_id = cs.id and rs.term_id = p_term);
  if v_pub > 0 then
    insert into public.notifications (recipient_id, type, title, body, link)
      select s.id, 'results_published', 'Results published', 'New results are available.', '/student/grades'
      from public.students s where s.class_id = p_class and s.lifecycle_status = 'active';
    insert into public.notifications (recipient_id, type, title, body, link)
      select distinct ps.parent_id, 'results_published', 'Results published', 'New results are available for your child.', '/parent/grades'
      from public.parent_students ps join public.students s on s.id = ps.student_id
      where s.class_id = p_class and s.lifecycle_status = 'active';
  end if;
  perform public.write_audit('publish_class_results', 'classes', p_class::text, jsonb_build_object('term', p_term, 'published', v_pub));
  return jsonb_build_object('published', v_pub, 'not_yet_published', v_pending, 'subjects_without_sheet', v_nosheet);
end $$;

create or replace function public.unpublish_sheet(p_sheet uuid, p_reason text)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_s public.result_sheets;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then raise exception 'A reason (min 5 characters) is required'; end if;
  select * into v_s from public.result_sheets where id = p_sheet for update;
  if not found then raise exception 'sheet not found'; end if;
  if v_s.status <> 'published' then raise exception 'Sheet is not published'; end if;
  update public.result_sheets set status = 'approved', published_at = null, published_by = null where id = p_sheet;
  perform public.log_sheet_event(p_sheet, 'unpublished', 'published', 'approved', btrim(p_reason));
  perform public.write_audit('unpublish_sheet', 'result_sheets', p_sheet::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.reopen_sheet(p_sheet uuid, p_reason text)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_s public.result_sheets; v_teacher uuid;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then raise exception 'A reason (min 5 characters) is required'; end if;
  select * into v_s from public.result_sheets where id = p_sheet for update;
  if not found then raise exception 'sheet not found'; end if;
  if v_s.status not in ('approved','published') then raise exception 'Only approved or published sheets can be reopened (status: %)', v_s.status; end if;
  update public.result_sheets set status = 'reopened', revision = revision + 1, reopened_at = now(), reopened_by = auth.uid(),
         reopen_reason = btrim(p_reason), published_at = null, published_by = null where id = p_sheet;
  perform public.log_sheet_event(p_sheet, 'reopened', v_s.status, 'reopened', btrim(p_reason));
  perform public.write_audit('reopen_sheet', 'result_sheets', p_sheet::text, jsonb_build_object('reason', p_reason, 'from', v_s.status));
  select teacher_id into v_teacher from public.class_subjects where id = v_s.class_subject_id;
  if v_teacher is not null then perform public.push_notification(v_teacher, 'result_reopened', 'Results reopened for correction', btrim(p_reason), '/teacher/grading'); end if;
end $$;
