alter table public.madal_chat_preferences
  add column if not exists disappearing_seconds integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname='madal_chat_preferences_disappearing_seconds_check') then
    alter table public.madal_chat_preferences add constraint madal_chat_preferences_disappearing_seconds_check
      check (disappearing_seconds in (0,86400,604800,7776000));
  end if;
end $$;

drop policy if exists "Nugaal senders update own messages" on public.madal_messages;
create policy "Nugaal senders update own messages" on public.madal_messages for update to authenticated
  using (sender_id=(select auth.uid())) with check (sender_id=(select auth.uid()));
drop policy if exists "Nugaal group senders update own messages" on public.madal_chat_group_messages;
create policy "Nugaal group senders update own messages" on public.madal_chat_group_messages for update to authenticated
  using (sender_id=(select auth.uid()) and public.madal_is_chat_group_member(group_id))
  with check (sender_id=(select auth.uid()) and public.madal_is_chat_group_member(group_id));
drop policy if exists "Nugaal group senders delete own messages" on public.madal_chat_group_messages;
create policy "Nugaal group senders delete own messages" on public.madal_chat_group_messages for delete to authenticated
  using (sender_id=(select auth.uid()) and public.madal_is_chat_group_member(group_id));

create or replace function public.madal_guard_direct_message_update()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
  if (select auth.uid()) = old.sender_id then
    if new.id is distinct from old.id or new.sender_id is distinct from old.sender_id
      or new.recipient_id is distinct from old.recipient_id or new.created_at is distinct from old.created_at
      or new.media_path is distinct from old.media_path or new.media_mime_type is distinct from old.media_mime_type
      or new.one_time_id is distinct from old.one_time_id or new.reply_to_id is distinct from old.reply_to_id
      or new.forwarded_from_id is distinct from old.forwarded_from_id or new.expires_at is distinct from old.expires_at
      or new.read_at is distinct from old.read_at or new.delivered_at is distinct from old.delivered_at then
      raise exception 'Only message body or delete-for-everyone status may be changed';
    end if;
  elsif (select auth.uid()) = old.recipient_id then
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
drop trigger if exists madal_guard_direct_message_update on public.madal_messages;
create trigger madal_guard_direct_message_update before update on public.madal_messages
for each row execute function public.madal_guard_direct_message_update();

create or replace function public.madal_guard_group_message_update()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
  if (select auth.uid()) is distinct from old.sender_id then raise exception 'Only the sender may update this group message'; end if;
  if new.id is distinct from old.id or new.group_id is distinct from old.group_id
    or new.sender_id is distinct from old.sender_id or new.created_at is distinct from old.created_at
    or new.media_path is distinct from old.media_path or new.media_mime_type is distinct from old.media_mime_type
    or new.one_time_id is distinct from old.one_time_id or new.reply_to_id is distinct from old.reply_to_id
    or new.forwarded_from_id is distinct from old.forwarded_from_id or new.expires_at is distinct from old.expires_at then
    raise exception 'Only message body or delete-for-everyone status may be changed';
  end if;
  return new;
end;
$$;
drop trigger if exists madal_guard_group_message_update on public.madal_chat_group_messages;
create trigger madal_guard_group_message_update before update on public.madal_chat_group_messages
for each row execute function public.madal_guard_group_message_update();

create or replace function public.madal_edit_direct_message(p_message_id uuid,p_body text)
returns boolean language plpgsql security invoker set search_path=''
as $$
begin
  if (select auth.uid()) is null or p_body is null or length(btrim(p_body))=0 or length(p_body)>5000 then raise exception 'Invalid message edit'; end if;
  update public.madal_messages set body=p_body,edited_at=now()
   where id=p_message_id and sender_id=(select auth.uid()) and one_time_id is null and deleted_for_everyone_at is null;
  return found;
end;
$$;
revoke all on function public.madal_edit_direct_message(uuid,text) from public;
grant execute on function public.madal_edit_direct_message(uuid,text) to authenticated;

create or replace function public.madal_edit_group_message(p_message_id uuid,p_body text)
returns boolean language plpgsql security invoker set search_path=''
as $$
begin
  if (select auth.uid()) is null or p_body is null or length(btrim(p_body))=0 or length(p_body)>5000 then raise exception 'Invalid message edit'; end if;
  update public.madal_chat_group_messages m set body=p_body,edited_at=now()
   where m.id=p_message_id and m.sender_id=(select auth.uid()) and public.madal_is_chat_group_member(m.group_id)
     and m.one_time_id is null and m.deleted_for_everyone_at is null;
  return found;
end;
$$;
revoke all on function public.madal_edit_group_message(uuid,text) from public;
grant execute on function public.madal_edit_group_message(uuid,text) to authenticated;

