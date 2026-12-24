-- Private chat attachments for Nugaal Secondary Students.
-- Additive migration: preserves all existing messages and voice notes.
begin;

alter table public.madal_messages
  drop constraint if exists madal_messages_voice_media_check;
alter table public.madal_messages
  add constraint madal_messages_chat_media_check
  check (
    (media_path is null and media_mime_type is null)
    or (
      media_path is not null
      and media_path like (sender_id::text || '/messages/%')
      and media_mime_type in (
        'image/jpeg','image/png','image/webp','image/gif',
        'video/mp4','video/webm','video/quicktime',
        'application/pdf','text/plain','text/csv',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      )
    )
  );

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'madal-chat-files','madal-chat-files',false,262144000,
  array[
    'image/jpeg','image/png','image/webp','image/gif',
    'video/mp4','video/webm','video/quicktime',
    'application/pdf','text/plain','text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update
set public=false,file_size_limit=excluded.file_size_limit,
    allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "Nugaal chat files readable by participants" on storage.objects;
create policy "Nugaal chat files readable by participants"
on storage.objects for select to authenticated
using (
  bucket_id='madal-chat-files'
  and exists (
    select 1 from public.madal_messages m
    where m.media_path=storage.objects.name
      and (auth.uid()=m.sender_id or auth.uid()=m.recipient_id)
  )
);

drop policy if exists "Nugaal users upload own chat files" on storage.objects;
create policy "Nugaal users upload own chat files"
on storage.objects for insert to authenticated
with check (
  bucket_id='madal-chat-files'
  and (storage.foldername(name))[1]=auth.uid()::text
  and (storage.foldername(name))[2]='messages'
);

drop policy if exists "Nugaal users delete own chat files" on storage.objects;
create policy "Nugaal users delete own chat files"
on storage.objects for delete to authenticated
using (
  bucket_id='madal-chat-files'
  and (storage.foldername(name))[1]=auth.uid()::text
  and (storage.foldername(name))[2]='messages'
);

commit;
