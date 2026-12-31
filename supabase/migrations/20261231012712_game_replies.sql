-- A reply changes one game on the latest saved group. Players who tap at the
-- same moment wait for each other instead of rewriting a stale copy.

create function whosin_private.reply_count(game jsonb, reply text) returns integer
language sql immutable set search_path = pg_catalog as $$
  select count(*)::integer from jsonb_each_text(coalesce(game->'rsvps', '{}')) where value = reply
$$;

create function whosin_private.reply_ids(game jsonb, reply text, order_key text) returns text[]
language sql immutable set search_path = pg_catalog as $$
  select coalesce(array_agg(id order by ord), '{}') from (
    select value as id, ord::bigint as ord
    from jsonb_array_elements_text(coalesce(game->order_key, '[]')) with ordinality as o(value, ord)
    where game->'rsvps'->>value = reply
    union all
    select key, 2147483647
    from jsonb_each_text(coalesce(game->'rsvps', '{}'))
    where value = reply
      and not (coalesce(game->order_key, '[]') ? key)
  ) ids
$$;

create function whosin_private.without_id(items jsonb, person text) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(value order by ord), '[]'::jsonb)
  from jsonb_array_elements(coalesce(items, '[]')) with ordinality as t(value, ord)
  where value <> to_jsonb(person)
$$;

create function whosin_private.set_game_reply(game jsonb, person text, reply text) returns jsonb
language plpgsql immutable set search_path = pg_catalog as $$
declare
  replies jsonb := coalesce(game->'rsvps', '{}');
  confirmed jsonb := whosin_private.without_id(game->'inOrder', person);
  waiting jsonb := whosin_private.without_id(game->'waitlistOrder', person);
  promotions jsonb := game->'waitlistPromotions';
begin
  if reply = 'in' and replies->>person = 'waitlist' then
    promotions := coalesce(promotions, '{}') || jsonb_build_object(person, true);
  elsif reply is distinct from 'in' and promotions is not null then
    promotions := promotions - person;
  end if;

  if reply is null or reply = '' then
    replies := replies - person;
  else
    replies := replies || jsonb_build_object(person, reply);
    if reply = 'in' and not (confirmed ? person) then confirmed := confirmed || to_jsonb(person); end if;
    if reply = 'waitlist' and not (waiting ? person) then waiting := waiting || to_jsonb(person); end if;
  end if;

  game := game || jsonb_build_object('rsvps', replies, 'inOrder', confirmed, 'waitlistOrder', waiting);
  if promotions is null then return game - 'waitlistPromotions'; end if;
  return game || jsonb_build_object('waitlistPromotions', promotions);
end
$$;

create function whosin_private.promote_waitlist(game jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog as $$
declare
  cap integer := coalesce(nullif(game->>'cap', '')::integer, 0);
  next_up text;
begin
  loop
    exit when whosin_private.reply_count(game, 'in') >= cap;
    next_up := (whosin_private.reply_ids(game, 'waitlist', 'waitlistOrder'))[1];
    exit when next_up is null;
    game := whosin_private.set_game_reply(game, next_up, 'in');
  end loop;
  return game;
end
$$;

-- Same rules as the app: a full game waitlists the next In, and a freed spot
-- goes to the first player waiting.
create function whosin_private.apply_game_reply(game jsonb, person text, requested text, toggle_reply boolean)
returns jsonb language plpgsql immutable set search_path = pg_catalog as $$
declare
  previous text := coalesce(game->'rsvps'->>person, '');
  reply text;
  cap integer := coalesce(nullif(game->>'cap', '')::integer, 0);
begin
  if not toggle_reply and previous = requested then return game; end if;
  reply := case when previous = requested then '' else requested end;
  if reply = 'in' then
    game := whosin_private.promote_waitlist(game);
    if game->'rsvps'->>person = 'in' then return game; end if;
    if whosin_private.reply_count(game, 'in') >= cap then reply := 'waitlist'; end if;
  end if;
  game := whosin_private.set_game_reply(game, person, reply);
  if previous = 'in' and reply is distinct from 'in' then
    game := whosin_private.promote_waitlist(game);
  end if;
  return game;
end
$$;

create function public.reply_to_game(
  target_group text, game_id text, player_id text, reply text, toggle_reply boolean default true
) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  stored public.groups%rowtype;
  actor jsonb;
  target jsonb;
  game jsonb;
  next_game jsonb;
  sessions jsonb := '[]';
  found_game boolean := false;
begin
  if viewer is null then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;
  if reply is null or reply not in ('', 'in', 'out', 'maybe', 'waitlist') then
    raise invalid_parameter_value using message = 'Choose a valid reply.';
  end if;

  select g.* into stored from public.groups g where g.id = target_group for update;
  if not found
     or not exists (select from public.group_members m where m.group_id = stored.id and m.user_id = viewer)
     or not coalesce(viewer = any(public.member_ids(stored.body)), false) then
    raise insufficient_privilege using message = 'Join this group before making changes.';
  end if;

  select m into actor from jsonb_array_elements(stored.body->'members') m
    where m->>'id' = viewer::text and m->>'guest' is distinct from 'true';
  select m into target from jsonb_array_elements(stored.body->'members') m where m->>'id' = player_id;
  if actor is null then raise insufficient_privilege using message = 'Join this group before making changes.'; end if;
  if target is null then raise invalid_parameter_value using message = 'That person is not in the group.'; end if;
  if actor->>'role' is distinct from 'organizer' and actor->>'id' is distinct from target->>'id' then
    raise insufficient_privilege using message = 'You can only change your own reply.';
  end if;

  for game in select value from jsonb_array_elements(coalesce(stored.body->'sessions', '[]')) loop
    if game->>'id' = game_id then
      if found_game then raise invalid_parameter_value using message = 'That day is not in this group.'; end if;
      found_game := true;
      if game->>'canceledAt' is not null then
        raise serialization_failure using message = 'This game is canceled.';
      end if;
      next_game := whosin_private.apply_game_reply(game, player_id, reply, coalesce(toggle_reply, true));
      sessions := sessions || jsonb_build_array(next_game);
    else
      sessions := sessions || jsonb_build_array(game);
    end if;
  end loop;
  if not found_game then raise no_data_found using message = 'That day is not in this group.'; end if;

  if next_game is distinct from (
    select value from jsonb_array_elements(stored.body->'sessions') where value->>'id' = game_id
  ) then
    update public.groups
      set body = jsonb_set(stored.body, '{sessions}', sessions),
          updated_at = greatest(clock_timestamp(), stored.updated_at + interval '1 microsecond')
      where id = stored.id
      returning * into stored;
  end if;

  return whosin_private.project(jsonb_build_object(
    'body', stored.body,
    'updated_at', stored.updated_at,
    'member_count', jsonb_array_length(coalesce(stored.body->'members', '[]'::jsonb))
  ));
end
$$;

revoke all on function whosin_private.reply_count(jsonb, text),
  whosin_private.reply_ids(jsonb, text, text), whosin_private.without_id(jsonb, text),
  whosin_private.set_game_reply(jsonb, text, text), whosin_private.promote_waitlist(jsonb),
  whosin_private.apply_game_reply(jsonb, text, text, boolean)
  from public, anon, authenticated;
revoke all on function public.reply_to_game(text, text, text, text, boolean) from public, anon;
grant execute on function public.reply_to_game(text, text, text, text, boolean) to authenticated;

notify pgrst, 'reload schema';
