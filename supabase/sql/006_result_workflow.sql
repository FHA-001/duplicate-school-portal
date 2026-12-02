-- =====================================================================
-- 006_result_workflow.sql
-- Purpose : result_sheets (one per class_subject x term), score_entries, events (history),
--           and result_totals view. ALL writes go through RPCs in 011 (no direct grants).
-- Depends : 003, 004, 005
-- =====================================================================

create table if not exists public.result_sheets (
  id                 uuid primary key default gen_random_uuid(),
  class_subject_id   uuid not null references public.class_subjects(id) on delete restrict,
  term_id            uuid not null references public.terms(id)          on delete restrict,
  status             public.result_status not null default 'draft',
  revision           int not null default 1,
  resubmission_count int not null default 0,
  submitted_at       timestamptz, submitted_by uuid references public.profiles(id),
  reviewed_at        timestamptz, reviewed_by  uuid references public.profiles(id),
  approved_at        timestamptz, approved_by  uuid references public.profiles(id),
  rejected_at        timestamptz, rejected_by  uuid references public.profiles(id),
  rejection_reason   text,
  published_at       timestamptz, published_by uuid references public.profiles(id),
  reopened_at        timestamptz, reopened_by  uuid references public.profiles(id),
  reopen_reason      text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (class_subject_id, term_id)
);
create index if not exists result_sheets_status_idx on public.result_sheets(status);
create index if not exists result_sheets_term_idx   on public.result_sheets(term_id);
drop trigger if exists trg_result_sheets_updated on public.result_sheets;
create trigger trg_result_sheets_updated before update on public.result_sheets for each row execute function public.set_updated_at();

create table if not exists public.score_entries (
  id           uuid primary key default gen_random_uuid(),
  sheet_id     uuid not null references public.result_sheets(id) on delete cascade,
  student_id   uuid not null references public.students(id)      on delete restrict,
  component_id uuid not null references public.assessment_components(id) on delete restrict,
  score        numeric(5,2) check (score is null or score >= 0),
  is_exempt    boolean not null default false,
  updated_at   timestamptz not null default now(),
  unique (sheet_id, student_id, component_id),
  check (not (is_exempt and score is not null))
);
create index if not exists score_entries_student_idx on public.score_entries(student_id);
create index if not exists score_entries_sheet_idx   on public.score_entries(sheet_id);

-- Defence in depth: score may never exceed the component maximum (even for service-role writes)
create or replace function public.trg_score_within_max()
returns trigger language plpgsql
set search_path = ''
as $$
declare v_max numeric;
begin
  select max_score into v_max from public.assessment_components where id = new.component_id;
  if new.score is not null and new.score > v_max then
    raise exception 'Score % exceeds maximum % for this component', new.score, v_max using errcode = '22003';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_score_entries_max on public.score_entries;
create trigger trg_score_entries_max before insert or update on public.score_entries
  for each row execute function public.trg_score_within_max();

create table if not exists public.result_sheet_events (
  id          bigserial primary key,
  sheet_id    uuid not null references public.result_sheets(id) on delete cascade,
  event_type  text not null,
  from_status public.result_status,
  to_status   public.result_status,
  actor_id    uuid references public.profiles(id),
  reason      text,
  created_at  timestamptz not null default now()
);
create index if not exists rse_sheet_idx on public.result_sheet_events(sheet_id, created_at);

-- Total + grade per student per sheet. security_invoker => caller's RLS applies,
-- so students/parents only ever see PUBLISHED rows.
create or replace view public.result_totals with (security_invoker = true) as
select
  se.sheet_id,
  se.student_id,
  sum(coalesce(se.score,0))  as total,
  (select b.letter from public.grading_bands b where b.min_score <= sum(coalesce(se.score,0)) order by b.min_score desc limit 1) as grade_letter,
  (select b.remark from public.grading_bands b where b.min_score <= sum(coalesce(se.score,0)) order by b.min_score desc limit 1) as remark
from public.score_entries se
group by se.sheet_id, se.student_id;
