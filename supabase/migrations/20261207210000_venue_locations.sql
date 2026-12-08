create function whosin_private.check_venue(location jsonb) returns void
language plpgsql immutable set search_path = pg_catalog as $$
declare key text; part jsonb; max_length integer; value text;
begin
  if location is null or location = 'null'::jsonb then return; end if;
  if jsonb_typeof(location) <> 'object' or nullif(btrim(location->>'name'), '') is null then
    raise invalid_parameter_value using message = 'Enter a venue name.';
  end if;
  for key, part in select * from jsonb_each(location) loop
    max_length := case key when 'name' then 120 when 'streetAddress' then 160
      when 'city' then 100 when 'region' then 100 when 'postalCode' then 24 when 'countryCode' then 2 else 0 end;
    value := part #>> '{}';
    if max_length = 0 or jsonb_typeof(part) <> 'string' or char_length(value) > max_length
       or value ~ '[[:cntrl:]]' or (key = 'countryCode' and value !~ '^[A-Z]{2}$') then
      raise invalid_parameter_value using message = 'Check the venue address.';
    end if;
  end loop;
end;
$$;

create function whosin_private.venue_label(label text) returns text
language sql immutable set search_path = pg_catalog as $$
  select case when coalesce(label,'') ~ '[[:digit:]@[:cntrl:]]' then '' else left(btrim(coalesce(label,'')),120) end
$$;

