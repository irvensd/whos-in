begin;
insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values
  ('51000000-0000-0000-0000-000000000001', 'private-a@example.test', null,
    jsonb_build_object('name', 'Avery', 'requested_username', '@Avery_7', 'signup_continuation',
      public.stage_signup_invite('{"code":"BC2345","sessionId":"game_1","ignored":"private"}'))),
  ('51000000-0000-0000-0000-000000000002', 'private-b@example.test', now(), '{"name":"Blake"}');

do $$
begin
  if has_column_privilege('authenticated', 'public.profiles', 'username', 'UPDATE')
    or has_column_privilege('authenticated', 'public.profiles', 'username', 'INSERT')
    or has_function_privilege('anon', 'public.check_username_availability(text,text,uuid)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.check_username_availability(text,text,uuid)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.check_username_availability(text,text,uuid)', 'EXECUTE')
    or has_function_privilege('anon', 'public.pending_signup_invite()', 'EXECUTE') then
    raise exception 'username or invite grants are incorrect';
  end if;
  begin
    insert into auth.users(id,email,raw_user_meta_data) values
      ('51000000-0000-0000-0000-000000000003','private-c@example.test','{"requested_username":"@Support"}');
    raise exception 'signup accepted a reserved username';
  exception when invalid_parameter_value then null;
  end;
end
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000001', true);
do $$
begin
  if public.pending_signup_invite() is not null or exists(select 1 from public.profiles where username is not null) then
    raise exception 'unverified signup became active';
  end if;
  begin
    perform public.save_player_username('avery_7');
    raise exception 'unverified username claim succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set username = 'bypass';
    raise exception 'direct username update succeeded';
  exception when insufficient_privilege then null;
  end;
  update public.profiles set name = 'Avery Test' where id = auth.uid();
end
$$;

reset role;
update auth.users set email_confirmed_at = now() where id = '51000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$
declare
  avery uuid := '51000000-0000-0000-0000-000000000001';
  blake uuid := '51000000-0000-0000-0000-000000000002';
  target jsonb := '{"code":"BC2345","sessionId":"game_1"}';
begin
  perform set_config('request.jwt.claim.sub', blake::text, true);
  if public.pending_signup_invite() is not null then raise exception 'invite leaked to another player'; end if;
  perform public.save_player_username('blake_7');
  perform set_config('request.jwt.claim.sub', avery::text, true);
  if public.pending_signup_invite() is distinct from target then raise exception 'signup invite was not preserved'; end if;
  perform public.clear_signup_invite('{"code":"PX6789"}');
  if public.pending_signup_invite() is distinct from target then raise exception 'opening another invite consumed the pending invite'; end if;
  perform public.clear_signup_invite(target);
  if public.pending_signup_invite() is not null then raise exception 'consumed invite survived'; end if;
  if (public.save_player_username(E' \t@AvERY_7 ') ->> 'username') is distinct from 'avery_7' then
    raise exception 'server claim normalization is incorrect';
  end if;
  perform public.save_player_username('avery_8');
  perform set_config('request.jwt.claim.sub', blake::text, true);
  begin
    perform public.save_player_username('avery_7');
    raise exception 'recently released handle was claimable';
  exception when unique_violation then null;
  end;
  if public.search_player('avery_7') is not null or public.search_player('avery_8')
    is distinct from jsonb_build_object('id', avery, 'name', 'Avery Test', 'username', 'avery_8') then
    raise exception 'discovery resolved a historical name or leaked private data';
  end if;
  perform set_config('request.jwt.claim.sub', avery::text, true);
  perform public.save_player_username('avery_7');
  perform public.delete_account();
  perform set_config('request.jwt.claim.sub', blake::text, true);
  begin
    perform public.save_player_username('avery_7');
    raise exception 'deleted account handle was immediately claimable';
  exception when unique_violation then null;
  end;
end
$$;

reset role;
update whosin_private.username_holds
set expires_at = now() - interval '1 second'
where username = 'avery_8';
set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000002', true);
do $$
begin
  if (public.save_player_username('avery_8')->>'username') is distinct from 'avery_8' then
    raise exception 'expired username hold still blocked another player';
  end if;
end
$$;

reset role;
set local role service_role;
do $$
declare
  request_key text := repeat('a',64);
begin
  if public.check_username_availability('avery_7', request_key, null) <> '{"available":false}'
    or public.check_username_availability('crosscourt', request_key, null) <> '{"available":true}' then
    raise exception 'availability returned the wrong status';
  end if;
  for i in 1..58 loop
    perform public.check_username_availability('crosscourt', request_key, null);
  end loop;
  if public.check_username_availability('crosscourt', request_key, null) <> '{"limited":true}' then
    raise exception 'availability has no request limit';
  end if;
end
$$;
rollback;
