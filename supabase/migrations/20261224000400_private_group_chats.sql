-- Private group chats for Nugaal Secondary Students.
-- Additive only. Direct messages, profiles and media are not modified.
begin;

create table if not exists public.madal_chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.madal_chat_group_members (
  group_id uuid not null references public.madal_chat_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id,user_id)
);
create index if not exists madal_chat_group_members_user_idx
  on public.madal_chat_group_members(user_id,joined_at desc);

create table if not exists public.madal_chat_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.madal_chat_groups(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists madal_chat_group_messages_recent_idx
  on public.madal_chat_group_messages(group_id,created_at desc);

alter table public.madal_chat_groups enable row level security;
alter table public.madal_chat_group_members enable row level security;
alter table public.madal_chat_group_messages enable row level security;

create or replace function public.madal_is_chat_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public
as $
  select exists (
    select 1 from public.madal_chat_group_members gm
    where gm.group_id=p_group_id and gm.user_id=auth.uid()
  );
$;
revoke all on function public.madal_is_chat_group_member(uuid) from public;
grant execute on function public.madal_is_chat_group_member(uuid) to authenticated;

drop policy if exists "Nugaal members read their groups" on public.madal_chat_groups;
create policy "Nugaal members read their groups"
on public.madal_chat_groups for select to authenticated
using (public.madal_is_chat_group_member(id));

drop policy if exists "Nugaal group members read member list" on public.madal_chat_group_members;
create policy "Nugaal group members read member list"
on public.madal_chat_group_members for select to authenticated
using (public.madal_is_chat_group_member(madal_chat_group_members.group_id));

drop policy if exists "Nugaal group members read messages" on public.madal_chat_group_messages;
create policy "Nugaal group members read messages"
on public.madal_chat_group_messages for select to authenticated
using (public.madal_is_chat_group_member(madal_chat_group_messages.group_id));

drop policy if exists "Nugaal group members send messages" on public.madal_chat_group_messages;
create policy "Nugaal group members send messages"
on public.madal_chat_group_messages for insert to authenticated
with check (
  sender_id=auth.uid()
  and public.madal_is_chat_group_member(madal_chat_group_messages.group_id)
);

revoke all on public.madal_chat_groups,public.madal_chat_group_members,public.madal_chat_group_messages from anon,authenticated;
grant select on public.madal_chat_groups,public.madal_chat_group_members,public.madal_chat_group_messages to authenticated;
grant insert on public.madal_chat_group_messages to authenticated;

create or replace function public.madal_create_chat_group(p_name text,p_member_ids uuid[] default '{}')
returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare
  v_user uuid:=auth.uid();
  v_group uuid;
  v_count integer;
begin
  if v_user is null then raise exception 'Sign in is required'; end if;
  if p_name is null or char_length(trim(p_name)) not between 2 and 60 then
    raise exception 'Group name must be 2 to 60 characters';
  end if;
  select count(distinct x) into v_count
  from unnest(coalesce(p_member_ids,'{}'::uuid[])) x
  where x is not null and x<>v_user;
  if v_count>99 then raise exception 'A group can have at most 100 members'; end if;
  insert into public.madal_chat_groups(name,created_by)
  values(trim(p_name),v_user) returning id into v_group;
  insert into public.madal_chat_group_members(group_id,user_id,role)
  values(v_group,v_user,'owner');
  insert into public.madal_chat_group_members(group_id,user_id,role)
  select v_group,x,'member'
  from (select distinct unnest(coalesce(p_member_ids,'{}'::uuid[])) x) q
  where x is not null and x<>v_user
  on conflict(group_id,user_id) do nothing;
  return v_group;
end;
$$;

create or replace function public.madal_add_chat_group_member(p_group_id uuid,p_member_id uuid)
returns void
language plpgsql
security definer
set search_path=public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if not exists (
    select 1 from public.madal_chat_group_members
    where group_id=p_group_id and user_id=auth.uid() and role in ('owner','admin')
  ) then raise exception 'Only group admins can add members'; end if;
  insert into public.madal_chat_group_members(group_id,user_id,role)
  values(p_group_id,p_member_id,'member')
  on conflict(group_id,user_id) do nothing;
end;
$$;

revoke all on function public.madal_create_chat_group(text,uuid[]) from public;
revoke all on function public.madal_add_chat_group_member(uuid,uuid) from public;
grant execute on function public.madal_create_chat_group(text,uuid[]) to authenticated;
grant execute on function public.madal_add_chat_group_member(uuid,uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname='supabase_realtime'
         and schemaname='public'
         and tablename='madal_chat_group_messages'
     ) then
    alter publication supabase_realtime add table public.madal_chat_group_messages;
  end if;
end;
$$;

commit;
