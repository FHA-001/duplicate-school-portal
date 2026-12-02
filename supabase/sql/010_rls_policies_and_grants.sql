-- =====================================================================
-- 010_rls_policies_and_grants.sql
-- Purpose : Enable RLS on every table, define policies, and grant the minimum table privileges.
--           Principle: anon gets NOTHING on tables. authenticated gets only what policies then narrow.
-- Depends : 002-009
-- Re-runnable: drops all existing public policies first.
-- NOTE: we deliberately do NOT use FORCE ROW LEVEL SECURITY (SECURITY DEFINER helpers
--       owned by postgres must read tables). service_role bypasses RLS (Edge Functions only).
-- =====================================================================

-- 0. clean slate for policies + privileges --------------------------------
do $$ declare r record; begin
  for r in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
    execute format('revoke all on public.%I from anon, authenticated', r.tablename);
  end loop;
end $$;
revoke all on all sequences in schema public from anon, authenticated;

-- 1. grants (RLS still decides which rows) ---------------------------------
grant select on
  public.profiles, public.admins, public.teachers, public.accountants, public.parents, public.school_settings,
  public.levels, public.academic_sessions, public.terms, public.classes, public.subjects, public.class_subjects,
  public.students, public.parent_students, public.student_subject_enrollments,
  public.grading_bands, public.assessment_components,
  public.result_sheets, public.score_entries, public.result_sheet_events, public.result_totals,
  public.fee_items, public.payment_accounts, public.payment_submissions, public.payments,
  public.announcements, public.newsletters, public.homework, public.lesson_plans, public.notifications,
  public.audit_log
to authenticated;

grant update (full_name, phone) on public.profiles to authenticated;       -- NEVER role / is_active / must_change_password
grant update on public.school_settings, public.admins, public.parents to authenticated;
grant insert, update, delete on public.levels, public.academic_sessions, public.terms, public.classes,
  public.subjects, public.class_subjects, public.parent_students, public.student_subject_enrollments,
  public.grading_bands to authenticated;
grant update on public.students, public.teachers, public.accountants to authenticated;
grant insert, update, delete on public.fee_items, public.payment_accounts to authenticated;
grant insert, update, delete on public.announcements, public.newsletters, public.homework, public.lesson_plans to authenticated;
grant update (is_read) on public.notifications to authenticated;
-- result_sheets, score_entries, result_sheet_events, payment_submissions, payments, assessment_components,
-- audit_log: SELECT only. All writes happen in SECURITY DEFINER RPCs (011/012).

-- 2. policies ----------------------------------------------------------------
-- profiles
create policy profiles_select on public.profiles for select to authenticated using (public.can_view_profile(id));
create policy profiles_update_self_or_admin on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- role extension tables
create policy admins_select on public.admins for select to authenticated using (public.is_admin() or id = auth.uid());
create policy admins_update on public.admins for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy teachers_select on public.teachers for select to authenticated using (public.is_admin() or id = auth.uid() or public.can_view_profile(id));
create policy teachers_update on public.teachers for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy accountants_select on public.accountants for select to authenticated using (public.is_admin() or id = auth.uid());
create policy accountants_update on public.accountants for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy parents_select on public.parents for select to authenticated using (public.is_admin() or id = auth.uid() or public.app_role() = 'accountant');
create policy parents_update on public.parents for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- settings & reference data: readable by any ACTIVE user, writable by admin
create policy settings_select on public.school_settings for select to authenticated using (public.app_role() is not null);
create policy settings_update on public.school_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy levels_select   on public.levels            for select to authenticated using (public.app_role() is not null);
create policy levels_write    on public.levels            for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy sessions_select on public.academic_sessions for select to authenticated using (public.app_role() is not null);
create policy sessions_write  on public.academic_sessions for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy terms_select    on public.terms             for select to authenticated using (public.app_role() is not null);
create policy terms_write     on public.terms             for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy classes_select  on public.classes           for select to authenticated using (public.app_role() is not null);
create policy classes_write   on public.classes           for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy subjects_select on public.subjects          for select to authenticated using (public.app_role() is not null);
create policy subjects_write  on public.subjects          for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cs_select       on public.class_subjects    for select to authenticated using (public.app_role() is not null);
create policy cs_write        on public.class_subjects    for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy bands_select    on public.grading_bands     for select to authenticated using (public.app_role() is not null);
create policy bands_write     on public.grading_bands     for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy components_select on public.assessment_components for select to authenticated using (public.app_role() is not null);

