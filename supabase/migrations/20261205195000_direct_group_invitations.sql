create table whosin_private.group_invite_policy (
  singleton boolean primary key default true check (singleton),
  expires_after interval not null default interval '7 days' check (expires_after > interval '0'),
  retry_after interval not null default interval '1 day' check (retry_after > interval '0'),
  history_after interval not null default interval '90 days' check (history_after > interval '0'),
  daily_limit integer not null default 60 check (daily_limit >= 20)
);
insert into whosin_private.group_invite_policy default values;

create table whosin_private.group_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id text not null references public.groups(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  request_id text not null,
  status text not null default 'pending' check (status in ('pending','accepted','declined','canceled','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  check (sender_id <> recipient_id),
  check (expires_at > created_at),
  check ((status = 'pending') = (closed_at is null)),
  unique (group_id, sender_id, recipient_id, request_id)
);
create unique index group_invite_pending on whosin_private.group_invitations(group_id,recipient_id) where status = 'pending';
create index group_invite_sender on whosin_private.group_invitations(sender_id,created_at desc);
create index group_invite_recipient on whosin_private.group_invitations(recipient_id,created_at desc);
create index group_invite_group_history on whosin_private.group_invitations(group_id,created_at desc,id);
create index group_invite_closed on whosin_private.group_invitations(closed_at) where closed_at is not null;
create index group_invite_expiry on whosin_private.group_invitations(expires_at) where status = 'pending';
alter table whosin_private.group_invite_policy enable row level security;
alter table whosin_private.group_invitations enable row level security;
revoke all on whosin_private.group_invite_policy,whosin_private.group_invitations from public, anon, authenticated;

create function whosin_private.group_invite_actor(player uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
  select whosin_private.is_registered_player(player) and exists (
    select from auth.users u where u.id = player and coalesce(u.banned_until, '-infinity') <= now())
$$;

create function whosin_private.group_invite_allowed(sender uuid, recipient uuid, gid text) returns boolean
language sql stable set search_path = pg_catalog as $$
  select whosin_private.group_invite_actor(sender) and whosin_private.group_invite_actor(recipient)
    and whosin_private.can_invite_player(sender,recipient,'group')
    and (gid is null or (
      exists (select from public.groups g where g.id = gid and g.created_by = sender)
      and not exists (select from whosin_private.group_restrictions r where r.group_id = gid and r.player_id = recipient)
    ))
$$;

create function whosin_private.group_invite_state(inv whosin_private.group_invitations) returns text
language sql stable set search_path = pg_catalog as $$
  select case when inv.status <> 'pending' then inv.status
    when inv.expires_at <= statement_timestamp() then 'expired'
    when not whosin_private.group_invite_allowed(inv.sender_id,inv.recipient_id,inv.group_id) then 'canceled'
    else 'pending' end
$$;

-- Revocations are permanent even if a preference, restriction, connection,
-- or block changes again. A later invitation requires a new request.
create function whosin_private.revoke_group_invites() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if tg_table_name = 'player_blocks' then
    update whosin_private.group_invitations i set status = 'canceled', closed_at = now()
    where i.status = 'pending' and i.expires_at > now()
      and (i.sender_id,i.recipient_id) in ((new.blocker_id,new.blocked_id),(new.blocked_id,new.blocker_id));
  elsif tg_table_name = 'player_privacy' then
    update whosin_private.group_invitations i set status = 'canceled', closed_at = now()
    where i.status = 'pending' and i.expires_at > now() and i.recipient_id = new.player_id
      and not whosin_private.can_invite_player(i.sender_id,i.recipient_id,'group');
  elsif tg_table_name = 'player_requests' then
    if old.accepted then
      update whosin_private.group_invitations i set status = 'canceled', closed_at = now()
      where i.status = 'pending' and i.expires_at > now()
        and (i.sender_id,i.recipient_id) in ((old.sender_id,old.recipient_id),(old.recipient_id,old.sender_id))
        and not whosin_private.can_invite_player(i.sender_id,i.recipient_id,'group');
    end if;
  else
    update whosin_private.group_invitations i set status = 'canceled', closed_at = now()
    where i.status = 'pending' and i.expires_at > now() and i.group_id = new.group_id and i.recipient_id = new.player_id;
  end if;
  return null;
end
$$;
create trigger group_invites_on_block after insert on whosin_private.player_blocks
  for each row execute function whosin_private.revoke_group_invites();
create trigger group_invites_on_preference after insert or update of group_invites on whosin_private.player_privacy
  for each row execute function whosin_private.revoke_group_invites();
create trigger group_invites_on_disconnect after delete on whosin_private.player_requests
  for each row execute function whosin_private.revoke_group_invites();
create trigger group_invites_on_restriction after insert on whosin_private.group_restrictions
  for each row execute function whosin_private.revoke_group_invites();

create function whosin_private.group_invite_is_candidate(sender uuid, recipient uuid, gid text) returns boolean
language sql stable set search_path = pg_catalog as $$
  select whosin_private.group_invite_allowed(sender,recipient,gid) and (
    gid is null or (
      not exists (select from public.group_members m where m.group_id = gid and m.user_id = recipient)
      and not exists (select from whosin_private.group_invitations i where i.group_id = gid and i.recipient_id = recipient
        and ((i.status = 'pending' and i.expires_at > now())
          or (i.status in ('declined','canceled') and i.closed_at >
            now() - (select retry_after from whosin_private.group_invite_policy))))
    ))
$$;

create function public.eligible_group_invite_players(target_group text, candidates uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid();
begin
  if not whosin_private.group_invite_actor(viewer) then raise insufficient_privilege; end if;
  if candidates is null or cardinality(candidates) > 100 then raise invalid_parameter_value; end if;
  if target_group is not null and not exists (select from public.groups g where g.id = target_group and g.created_by = viewer)
    then raise insufficient_privilege; end if;
  return array(select distinct target from unnest(candidates) t(target)
    where whosin_private.group_invite_is_candidate(viewer,target,target_group));
end
$$;

create function public.eligible_group_invite_groups(target_player uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name) order by g.name,g.id),'[]')
  from public.groups g where g.created_by = auth.uid()
    and whosin_private.group_invite_is_candidate(auth.uid(),target_player,g.id)
$$;

-- Each recipient uses its own transaction. Locks are group, player pair,
-- and finally invitation; relationship triggers only touch invitation rows.
create function public.send_group_invitation(target_group text, target_player uuid, request_key text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  inv whosin_private.group_invitations%rowtype;
  policy whosin_private.group_invite_policy%rowtype;
begin
  if not whosin_private.group_invite_actor(viewer) then raise insufficient_privilege; end if;
  if request_key is null or request_key !~ '^[a-zA-Z0-9_-]{8,80}$' or target_player is null or target_player = viewer
    then raise invalid_parameter_value using message = 'Choose a valid invitation recipient.'; end if;
  perform from public.groups g where g.id = target_group and g.created_by = viewer for update;
  if not found then raise insufficient_privilege using message = 'Only the group creator can send invitations.'; end if;
  perform whosin_private.lock_player_pair(viewer,target_player);
  select * into inv from whosin_private.group_invitations i where i.group_id = target_group
    and i.sender_id = viewer and i.recipient_id = target_player and i.request_id = request_key;
  if found then return jsonb_build_object('status',whosin_private.group_invite_state(inv)); end if;

  if not whosin_private.group_invite_allowed(viewer,target_player,target_group)
    or exists (select from public.group_members m where m.group_id = target_group and m.user_id = target_player)
    then raise no_data_found using message = 'This player is unavailable for this invitation.'; end if;

  update whosin_private.group_invitations i set status = 'expired', closed_at = i.expires_at
    where i.group_id = target_group and i.recipient_id = target_player and i.status = 'pending' and i.expires_at <= clock_timestamp();
  if exists (select from whosin_private.group_invitations i where i.group_id = target_group
      and i.recipient_id = target_player and i.status = 'pending')
    then return '{"status":"pending"}'; end if;

  if not whosin_private.group_invite_is_candidate(viewer,target_player,target_group)
    then raise no_data_found using message = 'This player is unavailable for this invitation.'; end if;
  select * into strict policy from whosin_private.group_invite_policy;
  perform pg_advisory_xact_lock(hashtextextended('whosin-group-invite-sender:' || viewer::text,0));
  if (select count(*) from whosin_private.group_invitations i where i.sender_id = viewer and i.created_at > now() - interval '1 day') >= policy.daily_limit
    then raise sqlstate 'PT429' using message = 'Invitation limit reached. Try again later.'; end if;
  insert into whosin_private.group_invitations(group_id,sender_id,recipient_id,request_id,expires_at)
    values (target_group,viewer,target_player,request_key,now() + policy.expires_after);
  return '{"status":"pending"}';
end
$$;

create function public.incoming_group_invitations()
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  with eligible as materialized (
    select i.* from whosin_private.group_invitations i
    where i.recipient_id = auth.uid() and i.status = 'pending'
      and whosin_private.group_invite_state(i) = 'pending'
  )
  select jsonb_build_object('pendingCount',(select count(*) from eligible), 'invitations',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',i.id,'groupName',g.name,'visibility',g.visibility,'venue',g.venue,
      'inviter',jsonb_build_object('name',p.name,'username',p.username),
      'memberCount',jsonb_array_length(coalesce(g.body->'members','[]')),
      'createdAt',i.created_at,'expiresAt',i.expires_at
    ) order by i.created_at desc,i.id)
    from (select * from eligible order by created_at desc,id limit 100) i
    join public.groups g on g.id = i.group_id join public.profiles p on p.id = i.sender_id
  ),'[]'::jsonb))
