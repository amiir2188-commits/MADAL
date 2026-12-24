-- Private one-to-one audio/video call signalling.
-- Media travels through LiveKit; this table contains call state only.
begin;

create table if not exists public.madal_direct_calls (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null references auth.users(id) on delete cascade,
  callee_id uuid not null references auth.users(id) on delete cascade,
  room_name text not null unique,
  call_type text not null check (call_type in ('audio','video')),
  status text not null default 'ringing' check (status in ('ringing','accepted','ended','missed')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  ended_at timestamptz,
  constraint madal_direct_calls_distinct_users check (caller_id<>callee_id)
);
create index if not exists madal_direct_calls_callee_recent_idx
  on public.madal_direct_calls(callee_id,created_at desc);
create index if not exists madal_direct_calls_caller_recent_idx
  on public.madal_direct_calls(caller_id,created_at desc);

alter table public.madal_direct_calls enable row level security;
revoke all on public.madal_direct_calls from anon,authenticated;
grant select on public.madal_direct_calls to authenticated;

drop policy if exists "Nugaal call participants read calls" on public.madal_direct_calls;
create policy "Nugaal call participants read calls"
on public.madal_direct_calls for select to authenticated
using (auth.uid()=caller_id or auth.uid()=callee_id);

create or replace function public.madal_create_direct_call(p_callee_id uuid,p_call_type text)
returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare
  v_caller uuid:=auth.uid();
  v_id uuid;
begin
  if v_caller is null then raise exception 'Sign in is required'; end if;
  if p_callee_id is null or p_callee_id=v_caller then raise exception 'Invalid call recipient'; end if;
  if p_call_type not in ('audio','video') then raise exception 'Invalid call type'; end if;
  if not exists(select 1 from public.madal_profiles where id=p_callee_id) then raise exception 'Recipient not found'; end if;
  insert into public.madal_direct_calls(caller_id,callee_id,room_name,call_type,status)
  values(v_caller,p_callee_id,'nugaal-call-'||replace(gen_random_uuid()::text,'-',''),p_call_type,'ringing')
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.madal_update_direct_call(p_call_id uuid,p_status text)
returns void
language plpgsql
security definer
set search_path=public
as $$
declare v_call public.madal_direct_calls%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  select * into v_call from public.madal_direct_calls where id=p_call_id for update;
  if not found or (auth.uid()<>v_call.caller_id and auth.uid()<>v_call.callee_id) then
    raise exception 'Call not found';
  end if;
  if p_status='accepted' then
    if auth.uid()<>v_call.callee_id or v_call.status<>'ringing' then raise exception 'Call cannot be accepted'; end if;
    update public.madal_direct_calls set status='accepted',accepted_at=now() where id=p_call_id;
  elsif p_status='ended' then
    if v_call.status not in ('ringing','accepted') then return; end if;
    update public.madal_direct_calls set status='ended',ended_at=now() where id=p_call_id;
  elsif p_status='missed' then
    if auth.uid()<>v_call.callee_id or v_call.status<>'ringing' then raise exception 'Call cannot be declined'; end if;
    update public.madal_direct_calls set status='missed',ended_at=now() where id=p_call_id;
  else
    raise exception 'Invalid call status';
  end if;
end;
$$;

revoke all on function public.madal_create_direct_call(uuid,text) from public;
revoke all on function public.madal_update_direct_call(uuid,text) from public;
grant execute on function public.madal_create_direct_call(uuid,text) to authenticated;
grant execute on function public.madal_update_direct_call(uuid,text) to authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='madal_direct_calls') then
    alter publication supabase_realtime add table public.madal_direct_calls;
  end if;
end;
$$;

commit;
