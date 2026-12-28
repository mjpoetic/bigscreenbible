create table if not exists public.bsb_user_sync (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  bookmarks jsonb not null default '[]'::jsonb,
  notes jsonb not null default '{}'::jsonb,
  highlights jsonb not null default '{}'::jsonb,
  history jsonb not null default '[]'::jsonb,
  streak jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.bsb_user_sync enable row level security;

drop policy if exists "Users can read own sync data" on public.bsb_user_sync;
create policy "Users can read own sync data"
  on public.bsb_user_sync
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own sync data" on public.bsb_user_sync;
create policy "Users can insert own sync data"
  on public.bsb_user_sync
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own sync data" on public.bsb_user_sync;
create policy "Users can update own sync data"
  on public.bsb_user_sync
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own sync data" on public.bsb_user_sync;
create policy "Users can delete own sync data"
  on public.bsb_user_sync
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.set_bsb_user_sync_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_bsb_user_sync_updated_at() from public, anon, authenticated;

drop trigger if exists bsb_user_sync_set_updated_at on public.bsb_user_sync;
create trigger bsb_user_sync_set_updated_at
  before update on public.bsb_user_sync
  for each row
  execute function public.set_bsb_user_sync_updated_at();

create table if not exists public.bsb_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z][a-z0-9_]{2,19}$')
    check (username not in (
      'admin',
      'administrator',
      'bigscreenbible',
      'big_screen_bible',
      'moderator',
      'staff',
      'support',
      'system'
    )),
  display_name text
    check (
      display_name is null
      or (
        display_name = btrim(display_name)
        and char_length(display_name) between 1 and 40
      )
    ),
  avatar_key text not null default 'initials',
  constraint bsb_profiles_avatar_key_check
    check (avatar_key in (
      'initials',
      'book',
      'sun',
      'flame',
      'bookmark',
      'quote',
      'cross',
      'heart',
      'star',
      'dove',
      'fish',
      'mountain',
      'leaf',
      'crown',
      'compass',
      'moon'
    )),
  is_discoverable boolean not null default true,
  allow_friend_requests boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.bsb_profiles
  drop constraint if exists bsb_profiles_avatar_key_check;
alter table public.bsb_profiles
  add constraint bsb_profiles_avatar_key_check
  check (avatar_key in (
    'initials',
    'book',
    'sun',
    'flame',
    'bookmark',
    'quote',
    'cross',
    'heart',
    'star',
    'dove',
    'fish',
    'mountain',
    'leaf',
    'crown',
    'compass',
    'moon'
  ));

comment on table public.bsb_profiles is
  'Signed-in social identities. Email addresses and private study data are intentionally excluded.';

alter table public.bsb_profiles enable row level security;

revoke all on table public.bsb_profiles from anon, authenticated;
grant select, insert, update on table public.bsb_profiles to authenticated;
grant select, insert, update, delete on table public.bsb_profiles to service_role;

drop policy if exists "Users can read own profile" on public.bsb_profiles;
drop policy if exists "Signed-in users can read discoverable profiles" on public.bsb_profiles;
drop policy if exists "Users can read permitted profiles" on public.bsb_profiles;
create policy "Users can read permitted profiles"
  on public.bsb_profiles
  for select
  to authenticated
  using (((select auth.uid()) = user_id) or is_discoverable);

drop policy if exists "Users can create own profile" on public.bsb_profiles;
create policy "Users can create own profile"
  on public.bsb_profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own profile" on public.bsb_profiles;
create policy "Users can update own profile"
  on public.bsb_profiles
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.set_bsb_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_bsb_profile_updated_at() from public, anon, authenticated;

drop trigger if exists bsb_profile_set_updated_at on public.bsb_profiles;
create trigger bsb_profile_set_updated_at
  before update on public.bsb_profiles
  for each row
  execute function public.set_bsb_profile_updated_at();

create index if not exists bsb_profiles_discoverable_username_pattern_idx
  on public.bsb_profiles (username text_pattern_ops)
  where is_discoverable;

create schema if not exists private;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.bsb_profile_accepts_friend_requests(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and target_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.bsb_profiles as target_profile
      where target_profile.user_id = target_user_id
        and target_profile.is_discoverable
        and target_profile.allow_friend_requests
    );
$$;

revoke all on function private.bsb_profile_accepts_friend_requests(uuid) from public, anon;
grant execute on function private.bsb_profile_accepts_friend_requests(uuid) to authenticated;

create table if not exists public.bsb_friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  check (
    (status = 'pending' and responded_at is null)
    or (status = 'accepted' and responded_at is not null)
  )
);

comment on table public.bsb_friendships is
  'Pending friend requests and accepted friendships. Only the two participating users can read each row.';

alter table public.bsb_friendships enable row level security;

revoke all on table public.bsb_friendships from anon, authenticated;
grant select, delete on table public.bsb_friendships to authenticated;
grant insert (requester_id, addressee_id) on table public.bsb_friendships to authenticated;
grant update (status, responded_at) on table public.bsb_friendships to authenticated;
grant select, insert, update, delete on table public.bsb_friendships to service_role;

create unique index if not exists bsb_friendships_user_pair_idx
  on public.bsb_friendships (
    least(requester_id, addressee_id),
    greatest(requester_id, addressee_id)
  );

create index if not exists bsb_friendships_requester_id_idx
  on public.bsb_friendships (requester_id);

create index if not exists bsb_friendships_addressee_id_idx
  on public.bsb_friendships (addressee_id);

create index if not exists bsb_friendships_incoming_pending_idx
  on public.bsb_friendships (addressee_id, created_at desc)
  where status = 'pending';

create index if not exists bsb_friendships_requester_accepted_idx
  on public.bsb_friendships (requester_id, updated_at desc)
  where status = 'accepted';

create index if not exists bsb_friendships_addressee_accepted_idx
  on public.bsb_friendships (addressee_id, updated_at desc)
  where status = 'accepted';

drop policy if exists "Participants can read friendships" on public.bsb_friendships;
create policy "Participants can read friendships"
  on public.bsb_friendships
  for select
  to authenticated
  using (
    (select auth.uid()) = requester_id
    or (select auth.uid()) = addressee_id
  );

drop policy if exists "Users can send permitted friend requests" on public.bsb_friendships;
create policy "Users can send permitted friend requests"
  on public.bsb_friendships
  for insert
  to authenticated
  with check (
    (select auth.uid()) = requester_id
    and requester_id <> addressee_id
    and status = 'pending'
    and responded_at is null
    and (select private.bsb_profile_accepts_friend_requests(addressee_id))
  );

drop policy if exists "Recipients can accept pending requests" on public.bsb_friendships;
create policy "Recipients can accept pending requests"
  on public.bsb_friendships
  for update
  to authenticated
  using (
    (select auth.uid()) = addressee_id
    and status = 'pending'
  )
  with check (
    (select auth.uid()) = addressee_id
    and status = 'accepted'
    and responded_at is not null
  );

drop policy if exists "Participants can remove friendships" on public.bsb_friendships;
create policy "Participants can remove friendships"
  on public.bsb_friendships
  for delete
  to authenticated
  using (
    (select auth.uid()) = requester_id
    or (select auth.uid()) = addressee_id
  );

create or replace function public.set_bsb_friendship_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_bsb_friendship_updated_at() from public, anon, authenticated;

drop trigger if exists bsb_friendship_set_updated_at on public.bsb_friendships;
create trigger bsb_friendship_set_updated_at
  before update on public.bsb_friendships
  for each row
  execute function public.set_bsb_friendship_updated_at();

drop policy if exists "Users can read permitted profiles" on public.bsb_profiles;
create policy "Users can read permitted profiles"
  on public.bsb_profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or is_discoverable
    or exists (
      select 1
      from public.bsb_friendships as relationship
      where (
        relationship.requester_id = (select auth.uid())
        and relationship.addressee_id = bsb_profiles.user_id
      ) or (
        relationship.addressee_id = (select auth.uid())
        and relationship.requester_id = bsb_profiles.user_id
      )
    )
  );

create or replace function private.bsb_users_are_friends(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and other_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.bsb_friendships as friendship
      where friendship.status = 'accepted'
        and (
          (
            friendship.requester_id = (select auth.uid())
            and friendship.addressee_id = other_user_id
          )
          or (
            friendship.addressee_id = (select auth.uid())
            and friendship.requester_id = other_user_id
          )
        )
    );
$$;

revoke all on function private.bsb_users_are_friends(uuid) from public, anon;
grant execute on function private.bsb_users_are_friends(uuid) to authenticated;

create table if not exists public.bsb_game_challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references auth.users(id) on delete cascade,
  challenged_id uuid not null references auth.users(id) on delete cascade,
  game_type text not null
    check (game_type in ('trivia', 'verse-order', 'reference-rush', 'book-sprint', 'who-said-it')),
  category text not null default 'Mixed'
    check (char_length(category) between 1 and 60),
  difficulty text not null default 'All'
    check (difficulty in ('All', 'Easy', 'Medium', 'Hard')),
  round_count smallint not null default 10,
  version text not null default 'BSB'
    check (version in ('ASV', 'BBE', 'BSB', 'KJV', 'WEB')),
  timed boolean not null default false,
  max_players smallint not null default 2
    check (max_players between 2 and 10),
  seed bigint not null default (floor(random() * 2147483646) + 1)::bigint
    check (seed between 1 and 2147483647),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'cancelled', 'completed')),
  responded_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (challenger_id <> challenged_id),
  check (
    (game_type = 'book-sprint' and round_count in (5, 10))
    or (game_type <> 'book-sprint' and round_count in (5, 10, 15, 20))
  ),
  check (expires_at > created_at),
  check (
    (status = 'pending' and responded_at is null and started_at is null and completed_at is null)
    or (
      status in ('accepted', 'declined', 'cancelled')
      and responded_at is not null
      and completed_at is null
    )
    or (
      status = 'completed'
      and responded_at is not null
      and started_at is not null
      and completed_at is not null
    )
  )
);

comment on table public.bsb_game_challenges is
  'Friend game rooms with shared live challenge configuration for two to ten players.';

alter table public.bsb_game_challenges
  add column if not exists max_players smallint not null default 2;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'bsb_game_challenges_max_players_check'
      and conrelid = 'public.bsb_game_challenges'::regclass
  ) then
    alter table public.bsb_game_challenges
      add constraint bsb_game_challenges_max_players_check
      check (max_players between 2 and 10);
  end if;
end
$$;

alter table public.bsb_game_challenges enable row level security;

revoke all on table public.bsb_game_challenges from anon, authenticated;
grant select on table public.bsb_game_challenges to authenticated;
grant insert (
  challenger_id,
  challenged_id,
  game_type,
  category,
  difficulty,
  round_count,
  version,
  timed,
  max_players
) on table public.bsb_game_challenges to authenticated;
grant update (status, responded_at) on table public.bsb_game_challenges to authenticated;
grant select, insert, update, delete on table public.bsb_game_challenges to service_role;

drop index if exists public.bsb_game_challenges_active_pair_idx;

create index if not exists bsb_game_challenges_challenger_idx
  on public.bsb_game_challenges (challenger_id, created_at desc);

create index if not exists bsb_game_challenges_challenged_idx
  on public.bsb_game_challenges (challenged_id, created_at desc);

create index if not exists bsb_game_challenges_incoming_pending_idx
  on public.bsb_game_challenges (challenged_id, created_at desc)
  where status = 'pending';

create index if not exists bsb_game_challenges_live_idx
  on public.bsb_game_challenges (updated_at desc)
  where status in ('accepted', 'completed');

drop policy if exists "Participants can read game challenges" on public.bsb_game_challenges;
create policy "Participants can read game challenges"
  on public.bsb_game_challenges
  for select
  to authenticated
  using (
    (select auth.uid()) = challenger_id
    or (select auth.uid()) = challenged_id
  );

drop policy if exists "Friends can create game challenges" on public.bsb_game_challenges;
create policy "Friends can create game challenges"
  on public.bsb_game_challenges
  for insert
  to authenticated
  with check (
    (select auth.uid()) = challenger_id
    and challenger_id <> challenged_id
    and status = 'pending'
    and responded_at is null
    and started_at is null
    and completed_at is null
    and expires_at > now()
    and (select private.bsb_users_are_friends(challenged_id))
  );

drop policy if exists "Recipients can answer game challenges" on public.bsb_game_challenges;
drop policy if exists "Challengers can cancel pending game challenges" on public.bsb_game_challenges;
drop policy if exists "Participants can answer or cancel game challenges" on public.bsb_game_challenges;
create policy "Participants can answer or cancel game challenges"
  on public.bsb_game_challenges
  for update
  to authenticated
  using (
    status in ('pending', 'accepted')
    and (
      (select auth.uid()) = challenged_id
      or (select auth.uid()) = challenger_id
    )
  )
  with check (
    (
      (select auth.uid()) = challenged_id
      and responded_at is not null
      and started_at is null
      and completed_at is null
      and (
        (status = 'accepted' and expires_at > now())
        or status = 'declined'
      )
    )
    or (
      (
        (select auth.uid()) = challenger_id
        or (select auth.uid()) = challenged_id
      )
      and status = 'cancelled'
      and responded_at is not null
      and completed_at is null
    )
  );

create or replace function private.expire_bsb_game_challenges_for_pair()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or (select auth.uid()) <> new.challenger_id then
    raise exception 'Only an authenticated challenger can expire prior invitations'
      using errcode = '42501';
  end if;

  update public.bsb_game_challenges as challenge
  set
    status = 'cancelled',
    responded_at = now()
  where challenge.status = 'pending'
    and challenge.expires_at <= now()
    and least(challenge.challenger_id, challenge.challenged_id)
      = least(new.challenger_id, new.challenged_id)
    and greatest(challenge.challenger_id, challenge.challenged_id)
      = greatest(new.challenger_id, new.challenged_id);

  return new;
end;
$$;

revoke execute on function private.expire_bsb_game_challenges_for_pair() from public, anon, authenticated;

drop trigger if exists bsb_game_challenge_expire_pair on public.bsb_game_challenges;
create trigger bsb_game_challenge_expire_pair
  before insert on public.bsb_game_challenges
  for each row
  execute function private.expire_bsb_game_challenges_for_pair();

