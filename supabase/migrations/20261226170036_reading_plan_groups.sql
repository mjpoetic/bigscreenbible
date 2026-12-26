-- Invitation-only reading groups. No access to bsb_user_sync, journal keys,
-- chapter marks, prayer status, account email, or other private study data.
create table private.bsb_plan_groups (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.bsb_profiles(user_id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 48),
  plan text not null,
  days integer generated always as (case plan
    when 'meet-jesus' then 7 when 'peace' then 7 when 'parables' then 7
    when 'storms' then 7 when 'prayer' then 7 when 'fruit' then 10 when 'gratitude' then 7
    when 'rooted' then 14 when 'life' then 30 when 'wisdom' then 31 when 'gospels' then 60
    when 'psalms' then 150 when 'new-testament' then 90 when 'whole-bible' then 365 end) stored not null,
  -- A null date means each reader follows their own schedule.
  starts date check (starts between date '1000-01-01' and date '9998-12-31'),
  invite_key uuid unique,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index bsb_plan_groups_host on private.bsb_plan_groups(host_id);

create table private.bsb_plan_members (
  group_id uuid not null references private.bsb_plan_groups(id) on delete cascade,
  user_id uuid not null references public.bsb_profiles(user_id) on delete cascade,
  status text not null check (status in ('joined','invited','removed')),
  changed_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index bsb_plan_members_user on private.bsb_plan_members(user_id, status);

create table private.bsb_plan_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  author_id uuid not null,
  parent_id uuid references private.bsb_plan_posts(id) on delete cascade,
  day integer not null check (day between 1 and 365),
  body text not null check (char_length(btrim(body)) between 1 and 6000),
  created_at timestamptz not null default now(),
  foreign key (group_id, author_id) references private.bsb_plan_members(group_id, user_id) on delete cascade
);
create index bsb_plan_posts_activity on private.bsb_plan_posts(group_id, created_at desc, id) where parent_id is null;
create index bsb_plan_posts_thread on private.bsb_plan_posts(parent_id, created_at);
create index bsb_plan_posts_author on private.bsb_plan_posts(author_id, group_id, created_at desc);

create table private.bsb_plan_hearts (
  group_id uuid not null,
  user_id uuid not null,
  post_id uuid not null references private.bsb_plan_posts(id) on delete cascade,
  primary key (post_id, user_id),
  foreign key (group_id, user_id) references private.bsb_plan_members(group_id, user_id) on delete cascade
);
create index bsb_plan_hearts_member on private.bsb_plan_hearts(group_id, user_id);

alter table private.bsb_plan_groups enable row level security;
alter table private.bsb_plan_members enable row level security;
alter table private.bsb_plan_posts enable row level security;
alter table private.bsb_plan_hearts enable row level security;
revoke all on private.bsb_plan_groups, private.bsb_plan_members, private.bsb_plan_posts, private.bsb_plan_hearts
  from public, anon, authenticated;

-- Allow the existing safety triggers to validate non-discoverable people who
-- share a group, including the host of a pending invitation. No profile search.
create function private.bsb_plan_contact(other_id uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from private.bsb_plan_members a
    join private.bsb_plan_members b using(group_id)
    join private.bsb_plan_groups g on g.id=a.group_id
    where a.user_id=auth.uid() and b.user_id=other_id and b.status='joined'
      and (a.status='joined' or (a.status='invited' and g.host_id=other_id and a.changed_at>now()-interval '7 days'))
  );
$$;
revoke all on function private.bsb_plan_contact(uuid) from public, anon, authenticated;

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
 if not (target_profile.is_discoverable or private.bsb_users_are_friends(target_profile.user_id) or private.bsb_users_share_game_room(target_profile.user_id)
 or private.bsb_plan_contact(target_profile.user_id)
 or exists(select 1 from public.bsb_friendships where (requester_id=auth.uid() and addressee_id=target_profile.user_id) or (addressee_id=auth.uid() and requester_id=target_profile.user_id))
 or exists(select 1 from public.bsb_user_blocks where blocker_id=auth.uid() and blocked_id=target_profile.user_id)) then
 raise exception 'Profile unavailable' using errcode='42501'; end if;
 if (select count(*) from public.bsb_social_reports where reporter_id=new.reporter_id and created_at>now()-interval '1 day') >= 10 then
 raise exception 'Daily report limit reached. Contact support@bigscreenbible.com for urgent help.' using errcode='23514'; end if;
 if exists(select 1 from public.bsb_social_reports where reporter_id=new.reporter_id and reported_id=new.reported_id and created_at>now()-interval '1 hour') then
 raise exception 'You already reported this person recently. Contact support if there is new urgent information.' using errcode='23514'; end if;
 new.profile_snapshot := jsonb_build_object('username',target_profile.username,'display_name',target_profile.display_name,'avatar_key',target_profile.avatar_key);
 new.status := 'open'; new.created_at := now(); new.reviewed_at := null;
 end if;
 return new;
 end;
$$;
-- A host and a blocked participant cannot remain in the same group.
-- Other members who block one another stay, but cannot see or interact with
-- one another's posts, replies, reactions, or profiles.
create function private.bsb_plan_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.bsb_plan_members m using private.bsb_plan_groups g
    where m.group_id=g.id and ((g.host_id=new.blocker_id and m.user_id=new.blocked_id)
      or (g.host_id=new.blocked_id and m.user_id=new.blocker_id));
  return new;
end $$;
revoke all on function private.bsb_plan_block() from public, anon, authenticated;
create trigger bsb_plan_block after insert on public.bsb_user_blocks
  for each row execute function private.bsb_plan_block();

-- Helpers below are only called inside the membership-checked operation.
create function private.bsb_plan_summary(g private.bsb_plan_groups) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id',g.id,'host',g.host_id,'name',g.name,'plan',g.plan,'starts',g.starts,
    'username',p.username,'displayName',p.display_name,'avatarKey',p.avatar_key)
  from public.bsb_profiles p where p.user_id=g.host_id;
