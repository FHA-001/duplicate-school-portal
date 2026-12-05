-- =====================================================================
-- 018_communication_notifications.sql
-- Purpose : (1) remove the lesson-planning table (feature dropped by the school);
--           (2) automatic in-app notifications when an announcement, newsletter or homework is posted.
-- Depends : 002-010. Safe to re-run.
-- Note    : lesson_plans was never used by the app; dropping it also removes its policies/trigger.
-- =====================================================================

drop table if exists public.lesson_plans;

-- Announcement -> notify everyone in the audience (and class scope, if any), except the author
create or replace function public.trg_announcement_notify()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (recipient_id, type, title, body, link)
  select p.id, 'announcement', 'New announcement', left(new.title, 120), '/' || p.role::text || '/announcements'
  from public.profiles p
  where p.is_active and p.id <> new.created_by and p.role = any (new.audience)
    and (new.class_id is null
      or p.role in ('admin', 'accountant')
      or (p.role = 'student' and exists (select 1 from public.students s where s.id = p.id and s.class_id = new.class_id))
      or (p.role = 'parent' and exists (select 1 from public.parent_students ps join public.students s on s.id = ps.student_id
                                        where ps.parent_id = p.id and s.class_id = new.class_id))
      or (p.role = 'teacher' and (
            exists (select 1 from public.class_subjects cs where cs.class_id = new.class_id and cs.teacher_id = p.id and cs.is_active)
            or exists (select 1 from public.classes c where c.id = new.class_id and c.class_teacher_id = p.id))));
  return new;
end $$;
drop trigger if exists trg_announcements_notify on public.announcements;
create trigger trg_announcements_notify after insert on public.announcements
  for each row execute function public.trg_announcement_notify();

-- Newsletter -> notify every active user except the uploader
create or replace function public.trg_newsletter_notify()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (recipient_id, type, title, body, link)
  select p.id, 'newsletter', 'New newsletter', left(new.title, 120), '/' || p.role::text || '/newsletters'
  from public.profiles p where p.is_active and p.id <> new.created_by;
  return new;
end $$;
drop trigger if exists trg_newsletters_notify on public.newsletters;
create trigger trg_newsletters_notify after insert on public.newsletters
  for each row execute function public.trg_newsletter_notify();

-- Homework -> notify the active students who take that class/subject
create or replace function public.trg_homework_notify()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (recipient_id, type, title, body, link)
  select s.id, 'homework', 'New homework', left(new.title, 120), '/student/homework'
  from public.students s join public.profiles p on p.id = s.id
  where p.is_active and s.lifecycle_status = 'active' and public.student_in_class_subject(s.id, new.class_subject_id);
  return new;
end $$;
drop trigger if exists trg_homework_notify on public.homework;
create trigger trg_homework_notify after insert on public.homework
  for each row execute function public.trg_homework_notify();

-- trigger functions are never called by clients
revoke execute on function public.trg_announcement_notify(), public.trg_newsletter_notify(), public.trg_homework_notify()
  from public, anon, authenticated;
grant execute on function public.trg_announcement_notify(), public.trg_newsletter_notify(), public.trg_homework_notify() to service_role;
