-- Keep published group schedules intact. PostgreSQL 17 can update a stored
-- generation expression in place without dropping the column or its consumers.
alter table private.bsb_plan_groups alter column days set expression as (case plan
  when 'meet-jesus' then 7 when 'peace' then 7 when 'parables' then 7
  when 'storms' then 7 when 'prayer' then 7 when 'fruit' then 10 when 'gratitude' then 7
  when 'rooted' then 14 when 'life' then 30 when 'wisdom' then 31 when 'gospels' then 60
  when 'psalms' then 150 when 'new-testament' then 90 when 'whole-bible' then 365
  when 'chronological' then 365 end);

-- Separate audience, separate data. A public identifier here always denotes
-- a post, never an account. Only the definer functions can resolve its author.
create table private.bsb_community_prayers (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references private.bsb_community_prayers(id) on delete cascade,
  author_id uuid not null references public.bsb_profiles(user_id) on delete cascade,
  anonymous boolean not null default true,
  body text not null check (char_length(btrim(body)) between 1 and (case when parent_id is null then 6000 else 1000 end)),
  shade text not null default 'lemon' check (shade in ('lemon','sage','sky','peach','lilac')),
  formatting jsonb,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  changed_at timestamptz not null default now()
);
create index bsb_community_recent on private.bsb_community_prayers(changed_at desc,id) where parent_id is null;
create index bsb_community_thread on private.bsb_community_prayers(parent_id,created_at);
create index bsb_community_author on private.bsb_community_prayers(author_id,created_at desc);
create table private.bsb_community_prayed (
  prayer_id uuid not null references private.bsb_community_prayers(id) on delete cascade,
  user_id uuid not null references public.bsb_profiles(user_id) on delete cascade,
  primary key(prayer_id,user_id)
);
create index bsb_community_prayed_user on private.bsb_community_prayed(user_id);
-- A wall-only hide does not put an anonymous identity on anyone's profile block list.
create table private.bsb_community_hidden (
  id uuid primary key default gen_random_uuid(),
  viewer uuid not null references public.bsb_profiles(user_id) on delete cascade,
  hidden uuid not null references public.bsb_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(viewer,hidden), check(viewer<>hidden)
);
create index bsb_community_hidden_reverse on private.bsb_community_hidden(hidden,viewer);
alter table private.bsb_community_prayers enable row level security;
alter table private.bsb_community_prayed enable row level security;
alter table private.bsb_community_hidden enable row level security;
revoke all on private.bsb_community_prayers,private.bsb_community_prayed,private.bsb_community_hidden from public,anon,authenticated;
create policy "Community wall via RPC only" on private.bsb_community_prayers
  as restrictive for all to anon,authenticated using(false) with check(false);
create policy "Community acknowledgments via RPC only" on private.bsb_community_prayed
  as restrictive for all to anon,authenticated using(false) with check(false);
create policy "Community hides via RPC only" on private.bsb_community_hidden
  as restrictive for all to anon,authenticated using(false) with check(false);

-- The report link can only be set by the checked wall function. Direct report
-- inserts retain the existing column grants and contact restrictions.
alter table public.bsb_social_reports add column community_item_id uuid
  references private.bsb_community_prayers(id) on delete set null;
