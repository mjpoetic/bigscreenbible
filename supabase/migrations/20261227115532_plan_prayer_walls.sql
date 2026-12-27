-- Group prayer requests are independent, explicitly posted copies. Nothing
-- here reads personal journals, chapter marks or a member's private schedule.
alter table private.bsb_plan_groups add column celebrated_at timestamptz;

-- Emphasis ranges contain only numeric UTF-16 offsets and a four-bit mask.
-- No markup or unreviewed text is stored with a shared request.
create function private.bsb_prayer_format(style jsonb) returns jsonb
language plpgsql immutable security invoker set search_path='' as $$
declare span jsonb; last_end int := 0;
begin
  if style is null or style='null'::jsonb then return null; end if;
  if jsonb_typeof(style->'spans') is distinct from 'array' or length(style::text)>32000 then
    raise exception 'Please simplify the note formatting.';
  end if;
  for span in select value from jsonb_array_elements(style->'spans') loop
    if span::text !~ '^\[[0-9]{1,4}, [0-9]{1,4}, [0-9]{1,2}\]$' then raise exception 'Invalid emphasis.'; end if;
    if (span->>0)::int < last_end or (span->>1)::int <= (span->>0)::int or (span->>1)::int > 6000
      or (span->>2)::int not between 1 and 15 then raise exception 'Invalid emphasis.'; end if;
    last_end := (span->>1)::int;
  end loop;
  return jsonb_build_object('spans',style->'spans');
end $$;
revoke all on function private.bsb_prayer_format(jsonb) from public,anon,authenticated;

create table private.bsb_plan_prayers (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  author_id uuid not null,
  day integer check (day between 1 and 365),
  body text not null check (char_length(btrim(body)) between 1 and 6000),
  formatting jsonb,
  shade text not null check (shade in ('lemon','sage','sky','peach','lilac')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  changed_at timestamptz not null default now(),
  foreign key (group_id,author_id) references private.bsb_plan_members(group_id,user_id) on delete cascade
);
create index bsb_plan_prayers_author on private.bsb_plan_prayers(group_id,author_id);
create index bsb_plan_prayers_wall on private.bsb_plan_prayers(group_id,changed_at desc,id);
create index bsb_plan_prayers_rate on private.bsb_plan_prayers(author_id,created_at desc);

create table private.bsb_plan_prayer_notes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  author_id uuid not null,
  prayer_id uuid not null references private.bsb_plan_prayers(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  foreign key (group_id,author_id) references private.bsb_plan_members(group_id,user_id) on delete cascade
);
create index bsb_plan_prayer_notes_author on private.bsb_plan_prayer_notes(group_id,author_id);
create index bsb_plan_prayer_notes_thread on private.bsb_plan_prayer_notes(prayer_id,created_at);
create index bsb_plan_prayer_notes_rate on private.bsb_plan_prayer_notes(author_id,created_at desc);

-- One acknowledgment per reader. Only the total and the viewer's own
-- selection are returned to the group.
create table private.bsb_plan_prayed (
  group_id uuid not null,
  user_id uuid not null,
  prayer_id uuid not null references private.bsb_plan_prayers(id) on delete cascade,
  primary key (prayer_id,user_id),
  foreign key (group_id,user_id) references private.bsb_plan_members(group_id,user_id) on delete cascade
);
create index bsb_plan_prayed_member on private.bsb_plan_prayed(group_id,user_id);

alter table private.bsb_plan_prayers enable row level security;
alter table private.bsb_plan_prayer_notes enable row level security;
alter table private.bsb_plan_prayed enable row level security;
revoke all on private.bsb_plan_prayers,private.bsb_plan_prayer_notes,private.bsb_plan_prayed
  from public,anon,authenticated;
create policy "No direct prayer access" on private.bsb_plan_prayers
  as restrictive for all to anon,authenticated using (false) with check (false);
create policy "No direct prayer note access" on private.bsb_plan_prayer_notes
  as restrictive for all to anon,authenticated using (false) with check (false);
create policy "No direct prayer count access" on private.bsb_plan_prayed
  as restrictive for all to anon,authenticated using (false) with check (false);

create or replace function private.bsb_plan_summary(g private.bsb_plan_groups) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id',g.id,'host',g.host_id,'name',g.name,'plan',g.plan,'starts',g.starts,
    'username',p.username,'displayName',p.display_name,'avatarKey',p.avatar_key,'celebrated',g.celebrated_at)
  from public.bsb_profiles p where p.user_id=g.host_id;
