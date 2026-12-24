create or replace function public.madal_set_direct_message_expiry()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare v_seconds integer;
begin
  if new.one_time_id is null and new.expires_at is null then
    select min(p.disappearing_seconds) into v_seconds
    from public.madal_chat_preferences p
    where p.chat_type='direct' and p.disappearing_seconds>0
      and ((p.user_id=new.sender_id and p.chat_id=new.recipient_id)
        or (p.user_id=new.recipient_id and p.chat_id=new.sender_id));
    if coalesce(v_seconds,0)>0 then new.expires_at:=now()+make_interval(secs=>v_seconds); end if;
  end if;
  return new;
end;
$$;

create or replace function public.madal_set_group_message_expiry()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare v_seconds integer;
begin
  if new.one_time_id is null and new.expires_at is null then
    select min(p.disappearing_seconds) into v_seconds
    from public.madal_chat_preferences p
    where p.chat_type='group' and p.chat_id=new.group_id and p.disappearing_seconds>0
      and exists(select 1 from public.madal_chat_group_members gm where gm.group_id=new.group_id and gm.user_id=p.user_id);
    if coalesce(v_seconds,0)>0 then new.expires_at:=now()+make_interval(secs=>v_seconds); end if;
  end if;
  return new;
end;
$$;
