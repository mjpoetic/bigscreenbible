-- Realtime authorization probes omit the private column. Match both the row
-- and requested channel to the signed-in owner. Clients use private channels.
drop policy if exists "Receive own presentations" on realtime.messages;
create policy "Receive own presentations" on realtime.messages
  for select to authenticated
  using (
    topic = (select realtime.topic()) and extension = 'broadcast'
    and (select realtime.topic()) = 'bsb-presentation:' || (select auth.uid())::text
  );

drop policy if exists "Control own presentations" on realtime.messages;
create policy "Control own presentations" on realtime.messages
  for insert to authenticated
  with check (
    topic = (select realtime.topic()) and extension = 'broadcast'
    and (select realtime.topic()) = 'bsb-presentation:' || (select auth.uid())::text
  );
