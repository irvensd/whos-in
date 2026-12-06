begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('60000000-0000-4000-8000-000000000001','invite-host@example.test','{"name":"Host A"}'),
 ('60000000-0000-4000-8000-000000000002','invite-player@example.test','{"name":"Same Name"}'),
 ('60000000-0000-4000-8000-000000000003','invite-third@example.test','{"name":"Player C"}'),
 ('60000000-0000-4000-8000-000000000004','invite-outsider@example.test','{"name":"Player D"}');
update public.profiles set username = 'group_invite_' || right(id::text,1) where id::text like '60000000-0000-4000-8000-%';

do $$
declare
  a uuid := '60000000-0000-4000-8000-000000000001';
  b uuid := '60000000-0000-4000-8000-000000000002';
  c uuid := '60000000-0000-4000-8000-000000000003';
  d uuid := '60000000-0000-4000-8000-000000000004';
  inv_b uuid;
  inv_c uuid;
  result jsonb;
  preview jsonb;
  original jsonb;
  requests_id uuid;
  groups_table oid := 'whosin_private.group_invitations'::regclass;
  owner_member jsonb := jsonb_build_object('id',a,'name','Host A','guest',false,'role','organizer');
  guest_member jsonb := '{"id":"p_invited_guest","name":"Same Name","guest":true,"role":"player"}';
  game jsonb := '{"id":"prior-game","date":"2020-01-02","cap":4,
    "rsvps":{"p_invited_guest":"in"},"inOrder":["p_invited_guest"],"waitlistOrder":[],
    "payments":[{"id":"guest-payment","memberId":"p_invited_guest","amountCents":700}]}';
  new_group jsonb := jsonb_build_object('id','g_directempty','code','GROU01','name','Only the host','visibility','private',
    'createdBy',a,'members',jsonb_build_array(owner_member),'sessions','[]'::jsonb,'settings','{}'::jsonb);
