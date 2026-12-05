create table whosin_private.group_restrictions (
  group_id text references public.groups(id) on delete cascade,
  player_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id,player_id)
);
create index group_restrictions_player on whosin_private.group_restrictions(player_id);
alter table whosin_private.group_restrictions enable row level security;
revoke all on whosin_private.group_restrictions from public, anon, authenticated;

-- Treat a game as future only once its local date cannot be today anywhere.
-- Preserve payment fields and recorded promotions, even for future games.
create function whosin_private.release_future_group_spot(game jsonb, person text) returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
declare
  replies jsonb := coalesce(game->'rsvps','{}');
  confirmed jsonb := coalesce(game->'inOrder','[]') - person;
  waiting jsonb := coalesce(game->'waitlistOrder','[]') - person;
  was_in boolean;
  candidate text;
begin
  if game->>'date' is null or game->>'date' <= to_char(now() at time zone 'Pacific/Kiritimati','YYYY-MM-DD')
    or game->>'canceledAt' is not null or not (replies ? person) then return game; end if;
  was_in := replies->>person = 'in';
  if (was_in and (
      coalesce((game->>'totalCost')::numeric,0) > 0
      or coalesce((game->>'fixedPerPlayer')::numeric,0) > 0
      or coalesce((game->>'feeLocked')::numeric,0) > 0))
    or game #> array['paid',person] = 'true'::jsonb
    or exists (select from jsonb_array_elements(coalesce(game->'payments','[]')) p
      where p->>'memberId' = person and p->>'voidedAt' is null) then return game; end if;
  replies := replies - person;
  if was_in and (game->>'cap') ~ '^[0-9]{1,4}$' then
    -- Preserve queue order. Older documents may also have waitlisted replies
    -- missing from the explicit order array.
    for candidate in
      select id from (
        select value as id, ord from jsonb_array_elements_text(waiting) with ordinality as q(value,ord)
        union all select key, 2147483647 from jsonb_each_text(replies)
        where value = 'waitlist' and not (waiting ? key)
      ) q where replies->>id = 'waitlist' order by ord,id
    loop
      exit when (select count(*) from jsonb_each_text(replies) where value = 'in') >= (game->>'cap')::int;
      replies := jsonb_set(replies,array[candidate],'"in"');
      waiting := waiting - candidate;
      if not (confirmed ? candidate) then confirmed := confirmed || to_jsonb(candidate); end if;
    end loop;
  end if;
  return game || jsonb_build_object('rsvps',replies,'inOrder',confirmed,'waitlistOrder',waiting);
end
$$;

create function public.group_restrictions(target_group text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if not exists (select from public.groups where id = target_group and created_by = auth.uid()) then
    raise insufficient_privilege using message = 'Only the group creator can manage membership.';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'username',p.username)
    order by r.created_at desc,p.id),'[]') from whosin_private.group_restrictions r
    join public.profiles p on p.id = r.player_id where r.group_id = target_group);
end
$$;

