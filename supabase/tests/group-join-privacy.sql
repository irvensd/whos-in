begin;
insert into auth.users(id,email,raw_user_meta_data) values
('55000000-0000-0000-0000-000000000001','join-host@example.test','{"name":"Host"}'),
('55000000-0000-0000-0000-000000000002','join-player@example.test','{"name":"Same Name"}');

set local role anon;
do $$
begin
  if has_function_privilege('public.join_group(text,text,text)','execute') then raise exception 'anonymous join grant'; end if;
end
$$;

set local role authenticated;
do $$
declare
  host uuid := '55000000-0000-0000-0000-000000000001';
  outsider uuid := '55000000-0000-0000-0000-000000000002';
  visibility text;
  gid text;
  group_code text;
  preview jsonb;
  result jsonb;
  game jsonb := '{"id":"game-present","rsvps":{"p_paid_guest":"in"},"inOrder":["p_paid_guest"],"waitlistOrder":[],"payments":[{"id":"receipt","memberId":"p_paid_guest","amountCents":400}]}';
  roster jsonb := jsonb_build_array(
    jsonb_build_object('id',host,'name','Host','guest',false,'role','organizer'),
    '{"id":"p_paid_guest","name":"Same Name","guest":true,"role":"player"}'::jsonb
  );
begin
  foreach visibility in array array['private','public']
  loop
    gid := 'join-' || visibility;
    group_code := case when visibility = 'private' then 'JOIN01' else 'JOIN02' end;
    perform set_config('request.jwt.claim.sub',host::text,true);
    perform public.save_group(jsonb_build_object(
      'id',gid,'code',group_code,'visibility',visibility,'name','Join fixture','venue','Fixtures Court',
      'createdBy',host,'members',roster,'sessions',jsonb_build_array(game),'settings','{}'::jsonb
    ),null);

    perform set_config('request.jwt.claim.sub',outsider::text,true);
    preview := public.invite_preview(group_code, null, 'game-present');
    if (preview->>'name') is distinct from 'Join fixture'
      or (preview->>'inCount') is distinct from '1'
      or preview ?| array['members','rsvps','payments','inOrder','waitlistOrder'] then
      raise exception 'invite preview disclosed participant details';
    end if;
    begin
      perform public.group_by_code(group_code);
      raise exception 'code lookup disclosed the group before admission';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.group_for_join(gid);
      raise exception 'ID lookup disclosed the group before admission';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.save_group(jsonb_build_object('id',gid),null);
      raise exception 'legacy document write remained available before admission';
    exception when insufficient_privilege then null;
    end;
    begin
      if visibility = 'private' then
        perform public.join_group(invite_code => group_code, game_id => 'missing');
      else
        perform public.join_group(target_id => gid, game_id => 'missing');
      end if;
      raise exception 'missing game allowed admission';
    exception when no_data_found then null;
    end;
    if public.is_group_member(gid) then raise exception 'failed admission changed the roster'; end if;

    if visibility = 'private' then
      begin
        perform public.join_group(target_id => gid, game_id => 'game-present');
        raise exception 'private admission did not require a code';
      exception when insufficient_privilege then null;
      end;
      result := public.join_group(invite_code => group_code, game_id => 'game-present');
    else
      result := public.join_group(target_id => gid, game_id => 'game-present');
    end if;
    if not public.is_group_member(gid)
      or (result #>> '{body,members,2,id}') is distinct from outsider::text
      or (result #>> '{body,members,2,name}') is distinct from 'Same Name'
      or (result #>> '{body,members,1,id}') is distinct from 'p_paid_guest'
      or (result #> '{body,sessions,0}') ? 'payments'
      or (result #> '{body,sessions,0,paid}') is distinct from '{}'::jsonb
    then raise exception 'successful admission did not return the expected member projection'; end if;

    if public.join_group(invite_code => group_code) is distinct from result then
      raise exception 'repeated admission changed the roster or version';
    end if;
    perform set_config('request.jwt.claim.sub',host::text,true);
    if (public.group_by_code(group_code) #> '{body,sessions,0}') is distinct from game then
      raise exception 'admission changed prior attendance or payments';
    end if;
  end loop;
end
$$;

rollback;
\echo 'Admission and pre-join privacy tests passed.'
