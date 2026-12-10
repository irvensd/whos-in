begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('62000000-0000-4000-8000-000000000001','location-host@example.test','{"name":"Location Host"}'),
 ('62000000-0000-4000-8000-000000000002','location-player@example.test','{"name":"Location Player"}'),
 ('62000000-0000-4000-8000-000000000003','location-outsider@example.test','{"name":"Location Outsider"}');
update public.profiles set username = 'location_fixture_' || right(id::text,1)
  where id::text like '62000000-0000-4000-8000-%';

do $$
declare
  host uuid := '62000000-0000-4000-8000-000000000001';
  player uuid := '62000000-0000-4000-8000-000000000002';
  home jsonb := '{"name":"Open Court","streetAddress":"124 Main St","city":"Houston","countryCode":"US"}';
  backup jsonb := '{"name":"Indoor Court","streetAddress":"251 Rest Ave","city":"Houston","countryCode":"US"}';
  selected jsonb := '{"name":"Open Court","latitude":29.77,"longitude":-95.44,"provider":"geoapify","providerPlaceId":"fixture-court","formattedAddress":"124 Main St, Houston","sourceAttribution":"OpenStreetMap contributors"}';
  doc jsonb;
  response jsonb;
  changed jsonb;
  guard oid := 'whosin_private.prepare_venue_write(jsonb,jsonb,uuid,uuid)'::regprocedure;
  gid constant text := 'g_locationfixture';
  code constant text := 'LCAT98';
