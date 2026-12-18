-- Cleaning Plan Manager · private proof-photo bucket
-- Objects live at scans/<user_id>/<scan_id>.<ext>. Uploads happen through the
-- backend (service role); clients only ever receive short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'scan-photos',
  'scan-photos',
  false,
  5242880, -- 5 MiB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Defence in depth: staff may read their own folder, admins may read everything.
create policy scan_photos_select_own_or_admin
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'scan-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[2] = (select auth.uid())::text
    )
  );
