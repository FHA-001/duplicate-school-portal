-- =====================================================================
-- 003_academic_structure.sql
-- Purpose : levels, sessions, terms, classes, subjects, class_subjects.
-- Depends : 002
-- =====================================================================

-- Level groups: nursery, primary, jss, sss (each has its own editable assessment structure)
create table if not exists public.levels (
  id                        uuid primary key default gen_random_uuid(),
  code                      text not null unique check (code = lower(code)),
  name                      text not null,
  sort_order                int  not null default 0,
  uses_subject_enrollment   boolean not null default false, -- true: students pick subjects (e.g. SSS)
  created_at                timestamptz not null default now()
);

create table if not exists public.academic_sessions (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,                 -- e.g. 2026/2027
  start_date date not null,
  end_date   date not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  check (end_date > start_date)
);
create unique index if not exists academic_sessions_one_current on public.academic_sessions (is_current) where is_current;

create table if not exists public.terms (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.academic_sessions(id) on delete restrict,
  name            text not null,                    -- First Term ...
  term_no         int  not null check (term_no between 1 and 4),
  start_date      date,
  end_date        date,
  is_current      boolean not null default false,
  results_open    boolean not null default true,    -- teachers may enter results only when true
  created_at      timestamptz not null default now(),
  unique (session_id, term_no)
);
create unique index if not exists terms_one_current on public.terms (is_current) where is_current;

create table if not exists public.classes (
  id               uuid primary key default gen_random_uuid(),
  level_id         uuid not null references public.levels(id) on delete restrict,
  name             text not null unique,
  class_teacher_id uuid references public.teachers(id) on delete set null,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists classes_level_idx on public.classes(level_id);
drop trigger if exists trg_classes_updated on public.classes;
create trigger trg_classes_updated before update on public.classes for each row execute function public.set_updated_at();

create table if not exists public.subjects (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  code       text not null unique,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.class_subjects (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.classes(id)  on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  teacher_id uuid references public.teachers(id) on delete set null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  unique (class_id, subject_id)
);
create index if not exists class_subjects_teacher_idx on public.class_subjects(teacher_id);