create table if not exists public.bsb_game_challenge_players (
  challenge_id uuid not null references public.bsb_game_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_host boolean not null default false,
  invite_status text not null default 'invited'
    check (invite_status in ('invited', 'accepted', 'declined', 'left')),
  responded_at timestamptz,
  score integer not null default 0 check (score >= 0),
  progress smallint not null default 0 check (progress >= 0),
  ready boolean not null default false,
  completed_at timestamptz,
  elapsed_ms integer check (elapsed_ms is null or elapsed_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (challenge_id, user_id),
  check (completed_at is null or ready)
);

comment on table public.bsb_game_challenge_players is
  'Per-player room membership, invitation, ready state, score, progress, and completion.';

alter table public.bsb_game_challenge_players
  add column if not exists is_host boolean not null default false,
  add column if not exists invite_status text not null default 'invited',
  add column if not exists responded_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'bsb_game_challenge_players_invite_status_check'
      and conrelid = 'public.bsb_game_challenge_players'::regclass
  ) then
    alter table public.bsb_game_challenge_players
      add constraint bsb_game_challenge_players_invite_status_check
      check (invite_status in ('invited', 'accepted', 'declined', 'left'));
  end if;
end
$$;

-- The room-player backfill runs as a database migration without an end-user JWT.
-- Suspend runtime guards and notification hooks here; each trigger is recreated
-- below after the existing rows have been normalized.
drop trigger if exists bsb_game_room_validate_player on public.bsb_game_challenge_players;
drop trigger if exists bsb_game_challenge_sync_state on public.bsb_game_challenge_players;
drop trigger if exists bsb_game_room_player_enqueue_push on public.bsb_game_challenge_players;

update public.bsb_game_challenge_players as player
set
  is_host = player.user_id = challenge.challenger_id,
  invite_status = case
    when player.user_id = challenge.challenger_id then 'accepted'
    when challenge.status = 'pending' then 'invited'
    when challenge.status = 'declined' then 'declined'
    else 'accepted'
  end,
  responded_at = case
    when player.user_id = challenge.challenger_id then coalesce(player.responded_at, challenge.created_at)
    when challenge.status <> 'pending' then coalesce(player.responded_at, challenge.responded_at)
    else player.responded_at
  end
from public.bsb_game_challenges as challenge
where challenge.id = player.challenge_id
  and (
    player.is_host is distinct from (player.user_id = challenge.challenger_id)
    or (
      player.user_id = challenge.challenger_id
      and player.invite_status <> 'accepted'
    )
    or (
      player.user_id <> challenge.challenger_id
      and challenge.status = 'pending'
      and player.invite_status = 'accepted'
      and player.responded_at is null
    )
    or (
      player.user_id <> challenge.challenger_id
      and challenge.status <> 'pending'
      and player.invite_status = 'invited'
    )
  );

alter table public.bsb_game_challenge_players enable row level security;

revoke all on table public.bsb_game_challenge_players from anon, authenticated;
grant select on table public.bsb_game_challenge_players to authenticated;
grant insert (challenge_id, user_id) on table public.bsb_game_challenge_players to authenticated;
grant update (
  invite_status,
  responded_at,
  score,
  progress,
  ready,
  completed_at,
  elapsed_ms
) on table public.bsb_game_challenge_players to authenticated;
grant select, insert, update, delete on table public.bsb_game_challenge_players to service_role;

create index if not exists bsb_game_challenge_players_user_idx
  on public.bsb_game_challenge_players (user_id, updated_at desc);

create or replace function private.bsb_user_is_game_room_member(room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.bsb_game_challenge_players as player
      join public.bsb_game_challenges as room
        on room.id = player.challenge_id
      where player.challenge_id = room_id
        and player.user_id = (select auth.uid())
        and (
          player.invite_status = 'accepted'
          or (
            player.invite_status = 'invited'
            and room.status = 'pending'
            and room.expires_at > now()
          )
        )
    );
$$;

revoke all on function private.bsb_user_is_game_room_member(uuid) from public, anon;
grant execute on function private.bsb_user_is_game_room_member(uuid) to authenticated;

create or replace function private.bsb_users_share_game_room(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and other_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.bsb_game_challenge_players as self_player
      join public.bsb_game_challenges as room
        on room.id = self_player.challenge_id
      join public.bsb_game_challenge_players as other_player
        on other_player.challenge_id = self_player.challenge_id
      where self_player.user_id = (select auth.uid())
        and (
          self_player.invite_status = 'accepted'
          or (
            self_player.invite_status = 'invited'
            and room.status = 'pending'
            and room.expires_at > now()
          )
        )
        and other_player.user_id = other_user_id
        and (
          other_player.invite_status = 'accepted'
          or (
            other_player.invite_status = 'invited'
            and room.status = 'pending'
            and room.expires_at > now()
          )
        )
    );
$$;

revoke all on function private.bsb_users_share_game_room(uuid) from public, anon;
grant execute on function private.bsb_users_share_game_room(uuid) to authenticated;

drop policy if exists "Participants can read game challenges" on public.bsb_game_challenges;
drop policy if exists "Room members can read game challenges" on public.bsb_game_challenges;
create policy "Room members can read game challenges"
  on public.bsb_game_challenges
  for select
  to authenticated
  using ((select private.bsb_user_is_game_room_member(id)));

drop policy if exists "Participants can answer or cancel game challenges" on public.bsb_game_challenges;
drop policy if exists "Hosts can cancel game rooms" on public.bsb_game_challenges;
create policy "Hosts can cancel game rooms"
  on public.bsb_game_challenges
  for update
  to authenticated
  using (
    (select auth.uid()) = challenger_id
    and status in ('pending', 'accepted')
  )
  with check (
    (select auth.uid()) = challenger_id
    and status = 'cancelled'
    and responded_at is not null
    and completed_at is null
  );

drop policy if exists "Participants can read challenge players" on public.bsb_game_challenge_players;
drop policy if exists "Room members can read challenge players" on public.bsb_game_challenge_players;
create policy "Room members can read challenge players"
  on public.bsb_game_challenge_players
  for select
  to authenticated
  using ((select private.bsb_user_is_game_room_member(challenge_id)));

drop policy if exists "Hosts can invite room players" on public.bsb_game_challenge_players;
create policy "Hosts can invite room players"
  on public.bsb_game_challenge_players
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.bsb_game_challenges as room
      where room.id = challenge_id
        and room.challenger_id = (select auth.uid())
        and room.status = 'pending'
        and room.expires_at > now()
    )
    and (
      user_id = (select auth.uid())
      or (select private.bsb_users_are_friends(user_id))
    )
  );

drop policy if exists "Players can update own live challenge state" on public.bsb_game_challenge_players;
drop policy if exists "Players can update own room state" on public.bsb_game_challenge_players;
create policy "Players can update own room state"
  on public.bsb_game_challenge_players
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can read permitted profiles" on public.bsb_profiles;
create policy "Users can read permitted profiles"
  on public.bsb_profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or is_discoverable
    or exists (
      select 1
      from public.bsb_friendships as relationship
      where (
        relationship.requester_id = (select auth.uid())
        and relationship.addressee_id = bsb_profiles.user_id
      ) or (
        relationship.addressee_id = (select auth.uid())
        and relationship.requester_id = bsb_profiles.user_id
      )
    )
    or (select private.bsb_users_share_game_room(bsb_profiles.user_id))
  );

create or replace function private.validate_bsb_game_room_player_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  active_player_count integer;
begin
  if tg_op = 'INSERT' then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  elsif old.invite_status is distinct from new.invite_status
    or old.ready is distinct from new.ready
  then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  else
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id;
  end if;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or (select auth.uid()) <> room.challenger_id then
      raise exception 'Only the room host can invite players'
        using errcode = '42501';
    end if;
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Players can only be invited to an open room'
        using errcode = '23514';
    end if;
    if new.user_id <> room.challenger_id
      and not (select private.bsb_users_are_friends(new.user_id))
    then
      raise exception 'Only accepted friends can be invited'
        using errcode = '42501';
    end if;

    select count(*)
    into active_player_count
    from public.bsb_game_challenge_players as player
    where player.challenge_id = new.challenge_id
      and player.invite_status in ('invited', 'accepted');

    if active_player_count >= room.max_players then
      raise exception 'That game room is full'
        using errcode = '23514';
    end if;

    new.is_host = new.user_id = room.challenger_id;
    new.invite_status = case when new.is_host then 'accepted' else 'invited' end;
    new.responded_at = case when new.is_host then now() else null end;
    new.ready = false;
    new.score = 0;
    new.progress = 0;
    new.completed_at = null;
    new.elapsed_ms = null;
    return new;
  end if;

  if old.challenge_id <> new.challenge_id
    or old.user_id <> new.user_id
    or old.is_host <> new.is_host
  then
    raise exception 'Room player identity cannot be changed'
      using errcode = '23514';
  end if;
  if (select auth.uid()) is null or (select auth.uid()) <> new.user_id then
    raise exception 'Players can only update their own room state'
      using errcode = '42501';
  end if;

  if old.invite_status <> new.invite_status then
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
    if not (
      (old.invite_status = 'invited' and new.invite_status in ('accepted', 'declined'))
      or (old.invite_status = 'accepted' and not old.is_host and new.invite_status = 'left')
    ) then
      raise exception 'That room invitation transition is not allowed'
        using errcode = '23514';
    end if;
    new.responded_at = now();
    new.ready = false;
  end if;

  if new.ready and new.invite_status <> 'accepted' then
    raise exception 'Only accepted room players can be ready'
      using errcode = '23514';
  end if;

  if room.status = 'pending' then
    if new.score <> old.score
      or new.progress <> old.progress
      or new.completed_at is distinct from old.completed_at
      or new.elapsed_ms is distinct from old.elapsed_ms
    then
      raise exception 'Scores cannot change before the room starts'
        using errcode = '23514';
    end if;
  elsif room.status = 'accepted' then
    if new.invite_status <> 'accepted' then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
  else
    raise exception 'That game room is no longer active'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke execute on function private.validate_bsb_game_room_player_change() from public, anon, authenticated;

drop trigger if exists bsb_game_room_validate_player on public.bsb_game_challenge_players;
create trigger bsb_game_room_validate_player
  before insert or update on public.bsb_game_challenge_players
  for each row
  execute function private.validate_bsb_game_room_player_change();

create or replace function private.create_bsb_game_challenge_players()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or (select auth.uid()) <> new.challenger_id then
    raise exception 'A challenge can only create rows for its authenticated challenger'
      using errcode = '42501';
  end if;

  insert into public.bsb_game_challenge_players (
    challenge_id,
    user_id,
    is_host,
    invite_status,
    responded_at
  )
  values
    (new.id, new.challenger_id, true, 'accepted', now()),
    (new.id, new.challenged_id, false, 'invited', null);

  return new;
end;
$$;

revoke execute on function private.create_bsb_game_challenge_players() from public, anon, authenticated;

drop trigger if exists bsb_game_challenge_create_players on public.bsb_game_challenges;
create trigger bsb_game_challenge_create_players
  after insert on public.bsb_game_challenges
  for each row
  execute function private.create_bsb_game_challenge_players();

create or replace function public.set_bsb_game_challenge_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_bsb_game_challenge_updated_at() from public, anon, authenticated;

drop trigger if exists bsb_game_challenge_set_updated_at on public.bsb_game_challenges;
create trigger bsb_game_challenge_set_updated_at
  before update on public.bsb_game_challenges
  for each row
  execute function public.set_bsb_game_challenge_updated_at();

drop trigger if exists bsb_game_challenge_player_set_updated_at on public.bsb_game_challenge_players;
create trigger bsb_game_challenge_player_set_updated_at
  before update on public.bsb_game_challenge_players
  for each row
  execute function public.set_bsb_game_challenge_updated_at();

create or replace function private.sync_bsb_game_challenge_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or (select auth.uid()) <> new.user_id then
    raise exception 'Players can only update their own challenge state'
      using errcode = '42501';
  end if;

  if new.completed_at is null or old.completed_at is not null then
    return new;
  end if;

  perform 1
  from public.bsb_game_challenges as challenge
  where challenge.id = new.challenge_id
  for update;

  update public.bsb_game_challenges as challenge
  set
    status = 'completed',
    completed_at = now()
  where challenge.id = new.challenge_id
    and challenge.status = 'accepted'
    and challenge.started_at is not null
    and not exists (
      select 1
      from public.bsb_game_challenge_players as player
      where player.challenge_id = new.challenge_id
        and player.invite_status = 'accepted'
        and player.completed_at is null
    );

  return new;
end;
$$;

revoke execute on function private.sync_bsb_game_challenge_state() from public, anon, authenticated;

drop trigger if exists bsb_game_challenge_sync_state on public.bsb_game_challenge_players;
create trigger bsb_game_challenge_sync_state
  after update on public.bsb_game_challenge_players
  for each row
  execute function private.sync_bsb_game_challenge_state();

create or replace function public.start_bsb_game_room(room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  accepted_count integer;
  unready_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before starting a game room'
      using errcode = '42501';
  end if;

  select *
  into room
  from public.bsb_game_challenges as challenge
  where challenge.id = room_id
  for update;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = 'P0002';
  end if;
  if room.challenger_id <> (select auth.uid()) then
    raise exception 'Only the room host can start the game'
      using errcode = '42501';
  end if;
  if room.status <> 'pending' or room.expires_at <= now() then
    raise exception 'That game room is no longer open'
      using errcode = '23514';
  end if;

  select
    count(*) filter (where player.invite_status = 'accepted'),
    count(*) filter (
      where player.invite_status = 'accepted'
        and not player.ready
    )
  into accepted_count, unready_count
  from public.bsb_game_challenge_players as player
  where player.challenge_id = room_id;

  if accepted_count < 2 then
    raise exception 'At least two players must join before the game starts'
      using errcode = '23514';
  end if;
  if accepted_count > room.max_players then
    raise exception 'That game room has too many players'
      using errcode = '23514';
  end if;
  if unready_count > 0 then
    raise exception 'Every joined player must be ready'
      using errcode = '23514';
  end if;

  update public.bsb_game_challenges as challenge
  set
    status = 'accepted',
    responded_at = now(),
    started_at = now()
  where challenge.id = room_id;

  return room_id;
end;
$$;

revoke all on function public.start_bsb_game_room(uuid) from public, anon, service_role;
grant execute on function public.start_bsb_game_room(uuid) to authenticated;

create or replace function public.create_bsb_game_room(
  invitee_ids uuid[],
  room_game_type text,
  room_category text,
  room_difficulty text,
  room_round_count smallint,
  room_version text,
  room_timed boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  host_id uuid := (select auth.uid());
  normalized_invitees uuid[];
  room_id uuid;
begin
  if host_id is null then
    raise exception 'Sign in before creating a game room'
      using errcode = '42501';
  end if;

  select array_agg(invitee_id order by invitee_id)
  into normalized_invitees
  from (
    select distinct invitee_id
    from unnest(coalesce(invitee_ids, array[]::uuid[])) as invitee_id
    where invitee_id is not null
      and invitee_id <> host_id
  ) as unique_invitees;

  if coalesce(cardinality(normalized_invitees), 0) < 1 then
    raise exception 'Invite at least one friend'
      using errcode = '23514';
  end if;
  if cardinality(normalized_invitees) > 9 then
    raise exception 'Game rooms support up to ten players'
      using errcode = '23514';
  end if;
  if exists (
    select 1
    from unnest(normalized_invitees) as invitee_id
    where not (select private.bsb_users_are_friends(invitee_id))
  ) then
    raise exception 'Only accepted friends can be invited'
      using errcode = '42501';
  end if;

  insert into public.bsb_game_challenges (
    challenger_id,
    challenged_id,
    game_type,
    category,
    difficulty,
    round_count,
    version,
    timed,
    max_players
  )
  values (
    host_id,
    normalized_invitees[1],
    room_game_type,
    room_category,
    room_difficulty,
    room_round_count,
    room_version,
    room_timed,
    cardinality(normalized_invitees) + 1
  )
  returning id into room_id;

  insert into public.bsb_game_challenge_players (challenge_id, user_id)
  select room_id, invitee_id
  from unnest(normalized_invitees[2:cardinality(normalized_invitees)]) as invitee_id;

  return room_id;
end;
$$;

revoke all on function public.create_bsb_game_room(uuid[], text, text, text, smallint, text, boolean)
  from public, anon, service_role;
grant execute on function public.create_bsb_game_room(uuid[], text, text, text, smallint, text, boolean)
  to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'bsb_game_challenges'
  ) then
    alter publication supabase_realtime add table public.bsb_game_challenges;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'bsb_game_challenge_players'
  ) then
    alter publication supabase_realtime add table public.bsb_game_challenge_players;
  end if;
