-- =====================================================================
-- 019_report_card_branding.sql
-- Purpose : (1) brand colour + principal signature on school_settings (used by the portal and PDFs);
--           (2) brand_presets: saved school identities an admin can apply with one click (pitch/demo use);
--           (3) get_class_position(): a student's rank in class WITHOUT exposing classmates' data;
--           (4) report_remarks: class-teacher and principal remarks per student per term.
-- Depends : 002-018. Safe to re-run.
-- =====================================================================

-- 1. branding columns ------------------------------------------------------
alter table public.school_settings add column if not exists primary_color text;
alter table public.school_settings add column if not exists principal_signature_path text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'school_settings_primary_color_chk') then
    alter table public.school_settings add constraint school_settings_primary_color_chk
      check (primary_color is null or primary_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
end $$;

create or replace function public.get_public_branding()
returns jsonb language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('school_name', school_name, 'short_name', short_name, 'motto', motto,
                            'logo_path', logo_path, 'login_background_path', login_background_path,
                            'primary_color', primary_color)
  from public.school_settings where id
$$;

-- 2. brand presets (admin only) --------------------------------------------
create table if not exists public.brand_presets (
  id                       uuid primary key default gen_random_uuid(),
  name                     text not null check (length(btrim(name)) > 0),
  school_name              text not null,
  short_name               text not null,
  motto                    text, address text, phone text, email text, website text, principal_name text,
  primary_color            text check (primary_color is null or primary_color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path                text,
  login_background_path    text,
  principal_signature_path text,
  created_at               timestamptz not null default now()
);
alter table public.brand_presets enable row level security;
revoke all on public.brand_presets from anon, authenticated;
grant select, insert, update, delete on public.brand_presets to authenticated;
drop policy if exists brand_presets_admin on public.brand_presets;
create policy brand_presets_admin on public.brand_presets for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant all on public.brand_presets to service_role;

-- 3. report remarks -----------------------------------------------------------
create table if not exists public.report_remarks (
  student_id           uuid not null references public.students(id) on delete cascade,
  term_id              uuid not null references public.terms(id)    on delete cascade,
  class_teacher_remark text check (class_teacher_remark is null or length(class_teacher_remark) <= 400),
  principal_remark     text check (principal_remark is null or length(principal_remark) <= 400),
  updated_at           timestamptz not null default now(),
  primary key (student_id, term_id)
);
alter table public.report_remarks enable row level security;
revoke all on public.report_remarks from anon, authenticated;
grant select on public.report_remarks to authenticated;      -- writes only through save_report_remark()
grant all on public.report_remarks to service_role;

create or replace function public.is_class_teacher_of_student(p_student uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.app_role() = 'teacher', false) and exists (
    select 1 from public.students s join public.classes c on c.id = s.class_id
    where s.id = p_student and c.class_teacher_id = auth.uid())
$$;

drop policy if exists report_remarks_select on public.report_remarks;
create policy report_remarks_select on public.report_remarks for select to authenticated using (
  public.is_admin() or student_id = auth.uid() or public.is_parent_of(student_id) or public.is_class_teacher_of_student(student_id));

create or replace function public.save_report_remark(p_student uuid, p_term uuid, p_kind text, p_text text)
returns void language plpgsql security definer
set search_path = ''
as $$
declare v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if p_kind not in ('class_teacher', 'principal') then raise exception 'invalid remark type'; end if;
  if v_text is not null and length(v_text) > 400 then raise exception 'Remark must be 400 characters or fewer'; end if;
  if p_kind = 'principal' then
    if not public.is_admin() then raise exception 'Only the principal/admin can write the principal remark' using errcode = '42501'; end if;
  else
    if not (public.is_admin() or public.is_class_teacher_of_student(p_student)) then
      raise exception 'Only the class teacher can write this remark' using errcode = '42501'; end if;
  end if;
  if not exists (select 1 from public.students where id = p_student) then raise exception 'student not found'; end if;
  if not exists (select 1 from public.terms where id = p_term) then raise exception 'term not found'; end if;
  insert into public.report_remarks (student_id, term_id, class_teacher_remark, principal_remark)
  values (p_student, p_term, case when p_kind = 'class_teacher' then v_text end, case when p_kind = 'principal' then v_text end)
  on conflict (student_id, term_id) do update set
    class_teacher_remark = case when p_kind = 'class_teacher' then v_text else public.report_remarks.class_teacher_remark end,
    principal_remark     = case when p_kind = 'principal'     then v_text else public.report_remarks.principal_remark end,
    updated_at = now();
end $$;

-- 4. class position (rank + class size only; never exposes classmates) -------
-- Based on PUBLISHED subjects only. Subject total = sum of components (absent/exempt subjects are skipped).
-- Rank is by average score; equal averages share a rank (1, 2, 2, 4).
create or replace function public.get_class_position(p_student uuid, p_term uuid)
returns jsonb language plpgsql stable security definer
set search_path = ''
as $$
declare v_class uuid; v_res jsonb;
begin
  if coalesce(public.app_role() in ('admin', 'teacher', 'parent', 'student'), false) is not true or not public.can_view_student(p_student) then
    raise exception 'not allowed' using errcode = '42501'; end if;
  select class_id into v_class from public.students where id = p_student;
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
    join public.students s on s.id = st.student_id and s.class_id = v_class and s.lifecycle_status = 'active'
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

-- 5. execute grants for the new functions --------------------------------------
revoke execute on function public.is_class_teacher_of_student(uuid), public.save_report_remark(uuid, uuid, text, text),
  public.get_class_position(uuid, uuid) from public, anon, authenticated;
grant execute on function public.is_class_teacher_of_student(uuid), public.save_report_remark(uuid, uuid, text, text),
  public.get_class_position(uuid, uuid) to authenticated, service_role;
grant execute on function public.get_public_branding() to anon, authenticated;
