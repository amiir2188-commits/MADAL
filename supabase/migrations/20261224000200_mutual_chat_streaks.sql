-- Mutual chat streaks for Nugaal Secondary Students.
-- A day counts only after BOTH participants send at least one message to each other.
-- This migration is additive: it does not alter or delete existing messages or profiles.

create table if not exists public.madal_chat_streaks (
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  last_activity_date date,
  updated_at timestamptz not null default now(),
  primary key (user_low, user_high),
  constraint madal_chat_streaks_ordered_users check (user_low < user_high)
);

create table if not exists public.madal_chat_streak_days (
  user_low uuid not null,
  user_high uuid not null,
  activity_date date not null,
  sender_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_low, user_high, activity_date, sender_id),
  constraint madal_chat_streak_days_ordered_users check (user_low < user_high),
  constraint madal_chat_streak_days_sender check (sender_id = user_low or sender_id = user_high),
  foreign key (user_low, user_high)
    references public.madal_chat_streaks(user_low, user_high)
    on delete cascade
);

alter table public.madal_chat_streaks enable row level security;
alter table public.madal_chat_streak_days enable row level security;

drop policy if exists "Chat participants can read their streaks" on public.madal_chat_streaks;
create policy "Chat participants can read their streaks"
on public.madal_chat_streaks for select to authenticated
using (auth.uid() = user_low or auth.uid() = user_high);

revoke all on public.madal_chat_streaks from anon, authenticated;
grant select on public.madal_chat_streaks to authenticated;
revoke all on public.madal_chat_streak_days from anon, authenticated;

create or replace function public.madal_record_chat_streak_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_low uuid;
  v_high uuid;
  v_day date := (now() at time zone 'utc')::date;
  v_mutual boolean;
begin
  if new.sender_id is null or new.recipient_id is null
     or new.sender_id = new.recipient_id then
    return new;
  end if;

  v_low := least(new.sender_id, new.recipient_id);
  v_high := greatest(new.sender_id, new.recipient_id);

  insert into public.madal_chat_streaks (user_low, user_high)
  values (v_low, v_high)
  on conflict (user_low, user_high) do nothing;

  insert into public.madal_chat_streak_days
    (user_low, user_high, activity_date, sender_id)
  values (v_low, v_high, v_day, new.sender_id)
  on conflict do nothing;

  select count(distinct sender_id) = 2
    into v_mutual
  from public.madal_chat_streak_days
  where user_low = v_low
    and user_high = v_high
    and activity_date = v_day;

  if v_mutual then
    update public.madal_chat_streaks
       set current_streak = case
             when last_activity_date = v_day then current_streak
             when last_activity_date = v_day - 1 then current_streak + 1
             else 1
           end,
           best_streak = greatest(best_streak, case
             when last_activity_date = v_day then current_streak
             when last_activity_date = v_day - 1 then current_streak + 1
             else 1
           end),
           last_activity_date = v_day,
           updated_at = now()
     where user_low = v_low and user_high = v_high;
  end if;

  return new;
end;
$$;

drop trigger if exists madal_messages_record_chat_streak on public.madal_messages;
create trigger madal_messages_record_chat_streak
after insert on public.madal_messages
for each row execute function public.madal_record_chat_streak_activity();

comment on table public.madal_chat_streaks is
  'Mutual direct-message streaks. A day counts only when both participants send a message.';
