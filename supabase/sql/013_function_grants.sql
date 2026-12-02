-- =====================================================================
-- 013_function_grants.sql
-- Purpose : ONE place that decides who may EXECUTE which function.
--           Postgres grants EXECUTE to PUBLIC by default; we remove that for every function.
-- Depends : 009, 011, 012  (re-run this file after adding any new function)
-- =====================================================================

revoke execute on all functions in schema public from public, anon, authenticated;

-- used by RLS policies and the app (all re-check the caller's role internally)
grant execute on function
  public.app_role(), public.is_admin(), public.teaches_class_subject(uuid), public.teaches_class(uuid),
  public.is_parent_of(uuid), public.student_in_class_subject(uuid,uuid), public.can_view_student(uuid),
  public.can_access_class(uuid), public.can_view_profile(uuid), public.sheet_class_subject(uuid),
  public.sheet_is_published(uuid), public.parent_has_child_in_cs(uuid),
  public.get_my_identity(), public.complete_password_change(), public.set_current_term(uuid),
  public.save_assessment_structure(uuid, jsonb),
  public.get_or_create_result_sheet(uuid, uuid), public.save_scores(uuid, jsonb), public.submit_sheet(uuid),
  public.recall_sheet(uuid), public.approve_sheet(uuid), public.reject_sheet(uuid, text),
  public.publish_class_results(uuid, uuid), public.unpublish_sheet(uuid, text), public.reopen_sheet(uuid, text),
  public.create_payment_submission(uuid, uuid, numeric, date, text, text, text, text),
  public.review_payment_submission(uuid, boolean, text),
  public.get_student_fee_summary(uuid, uuid)
to authenticated;

-- login page needs the school name/logo/background before sign-in
grant execute on function public.get_public_branding() to anon, authenticated;

-- Edge Functions use the service role key (server-side only)
grant execute on all functions in schema public to service_role;
-- Internal helpers (push_notification, write_audit, log_sheet_event, notify_admins) are NOT granted to clients.
