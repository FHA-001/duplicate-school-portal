-- =====================================================================
-- 021_promotion_and_history.sql
-- Purpose : (1) Past results stay visible to the student/parent AFTER the student is promoted to another class
--               (visibility of a published sheet now follows "this sheet holds my/my child's scores", not "I am in that class today").
--           (2) get_class_position() ranks within the class the results were published for, not the student's current class.
--           (3) promote_students(): move whole classes up at the end of a session in ONE atomic step (admin only).
-- Depends : 009, 010, 011, 019. Safe to re-run. If you ever re-run 010, re-run 019 and then this file.
-- =====================================================================

-- 1. past results remain visible -------------------------------------------------
create or replace function public.sheet_has_scores_for_me(p_sheet uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.app_role() in ('student', 'parent'), false) and exists (
    select 1 from public.score_entries se
    where se.sheet_id = p_sheet and (se.student_id = auth.uid() or public.is_parent_of(se.student_id)))
$$;
revoke execute on function public.sheet_has_scores_for_me(uuid) from public, anon, authenticated;
grant execute on function public.sheet_has_scores_for_me(uuid) to authenticated, service_role;

drop policy if exists sheets_select on public.result_sheets;
create policy sheets_select on public.result_sheets for select to authenticated using (
  public.is_admin()
  or public.teaches_class_subject(class_subject_id)
  or (status = 'published' and public.sheet_has_scores_for_me(id)));

-- 2. class position by the class the results belong to ---------------------------------
create or replace function public.get_class_position(p_student uuid, p_term uuid)
returns jsonb language plpgsql stable security definer
set search_path = ''
as $$
declare v_class uuid; v_res jsonb;
begin
  if coalesce(public.app_role() in ('admin', 'teacher', 'parent', 'student'), false) is not true then
    raise exception 'not allowed' using errcode = '42501'; end if;
  -- the class this student's published results for the term were recorded in (falls back to the current class)
  select cs.class_id into v_class
    from public.score_entries se
    join public.result_sheets rs on rs.id = se.sheet_id and rs.status = 'published' and rs.term_id = p_term
    join public.class_subjects cs on cs.id = rs.class_subject_id
    where se.student_id = p_student limit 1;
  if v_class is null then select class_id into v_class from public.students where id = p_student; end if;
  -- access: whoever may see this student, or (after promotion) the student themself / their parent
  if not (public.can_view_student(p_student) or p_student = auth.uid() or public.is_parent_of(p_student)) then
    raise exception 'not allowed' using errcode = '42501'; end if;
  if v_class is null then return jsonb_build_object('position', null, 'class_size', 0, 'average', null, 'total', null, 'subjects', 0); end if;

  with sheet_totals as (
    select se.student_id, se.sheet_id,
           sum(coalesce(se.score, 0)) as total, bool_or(se.is_exempt) as exempt, bool_or(se.score is null and not se.is_exempt) as incomplete
    from public.score_entries se
    join public.result_sheets rs on rs.id = se.sheet_id and rs.status = 'published' and rs.term_id = p_term
    join public.class_subjects cs on cs.id = rs.class_subject_id and cs.class_id = v_class
    group by se.student_id, se.sheet_id),
  per_student as (
    select st.student_id, sum(st.total) as total, count(*) as subjects, sum(st.total) / count(*) as average
    from sheet_totals st
    where not st.exempt and not st.incomplete
    group by st.student_id),
  ranked as (select student_id, total, subjects, average, rank() over (order by average desc) as pos from per_student)
  select jsonb_build_object(
    'position', (select pos from ranked where student_id = p_student),
    'class_size', (select count(*) from ranked),
    'average', (select round(average, 2) from ranked where student_id = p_student),
    'total', (select total from ranked where student_id = p_student),
    'subjects', coalesce((select subjects from ranked where student_id = p_student), 0))
  into v_res;
  return v_res;
end $$;
revoke execute on function public.get_class_position(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_class_position(uuid, uuid) to authenticated, service_role;

-- 3. end-of-session promotion --------------------------------------------------------
-- p_moves: [{"from": "<class uuid>", "to": "<class uuid>"}  or  {"from": "<class uuid>", "graduate": true}]
-- p_keep : students who repeat (stay where they are). All moves use the classes as they are NOW, in one statement,
--          so "JSS1 -> JSS2" and "JSS2 -> JSS3" can be done together without double-moving anyone.
create or replace function public.promote_students(p_moves jsonb, p_keep uuid[] default '{}')
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare v_moved int; v_grad int; v_n int; v_distinct int;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if jsonb_typeof(p_moves) <> 'array' or jsonb_array_length(p_moves) = 0 then raise exception 'Choose at least one class to promote'; end if;

  select count(*), count(distinct x->>'from') into v_n, v_distinct from jsonb_array_elements(p_moves) x;
  if v_n <> v_distinct then raise exception 'A class appears twice in the list'; end if;
  if exists (select 1 from jsonb_array_elements(p_moves) x where not exists (select 1 from public.classes c where c.id = (x->>'from')::uuid)) then
    raise exception 'Unknown class in the list'; end if;
  if exists (select 1 from jsonb_array_elements(p_moves) x
             where coalesce((x->>'graduate')::boolean, false) = false
               and (nullif(x->>'to', '') is null or x->>'to' = x->>'from'
                    or not exists (select 1 from public.classes c where c.id = (x->>'to')::uuid and c.is_active))) then
    raise exception 'Every class needs a different, active target class (or Graduate)'; end if;

  with m as (
    select (x->>'from')::uuid as f, nullif(x->>'to', '')::uuid as t, coalesce((x->>'graduate')::boolean, false) as g
    from jsonb_array_elements(p_moves) x),
  u as (
    update public.students s
       set class_id = case when m.g then s.class_id else m.t end,
           lifecycle_status = case when m.g then 'graduated'::public.lifecycle_status else s.lifecycle_status end
      from m
     where s.class_id = m.f and s.lifecycle_status = 'active' and not (s.id = any (coalesce(p_keep, '{}')))
    returning m.g as graduated)
  select count(*) filter (where not graduated), count(*) filter (where graduated) into v_moved, v_grad from u;

  perform public.write_audit('promote_students', 'students', null,
    jsonb_build_object('moved', v_moved, 'graduated', v_grad, 'kept_back', coalesce(cardinality(p_keep), 0), 'classes', v_n));
  return jsonb_build_object('moved', v_moved, 'graduated', v_grad, 'kept_back', coalesce(cardinality(p_keep), 0));
end $$;
revoke execute on function public.promote_students(jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.promote_students(jsonb, uuid[]) to authenticated, service_role;