create index bsb_social_reports_community on public.bsb_social_reports(community_item_id) where community_item_id is not null;
create or replace function private.bsb_validate_social_action() returns trigger language plpgsql security definer set search_path = '' as $$
 declare target_profile public.bsb_profiles%rowtype;
 begin
 -- Serialize actions by actor for rate limiting and block/invite races.
 perform pg_advisory_xact_lock(hashtextextended(coalesce(auth.uid()::text,''),0));
 if tg_table_name='bsb_user_blocks' then
 perform pg_advisory_xact_lock(hashtextextended(least(new.blocker_id,new.blocked_id)::text || greatest(new.blocker_id,new.blocked_id)::text,1));
 if new.blocker_id is distinct from auth.uid() then raise exception 'Sign in to block this person' using errcode='42501'; end if;
 select * into target_profile from public.bsb_profiles where user_id=new.blocked_id;
 if not found then raise exception 'Profile unavailable' using errcode='42501'; end if;
 if not (target_profile.is_discoverable or private.bsb_users_are_friends(target_profile.user_id) or private.bsb_users_share_game_room(target_profile.user_id)
 or private.bsb_plan_contact(target_profile.user_id)
 or exists(select 1 from public.bsb_friendships where (requester_id=auth.uid() and addressee_id=target_profile.user_id) or (addressee_id=auth.uid() and requester_id=target_profile.user_id))
 or exists(select 1 from public.bsb_user_blocks where blocker_id=auth.uid() and blocked_id=target_profile.user_id)) then
 raise exception 'Profile unavailable' using errcode='42501'; end if;
 new.username_snapshot := target_profile.username;
 new.created_at := now();
 else
 if new.reporter_id is distinct from auth.uid() then raise exception 'Sign in to report this person' using errcode='42501'; end if;
 select * into target_profile from public.bsb_profiles where user_id=new.reported_id;
 if not found then raise exception 'Profile unavailable' using errcode='42501'; end if;
 if not (exists(select 1 from private.bsb_community_prayers x where x.id=new.community_item_id and x.author_id=new.reported_id)
 or target_profile.is_discoverable or private.bsb_users_are_friends(target_profile.user_id) or private.bsb_users_share_game_room(target_profile.user_id)
 or private.bsb_plan_contact(target_profile.user_id)
 or exists(select 1 from public.bsb_friendships where (requester_id=auth.uid() and addressee_id=target_profile.user_id) or (addressee_id=auth.uid() and requester_id=target_profile.user_id))
 or exists(select 1 from public.bsb_user_blocks where blocker_id=auth.uid() and blocked_id=target_profile.user_id)) then
 raise exception 'Profile unavailable' using errcode='42501'; end if;
 if (select count(*) from public.bsb_social_reports where reporter_id=new.reporter_id and created_at>now()-interval '1 day') >= 10 then
 raise exception 'Daily report limit reached. Contact support@bigscreenbible.com for urgent help.' using errcode='23514'; end if;
 if exists(select 1 from public.bsb_social_reports where reporter_id=new.reporter_id
   and ((new.community_item_id is null and community_item_id is null and reported_id=new.reported_id)
     or (new.community_item_id is not null and community_item_id=new.community_item_id)) and created_at>now()-interval '1 hour') then
 raise exception 'You already reported this person recently. Contact support if there is new urgent information.' using errcode='23514'; end if;
 new.profile_snapshot := jsonb_build_object('username',target_profile.username,'display_name',target_profile.display_name,'avatar_key',target_profile.avatar_key);
 new.status := 'open'; new.created_at := now(); new.reviewed_at := null;
 end if;
 return new;
 end;
$$;

