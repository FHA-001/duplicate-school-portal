-- =====================================================================
-- 004_students_and_links.sql
-- Purpose : students, parent_students, student_subject_enrollments, admission number generator.
-- Depends : 003
-- =====================================================================

create sequence if not exists public.admission_number_seq start 1;

create table if not exists public.students (
  id               uuid primary key references public.profiles(id) on delete cascade,
  admission_number text not null unique,
  date_of_birth    date,
  gender           text check (gender in ('male','female')),
  address          text,
  state_of_origin  text,
  lga_of_origin    text,
  weight           numeric(5,2) check (weight is null or weight > 0),
  height           numeric(5,2) check (height is null or height > 0),
  class_id         uuid references public.classes(id) on delete set null,
  lifecycle_status public.lifecycle_status not null default 'active',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists students_class_idx  on public.students(class_id);
create index if not exists students_status_idx on public.students(lifecycle_status);
drop trigger if exists trg_students_updated on public.students;
create trigger trg_students_updated before update on public.students for each row execute function public.set_updated_at();

create table if not exists public.parent_students (
  id           uuid primary key default gen_random_uuid(),
  parent_id    uuid not null references public.parents(id)  on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  relationship text,
  created_at   timestamptz not null default now(),
  unique (parent_id, student_id)
);
create index if not exists parent_students_student_idx on public.parent_students(student_id);

create table if not exists public.student_subject_enrollments (
  student_id       uuid not null references public.students(id)       on delete cascade,
  class_subject_id uuid not null references public.class_subjects(id) on delete cascade,
  created_at       timestamptz not null default now(),
  primary key (student_id, class_subject_id)
);
create index if not exists sse_cs_idx on public.student_subject_enrollments(class_subject_id);

-- Next admission number, e.g. ADM/2026/0001 (admin may also type a manual one)
create or replace function public.generate_admission_number()
returns text language sql
set search_path = ''
as $$
  select 'ADM/' || to_char(now(),'YYYY') || '/' || lpad(nextval('public.admission_number_seq')::text, 4, '0')
$$;
