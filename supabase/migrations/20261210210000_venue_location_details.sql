-- Extend the existing venue documents without changing grants or projections.
create or replace function whosin_private.check_venue(location jsonb) returns void
language plpgsql immutable set search_path = pg_catalog as $$
declare key text; part jsonb; max_length integer; value text;
begin
  if location is null or location = 'null'::jsonb then return; end if;
  if jsonb_typeof(location) <> 'object' or nullif(btrim(location->>'name'), '') is null then
    raise invalid_parameter_value using message = 'Enter a venue name.';
  end if;
  for key, part in select * from jsonb_each(location) loop
    if key in ('latitude','longitude') then
      if jsonb_typeof(part) <> 'number' then
        raise invalid_parameter_value using message = 'Check the venue coordinates.';
      end if;
      if abs((part #>> '{}')::numeric) > (case when key = 'latitude' then 90 else 180 end) then
        raise invalid_parameter_value using message = 'Check the venue coordinates.';
      end if;
      continue;
    end if;
    max_length := case key when 'name' then 120 when 'streetAddress' then 160
      when 'city' then 100 when 'region' then 100 when 'postalCode' then 24 when 'countryCode' then 2 when 'provider' then 16 when 'providerPlaceId' then 512
      when 'formattedAddress' then 360 when 'sourceAttribution' then 240 else 0 end;
    value := part #>> '{}';
    if max_length = 0 or jsonb_typeof(part) <> 'string' or char_length(value) > max_length
       or value ~ '[[:cntrl:]]' or (key = 'countryCode' and value !~ '^[A-Z]{2}$') then
      raise invalid_parameter_value using message = 'Check the venue address.';
    end if;
  end loop;
  if (location ? 'latitude') <> (location ? 'longitude') then
    raise invalid_parameter_value using message = 'Check the venue coordinates.';
  end if;
  if (location ? 'provider'
      and (location->>'provider' <> 'geoapify' or not location ? 'latitude'
        or nullif(btrim(location->>'formattedAddress'),'') is null
        or nullif(btrim(location->>'providerPlaceId'),'') is null))
    or (not location ? 'provider' and location ?| array['providerPlaceId','formattedAddress','sourceAttribution']) then
    raise invalid_parameter_value using message = 'Check the selected venue details.';
  end if;
end;
$$;

create function whosin_private.venue_has_destination(location jsonb) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select coalesce(
    (location ? 'latitude' and location ? 'longitude')
    or (nullif(btrim(location->>'streetAddress'),'') is not null
      and coalesce(nullif(btrim(location->>'city'),''),nullif(btrim(location->>'postalCode'),'')) is not null),
    false)
$$;
revoke all on function whosin_private.venue_has_destination(jsonb) from public, anon, authenticated;

create or replace function whosin_private.prepare_venue_write(previous jsonb, draft jsonb, creator uuid, viewer uuid)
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
        location_before := whosin_private.effective_venue(previous,original);
        if game->'indoorLocation' is distinct from original->'indoorLocation' then
          location_after := game->'indoorLocation';
          -- Fill a missing address at the same indoor court. The effective-location
          -- check below still enforces the active runner and upcoming game.
          if not coalesce((
            location_after->>'name' = location_before->>'name'
            and not whosin_private.venue_has_destination(location_before)
            and whosin_private.venue_has_destination(location_after)
          ),false) then
            if original ? 'indoorLocation' then
              raise insufficient_privilege using message = 'Use the indoor court controls to move the game.';
            end if;
            game := game || jsonb_build_object('indoorLocation',location_before);
          end if;
        elsif not original ? 'indoorLocation' and (
          settings->'backupVenue' is distinct from old_settings->'backupVenue'
          or settings->'backupLocation' is distinct from old_settings->'backupLocation'
        ) then
          game := game || jsonb_build_object('indoorLocation',location_before);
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

create function public.venue_locations_extended() returns boolean
language sql stable set search_path = pg_catalog as $$ select true $$;
revoke all on function public.venue_locations_extended() from public, anon;
grant execute on function public.venue_locations_extended() to authenticated;

notify pgrst,'reload schema';