create function private.bsb_community_visible(viewer_id uuid, target_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select private.bsb_social_pair_allowed(viewer_id,target_id) and not exists(
    select 1 from private.bsb_community_hidden h where
      (h.viewer=viewer_id and h.hidden=target_id) or (h.viewer=target_id and h.hidden=viewer_id));
$$;

create function private.bsb_community_item(x private.bsb_community_prayers, viewer_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('id',x.id,'created',x.created_at,'text',x.body,'shade',x.shade,'format',x.formatting,
    'answered',x.answered_at,'mine',x.author_id=viewer_id,'anonymous',x.anonymous,
    'identity',case when not x.anonymous then (select jsonb_build_object('username',p.username,'displayName',p.display_name)
       from public.bsb_profiles p where p.user_id=x.author_id) end);
$$;

create function private.bsb_community_page(viewer_id uuid, status_filter text, page_number int, focus_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  with eligible as materialized (
    select x.id,x.changed_at,x.answered_at from private.bsb_community_prayers x
    where x.parent_id is null and (focus_id is null or x.id=focus_id)
      and private.bsb_community_visible(viewer_id,x.author_id)
  ), selected as (
    select id from eligible where status_filter='all' or (status_filter='answered')=(answered_at is not null)
    order by changed_at desc,id limit 24 offset page_number*24
  )
  select jsonb_build_object(
    'open',(select count(*) from eligible where answered_at is null),
    'answered',(select count(*) from eligible where answered_at is not null),
    'items',coalesce((
      select jsonb_agg(private.bsb_community_item(p,viewer_id) ||
        jsonb_build_object('prayed',coalesce(r.mine,false),'count',r.total,'replies',n.total,'notes',n.notes)
        order by p.changed_at desc,p.id)
      from selected s join private.bsb_community_prayers p using(id)
      cross join lateral (
        select count(*) total,bool_or(a.user_id=viewer_id) mine from private.bsb_community_prayed a
        where a.prayer_id=p.id and private.bsb_community_visible(viewer_id,a.user_id)
      ) r cross join lateral (
        select count(*) total,jsonb_agg(private.bsb_community_item(t,viewer_id) ||
          jsonb_build_object('update',t.author_id=p.author_id) order by t.created_at,t.id)
          filter(where focus_id is not null) notes
        from private.bsb_community_prayers t where t.parent_id=p.id and private.bsb_community_visible(viewer_id,t.author_id)
      ) n
    ),'[]'::jsonb)
  );
$$;
revoke all on function private.bsb_community_visible(uuid,uuid),
  private.bsb_community_item(private.bsb_community_prayers,uuid),
  private.bsb_community_page(uuid,text,int,uuid) from public,anon,authenticated;

create function private.bsb_community_wall(request jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  op text := request->>'op';
  prayer uuid := (request->>'prayer')::uuid;
  reply uuid := (request->>'note')::uuid;
  content text := regexp_replace(coalesce(request->>'text',''),'^\s+|\s+$','','g');
  shade text := coalesce(request->>'shade','lemon');
  anon_post boolean := coalesce((request->>'anonymous')::boolean,true);
  status_filter text := coalesce(request->>'filter','all');
  page_no integer := coalesce((request->>'wallPage')::int,0);
  item private.bsb_community_prayers%rowtype;
  target private.bsb_community_prayers%rowtype;
  result jsonb;
begin
  if actor is null or request->>'actor' is distinct from actor::text or not private.bsb_social_active(actor)
    or not exists(select 1 from public.bsb_profiles where user_id=actor) then
    raise exception 'Sign in with an active social profile to access the community.' using errcode='42501';
  end if;
  if op='wall' then
    if page_no not between 0 and 100000 or status_filter not in ('open','answered','all') then
      raise exception 'Invalid prayer wall filter.';
    end if;
    return private.bsb_community_page(actor,status_filter,page_no,null);
  elsif op='prayer_detail' and prayer is not null then
    result := private.bsb_community_page(actor,'all',0,prayer)->'items'->0;
    if result is null then raise exception 'This prayer is unavailable.' using errcode='42501'; end if;
    return result;
  elsif op='hidden' then
    return coalesce((select jsonb_agg(jsonb_build_object('key',h.id,'created',h.created_at) order by h.created_at desc)
      from private.bsb_community_hidden h where h.viewer=actor),'[]'::jsonb);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  if op='unhide' then
    delete from private.bsb_community_hidden where viewer=actor and id=(request->>'key')::uuid;
    return '{}'::jsonb;
  end if;
  if op in ('post_prayer','prayer_note','answer_prayer') then
    if request->>'audience' is distinct from 'community' then raise exception 'Confirm the community audience before posting.'; end if;
    if lower(content) ~ '\m(fuck|shit|cunt|nigger|faggot|heilhitler|killall)\M' then
      raise exception 'Please review your wording against the Community Standards before sharing.';
    end if;
    if (select count(*) from private.bsb_community_prayers where author_id=actor and created_at>now()-interval '1 minute')>=6 then
      raise exception 'Please wait a minute before posting again.';
    end if;
  end if;
  if op='post_prayer' then
    if char_length(content) not between 1 and 6000 or shade not in ('lemon','sage','sky','peach','lilac') then
      raise exception 'Choose a color and write up to 6,000 characters.';
    end if;
    insert into private.bsb_community_prayers(author_id,anonymous,body,shade,formatting)
      values(actor,anon_post,content,shade,private.bsb_prayer_format(request->'format')) returning id into prayer;
    return jsonb_build_object('id',prayer);
  end if;
  select * into item from private.bsb_community_prayers where id=prayer and parent_id is null for update;
  if item.id is null or not private.bsb_community_visible(actor,item.author_id) then
    raise exception 'This request is unavailable.' using errcode='42501';
  end if;
  if op in ('report','hide','remove_prayer_note') then
    if reply is null then target := item;
    else
      select * into target from private.bsb_community_prayers where id=reply and parent_id=prayer;
      if target.id is null or not private.bsb_community_visible(actor,target.author_id) then
        raise exception 'This message is unavailable.' using errcode='42501';
      end if;
    end if;
    if op='remove_prayer_note' and reply is not null and actor=target.author_id then
      delete from private.bsb_community_prayers where id=reply;
    elsif op='report' and actor<>target.author_id then
      if coalesce(request->>'reason','') not in ('harassment','hate','sexual','impersonation','spam','other') then
        raise exception 'Choose a reason.';
      end if;
      insert into public.bsb_social_reports(reporter_id,reported_id,reason,details,community_item_id)
        values(actor,target.author_id,request->>'reason',
          left('Community prayer wall · '||target.id::text||E'\n'||coalesce(request->>'details',''),1000),target.id);
    elsif op='hide' and actor<>target.author_id then
      insert into private.bsb_community_hidden(viewer,hidden) values(actor,target.author_id) on conflict do nothing;
    else raise exception 'You cannot make this change.' using errcode='42501';
    end if;
  elsif op in ('prayed','unpray') and actor<>item.author_id then
    if op='prayed' then
      insert into private.bsb_community_prayed(prayer_id,user_id) values(prayer,actor) on conflict do nothing;
    else delete from private.bsb_community_prayed where prayer_id=prayer and user_id=actor;
    end if;
    return jsonb_build_object('prayed',op='prayed','count',(
      select count(*) from private.bsb_community_prayed a where a.prayer_id=prayer and private.bsb_community_visible(actor,a.user_id)));
  elsif op='remove_prayer' and actor=item.author_id then
    delete from private.bsb_community_prayers where id=prayer;
  elsif op='reopen_prayer' and actor=item.author_id then
    update private.bsb_community_prayers set answered_at=null,changed_at=now() where id=prayer and answered_at is not null;
  elsif op='prayer_note' or (op='answer_prayer' and actor=item.author_id) then
    if op='answer_prayer' then
      if item.answered_at is not null then raise exception 'Already marked answered.'; end if;
      update private.bsb_community_prayers set answered_at=now(),changed_at=now() where id=prayer;
      if content='' then return '{}'::jsonb; end if;
    end if;
    if char_length(content) not between 1 and 1000 or (select count(*) from private.bsb_community_prayers where parent_id=prayer)>=100 then
      raise exception 'Each request allows 100 messages of up to 1,000 characters.';
    end if;
    -- An update always keeps the original byline, even if a client tries to change it.
    insert into private.bsb_community_prayers(parent_id,author_id,anonymous,body)
      values(prayer,actor,case when actor=item.author_id then item.anonymous else anon_post end,content);
  else raise exception 'You cannot make this change.' using errcode='42501';
  end if;
  return '{}'::jsonb;
end $$;

create function public.bsb_community_wall(request jsonb) returns jsonb
language sql security invoker set search_path='' as $$select private.bsb_community_wall(request);$$;
revoke all on function private.bsb_community_wall(jsonb),public.bsb_community_wall(jsonb) from public,anon,authenticated;
grant execute on function private.bsb_community_wall(jsonb),public.bsb_community_wall(jsonb) to authenticated;

-- Only the existing verified moderation endpoint may remove a reported post.
-- Run the same MFA, operator, note, row lock, stale review and audit checks as
-- every other report action, atomically with the deletion.
create function private.bsb_moderate_prayer(operator_id uuid,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  detail jsonb;
  target uuid;
  message text := btrim(coalesce(payload->>'note',''));
begin
  if char_length(message) not between 1 and 1950 then raise exception 'Add a note of 1–1950 characters.' using errcode='22023'; end if;
  detail := private.bsb_moderation(operator_id,payload || jsonb_build_object('action','note','note','Removed community prayer post. '||message));
  target := (detail->'report'->>'community_item_id')::uuid;
  if target is null then raise exception 'This report has no active community post.' using errcode='P0002'; end if;
  delete from private.bsb_community_prayers where id=target and author_id=(detail->'report'->>'reported_id')::uuid;
  if not found then raise exception 'Post no longer available.' using errcode='P0002'; end if;
  return private.bsb_moderation(operator_id,payload || jsonb_build_object('action','detail'));
end $$;
revoke all on function private.bsb_moderate_prayer(uuid,jsonb) from public,anon,authenticated;
grant execute on function private.bsb_moderate_prayer(uuid,jsonb) to service_role;
-- Show the actual reported post alongside any excerpt edited by its reporter.
create function private.bsb_community_report(operator_id uuid,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare detail jsonb;
begin
  detail := private.bsb_moderation(operator_id,payload || jsonb_build_object('action','detail'));
  return detail || jsonb_build_object('community_post',(select jsonb_build_object(
    'body',p.body,'is_reply',p.parent_id is not null,'anonymous',p.anonymous)
    from private.bsb_community_prayers p where p.id=(detail->'report'->>'community_item_id')::uuid));
end $$;
revoke all on function private.bsb_community_report(uuid,jsonb) from public,anon,authenticated;
grant execute on function private.bsb_community_report(uuid,jsonb) to service_role;
create or replace function public.bsb_moderation(operator_id uuid,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select case when payload->>'action'='remove_prayer' then private.bsb_moderate_prayer(operator_id,payload)
    when payload->>'action'='detail' then private.bsb_community_report(operator_id,payload)
    else private.bsb_moderation(operator_id,payload) end;
$$;
