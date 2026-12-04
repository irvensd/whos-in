begin;
insert into auth.users(id,email,raw_user_meta_data) values
  ('53000000-0000-0000-0000-000000000001','profile-a@example.test','{"name":"Dana"}'),
  ('53000000-0000-0000-0000-000000000002','profile-b@example.test','{"name":"River"}'),
  ('53000000-0000-0000-0000-000000000003','profile-c@example.test','{"name":"Sky"}');

do $$
begin
  if has_function_privilege('anon','public.get_player_profile(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.authorized_player_avatar(uuid,uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.commit_player_avatar(uuid,text,integer)','EXECUTE')
    or has_column_privilege('authenticated','public.profiles','bio','UPDATE')
    or has_column_privilege('authenticated','public.profiles','avatar_path','UPDATE')
    or (select public from storage.buckets where id = 'player-avatars')
  then raise exception 'profile grants or bucket privacy are unsafe'; end if;
end $$;

set local role authenticated;
do $$
declare
  a uuid := '53000000-0000-0000-0000-000000000001';
  b uuid := '53000000-0000-0000-0000-000000000002';
  c uuid := '53000000-0000-0000-0000-000000000003';
  request_id uuid;
  result jsonb;
  fields jsonb := '{"name":"Dana Rivers","bio":"Morning doubles","city":"Houston","region":"Texas","countryCode":"us","skillLevel":"3.5","duprRating":3.625,"playingStyle":"Competitive","preferredFormat":"Doubles","dominantHand":"Left-handed","availability":["Weekend evenings","Weekday mornings","Weekend evenings"],"visibility":"connections"}';
begin
  perform set_config('request.jwt.claim.sub',a::text,true);
  result := public.get_player_profile();
  if result #>> '{owner,revision}' <> '0' or result #>> '{details,bio}' <> '' then
    raise exception 'legacy profile is not editable';
  end if;
  perform public.save_player_username('dana');
  result := public.save_player_profile(fields,0);
  if result #>> '{details,bio}' <> 'Morning doubles'
    or result #> '{details,availability}' <> '["Weekday mornings","Weekend evenings"]'
    or result #>> '{details,countryCode}' <> 'US'
    or result #>> '{owner,revision}' <> '1'
  then raise exception 'profile did not save the canonical form'; end if;
  begin
    perform public.save_player_profile(fields,0);
    raise exception 'stale edit succeeded';
  exception when serialization_failure then null;
  end;
  begin
    perform public.save_player_profile(fields || '{"connectionCount":99}',1);
    raise exception 'derived count accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_player_profile(fields || '{"duprRating":9}',1);
    raise exception 'invalid rating accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_player_profile(fields || '{"city":"12 Main Street"}',1);
    raise exception 'street address accepted in locality field';
  exception when invalid_parameter_value then null;
  end;

  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.save_player_username('river');
  result := public.get_player_profile(a);
  if result is distinct from jsonb_build_object('id',a,'name','Dana Rivers','username','dana','relationship',null) then
    raise exception 'restricted profile disclosed extra fields: %', result;
  end if;
  if exists (select 1 from public.profiles where id = a) then raise exception 'cross-account table read succeeded'; end if;
  begin
    perform public.save_player_profile(fields || jsonb_build_object('id',a),0);
    raise exception 'cross-account input accepted';
  exception when invalid_parameter_value then null;
  end;

  result := public.send_player_request(a);
  request_id := (result #>> '{connections,0,requestId}')::uuid;
  if public.get_player_profile(a) ? 'details' then raise exception 'pending request granted access'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.respond_player_request(request_id,true);
  perform public.save_player_username('dana_rivers');
  perform set_config('request.jwt.claim.sub',b::text,true);
  result := public.get_player_profile(a);
  if result #>> '{relationship,status}' <> 'connected' or result->>'username' <> 'dana_rivers'
    or result #>> '{details,connectionCount}' <> '1' or result ? 'owner'
    or result::text ~* '(email|venmo|cashapp|password|device|balance)'
  then raise exception 'connected profile response is incorrect: %', result; end if;

  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.save_player_username('sky');
  if public.get_player_profile(a) ? 'details' then raise exception 'third account received details'; end if;
end $$;

reset role;
set local role service_role;
do $$
declare
  a uuid := '53000000-0000-0000-0000-000000000001';
  b uuid := '53000000-0000-0000-0000-000000000002';
  c uuid := '53000000-0000-0000-0000-000000000003';
  photo text := a::text || '/f85b0722-dc81-41c5-a6bd-e1027f110e71.jpg';
  replacement text := a::text || '/2054afbf-c6f4-4b63-94dc-93996a5cc596.jpg';
begin
  begin
    perform public.stage_player_avatar(b,photo,0);
    raise exception 'cross-owner photo path accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.stage_player_avatar(a,photo,1);
  perform public.commit_player_avatar(a,photo,1);
  if public.authorized_player_avatar(c,a) is not null or public.authorized_player_avatar(b,a) is distinct from photo
  then raise exception 'photo visibility did not match the profile'; end if;
  perform public.stage_player_avatar(a,replacement,2);
  perform public.commit_player_avatar(a,replacement,2);
  if not photo = any(public.due_player_avatars()) or replacement = any(public.due_player_avatars()) then
    raise exception 'replacement cleanup did not protect the current photo';
  end if;
  perform public.ack_player_avatar_cleanup(array[photo]);
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','53000000-0000-0000-0000-000000000001',true);
select public.delete_account();
reset role;
set local role service_role;
do $$
begin
  if not '53000000-0000-0000-0000-000000000001/2054afbf-c6f4-4b63-94dc-93996a5cc596.jpg' = any(public.due_player_avatars()) then
    raise exception 'deleted profile did not queue its photo';
  end if;
end $$;
rollback;
\echo 'Player profile and avatar authorization tests passed.'
