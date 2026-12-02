-- =====================================================================
-- 009_security_helper_functions.sql
-- Purpose : SECURITY DEFINER helpers used by RLS policies and RPCs.
--           All run with search_path='' and are NOT callable by anon.
-- Depends : 002-008
-- =====================================================================

-- Role of the calling user; NULL if not logged in or account deactivated.
create or replace function public.app_role()
returns public.user_role language sql stable security definer
set search_path = ''
as $$ select p.role from public.profiles p where p.id = auth.uid() and p.is_active $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer
set search_path = ''
as $$ select coalesce(public.app_role() = 'admin', false) $$;

-- Calling teacher is the assigned teacher of this class_subject
create or replace function public.teaches_class_subject(p_cs uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.app_role() = 'teacher', false) and exists (
    select 1 from public.class_subjects cs
    where cs.id = p_cs and cs.teacher_id = auth.uid() and cs.is_active)
$$;

-- Calling teacher teaches any subject in the class, or is its class teacher
create or replace function public.teaches_class(p_class uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.app_role() = 'teacher', false) and (
    exists (select 1 from public.class_subjects cs where cs.class_id = p_class and cs.teacher_id = auth.uid() and cs.is_active)
    or exists (select 1 from public.classes c where c.id = p_class and c.class_teacher_id = auth.uid()))
$$;

create or replace function public.is_parent_of(p_student uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.app_role() = 'parent', false) and exists (
    select 1 from public.parent_students ps where ps.parent_id = auth.uid() and ps.student_id = p_student)
$$;

-- Is this student part of this class_subject (same class; and enrolled if the level uses subject selection)
create or replace function public.student_in_class_subject(p_student uuid, p_cs uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.class_subjects cs on cs.class_id = s.class_id and cs.id = p_cs
    join public.classes c  on c.id = cs.class_id
    join public.levels l   on l.id = c.level_id
    where s.id = p_student
      and (not l.uses_subject_enrollment
           or exists (select 1 from public.student_subject_enrollments e
                      where e.student_id = s.id and e.class_subject_id = cs.id)))
$$;

create or replace function public.can_view_student(p_student uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select case public.app_role()
    when 'admin'      then true
    when 'accountant' then true
    when 'student'    then p_student = auth.uid()
    when 'parent'     then public.is_parent_of(p_student)
    when 'teacher'    then exists (select 1 from public.students s
                                   where s.id = p_student and s.class_id is not null and public.teaches_class(s.class_id))
    else false end
$$;

-- Class visible to caller (for announcements, homework, fees)
create or replace function public.can_access_class(p_class uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select case public.app_role()
    when 'admin'      then true
    when 'accountant' then true
    when 'teacher'    then public.teaches_class(p_class)
    when 'student'    then exists (select 1 from public.students s where s.id = auth.uid() and s.class_id = p_class)
    when 'parent'     then exists (select 1 from public.parent_students ps join public.students s on s.id = ps.student_id
                                   where ps.parent_id = auth.uid() and s.class_id = p_class)
    else false end
$$;

create or replace function public.can_view_profile(p_target uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select case
    when public.app_role() is null then false
    when p_target = auth.uid() then true
    when public.app_role() = 'admin' then true
    when public.app_role() = 'accountant' then exists (
         select 1 from public.profiles t where t.id = p_target and t.role in ('student','parent'))
    when public.app_role() = 'teacher' then public.can_view_student(p_target)
    when public.app_role() = 'parent' then
         public.is_parent_of(p_target)
         or exists (select 1 from public.parent_students ps join public.students s on s.id = ps.student_id
                    where ps.parent_id = auth.uid() and (
                          s.class_id in (select cs.class_id from public.class_subjects cs where cs.teacher_id = p_target)
                          or s.class_id in (select c.id from public.classes c where c.class_teacher_id = p_target)))
    when public.app_role() = 'student' then exists (
         select 1 from public.students s where s.id = auth.uid() and (
               s.class_id in (select cs.class_id from public.class_subjects cs where cs.teacher_id = p_target)
               or s.class_id in (select c.id from public.classes c where c.class_teacher_id = p_target)))
    else false end
$$;

create or replace function public.sheet_class_subject(p_sheet uuid)
returns uuid language sql stable security definer
set search_path = ''
as $$ select class_subject_id from public.result_sheets where id = p_sheet $$;

create or replace function public.sheet_is_published(p_sheet uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$ select coalesce((select status = 'published' from public.result_sheets where id = p_sheet), false) $$;

create or replace function public.parent_has_child_in_cs(p_cs uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.app_role() = 'parent', false) and exists (
    select 1 from public.parent_students ps where ps.parent_id = auth.uid()
      and public.student_in_class_subject(ps.student_id, p_cs))
$$;

-- Internal: create a notification (not callable by clients)
create or replace function public.push_notification(p_recipient uuid, p_type text, p_title text, p_body text, p_link text default null)
returns void language sql security definer
set search_path = ''
as $$ insert into public.notifications (recipient_id, type, title, body, link) values (p_recipient, p_type, p_title, p_body, p_link) $$;

-- Internal: audit
create or replace function public.write_audit(p_action text, p_entity text, p_entity_id text, p_details jsonb default null)
returns void language sql security definer
set search_path = ''
as $$ insert into public.audit_log (actor_id, action, entity, entity_id, details) values (auth.uid(), p_action, p_entity, p_entity_id, p_details) $$;

-- NOTE: EXECUTE grants for all functions are set in one place: 013_function_grants.sql
