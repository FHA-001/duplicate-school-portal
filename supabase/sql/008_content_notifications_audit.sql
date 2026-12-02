-- =====================================================================
-- 008_content_notifications_audit.sql
-- Purpose : announcements, newsletters, homework, lesson plans, notifications, audit log.
-- Depends : 002, 003
-- =====================================================================

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text not null,
  audience   public.user_role[] not null default array['teacher','parent','student']::public.user_role[],
  class_id   uuid references public.classes(id) on delete cascade,   -- null = whole school
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists announcements_created_idx on public.announcements(created_at desc);

create table if not exists public.newsletters (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  pdf_path    text not null,           -- path in private bucket 'newsletters'
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table if not exists public.homework (
  id               uuid primary key default gen_random_uuid(),
  class_subject_id uuid not null references public.class_subjects(id) on delete cascade,
  title            text not null,
  description      text,
  due_date         date,
  created_by       uuid not null references public.teachers(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists homework_cs_idx on public.homework(class_subject_id);
drop trigger if exists trg_homework_updated on public.homework;
create trigger trg_homework_updated before update on public.homework for each row execute function public.set_updated_at();

create table if not exists public.lesson_plans (
  id               uuid primary key default gen_random_uuid(),
  class_subject_id uuid not null references public.class_subjects(id) on delete cascade,
  term_id          uuid references public.terms(id) on delete set null,
  teacher_id       uuid not null references public.teachers(id),
  week_no          int check (week_no between 1 and 20),
  title            text not null,
  objectives       text,
  content          text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists lesson_plans_cs_idx on public.lesson_plans(class_subject_id);
drop trigger if exists trg_lp_updated on public.lesson_plans;
create trigger trg_lp_updated before update on public.lesson_plans for each row execute function public.set_updated_at();

create table if not exists public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  type         text not null default 'general',
  title        text not null,
  body         text,
  link         text,
  is_read      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists notifications_recipient_idx on public.notifications(recipient_id, is_read, created_at desc);

create table if not exists public.audit_log (
  id         bigserial primary key,
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  text,
  details    jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_created_idx on public.audit_log(created_at desc);