begin
  perform set_config('request.headers','{"x-client-info":"whosin/venues-1"}',true);
  set local role anon;
  if has_function_privilege(guard,'execute')
     or has_function_privilege('public.venue_locations_available()','execute')
     or has_function_privilege('public.venue_locations_extended()','execute') then raise exception 'Unexpected anonymous grants'; end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',host::text,true);
  response := public.create_invitable_group(jsonb_build_object('id',gid,'code',code,'name','Location test','venue',home->>'name',
    'createdBy',host,'visibility','private','members',jsonb_build_array(jsonb_build_object('id',host,'role','organizer','name','Location Host','guest',false)),
    'settings',jsonb_build_object('homeLocation',home,'defaultVenue',home->>'name','backupLocation',backup,'backupVenue',backup->>'name'),'sessions','[]'::jsonb));
  doc := jsonb_set(response->'body','{sessions}',jsonb_build_array(jsonb_build_object(
    'id','s_locationfixture','date',current_date::text,'time','23:59','venue',home->>'name','location',home,
    'locationInstructions','South gate', 'courts',1,'cap',4,'totalCost',25,'splitMode','even','fixedPerPlayer',0,
    'rsvps','{}'::jsonb,'inOrder','[]'::jsonb,'waitlistOrder','[]'::jsonb,'payments','[]'::jsonb)));
  response := public.save_group(doc,(response->>'updated_at')::timestamptz);
  begin
    perform public.save_group(jsonb_set(response->'body','{sessions,0,location,latitude}','12'),(response->>'updated_at')::timestamptz);
    raise exception 'Malformed location accepted';
  exception when invalid_parameter_value then null; end;
  response := public.save_group(jsonb_set(response->'body','{sessions,0,location}',selected),(response->>'updated_at')::timestamptz);
  if response #> '{body,sessions,0,location}' is distinct from selected then raise exception 'Provider selection was not saved'; end if;
  begin
    perform public.save_group(jsonb_set(response->'body','{sessions,0,location,longitude}','181'),(response->>'updated_at')::timestamptz);
    raise exception 'An out of range coordinate was accepted';
  exception when invalid_parameter_value then null; end;
  response := public.save_group(jsonb_set(response->'body','{sessions,0,location}',home),(response->>'updated_at')::timestamptz);
  perform set_config('request.jwt.claim.sub',player::text,true);
  response := public.join_group(invite_code=>code);
  if response #> '{body,sessions,0,location}' is distinct from home then raise exception 'Member lost structured venue'; end if;
  begin
    perform public.save_group(jsonb_set(response->'body','{sessions,0,locationInstructions}','"Other gate"'),(response->>'updated_at')::timestamptz);
    raise exception 'An ordinary member edited instructions';
  exception when insufficient_privilege then null; end;
  changed := ((response #> '{body,sessions,0}') - 'paid' - 'locationChange')
    || jsonb_build_object('date', (current_date + 7)::text, 'id', 's_' || to_char(current_date + 7,'YYYYMMDD'))
    || jsonb_build_object('location',home || '{"streetAddress":"99 Wrong Street"}');
  begin
    perform public.save_group(jsonb_set(response->'body','{sessions}',(response #> '{body,sessions}') || jsonb_build_array(changed)),
      (response->>'updated_at')::timestamptz);
    raise exception 'Standing-week write injected a new destination';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',host::text,true);
  response := public.group_for_join(gid);
  response := public.save_group(jsonb_set(response->'body','{sessions,0,indoors}','true'),(response->>'updated_at')::timestamptz);
  if response #> '{body,sessions,0,indoorLocation}' is distinct from backup
    or response #>> '{body,sessions,0,locationChange,from}' is distinct from home->>'name' then
    raise exception 'Indoor snapshot not canonical';
  end if;
  changed := jsonb_set(jsonb_set(response->'body','{settings,backupLocation}','{"name":"Other gym"}'),'{settings,backupVenue}','"Other gym"');
  response := public.save_group(changed,(response->>'updated_at')::timestamptz);
  if response #> '{body,sessions,0,indoorLocation}' is distinct from backup then raise exception 'Backup setting changed an existing game'; end if;
  perform set_config('request.headers','{}',true);
  changed := public.group_for_join(gid);
  if changed #>> '{body,sessions,0,venue}' is distinct from backup->>'name'
     or (changed #> '{body,sessions,0}') ? 'indoors' then raise exception 'Legacy venue label mismatch'; end if;
  response := public.save_group(changed->'body',(changed->>'updated_at')::timestamptz);
  perform set_config('request.headers','{"x-client-info":"whosin/venues-1"}',true);
  response := public.group_for_join(gid);
  if response #> '{body,sessions,0,indoorLocation}' is distinct from backup then
    raise exception 'A legacy save removed the indoor snapshot';
  end if;
  set local role anon;
  doc := public.invite_preview(code,'','s_locationfixture');
  if doc->>'venue' is distinct from backup->>'name' or doc::text ~ '251 Rest|South gate|indoorLocation' then
    raise exception 'Preview should see effective label only';
  end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',host::text,true);
  response := public.group_for_join(gid);
  response := public.save_group(jsonb_set(response->'body','{sessions,0,indoors}','false'),(response->>'updated_at')::timestamptz);
  if response #> '{body,sessions,0,location}' is distinct from home or (response #> '{body,sessions,0}') ? 'indoorLocation' then
    raise exception 'Original location not restored';
  end if;
  response := public.save_group(jsonb_set(response->'body','{sessions,0,indoors}','true'),(response->>'updated_at')::timestamptz);
  changed := jsonb_set(response->'body','{sessions,0,indoorLocation}','{"name":"Other gym","streetAddress":"30 Court Road","postalCode":"77001"}');
  perform set_config('request.jwt.claim.sub',player::text,true);
  begin
    perform public.save_group(changed,(response->>'updated_at')::timestamptz);
    raise exception 'Ordinary member enriched an indoor destination';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',host::text,true);
  response := public.save_group(changed,(response->>'updated_at')::timestamptz);
  if response #>> '{body,sessions,0,indoorLocation,streetAddress}' is distinct from '30 Court Road'
     or response #>> '{body,sessions,0,indoors}' is distinct from 'true'
     or response #> '{body,sessions,0,location}' is distinct from home then
    raise exception 'An indoor address update did not preserve the indoor game and original venue';
  end if;

end $$;
rollback;
\echo 'Structured venue validation, member-only projection, and indoor snapshots passed.'