end;
$$;

create or replace function private.bsb_game_room_id_from_topic(topic text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when topic ~ '^bsb-game-room:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      then split_part(topic, ':', 2)::uuid
    else null
  end;
$$;

revoke all on function private.bsb_game_room_id_from_topic(text) from public, anon;
grant execute on function private.bsb_game_room_id_from_topic(text) to authenticated;

drop policy if exists "Room members can receive game room realtime" on realtime.messages;
create policy "Room members can receive game room realtime"
  on realtime.messages
  for select
  to authenticated
  using (
    "private"
    and extension in ('presence', 'broadcast')
    and (
      select private.bsb_user_is_game_room_member(
        private.bsb_game_room_id_from_topic((select realtime.topic()))
      )
    )
  );

drop policy if exists "Room members can send game room realtime" on realtime.messages;
create policy "Room members can send game room realtime"
  on realtime.messages
  for insert
  to authenticated
  with check (
    "private"
    and extension in ('presence', 'broadcast')
    and (
      select private.bsb_user_is_game_room_member(
        private.bsb_game_room_id_from_topic((select realtime.topic()))
      )
    )
  );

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

create table if not exists public.bsb_verse_of_day_cache (
  cache_date date primary key,
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed')),
  reference text,
  verse_text text,
  source_url text,
  published_at timestamptz,
  fetched_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.bsb_verse_of_day_cache enable row level security;

create extension if not exists vector with schema extensions;

create table if not exists public.bsb_semantic_passages (
  chunk_key text primary key check (char_length(chunk_key) between 8 and 160),
  translation text not null default 'WEB' check (translation = 'WEB'),
  book text not null check (char_length(book) between 2 and 40),
  chapter integer not null check (chapter between 1 and 150),
  start_verse integer not null check (start_verse between 1 and 176),
  end_verse integer not null check (end_verse between start_verse and 176),
  reference text not null check (char_length(reference) between 5 and 100),
  content text not null check (char_length(content) between 10 and 4000),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  corpus_version text not null check (corpus_version ~ '^[0-9a-f]{64}$'),
  embedding_model text not null default 'gte-small' check (embedding_model = 'gte-small'),
  embedding extensions.vector(384) not null,
  updated_at timestamptz not null default now(),
  unique (translation, book, chapter, start_verse, end_verse)
);

alter table public.bsb_semantic_passages enable row level security;

revoke all on table public.bsb_semantic_passages from anon, authenticated;
grant select, insert, update, delete on table public.bsb_semantic_passages to service_role;

create index if not exists bsb_semantic_passages_reference_idx
  on public.bsb_semantic_passages (book, chapter, start_verse);

create index if not exists bsb_semantic_passages_embedding_idx
  on public.bsb_semantic_passages
  using hnsw (embedding vector_ip_ops);

create or replace function public.match_bsb_semantic_passages(
  query_embedding extensions.vector(384),
  match_threshold double precision default 0.55,
  match_count integer default 12
)
returns table (
  chunk_key text,
  reference text,
  start_ref text,
  content text,
  similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    passage.chunk_key,
    passage.reference,
    passage.book || ' ' || passage.chapter || ':' || passage.start_verse as start_ref,
    passage.content,
    -(passage.embedding operator(extensions.<#>) query_embedding) as similarity
  from public.bsb_semantic_passages as passage
  where -(passage.embedding operator(extensions.<#>) query_embedding) >= greatest(match_threshold, 0.0)
  order by passage.embedding operator(extensions.<#>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

revoke execute on function public.match_bsb_semantic_passages(
  extensions.vector,
  double precision,
  integer
) from public, anon, authenticated;
grant execute on function public.match_bsb_semantic_passages(
  extensions.vector,
  double precision,
  integer
) to service_role;

create table if not exists public.bsb_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  endpoint text not null unique check (char_length(endpoint) between 20 and 4096),
  p256dh text not null check (char_length(p256dh) between 20 and 512),
  auth text not null check (char_length(auth) between 8 and 256),
  device_token_hash text not null unique check (char_length(device_token_hash) = 64),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 100),
  morning_time time not null default '07:00',
  evening_enabled boolean not null default true,
  evening_time time not null default '18:00',
  friend_request_notifications boolean not null default true,
  game_challenge_notifications boolean not null default true,
  challenge_accepted_notifications boolean not null default true,
  enabled boolean not null default true,
  last_opened_at timestamptz not null default now(),
  last_morning_sent_on date,
  last_evening_sent_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.bsb_push_subscriptions
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists friend_request_notifications boolean not null default true,
  add column if not exists game_challenge_notifications boolean not null default true,
  add column if not exists challenge_accepted_notifications boolean not null default true;

alter table public.bsb_push_subscriptions enable row level security;

revoke all on table public.bsb_push_subscriptions from anon, authenticated;
grant select, insert, update, delete on table public.bsb_push_subscriptions to service_role;

create index if not exists bsb_push_subscriptions_enabled_idx
  on public.bsb_push_subscriptions (enabled, updated_at);

create index if not exists bsb_push_subscriptions_user_enabled_idx
  on public.bsb_push_subscriptions (user_id, updated_at)
  where enabled = true and user_id is not null;

create or replace function public.set_bsb_push_subscription_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_bsb_push_subscription_updated_at() from public, anon, authenticated;

drop trigger if exists bsb_push_subscription_set_updated_at on public.bsb_push_subscriptions;
create trigger bsb_push_subscription_set_updated_at
  before update on public.bsb_push_subscriptions
  for each row
  execute function public.set_bsb_push_subscription_updated_at();

create table if not exists public.bsb_push_events (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('friend_request', 'game_challenge', 'challenge_accepted')),
  friendship_id uuid references public.bsb_friendships(id) on delete cascade,
  challenge_id uuid references public.bsb_game_challenges(id) on delete cascade,
  event_key text not null unique check (char_length(event_key) between 20 and 160),
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent')),
  attempts smallint not null default 0 check (attempts between 0 and 20),
  available_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (recipient_id <> actor_id),
  check (
    (kind = 'friend_request' and friendship_id is not null and challenge_id is null)
    or (kind in ('game_challenge', 'challenge_accepted') and challenge_id is not null and friendship_id is null)
  )
);

alter table public.bsb_push_events enable row level security;

revoke all on table public.bsb_push_events from anon, authenticated;
grant select, insert, update, delete on table public.bsb_push_events to service_role;

create index if not exists bsb_push_events_delivery_idx
  on public.bsb_push_events (available_at, created_at)
  where status in ('pending', 'processing');

create index if not exists bsb_push_events_recipient_idx
  on public.bsb_push_events (recipient_id, created_at desc);

create index if not exists bsb_push_events_actor_idx
  on public.bsb_push_events (actor_id, created_at desc);

create index if not exists bsb_push_events_friendship_idx
  on public.bsb_push_events (friendship_id)
  where friendship_id is not null;

create index if not exists bsb_push_events_challenge_idx
  on public.bsb_push_events (challenge_id)
  where challenge_id is not null;

create or replace function public.set_bsb_push_event_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_bsb_push_event_updated_at() from public, anon, authenticated;

drop trigger if exists bsb_push_event_set_updated_at on public.bsb_push_events;
create trigger bsb_push_event_set_updated_at
  before update on public.bsb_push_events
  for each row
  execute function public.set_bsb_push_event_updated_at();

create or replace function private.enqueue_bsb_social_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room_host_id uuid;
begin
  if tg_table_name = 'bsb_friendships' then
    if tg_op = 'INSERT' and new.status = 'pending' then
      insert into public.bsb_push_events (
        recipient_id,
        actor_id,
        kind,
        friendship_id,
        event_key
      )
      values (
        new.addressee_id,
        new.requester_id,
        'friend_request',
        new.id,
        'friend_request:' || new.id::text
      )
      on conflict (event_key) do nothing;
    end if;
  elsif tg_table_name = 'bsb_game_challenge_players' then
    if tg_op = 'INSERT' then
      if new.invite_status = 'invited' then
        select challenge.challenger_id
        into room_host_id
        from public.bsb_game_challenges as challenge
        where challenge.id = new.challenge_id;

        insert into public.bsb_push_events (
          recipient_id,
          actor_id,
          kind,
          challenge_id,
          event_key
        )
        values (
          new.user_id,
          room_host_id,
          'game_challenge',
          new.challenge_id,
          'game_challenge:' || new.challenge_id::text || ':' || new.user_id::text
        )
        on conflict (event_key) do nothing;
      end if;
    elsif
      tg_op = 'UPDATE'
      and old.invite_status = 'invited'
      and new.invite_status = 'accepted'
    then
      select challenge.challenger_id
      into room_host_id
      from public.bsb_game_challenges as challenge
      where challenge.id = new.challenge_id;

      insert into public.bsb_push_events (
        recipient_id,
        actor_id,
        kind,
        challenge_id,
        event_key
      )
      values (
        room_host_id,
        new.user_id,
        'challenge_accepted',
        new.challenge_id,
        'challenge_accepted:' || new.challenge_id::text || ':' || new.user_id::text
      )
      on conflict (event_key) do nothing;
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function private.enqueue_bsb_social_push_event() from public, anon, authenticated, service_role;

drop trigger if exists bsb_friendship_enqueue_push on public.bsb_friendships;
create trigger bsb_friendship_enqueue_push
  after insert on public.bsb_friendships
  for each row
  execute function private.enqueue_bsb_social_push_event();

drop trigger if exists bsb_game_challenge_enqueue_push on public.bsb_game_challenges;
drop trigger if exists bsb_game_room_player_enqueue_push on public.bsb_game_challenge_players;
create trigger bsb_game_room_player_enqueue_push
  after insert or update of invite_status on public.bsb_game_challenge_players
  for each row
  execute function private.enqueue_bsb_social_push_event();


-- Add Android FCM delivery alongside web push and APNs.
begin;
alter table public.bsb_push_subscriptions
  add column if not exists transport text not null default 'web',
  add column if not exists fcm_token text,
  add column if not exists apns_token text,
  add column if not exists apns_environment text,
  alter column p256dh drop not null,
  alter column auth drop not null;
alter table public.bsb_push_subscriptions
  drop constraint if exists bsb_push_transport_check;
alter table public.bsb_push_subscriptions
  add constraint bsb_push_transport_check check (
    (transport = 'web' and p256dh is not null and auth is not null
      and apns_token is null and apns_environment is null and fcm_token is null)
    or
    (transport = 'apns' and p256dh is null and auth is null
      and apns_token is not null and apns_token ~ '^[a-f0-9]+$' and char_length(apns_token) between 32 and 512 and char_length(apns_token) % 2 = 0
      and apns_environment is not null and apns_environment in ('development', 'production')
      and fcm_token is null and endpoint = 'apns:' || apns_environment || ':' || apns_token)
    or
    (transport = 'fcm' and p256dh is null and auth is null
      and apns_token is null and apns_environment is null
      and fcm_token is not null and char_length(fcm_token) between 32 and 4092 and fcm_token ~ '^[A-Za-z0-9_:-]+$'
      and endpoint = 'fcm:' || fcm_token)
  );
commit;

-- Social safety migration 20261011024750
-- Social consent, reports, blocks, and moderator-only suspension.
create table public.bsb_social_consents (
 user_id uuid primary key references auth.users(id) on delete cascade,
 terms_version text not null check (terms_version = '2026-10-10'),
 accepted_at timestamptz not null default now()
);
create table public.bsb_user_blocks (
 blocker_id uuid not null references auth.users(id) on delete cascade,
 blocked_id uuid not null references auth.users(id) on delete cascade,
 username_snapshot text not null default '',
 created_at timestamptz not null default now(),
 primary key (blocker_id, blocked_id), check (blocker_id <> blocked_id)
);
create index bsb_user_blocks_reverse_idx on public.bsb_user_blocks(blocked_id, blocker_id);
create table public.bsb_social_reports (
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reported_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check (reason in ('harassment','hate','sexual','impersonation','spam','other')),
 details text not null default '' check (char_length(details) <= 1000),
 profile_snapshot jsonb not null default '{}'::jsonb,
 status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 check (reporter_id <> reported_id)
);
create index bsb_social_reports_queue_idx on public.bsb_social_reports(status, created_at);
create index bsb_social_reports_reporter_idx on public.bsb_social_reports(reporter_id, created_at);
create index bsb_social_reports_reported_idx on public.bsb_social_reports(reported_id);
create table private.bsb_social_suspensions (
 user_id uuid primary key references auth.users(id) on delete cascade,
 reason text not null,
 created_at timestamptz not null default now()
);
revoke all on private.bsb_social_suspensions from public, anon, authenticated;
grant all on private.bsb_social_suspensions to service_role;
alter table public.bsb_social_consents enable row level security;
alter table public.bsb_user_blocks enable row level security;
alter table public.bsb_social_reports enable row level security;
revoke all on public.bsb_social_consents, public.bsb_user_blocks, public.bsb_social_reports from public, anon, authenticated;
grant select on public.bsb_social_consents, public.bsb_user_blocks to authenticated;
grant insert(user_id, terms_version) on public.bsb_social_consents to authenticated;
grant insert(blocker_id, blocked_id), delete on public.bsb_user_blocks to authenticated;
grant insert(reporter_id, reported_id, reason, details) on public.bsb_social_reports to authenticated;
grant all on public.bsb_social_consents, public.bsb_user_blocks, public.bsb_social_reports to service_role;
create policy "Read own social consent" on public.bsb_social_consents for select to authenticated using (user_id = (select auth.uid()));
create policy "Accept own social terms" on public.bsb_social_consents for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Read own blocks" on public.bsb_user_blocks for select to authenticated using (blocker_id = (select auth.uid()));
create policy "Block for yourself" on public.bsb_user_blocks for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "Unblock for yourself" on public.bsb_user_blocks for delete to authenticated using (blocker_id = (select auth.uid()));
create policy "Report for yourself" on public.bsb_social_reports for insert to authenticated with check (reporter_id = (select auth.uid()));

create function private.bsb_social_active(person_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.bsb_social_consents where user_id=person_id and terms_version='2026-10-10')
 and not exists(select 1 from private.bsb_social_suspensions where user_id=person_id);
$$;
create function private.bsb_social_pair_allowed(first_id uuid, second_id uuid) returns boolean language sql volatile security definer set search_path = '' as $$
 select private.bsb_social_active(first_id) and private.bsb_social_active(second_id)
 and not exists(select 1 from public.bsb_user_blocks where (blocker_id=first_id and blocked_id=second_id) or (blocker_id=second_id and blocked_id=first_id));
$$;
create function private.bsb_social_room_allowed(room_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select private.bsb_social_active((select auth.uid())) and not exists (
 select 1 from public.bsb_game_challenge_players player where player.challenge_id=room_id
 and player.invite_status in ('accepted','invited')
 and not private.bsb_social_pair_allowed((select auth.uid()), player.user_id));
$$;
revoke all on function private.bsb_social_active(uuid), private.bsb_social_pair_allowed(uuid,uuid), private.bsb_social_room_allowed(uuid) from public, anon;
grant execute on function private.bsb_social_active(uuid), private.bsb_social_pair_allowed(uuid,uuid), private.bsb_social_room_allowed(uuid) to authenticated;

create policy "Social safety profile visibility" on public.bsb_profiles as restrictive for select to authenticated
 using (user_id=(select auth.uid()) or private.bsb_social_pair_allowed((select auth.uid()),user_id));
create policy "Social safety requests" on public.bsb_friendships as restrictive for all to authenticated
 using (private.bsb_social_pair_allowed(requester_id,addressee_id)) with check (private.bsb_social_pair_allowed(requester_id,addressee_id));
create policy "Social safety rooms" on public.bsb_game_challenges as restrictive for all to authenticated
 using (private.bsb_social_room_allowed(id)) with check (private.bsb_social_room_allowed(id));
create policy "Social safety players" on public.bsb_game_challenge_players as restrictive for all to authenticated
 using (private.bsb_social_room_allowed(challenge_id)) with check (private.bsb_social_room_allowed(challenge_id));

create function private.bsb_validate_social_profile() returns trigger language plpgsql security definer set search_path = '' as $$
 declare normalized text;
 begin
 if not private.bsb_social_active(new.user_id) then raise exception 'Accept the Community Standards before saving your social profile, or contact support if social access is suspended.' using errcode='42501'; end if;
 normalized := lower(regexp_replace(new.username || ' ' || coalesce(new.display_name,''), '[^a-z ]', '', 'g'));
 if normalized ~ '(fuck|shit|cunt|nigger|faggot|heilhitler|killall)' then raise exception 'Choose a respectful username and display name.' using errcode='23514'; end if;
 return new;
 end;
$$;
create trigger bsb_validate_social_profile before insert or update on public.bsb_profiles for each row execute function private.bsb_validate_social_profile();

create function private.bsb_validate_social_action() returns trigger language plpgsql security definer set search_path = '' as $$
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
create trigger bsb_validate_block before insert on public.bsb_user_blocks for each row execute function private.bsb_validate_social_action();
create trigger bsb_validate_report before insert on public.bsb_social_reports for each row execute function private.bsb_validate_social_action();

create function private.bsb_enforce_block() returns trigger language plpgsql security definer set search_path = '' as $$
 begin
 delete from public.bsb_friendships where (requester_id=new.blocker_id and addressee_id=new.blocked_id) or (requester_id=new.blocked_id and addressee_id=new.blocker_id);
 -- Cancel shared rooms to end both direct and group contact immediately.
 update public.bsb_game_challenges room set status='cancelled', responded_at=coalesce(responded_at,now()) where room.status in ('pending','accepted')
 and exists(select 1 from public.bsb_game_challenge_players where challenge_id=room.id and user_id=new.blocker_id)
 and exists(select 1 from public.bsb_game_challenge_players where challenge_id=room.id and user_id=new.blocked_id);
 delete from public.bsb_push_events where (actor_id=new.blocker_id and recipient_id=new.blocked_id) or (actor_id=new.blocked_id and recipient_id=new.blocker_id);
 return new;
 end;
$$;
create trigger bsb_enforce_block after insert on public.bsb_user_blocks for each row execute function private.bsb_enforce_block();
revoke all on function private.bsb_validate_social_profile(),private.bsb_validate_social_action(),private.bsb_enforce_block() from public, anon, authenticated;

create or replace function private.bsb_profile_accepts_friend_requests(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and private.bsb_social_pair_allowed((select auth.uid()), target_user_id)
    and target_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.bsb_profiles as target_profile
      where target_profile.user_id = target_user_id
        and target_profile.is_discoverable
        and target_profile.allow_friend_requests
    );
$$;

create or replace function private.bsb_users_are_friends(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and private.bsb_social_pair_allowed((select auth.uid()), other_user_id)
    and other_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.bsb_friendships as friendship
      where friendship.status = 'accepted'
        and (
          (
            friendship.requester_id = (select auth.uid())
            and friendship.addressee_id = other_user_id
          )
          or (
            friendship.addressee_id = (select auth.uid())
            and friendship.requester_id = other_user_id
          )
        )
    );
$$;

create or replace function private.bsb_user_is_game_room_member(room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and private.bsb_social_room_allowed(room_id)
    and exists (
      select 1
      from public.bsb_game_challenge_players as player
      join public.bsb_game_challenges as room
        on room.id = player.challenge_id
      where player.challenge_id = room_id
        and player.user_id = (select auth.uid())
        and room.status <> 'cancelled'
        and (
          player.invite_status = 'accepted'
          or (
            player.invite_status = 'invited'
            and room.status = 'pending'
            and room.expires_at > now()
          )
        )
    );
$$;

create or replace function private.bsb_users_share_game_room(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and private.bsb_social_pair_allowed((select auth.uid()), other_user_id)
    and other_user_id <> (select auth.uid())
    and exists (
      select 1
      from public.bsb_game_challenge_players as self_player
      join public.bsb_game_challenges as room
        on room.id = self_player.challenge_id
      join public.bsb_game_challenge_players as other_player
        on other_player.challenge_id = self_player.challenge_id
      where self_player.user_id = (select auth.uid())
        and (
          self_player.invite_status = 'accepted'
          or (
            self_player.invite_status = 'invited'
            and room.status = 'pending'
            and room.expires_at > now()
          )
        )
        and other_player.user_id = other_user_id
        and (
          other_player.invite_status = 'accepted'
          or (
            other_player.invite_status = 'invited'
            and room.status = 'pending'
            and room.expires_at > now()
          )
        )
    );
$$;

create function private.bsb_validate_social_game() returns trigger language plpgsql security definer set search_path = '' as $$
 declare other_id uuid;
 begin
 if tg_table_name='bsb_game_challenges' then
 if new.status <> 'cancelled' then
 perform pg_advisory_xact_lock(hashtextextended(least(new.challenger_id,new.challenged_id)::text || greatest(new.challenger_id,new.challenged_id)::text,1));
 end if;
 elsif tg_table_name='bsb_game_challenge_players' then
 for other_id in select user_id from public.bsb_game_challenge_players where challenge_id=new.challenge_id and user_id<>new.user_id order by user_id loop
 perform pg_advisory_xact_lock(hashtextextended(least(new.user_id,other_id)::text || greatest(new.user_id,other_id)::text,1));
 end loop;
 end if;
 if tg_table_name='bsb_game_challenges' then
 if new.status <> 'cancelled' and (not private.bsb_social_pair_allowed(new.challenger_id,new.challenged_id) or not private.bsb_social_room_allowed(new.id)) then
 raise exception 'Social access is unavailable for this room.' using errcode='42501'; end if;
 else
 if new.invite_status in ('accepted','invited') and (not private.bsb_social_active(new.user_id) or not private.bsb_social_room_allowed(new.challenge_id)) then
 raise exception 'Social access is unavailable for this player.' using errcode='42501'; end if;
 if exists(select 1 from public.bsb_game_challenge_players other where other.challenge_id=new.challenge_id and other.user_id<>new.user_id and other.invite_status in ('accepted','invited') and not private.bsb_social_pair_allowed(new.user_id,other.user_id)) then
 raise exception 'These players cannot share a room.' using errcode='42501'; end if;
 end if;
 return new;
 end;
$$;
create trigger bsb_validate_social_room before insert or update on public.bsb_game_challenges for each row execute function private.bsb_validate_social_game();
create trigger bsb_validate_social_player before insert or update on public.bsb_game_challenge_players for each row execute function private.bsb_validate_social_game();
revoke all on function private.bsb_validate_social_game() from public, anon, authenticated;

-- Moderator suspension also terminates existing social contact and queued pushes.
create function private.bsb_enforce_social_suspension() returns trigger language plpgsql security definer set search_path = '' as $$
 begin
 update public.bsb_game_challenges room set status='cancelled', responded_at=coalesce(responded_at,now())
 where room.status in ('pending','accepted') and exists(select 1 from public.bsb_game_challenge_players where challenge_id=room.id and user_id=new.user_id);
 delete from public.bsb_push_events where actor_id=new.user_id or recipient_id=new.user_id;
 return new;
 end;
$$;
create trigger bsb_enforce_social_suspension after insert on private.bsb_social_suspensions for each row execute function private.bsb_enforce_social_suspension();
revoke all on function private.bsb_enforce_social_suspension() from public, anon, authenticated;

-- Invoker wrappers expose only purpose-specific safety checks.
create function public.bsb_social_access_allowed() returns boolean language sql stable security invoker set search_path = '' as $$
 select private.bsb_social_active((select auth.uid()));
$$;
revoke all on function public.bsb_social_access_allowed() from public, anon;
grant execute on function public.bsb_social_access_allowed() to authenticated;
grant usage on schema private to service_role;
grant execute on function private.bsb_social_active(uuid), private.bsb_social_pair_allowed(uuid,uuid) to service_role;
create function public.bsb_social_push_allowed(actor_id uuid, recipient_id uuid) returns boolean language sql stable security invoker set search_path = '' as $$
 select private.bsb_social_pair_allowed(actor_id,recipient_id);
$$;
revoke all on function public.bsb_social_push_allowed(uuid,uuid) from public, anon, authenticated;
grant execute on function public.bsb_social_push_allowed(uuid,uuid) to service_role;

create function private.bsb_validate_social_friendship() returns trigger language plpgsql security definer set search_path = '' as $$
 begin
 perform pg_advisory_xact_lock(hashtextextended(least(new.requester_id,new.addressee_id)::text || greatest(new.requester_id,new.addressee_id)::text,1));
 if not private.bsb_social_pair_allowed(new.requester_id,new.addressee_id) then
 raise exception 'This friendship is unavailable. Review your Community Standards acceptance and blocked list.' using errcode='42501'; end if;
 return new;
 end;
$$;
create trigger bsb_validate_social_friendship before insert or update on public.bsb_friendships for each row execute function private.bsb_validate_social_friendship();
revoke all on function private.bsb_validate_social_friendship() from public, anon, authenticated;

-- Moderation dashboard migration 20261011062241
-- Access is granted separately to verified operator accounts; no email-based JWT trust.
create table private.bsb_social_moderators (
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table private.bsb_social_moderators enable row level security;
revoke all on private.bsb_social_moderators from public, anon, authenticated;
grant all on private.bsb_social_moderators to service_role;

alter table public.bsb_social_reports add column updated_at timestamptz not null default now();
create table private.bsb_moderation_history (
 id uuid primary key default gen_random_uuid(),
 report_id uuid not null references public.bsb_social_reports(id) on delete cascade,
 moderator_id uuid references auth.users(id) on delete set null,
 action text not null check (action in ('review','resolve','dismiss','note','suspend','restore_access','remove_profile')),
 note text not null check (char_length(note) between 1 and 2000),
 before_state jsonb not null,
 after_state jsonb not null,
 created_at timestamptz not null default now()
);
create index bsb_moderation_history_report_idx on private.bsb_moderation_history(report_id,created_at);
alter table private.bsb_moderation_history enable row level security;
revoke all on private.bsb_moderation_history from public, anon, authenticated;
grant select,insert on private.bsb_moderation_history to service_role;

create function private.bsb_moderation(operator_id uuid, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 operation text := coalesce(payload->>'action','queue');
 item public.bsb_social_reports%rowtype;
 prior jsonb; later jsonb; profile jsonb;
 response jsonb; items jsonb; total integer; counts jsonb;
 filter_status text := coalesce(payload->>'status','active');
 filter_reason text := coalesce(payload->>'reason','all');
 search_text text := left(coalesce(payload->>'search',''),100);
 page_number integer := greatest(0,least(coalesce((payload->>'page')::integer,0),20000));
 note_text text := btrim(coalesce(payload->>'note',''));
begin
 if operator_id is null or not exists(select 1 from private.bsb_social_moderators where user_id=operator_id) then
  raise exception 'Moderator access required' using errcode='42501';
 end if;
 if not exists(select 1 from auth.sessions where id=(payload->>'session_id')::uuid and user_id=operator_id) then
  raise exception 'Sign in again before moderating' using errcode='42501';
 end if;
 if operation='access' then return jsonb_build_object('allowed',true); end if;
 if operation='queue' then
  if filter_status not in ('active','all','open','reviewing','resolved','dismissed') or filter_reason not in ('all','harassment','hate','sexual','impersonation','spam','other') then
   raise exception 'Invalid queue filter' using errcode='22023';
  end if;
  select jsonb_object_agg(status,n) into counts from (select status,count(*) n from public.bsb_social_reports group by status) q;
  select count(*) into total from public.bsb_social_reports r
   left join public.bsb_profiles p on p.user_id=r.reported_id
   where (filter_status='all' or (filter_status='active' and r.status in ('open','reviewing')) or r.status=filter_status)
   and (filter_reason='all' or r.reason=filter_reason)
   and (search_text='' or position(lower(search_text) in lower(coalesce(p.username,'') || ' ' || coalesce(p.display_name,'') || ' ' || coalesce(r.profile_snapshot->>'username',''))) > 0);
  select coalesce(jsonb_agg(row_data order by created_at,id),'[]'::jsonb) into items from (
   select r.created_at,r.id,jsonb_build_object('id',r.id,'reason',r.reason,'details',r.details,'status',r.status,'created_at',r.created_at,'updated_at',r.updated_at,
    'reported_name',coalesce(nullif(p.display_name,''),p.username,r.profile_snapshot->>'username','Removed profile'),
    'reported_username',coalesce(p.username,r.profile_snapshot->>'username',''),'suspended',s.user_id is not null) row_data
   from public.bsb_social_reports r left join public.bsb_profiles p on p.user_id=r.reported_id
   left join private.bsb_social_suspensions s on s.user_id=r.reported_id
   where (filter_status='all' or (filter_status='active' and r.status in ('open','reviewing')) or r.status=filter_status)
   and (filter_reason='all' or r.reason=filter_reason)
   and (search_text='' or position(lower(search_text) in lower(coalesce(p.username,'') || ' ' || coalesce(p.display_name,'') || ' ' || coalesce(r.profile_snapshot->>'username',''))) > 0)
   order by r.created_at,r.id limit 25 offset page_number*25
  ) q;
  return jsonb_build_object('items',items,'total',total,'counts',coalesce(counts,'{}'::jsonb),'page',page_number);
 end if;
 select * into item from public.bsb_social_reports where id=(payload->>'report_id')::uuid for update;
 if not found then raise exception 'Report no longer exists' using errcode='P0002'; end if;
 if operation <> 'detail' then
  if operation not in ('review','resolve','dismiss','note','suspend','restore_access','remove_profile') then raise exception 'Invalid action' using errcode='22023'; end if;
  if char_length(note_text) not between 1 and 2000 then raise exception 'Add a note of 1–2000 characters' using errcode='22023'; end if;
  if payload->>'expected_updated_at' is null or item.updated_at is distinct from (payload->>'expected_updated_at')::timestamptz then
   raise exception 'This report changed. Reload it before acting.' using errcode='40001';
  end if;
  if operation in ('suspend','restore_access','remove_profile') and exists(select 1 from private.bsb_social_moderators where user_id=item.reported_id) then
   raise exception 'Operator accounts require review in the administrator dashboard' using errcode='42501';
  end if;
  select to_jsonb(p) into profile from public.bsb_profiles p where user_id=item.reported_id;
  prior := jsonb_build_object('status',item.status,'profile',profile,'suspension',(select to_jsonb(s) from private.bsb_social_suspensions s where user_id=item.reported_id));
  if operation='suspend' then
   insert into private.bsb_social_suspensions(user_id,reason) values(item.reported_id,note_text)
   on conflict(user_id) do update set reason=excluded.reason;
  elsif operation='restore_access' then
   delete from private.bsb_social_suspensions where user_id=item.reported_id;
  elsif operation='remove_profile' then
   delete from public.bsb_profiles where user_id=item.reported_id;
  end if;
  update public.bsb_social_reports set
   status=case operation when 'review' then 'reviewing' when 'resolve' then 'resolved' when 'dismiss' then 'dismissed' else status end,
   reviewed_at=case when operation in ('resolve','dismiss') then now() when operation='review' then null else reviewed_at end,
   updated_at=clock_timestamp()
   where id=item.id returning * into item;
  select to_jsonb(p) into profile from public.bsb_profiles p where user_id=item.reported_id;
  later := jsonb_build_object('status',item.status,'profile',profile,'suspension',(select to_jsonb(s) from private.bsb_social_suspensions s where user_id=item.reported_id));
  insert into private.bsb_moderation_history(report_id,moderator_id,action,note,before_state,after_state)
   values(item.id,operator_id,operation,note_text,prior,later);
 end if;
 return jsonb_build_object('report',to_jsonb(item),
  'profile',(select jsonb_build_object('user_id',p.user_id,'username',p.username,'display_name',p.display_name) from public.bsb_profiles p where user_id=item.reported_id),
  'reporter',(select jsonb_build_object('username',p.username,'display_name',p.display_name) from public.bsb_profiles p where user_id=item.reporter_id),
  'target_is_moderator',exists(select 1 from private.bsb_social_moderators where user_id=item.reported_id),
  'suspension',(select jsonb_build_object('reason',s.reason,'created_at',s.created_at) from private.bsb_social_suspensions s where user_id=item.reported_id),
  'history',coalesce((select jsonb_agg(jsonb_build_object('action',h.action,'note',h.note,'created_at',h.created_at,'moderator_id',h.moderator_id,'moderator_name',coalesce(nullif(p.display_name,''),p.username,h.moderator_id::text,'Deleted moderator')) order by h.created_at desc,h.id) from private.bsb_moderation_history h left join public.bsb_profiles p on p.user_id=h.moderator_id where report_id=item.id),'[]'::jsonb));
end;
$$;
revoke all on function private.bsb_moderation(uuid,jsonb) from public,anon,authenticated;
grant execute on function private.bsb_moderation(uuid,jsonb) to service_role;
create function public.bsb_moderation(operator_id uuid,payload jsonb) returns jsonb
language sql security invoker set search_path = '' as $$select private.bsb_moderation(operator_id,payload);$$;
revoke all on function public.bsb_moderation(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.bsb_moderation(uuid,jsonb) to service_role;

-- Moderator audit account deletion index
create index bsb_moderation_history_moderator_idx on private.bsb_moderation_history(moderator_id);

-- Moderator MFA enforcement
create or replace function private.bsb_moderation(operator_id uuid, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 operation text := coalesce(payload->>'action','queue');
 item public.bsb_social_reports%rowtype;
 prior jsonb; later jsonb; profile jsonb;
 response jsonb; items jsonb; total integer; counts jsonb;
 filter_status text := coalesce(payload->>'status','active');
 filter_reason text := coalesce(payload->>'reason','all');
 search_text text := left(coalesce(payload->>'search',''),100);
 page_number integer := greatest(0,least(coalesce((payload->>'page')::integer,0),20000));
 note_text text := btrim(coalesce(payload->>'note',''));
 mfa_ok boolean;
begin
 if operator_id is null or not exists(select 1 from private.bsb_social_moderators where user_id=operator_id) then
  raise exception 'Moderator access required' using errcode='42501';
 end if;
 if not exists(select 1 from auth.sessions where id=(payload->>'session_id')::uuid and user_id=operator_id and (not_after is null or not_after > now())) then
  raise exception 'Sign in again before moderating' using errcode='42501';
 end if;
 -- The Edge Function supplies assurance/timestamp only from a verified JWT.
 mfa_ok := coalesce(payload->>'assurance'='aal2',false)
  and coalesce((payload->>'mfa_verified_at')::double precision,0) between extract(epoch from now())-900 and extract(epoch from now())+30
  and exists(select 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id
   where s.id=(payload->>'session_id')::uuid and s.user_id=operator_id and s.aal='aal2'
   and f.user_id=operator_id and f.status='verified' and f.factor_type='totp');
 if operation='access' then return jsonb_build_object('allowed',true,'mfa_required',not mfa_ok); end if;
 if not mfa_ok then raise exception 'Verify your authenticator code to continue moderating' using errcode='28000'; end if;
 if operation='queue' then
  if filter_status not in ('active','all','open','reviewing','resolved','dismissed') or filter_reason not in ('all','harassment','hate','sexual','impersonation','spam','other') then
   raise exception 'Invalid queue filter' using errcode='22023';
  end if;
  select jsonb_object_agg(status,n) into counts from (select status,count(*) n from public.bsb_social_reports group by status) q;
  select count(*) into total from public.bsb_social_reports r
   left join public.bsb_profiles p on p.user_id=r.reported_id
   where (filter_status='all' or (filter_status='active' and r.status in ('open','reviewing')) or r.status=filter_status)
   and (filter_reason='all' or r.reason=filter_reason)
   and (search_text='' or position(lower(search_text) in lower(coalesce(p.username,'') || ' ' || coalesce(p.display_name,'') || ' ' || coalesce(r.profile_snapshot->>'username',''))) > 0);
  select coalesce(jsonb_agg(row_data order by created_at,id),'[]'::jsonb) into items from (
   select r.created_at,r.id,jsonb_build_object('id',r.id,'reason',r.reason,'details',r.details,'status',r.status,'created_at',r.created_at,'updated_at',r.updated_at,
    'reported_name',coalesce(nullif(p.display_name,''),p.username,r.profile_snapshot->>'username','Removed profile'),
    'reported_username',coalesce(p.username,r.profile_snapshot->>'username',''),'suspended',s.user_id is not null) row_data
   from public.bsb_social_reports r left join public.bsb_profiles p on p.user_id=r.reported_id
   left join private.bsb_social_suspensions s on s.user_id=r.reported_id
   where (filter_status='all' or (filter_status='active' and r.status in ('open','reviewing')) or r.status=filter_status)
   and (filter_reason='all' or r.reason=filter_reason)
   and (search_text='' or position(lower(search_text) in lower(coalesce(p.username,'') || ' ' || coalesce(p.display_name,'') || ' ' || coalesce(r.profile_snapshot->>'username',''))) > 0)
   order by r.created_at,r.id limit 25 offset page_number*25
  ) q;
  return jsonb_build_object('items',items,'total',total,'counts',coalesce(counts,'{}'::jsonb),'page',page_number,'alerts',private.bsb_moderation_email_delivery(jsonb_build_object('action','status')));
 end if;
 select * into item from public.bsb_social_reports where id=(payload->>'report_id')::uuid for update;
 if not found then raise exception 'Report no longer exists' using errcode='P0002'; end if;
 if operation <> 'detail' then
  if operation not in ('review','resolve','dismiss','note','suspend','restore_access','remove_profile') then raise exception 'Invalid action' using errcode='22023'; end if;
  if char_length(note_text) not between 1 and 2000 then raise exception 'Add a note of 1–2000 characters' using errcode='22023'; end if;
  if payload->>'expected_updated_at' is null or item.updated_at is distinct from (payload->>'expected_updated_at')::timestamptz then
   raise exception 'This report changed. Reload it before acting.' using errcode='40001';
  end if;
  if operation in ('suspend','restore_access','remove_profile') and exists(select 1 from private.bsb_social_moderators where user_id=item.reported_id) then
   raise exception 'Operator accounts require review in the administrator dashboard' using errcode='42501';
  end if;
  select to_jsonb(p) into profile from public.bsb_profiles p where user_id=item.reported_id;
  prior := jsonb_build_object('status',item.status,'profile',profile,'suspension',(select to_jsonb(s) from private.bsb_social_suspensions s where user_id=item.reported_id));
  if operation='suspend' then
   insert into private.bsb_social_suspensions(user_id,reason) values(item.reported_id,note_text)
   on conflict(user_id) do update set reason=excluded.reason;
  elsif operation='restore_access' then
   delete from private.bsb_social_suspensions where user_id=item.reported_id;
  elsif operation='remove_profile' then
   delete from public.bsb_profiles where user_id=item.reported_id;
  end if;
  update public.bsb_social_reports set
   status=case operation when 'review' then 'reviewing' when 'resolve' then 'resolved' when 'dismiss' then 'dismissed' else status end,
   reviewed_at=case when operation in ('resolve','dismiss') then now() when operation='review' then null else reviewed_at end,
   updated_at=clock_timestamp()
   where id=item.id returning * into item;
  select to_jsonb(p) into profile from public.bsb_profiles p where user_id=item.reported_id;
  later := jsonb_build_object('status',item.status,'profile',profile,'suspension',(select to_jsonb(s) from private.bsb_social_suspensions s where user_id=item.reported_id));
  insert into private.bsb_moderation_history(report_id,moderator_id,action,note,before_state,after_state)
   values(item.id,operator_id,operation,note_text,prior,later);
 end if;
 return jsonb_build_object('report',to_jsonb(item),
  'profile',(select jsonb_build_object('user_id',p.user_id,'username',p.username,'display_name',p.display_name) from public.bsb_profiles p where user_id=item.reported_id),
  'reporter',(select jsonb_build_object('username',p.username,'display_name',p.display_name) from public.bsb_profiles p where user_id=item.reporter_id),
  'target_is_moderator',exists(select 1 from private.bsb_social_moderators where user_id=item.reported_id),
  'suspension',(select jsonb_build_object('reason',s.reason,'created_at',s.created_at) from private.bsb_social_suspensions s where user_id=item.reported_id),
  'history',coalesce((select jsonb_agg(jsonb_build_object('action',h.action,'note',h.note,'created_at',h.created_at,'moderator_id',h.moderator_id,'moderator_name',coalesce(nullif(p.display_name,''),p.username,h.moderator_id::text,'Deleted moderator')) order by h.created_at desc,h.id) from private.bsb_moderation_history h left join public.bsb_profiles p on p.user_id=h.moderator_id where report_id=item.id),'[]'::jsonb));
end;
$$;

-- Private moderation email delivery
-- Private delivery state. Recipient configuration is applied separately by an administrator.
create table private.bsb_moderation_email_settings (
 singleton boolean primary key default true check(singleton),
 recipient text, enabled boolean not null default false,
 last_success timestamptz, last_failure timestamptz, last_error text
);
insert into private.bsb_moderation_email_settings(singleton) values(true);
create table private.bsb_moderation_email_batches (
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('new','daily','test')),
 reminder_day date, recipient text not null, report_count integer not null, backlog_count integer not null,
 created_at timestamptz not null default now(), available_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','processing','sent','failed')),
 attempts integer not null default 0, lease_id uuid, lease_until timestamptz,
 provider_id text, last_error text
);
create unique index bsb_moderation_email_daily_idx on private.bsb_moderation_email_batches(reminder_day) where kind='daily';
create index bsb_moderation_email_pending_idx on private.bsb_moderation_email_batches(status,available_at);
create table private.bsb_moderation_email_events (
 id uuid primary key default gen_random_uuid(), report_id uuid unique references public.bsb_social_reports(id) on delete cascade,
 batch_id uuid references private.bsb_moderation_email_batches(id), created_at timestamptz not null default now()
);
create index bsb_moderation_email_events_batch_idx on private.bsb_moderation_email_events(batch_id);
alter table private.bsb_moderation_email_settings enable row level security;
alter table private.bsb_moderation_email_batches enable row level security;
alter table private.bsb_moderation_email_events enable row level security;
revoke all on private.bsb_moderation_email_settings,private.bsb_moderation_email_batches,private.bsb_moderation_email_events from public,anon,authenticated;
grant all on private.bsb_moderation_email_settings,private.bsb_moderation_email_batches,private.bsb_moderation_email_events to service_role;
create function private.bsb_enqueue_moderation_email() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into private.bsb_moderation_email_events(report_id) values(new.id); return new; end;
$$;
revoke all on function private.bsb_enqueue_moderation_email() from public,anon,authenticated,service_role;
create trigger bsb_report_email_after_insert after insert on public.bsb_social_reports for each row execute function private.bsb_enqueue_moderation_email();
-- Include the existing backlog once; do not modify any report.
insert into private.bsb_moderation_email_events(report_id) select id from public.bsb_social_reports where status in ('open','reviewing');
create function private.bsb_moderation_email_delivery(payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 settings private.bsb_moderation_email_settings%rowtype;
 batch private.bsb_moderation_email_batches%rowtype;
 event_ids uuid[]; backlog integer; operation text:=payload->>'action'; local_day date:=(now() at time zone 'America/New_York')::date;
begin
 select * into settings from private.bsb_moderation_email_settings where singleton for update;
 if operation='status' then
  return jsonb_build_object('enabled',settings.enabled,'recipient',settings.recipient,'last_success',settings.last_success,'last_failure',settings.last_failure,'last_error',settings.last_error,
   'failed',(select count(*) from private.bsb_moderation_email_batches where status='failed'),
   'pending',(select count(*) from private.bsb_moderation_email_events e left join private.bsb_moderation_email_batches b on b.id=e.batch_id where b.status is null or b.status in ('pending','processing')));
 end if;
 if operation='claim' then
  if not settings.enabled or settings.recipient is null then return null; end if;
  update private.bsb_moderation_email_batches set status='failed',last_error='Delivery needs administrator review'
   where status in ('pending','processing') and (attempts>=6 or created_at < now()-interval '20 hours') and (lease_until is null or lease_until<now());
  -- A live lease prevents two scheduler invocations from sending concurrently.
  if exists(select 1 from private.bsb_moderation_email_batches where status='processing' and lease_until>now()) then return null; end if;
  select * into batch from private.bsb_moderation_email_batches where status in ('pending','processing') and available_at<=now() and (lease_until is null or lease_until<now()) order by created_at,id limit 1 for update;
  if not found then
   select count(*) into backlog from public.bsb_social_reports where status in ('open','reviewing');
   select array_agg(id) into event_ids from (select id from private.bsb_moderation_email_events where batch_id is null order by created_at,id limit 500) e;
   if coalesce(array_length(event_ids,1),0)>0 then
    insert into private.bsb_moderation_email_batches(kind,recipient,report_count,backlog_count) values('new',settings.recipient,array_length(event_ids,1),backlog) returning * into batch;
    update private.bsb_moderation_email_events set batch_id=batch.id where id=any(event_ids);
   elsif backlog>0 and extract(hour from now() at time zone 'America/New_York')>=9 and not exists(select 1 from private.bsb_moderation_email_batches where kind='daily' and reminder_day=local_day) then
    insert into private.bsb_moderation_email_batches(kind,reminder_day,recipient,report_count,backlog_count) values('daily',local_day,settings.recipient,0,backlog) returning * into batch;
   else return null;
   end if;
  end if;
  update private.bsb_moderation_email_batches set status='processing',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes' where id=batch.id returning * into batch;
  return jsonb_build_object('id',batch.id,'lease_id',batch.lease_id,'kind',batch.kind,'recipient',batch.recipient,'report_count',batch.report_count,'backlog_count',batch.backlog_count);
 elsif operation='finish' then
  select * into batch from private.bsb_moderation_email_batches where id=(payload->>'id')::uuid and lease_id=(payload->>'lease_id')::uuid and status='processing' for update;
  if not found then raise exception 'Delivery lease changed' using errcode='40001'; end if;
  if payload->>'result'='accepted' then
   update private.bsb_moderation_email_batches set status='sent',provider_id=left(payload->>'provider_id',100),lease_until=null,last_error=null where id=batch.id;
   update private.bsb_moderation_email_settings set last_success=now(),last_error=null where singleton;
  elsif payload->>'result'='failed' then
   update private.bsb_moderation_email_batches set status=case when attempts>=6 then 'failed' else 'pending' end,
    available_at=now()+make_interval(mins=>least(60,power(2,attempts)::integer)),lease_until=null,last_error=left(payload->>'error',100) where id=batch.id;
   update private.bsb_moderation_email_settings set last_failure=now(),last_error=left(payload->>'error',100) where singleton;
  else raise exception 'Invalid delivery result' using errcode='22023'; end if;
  return jsonb_build_object('recorded',true);
 else raise exception 'Invalid delivery action' using errcode='22023'; end if;
end;
$$;
revoke all on function private.bsb_moderation_email_delivery(jsonb) from public,anon,authenticated;
grant execute on function private.bsb_moderation_email_delivery(jsonb) to service_role;
create function public.bsb_moderation_email_delivery(payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.bsb_moderation_email_delivery(payload);$$;
revoke all on function public.bsb_moderation_email_delivery(jsonb) from public,anon,authenticated;
grant execute on function public.bsb_moderation_email_delivery(jsonb) to service_role;
-- Reuse the existing protected scheduler credentials without exposing them or changing push delivery.
do $$
declare existing_command text;
begin
 select command into existing_command from cron.job where jobname='bsb-send-daily-push';
 if existing_command is null or position('send-push-notifications' in existing_command)=0 or position('x-push-cron-secret' in existing_command)=0 then
  raise exception 'Protected scheduler configuration missing';
 end if;
 perform cron.schedule('bsb-moderation-alerts','*/5 * * * *',replace(existing_command,'send-push-notifications','moderation-alerts'));
end;
$$;

-- Puzzle game challenges 20261024161817
-- Identical generated puzzles and resumable player state for the three puzzle games.
alter table public.bsb_game_challenges
  drop constraint bsb_game_challenges_game_type_check;
alter table public.bsb_game_challenges
  add constraint bsb_game_challenges_game_type_check
  check (game_type in ('trivia', 'verse-order', 'reference-rush', 'book-sprint', 'who-said-it', 'word-search', 'crossword', 'hidden-word'));
alter table public.bsb_game_challenges
  add column puzzle jsonb check (puzzle is null or (jsonb_typeof(puzzle) = 'object' and octet_length(puzzle::text) <= 200000));
alter table public.bsb_game_challenge_players
  add column puzzle_state jsonb check (puzzle_state is null or (jsonb_typeof(puzzle_state) = 'object' and octet_length(puzzle_state::text) <= 200000));
grant update (puzzle_state) on public.bsb_game_challenge_players to authenticated;

create or replace function private.create_bsb_puzzle_room(
  invitee_ids uuid[],
  room_game_type text,
  room_category text,
  room_difficulty text,
  room_round_count smallint,
  room_version text,
  room_timed boolean,
  room_puzzle jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  host_id uuid := (select auth.uid());
  normalized_invitees uuid[];
  room_id uuid;
begin
  if host_id is null then
    raise exception 'Sign in before creating a game room'
      using errcode = '42501';
  end if;

  select array_agg(invitee_id order by invitee_id)
  into normalized_invitees
  from (
    select distinct invitee_id
    from unnest(coalesce(invitee_ids, array[]::uuid[])) as invitee_id
    where invitee_id is not null
      and invitee_id <> host_id
  ) as unique_invitees;

  if coalesce(cardinality(normalized_invitees), 0) < 1 then
    raise exception 'Invite at least one friend'
      using errcode = '23514';
  end if;
  if cardinality(normalized_invitees) > 9 then
    raise exception 'Game rooms support up to ten players'
      using errcode = '23514';
  end if;
  if exists (
    select 1
    from unnest(normalized_invitees) as invitee_id
    where not (select private.bsb_users_are_friends(invitee_id))
  ) then
    raise exception 'Only accepted friends can be invited'
      using errcode = '42501';
  end if;

  if room_game_type not in ('word-search', 'crossword', 'hidden-word')
    or room_puzzle is null or jsonb_typeof(room_puzzle) <> 'object'
    or room_puzzle->>'type' is distinct from room_game_type
    or octet_length(room_puzzle::text) > 200000
  then
    raise exception 'Invalid shared puzzle' using errcode = '23514';
  end if;

  insert into public.bsb_game_challenges (
    challenger_id,
    challenged_id,
    game_type,
    category,
    difficulty,
    round_count,
    version,
    timed,
    max_players,
    puzzle
  )
  values (
    host_id,
    normalized_invitees[1],
    room_game_type,
    room_category,
    room_difficulty,
    room_round_count,
    room_version,
    room_timed,
    cardinality(normalized_invitees) + 1,
    room_puzzle
  )
  returning id into room_id;

  insert into public.bsb_game_challenge_players (challenge_id, user_id)
  select room_id, invitee_id
  from unnest(normalized_invitees[2:cardinality(normalized_invitees)]) as invitee_id;

  return room_id;
end;
$$;

revoke all on function private.create_bsb_puzzle_room(uuid[], text, text, text, smallint, text, boolean, jsonb)
  from public, anon, service_role;
grant execute on function private.create_bsb_puzzle_room(uuid[], text, text, text, smallint, text, boolean, jsonb)
  to authenticated;

create or replace function private.validate_bsb_game_room_player_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  active_player_count integer;
begin
  if tg_op = 'INSERT' then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  elsif old.invite_status is distinct from new.invite_status
    or old.ready is distinct from new.ready
  then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  else
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id;
  end if;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or (select auth.uid()) <> room.challenger_id then
      raise exception 'Only the room host can invite players'
        using errcode = '42501';
    end if;
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Players can only be invited to an open room'
        using errcode = '23514';
    end if;
    if new.user_id <> room.challenger_id
      and not (select private.bsb_users_are_friends(new.user_id))
    then
      raise exception 'Only accepted friends can be invited'
        using errcode = '42501';
    end if;

    select count(*)
    into active_player_count
    from public.bsb_game_challenge_players as player
    where player.challenge_id = new.challenge_id
      and player.invite_status in ('invited', 'accepted');

    if active_player_count >= room.max_players then
      raise exception 'That game room is full'
        using errcode = '23514';
    end if;

    new.is_host = new.user_id = room.challenger_id;
    new.invite_status = case when new.is_host then 'accepted' else 'invited' end;
    new.responded_at = case when new.is_host then now() else null end;
    new.ready = false;
    new.score = 0;
    new.progress = 0;
    new.completed_at = null;
    new.elapsed_ms = null;
    return new;
  end if;

  if old.challenge_id <> new.challenge_id
    or old.user_id <> new.user_id
    or old.is_host <> new.is_host
  then
    raise exception 'Room player identity cannot be changed'
      using errcode = '23514';
  end if;
  if (select auth.uid()) is null or (select auth.uid()) <> new.user_id then
    raise exception 'Players can only update their own room state'
      using errcode = '42501';
  end if;

  if old.invite_status <> new.invite_status then
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
    if not (
      (old.invite_status = 'invited' and new.invite_status in ('accepted', 'declined'))
      or (old.invite_status = 'accepted' and not old.is_host and new.invite_status = 'left')
    ) then
      raise exception 'That room invitation transition is not allowed'
        using errcode = '23514';
    end if;
    new.responded_at = now();
    new.ready = false;
  end if;

  if new.ready and new.invite_status <> 'accepted' then
    raise exception 'Only accepted room players can be ready'
      using errcode = '23514';
  end if;

  if room.status = 'pending' then
    if new.score <> old.score
      or new.progress <> old.progress
      or new.completed_at is distinct from old.completed_at
      or new.puzzle_state is distinct from old.puzzle_state
      or new.elapsed_ms is distinct from old.elapsed_ms
    then
      raise exception 'Scores cannot change before the room starts'
        using errcode = '23514';
    end if;
  elsif room.status = 'accepted' then
    if new.invite_status <> 'accepted' then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
  else
    raise exception 'That game room is no longer active'
      using errcode = '23514';
  end if;

  return new;
end;
$$;


create or replace function private.keep_bsb_room_puzzle_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.puzzle is distinct from old.puzzle then
    raise exception 'Shared puzzles cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function private.keep_bsb_room_puzzle_immutable() from public, anon, authenticated;
create trigger bsb_room_puzzle_immutable before update on public.bsb_game_challenges
for each row execute function private.keep_bsb_room_puzzle_immutable();

-- Keep privileged room creation outside the exposed API schema.
create or replace function public.create_bsb_puzzle_room(
  invitee_ids uuid[], room_game_type text, room_category text,
  room_difficulty text, room_round_count smallint, room_version text,
  room_timed boolean, room_puzzle jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select private.create_bsb_puzzle_room(invitee_ids, room_game_type, room_category,
    room_difficulty, room_round_count, room_version, room_timed, room_puzzle);
$$;
revoke all on function public.create_bsb_puzzle_room(uuid[], text, text, text, smallint, text, boolean, jsonb)
  from public, anon, service_role;
grant execute on function public.create_bsb_puzzle_room(uuid[], text, text, text, smallint, text, boolean, jsonb)
  to authenticated;

-- Account operations are service-only and reuse the live moderator/MFA gate.
-- Keep this audit independent of auth.users so account deletion retains the record.
create table private.bsb_account_history (
 id uuid primary key default gen_random_uuid(),
 operator_id uuid not null,
 target_id uuid not null,
 action text not null check (action in ('reset_password','delete_user')),
 note text not null check (char_length(note) between 1 and 2000),
 status text not null default 'requested' check (status in ('requested','completed','failed')),
 created_at timestamptz not null default now()
);
alter table private.bsb_account_history enable row level security;
revoke all on private.bsb_account_history from public,anon,authenticated;
grant select,insert,update on private.bsb_account_history to service_role;

create function private.bsb_moderation_accounts(operator_id uuid,payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 access_result jsonb;
 operation text := payload->>'action';
 target uuid;
 account auth.users%rowtype;
 audit_id uuid;
 result jsonb;
 query_text text := lower(btrim(left(coalesce(payload->>'search',''),100)));
 page_number integer := greatest(0,least(coalesce((payload->>'page')::integer,0),20000));
begin
 access_result := private.bsb_moderation(operator_id,payload || jsonb_build_object('action','access'));
 if coalesce((access_result->>'mfa_required')::boolean,true) then
  raise exception 'Verify your authenticator code to manage accounts' using errcode='28000';
 end if;
 if operation='accounts' then
  select coalesce(jsonb_agg(item order by created_at desc,id),'[]'::jsonb) into result from (
   select u.created_at,u.id,jsonb_build_object('id',u.id,'email',u.email,'created_at',u.created_at,
    'last_sign_in_at',u.last_sign_in_at,'email_confirmed_at',u.email_confirmed_at,
    'name',coalesce(nullif(p.display_name,''),p.username,''),
    'protected',exists(select 1 from private.bsb_social_moderators m where m.user_id=u.id),
    'providers',(select coalesce(jsonb_agg(i.provider),'[]'::jsonb) from auth.identities i where i.user_id=u.id)) item
   from auth.users u left join public.bsb_profiles p on p.user_id=u.id
   where query_text='' or position(query_text in lower(coalesce(u.email,'') || ' ' || u.id::text || ' ' || coalesce(p.username,'') || ' ' || coalesce(p.display_name,'')))>0
   order by u.created_at desc,u.id limit 26 offset page_number*25
  ) q;
  return jsonb_build_object('items',result,'page',page_number);
 end if;
 if operation='account_finish' then
  update private.bsb_account_history h set status=case when payload->>'success'='true' then 'completed' else 'failed' end
   where h.id=(payload->>'audit_id')::uuid and h.operator_id=bsb_moderation_accounts.operator_id and h.status='requested';
  if not found then raise exception 'Account action no longer pending' using errcode='40001'; end if;
  return jsonb_build_object('recorded',true);
 end if;
 if operation not in ('reset_password','delete_user') then raise exception 'Invalid action' using errcode='22023'; end if;
 target := (payload->>'user_id')::uuid;
 select * into account from auth.users where id=target for update;
 if not found then raise exception 'Account no longer exists' using errcode='P0002'; end if;
 if target=operator_id or exists(select 1 from private.bsb_social_moderators where user_id=target) then
  raise exception 'Moderator accounts require the Supabase administrator dashboard' using errcode='42501';
 end if;
 if char_length(btrim(coalesce(payload->>'note',''))) not between 1 and 2000 then raise exception 'Add an account action note' using errcode='22023'; end if;
 if coalesce(payload->>'email','') is distinct from coalesce(account.email,'') then raise exception 'Account changed. Search again before acting.' using errcode='40001'; end if;
 if operation='delete_user' and payload->>'confirmation' is distinct from 'DELETE ' || target::text then raise exception 'Deletion confirmation did not match' using errcode='22023'; end if;
 if operation='reset_password' and coalesce(account.email,'')='' then raise exception 'This account has no email address' using errcode='22023'; end if;
 if exists(select 1 from private.bsb_account_history h where h.target_id=target and h.action=operation and h.created_at>now()-interval '60 seconds') then
  raise exception 'Wait a minute before repeating this action' using errcode='40001';
 end if;
 insert into private.bsb_account_history(operator_id,target_id,action,note) values(operator_id,target,operation,btrim(payload->>'note')) returning id into audit_id;
 if operation='delete_user' then
  -- Revoke refresh sessions first. Already-issued access JWTs expire normally.
  delete from auth.sessions where user_id=target;
  delete from public.bsb_push_subscriptions where user_id=target;
 end if;
 return jsonb_build_object('audit_id',audit_id,'email',account.email,'user_id',target);
end;
$$;
revoke all on function private.bsb_moderation_accounts(uuid,jsonb) from public,anon,authenticated;
grant execute on function private.bsb_moderation_accounts(uuid,jsonb) to service_role;
create function public.bsb_moderation_accounts(operator_id uuid,payload jsonb) returns jsonb
language sql security invoker set search_path = '' as $$select private.bsb_moderation_accounts(operator_id,payload);$$;
revoke all on function public.bsb_moderation_accounts(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.bsb_moderation_accounts(uuid,jsonb) to service_role;

-- Game room rematches migration 20261121031016
-- A completed room can have one successor. Keep the link even if the original
-- room is removed by account deletion.
alter table public.bsb_game_challenges add column rematch_of uuid unique;

create or replace function private.validate_bsb_game_room_player_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  active_player_count integer;
begin
  if tg_op = 'INSERT' then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  elsif old.invite_status is distinct from new.invite_status
    or old.ready is distinct from new.ready
  then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  else
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id;
  end if;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or (select auth.uid()) <> room.challenger_id then
      raise exception 'Only the room host can invite players'
        using errcode = '42501';
    end if;
    if room.rematch_of is not null then
      if not exists (
        select 1 from public.bsb_game_challenge_players as player
        where player.challenge_id = room.rematch_of
          and player.user_id = new.user_id and player.invite_status = 'accepted'
      ) then
        raise exception 'Only original players can enter a rematch' using errcode = '42501';
      end if;
      new.is_host = new.user_id = room.challenger_id;
      new.invite_status = 'accepted';
      new.responded_at = now();
      new.ready = true;
      return new;
    end if;
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Players can only be invited to an open room'
        using errcode = '23514';
    end if;
    if new.user_id <> room.challenger_id
      and not (select private.bsb_users_are_friends(new.user_id))
    then
      raise exception 'Only accepted friends can be invited'
        using errcode = '42501';
    end if;

    select count(*)
    into active_player_count
    from public.bsb_game_challenge_players as player
    where player.challenge_id = new.challenge_id
      and player.invite_status in ('invited', 'accepted');

    if active_player_count >= room.max_players then
      raise exception 'That game room is full'
        using errcode = '23514';
    end if;

    new.is_host = new.user_id = room.challenger_id;
    new.invite_status = case when new.is_host then 'accepted' else 'invited' end;
    new.responded_at = case when new.is_host then now() else null end;
    new.ready = false;
    new.score = 0;
    new.progress = 0;
    new.completed_at = null;
    new.elapsed_ms = null;
    return new;
  end if;

  if old.challenge_id <> new.challenge_id
    or old.user_id <> new.user_id
    or old.is_host <> new.is_host
  then
    raise exception 'Room player identity cannot be changed'
      using errcode = '23514';
  end if;
  if (select auth.uid()) is null or (select auth.uid()) <> new.user_id then
    raise exception 'Players can only update their own room state'
      using errcode = '42501';
  end if;

  if old.invite_status <> new.invite_status then
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
    if not (
      (old.invite_status = 'invited' and new.invite_status in ('accepted', 'declined'))
      or (old.invite_status = 'accepted' and not old.is_host and new.invite_status = 'left')
    ) then
      raise exception 'That room invitation transition is not allowed'
        using errcode = '23514';
    end if;
    new.responded_at = now();
    if new.invite_status <> 'accepted' then
      new.ready = false;
    end if;
  end if;

  if new.ready and new.invite_status <> 'accepted' then
    raise exception 'Only accepted room players can be ready'
      using errcode = '23514';
  end if;

  if room.status = 'pending' then
    if new.score <> old.score
      or new.progress <> old.progress
      or new.completed_at is distinct from old.completed_at
      or new.puzzle_state is distinct from old.puzzle_state
      or new.elapsed_ms is distinct from old.elapsed_ms
    then
      raise exception 'Scores cannot change before the room starts'
        using errcode = '23514';
    end if;
  elsif room.status = 'accepted' then
    if new.invite_status <> 'accepted' then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
  else
    raise exception 'That game room is no longer active'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create function private.rematch_bsb_game_room(source_room_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := (select auth.uid());
  source_room public.bsb_game_challenges%rowtype;
  rematch_id uuid;
  opponent_ids uuid[];
begin
  if caller_id is null or not private.bsb_user_is_game_room_member(source_room_id) then
    raise exception 'This challenge is unavailable' using errcode = '42501';
  end if;

  -- Serialize requests from players on the same results screen.
  select * into source_room from public.bsb_game_challenges
  where id = source_room_id and status = 'completed' for update;
  if not found then
    raise exception 'Everyone must finish before starting a rematch' using errcode = '23514';
  end if;

  select id into rematch_id from public.bsb_game_challenges where rematch_of = source_room_id;
  if found then
    if not private.bsb_user_is_game_room_member(rematch_id) then
      raise exception 'This rematch is unavailable' using errcode = '42501';
    end if;
    return rematch_id;
  end if;

  select array_agg(user_id order by user_id) into opponent_ids
  from public.bsb_game_challenge_players
  where challenge_id = source_room_id and invite_status = 'accepted' and user_id <> caller_id;
  if coalesce(cardinality(opponent_ids), 0) = 0 then
    raise exception 'A rematch needs at least two players' using errcode = '23514';
  end if;

  insert into public.bsb_game_challenges (
    challenger_id, challenged_id, game_type, category, difficulty, round_count,
    version, timed, max_players, seed, puzzle, status, responded_at, started_at, rematch_of
  ) values (
    caller_id, opponent_ids[1], source_room.game_type, source_room.category,
    source_room.difficulty, source_room.round_count, source_room.version, source_room.timed,
    cardinality(opponent_ids) + 1, source_room.seed, source_room.puzzle,
    'accepted', now(), now(), source_room.id
  ) returning id into rematch_id;

  -- The room insert trigger adds the host and first opponent.
  insert into public.bsb_game_challenge_players (challenge_id, user_id)
  select rematch_id, opponent_id from unnest(opponent_ids[2:]) as opponent_id;

  return rematch_id;
end;
$$;
revoke all on function private.rematch_bsb_game_room(uuid) from public, anon, service_role;
grant execute on function private.rematch_bsb_game_room(uuid) to authenticated;

create function public.rematch_bsb_game_room(source_room_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select private.rematch_bsb_game_room(source_room_id);
$$;
revoke all on function public.rematch_bsb_game_room(uuid) from public, anon, service_role;
grant execute on function public.rematch_bsb_game_room(uuid) to authenticated;

create or replace function public.start_bsb_game_room(room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  accepted_count integer;
  unready_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before starting a game room'
      using errcode = '42501';
  end if;

  -- Lock the host membership before the room, matching ready updates.
  perform 1 from public.bsb_game_challenge_players
  where challenge_id = room_id and user_id = (select auth.uid()) and is_host
  for update;

  select *
  into room
  from public.bsb_game_challenges as challenge
  where challenge.id = room_id
  for update;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = 'P0002';
  end if;
  if room.challenger_id <> (select auth.uid()) then
    raise exception 'Only the room host can start the game'
      using errcode = '42501';
  end if;
  if room.status <> 'pending' or room.expires_at <= now() then
    raise exception 'That game room is no longer open'
      using errcode = '23514';
  end if;

  select
    count(*) filter (where player.invite_status = 'accepted'),
    count(*) filter (
      where player.invite_status = 'accepted'
        and not player.is_host
        and not player.ready
    )
  into accepted_count, unready_count
  from public.bsb_game_challenge_players as player
  where player.challenge_id = room_id;

  if accepted_count < 2 then
    raise exception 'At least two players must join before the game starts'
      using errcode = '23514';
  end if;
  if accepted_count > room.max_players then
    raise exception 'That game room has too many players'
      using errcode = '23514';
  end if;
  if unready_count > 0 then
    raise exception 'Every joined player must be ready'
      using errcode = '23514';
  end if;

  update public.bsb_game_challenge_players set ready = true
  where challenge_id = room_id and user_id = (select auth.uid()) and not ready;

  update public.bsb_game_challenges as challenge
  set
    status = 'accepted',
    responded_at = now(),
    started_at = now()
  where challenge.id = room_id;

  return room_id;
end;
$$;

-- Game room roster migration 20261121040551
create function private.update_bsb_game_room_roster(room_id uuid, player_id uuid, roster_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  host_id uuid := (select auth.uid());
  room public.bsb_game_challenges%rowtype;
  player_status text;
  roster_size integer;
  invitation_key text := 'game_challenge:' || room_id::text || ':' || player_id::text;
begin
  if host_id is null or player_id is null or host_id = player_id or not exists (
    select 1 from public.bsb_game_challenges where id = room_id and challenger_id = host_id
  ) then
    raise exception 'Only the host can change the room roster' using errcode = '42501';
  end if;

  -- Membership updates lock the player before the room.
  select invite_status into player_status from public.bsb_game_challenge_players
  where challenge_id = room_id and user_id = player_id for update;
  select * into room from public.bsb_game_challenges where id = room_id for update;
  if not found or room.status <> 'pending' or room.expires_at <= now() then
    raise exception 'The waiting room is closed' using errcode = '23514';
  end if;
  if not private.bsb_social_room_allowed(room_id) then
    raise exception 'Social access is unavailable for this room' using errcode = '42501';
  end if;

  if roster_action = 'remove' then
    delete from public.bsb_game_challenge_players
    where challenge_id = room_id and user_id = player_id and invite_status in ('accepted', 'invited');
    return;
  end if;

  if roster_action is distinct from 'invite' or not private.bsb_users_are_friends(player_id) then
    raise exception 'Only accepted friends can be invited' using errcode = '42501';
  end if;
  -- Read again after locking the room, in case a concurrent invite inserted the player.
  select invite_status into player_status from public.bsb_game_challenge_players
  where challenge_id = room_id and user_id = player_id;
  if player_status in ('accepted', 'invited') then
    return;
  end if;

  select count(*) into roster_size from public.bsb_game_challenge_players
  where challenge_id = room_id and invite_status in ('accepted', 'invited');
  if roster_size >= 10 then
    raise exception 'That game room is full' using errcode = '23514';
  end if;
  if roster_size >= room.max_players then
    update public.bsb_game_challenges set max_players = roster_size + 1 where id = room_id;
  end if;

  delete from public.bsb_game_challenge_players where challenge_id = room_id and user_id = player_id;
  -- The existing insert trigger enqueues the first invitation. A second invitation
  -- to the same room needs a fresh delivery key.
  if exists (select 1 from public.bsb_push_events where event_key = invitation_key) then
    insert into public.bsb_push_events (recipient_id, actor_id, kind, challenge_id, event_key)
    values (player_id, host_id, 'game_challenge', room_id, invitation_key || ':' || gen_random_uuid()::text);
  end if;
  insert into public.bsb_game_challenge_players (challenge_id, user_id) values (room_id, player_id);
end;
$$;
revoke all on function private.update_bsb_game_room_roster(uuid, uuid, text) from public, anon, service_role;
grant execute on function private.update_bsb_game_room_roster(uuid, uuid, text) to authenticated;

create function public.update_bsb_game_room_roster(room_id uuid, player_id uuid, roster_action text)
returns void language sql security invoker set search_path = '' as $$
  select private.update_bsb_game_room_roster(room_id, player_id, roster_action);
$$;
revoke all on function public.update_bsb_game_room_roster(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.update_bsb_game_room_roster(uuid, uuid, text) to authenticated;

-- Game room closure notices migration 20261121041432
-- Let participants receive the room's final UPDATE through Realtime.
-- The existing restrictive social safety policy still applies.
create function private.bsb_can_read_cancelled_room(room_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bsb_game_challenge_players
    where challenge_id = room_id
      and user_id = (select auth.uid())
      and invite_status in ('accepted', 'invited')
  );
$$;
revoke all on function private.bsb_can_read_cancelled_room(uuid) from public, anon, service_role;
grant execute on function private.bsb_can_read_cancelled_room(uuid) to authenticated;

create policy "Participants can read cancelled game rooms"
  on public.bsb_game_challenges for select to authenticated
  using (status = 'cancelled' and (select private.bsb_can_read_cancelled_room(id)));

-- Live challenge departures migration 20261121042039
create or replace function private.validate_bsb_game_room_player_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  active_player_count integer;
begin
  if tg_op = 'INSERT' then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  elsif old.invite_status is distinct from new.invite_status
    or old.ready is distinct from new.ready
  then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  else
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id;
  end if;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or (select auth.uid()) <> room.challenger_id then
      raise exception 'Only the room host can invite players'
        using errcode = '42501';
    end if;
    if room.rematch_of is not null then
      if not exists (
        select 1 from public.bsb_game_challenge_players as player
        where player.challenge_id = room.rematch_of
          and player.user_id = new.user_id and player.invite_status = 'accepted'
      ) then
        raise exception 'Only original players can enter a rematch' using errcode = '42501';
      end if;
      new.is_host = new.user_id = room.challenger_id;
      new.invite_status = 'accepted';
      new.responded_at = now();
      new.ready = true;
      return new;
    end if;
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Players can only be invited to an open room'
        using errcode = '23514';
    end if;
    if new.user_id <> room.challenger_id
      and not (select private.bsb_users_are_friends(new.user_id))
    then
      raise exception 'Only accepted friends can be invited'
        using errcode = '42501';
    end if;

    select count(*)
    into active_player_count
    from public.bsb_game_challenge_players as player
    where player.challenge_id = new.challenge_id
      and player.invite_status in ('invited', 'accepted');

    if active_player_count >= room.max_players then
      raise exception 'That game room is full'
        using errcode = '23514';
    end if;

    new.is_host = new.user_id = room.challenger_id;
    new.invite_status = case when new.is_host then 'accepted' else 'invited' end;
    new.responded_at = case when new.is_host then now() else null end;
    new.ready = false;
    new.score = 0;
    new.progress = 0;
    new.completed_at = null;
    new.elapsed_ms = null;
    return new;
  end if;

  if old.challenge_id <> new.challenge_id
    or old.user_id <> new.user_id
    or old.is_host <> new.is_host
  then
    raise exception 'Room player identity cannot be changed'
      using errcode = '23514';
  end if;
  if (select auth.uid()) is null or (select auth.uid()) <> new.user_id then
    raise exception 'Players can only update their own room state'
      using errcode = '42501';
  end if;

  if room.status in ('pending', 'accepted')
    and old.invite_status = 'accepted'
    and new.invite_status = 'left'
    and (room.status = 'accepted' or not old.is_host)
  then
    -- A departure changes membership only. Keep submitted results immutable.
    new := old;
    new.invite_status := 'left';
    new.responded_at := now();
    new.ready := old.completed_at is not null;
    return new;
  end if;

  if old.invite_status <> new.invite_status then
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
    if not (
      old.invite_status = 'invited' and new.invite_status in ('accepted', 'declined')
    ) then
      raise exception 'That room invitation transition is not allowed'
        using errcode = '23514';
    end if;
    new.responded_at = now();
    if new.invite_status <> 'accepted' then
      new.ready = false;
    end if;
  end if;

  if new.ready and new.invite_status <> 'accepted' then
    raise exception 'Only accepted room players can be ready'
      using errcode = '23514';
  end if;

  if room.status = 'pending' then
    if new.score <> old.score
      or new.progress <> old.progress
      or new.completed_at is distinct from old.completed_at
      or new.puzzle_state is distinct from old.puzzle_state
      or new.elapsed_ms is distinct from old.elapsed_ms
    then
      raise exception 'Scores cannot change before the room starts'
        using errcode = '23514';
    end if;
  elsif room.status = 'accepted' then
    if new.invite_status <> 'accepted' then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
  else
    raise exception 'That game room is no longer active'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.sync_bsb_game_challenge_state()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  departed boolean := old.invite_status = 'accepted' and new.invite_status = 'left';
  remaining integer;
  unfinished integer;
begin
  if (select auth.uid()) is null or (select auth.uid()) <> new.user_id then
    raise exception 'Players can only update their own challenge state' using errcode = '42501';
  end if;
  if not departed and (new.completed_at is null or old.completed_at is not null) then
    return new;
  end if;

  perform 1 from public.bsb_game_challenges
  where id = new.challenge_id and status = 'accepted' and started_at is not null for update;
  if not found then return new; end if;

  select count(*), count(*) filter (where completed_at is null)
  into remaining, unfinished
  from public.bsb_game_challenge_players
  where challenge_id = new.challenge_id and invite_status = 'accepted';

  if remaining = 0 then
    update public.bsb_game_challenges set status = 'cancelled', responded_at = now() where id = new.challenge_id;
  elsif unfinished = 0 then
    update public.bsb_game_challenges set status = 'completed', completed_at = now() where id = new.challenge_id;
  elsif departed then
    -- Publish a room change even if the loss of membership hides the player event.
    update public.bsb_game_challenges set updated_at = now() where id = new.challenge_id;
  end if;
  return new;
end;
$$;

create function private.exit_bsb_game_room(room_id uuid, end_for_everyone boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := (select auth.uid());
  room public.bsb_game_challenges%rowtype;
  membership text;
begin
  select invite_status into membership from public.bsb_game_challenge_players
  where challenge_id = room_id and user_id = caller_id for update;
  if not found then
    raise exception 'This challenge is unavailable' using errcode = '42501';
  end if;

  select * into room from public.bsb_game_challenges where id = room_id for update;
  if not found or room.status not in ('pending', 'accepted') or membership = 'left' then return; end if;
  if membership <> 'accepted' or not private.bsb_social_room_allowed(room_id) then
    raise exception 'This challenge is unavailable' using errcode = '42501';
  end if;

  if end_for_everyone or (room.status = 'pending' and room.challenger_id = caller_id) then
    if room.challenger_id <> caller_id and (
      room.status <> 'accepted' or exists (
        select 1 from public.bsb_game_challenge_players
        where challenge_id = room_id and user_id <> caller_id and invite_status = 'accepted'
      )
    ) then
      raise exception 'Only the host or the sole remaining player can end this challenge' using errcode = '42501';
    end if;
    update public.bsb_game_challenges set status = 'cancelled', responded_at = now() where id = room_id;
  else
    update public.bsb_game_challenge_players set invite_status = 'left'
    where challenge_id = room_id and user_id = caller_id;
  end if;
end;
$$;
revoke all on function private.exit_bsb_game_room(uuid, boolean) from public, anon, service_role;
grant execute on function private.exit_bsb_game_room(uuid, boolean) to authenticated;

create function public.exit_bsb_game_room(room_id uuid, end_for_everyone boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.exit_bsb_game_room(room_id, end_for_everyone);
$$;
revoke all on function public.exit_bsb_game_room(uuid, boolean) from public, anon, service_role;
grant execute on function public.exit_bsb_game_room(uuid, boolean) to authenticated;

-- Expert puzzle rooms migration 20261121042839
alter table public.bsb_game_challenges
  drop constraint bsb_game_challenges_difficulty_check,
  add constraint bsb_game_challenges_difficulty_check
  check (
    difficulty in ('All', 'Easy', 'Medium', 'Hard')
    or (game_type in ('word-search', 'crossword') and difficulty = 'Expert')
  );

-- Rematch guests must respond before the host can start the shared countdown.
create or replace function private.validate_bsb_game_room_player_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  active_player_count integer;
begin
  if tg_op = 'INSERT' then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  elsif old.invite_status is distinct from new.invite_status
    or old.ready is distinct from new.ready
  then
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id
    for update;
  else
    select *
    into room
    from public.bsb_game_challenges as challenge
    where challenge.id = new.challenge_id;
  end if;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    if (select auth.uid()) is null or (select auth.uid()) <> room.challenger_id then
      raise exception 'Only the room host can invite players'
        using errcode = '42501';
    end if;
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Players can only be invited to an open room'
        using errcode = '23514';
    end if;
    if room.rematch_of is not null then
      if not exists (
        select 1 from public.bsb_game_challenge_players as player
        where player.challenge_id = room.rematch_of
          and player.user_id = new.user_id and player.invite_status = 'accepted'
      ) then
        raise exception 'Only original players can enter a rematch' using errcode = '42501';
      end if;
    elsif new.user_id <> room.challenger_id
      and not (select private.bsb_users_are_friends(new.user_id))
    then
      raise exception 'Only accepted friends can be invited'
        using errcode = '42501';
    end if;

    select count(*)
    into active_player_count
    from public.bsb_game_challenge_players as player
    where player.challenge_id = new.challenge_id
      and player.invite_status in ('invited', 'accepted');

    if active_player_count >= room.max_players then
      raise exception 'That game room is full'
        using errcode = '23514';
    end if;

    new.is_host = new.user_id = room.challenger_id;
    new.invite_status = case when new.is_host then 'accepted' else 'invited' end;
    new.responded_at = case when new.is_host then now() else null end;
    new.ready = false;
    new.score = 0;
    new.progress = 0;
    new.completed_at = null;
    new.elapsed_ms = null;
    return new;
  end if;

  if old.challenge_id <> new.challenge_id
    or old.user_id <> new.user_id
    or old.is_host <> new.is_host
  then
    raise exception 'Room player identity cannot be changed'
      using errcode = '23514';
  end if;
  if (select auth.uid()) is null or (select auth.uid()) <> new.user_id then
    raise exception 'Players can only update their own room state'
      using errcode = '42501';
  end if;

  if room.status in ('pending', 'accepted')
    and old.invite_status = 'accepted'
    and new.invite_status = 'left'
    and (room.status = 'accepted' or not old.is_host)
  then
    -- A departure changes membership only. Keep submitted results immutable.
    new := old;
    new.invite_status := 'left';
    new.responded_at := now();
    new.ready := old.completed_at is not null;
    return new;
  end if;

  if old.invite_status <> new.invite_status then
    if room.status <> 'pending' or room.expires_at <= now() then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
    if not (
      old.invite_status = 'invited' and new.invite_status in ('accepted', 'declined')
    ) then
      raise exception 'That room invitation transition is not allowed'
        using errcode = '23514';
    end if;
    new.responded_at = now();
    if new.invite_status <> 'accepted' then
      new.ready = false;
    end if;
  end if;

  if new.ready and new.invite_status <> 'accepted' then
    raise exception 'Only accepted room players can be ready'
      using errcode = '23514';
  end if;

  if room.status = 'pending' then
    if new.score <> old.score
      or new.progress <> old.progress
      or new.completed_at is distinct from old.completed_at
      or new.puzzle_state is distinct from old.puzzle_state
      or new.elapsed_ms is distinct from old.elapsed_ms
    then
      raise exception 'Scores cannot change before the room starts'
        using errcode = '23514';
    end if;
  elsif room.status = 'accepted' then
    if new.invite_status <> 'accepted' then
      raise exception 'Room membership is locked after the game starts'
        using errcode = '23514';
    end if;
  else
    raise exception 'That game room is no longer active'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.rematch_bsb_game_room(source_room_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := (select auth.uid());
  source_room public.bsb_game_challenges%rowtype;
  existing_room public.bsb_game_challenges%rowtype;
  rematch_id uuid;
  opponent_ids uuid[];
begin
  if caller_id is null or not private.bsb_user_is_game_room_member(source_room_id) then
    raise exception 'This challenge is unavailable' using errcode = '42501';
  end if;

  -- Serialize requests from players on the same results screen.
  select * into source_room from public.bsb_game_challenges
  where id = source_room_id and status = 'completed' for update;
  if not found then
    raise exception 'Everyone must finish before starting a rematch' using errcode = '23514';
  end if;

  select * into existing_room from public.bsb_game_challenges where rematch_of = source_room_id for update;
  if found then
    if existing_room.status = 'cancelled'
      or (existing_room.status = 'pending' and existing_room.expires_at <= now()) then
      update public.bsb_game_challenges set rematch_of = null where id = existing_room.id;
    else
      if not private.bsb_user_is_game_room_member(existing_room.id) then
        raise exception 'This rematch is unavailable' using errcode = '42501';
      end if;
      return existing_room.id;
    end if;
  end if;

  select array_agg(user_id order by user_id) into opponent_ids
  from public.bsb_game_challenge_players
  where challenge_id = source_room_id and invite_status = 'accepted' and user_id <> caller_id;
  if coalesce(cardinality(opponent_ids), 0) = 0 then
    raise exception 'A rematch needs at least two players' using errcode = '23514';
  end if;

  insert into public.bsb_game_challenges (
    challenger_id, challenged_id, game_type, category, difficulty, round_count,
    version, timed, max_players, seed, puzzle, status, rematch_of
  ) values (
    caller_id, opponent_ids[1], source_room.game_type, source_room.category,
    source_room.difficulty, source_room.round_count, source_room.version, source_room.timed,
    cardinality(opponent_ids) + 1, source_room.seed, source_room.puzzle,
    'pending', source_room.id
  ) returning id into rematch_id;

  -- The room insert trigger adds the host and first opponent.
  insert into public.bsb_game_challenge_players (challenge_id, user_id)
  select rematch_id, opponent_id from unnest(opponent_ids[2:]) as opponent_id;

  return rematch_id;
end;
$$;

create or replace function public.start_bsb_game_room(room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  room public.bsb_game_challenges%rowtype;
  accepted_count integer;
  unready_count integer;
  invited_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before starting a game room'
      using errcode = '42501';
  end if;

  -- Lock the host membership before the room, matching ready updates.
  perform 1 from public.bsb_game_challenge_players
  where challenge_id = room_id and user_id = (select auth.uid()) and is_host
  for update;

  select *
  into room
  from public.bsb_game_challenges as challenge
  where challenge.id = room_id
  for update;

  if not found then
    raise exception 'That game room does not exist'
      using errcode = 'P0002';
  end if;
  if room.challenger_id <> (select auth.uid()) then
    raise exception 'Only the room host can start the game'
      using errcode = '42501';
  end if;
  if room.status <> 'pending' or room.expires_at <= now() then
    raise exception 'That game room is no longer open'
      using errcode = '23514';
  end if;

  select
    count(*) filter (where player.invite_status = 'accepted'),
    count(*) filter (
      where player.invite_status = 'accepted'
        and not player.is_host
        and not player.ready
    ),
    count(*) filter (where player.invite_status = 'invited')
  into accepted_count, unready_count, invited_count
  from public.bsb_game_challenge_players as player
  where player.challenge_id = room_id;

  if room.rematch_of is not null and invited_count > 0 then
    raise exception 'Wait for everyone to respond to the rematch'
      using errcode = '23514';
  end if;
  if accepted_count < 2 then
    raise exception 'At least two players must join before the game starts'
      using errcode = '23514';
  end if;
  if accepted_count > room.max_players then
    raise exception 'That game room has too many players'
      using errcode = '23514';
  end if;
  if unready_count > 0 then
    raise exception 'Every joined player must be ready'
      using errcode = '23514';
  end if;

  update public.bsb_game_challenge_players set ready = true
  where challenge_id = room_id and user_id = (select auth.uid()) and not ready;

  update public.bsb_game_challenges as challenge
  set
    status = 'accepted',
    responded_at = now(),
    started_at = now()
  where challenge.id = room_id;

  return room_id;
end;
$$;

-- Reading Plans: Read Together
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

-- Reading Plans: prayer walls and encouragement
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

-- Chronological plan and community prayer wall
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
