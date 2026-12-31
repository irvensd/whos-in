begin;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('65000000-0000-4000-8000-000000000001','reply-host@example.test',now(),'{"name":"Reply Host"}'),
 ('65000000-0000-4000-8000-000000000002','reply-a@example.test',now(),'{"name":"Reply A"}'),
 ('65000000-0000-4000-8000-000000000003','reply-b@example.test',now(),'{"name":"Reply B"}'),
 ('65000000-0000-4000-8000-000000000004','reply-c@example.test',now(),'{"name":"Reply C"}'),
 ('65000000-0000-4000-8000-000000000005','reply-out@example.test',now(),'{"name":"Reply Out"}');

do $$
declare
  host uuid := '65000000-0000-4000-8000-000000000001';
  a uuid := '65000000-0000-4000-8000-000000000002';
  b uuid := '65000000-0000-4000-8000-000000000003';
  c uuid := '65000000-0000-4000-8000-000000000004';
  outsider uuid := '65000000-0000-4000-8000-000000000005';
  gid constant text := 'g_replyfixture';
  game_id constant text := 's_reply';
  doc jsonb;
  saved jsonb;
  game jsonb;
  before_at timestamptz;
begin
  if has_function_privilege('anon', 'public.reply_to_game(text,text,text,text,boolean)', 'execute')
     or has_function_privilege('authenticated', 'whosin_private.apply_game_reply(jsonb,text,text,boolean)', 'execute') then
    raise exception 'Unexpected grants on game replies';
  end if;
  perform set_config('request.headers','{"x-client-info":"whosin/venues-1"}',true);

  doc := jsonb_build_object('id', gid, 'code', 'RPLY23', 'name', 'Reply crew', 'visibility', 'private',
    'createdBy', host, 'venue', 'Reply Park', 'settings', '{}'::jsonb,
    'members', jsonb_build_array(
      jsonb_build_object('id', host, 'name', 'Reply Host', 'role', 'organizer', 'guest', false),
      jsonb_build_object('id', 'p_guest', 'name', 'Guest', 'role', 'player', 'guest', true)),
    'sessions', jsonb_build_array(jsonb_build_object(
      'id', game_id, 'date', '2030-02-01', 'time', '09:00', 'venue', 'Reply Park', 'courts', 1, 'cap', 2,
      'totalCost', 20, 'splitMode', 'even', 'fixedPerPlayer', 0, 'rsvps', '{}'::jsonb, 'inOrder', '[]'::jsonb,
      'waitlistOrder', '[]'::jsonb, 'payments', '[{"id":"pay1","memberId":"p_guest","amountCents":400}]'::jsonb)));

  perform set_config('request.jwt.claim.sub', host::text, true);
  set local role authenticated;
  saved := public.save_group(doc, null);
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform public.join_group(invite_code => 'RPLY23');
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform public.join_group(invite_code => 'RPLY23');
  perform set_config('request.jwt.claim.sub', c::text, true);
  perform public.join_group(invite_code => 'RPLY23');

  -- Each reply lands on the latest group, so two Ins both stick and the next waits.
  perform set_config('request.jwt.claim.sub', a::text, true);
  saved := public.reply_to_game(gid, game_id, a::text, 'in', false);
  perform set_config('request.jwt.claim.sub', b::text, true);
  saved := public.reply_to_game(gid, game_id, b::text, 'in', false);
  perform set_config('request.jwt.claim.sub', c::text, true);
  saved := public.reply_to_game(gid, game_id, c::text, 'in', false);
  game := saved->'body'->'sessions'->0;
  if game->'rsvps'->>a::text is distinct from 'in' or game->'rsvps'->>b::text is distinct from 'in'
     or game->'rsvps'->>c::text is distinct from 'waitlist' or game->'waitlistOrder' is distinct from jsonb_build_array(c::text) then
    raise exception 'Replies sent one after another did not keep every answer: %', game;
  end if;
  if saved->'body'->'sessions'->0 ? 'payments' then
    raise exception 'A player reply returned payment records';
  end if;
  reset role;
  if (select body->'sessions'->0->'payments' from public.groups where id = gid) is null then
    raise exception 'A player reply dropped the stored payment records';
  end if;
  set local role authenticated;

  -- A freed spot goes to the first player waiting.
  perform set_config('request.jwt.claim.sub', a::text, true);
  saved := public.reply_to_game(gid, game_id, a::text, 'out', false);
  game := saved->'body'->'sessions'->0;
  if game->'rsvps'->>a::text is distinct from 'out' or game->'rsvps'->>c::text is distinct from 'in'
     or game->'waitlistPromotions' is distinct from jsonb_build_object(c::text, true)
     or game->'waitlistOrder' is distinct from '[]'::jsonb then
    raise exception 'Waitlist promotion failed: %', game;
  end if;

  -- Repeating the same reply with toggle off leaves the game alone.
  before_at := (saved->>'updated_at')::timestamptz;
  saved := public.reply_to_game(gid, game_id, a::text, 'out', false);
  if (saved->>'updated_at')::timestamptz is distinct from before_at then
    raise exception 'An unchanged reply still saved the group';
  end if;

  -- The host can answer for a guest. A player cannot answer for someone else.
  perform set_config('request.jwt.claim.sub', host::text, true);
  saved := public.reply_to_game(gid, game_id, 'p_guest', 'maybe', false);
  if saved->'body'->'sessions'->0->'rsvps'->>'p_guest' is distinct from 'maybe'
     or saved->'body'->'sessions'->0->'payments' is null then
    raise exception 'Host guest reply failed or dropped payments';
  end if;
  perform set_config('request.jwt.claim.sub', b::text, true);
  begin
    perform public.reply_to_game(gid, game_id, a::text, 'in', false);
    raise exception 'A player changed someone else''s reply';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub', outsider::text, true);
  begin
    perform public.reply_to_game(gid, game_id, outsider::text, 'in', false);
    raise exception 'An outsider replied';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub', host::text, true);
  saved := public.reply_to_game(gid, game_id, host::text, 'maybe', true);
  if saved->'body'->'sessions'->0->'rsvps'->>host::text is distinct from 'maybe' then
    raise exception 'Toggle reply did not save';
  end if;
  saved := public.reply_to_game(gid, game_id, host::text, 'maybe', true);
  if saved->'body'->'sessions'->0->'rsvps' ? host::text then
    raise exception 'Tapping the same reply again did not clear it';
  end if;

  reset role;
  update public.groups set body = jsonb_set(body, '{sessions,0,canceledAt}', '1'),
    updated_at = updated_at + interval '1 second' where id = gid;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', b::text, true);
  begin
    perform public.reply_to_game(gid, game_id, b::text, 'out', false);
    raise exception 'A reply was saved on a canceled game';
  exception when serialization_failure then null; end;
end;
$$;
rollback;
