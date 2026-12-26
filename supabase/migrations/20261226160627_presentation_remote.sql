-- The private broadcast topic belongs to one account. No persistent session rows.
drop policy if exists "Receive own presentations" on realtime.messages;
create policy "Receive own presentations" on realtime.messages
  for select to authenticated
  using (
    "private" and extension = 'broadcast'
    and (select realtime.topic()) = 'bsb-presentation:' || (select auth.uid())::text
  );

drop policy if exists "Control own presentations" on realtime.messages;
create policy "Control own presentations" on realtime.messages
  for insert to authenticated
  with check (
    "private" and extension = 'broadcast'
    and (select realtime.topic()) = 'bsb-presentation:' || (select auth.uid())::text
  );
