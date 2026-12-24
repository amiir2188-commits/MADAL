alter table public.madal_notifications
  add column if not exists chat_type text,
  add column if not exists chat_id uuid;
do $$
begin
  if not exists(select 1 from pg_constraint where conname='madal_notifications_chat_type_check') then
    alter table public.madal_notifications add constraint madal_notifications_chat_type_check
      check (chat_type is null or chat_type in ('direct','group'));
  end if;
end $$;

create or replace function private.madal_notify_direct_message()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.sender_id is distinct from new.recipient_id
    and not exists (
      select 1 from public.madal_chat_preferences p
      where p.user_id=new.recipient_id and p.chat_type='direct'
        and p.chat_id=new.sender_id and p.muted_until>now()
    ) then
    insert into public.madal_notifications(user_id,actor_id,kind,message,chat_type,chat_id)
    values(new.recipient_id,new.sender_id,'message',left(coalesce(new.body,'New message'),180),'direct',new.sender_id);
  end if;
  return new;
end;
$$;

create or replace function private.madal_notify_group_message()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.madal_notifications(user_id,actor_id,kind,message,chat_type,chat_id)
  select gm.user_id,new.sender_id,'group_message',left(coalesce(new.body,'New group message'),180),'group',new.group_id
  from public.madal_chat_group_members gm
  where gm.group_id=new.group_id and gm.user_id<>new.sender_id
    and not exists (
      select 1 from public.madal_chat_preferences p
      where p.user_id=gm.user_id and p.chat_type='group'
        and p.chat_id=new.group_id and p.muted_until>now()
    );
  return new;
end;
$$;
create index if not exists madal_notifications_chat_lookup_idx
  on public.madal_notifications(user_id,chat_type,chat_id,created_at desc);
