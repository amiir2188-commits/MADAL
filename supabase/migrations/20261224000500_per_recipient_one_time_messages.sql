-- Per-recipient one-time chat messages. Payloads stay outside exposed schemas.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.one_time_messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid references auth.users(id) on delete cascade,
 group_id uuid references public.madal_chat_groups(id) on delete cascade,
 body text not null default '', media_path text, media_mime_type text,
 created_at timestamptz not null default now(),
 constraint one_time_target_check check ((recipient_id is not null and group_id is null) or (recipient_id is null and group_id is not null))
);
create table if not exists private.one_time_message_recipients (
 message_id uuid not null references private.one_time_messages(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 opened_at timestamptz, primary key(message_id,user_id)
);
alter table private.one_time_messages enable row level security;
alter table private.one_time_message_recipients enable row level security;
revoke all on private.one_time_messages, private.one_time_message_recipients from public, anon, authenticated;
alter table public.madal_messages add column if not exists one_time_id uuid;
alter table public.madal_chat_group_messages add column if not exists one_time_id uuid;
create unique index if not exists madal_messages_one_time_id_idx on public.madal_messages(one_time_id) where one_time_id is not null;
create unique index if not exists madal_group_messages_one_time_id_idx on public.madal_chat_group_messages(one_time_id) where one_time_id is not null;
create or replace function public.madal_send_one_time_message(p_recipient_id uuid default null,p_group_id uuid default null,p_body text default '',p_media_path text default null,p_media_mime_type text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_sender uuid:=auth.uid(); v_id uuid;
begin
 if v_sender is null then raise exception 'Authentication required'; end if;
 if (p_recipient_id is null)=(p_group_id is null) then raise exception 'Choose exactly one recipient or group'; end if;
 if length(coalesce(p_body,''))>4000 then raise exception 'Message too long'; end if;
 if p_recipient_id is not null then
  if p_recipient_id=v_sender or not exists(select 1 from public.madal_profiles where id=p_recipient_id) then raise exception 'Recipient not found'; end if;
  if exists(select 1 from public.madal_blocks where (blocker_id=v_sender and blocked_id=p_recipient_id) or (blocker_id=p_recipient_id and blocked_id=v_sender)) then raise exception 'Messaging is unavailable'; end if;
 else
  if not exists(select 1 from public.madal_chat_group_members where group_id=p_group_id and user_id=v_sender) then raise exception 'You are not a group member'; end if;
 end if;
 insert into private.one_time_messages(sender_id,recipient_id,group_id,body,media_path,media_mime_type)
 values(v_sender,p_recipient_id,p_group_id,coalesce(p_body,''),p_media_path,p_media_mime_type) returning id into v_id;
 if p_recipient_id is not null then
  insert into private.one_time_message_recipients(message_id,user_id) values(v_id,p_recipient_id);
  insert into public.madal_messages(sender_id,recipient_id,body,one_time_id) values(v_sender,p_recipient_id,'👁️ Fariin hal mar ah',v_id);
 else
  insert into private.one_time_message_recipients(message_id,user_id)
   select v_id,user_id from public.madal_chat_group_members where group_id=p_group_id and user_id<>v_sender;
  if not exists(select 1 from private.one_time_message_recipients where message_id=v_id) then raise exception 'Group has no other members'; end if;
  insert into public.madal_chat_group_messages(group_id,sender_id,body,one_time_id) values(p_group_id,v_sender,'👁️ Fariin hal mar ah',v_id);
 end if;
 return v_id;
end; $$;
create or replace function public.madal_open_one_time_message(p_message_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_opened uuid; v_payload private.one_time_messages%rowtype;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 update private.one_time_message_recipients set opened_at=now()
 where message_id=p_message_id and user_id=v_user and opened_at is null returning message_id into v_opened;
 if v_opened is null then raise exception 'Fariintan hore ayaa loo furay ama adiga kuma socoto'; end if;
 select * into v_payload from private.one_time_messages where id=v_opened;
 return jsonb_build_object('body',v_payload.body,'media_path',v_payload.media_path,'media_mime_type',v_payload.media_mime_type,'opened_at',now());
end; $$;
revoke all on function public.madal_send_one_time_message(uuid,uuid,text,text,text) from public,anon;
revoke all on function public.madal_open_one_time_message(uuid) from public,anon;
grant execute on function public.madal_send_one_time_message(uuid,uuid,text,text,text) to authenticated;
grant execute on function public.madal_open_one_time_message(uuid) to authenticated;
