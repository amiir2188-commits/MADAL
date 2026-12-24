drop policy if exists madal_messages_read_receipt on public.madal_messages;
drop policy if exists "Nugaal senders update own messages" on public.madal_messages;
drop policy if exists "Nugaal message participants update limited fields" on public.madal_messages;
create policy "Nugaal message participants update limited fields" on public.madal_messages for update to authenticated
using ((select auth.uid()) in (sender_id,recipient_id))
with check ((select auth.uid()) in (sender_id,recipient_id));