create function whosin_private.effective_venue(doc jsonb, game jsonb) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select coalesce(
    case when game->>'indoors' = 'true' then coalesce(nullif(game->'indoorLocation','null'::jsonb),
      nullif(doc #> '{settings,backupLocation}','null'::jsonb),
      case when nullif(btrim(doc #>> '{settings,backupVenue}'),'') is not null
        then jsonb_build_object('name',btrim(doc #>> '{settings,backupVenue}')) end) end,
    nullif(game->'location','null'::jsonb),
    case when nullif(btrim(game->>'venue'),'') is not null then jsonb_build_object('name',btrim(game->>'venue')) end,
    nullif(doc #> '{settings,homeLocation}','null'::jsonb),
    jsonb_build_object('name',coalesce(nullif(doc->>'venue',''),doc #>> '{settings,defaultVenue}')))
$$;

create function whosin_private.uses_structured_venues() returns boolean
language sql stable set search_path = pg_catalog as $$
  select coalesce(nullif(current_setting('request.headers', true),'')::jsonb->>'x-client-info','') = 'whosin/venues-1'
$$;

create function public.venue_locations_available() returns boolean
language sql stable set search_path = pg_catalog as $$ select true $$;

create function whosin_private.prepare_venue_write(previous jsonb, draft jsonb, creator uuid, viewer uuid)
returns jsonb language plpgsql set search_path = pg_catalog as $$
declare
  old_settings jsonb := previous->'settings';
  settings jsonb := coalesce(draft->'settings','{}');
  games jsonb := '[]';
  game jsonb;
  original jsonb;
  template jsonb;
  location_before jsonb;
  location_after jsonb;
  key text;
  runner text := whosin_private.runner(previous);
begin
  foreach key in array array['homeLocation','backupLocation'] loop
    if old_settings ? key and not settings ? key then
      if (key = 'homeLocation' and draft->'venue' is distinct from previous->'venue')
        or (key = 'backupLocation' and settings->'backupVenue' is distinct from old_settings->'backupVenue') then
        raise insufficient_privilege using message = 'Update Who’s In to change this location.';
      end if;
      settings := settings || jsonb_build_object(key,old_settings->key);
    end if;
    perform whosin_private.check_venue(settings->key);
    if previous is not null and settings->key is distinct from old_settings->key and viewer is distinct from creator then
      raise insufficient_privilege using message = 'Only the group creator can change the group locations.';
    end if;
  end loop;
  if settings ? 'homeLocation'
    and (coalesce(settings #>> '{homeLocation,name}','') is distinct from coalesce(draft->>'venue','')
      or coalesce(settings #>> '{homeLocation,name}','') is distinct from coalesce(settings->>'defaultVenue','')) then
    raise invalid_parameter_value using message = 'The home court label does not match the saved venue.';
  end if;
  if settings ? 'backupLocation' and
     coalesce(settings #>> '{backupLocation,name}','') is distinct from coalesce(settings->>'backupVenue','') then
    raise invalid_parameter_value using message = 'The backup court label does not match the saved venue.';
  end if;
  draft := draft || jsonb_build_object('settings',settings);
  if jsonb_typeof(draft->'sessions') is distinct from 'array' then
    raise invalid_parameter_value using message = 'Check the game list.';
  end if;
  select s into template from jsonb_array_elements(previous->'sessions') s order by s->>'date' desc, s->>'time' desc limit 1;
  for game in select value from jsonb_array_elements(draft->'sessions') loop
    select s into original from jsonb_array_elements(previous->'sessions') s where s->>'id' = game->>'id';
    if original is not null then
      -- A name-only client sees the saved indoor label without the flag when
      -- its resolver would otherwise show the group's newly configured backup.
      if not whosin_private.uses_structured_venues() and original->>'indoors' = 'true'
        and original ? 'indoorLocation' and not game ? 'indoors'
        and original #>> '{indoorLocation,name}' is distinct from old_settings->>'backupVenue' then
        if game->>'venue' is distinct from original #>> '{indoorLocation,name}' then
          raise insufficient_privilege using message = 'Update Who’s In to change this indoor location.';
        end if;
        game := game || jsonb_build_object('venue',original->'venue','indoors',original->'indoors','indoorLocation',original->'indoorLocation');
        if original ? 'location' then game := game || jsonb_build_object('location',original->'location'); end if;
      end if;
      foreach key in array array['location','locationInstructions','indoorLocation','venueTimeZone'] loop
        if original ? key and not game ? key and (key <> 'indoorLocation' or game->>'indoors' = 'true') then
          if key = 'location' and game->'venue' is distinct from original->'venue' then
            raise insufficient_privilege using message = 'Update Who’s In to change this location.';
          end if;
          game := game || jsonb_build_object(key,original->key);
        end if;
      end loop;
      if game->'venueTimeZone' is distinct from original->'venueTimeZone' then
        raise invalid_parameter_value using message = 'The scheduled game time zone cannot be replaced.';
      end if;
      if viewer = creator and not original ? 'location' and nullif(btrim(original->>'venue'),'') is null
         and previous->'venue' is distinct from draft->'venue'
         and coalesce(game->'location','null') = 'null'::jsonb and nullif(btrim(game->>'venue'),'') is null then
        location_before := whosin_private.effective_venue(previous,original - 'indoors');
        if location_before->>'name' is not null then
          game := game || jsonb_build_object('location',location_before,'venue',location_before->>'name');
        end if;
      end if;
      if game->>'indoors' = 'true' and coalesce(original->>'indoors','false') <> 'true' then
        if viewer::text is distinct from runner
           or nullif(btrim(old_settings->>'backupVenue'),'') is null then
          raise insufficient_privilege using message = 'Only the current host can move this game indoors.';
        end if;
        game := game || jsonb_build_object('indoorLocation',
          coalesce(nullif(old_settings->'backupLocation','null'),jsonb_build_object('name',old_settings->>'backupVenue')));
      elsif game->>'indoors' = 'true' and original->>'indoors' = 'true' then
        if game->'indoorLocation' is distinct from original->'indoorLocation' and original ? 'indoorLocation' then
          raise insufficient_privilege using message = 'Use the indoor court controls to move the game.';
        end if;
        if not original ? 'indoorLocation' and (game ? 'indoorLocation' or settings->'backupVenue' is distinct from old_settings->'backupVenue'
           or settings->'backupLocation' is distinct from old_settings->'backupLocation') then
          game := game || jsonb_build_object('indoorLocation',whosin_private.effective_venue(previous,original));
        end if;
      else
        game := game - 'indoorLocation';
      end if;
      location_before := whosin_private.effective_venue(previous,original);
      location_after := whosin_private.effective_venue(draft,game);
      game := game - 'locationChange';
      if location_before is distinct from location_after then
        if viewer::text is distinct from runner or original->>'canceledAt' is not null
           or (case when original ? 'venueTimeZone' then
             concat(original->>'date','T',original->>'time') <=
             to_char(now() at time zone (original->>'venueTimeZone'),'YYYY-MM-DD"T"HH24:MI')
           else original->>'date' < to_char(current_date,'YYYY-MM-DD') end) then
          raise insufficient_privilege using message = 'Only the current host can change the location of an upcoming game.';
        end if;
        game := game || jsonb_build_object('locationChange',jsonb_build_object(
          'from',coalesce(location_before->>'name','Venue TBD'),
          'revision',coalesce((original #>> '{locationChange,revision}')::int,0)+1,
          'timeUnchanged',(original->'date',original->'time') is not distinct from (game->'date',game->'time')));
      elsif original ? 'locationChange' then
        game := game || jsonb_build_object('locationChange',original->'locationChange');
      end if;
    else
      if game ?| array['indoorLocation','locationChange'] then
        raise invalid_parameter_value using message = 'Schedule the game before changing locations.';
      end if;
      if previous is not null and viewer::text is distinct from runner then
        foreach key in array array['location','locationInstructions','venueTimeZone'] loop
          if template ? key and not game ? key then game := game || jsonb_build_object(key,template->key); end if;
          if game->key is distinct from template->key then
            raise insufficient_privilege using message = 'Standing games inherit the scheduled location.';
          end if;
        end loop;
      end if;
    end if;
    if game ? 'venueTimeZone' and not exists (select from pg_timezone_names where name = game->>'venueTimeZone') then
      raise invalid_parameter_value using message = 'The game time zone is invalid.';
    end if;
    perform whosin_private.check_venue(game->'location');
    perform whosin_private.check_venue(game->'indoorLocation');
    if jsonb_typeof(game->'location') = 'object' and game #>> '{location,name}' is distinct from game->>'venue' then
      raise invalid_parameter_value using message = 'The game label does not match the saved venue.';
    end if;
    if game ? 'locationInstructions' and (jsonb_typeof(game->'locationInstructions') <> 'string'
       or char_length(game->>'locationInstructions') > 500
       or regexp_replace(game->>'locationInstructions', E'[\r\n\t]', '', 'g') ~ '[[:cntrl:]]') then
      raise invalid_parameter_value using message = 'Check the location instructions.';
    end if;
    games := games || jsonb_build_array(game);
  end loop;
  return draft || jsonb_build_object('sessions',games);
end;
$$;

revoke all on function whosin_private.check_venue(jsonb), whosin_private.venue_label(text),
  whosin_private.effective_venue(jsonb,jsonb), whosin_private.uses_structured_venues(), whosin_private.prepare_venue_write(jsonb,jsonb,uuid,uuid)
  from public, anon, authenticated;
revoke all on function public.venue_locations_available() from public, anon;
grant execute on function public.venue_locations_available() to authenticated;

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
  return whosin_private.save_group_for_member(whosin_private.prepare_venue_write(stored.body, next_body, stored.created_by, viewer), expected_at);
end
$$;


create or replace function public.redact_group(doc jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'id', doc->>'id',
    'name', coalesce(doc->>'name', ''),
    'venue', whosin_private.venue_label(doc->>'venue'),
    'visibility', 'public',
    'code', '',
    'createdBy', doc->>'createdBy',
    'members', '[]'::jsonb,
    'settings', jsonb_build_object(
      'defaultVenue', whosin_private.venue_label(doc->>'venue'),
      'defaultTime', '',
      'defaultCourts', 0,
      'venmo', '',
      'cashapp', ''
    ),
    'sessions', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', session->>'id',
          'date', coalesce(session->>'date', ''),
          'time', coalesce(session->>'time', ''),
          'venue', whosin_private.venue_label(whosin_private.effective_venue(doc,session)->>'name'),
          'courts', coalesce((session->>'courts')::int, 0),
          'cap', coalesce((session->>'cap')::int, 0),
          'totalCost', 0,
          'splitMode', 'even',
          'fixedPerPlayer', 0,
          'createdAt', coalesce((session->>'createdAt')::bigint, 0),
          'canceledAt', session->'canceledAt',
          'rsvps', '{}'::jsonb,
          'payments', '[]'::jsonb,
          'inOrder', '[]'::jsonb,
          'waitlistOrder', '[]'::jsonb,
          'confirmedCount', (
            select count(*)
            from jsonb_each(coalesce(session->'rsvps', '{}'::jsonb)) reply
            where reply.value = '"in"'::jsonb
          ),
          'waitlistCount', (
            select count(*)
            from jsonb_each(coalesce(session->'rsvps', '{}'::jsonb)) reply
            where reply.value = '"waitlist"'::jsonb
          )
        )
      ), '[]'::jsonb)
      from jsonb_array_elements(coalesce(doc->'sessions', '[]'::jsonb)) session
    )
  );
$$;
create or replace function public.invite_preview(invite_code text, target_id text, session_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  item public.groups%rowtype;
  game jsonb;
  normalized text := upper(regexp_replace(coalesce(invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  shown_venue text;
begin
  if normalized <> '' then
    select * into item from public.groups where code = normalized;
  elsif coalesce(target_id, '') <> '' then
    select * into item from public.groups where id = target_id and visibility = 'public';
  end if;
  if item.id is null then
    return null;
  end if;
  if coalesce(session_id, '') <> '' then
    select session into game
    from jsonb_array_elements(coalesce(item.body->'sessions', '[]'::jsonb)) session
    where session->>'id' = session_id;
    if game is null then
      return jsonb_build_object('name', item.name, 'missingGame', true);
    end if;
  else
    return jsonb_build_object('name', item.name, 'missingGame', false);
  end if;

  shown_venue := whosin_private.venue_label(whosin_private.effective_venue(item.body,game)->>'name');

  return jsonb_build_object(
    'name', item.name,
    'date', coalesce(game->>'date', ''),
    'time', coalesce(game->>'time', ''),
    'venue', shown_venue,
    'canceled', game->>'canceledAt' is not null,
    'cap', coalesce((game->>'cap')::int, 0),
    'inCount', (
      select count(*)
      from jsonb_each(coalesce(game->'rsvps', '{}'::jsonb)) reply
      where reply.value = '"in"'::jsonb
    ),
    'missingGame', false
  );
end;
$$;

create or replace function public.incoming_group_invitations()
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  with eligible as materialized (
    select i.* from whosin_private.group_invitations i
    where i.recipient_id = auth.uid() and i.status = 'pending'
      and whosin_private.group_invite_state(i) = 'pending'
  )
  select jsonb_build_object('pendingCount',(select count(*) from eligible), 'invitations',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',i.id,'groupName',g.name,'visibility',g.visibility,'venue',whosin_private.venue_label(g.venue),
      'inviter',jsonb_build_object('name',p.name,'username',p.username),
      'memberCount',jsonb_array_length(coalesce(g.body->'members','[]')),
      'createdAt',i.created_at,'expiresAt',i.expires_at
    ) order by i.created_at desc,i.id)
    from (select * from eligible order by created_at desc,id limit 100) i
    join public.groups g on g.id = i.group_id join public.profiles p on p.id = i.sender_id
  ),'[]'::jsonb))
$$;


create or replace function whosin_private.project(envelope jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
declare
  doc jsonb := envelope->'body';
  viewer text := auth.uid()::text;
  games jsonb;
begin
  if not (viewer = any(public.member_ids(doc)::text[])) then viewer := null; end if;
  if viewer is not null and not whosin_private.uses_structured_venues() then
    select coalesce(jsonb_agg(case
      when game->>'indoors' = 'true' and game ? 'indoorLocation'
        and game #>> '{indoorLocation,name}' is distinct from doc #>> '{settings,backupVenue}'
      then (game - 'indoors' - 'indoorLocation' - 'location') || jsonb_build_object('venue',game #>> '{indoorLocation,name}')
      else game end order by n),'[]')
    into games from jsonb_array_elements(doc->'sessions') with ordinality as s(game,n);
    doc := doc || jsonb_build_object('sessions',games);
    envelope := jsonb_set(envelope,'{body}',doc);
  end if;
  if viewer = whosin_private.runner(doc) then return envelope; end if;
  select coalesce(jsonb_agg((game - 'payments' - 'paid') ||
      jsonb_build_object('paid', whosin_private.status(game, viewer)) order by n), '[]')
    into games from jsonb_array_elements(doc->'sessions') with ordinality as s(game,n);
  return jsonb_set(envelope, '{body}', doc || jsonb_build_object('sessions',games,'_paymentView','status'));
end $$;

notify pgrst,'reload schema';