create or replace function public.madal_set_direct_message_expiry()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare v_seconds integer;
begin
  if new.one_time_id is null and new.expires_at is null then
    select p.disappearing_seconds into v_seconds from public.madal_chat_preferences p
    where p.user_id=new.sender_id and p.chat_type='direct' and p.chat_id=new.recipient_id;
    if coalesce(v_seconds,0)>0 then new.expires_at:=now()+make_interval(secs=>v_seconds); end if;
  end if;
  return new;
end;
$$;
drop trigger if exists madal_set_direct_message_expiry on public.madal_messages;
create trigger madal_set_direct_message_expiry before insert on public.madal_messages
for each row execute function public.madal_set_direct_message_expiry();

create or replace function public.madal_set_group_message_expiry()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare v_seconds integer;
begin
  if new.one_time_id is null and new.expires_at is null then
    select p.disappearing_seconds into v_seconds from public.madal_chat_preferences p
    where p.user_id=new.sender_id and p.chat_type='group' and p.chat_id=new.group_id;
    if coalesce(v_seconds,0)>0 then new.expires_at:=now()+make_interval(secs=>v_seconds); end if;
  end if;
  return new;
end;
$$;
drop trigger if exists madal_set_group_message_expiry on public.madal_chat_group_messages;
create trigger madal_set_group_message_expiry before insert on public.madal_chat_group_messages
for each row execute function public.madal_set_group_message_expiry();

create schema if not exists private;
revoke all on schema private from public,anon,authenticated;
create or replace function private.madal_notify_direct_message()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.sender_id is distinct from new.recipient_id then
    insert into public.madal_notifications(user_id,actor_id,kind,message)
    values(new.recipient_id,new.sender_id,'message',left(coalesce(new.body,'New message'),180));
  end if;
  return new;
end;
$$;
revoke all on function private.madal_notify_direct_message() from public,anon,authenticated;
drop trigger if exists madal_notify_direct_message on public.madal_messages;
create trigger madal_notify_direct_message after insert on public.madal_messages
for each row when (new.one_time_id is null) execute function private.madal_notify_direct_message();

create or replace function private.madal_notify_group_message()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.madal_notifications(user_id,actor_id,kind,message)
  select gm.user_id,new.sender_id,'group_message',left(coalesce(new.body,'New group message'),180)
  from public.madal_chat_group_members gm where gm.group_id=new.group_id and gm.user_id<>new.sender_id;
  return new;
end;
$$;
revoke all on function private.madal_notify_group_message() from public,anon,authenticated;
drop trigger if exists madal_notify_group_message on public.madal_chat_group_messages;
create trigger madal_notify_group_message after insert on public.madal_chat_group_messages
for each row execute function private.madal_notify_group_message();

create table if not exists public.madal_typing_status (
  user_id uuid not null references auth.users(id) on delete cascade,
  peer_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key(user_id,peer_id),check(user_id<>peer_id)
);
alter table public.madal_typing_status enable row level security;
grant select,insert,update,delete on public.madal_typing_status to authenticated;
drop policy if exists "Nugaal chat participants read typing status" on public.madal_typing_status;
create policy "Nugaal chat participants read typing status" on public.madal_typing_status for select to authenticated
using ((select auth.uid()) in (user_id,peer_id) and exists(select 1 from public.madal_messages m
where (m.sender_id=user_id and m.recipient_id=peer_id) or (m.sender_id=peer_id and m.recipient_id=user_id)));
drop policy if exists "Nugaal users publish own typing status" on public.madal_typing_status;
create policy "Nugaal users publish own typing status" on public.madal_typing_status for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.madal_messages m
where (m.sender_id=user_id and m.recipient_id=peer_id) or (m.sender_id=peer_id and m.recipient_id=user_id)));
drop policy if exists "Nugaal users update own typing status" on public.madal_typing_status;
create policy "Nugaal users update own typing status" on public.madal_typing_status for update to authenticated
using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists "Nugaal users delete own typing status" on public.madal_typing_status;
create policy "Nugaal users delete own typing status" on public.madal_typing_status for delete to authenticated
using (user_id=(select auth.uid()));
do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='madal_typing_status') then
    alter publication supabase_realtime add table public.madal_typing_status;
  end if;
end $$;
create index if not exists madal_typing_status_peer_updated_idx on public.madal_typing_status(peer_id,updated_at desc);
create index if not exists madal_direct_messages_expiry_idx on public.madal_messages(expires_at) where expires_at is not null;
create index if not exists madal_group_messages_expiry_idx on public.madal_chat_group_messages(expires_at) where expires_at is not null;
