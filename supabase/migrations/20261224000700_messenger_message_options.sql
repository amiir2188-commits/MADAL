-- Additive messenger metadata and per-user chat preferences.
-- Existing messages and account records are preserved.
alter table public.madal_messages
  add column if not exists edited_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists reply_to_id uuid,
  add column if not exists forwarded_from_id uuid,
  add column if not exists deleted_for_everyone_at timestamptz;

alter table public.madal_chat_group_messages
  add column if not exists edited_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists reply_to_id uuid,
  add column if not exists forwarded_from_id uuid,
  add column if not exists deleted_for_everyone_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='madal_messages_reply_to_fkey') then
    alter table public.madal_messages add constraint madal_messages_reply_to_fkey
      foreign key (reply_to_id) references public.madal_messages(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname='madal_messages_forwarded_from_fkey') then
    alter table public.madal_messages add constraint madal_messages_forwarded_from_fkey
      foreign key (forwarded_from_id) references public.madal_messages(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname='madal_group_messages_reply_to_fkey') then
    alter table public.madal_chat_group_messages add constraint madal_group_messages_reply_to_fkey
      foreign key (reply_to_id) references public.madal_chat_group_messages(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname='madal_group_messages_forwarded_from_fkey') then
    alter table public.madal_chat_group_messages add constraint madal_group_messages_forwarded_from_fkey
      foreign key (forwarded_from_id) references public.madal_chat_group_messages(id) on delete set null;
  end if;
end $$;

create table if not exists public.madal_chat_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  chat_type text not null check (chat_type in ('direct','group')),
  chat_id uuid not null,
  archived_at timestamptz,
  pinned_at timestamptz,
  muted_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, chat_type, chat_id)
);
alter table public.madal_chat_preferences enable row level security;
drop policy if exists "Nugaal users manage own chat preferences" on public.madal_chat_preferences;
create policy "Nugaal users manage own chat preferences"
  on public.madal_chat_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.madal_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.madal_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);
alter table public.madal_message_reactions enable row level security;
drop policy if exists "Nugaal direct participants read reactions" on public.madal_message_reactions;
create policy "Nugaal direct participants read reactions"
  on public.madal_message_reactions for select to authenticated
  using (exists (select 1 from public.madal_messages m where m.id=message_id and auth.uid() in (m.sender_id,m.recipient_id)));
drop policy if exists "Nugaal direct participants add own reactions" on public.madal_message_reactions;
create policy "Nugaal direct participants add own reactions"
  on public.madal_message_reactions for insert to authenticated
  with check (user_id=auth.uid() and exists (select 1 from public.madal_messages m where m.id=message_id and auth.uid() in (m.sender_id,m.recipient_id)));
drop policy if exists "Nugaal users remove own reactions" on public.madal_message_reactions;
create policy "Nugaal users remove own reactions"
  on public.madal_message_reactions for delete to authenticated using (user_id=auth.uid());

create table if not exists public.madal_group_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.madal_chat_group_messages(id) on delete cascade,
  group_id uuid not null references public.madal_chat_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);
alter table public.madal_group_message_reactions enable row level security;
drop policy if exists "Nugaal group members read reactions" on public.madal_group_message_reactions;
create policy "Nugaal group members read reactions"
  on public.madal_group_message_reactions for select to authenticated
  using (public.madal_is_chat_group_member(group_id));
drop policy if exists "Nugaal members add own group reactions" on public.madal_group_message_reactions;
create policy "Nugaal members add own group reactions"
  on public.madal_group_message_reactions for insert to authenticated
  with check (user_id=auth.uid()
    and public.madal_is_chat_group_member(public.madal_group_message_reactions.group_id)
    and exists (
      select 1 from public.madal_chat_group_messages m
      where m.id=public.madal_group_message_reactions.message_id
        and m.group_id=public.madal_group_message_reactions.group_id
    ));
drop policy if exists "Nugaal users remove own group reactions" on public.madal_group_message_reactions;
create policy "Nugaal users remove own group reactions"
  on public.madal_group_message_reactions for delete to authenticated using (user_id=auth.uid());

create table if not exists public.madal_group_message_receipts (
  message_id uuid not null references public.madal_chat_group_messages(id) on delete cascade,
  group_id uuid not null references public.madal_chat_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  delivered_at timestamptz,
  read_at timestamptz,
  primary key (message_id,user_id)
);
alter table public.madal_group_message_receipts enable row level security;
drop policy if exists "Nugaal group members read group receipts" on public.madal_group_message_receipts;
create policy "Nugaal group members read group receipts"
  on public.madal_group_message_receipts for select to authenticated
  using (public.madal_is_chat_group_member(group_id));
drop policy if exists "Nugaal users manage own group receipts" on public.madal_group_message_receipts;
create policy "Nugaal users manage own group receipts"
  on public.madal_group_message_receipts for insert to authenticated
  with check (user_id=auth.uid() and public.madal_is_chat_group_member(group_id));
drop policy if exists "Nugaal users update own group receipts" on public.madal_group_message_receipts;
create policy "Nugaal users update own group receipts"
  on public.madal_group_message_receipts for update to authenticated
  using (user_id=auth.uid() and public.madal_is_chat_group_member(group_id))
  with check (user_id=auth.uid() and public.madal_is_chat_group_member(group_id));

create index if not exists madal_chat_preferences_user_archive_idx
  on public.madal_chat_preferences(user_id, archived_at, pinned_at);
create index if not exists madal_message_reactions_message_idx
  on public.madal_message_reactions(message_id);
create index if not exists madal_group_message_reactions_message_idx
  on public.madal_group_message_reactions(message_id);
create index if not exists madal_group_receipts_group_read_idx
  on public.madal_group_message_receipts(group_id, message_id, read_at);
