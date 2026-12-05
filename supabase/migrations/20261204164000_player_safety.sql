create table whosin_private.player_blocks (
  blocker_id uuid references public.profiles(id) on delete cascade,
  blocked_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index player_blocks_reverse on whosin_private.player_blocks(blocked_id, blocker_id);

create table whosin_private.player_privacy (
  player_id uuid primary key references public.profiles(id) on delete cascade,
  allow_requests boolean not null default true,
  group_invites text not null default 'connections' check (group_invites in ('players','connections','nobody')),
  game_invites text not null default 'connections' check (game_invites in ('players','connections','nobody')),
  updated_at timestamptz not null default now()
);

create table whosin_private.safety_limits (
  action text primary key,
  daily_limit integer not null check (daily_limit > 0)
);
insert into whosin_private.safety_limits values ('request',20), ('report',5);
create table whosin_private.request_attempts (
  player_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index request_attempts_player on whosin_private.request_attempts(player_id, created_at);

create table whosin_private.player_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  reported_id uuid references public.profiles(id) on delete set null,
  submission_id uuid not null,
  reason text not null check (reason in ('harassment','spam','impersonation','profile_content','unsafe_conduct','other')),
  details text not null check (char_length(details) <= 1000),
  status text not null default 'submitted' check (status in ('submitted','under_review','resolved','dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (reporter_id, submission_id),
  check (reporter_id <> reported_id)
);
create index player_reports_recent on whosin_private.player_reports(reporter_id, created_at desc);
create table whosin_private.report_audit (
  id bigint generated always as identity primary key,
  report_id uuid not null references whosin_private.player_reports(id) on delete cascade,
  reviewer name not null,
  previous_status text not null,
  next_status text not null,
  note text not null check (char_length(note) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table whosin_private.player_blocks enable row level security;
alter table whosin_private.player_privacy enable row level security;
alter table whosin_private.safety_limits enable row level security;
alter table whosin_private.request_attempts enable row level security;
alter table whosin_private.player_reports enable row level security;
alter table whosin_private.report_audit enable row level security;
revoke all on whosin_private.player_blocks, whosin_private.player_privacy, whosin_private.safety_limits,
  whosin_private.request_attempts, whosin_private.player_reports, whosin_private.report_audit from public, anon, authenticated;

create function whosin_private.is_registered_player(person uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
  select exists (select from public.profiles p join auth.users u on u.id = p.id
    where p.id = person and p.username is not null and u.email_confirmed_at is not null)
$$;

create function whosin_private.players_blocked(a uuid, b uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
  select exists (select from whosin_private.player_blocks
    where (blocker_id, blocked_id) in ((a,b),(b,a)))
$$;

-- Serialize both directions and preference changes in a single lock order.
create function whosin_private.lock_player_pair(a uuid, b uuid) returns void
language plpgsql set search_path = pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('whosin-safety:' || least(a,b)::text, 0));
  if a <> b then
    perform pg_advisory_xact_lock(hashtextextended('whosin-safety:' || greatest(a,b)::text, 0));
  end if;
end
$$;

-- Called only by trusted direct invitation commands. Those commands also
-- authorize group/game access and hold the pair locks through insertion.
create function whosin_private.can_invite_player(sender uuid, recipient uuid, kind text) returns boolean
language sql stable set search_path = pg_catalog as $$
  select sender <> recipient and kind in ('group','game')
    and whosin_private.is_registered_player(sender) and whosin_private.is_registered_player(recipient)
    and not whosin_private.players_blocked(sender, recipient)
    and (case coalesce(
      (select case when kind = 'group' then p.group_invites else p.game_invites end
       from whosin_private.player_privacy p where p.player_id = recipient), 'connections')
      when 'players' then true
      when 'connections' then whosin_private.player_relationship(sender,recipient)->>'status' = 'connected'
      else false end) is true
$$;

create function public.player_safety() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'visibility', p.profile_visibility,
    'allowRequests', coalesce(s.allow_requests,true),
    'groupInvites', coalesce(s.group_invites,'connections'),
    'gameInvites', coalesce(s.game_invites,'connections'),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('id', b.blocked_id,'name', other.name,'username',other.username)
      order by b.created_at desc, b.blocked_id)
      from whosin_private.player_blocks b join public.profiles other on other.id = b.blocked_id
      where b.blocker_id = p.id), '[]'::jsonb))
  from public.profiles p left join whosin_private.player_privacy s on s.player_id = p.id
  where p.id = auth.uid()
$$;

create function public.save_player_safety(visibility text, allow_requests boolean, group_invites text, game_invites text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid();
begin
  if viewer is null then raise insufficient_privilege; end if;
  if visibility is null or visibility not in ('players','connections') or allow_requests is null
    or group_invites is null or group_invites not in ('players','connections','nobody')
    or game_invites is null or game_invites not in ('players','connections','nobody')
  then raise invalid_parameter_value using message = 'Choose valid privacy settings.'; end if;
  perform whosin_private.lock_player_pair(viewer,viewer);
  update public.profiles p set profile_visibility = visibility where id = viewer and p.profile_visibility <> visibility;
  insert into whosin_private.player_privacy values (viewer,allow_requests,group_invites,game_invites,now())
    on conflict (player_id) do update set allow_requests = excluded.allow_requests, group_invites = excluded.group_invites,
      game_invites = excluded.game_invites, updated_at = excluded.updated_at;
  return public.player_safety();
end
$$;

create function public.set_player_block(target_player uuid, blocked boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid();
begin
  if not whosin_private.is_registered_player(viewer) then raise insufficient_privilege; end if;
  if target_player is null or viewer = target_player or blocked is null
    then raise invalid_parameter_value using message = 'Choose another player.'; end if;
  perform whosin_private.lock_player_pair(viewer,target_player);
  if blocked then
    if not whosin_private.is_registered_player(target_player) then
      raise no_data_found using message = 'This player is unavailable.';
    end if;
    insert into whosin_private.player_blocks(blocker_id,blocked_id) values (viewer,target_player) on conflict do nothing;
    delete from whosin_private.player_requests where (sender_id,recipient_id) in ((viewer,target_player),(target_player,viewer));
  else
    delete from whosin_private.player_blocks where blocker_id = viewer and blocked_id = target_player;
  end if;
  return public.player_safety();
end
$$;

create or replace function public.send_player_request(target_player uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid();
begin
  if viewer is null then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;
  if not whosin_private.is_registered_player(viewer) then
    raise invalid_parameter_value using message = 'Set your username before sending a request.';
  end if;
  if viewer = target_player or target_player is null then raise no_data_found using message = 'This request is unavailable.'; end if;
  perform whosin_private.lock_player_pair(viewer,target_player);
  if not whosin_private.is_registered_player(target_player) or whosin_private.players_blocked(viewer,target_player) then
    raise no_data_found using message = 'This request is unavailable.';
  end if;
  if whosin_private.player_relationship(viewer,target_player) is not null then return public.player_directory(); end if;
  if exists (select from whosin_private.player_privacy where player_id = target_player and not allow_requests) then
    raise no_data_found using message = 'This request is unavailable.';
  end if;
  delete from whosin_private.request_attempts where player_id = viewer and created_at <= now() - interval '1 day';
  if (select count(*) from whosin_private.request_attempts where player_id = viewer) >=
     (select daily_limit from whosin_private.safety_limits where action = 'request') then
    raise sqlstate 'PT429' using message = 'Too many connection requests. Try again later.';
  end if;
  insert into whosin_private.player_requests(sender_id,recipient_id) values (viewer,target_player);
  insert into whosin_private.request_attempts(player_id) values (viewer);
  return public.player_directory();
end
$$;

create or replace function public.respond_player_request(target_request uuid, accept_request boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid(); sender uuid;
begin
  if viewer is null then raise insufficient_privilege; end if;
  if accept_request is null then raise invalid_parameter_value; end if;
  select sender_id into sender from whosin_private.player_requests where id = target_request and recipient_id = viewer;
  if not found then raise no_data_found using message = 'That request is no longer available.'; end if;
  perform whosin_private.lock_player_pair(viewer,sender);
  if whosin_private.players_blocked(viewer,sender) or not exists (select from whosin_private.player_requests where id = target_request) then
    raise no_data_found using message = 'That request is no longer available.';
  end if;
  if accept_request then
    update whosin_private.player_requests set accepted = true where id = target_request;
  else
    delete from whosin_private.player_requests where id = target_request and not accepted;
  end if;
  return public.player_directory();
end
$$;

create function public.end_player_connection(target_request uuid, remove_accepted boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid(); other uuid;
begin
  if viewer is null then raise insufficient_privilege; end if;
  if remove_accepted is null then raise invalid_parameter_value; end if;
  select case when sender_id = viewer then recipient_id else sender_id end into other
    from whosin_private.player_requests where id = target_request and viewer in (sender_id,recipient_id);
  if found then
    perform whosin_private.lock_player_pair(viewer,other);
    delete from whosin_private.player_requests where id = target_request and accepted = remove_accepted
      and (sender_id = viewer or (remove_accepted and recipient_id = viewer));
  end if;
  return public.player_directory();
end
$$;

create function public.my_player_reports() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reason',r.reason,'status',r.status,'createdAt',r.created_at,
    'playerName',p.name) order by r.created_at desc,r.id), '[]'::jsonb)
  from whosin_private.player_reports r left join public.profiles p on p.id = r.reported_id
  where r.reporter_id = auth.uid()
$$;

create function public.submit_player_report(target_player uuid, reason_code text, description text, request_key uuid default gen_random_uuid())
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid(); report_id uuid; cleaned text := btrim(coalesce(description,''));
begin
  if not whosin_private.is_registered_player(viewer) then raise insufficient_privilege; end if;
  if target_player is null or target_player = viewer or request_key is null or char_length(cleaned) > 1000
    or reason_code is null or reason_code not in ('harassment','spam','impersonation','profile_content','unsafe_conduct','other')
  then raise invalid_parameter_value using message = 'Choose a report reason and use 1,000 characters or fewer.'; end if;
  perform whosin_private.lock_player_pair(viewer,viewer);
  select id into report_id from whosin_private.player_reports where reporter_id = viewer and submission_id = request_key;
  if found then return report_id; end if;
  if not whosin_private.is_registered_player(target_player) or (
    whosin_private.players_blocked(viewer,target_player)
    and not exists (select from whosin_private.player_blocks where blocker_id = viewer and blocked_id = target_player)
    and not exists (select from public.group_members a join public.group_members b using (group_id)
      where a.user_id = viewer and b.user_id = target_player)
  ) then raise no_data_found using message = 'This player is unavailable.'; end if;
  select id into report_id from whosin_private.player_reports where reporter_id = viewer and reported_id = target_player
    and reason = reason_code and details = cleaned and created_at > now() - interval '1 day' limit 1;
  if found then return report_id; end if;
  if (select count(*) from whosin_private.player_reports where reporter_id = viewer and created_at > now() - interval '1 day') >=
     (select daily_limit from whosin_private.safety_limits where action = 'report')
  then raise sqlstate 'PT429' using message = 'Too many reports. Try again later.'; end if;
  insert into whosin_private.player_reports(reporter_id,reported_id,submission_id,reason,details)
    values (viewer,target_player,request_key,reason_code,cleaned) returning id into report_id;
  return report_id;
end
$$;

-- Run from a named trusted database login. The client cannot execute this.
create function whosin_private.review_player_report(target_report uuid, next_status text, review_note text) returns void
language plpgsql security definer set search_path = pg_catalog as $$
declare previous text;
begin
  if next_status is null or next_status not in ('under_review','resolved','dismissed')
    or char_length(btrim(coalesce(review_note,''))) not between 1 and 2000 then raise invalid_parameter_value; end if;
  select status into previous from whosin_private.player_reports where id = target_report for update;
  if not found then raise no_data_found; end if;
  update whosin_private.player_reports set status = next_status, reviewed_at = now() where id = target_report;
  insert into whosin_private.report_audit(report_id,reviewer,previous_status,next_status,note)
    values (target_report,session_user,previous,next_status,btrim(review_note));
end
$$;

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
    where p.username = candidate and p.id <> viewer and u.email_confirmed_at is not null
      and not whosin_private.players_blocked(viewer,p.id));
end
$$;

create or replace function whosin_private.project_player_profile(viewer uuid, target uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
declare
  item public.profiles%rowtype;
  result jsonb;
  relationship jsonb;
begin
  if viewer <> target and whosin_private.players_blocked(viewer,target) then return null; end if;
  if not exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = viewer and u.email_confirmed_at is not null and (viewer = target or p.username is not null)
  ) then return null; end if;

  select p.* into item from public.profiles p join auth.users u on u.id = p.id
  where p.id = target and u.email_confirmed_at is not null and (viewer = target or p.username is not null);
  if not found then return null; end if;

  relationship := whosin_private.player_relationship(viewer,target);
  result := jsonb_build_object('id', item.id, 'name', item.name, 'username', item.username, 'relationship', relationship);
  if viewer = target or item.profile_visibility = 'players' or relationship->>'status' = 'connected' then
    result := result || jsonb_build_object('details', jsonb_build_object(
      'bio', item.bio, 'city', item.city, 'region', item.region, 'countryCode', item.country_code,
      'skillLevel', item.skill_level, 'duprRating', item.dupr_rating, 'playingStyle', item.playing_style,
      'preferredFormat', item.preferred_format, 'dominantHand', item.dominant_hand,
      'availability', item.availability, 'avatarVersion', split_part(item.avatar_path,'/',2),
      'memberSince', (select to_char(u.created_at at time zone 'UTC', 'YYYY-MM') from auth.users u where u.id = target),
      'connectionCount', (select count(*) from whosin_private.player_requests r
        where r.accepted and (r.sender_id = target or r.recipient_id = target))
    ));
  end if;
  if viewer = target then
    result := result || jsonb_build_object('owner', jsonb_build_object('revision', item.player_profile_revision, 'visibility', item.profile_visibility));
  end if;
  return result;
end
$$;

create or replace function public.player_directory() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'username', (select p.username from public.profiles p where p.id = auth.uid()),
    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'requestId', r.id,
        'status', case when r.accepted then 'connected'
                       when r.sender_id = auth.uid() then 'outgoing'
                       else 'incoming' end,
        'player', jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username)
      ) order by r.created_at desc, r.id)
      from whosin_private.player_requests r
      join public.profiles p on p.id = case when r.sender_id = auth.uid() then r.recipient_id else r.sender_id end
      where auth.uid() in (r.sender_id, r.recipient_id)
        and not whosin_private.players_blocked(r.sender_id,r.recipient_id)
    ), '[]'::jsonb)
  );
$$;

revoke all on all functions in schema whosin_private from public, anon, authenticated;
revoke all on function public.player_safety(), public.save_player_safety(text,boolean,text,text),
  public.set_player_block(uuid,boolean), public.end_player_connection(uuid,boolean),
  public.my_player_reports(), public.submit_player_report(uuid,text,text,uuid) from public, anon;
grant execute on function public.player_safety(), public.save_player_safety(text,boolean,text,text),
  public.set_player_block(uuid,boolean), public.end_player_connection(uuid,boolean),
  public.my_player_reports(), public.submit_player_report(uuid,text,text,uuid) to authenticated;
notify pgrst, 'reload schema';
