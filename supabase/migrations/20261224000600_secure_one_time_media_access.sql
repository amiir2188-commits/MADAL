-- Allow a recipient to create a short-lived signed URL only after their one-time view is consumed.
create or replace function public.madal_can_read_one_time_media(p_object_name text)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(
  select 1 from private.one_time_messages m
  join private.one_time_message_recipients r on r.message_id=m.id
  where m.media_path=p_object_name and r.user_id=auth.uid() and r.opened_at is not null
 );
$$;
revoke all on function public.madal_can_read_one_time_media(text) from public,anon;
grant execute on function public.madal_can_read_one_time_media(text) to authenticated;

drop policy if exists "Nugaal chat files readable by participants" on storage.objects;
create policy "Nugaal chat files readable by participants" on storage.objects for select to authenticated
using (bucket_id='madal-chat-files' and (
 exists(select 1 from public.madal_messages m where m.media_path=objects.name and (auth.uid()=m.sender_id or auth.uid()=m.recipient_id))
 or exists(select 1 from public.madal_chat_group_messages m where m.media_path=objects.name and public.madal_is_chat_group_member(m.group_id))
 or public.madal_can_read_one_time_media(objects.name)
));

drop policy if exists "Nugaal voice notes readable by participants" on storage.objects;
create policy "Nugaal voice notes readable by participants" on storage.objects for select to authenticated
using (bucket_id='madal-voice-notes' and (
 exists(select 1 from public.madal_messages m where m.media_path=objects.name and (auth.uid()=m.sender_id or auth.uid()=m.recipient_id))
 or exists(select 1 from public.madal_chat_group_messages m where m.media_path=objects.name and public.madal_is_chat_group_member(m.group_id))
 or public.madal_can_read_one_time_media(objects.name)
));
