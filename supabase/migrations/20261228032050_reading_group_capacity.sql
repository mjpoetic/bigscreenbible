-- Preserve existing invite-link limits. New groups include the host in their capacity.
alter table private.bsb_plan_groups add column capacity integer not null default 20
  check (capacity between 2 and 100);
alter table private.bsb_plan_groups alter column capacity set default 100;

create or replace function private.bsb_plan_summary(g private.bsb_plan_groups) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id',g.id,'host',g.host_id,'name',g.name,'plan',g.plan,'starts',g.starts,
    'username',p.username,'displayName',p.display_name,'avatarKey',p.avatar_key,'celebrated',g.celebrated_at,'capacity',g.capacity)
  from public.bsb_profiles p where p.user_id=g.host_id;
$$;

-- Exclude the candidate when converting their own reservation to membership.
-- A null candidate counts every occupied seat for host capacity changes.
create or replace function private.bsb_plan_seats(g private.bsb_plan_groups, candidate uuid) returns bigint
language sql stable security invoker set search_path = '' as $$
  select count(*) from private.bsb_plan_members m
  where m.group_id=g.id and m.user_id is distinct from candidate and (
    m.status='joined' or (m.status='invited' and m.changed_at>now()-interval '7 days'
      and private.bsb_social_pair_allowed(g.host_id,m.user_id)
      and exists(select 1 from public.bsb_friendships f where f.status='accepted' and
        ((f.requester_id=g.host_id and f.addressee_id=m.user_id) or
         (f.addressee_id=g.host_id and f.requester_id=m.user_id))))
  );
$$;
revoke all on function private.bsb_plan_seats(private.bsb_plan_groups,uuid) from public, anon, authenticated;

create or replace function private.bsb_plan_has_space(g private.bsb_plan_groups, candidate uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select private.bsb_plan_seats(g,candidate) < g.capacity;
$$;

create or replace function private.bsb_read_together(request jsonb) returns jsonb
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
  requested_capacity integer;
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
      || case when request->>'rosterOnly'='true' then jsonb_build_object('posts','[]'::jsonb,'pending',true)
              else private.bsb_plan_discussion(room,actor,day_no,page_no) end;
  end if;

  -- Serialize changes by actor and group so last-place joins, revocation and
  -- parent deletion cannot race the membership and message checks.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  -- Use the profile screen's terms, matching whole words in longer writing.
  -- Private reflections and prayers never pass through this operation.
  if op in ('create','publish') and lower(content) ~ '\m(fuck|shit|cunt|nigger|faggot|heilhitler|killall)\M' then
    raise exception 'Please review your wording against the Community Standards before sharing.';
  end if;
  if op in ('create','resize') then
    if op='create' and not (request ? 'capacity') then
      requested_capacity := 100;
    elsif request->>'capacity' ~ '^([2-9]|[1-9][0-9]|100)$' then
      requested_capacity := (request->>'capacity')::integer;
    else
      raise exception 'Choose a group size from 2 to 100, including yourself.';
    end if;
  end if;
  if op='create' then
    if (select count(*) from private.bsb_plan_groups where host_id=actor)>=20 then
      raise exception 'You can host up to 20 reading groups.';
    end if;
    if char_length(content) not between 1 and 48 or content ~ '[[:cntrl:]]' then raise exception 'Enter a group name of 1–48 characters.'; end if;
    insert into private.bsb_plan_groups(host_id,name,plan,starts,capacity)
      values(actor,content,request->>'plan',(request->>'starts')::date,requested_capacity) returning id into room;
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
      raise exception 'All % places are taken or reserved for invited readers.',g.capacity;
    end if;
    insert into private.bsb_plan_members(group_id,user_id,status) values(room,actor,'joined')
      on conflict(group_id,user_id) do update set status='joined',changed_at=now();
    return jsonb_build_object('id',room);
  end if;
  if member.status is distinct from 'joined' then raise exception 'Join this group first.' using errcode='42501'; end if;

  if op='resize' and owning then
    if private.bsb_plan_seats(g,null)>requested_capacity then
      raise exception 'Choose enough places for current members and reserved invitations.';
    end if;
    update private.bsb_plan_groups set capacity=requested_capacity where id=room;
  elsif op='leave' and not owning then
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
      raise exception 'All % places are taken or reserved for invited readers.',g.capacity;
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

create or replace function private.bsb_prayer_wall(request jsonb) returns jsonb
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
    -- Older clients expect the first discussion page when leaving the wall.
    result := private.bsb_read_together(jsonb_build_object('actor',actor,'op','room','id',room,
      'rosterOnly',request->>'rosterOnly'='true'));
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

-- Group writes already hold the group row lock. Coalesce bursts per reader
-- and category without suppressing direct replies, answers or invitations.
create index bsb_push_plan_recent on public.bsb_push_events(plan_group_id,recipient_id,kind,created_at desc)
  where plan_group_id is not null;

create or replace function private.bsb_queue_plan_alert() returns trigger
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
      and (category not in ('plan_reflection','plan_prayer') or not exists (
        select 1 from public.bsb_push_events e
        where e.plan_group_id=room and e.recipient_id=m.user_id and e.kind=category
          and e.created_at>now()-interval '15 minutes'
      ))
    on conflict (event_key) do nothing;
  return new;
end $$;
