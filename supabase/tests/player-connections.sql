begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('40000000-0000-0000-0000-000000000001', 'paddle-a@example.test', '{"name":"Avery"}'),
  ('40000000-0000-0000-0000-000000000002', 'paddle-b@example.test', '{"name":"Blake"}'),
  ('40000000-0000-0000-0000-000000000003', 'paddle-c@example.test', '{"name":"Casey"}');

set local role anon;
do $$
begin
  if has_function_privilege('public.search_player(text)', 'execute')
    or has_function_privilege('public.player_directory()', 'execute')
    or has_function_privilege('public.send_player_request(uuid)', 'execute') then
    raise exception 'anonymous access to player requests or search';
  end if;
end $$;

set local role authenticated;
do $$
declare
  avery uuid := '40000000-0000-0000-0000-000000000001';
  blake uuid := '40000000-0000-0000-0000-000000000002';
  casey uuid := '40000000-0000-0000-0000-000000000003';
  result jsonb;
  request_id uuid;
  declined_id uuid;
begin
  perform set_config('request.jwt.claim.sub', blake::text, true);
  perform public.save_player_username('backhand_2');
  perform set_config('request.jwt.claim.sub', avery::text, true);
  begin
    perform public.send_player_request(blake);
    raise exception 'sender without username sent a request';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.search_player('backhand_2');
    raise exception 'discovery allowed a player without a username';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_player_username('backhand_2');
    raise exception 'duplicate username was accepted';
  exception when unique_violation then null;
  end;
  perform public.save_player_username('drop_shot');
  if public.search_player('backhand_2') is distinct from
    jsonb_build_object('id', blake, 'name', 'Blake', 'username', 'backhand_2') then
    raise exception 'username search returned the wrong projection';
  end if;
  if public.search_player('backhand') is not null or exists (select from public.profiles where id = blake) then
    raise exception 'partial username or full private profile was visible';
  end if;
  if public.search_player('drop_shot') is not null then
    raise exception 'search returned viewer';
  end if;
  begin
    perform public.send_player_request(avery);
    raise exception 'self request was accepted';
  exception when no_data_found then null;
  end;

  result := public.send_player_request(blake);
  request_id := (result #>> '{connections,0,requestId}')::uuid;
  if result #>> '{connections,0,status}' is distinct from 'outgoing' or request_id is null
    or jsonb_array_length(public.send_player_request(blake)->'connections') <> 1 then
    raise exception 'send or retry produced the wrong result: %', result;
  end if;
  begin
    perform public.respond_player_request(request_id, true);
    raise exception 'sender accepted their own request';
  exception when no_data_found then null;
  end;

  perform set_config('request.jwt.claim.sub', casey::text, true);
  if public.player_directory()->'connections' is distinct from '[]'::jsonb then
    raise exception 'third account could see requests';
  end if;
  begin
    perform public.respond_player_request(request_id, false);
    raise exception 'third account could decline a request';
  exception when no_data_found then null;
  end;

  perform set_config('request.jwt.claim.sub', blake::text, true);
  result := public.send_player_request(avery);
  if result #>> '{connections,0,status}' is distinct from 'incoming'
    or jsonb_array_length(result->'connections') <> 1 then
    raise exception 'reciprocal request produced a second row: %', result;
  end if;
  if public.respond_player_request(request_id, false)->'connections' is distinct from '[]'::jsonb then
    raise exception 'declined request was still in the inbox';
  end if;
  declined_id := request_id;

  perform set_config('request.jwt.claim.sub', avery::text, true);
  result := public.send_player_request(blake);
  request_id := (result #>> '{connections,0,requestId}')::uuid;
  if request_id is null or request_id = declined_id then
    raise exception 'resend reused a declined request';
  end if;
  perform set_config('request.jwt.claim.sub', blake::text, true);
  result := public.respond_player_request(request_id, true);
  if result #>> '{connections,0,status}' is distinct from 'connected'
    or public.respond_player_request(request_id, true) is distinct from result then
    raise exception 'accept or retry produced the wrong result: %', result;
  end if;
  perform public.delete_account();
  perform set_config('request.jwt.claim.sub', avery::text, true);
  if public.player_directory()->'connections' is distinct from '[]'::jsonb
    or public.search_player('backhand_2') is not null then
    raise exception 'deleted account stayed in requests or search';
  end if;
end $$;

rollback;