$$;

-- A valid friend invitation reserves a place even if a link is circulating.
-- An expired invite or a friendship that has since ended cannot hold a seat.
create function private.bsb_plan_has_space(g private.bsb_plan_groups, candidate uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select count(*) < 20 from private.bsb_plan_members m
  where m.group_id=g.id and m.user_id<>candidate and (
    m.status='joined' or (m.status='invited' and m.changed_at>now()-interval '7 days'
      and private.bsb_social_pair_allowed(g.host_id,m.user_id)
      and exists(select 1 from public.bsb_friendships f where f.status='accepted' and
        ((f.requester_id=g.host_id and f.addressee_id=m.user_id) or
         (f.addressee_id=g.host_id and f.requester_id=m.user_id))))
  );
$$;
revoke all on function private.bsb_plan_has_space(private.bsb_plan_groups,uuid) from public, anon, authenticated;

create function private.bsb_plan_discussion(room uuid, viewer uuid, filter_day int, page_number int)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with visible as materialized (
    select m.user_id from private.bsb_plan_members m
    where m.group_id=room and m.status='joined' and private.bsb_social_pair_allowed(viewer,m.user_id)
  ), roots as materialized (
    select p.* from private.bsb_plan_posts p
    where p.group_id=room and p.parent_id is null and p.author_id in (select user_id from visible)
      and (filter_day is null or p.day=filter_day)
    order by p.created_at desc,p.id limit 11 offset page_number*10
  ), selected as (
    select * from roots order by created_at desc,id limit 10
  ), messages as (
    select * from selected
    union all
    select p.* from private.bsb_plan_posts p join selected s on s.id=p.parent_id
      where p.group_id=room and p.author_id in (select user_id from visible)
  )
  select jsonb_build_object('more',(select count(*)>10 from roots),'posts',coalesce((
    select jsonb_agg(jsonb_build_object('id',p.id,'parent',p.parent_id,'author',p.author_id,
      'day',p.day,'text',p.body,'created',p.created_at,'hearts',h.total,'liked',coalesce(h.liked,false))
      order by p.created_at desc,p.id)
    from messages p cross join lateral (
      select count(*) total,bool_or(r.user_id=viewer) liked from private.bsb_plan_hearts r
      where r.post_id=p.id and r.user_id in (select user_id from visible)
    ) h
  ),'[]'::jsonb));
$$;
revoke all on function private.bsb_plan_summary(private.bsb_plan_groups),
  private.bsb_plan_discussion(uuid,uuid,int,int) from public, anon, authenticated;

-- The public invoker below exposes just this operation, never the underlying
-- tables. The actor check also rejects a queued action after an account swap.
create function private.bsb_read_together(request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  op text := request->>'op';
  room uuid := (request->>'id')::uuid;
  target uuid := (request->>'target')::uuid;
  token uuid := (request->>'token')::uuid;
  post_id_arg uuid := (request->>'post')::uuid;
  day_no integer := (request->>'day')::integer;
  page_no integer := coalesce((request->>'page')::integer,0);
  content text := regexp_replace(coalesce(request->>'text',''),'^\s+|\s+$','','g');
  g private.bsb_plan_groups%rowtype;
  member private.bsb_plan_members%rowtype;
  message private.bsb_plan_posts%rowtype;
  people jsonb;
  result jsonb;
  owning boolean;
begin
  if actor is null or request->>'actor' is distinct from actor::text
     or not private.bsb_social_active(actor) or not exists(select 1 from public.bsb_profiles where user_id=actor) then
    raise exception 'A current social profile and Community Standards acceptance are required.' using errcode='42501';
  end if;
  if op='list' then
    select coalesce(jsonb_agg(private.bsb_plan_summary(x) || jsonb_build_object('status',m.status)
      order by m.changed_at desc,x.id),'[]'::jsonb) into result
    from private.bsb_plan_members m join private.bsb_plan_groups x on x.id=m.group_id
    where m.user_id=actor and (m.status='joined' or (m.status='invited' and m.changed_at>now()-interval '7 days'
      and private.bsb_users_are_friends(x.host_id))) and private.bsb_social_pair_allowed(actor,x.host_id);
    return jsonb_build_object('groups',result,'preview',(
      select private.bsb_plan_summary(x) from private.bsb_plan_groups x
      where x.invite_key=token and x.expires_at>now() and private.bsb_social_pair_allowed(actor,x.host_id)
        and not exists(select 1 from private.bsb_plan_members m where m.group_id=x.id and m.user_id=actor and m.status='removed')
    ));
  end if;

  if op='room' then
    select * into g from private.bsb_plan_groups where id=room;
    if g.id is null or not private.bsb_social_pair_allowed(actor,g.host_id)
       or not exists(select 1 from private.bsb_plan_members where group_id=room and user_id=actor and status='joined') then
      raise exception 'This group is no longer available.' using errcode='42501';
    end if;
    if page_no not between 0 and 100000 or day_no not between 1 and g.days then raise exception 'Invalid page or day.'; end if;
    owning := g.host_id=actor;
    select jsonb_agg(jsonb_build_object('userId',p.user_id,'username',p.username,'displayName',p.display_name,
      'avatarKey',p.avatar_key,'status',m.status) order by p.user_id=g.host_id desc,m.status desc,m.changed_at,p.user_id)
    into people from private.bsb_plan_members m join public.bsb_profiles p on m.user_id=p.user_id
    where m.group_id=room and (m.status='joined' or (owning and m.status='invited'
      and m.changed_at>now()-interval '7 days' and private.bsb_users_are_friends(m.user_id)))
      and private.bsb_social_pair_allowed(actor,m.user_id);
    return private.bsb_plan_summary(g) || jsonb_build_object('people',people)
      || case when owning and g.expires_at>now() then jsonb_build_object('token',g.invite_key,'expires',g.expires_at) else '{}'::jsonb end
      || private.bsb_plan_discussion(room,actor,day_no,page_no);
  end if;

  -- Serialize changes by actor and group so last-place joins, revocation and
  -- parent deletion cannot race the membership and message checks.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  -- Use the profile screen's terms, matching whole words in longer writing.
  -- Private reflections and prayers never pass through this operation.
  if op in ('create','publish') and lower(content) ~ '\m(fuck|shit|cunt|nigger|faggot|heilhitler|killall)\M' then
    raise exception 'Please review your wording against the Community Standards before sharing.';
  end if;
  if op='create' then
    if (select count(*) from private.bsb_plan_groups where host_id=actor)>=20 then
      raise exception 'You can host up to 20 reading groups.';
    end if;
    if char_length(content) not between 1 and 48 or content ~ '[[:cntrl:]]' then raise exception 'Enter a group name of 1–48 characters.'; end if;
    insert into private.bsb_plan_groups(host_id,name,plan,starts)
      values(actor,content,request->>'plan',(request->>'starts')::date) returning id into room;
    insert into private.bsb_plan_members(group_id,user_id,status) values(room,actor,'joined');
    return jsonb_build_object('id',room);
  end if;

  select * into g from private.bsb_plan_groups where id=room for update;
  if g.id is null or not private.bsb_social_pair_allowed(actor,g.host_id) then
    raise exception 'This group is no longer available.' using errcode='42501';
  end if;
  owning := g.host_id=actor;
  select * into member from private.bsb_plan_members where group_id=room and user_id=actor;
  if op='decline' and member.status='invited' then
    delete from private.bsb_plan_members where group_id=room and user_id=actor;
    return '{}'::jsonb;
  end if;
  if op='join' then
    if member.status='joined' then return jsonb_build_object('id',room); end if;
    if member.status='removed' or not coalesce(
        case when token is not null then token=g.invite_key and g.expires_at>now()
        else member.status='invited' and member.changed_at>now()-interval '7 days' and private.bsb_users_are_friends(g.host_id) end,false)
    then raise exception 'This invitation is no longer available.' using errcode='42501'; end if;
    perform pg_advisory_xact_lock(hashtextextended(least(actor,g.host_id)::text || greatest(actor,g.host_id)::text,1));
    if exists(select 1 from private.bsb_plan_members m where m.group_id=room and m.status='joined'
      and private.bsb_social_active(m.user_id) and not private.bsb_social_pair_allowed(actor,m.user_id)) then
      raise exception 'This group is unavailable.' using errcode='42501';
    end if;
    if not private.bsb_plan_has_space(g,actor) then
      raise exception 'All 20 places are taken or reserved for invited readers.';
    end if;
    insert into private.bsb_plan_members(group_id,user_id,status) values(room,actor,'joined')
      on conflict(group_id,user_id) do update set status='joined',changed_at=now();
    return jsonb_build_object('id',room);
  end if;
  if member.status is distinct from 'joined' then raise exception 'Join this group first.' using errcode='42501'; end if;

  if op='leave' and not owning then
    delete from private.bsb_plan_members where group_id=room and user_id=actor;
  elsif op='end' and owning then
    delete from private.bsb_plan_groups where id=room;
  elsif op='link' and owning then
    update private.bsb_plan_groups set invite_key=gen_random_uuid(),expires_at=now()+interval '7 days' where id=room;
  elsif op='revoke' and owning then
    update private.bsb_plan_groups set invite_key=null,expires_at=null where id=room;
  elsif op='invite' and owning and target<>actor then
    perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text || greatest(actor,target)::text,1));
    if not private.bsb_users_are_friends(target) then raise exception 'Choose a current friend.' using errcode='42501'; end if;
    if exists(select 1 from private.bsb_plan_members where group_id=room and user_id=target and status='joined') then
      raise exception 'This friend is already a member.';
    end if;
    if not private.bsb_plan_has_space(g,target) then
      raise exception 'Up to 20 members and pending invitations are allowed.';
    end if;
    insert into private.bsb_plan_members(group_id,user_id,status) values(room,target,'invited')
      on conflict(group_id,user_id) do update set status='invited',changed_at=now();
  elsif op='remove' and owning and target<>actor then
    delete from private.bsb_plan_members where group_id=room and user_id=target and status in ('invited','joined');
    if not found then raise exception 'This person has already left.'; end if;
    insert into private.bsb_plan_members(group_id,user_id,status) values(room,target,'removed');
  elsif op='publish' then
    if day_no is null or day_no not between 1 and g.days or char_length(content) not between 1 and 6000 then
      raise exception 'Choose a valid day and write a reflection of up to 6,000 characters.';
    end if;
    if (select count(*) from private.bsb_plan_posts where author_id=actor and created_at>now()-interval '1 minute')>=10 then
      raise exception 'Please wait a minute before posting again.';
    end if;
    if post_id_arg is not null then
      select * into message from private.bsb_plan_posts where id=post_id_arg and group_id=room and day=day_no and parent_id is null;
      if message.id is null or not private.bsb_social_pair_allowed(actor,message.author_id) then
        raise exception 'This reflection is unavailable.' using errcode='42501';
      end if;
      if char_length(content)>1000 or (select count(*) from private.bsb_plan_posts where parent_id=post_id_arg)>=50 then
        raise exception 'Each thread allows 50 replies of up to 1,000 characters.';
      end if;
    end if;
    insert into private.bsb_plan_posts(group_id,author_id,parent_id,day,body) values(room,actor,post_id_arg,day_no,content);
  elsif op in ('heart','unheart','delete') then
    select * into message from private.bsb_plan_posts where group_id=room and id=post_id_arg;
    if message.id is null or not private.bsb_social_pair_allowed(actor,message.author_id)
      or (message.parent_id is not null and not exists(select 1 from private.bsb_plan_posts p
        where p.id=message.parent_id and private.bsb_social_pair_allowed(actor,p.author_id))) then
      raise exception 'This message is unavailable.' using errcode='42501';
    end if;
    if op='delete' then
      if not owning and actor<>message.author_id then raise exception 'Cannot remove this message.' using errcode='42501'; end if;
      delete from private.bsb_plan_posts where id=post_id_arg;
    elsif op='heart' then
      insert into private.bsb_plan_hearts(group_id,user_id,post_id) values(room,actor,post_id_arg) on conflict do nothing;
    else
      delete from private.bsb_plan_hearts where post_id=post_id_arg and user_id=actor;
    end if;
  else
    raise exception 'You cannot make this change.' using errcode='42501';
  end if;
  return '{}'::jsonb;
end $$;

create function public.bsb_read_together(request jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.bsb_read_together(request);
$$;
revoke all on function private.bsb_read_together(jsonb), public.bsb_read_together(jsonb) from public, anon, authenticated;
grant execute on function private.bsb_read_together(jsonb), public.bsb_read_together(jsonb) to authenticated;