$$;

-- Called only after membership and host checks. Resolve the visible audience
-- once so a block also hides counts, replies and answered-request totals.
create function private.bsb_prayer_page(room uuid, viewer uuid, status_filter text, page_number integer, focus_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with visible as materialized (
    select m.user_id from private.bsb_plan_members m where m.group_id=room and m.status='joined'
      and private.bsb_social_pair_allowed(viewer,m.user_id)
  ), eligible as materialized (
    select p.id,p.changed_at,p.answered_at from private.bsb_plan_prayers p
    where p.group_id=room and p.author_id in (select user_id from visible)
  ), selected as (
    select id from eligible where (focus_id is null or id=focus_id)
      and (status_filter='all' or (status_filter='answered')=(answered_at is not null))
    order by changed_at desc,id limit 24 offset page_number*24
  )
  select jsonb_build_object(
    'open',(select count(*) from eligible where answered_at is null),
    'answered',(select count(*) from eligible where answered_at is not null),
    'items',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',p.id,'author',p.author_id,'text',p.body,'format',p.formatting,'shade',p.shade,'day',p.day,
        'created',p.created_at,'answered',p.answered_at,'count',a.total,'prayed',coalesce(a.mine,false),
        'replies',n.total,'notes',n.notes) order by p.changed_at desc,p.id)
      from selected s join private.bsb_plan_prayers p using(id)
      cross join lateral (
        select count(*) total,bool_or(r.user_id=viewer) mine from private.bsb_plan_prayed r
        where r.prayer_id=p.id and r.user_id in (select user_id from visible)
      ) a cross join lateral (
        select count(*) total,jsonb_agg(jsonb_build_object('id',t.id,'author',t.author_id,'text',t.body,'created',t.created_at)
          order by t.created_at,t.id) filter (where focus_id is not null) notes
        from private.bsb_plan_prayer_notes t where t.prayer_id=p.id and t.author_id in (select user_id from visible)
      ) n
    ),'[]'::jsonb)
  );
$$;
revoke all on function private.bsb_prayer_page(uuid,uuid,text,integer,uuid) from public,anon,authenticated;

