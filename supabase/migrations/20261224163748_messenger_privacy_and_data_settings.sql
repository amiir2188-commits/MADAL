create table if not exists public.madal_user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  read_receipts_enabled boolean not null default true,
  show_online_status boolean not null default true,
  data_saver_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.madal_user_settings enable row level security;
grant select,insert,update,delete on public.madal_user_settings to authenticated;
drop policy if exists "Nugaal users manage own settings" on public.madal_user_settings;
create policy "Nugaal users manage own settings" on public.madal_user_settings for all to authenticated
using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
