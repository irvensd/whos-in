begin;
insert into auth.users(id,email,raw_user_meta_data) values
  ('56000000-0000-4000-8000-000000000001','safety-a@example.test','{"name":"Safety A"}'),
  ('56000000-0000-4000-8000-000000000002','safety-b@example.test','{"name":"Safety B"}'),
  ('56000000-0000-4000-8000-000000000003','safety-c@example.test','{"name":"Safety C"}');
update public.profiles set username = 'safety_' || right(id::text,1)
where id::text like '56000000-0000-4000-8000-%';

do $$
declare
  a uuid := '56000000-0000-4000-8000-000000000001';
  b uuid := '56000000-0000-4000-8000-000000000002';
  c uuid := '56000000-0000-4000-8000-000000000003';
  req uuid;
  report uuid;
  review_fn oid := 'whosin_private.review_player_report(uuid,text,text)'::regprocedure;
  reports_table oid := 'whosin_private.player_reports'::regclass;
  found_group jsonb;
  old_game jsonb := jsonb_build_object('id','past','date','2000-01-01','cap',1,'totalCost',10,'feeLocked',10,
    'rsvps',jsonb_build_object(b,'in'),'inOrder',jsonb_build_array(b),'waitlistOrder','[]'::jsonb,
    'payments',jsonb_build_array(jsonb_build_object('id','prior-payment','memberId',b,'amountCents',1000)));
  free_game jsonb := jsonb_build_object('id','future-free','date','2090-01-01','cap',1,'totalCost',0,
    'rsvps',jsonb_build_object(b,'in',c,'waitlist'),'inOrder',jsonb_build_array(b),'waitlistOrder',jsonb_build_array(c));
  paid_game jsonb := old_game || '{"id":"future-paid","date":"2090-01-02"}';
