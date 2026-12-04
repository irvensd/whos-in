-- Existing profiles remain valid while legacy accounts choose a username.
create function whosin_private.normalize_username(raw text) returns text
language sql immutable set search_path = pg_catalog as $$
  select lower(candidate collate "C")
  from (select regexp_replace(regexp_replace(raw, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '^@', '') candidate) input
  where candidate collate "C" ~ '^[A-Za-z0-9_]{3,24}$'
$$;

create function whosin_private.reserved_username(candidate text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select candidate in ('admin','administrator','help','moderator','support','system','who_s_in','whosin')
    or starts_with(candidate, 'demo_')
$$;

create table whosin_private.username_holds (
  username text primary key,
  former_owner uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null
);

create table whosin_private.username_limits (
  bucket text primary key,
  minute timestamptz not null,
  hits integer not null
);
create index username_limits_minute on whosin_private.username_limits(minute);

create table whosin_private.signup_invites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles(id) on delete cascade,
  target jsonb not null,
  expires_at timestamptz not null default now() + interval '10 minutes'
);
create index signup_invites_expiry on whosin_private.signup_invites(expires_at);

alter table whosin_private.username_holds enable row level security;
alter table whosin_private.username_limits enable row level security;
alter table whosin_private.signup_invites enable row level security;
revoke all on whosin_private.username_holds, whosin_private.username_limits, whosin_private.signup_invites
  from public, anon, authenticated;

-- Profile creation stays attached to Auth. Only the verified claim RPC can assign a handle.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  proposal text := new.raw_user_meta_data->>'requested_username';
  continuation text := new.raw_user_meta_data->>'signup_continuation';
  candidate text := whosin_private.normalize_username(proposal);
begin
  if proposal is not null and (candidate is null or whosin_private.reserved_username(candidate)) then
    raise invalid_parameter_value using message = 'Choose a valid username.';
  end if;
  insert into public.profiles(id, name)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data->>'name'), ''), 'Player'))
  on conflict (id) do nothing;
  if continuation collate "C" ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then
    update whosin_private.signup_invites i set user_id = new.id, expires_at = now() + interval '1 day'
    where i.id = continuation::uuid and i.user_id is null and i.expires_at > now();
  end if;
  return new;
end
$$;

-- Run after locking the profile. Acquire locks in one order to serialize a rename,
-- deletion, and reuse of a handle without relying on client availability results.
create function whosin_private.lock_usernames(old_name text, new_name text) returns void
language plpgsql set search_path = pg_catalog as $$
declare
  lock_key integer;
begin
  for lock_key in
    select distinct hashtext(name) from unnest(array[old_name, new_name]) name
    where name is not null order by 1
  loop
    perform pg_advisory_xact_lock(184991, lock_key);
  end loop;
end
$$;

