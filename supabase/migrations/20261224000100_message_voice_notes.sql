-- Nugaal Secondary Students private voice notes for direct messages.
-- Additive only: existing message rows and storage objects are preserved.
begin;

alter table public.madal_messages
  add column if not exists media_path text,
  add column if not exists media_mime_type text;

alter table public.madal_messages
  drop constraint if exists madal_messages_voice_media_check;
alter table public.madal_messages
  add constraint madal_messages_voice_media_check
  check (
    (media_path is null and media_mime_type is null)
    or (
      media_path is not null
      and media_path like (sender_id::text || '/messages/%')
      and media_mime_type in ('audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav')
    )
  );

update storage.buckets
set allowed_mime_types = array[
  'video/mp4','video/webm','video/quicktime',
  'image/jpeg','image/png','image/webp','image/gif',
  'audio/mpeg','audio/mp4','audio/wav','audio/ogg','audio/webm'
]
where id = 'madal-media';

drop policy if exists "Nugaal message audio readable by participants" on storage.objects;
create policy "Nugaal message audio readable by participants"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'madal-media'
  and exists (
    select 1
    from public.madal_messages m
    where m.media_path = storage.objects.name
      and (auth.uid() = m.sender_id or auth.uid() = m.recipient_id)
  )
);

commit;