create function private.bsb_prayer_wall(request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  room uuid := (request->>'id')::uuid;
  op text := request->>'op';
  prayer uuid := (request->>'prayer')::uuid;
  note uuid := (request->>'note')::uuid;
  day_no int := (request->>'day')::int;
  content text := regexp_replace(coalesce(request->>'text',''),'^\s+|\s+$','','g');
  shade text := coalesce(request->>'shade','lemon');
  status_filter text := coalesce(request->>'filter','all');
  page_no int := coalesce((request->>'wallPage')::int,0);
  g private.bsb_plan_groups%rowtype;
  item private.bsb_plan_prayers%rowtype;
  reply private.bsb_plan_prayer_notes%rowtype;
  result jsonb;
begin
  if actor is null or request->>'actor' is distinct from actor::text or not private.bsb_social_active(actor) then
    raise exception 'Please sign in with an active social profile.' using errcode='42501';
  end if;
  if op='wall' then
    if page_no not between 0 and 100000 or status_filter not in ('open','answered','all') then
      raise exception 'Invalid prayer wall filter.';
    end if;
    -- Reuse the existing checked group and roster. Keep the first discussion
    -- page available when the reader switches back to Reading.
    result := private.bsb_read_together(jsonb_build_object('actor',actor,'op','room','id',room));
    return result || jsonb_build_object('wall',private.bsb_prayer_page(room,actor,status_filter,page_no,null));
  end if;
  if op='prayer_detail' then
    select * into g from private.bsb_plan_groups where id=room;
  else
    perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
    select * into g from private.bsb_plan_groups where id=room for update;
  end if;
  if g.id is null or not private.bsb_social_pair_allowed(actor,g.host_id)
    or not exists(select 1 from private.bsb_plan_members where group_id=room and user_id=actor and status='joined') then
    raise exception 'This group is no longer available.' using errcode='42501';
  end if;

  if op='celebrate' and actor=g.host_id then
    -- A host may celebrate a shared milestone without inspecting anyone's progress.
    update private.bsb_plan_groups set celebrated_at=coalesce(celebrated_at,now()) where id=room;
    return '{}'::jsonb;
  end if;
  if op='prayer_detail' and prayer is not null then
    result := private.bsb_prayer_page(room,actor,'all',0,prayer)->'items'->0;
    if result is null then raise exception 'This request is unavailable.' using errcode='42501'; end if;
    return result;
  end if;

  if op in ('post_prayer','prayer_note','answer_prayer') then
    if lower(content) ~ '\m(fuck|shit|cunt|nigger|faggot|heilhitler|killall)\M' then
      raise exception 'Please review your wording against the Community Standards before sharing.';
    end if;
    if (select count(*) from private.bsb_plan_prayers where author_id=actor and created_at>now()-interval '1 minute')
      + (select count(*) from private.bsb_plan_prayer_notes where author_id=actor and created_at>now()-interval '1 minute')>=10 then
      raise exception 'Please wait a minute before posting again.';
    end if;
  end if;
  if op='post_prayer' then
    if day_no not between 1 and g.days or char_length(content) not between 1 and 6000
       or shade not in ('lemon','sage','sky','peach','lilac') then
      raise exception 'Choose a valid color and write a request of up to 6,000 characters.';
    end if;
    insert into private.bsb_plan_prayers(group_id,author_id,body,shade,day,formatting)
      values(room,actor,content,shade,day_no,private.bsb_prayer_format(request->'format')) returning id into prayer;
    return jsonb_build_object('id',prayer);
  end if;
  select * into item from private.bsb_plan_prayers where id=prayer and group_id=room;
  if item.id is null or not private.bsb_social_pair_allowed(actor,item.author_id) then
    raise exception 'This request is unavailable.' using errcode='42501';
  end if;
  if op in ('prayed','unpray') and actor<>item.author_id then
    if op='prayed' then
      insert into private.bsb_plan_prayed(group_id,user_id,prayer_id) values(room,actor,prayer) on conflict do nothing;
    else
      delete from private.bsb_plan_prayed where prayer_id=prayer and user_id=actor;
    end if;
    return jsonb_build_object('prayed',op='prayed','count',(
      select count(*) from private.bsb_plan_prayed r where r.prayer_id=prayer and private.bsb_social_pair_allowed(actor,r.user_id)
    ));
  elsif op='remove_prayer' and actor in (item.author_id,g.host_id) then
    delete from private.bsb_plan_prayers where id=prayer;
  elsif op='remove_prayer_note' then
    select * into reply from private.bsb_plan_prayer_notes where id=note and prayer_id=prayer and group_id=room;
    if reply.id is null or actor not in (reply.author_id,g.host_id) or not private.bsb_social_pair_allowed(actor,reply.author_id) then
      raise exception 'This message is unavailable.' using errcode='42501';
    end if;
    delete from private.bsb_plan_prayer_notes where id=note;
  elsif op='reopen_prayer' and actor=item.author_id then
    update private.bsb_plan_prayers set answered_at=null,changed_at=now() where id=prayer and answered_at is not null;
  elsif op='prayer_note' or (op='answer_prayer' and actor=item.author_id) then
    if op='answer_prayer' then
      if item.answered_at is not null then raise exception 'This request was already marked answered.'; end if;
      update private.bsb_plan_prayers set answered_at=now(),changed_at=now() where id=prayer;
      if content='' then return '{}'::jsonb; end if;
    end if;
    if char_length(content) not between 1 and 1000 or (select count(*) from private.bsb_plan_prayer_notes where prayer_id=prayer)>=100 then
      raise exception 'Each request allows 100 messages of up to 1,000 characters.';
    end if;
    insert into private.bsb_plan_prayer_notes(group_id,author_id,prayer_id,body) values(room,actor,prayer,content);
    if actor=item.author_id then update private.bsb_plan_prayers set changed_at=now() where id=prayer; end if;
  else
    raise exception 'You cannot make this change.' using errcode='42501';
  end if;
  return '{}'::jsonb;
end $$;
revoke all on function private.bsb_prayer_wall(jsonb) from public,anon,authenticated;
grant execute on function private.bsb_prayer_wall(jsonb) to authenticated;

create or replace function public.bsb_read_together(request jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select case when request->>'op' in ('wall','post_prayer','prayer_detail','prayer_note','prayed','unpray',
    'answer_prayer','reopen_prayer','remove_prayer','remove_prayer_note','celebrate')
    then private.bsb_prayer_wall(request) else private.bsb_read_together(request) end;
$$;

-- Existing devices are opted out until their owner enables a category.
alter table public.bsb_push_subscriptions
  add column plan_alerts text[] not null default '{}' check (plan_alerts <@ array[
    'plan_invite','plan_reflection','plan_reply','plan_prayer','plan_answer','plan_encouragement']),
  add column plan_time time,
  add column last_plan_sent_on date;

-- Preserve the shape of game and friend events. The sender never needs to
-- fetch a group's name, a message, a private journal or a prayer body.
alter table public.bsb_push_events
  add column plan_group_id uuid references private.bsb_plan_groups(id) on delete cascade,
  add column plan_item_id uuid,
  drop constraint bsb_push_events_kind_check,
  drop constraint bsb_push_events_check1,
  add constraint bsb_push_events_source check (
    (plan_group_id is null and plan_item_id is null and (
      (kind='friend_request' and friendship_id is not null and challenge_id is null)
      or (kind in ('game_challenge','challenge_accepted') and challenge_id is not null and friendship_id is null)))
    or (plan_group_id is not null and friendship_id is null and challenge_id is null and (
      (kind='plan_invite' and plan_item_id is null)
      or (kind in ('plan_reflection','plan_reply','plan_prayer','plan_answer','plan_encouragement') and plan_item_id is not null)))
  );
create index bsb_push_events_plan on public.bsb_push_events(plan_group_id) where plan_group_id is not null;

create function private.bsb_queue_plan_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  room uuid := new.group_id;
  sender uuid;
  recipient uuid;
  item uuid;
  category text;
  creator uuid;
begin
  select host_id into creator from private.bsb_plan_groups where id=room;
  if tg_table_name='bsb_plan_members' then
    if new.status<>'invited' then return new; end if;
    sender := creator;
    recipient := new.user_id;
    category := 'plan_invite';
  elsif tg_table_name='bsb_plan_posts' then
    sender := new.author_id;
    item := new.id;
    if new.parent_id is null then category := 'plan_reflection';
    else
      category := 'plan_reply';
      select author_id into strict recipient from private.bsb_plan_posts where id=new.parent_id;
    end if;
  elsif tg_table_name='bsb_plan_prayers' then
    sender := new.author_id;
    item := new.id;
    if tg_op='INSERT' then category := 'plan_prayer';
    elsif new.answered_at is not null and old.answered_at is null then category := 'plan_answer';
    else return new;
    end if;
  elsif tg_table_name='bsb_plan_prayer_notes' then
    -- An author's update belongs to the thread. An answer already has its own alert.
    sender := new.author_id;
    item := new.id;
    select author_id into strict recipient from private.bsb_plan_prayers where id=new.prayer_id;
    category := 'plan_encouragement';
  else return new;
  end if;
  if sender is distinct from auth.uid() then return new; end if;
  insert into public.bsb_push_events(recipient_id,actor_id,kind,plan_group_id,plan_item_id,event_key)
    select m.user_id,sender,category,room,item,category||':'||room||':'||m.user_id||':'||coalesce(item::text,m.changed_at::text)
    from private.bsb_plan_members m
    where m.group_id=room and m.user_id<>sender and (recipient is null or m.user_id=recipient)
      and m.status=case when category='plan_invite' then 'invited' else 'joined' end
      and private.bsb_social_pair_allowed(sender,m.user_id)
      and private.bsb_social_pair_allowed(creator,m.user_id)
      and exists(select 1 from public.bsb_push_subscriptions s
        where s.user_id=m.user_id and s.enabled and category=any(s.plan_alerts))
    on conflict (event_key) do nothing;
  return new;
end $$;
revoke all on function private.bsb_queue_plan_alert() from public,anon,authenticated,service_role;
create trigger bsb_plan_invite_alert after insert or update of status on private.bsb_plan_members
  for each row execute function private.bsb_queue_plan_alert();
create trigger bsb_plan_reflection_alert after insert on private.bsb_plan_posts
  for each row execute function private.bsb_queue_plan_alert();
create trigger bsb_plan_prayer_alert after insert or update of answered_at on private.bsb_plan_prayers
  for each row execute function private.bsb_queue_plan_alert();
create trigger bsb_plan_encouragement_alert after insert on private.bsb_plan_prayer_notes
  for each row execute function private.bsb_queue_plan_alert();

-- Recheck the event after claim. Stale notifications must not survive a
-- deleted note, a cancelled invitation, a block, a suspension or a departure.
create function private.bsb_plan_push_allowed(event_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bsb_push_events e
    join private.bsb_plan_groups g on g.id=e.plan_group_id
    join private.bsb_plan_members sender on sender.group_id=g.id and sender.user_id=e.actor_id
    join private.bsb_plan_members recipient on recipient.group_id=g.id and recipient.user_id=e.recipient_id
    where e.id=event_id and e.status='processing' and sender.status='joined'
      and recipient.changed_at<=e.created_at and sender.changed_at<=e.created_at
      and private.bsb_social_pair_allowed(sender.user_id,recipient.user_id)
      and private.bsb_social_pair_allowed(g.host_id,sender.user_id)
      and private.bsb_social_pair_allowed(g.host_id,recipient.user_id)
      and case when e.kind='plan_invite' then
        recipient.status='invited' and sender.user_id=g.host_id and recipient.changed_at>now()-interval '7 days'
        and exists(select 1 from public.bsb_friendships f where f.status='accepted' and (
          (f.requester_id=sender.user_id and f.addressee_id=recipient.user_id)
          or (f.addressee_id=sender.user_id and f.requester_id=recipient.user_id)))
      else recipient.status='joined' and case
        when e.kind in ('plan_reflection','plan_reply') then exists (
          select 1 from private.bsb_plan_posts p where p.id=e.plan_item_id and p.group_id=g.id and p.author_id=sender.user_id)
        when e.kind in ('plan_prayer','plan_answer') then exists (
          select 1 from private.bsb_plan_prayers p where p.id=e.plan_item_id and p.group_id=g.id and p.author_id=sender.user_id
            and (e.kind='plan_answer')=(p.answered_at is not null))
        when e.kind='plan_encouragement' then exists (
          select 1 from private.bsb_plan_prayer_notes n where n.id=e.plan_item_id and n.group_id=g.id and n.author_id=sender.user_id)
        else false end
      end
  );
$$;
create function public.bsb_plan_push_allowed(event_id uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select private.bsb_plan_push_allowed(event_id);
$$;
revoke all on function private.bsb_plan_push_allowed(uuid), public.bsb_plan_push_allowed(uuid) from public,anon,authenticated;
grant execute on function private.bsb_plan_push_allowed(uuid), public.bsb_plan_push_allowed(uuid) to service_role;