begin
  set local role anon;
  if has_function_privilege('public.player_safety()','execute')
    or has_function_privilege('public.my_player_reports()','execute')
    or has_function_privilege('public.moderate_group_member(text,uuid,text)','execute') then
    raise exception 'Anonymous safety grant';
  end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.save_player_safety('players',false,'connections','nobody');
  perform set_config('request.jwt.claim.sub',a::text,true);
  if (public.get_player_profile(b) ? 'details') is not true then raise exception 'All-player profile hidden'; end if;
  begin
    perform public.send_player_request(b);
    raise exception 'Disabled requests bypassed';
  exception when no_data_found then null;
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.save_player_safety('players',true,'connections','nobody');
  perform set_config('request.jwt.claim.sub',a::text,true);
  req := (public.send_player_request(b) #>> '{connections,0,requestId}')::uuid;
  perform public.end_player_connection(req,false);
  if public.player_directory()->'connections' <> '[]'::jsonb then raise exception 'Cancel failed'; end if;
  req := (public.send_player_request(b) #>> '{connections,0,requestId}')::uuid;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.end_player_connection(req,false);
  perform public.save_player_safety('players',false,'connections','nobody');
  perform public.respond_player_request(req,true);
  reset role;
  if not whosin_private.can_invite_player(a,b,'group') or whosin_private.can_invite_player(a,b,'game')
    or whosin_private.can_invite_player(c,b,'group') then raise exception 'Invitation policy failed'; end if;
  set local role authenticated;
  perform public.end_player_connection(req,true);
  if public.player_directory()->'connections' <> '[]'::jsonb then raise exception 'Remove failed'; end if;
  perform public.save_player_safety('players',true,'connections','nobody');

  perform set_config('request.jwt.claim.sub',a::text,true);
  req := (public.send_player_request(b) #>> '{connections,0,requestId}')::uuid;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.respond_player_request(req,true);
  perform public.set_player_block(a,true);
  perform set_config('request.jwt.claim.sub',a::text,true);
  if public.search_player('safety_2') is not null or public.player_directory()->'connections' <> '[]'::jsonb then
    raise exception 'Block did not invalidate discovery and directory';
  end if;
  begin
    perform public.get_player_profile(b);
    raise exception 'Blocked profile returned';
  exception when no_data_found then null;
  end;
  begin
    perform public.send_player_request(b);
    raise exception 'Blocked request allowed';
  exception when no_data_found then null;
  end;
  perform public.set_player_block(b,true);
  perform public.set_player_block(b,false);
  if public.search_player('safety_2') is not null then raise exception 'Reverse block was removed'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.set_player_block(a,false);
  if public.search_player('safety_1') is null or public.player_directory()->'connections' <> '[]'::jsonb then
    raise exception 'Unblock restored old relationship or hid identity';
  end if;
  perform public.send_player_request(c);
  perform public.set_player_block(c,true);
  if public.player_directory()->'connections' <> '[]'::jsonb then raise exception 'Block did not cancel pending'; end if;
  begin
    perform public.set_player_block(b,true);
    raise exception 'Self block allowed';
  exception when invalid_parameter_value then null;
  end;

  perform set_config('request.jwt.claim.sub',a::text,true);
  report := public.submit_player_report(b,'spam','sample details');
  if report is distinct from public.submit_player_report(b,'spam','sample details') then
    raise exception 'Identical report created twice';
  end if;
  begin
    perform public.submit_player_report(b,'spam',repeat('x',1001));
    raise exception 'Oversize report allowed';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_player_report(b,'unknown','detail');
    raise exception 'Invalid reason accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_player_report(a,'other','detail');
    raise exception 'Self report accepted';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  if public.my_player_reports() <> '[]'::jsonb or has_function_privilege(review_fn,'execute')
    or has_table_privilege(reports_table,'select,update') then raise exception 'Report visibility or status bypass'; end if;
  reset role;
  perform whosin_private.review_player_report(report,'under_review','Investigating fixture');
  if not exists (select from whosin_private.report_audit where report_id = report and reviewer = session_user) then
    raise exception 'Review not audited';
  end if;
  update whosin_private.safety_limits set daily_limit = 1 where action = 'report';
  -- Install a paid relationship and a private avatar path to test both policies.
  update public.profiles set avatar_path = b::text || '/00000000-0000-4000-8000-000000000099.jpg' where id = b;
  if public.authorized_player_avatar(a,b) is null then raise exception 'Allowed avatar not returned'; end if;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  if (public.my_player_reports() #>> '{0,status}') <> 'under_review' then raise exception 'Review status missing'; end if;
  if public.submit_player_report(b,'spam','sample details') is distinct from report then
    raise exception 'Retry consumed the report budget';
  end if;
  begin
    perform public.submit_player_report(b,'other','another report');
    raise exception 'Report budget was ignored';
  exception when sqlstate 'PT429' then null;
  end;
  perform public.set_player_block(b,true);
  reset role;
  if public.authorized_player_avatar(a,b) is not null or whosin_private.can_invite_player(a,b,'group') then
    raise exception 'Blocked avatar or invitation permitted';
  end if;

  set local role authenticated;
  perform public.save_group(jsonb_build_object('id','safety-group','code','SAFE03','createdBy',a,'visibility','private',
    'name','Safety fixture','settings','{}'::jsonb,'members',jsonb_build_array(
      jsonb_build_object('id',a,'name','Host','guest',false,'role','organizer')),
    'sessions',jsonb_build_array(old_game,free_game,paid_game)),null);
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.join_group('SAFE03');
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.join_group('SAFE03');
  perform set_config('request.jwt.claim.sub',b::text,true);
  if not public.is_group_member('safety-group') then raise exception 'Personal block removed membership'; end if;
  begin
    perform public.moderate_group_member('safety-group',c,'remove');
    raise exception 'Player removed another member';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.moderate_group_member('safety-group',b,'restrict');
  found_group := public.moderate_group_member('safety-group',b,'remove')->'group';
  if (found_group #> '{body,sessions,0}') is distinct from old_game
    or (found_group #> '{body,sessions,2}') is distinct from paid_game
    or (found_group #> array['body','sessions','1','rsvps',b::text]) is not null
    or (found_group #>> array['body','sessions','1','rsvps',c::text]) is distinct from 'in' then
    raise exception 'Removal failed to preserve commitments or promote the waitlist';
  end if;
  begin
    perform public.save_group(jsonb_set(found_group->'body','{members}',
      (found_group #> '{body,members}') || jsonb_build_array(jsonb_build_object('id',b,'name','Player','guest',false,'role','player'))),
      (found_group->>'updated_at')::timestamptz);
    raise exception 'Legacy save restored a removed member';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  begin
    perform public.join_group(invite_code => 'SAFE03');
    raise exception 'Restricted re-entry allowed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.moderate_group_member('safety-group',b,'allow');
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.join_group(invite_code => 'SAFE03');
  if not public.is_group_member('safety-group') then raise exception 'Eligible re-entry failed'; end if;
end
$$;
rollback;
\echo 'Player safety, confidential reports, avatar policy and membership moderation passed.'