create function whosin_private.username_is_available(candidate text, viewer uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
  select not exists (
    select 1 from public.profiles p where p.username = candidate and p.id is distinct from viewer
  ) and not exists (
    select 1 from whosin_private.username_holds h
    where h.username = candidate and h.expires_at > now()
      and (h.former_owner is null or h.former_owner is distinct from viewer)
  )
$$;

create function whosin_private.hold_deleted_username() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if old.username is not null then
    perform whosin_private.lock_usernames(old.username, null);
    insert into whosin_private.username_holds(username, expires_at)
    values (old.username, now() + interval '30 days')
    on conflict (username) do update set former_owner = null, expires_at = excluded.expires_at;
  end if;
  return old;
end
$$;

create trigger hold_deleted_username before delete on public.profiles
for each row execute function whosin_private.hold_deleted_username();

create or replace function public.save_player_username(next_username text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  previous text;
  candidate text := whosin_private.normalize_username(next_username);
begin
  if viewer is null or not exists (
    select 1 from auth.users u where u.id = viewer and u.email_confirmed_at is not null
  ) then
    raise insufficient_privilege using message = 'Verify your email before choosing a username.';
  end if;
  select p.username into previous from public.profiles p where p.id = viewer for update;
  if not found then raise no_data_found using message = 'Your player account could not be found.'; end if;
  if candidate is not null and candidate = previous then return public.player_directory(); end if;
  if candidate is null or whosin_private.reserved_username(candidate) then
    raise invalid_parameter_value using message = 'Choose a valid username. Some system names are reserved.';
  end if;
  perform whosin_private.lock_usernames(previous, candidate);
  if not whosin_private.username_is_available(candidate, viewer) then
    raise unique_violation using message = 'That username is already taken.';
  end if;

  delete from whosin_private.username_holds h where h.username = candidate;
  if previous is not null then
    insert into whosin_private.username_holds(username, former_owner, expires_at)
    values (previous, viewer, now() + interval '30 days')
    on conflict (username) do update set former_owner = excluded.former_owner, expires_at = excluded.expires_at;
  end if;
  update public.profiles set username = candidate, updated_at = now() where id = viewer;
  return public.player_directory();
exception when unique_violation then
  raise unique_violation using message = 'That username is already taken.';
end
$$;

create function whosin_private.consume_identity_limit(key text, max_hits integer) returns boolean
language plpgsql set search_path = pg_catalog as $$
declare
  bucket_start timestamptz := date_trunc('minute', now());
  used integer;
begin
  insert into whosin_private.username_limits as limits(bucket, minute, hits) values (key, bucket_start, 1)
  on conflict (bucket) do update
  set hits = case when limits.minute = bucket_start then limits.hits + 1 else 1 end, minute = bucket_start
  where limits.minute < bucket_start or limits.hits < max_hits
  returning hits into used;
  if used = 1 and key = 'availability:all' then
    delete from whosin_private.username_limits where minute < bucket_start - interval '1 day';
  end if;
  return used is not null;
end
$$;

-- This entry point is exclusively for the edge function, which authenticates any viewer
-- and supplies a bounded request bucket. A second, global budget caps distributed checks.
create function public.check_username_availability(candidate_input text, request_bucket text, viewer uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  candidate text := whosin_private.normalize_username(candidate_input);
begin
  if request_bucket is null or request_bucket !~ '^[a-f0-9]{64}$' then
    raise invalid_parameter_value;
  end if;
  if not whosin_private.consume_identity_limit('availability:all', 900)
    or not whosin_private.consume_identity_limit('availability:' || request_bucket, 60) then
    return '{"limited":true}'::jsonb;
  end if;
  return jsonb_build_object('available', candidate is not null and not whosin_private.reserved_username(candidate)
    and whosin_private.username_is_available(candidate, viewer));
end
$$;

-- Change the function to volatile because the per-account lookup budget is a write.
create or replace function public.search_player(username_query text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  candidate text := whosin_private.normalize_username(username_query);
begin
  if not exists (select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = viewer and p.username is not null and u.email_confirmed_at is not null) then
    raise insufficient_privilege using message = 'Choose a username before finding players.';
  end if;
  if candidate is null then return null; end if;
  if not whosin_private.consume_identity_limit('search:' || viewer::text, 60) then
    raise sqlstate 'PT429' using message = 'Too many username searches. Try again in a minute.';
  end if;
  return (select jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username)
    from public.profiles p join auth.users u on u.id = p.id
    where p.username = candidate and p.id <> viewer and u.email_confirmed_at is not null);
end
$$;

-- Keep the actual invite outside Auth metadata and access tokens. Only a
-- short-lived, single-use random reference is passed into the Auth signup.
create function public.stage_signup_invite(target jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog as $$
declare
  game_id text := target->>'sessionId';
  code text := target->>'code';
  group_id text := target->>'groupId';
  staged uuid;
begin
  if jsonb_typeof(target) <> 'object'
    or game_id is not null and game_id collate "C" !~ '^[A-Za-z0-9_-]{1,128}$'
    or not coalesce(
      (group_id is null and code collate "C" ~ '^[A-Z0-9]{6}$') or
      (code is null and group_id collate "C" ~ '^[A-Za-z0-9_-]{1,128}$' and game_id is not null),
      false
    ) then
    raise invalid_parameter_value using message = 'That invitation is invalid.';
  end if;
  if not whosin_private.consume_identity_limit('signup-invite:all', 120) then
    raise sqlstate 'PT429' using message = 'Too many registration attempts. Try again in a minute.';
  end if;
  delete from whosin_private.signup_invites i where i.expires_at <= now();
  insert into whosin_private.signup_invites(target)
  values (jsonb_strip_nulls(jsonb_build_object('code', code, 'groupId', group_id, 'sessionId', game_id)))
  returning id into staged;
  return staged;
end
$$;

create function public.pending_signup_invite() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select i.target from whosin_private.signup_invites i
  join auth.users u on u.id = i.user_id
  where i.user_id = auth.uid() and i.expires_at > now() and u.email_confirmed_at is not null
$$;

create function public.clear_signup_invite(opened_target jsonb) returns void
language sql security definer set search_path = pg_catalog as $$
  delete from whosin_private.signup_invites where user_id = auth.uid() and target = opened_target
$$;

revoke insert, update on public.profiles from public, anon, authenticated;
grant insert (id, name, venmo, cashapp), update (name, venmo, cashapp, updated_at) on public.profiles to authenticated;
revoke all on function public.check_username_availability(text,text,uuid),
  public.pending_signup_invite(), public.clear_signup_invite(jsonb), public.stage_signup_invite(jsonb), public.handle_new_user()
  from public, anon, authenticated;
grant execute on function public.check_username_availability(text,text,uuid) to service_role;
grant execute on function public.stage_signup_invite(jsonb) to anon, authenticated;
grant execute on function public.pending_signup_invite(), public.clear_signup_invite(jsonb) to authenticated;
revoke all on all functions in schema whosin_private from public, anon, authenticated;

notify pgrst, 'reload schema';