-- students & links
create policy students_select on public.students for select to authenticated using (public.can_view_student(id));
create policy students_update on public.students for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ps_select on public.parent_students for select to authenticated
  using (public.is_admin() or public.app_role() = 'accountant' or parent_id = auth.uid());
create policy ps_write  on public.parent_students for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy sse_select on public.student_subject_enrollments for select to authenticated
  using (public.is_admin() or student_id = auth.uid() or public.teaches_class_subject(class_subject_id));
create policy sse_write on public.student_subject_enrollments for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- results
create policy sheets_select on public.result_sheets for select to authenticated using (
  public.is_admin()
  or public.teaches_class_subject(class_subject_id)
  or (status = 'published' and (public.student_in_class_subject(auth.uid(), class_subject_id)
                                or public.parent_has_child_in_cs(class_subject_id))));
create policy scores_select on public.score_entries for select to authenticated using (
  public.is_admin()
  or public.teaches_class_subject(public.sheet_class_subject(sheet_id))
  or (public.sheet_is_published(sheet_id) and (student_id = auth.uid() or public.is_parent_of(student_id))));
create policy events_select on public.result_sheet_events for select to authenticated using (
  public.is_admin() or public.teaches_class_subject(public.sheet_class_subject(sheet_id)));

-- finance
create policy fee_items_select on public.fee_items for select to authenticated using (
  public.app_role() in ('admin','accountant','parent','student') and public.can_access_class(class_id));
create policy fee_items_write on public.fee_items for all to authenticated
  using (public.app_role() = 'accountant') with check (public.app_role() = 'accountant');
create policy pay_accounts_select on public.payment_accounts for select to authenticated using (public.app_role() is not null);
create policy pay_accounts_write  on public.payment_accounts for all to authenticated
  using (public.app_role() = 'accountant') with check (public.app_role() = 'accountant');
create policy submissions_select on public.payment_submissions for select to authenticated using (
  public.app_role() in ('admin','accountant') or public.is_parent_of(student_id));
create policy payments_select on public.payments for select to authenticated using (
  public.app_role() in ('admin','accountant') or public.is_parent_of(student_id));

-- announcements
create policy ann_select on public.announcements for select to authenticated using (
  public.is_admin() or created_by = auth.uid()
  or (public.app_role() = any (audience) and (class_id is null or public.can_access_class(class_id))));
create policy ann_insert on public.announcements for insert to authenticated with check (
  created_by = auth.uid() and (
    public.is_admin()
    or (public.app_role() = 'teacher' and class_id is not null and public.teaches_class(class_id)
        and audience <@ array['student','parent']::public.user_role[])
    or (public.app_role() = 'accountant' and audience <@ array['parent']::public.user_role[])));
create policy ann_update on public.announcements for update to authenticated
  using (created_by = auth.uid() or public.is_admin()) with check (created_by = auth.uid() or public.is_admin());
create policy ann_delete on public.announcements for delete to authenticated using (created_by = auth.uid() or public.is_admin());

create policy news_select on public.newsletters for select to authenticated using (public.app_role() is not null);
create policy news_write  on public.newsletters for all to authenticated
  using (public.is_admin()) with check (public.is_admin() and created_by = auth.uid());

-- homework & lesson plans
create policy hw_select on public.homework for select to authenticated using (
  public.is_admin() or public.teaches_class_subject(class_subject_id)
  or (public.app_role() in ('student','parent') and public.can_access_class((select cs.class_id from public.class_subjects cs where cs.id = class_subject_id))));
create policy hw_write on public.homework for all to authenticated
  using (public.teaches_class_subject(class_subject_id))
  with check (public.teaches_class_subject(class_subject_id) and created_by = auth.uid());
create policy lp_select on public.lesson_plans for select to authenticated using (
  public.is_admin() or (teacher_id = auth.uid() and public.app_role() = 'teacher'));
create policy lp_write on public.lesson_plans for all to authenticated
  using (teacher_id = auth.uid() and public.teaches_class_subject(class_subject_id))
  with check (teacher_id = auth.uid() and public.teaches_class_subject(class_subject_id));

-- notifications & audit
create policy notif_select on public.notifications for select to authenticated using (recipient_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy audit_select on public.audit_log for select to authenticated using (public.is_admin());