create function public.moderate_group_member(target_group text, target_player uuid, operation text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare stored public.groups%rowtype; doc jsonb; saved jsonb;
begin
  select * into stored from public.groups where id = target_group for update;
  if not found or auth.uid() is distinct from stored.created_by then
    raise insufficient_privilege using message = 'Only the group creator can manage membership.';
  end if;
  if target_player is null or target_player = stored.created_by or operation is null
    or operation not in ('remove','restrict','allow') then
    raise invalid_parameter_value using message = 'Choose a valid membership action.';
  end if;
  doc := stored.body;
  if operation = 'allow' then
    delete from whosin_private.group_restrictions where group_id = target_group and player_id = target_player;
  elsif operation = 'restrict' then
    if not (target_player = any(public.member_ids(doc))) then raise no_data_found using message = 'This player is unavailable.'; end if;
    insert into whosin_private.group_restrictions(group_id,player_id) values (target_group,target_player) on conflict do nothing;
  elsif target_player = any(public.member_ids(doc)) then
    doc := doc || jsonb_build_object(
      'members', (select jsonb_agg(m order by n) from jsonb_array_elements(doc->'members') with ordinality a(m,n)
        where m->>'id' <> target_player::text),
      'sessions', (select coalesce(jsonb_agg(whosin_private.release_future_group_spot(g,target_player::text) order by n),'[]')
        from jsonb_array_elements(doc->'sessions') with ordinality a(g,n)));
    if doc #>> '{settings,delegateId}' = target_player::text then
      doc := jsonb_set(doc,'{settings}',(doc->'settings') - array['delegateId','delegateWeek','delegateTimeZone']);
    end if;
    saved := whosin_private.save_group(doc,stored.updated_at);
  end if;
  return jsonb_build_object(
    'group',whosin_private.project(coalesce(saved,jsonb_build_object('body',doc,'updated_at',stored.updated_at,
      'member_count',jsonb_array_length(doc->'members')))),
    'restricted', public.group_restrictions(target_group));
end
$$;

create or replace function public.join_group(
  invite_code text default null, target_id text default null, game_id text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  normalized text := upper(regexp_replace(coalesce(invite_code,''), '[^A-Za-z0-9]', '', 'g'));
  stored public.groups%rowtype;
  player public.profiles%rowtype;
  saved jsonb;
  already_member boolean;
begin
  if viewer is null then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;
  if (invite_code is null) = (target_id is null) then
    raise invalid_parameter_value using message = 'Enter a group code or open a group invite.';
  end if;

  select g.* into stored from public.groups g
  where (invite_code is not null and normalized ~ '^[A-Z0-9]{6}$' and g.code = normalized)
    or (target_id is not null and g.id = target_id)
  for update;
  if not found then raise no_data_found using message = 'This group is unavailable.'; end if;

  already_member := viewer = any(public.member_ids(stored.body));
  if invite_code is null and stored.visibility <> 'public' and not already_member then
    raise insufficient_privilege using message = 'This group is private.';
  end if;
  if not already_member and exists (select from whosin_private.group_restrictions r
    where r.group_id = stored.id and r.player_id = viewer) then
    raise insufficient_privilege using message = 'This group is unavailable.';
  end if;
  if game_id is not null and not exists (
    select 1 from jsonb_array_elements(coalesce(stored.body->'sessions','[]')) as game
    where game->>'id' = game_id
  ) then
    raise no_data_found using message = 'That game is no longer available.';
  end if;

  select p.* into player from public.profiles p join auth.users u on u.id = p.id
  where p.id = viewer and u.email_confirmed_at is not null
  for key share of p;
  if not found then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;

  if already_member then
    -- Retrying admission does not touch the roster, payments, or timestamps.
    saved := jsonb_build_object('body', stored.body, 'updated_at', stored.updated_at,
      'member_count', jsonb_array_length(coalesce(stored.body->'members', '[]')));
  else
    if exists (select 1 from jsonb_array_elements(coalesce(stored.body->'members','[]')) m where m->>'id' = viewer::text) then
      raise serialization_failure using message = 'This guest record needs a separate ID before you can join.';
    end if;
    saved := whosin_private.save_group(jsonb_set(stored.body, '{members}',
      coalesce(stored.body->'members','[]') || jsonb_build_array(jsonb_build_object(
        'id',viewer,'name',player.name,'role','player','guest',false,'level','',
        'venmo',player.venmo,'cashapp',player.cashapp
      ))), stored.updated_at);
  end if;
  return whosin_private.project(saved);
end
$$;

create or replace function public.save_group(next_body jsonb, expected_at timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  stored public.groups%rowtype;
begin
  if viewer is null then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;
  select g.* into stored from public.groups g where g.id = next_body->>'id' for update;
  if found and (
    not exists (select 1 from public.group_members m where m.group_id = stored.id and m.user_id = viewer)
    or not coalesce(viewer = any(public.member_ids(stored.body)), false)
  ) then
    raise insufficient_privilege using message = 'Join this group before making changes.';
  end if;
  if stored.id is not null and (
    not (public.member_ids(next_body) <@ public.member_ids(stored.body))
    or not (array_remove(public.member_ids(stored.body), viewer) <@ public.member_ids(next_body))
  ) then raise insufficient_privilege using message = 'Use the group membership controls to change registered members.'; end if;
  return whosin_private.save_group_for_member(next_body, expected_at);
end
$$;

revoke all on function whosin_private.release_future_group_spot(jsonb,text) from public, anon, authenticated;
revoke all on function public.group_restrictions(text),public.moderate_group_member(text,uuid,text) from public, anon;
grant execute on function public.group_restrictions(text),public.moderate_group_member(text,uuid,text) to authenticated;
notify pgrst, 'reload schema';
