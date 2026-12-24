-- Group audio/video calls using the same private LiveKit transport.
begin;

create table if not exists public.madal_chat_group_calls (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.madal_chat_groups(id) on delete cascade,
  caller_id uuid not null references auth.users(id) on delete cascade,
  room_name text not null unique,
  call_type text not null check (call_type in ('audio','video')),
  status text not null default 'ringing' check (status in ('ringing','active','ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists madal_chat_group_calls_group_recent_idx
  on public.madal_chat_group_calls(group_id,created_at desc);
create unique index if not exists madal_chat_group_calls_one_active_per_group_idx
  on public.madal_chat_group_calls(group_id) where status in ('ringing','active');
alter table public.madal_chat_group_calls enable row level security;
revoke all on public.madal_chat_group_calls from anon,authenticated;
grant select on public.madal_chat_group_calls to authenticated;

drop policy if exists "Nugaal group members read group calls" on public.madal_chat_group_calls;
create policy "Nugaal group members read group calls"
on public.madal_chat_group_calls for select to authenticated
using (public.madal_is_chat_group_member(group_id));

create or replace function public.madal_start_group_call(p_group_id uuid,p_call_type text)
returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if p_call_type not in ('audio','video') then raise exception 'Invalid call type'; end if;
  if not public.madal_is_chat_group_member(p_group_id) then raise exception 'You are not a member of this group'; end if;
  if exists(select 1 from public.madal_chat_group_calls where group_id=p_group_id and status in ('ringing','active')) then
    raise exception 'Kooxdu hore ayay wicitaan ugu jirtaa';
  end if;
  insert into public.madal_chat_group_calls(group_id,caller_id,room_name,call_type,status)
  values(p_group_id,auth.uid(),'nugaal-group-call-'||replace(gen_random_uuid()::text,'-',''),p_call_type,'ringing')
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.madal_update_group_call(p_call_id uuid,p_status text)
returns void
language plpgsql
security definer
set search_path=public
as $$
declare v_call public.madal_chat_group_calls%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  select * into v_call from public.madal_chat_group_calls where id=p_call_id for update;
  if not found or not public.madal_is_chat_group_member(v_call.group_id) then raise exception 'Call not found'; end if;
  if p_status='active' then
    if v_call.status not in ('ringing','active') then raise exception 'Call has ended'; end if;
    update public.madal_chat_group_calls set status='active' where id=p_call_id;
  elsif p_status='ended' then
    if auth.uid()<>v_call.caller_id and not exists(
      select 1 from public.madal_chat_group_members
      where group_id=v_call.group_id and user_id=auth.uid() and role in ('owner','admin')
    ) then raise exception 'Only the caller or a group admin can end the call'; end if;
    update public.madal_chat_group_calls set status='ended',ended_at=now() where id=p_call_id;
  else raise exception 'Invalid call status';
  end if;
end;
$$;

revoke all on function public.madal_start_group_call(uuid,text) from public;
revoke all on function public.madal_update_group_call(uuid,text) from public;
grant execute on function public.madal_start_group_call(uuid,text) to authenticated;
grant execute on function public.madal_update_group_call(uuid,text) to authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='madal_chat_group_calls') then
    alter publication supabase_realtime add table public.madal_chat_group_calls;
  end if;
end;
$$;

commit;
