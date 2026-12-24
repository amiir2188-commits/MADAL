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

-- Keep voice recordings in their own private bucket. Do not change the
-- visibility of madal-media, which may contain existing public posts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'madal-voice-notes',
  'madal-voice-notes',
  false,
  26214400,
  array['audio/mpeg','audio/mp4','audio/wav','audio/ogg','audio/webm']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Nugaal voice notes readable by participants" on storage.objects;
create policy "Nugaal voice notes readable by participants"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'madal-voice-notes'
  and exists (
    select 1
    from public.madal_messages m
    where m.media_path = storage.objects.name
      and (auth.uid() = m.sender_id or auth.uid() = m.recipient_id)
  )
);

drop policy if exists "Nugaal users upload own voice notes" on storage.objects;
create policy "Nugaal users upload own voice notes"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'madal-voice-notes'
  and (storage.foldername(name))[1] = auth.uid()::text
  and (storage.foldername(name))[2] = 'messages'
);

drop policy if exists "Nugaal users delete own voice notes" on storage.objects;
create policy "Nugaal users delete own voice notes"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'madal-voice-notes'
  and (storage.foldername(name))[1] = auth.uid()::text
  and (storage.foldername(name))[2] = 'messages'
);

commit;
