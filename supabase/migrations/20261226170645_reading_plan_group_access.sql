-- Match the membership foreign key for cascading deletes and let the per-author
-- rate check bound its scan by timestamp across all of a reader's groups.
create index bsb_plan_posts_member on private.bsb_plan_posts(group_id, author_id);
create index bsb_plan_posts_rate on private.bsb_plan_posts(author_id, created_at desc);
drop index private.bsb_plan_posts_author;

-- The checked function is the only client entry point. Keep direct access
-- closed even if a future schema change grants a client role table access.
create policy "No client group access" on private.bsb_plan_groups
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy "No client membership access" on private.bsb_plan_members
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy "No client post access" on private.bsb_plan_posts
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy "No client heart access" on private.bsb_plan_hearts
  as restrictive for all to anon, authenticated using (false) with check (false);