begin
  set local role anon;
  if has_function_privilege('public.send_group_invitation(text,uuid,text)','execute')
    or has_function_privilege('public.incoming_group_invitations()','execute')
    or has_function_privilege('public.respond_group_invitation(uuid,text)','execute')
    then raise exception 'Anonymous invitation grants'; end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  if has_table_privilege(groups_table,'select,insert,update,delete') then raise exception 'Direct invitation access'; end if;
  original := public.create_invitable_group(new_group);
  if public.create_invitable_group(new_group || '{"code":"GROU77"}') is distinct from original
    or (original->>'member_count')::int <> 1 then raise exception 'Create retry duplicated a group'; end if;
  begin
    perform public.save_group((new_group || '{"id":"g_forbidden","code":"GROU08"}') || jsonb_build_object('members',
      jsonb_build_array(owner_member,jsonb_build_object('id',d,'name','Other','guest',false,'role','player'))),null);
    raise exception 'Initial roster included a different registered account';
  exception when insufficient_privilege then null;
  end;
  perform public.save_group(new_group || jsonb_build_object('id','g_directfixture','code','GROU02','name','Friday Fixture',
    'venue','Memorial Park','members',jsonb_build_array(owner_member,guest_member),'sessions',jsonb_build_array(game)),null);
  begin
    perform public.send_group_invitation('g_directfixture',a,'self_invite_01');
    raise exception 'Self-invitation';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.send_group_invitation('g_directfixture',b,'no_relation_01');
    raise exception 'Connection-only preference bypass';
  exception when no_data_found then null;
  end;
  requests_id := (public.send_player_request(b) #>> '{connections,0,requestId}')::uuid;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.respond_player_request(requests_id,true);
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.save_player_safety('players',true,'players','connections');
  perform set_config('request.jwt.claim.sub',a::text,true);
  if not (public.eligible_group_invite_players('g_directfixture',array[a,b,c,d]) @> array[b,c]) then
    raise exception 'Eligible connection and username lookup failed';
  end if;
  perform public.send_group_invitation('g_directfixture',b,'send_fixtureb');
  perform public.send_group_invitation('g_directfixture',b,'send_fixtureb');
  perform public.send_group_invitation('g_directfixture',b,'send_retryb_2');
  perform public.send_group_invitation('g_directfixture',c,'send_fixturec');
  result := public.group_invitation_history('g_directfixture');
  if jsonb_array_length(result->'invitations') <> 2 then raise exception 'Duplicate invitations'; end if;
  select (value->>'id')::uuid into inv_b from jsonb_array_elements(result->'invitations') where value#>>'{player,id}' = b::text;
  select (value->>'id')::uuid into inv_c from jsonb_array_elements(result->'invitations') where value#>>'{player,id}' = c::text;

  perform set_config('request.jwt.claim.sub',d::text,true);
  if (public.incoming_group_invitations()->>'pendingCount')::int <> 0 then raise exception 'Outsider read another inbox'; end if;
  begin
    perform public.respond_group_invitation(inv_b,'accept');
    raise exception 'Outsider accepted';
  exception when no_data_found then null;
  end;
  begin
    perform public.group_invitation_history('g_directfixture');
    raise exception 'Outsider read history';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',b::text,true);
  if public.is_group_member('g_directfixture') then raise exception 'Pending invitation granted membership'; end if;
  preview := public.incoming_group_invitations() #> '{invitations,0}';
  if preview->>'groupName' is distinct from 'Friday Fixture'
    or preview ?| array['body','groupId','code','members','rsvps','payments','settings']
    or preview->'inviter' ?| array['id','email','venmo']
    then raise exception 'Invitation preview was empty or disclosed private information'; end if;
  begin
    perform public.join_group(target_id => 'g_directfixture');
    raise exception 'Invite group ID alone allowed admission';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.respond_group_invitation(inv_b,'cancel');
    raise exception 'Recipient canceled as host';
  exception when no_data_found then null;
  end;
  result := public.respond_group_invitation(inv_b,'accept');
  if result->>'status' <> 'accepted' or not public.is_group_member('g_directfixture')
    or result #>> '{group,body,members,2,id}' is distinct from b::text
    or result #> '{group,body,sessions,0}' ? 'payments'
    then raise exception 'Atomic acceptance or role projection failed'; end if;
  if public.respond_group_invitation(inv_b,'accept') is distinct from result then raise exception 'Accept retry changed the group'; end if;
  begin
    perform public.send_group_invitation('g_directfixture',c,'bad_sender_01');
    raise exception 'Ordinary member sent invitation';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',a::text,true);
  if public.respond_group_invitation(inv_b,'cancel')->>'status' <> 'accepted'
    or (public.group_by_code('GROU02') #> '{body,sessions,0}') is distinct from game then
    raise exception 'Cancellation affected accepted membership or historical RSVP/payment';
  end if;
  perform public.send_group_invitation('g_directempty',b,'send_decline_1');
  select (value->>'id')::uuid into inv_b from jsonb_array_elements(public.group_invitation_history('g_directempty')->'invitations');
  perform set_config('request.jwt.claim.sub',b::text,true);
  if public.respond_group_invitation(inv_b,'decline')->>'status' <> 'declined' or public.is_group_member('g_directempty')
    or (public.player_directory() #>> '{connections,0,status}') <> 'connected'
    then raise exception 'Decline changed membership or connection'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  begin
    perform public.send_group_invitation('g_directempty',b,'cooldown_test');
    raise exception 'Reinvite ignored cooldown';
  exception when no_data_found then null;
  end;
  if public.respond_group_invitation(inv_c,'cancel')->>'status' <> 'canceled' then raise exception 'Cancel was not saved'; end if;
  perform set_config('request.jwt.claim.sub',c::text,true);
  if public.respond_group_invitation(inv_c,'accept')->>'status' <> 'canceled' or public.is_group_member('g_directfixture')
    then raise exception 'Canceled invitation granted membership'; end if;

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.send_group_invitation('g_directempty',c,'new_policy_test');
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.save_player_safety('players',true,'nobody','connections');
  perform public.save_player_safety('players',true,'players','connections');
  if (public.incoming_group_invitations()->>'pendingCount')::int > 0 then raise exception 'Policy reversal resurrected invite'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.send_group_invitation('g_directempty',c,'new_policy_test');
  perform public.send_group_invitation('g_directfixture',c,'send_fixturec');
  perform public.set_player_block(b,true);
  if public.eligible_group_invite_groups(b) <> '[]'::jsonb then raise exception 'Blocked invite remained eligible'; end if;

  -- Exercise expired and already-admitted cases without moving the real clock.
  reset role;
  insert into whosin_private.group_invitations(group_id,sender_id,recipient_id,request_id,created_at,expires_at)
    values ('g_directfixture',a,c,'old_expired_test',now()-interval '8 days',now()-interval '1 day') returning id into inv_c;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',c::text,true);
  if public.respond_group_invitation(inv_c,'accept')->>'status' <> 'expired' or public.is_group_member('g_directfixture')
    then raise exception 'Expired invite accepted'; end if;
  perform public.save_player_safety('players',true,'players','connections');
  reset role;
  insert into whosin_private.group_invitations(group_id,sender_id,recipient_id,request_id,expires_at)
    values ('g_directempty',a,c,'join_link_first',now()+interval '2 days') returning id into inv_c;
  set local role authenticated;
  perform public.join_group('GROU01');
  result := public.respond_group_invitation(inv_c,'accept');
  if result->>'status' <> 'accepted' or (result #>> '{group,member_count}')::int <> 2
    then raise exception 'Link join did not reconcile'; end if;
end
$$;
rollback;
\echo 'Direct group invitation lifecycle, authorization, projections and existing links passed.'
