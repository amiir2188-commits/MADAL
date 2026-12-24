-- Secure edit RPCs and per-user starred-message state.
create table if not exists public.madal_starred_messages (
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.madal_messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id,message_id)
);
create table if not exists public.madal_starred_group_messages (
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.madal_chat_group_messages(id) on delete cascade,
  group_id uuid not null references public.madal_chat_groups(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id,message_id)
);
alter table public.madal_starred_messages enable row level security;
alter table public.madal_starred_group_messages enable row level security;
drop policy if exists "Nugaal users manage own starred messages" on public.madal_starred_messages;
create policy "Nugaal users manage own starred messages" on public.madal_starred_messages
  for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
drop policy if exists "Nugaal users manage own starred group messages" on public.madal_starred_group_messages;
create policy "Nugaal users manage own starred group messages" on public.madal_starred_group_messages
  for all to authenticated using (user_id=auth.uid() and public.madal_is_chat_group_member(group_id))
  with check (user_id=auth.uid() and public.madal_is_chat_group_member(group_id));

create or replace function public.madal_edit_direct_message(p_message_id uuid,p_body text)
returns boolean
language plpgsql
security definer
set search_path=public,pg_temp
as $$
begin
  if auth.uid() is null or p_body is null or length(btrim(p_body))=0 or length(p_body)>5000 then
    raise exception 'Invalid message edit';
  end if;
  update public.madal_messages
     set body=p_body, edited_at=now()
   where id=p_message_id and sender_id=auth.uid()
     and one_time_id is null and deleted_for_everyone_at is null;
  return found;
end;
$$;
revoke all on function public.madal_edit_direct_message(uuid,text) from public;
grant execute on function public.madal_edit_direct_message(uuid,text) to authenticated;

create or replace function public.madal_edit_group_message(p_message_id uuid,p_body text)
returns boolean
language plpgsql
security definer
set search_path=public,pg_temp
as $$
begin
  if auth.uid() is null or p_body is null or length(btrim(p_body))=0 or length(p_body)>5000 then
    raise exception 'Invalid message edit';
  end if;
  update public.madal_chat_group_messages m
     set body=p_body, edited_at=now()
   where m.id=p_message_id and m.sender_id=auth.uid()
     and public.madal_is_chat_group_member(m.group_id)
     and m.one_time_id is null and m.deleted_for_everyone_at is null;
  return found;
end;
$$;
revoke all on function public.madal_edit_group_message(uuid,text) from public;
grant execute on function public.madal_edit_group_message(uuid,text) to authenticated;

create index if not exists madal_starred_messages_user_idx on public.madal_starred_messages(user_id,created_at desc);
create index if not exists madal_starred_group_messages_user_idx on public.madal_starred_group_messages(user_id,created_at desc);
