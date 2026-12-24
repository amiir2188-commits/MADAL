alter table public.madal_messages add column if not exists delivered_at timestamptz;
create or replace function public.madal_guard_direct_message_update()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
  if (select auth.uid())=old.sender_id then
    if new.id is distinct from old.id or new.sender_id is distinct from old.sender_id
      or new.recipient_id is distinct from old.recipient_id or new.created_at is distinct from old.created_at
      or new.media_path is distinct from old.media_path or new.media_mime_type is distinct from old.media_mime_type
      or new.one_time_id is distinct from old.one_time_id or new.reply_to_id is distinct from old.reply_to_id
      or new.forwarded_from_id is distinct from old.forwarded_from_id or new.expires_at is distinct from old.expires_at
      or new.read_at is distinct from old.read_at or new.delivered_at is distinct from old.delivered_at then
      raise exception 'Only message body or delete-for-everyone status may be changed';
    end if;
  elsif (select auth.uid())=old.recipient_id then
    if new.id is distinct from old.id or new.sender_id is distinct from old.sender_id
      or new.recipient_id is distinct from old.recipient_id or new.body is distinct from old.body
      or new.created_at is distinct from old.created_at or new.media_path is distinct from old.media_path
      or new.media_mime_type is distinct from old.media_mime_type or new.one_time_id is distinct from old.one_time_id
      or new.reply_to_id is distinct from old.reply_to_id or new.forwarded_from_id is distinct from old.forwarded_from_id
      or new.expires_at is distinct from old.expires_at or new.edited_at is distinct from old.edited_at
      or new.deleted_for_everyone_at is distinct from old.deleted_for_everyone_at
      or (old.delivered_at is not null and new.delivered_at is distinct from old.delivered_at)
      or (old.read_at is not null and new.read_at is distinct from old.read_at)
      or (new.delivered_at is null and new.read_at is null) then
      raise exception 'Recipients may only mark a message delivered or read';
    end if;
  else raise exception 'Not a message participant';
  end if;
  return new;
end;
$$;
create table if not exists public.madal_group_typing_status (
  group_id uuid not null references public.madal_chat_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key(group_id,user_id)
);
alter table public.madal_group_typing_status enable row level security;
grant select,insert,update,delete on public.madal_group_typing_status to authenticated;
drop policy if exists "Nugaal group members read typing status" on public.madal_group_typing_status;
create policy "Nugaal group members read typing status" on public.madal_group_typing_status for select to authenticated
using(public.madal_is_chat_group_member(group_id));
drop policy if exists "Nugaal members publish own group typing" on public.madal_group_typing_status;
create policy "Nugaal members publish own group typing" on public.madal_group_typing_status for insert to authenticated
with check(user_id=(select auth.uid()) and public.madal_is_chat_group_member(group_id));
drop policy if exists "Nugaal members update own group typing" on public.madal_group_typing_status;
create policy "Nugaal members update own group typing" on public.madal_group_typing_status for update to authenticated
using(user_id=(select auth.uid()) and public.madal_is_chat_group_member(group_id))
with check(user_id=(select auth.uid()) and public.madal_is_chat_group_member(group_id));
drop policy if exists "Nugaal members delete own group typing" on public.madal_group_typing_status;
create policy "Nugaal members delete own group typing" on public.madal_group_typing_status for delete to authenticated
using(user_id=(select auth.uid()));
do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='madal_group_typing_status') then
    alter publication supabase_realtime add table public.madal_group_typing_status;
  end if;
end $$;
