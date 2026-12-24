drop policy if exists "Nugaal chat files readable by participants" on storage.objects;
create policy "Nugaal chat files readable by participants"
on storage.objects for select to authenticated
using (
  bucket_id='madal-chat-files'
  and (
    exists (
      select 1 from public.madal_messages m
      where m.media_path=objects.name
        and (auth.uid()=m.sender_id or auth.uid()=m.recipient_id)
        and m.deleted_for_everyone_at is null
    )
    or exists (
      select 1 from public.madal_chat_group_messages m
      where m.media_path=objects.name
        and public.madal_is_chat_group_member(m.group_id)
        and m.deleted_for_everyone_at is null
    )
    or public.madal_can_read_one_time_media(name)
  )
);

drop policy if exists "Nugaal group attachments readable by members" on storage.objects;
create policy "Nugaal group attachments readable by members"
on storage.objects for select to authenticated
using (
  bucket_id='madal-chat-files'
  and exists (
    select 1 from public.madal_chat_group_messages m
    where m.media_path=objects.name
      and public.madal_is_chat_group_member(m.group_id)
      and m.deleted_for_everyone_at is null
  )
);

drop policy if exists "Nugaal voice notes readable by participants" on storage.objects;
create policy "Nugaal voice notes readable by participants"
on storage.objects for select to authenticated
using (
  bucket_id='madal-voice-notes'
  and (
    exists (
      select 1 from public.madal_messages m
      where m.media_path=objects.name
        and (auth.uid()=m.sender_id or auth.uid()=m.recipient_id)
        and m.deleted_for_everyone_at is null
    )
    or exists (
      select 1 from public.madal_chat_group_messages m
      where m.media_path=objects.name
        and public.madal_is_chat_group_member(m.group_id)
        and m.deleted_for_everyone_at is null
    )
    or public.madal_can_read_one_time_media(name)
  )
);