$$;

create function public.group_invitation_history(target_group text, page integer default 0)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid();
begin
  if not whosin_private.group_invite_actor(viewer)
    or not exists(select from public.groups g where g.id = target_group and g.created_by = viewer)
    then raise insufficient_privilege using message = 'Only the group creator can manage invitations.'; end if;
  if page is null or page not between 0 and 100 then raise invalid_parameter_value; end if;
  return (
    with candidates as (
      select i.*, whosin_private.group_invite_state(i) as resolved
      from whosin_private.group_invitations i where i.group_id = target_group
        and coalesce(i.closed_at,i.expires_at) >= now() - (select history_after from whosin_private.group_invite_policy)
      order by i.created_at desc,i.id offset page * 30 limit 31
    ), numbered as (
      select *, row_number() over (order by created_at desc,id) as n from candidates
    )
    select jsonb_build_object('invitations',coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'player',whosin_private.network_identity(viewer,recipient_id),
      'status',resolved,'createdAt',created_at
    ) order by n) filter (where n <= 30),'[]'::jsonb),
    'nextPage',case when count(*) > 30 and page < 100 then page + 1 end)
    from numbered
  );
end
$$;

create function public.respond_group_invitation(invitation_id uuid, decision text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  inv whosin_private.group_invitations%rowtype;
  g public.groups%rowtype;
  resolved text;
  saved jsonb;
begin
  if not whosin_private.group_invite_actor(viewer) then raise insufficient_privilege; end if;
  if decision is null or decision not in ('accept','decline','cancel') then raise invalid_parameter_value; end if;

  select i.* into inv from whosin_private.group_invitations i join public.groups grp on grp.id = i.group_id
    where i.id = invitation_id and case when decision = 'cancel' then grp.created_by = viewer else i.recipient_id = viewer end;
  if not found then raise no_data_found using message = 'This invitation is unavailable.'; end if;

  select grp.* into g from public.groups grp where grp.id = inv.group_id for update;
  if not found or (decision = 'cancel' and g.created_by is distinct from viewer)
    then raise no_data_found using message = 'This invitation is unavailable.'; end if;
  perform whosin_private.lock_player_pair(inv.sender_id,inv.recipient_id);
  select * into inv from whosin_private.group_invitations where id = invitation_id for update;
  if not found then raise no_data_found using message = 'This invitation is unavailable.'; end if;

  if inv.status <> 'pending' then
    if inv.status = 'accepted' and decision = 'accept' and public.is_group_member(g.id) then
      saved := whosin_private.require_group_member_view(jsonb_build_object('body',g.body,'updated_at',g.updated_at,
        'member_count',jsonb_array_length(g.body->'members')));
    end if;
    return jsonb_build_object('status',inv.status,'group',saved);
  end if;

  if inv.expires_at <= clock_timestamp() then resolved := 'expired';
  elsif not whosin_private.group_invite_allowed(inv.sender_id,inv.recipient_id,inv.group_id) then resolved := 'canceled';
  elsif decision = 'cancel' then resolved := 'canceled';
  elsif decision = 'decline' then resolved := 'declined';
  else
    -- The code stays server-side. Admission reads the latest locked row and
    -- returns the ordinary member projection after writing both membership stores.
    saved := public.join_group(invite_code => g.code);
    resolved := 'accepted';
  end if;
  update whosin_private.group_invitations set status = resolved,
    closed_at = case when resolved = 'expired' then inv.expires_at else now() end where id = inv.id;
  return jsonb_build_object('status',resolved,'group',saved);
end
$$;

create function whosin_private.purge_group_invitations() returns void
language plpgsql set search_path = pg_catalog as $$
begin
  update whosin_private.group_invitations set status = 'expired', closed_at = expires_at
    where status = 'pending' and expires_at <= now();
  delete from whosin_private.group_invitations where closed_at < now() -
    (select history_after from whosin_private.group_invite_policy);
end
$$;

-- Request IDs are stable across interrupted group-creation retries. Existing
-- groups can only be returned to their authenticated creator.
create function public.create_invitable_group(next_body jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid(); gid text := next_body->>'id'; stored public.groups%rowtype;
begin
  if not whosin_private.group_invite_actor(viewer) or gid is null or gid !~ '^g_[a-z0-9]{8,32}$'
    or next_body->>'createdBy' is distinct from viewer::text or public.member_ids(next_body) is distinct from array[viewer]
    or coalesce(next_body->'sessions','[]'::jsonb) <> '[]'::jsonb then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended('whosin-group-create:' || gid,0));
  select * into stored from public.groups where id = gid;
  if found then
    if stored.created_by is distinct from viewer then raise insufficient_privilege; end if;
    return whosin_private.require_group_member_view(jsonb_build_object('body',stored.body,'updated_at',stored.updated_at,
      'member_count',jsonb_array_length(stored.body->'members')));
  end if;
  return public.save_group(next_body,null);
end
$$;

revoke all on function whosin_private.group_invite_actor(uuid), whosin_private.group_invite_allowed(uuid,uuid,text),
  whosin_private.group_invite_state(whosin_private.group_invitations), whosin_private.revoke_group_invites(),
  whosin_private.group_invite_is_candidate(uuid,uuid,text), whosin_private.purge_group_invitations()
  from public,anon,authenticated;
revoke all on function public.eligible_group_invite_players(text,uuid[]), public.eligible_group_invite_groups(uuid),
  public.send_group_invitation(text,uuid,text), public.incoming_group_invitations(),
  public.group_invitation_history(text,integer), public.respond_group_invitation(uuid,text),
  public.create_invitable_group(jsonb) from public,anon,authenticated;
grant execute on function public.eligible_group_invite_players(text,uuid[]), public.eligible_group_invite_groups(uuid),
  public.send_group_invitation(text,uuid,text), public.incoming_group_invitations(),
  public.group_invitation_history(text,integer), public.respond_group_invitation(uuid,text),
  public.create_invitable_group(jsonb) to authenticated;
create or replace function public.save_group(next_body jsonb, expected_at timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  stored public.groups%rowtype;
begin
  if viewer is null then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;
  select g.* into stored from public.groups g where g.id = next_body->>'id' for update;
  if found and (
    not exists (select 1 from public.group_members m where m.group_id = stored.id and m.user_id = viewer)
    or not coalesce(viewer = any(public.member_ids(stored.body)), false)
  ) then
    raise insufficient_privilege using message = 'Join this group before making changes.';
  end if;
  if stored.id is null and not (public.member_ids(next_body) <@ array[viewer]) then
    raise insufficient_privilege using message = 'Players must join a new group themselves.';
  end if;
  if stored.id is not null and (
    not (public.member_ids(next_body) <@ public.member_ids(stored.body))
    or not (array_remove(public.member_ids(stored.body), viewer) <@ public.member_ids(next_body))
  ) then raise insufficient_privilege using message = 'Use the group membership controls to change registered members.'; end if;
  return whosin_private.save_group_for_member(next_body, expected_at);
end
$$;

notify pgrst,'reload schema';
