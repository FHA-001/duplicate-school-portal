-- =====================================================================
-- 014_storage.sql
-- Purpose : Storage buckets + policies.
--   branding        : PUBLIC read (logo, login background); admin write.
--   payment-proofs  : PRIVATE; parent uploads to own folder {uid}/...; accountant/admin read.
--   newsletters     : PRIVATE; any active user reads (via signed URL); admin writes.
-- Depends : 009 (app_role). Safe to re-run.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('branding',       'branding',       true,  5242800,  array['image/png','image/jpeg','image/webp','image/svg+xml']),
  ('payment-proofs', 'payment-proofs', false, 10485760, array['image/jpeg','image/png','application/pdf']),
  ('newsletters',    'newsletters',    false, 10485760, array['application/pdf'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists branding_admin_insert  on storage.objects;
drop policy if exists branding_admin_update  on storage.objects;
drop policy if exists branding_admin_delete  on storage.objects;
drop policy if exists proofs_parent_insert   on storage.objects;
drop policy if exists proofs_select          on storage.objects;
drop policy if exists newsletters_select     on storage.objects;
drop policy if exists newsletters_admin_insert on storage.objects;
drop policy if exists newsletters_admin_delete on storage.objects;

-- branding (public bucket: reads need no policy)
create policy branding_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.is_admin());
create policy branding_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.is_admin()) with check (bucket_id = 'branding' and public.is_admin());
create policy branding_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.is_admin());

-- payment proofs
create policy proofs_parent_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.app_role() = 'parent'
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (
          public.app_role() in ('admin','accountant')
          or (public.app_role() = 'parent' and (storage.foldername(name))[1] = auth.uid()::text)));
-- (no update/delete policy: proofs are immutable evidence)

-- newsletters
create policy newsletters_select on storage.objects for select to authenticated
  using (bucket_id = 'newsletters' and public.app_role() is not null);
create policy newsletters_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'newsletters' and public.is_admin());
create policy newsletters_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'newsletters' and public.is_admin());
