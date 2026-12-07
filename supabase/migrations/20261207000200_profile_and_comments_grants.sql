-- GoGol profile and comments SQL privileges.
-- RLS policies still decide which rows users may access; these grants only
-- restore the table/column privileges required by PostgREST.
-- Safe to apply repeatedly. No existing user data is deleted or rewritten.

begin;

grant usage on schema public to anon, authenticated;

-- Public directory reads and owner-only profile editing (RLS policies are
-- established by 20261116000700_profile_storage.sql).
grant select on table public.madal_profiles to anon, authenticated;
grant insert, update on table public.madal_profiles to authenticated;

-- Profile banner support used by the profile editor.
alter table public.madal_profiles
  add column if not exists profile_banner_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'madal-banners',
  'madal-banners',
  true,
  10485760,
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "GoGol banner images public read" on storage.objects;
create policy "GoGol banner images public read" on storage.objects
for select to anon, authenticated
using (bucket_id = 'madal-banners');

drop policy if exists "GoGol banner upload own folder" on storage.objects;
create policy "GoGol banner upload own folder" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'madal-banners'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "GoGol banner update own folder" on storage.objects;
create policy "GoGol banner update own folder" on storage.objects
for update to authenticated
using (
  bucket_id = 'madal-banners'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'madal-banners'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "GoGol banner delete own folder" on storage.objects;
create policy "GoGol banner delete own folder" on storage.objects
for delete to authenticated
using (
  bucket_id = 'madal-banners'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Comments are readable only when their post is visible, and users may add
-- or remove only their own comments under the existing RLS policies.
grant select on table public.media_comments to anon, authenticated;
grant insert, delete on table public.media_comments to authenticated;

commit;
