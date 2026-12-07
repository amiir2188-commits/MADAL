-- Restore the table privileges required by the GoGol LIVE client.
-- Row-level security continues to enforce public-live visibility and host ownership.
-- Additive only: no rows, policies, or existing grants are removed.
begin;

grant usage on schema public to anon, authenticated;
grant select on table public.madal_live_sessions to anon, authenticated;
grant insert, update on table public.madal_live_sessions to authenticated;

commit;
