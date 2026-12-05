-- Existing rows have no authoritative acceptance time.
alter table whosin_private.player_requests add column accepted_at timestamptz;
create function whosin_private.record_player_acceptance() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  new.accepted_at := case when new.accepted then now() else null end;
  return new;
end
$$;
create trigger player_request_acceptance before update of accepted on whosin_private.player_requests
for each row when (old.accepted is distinct from new.accepted)
execute function whosin_private.record_player_acceptance();

create table whosin_private.player_favorites (
  owner_id uuid references public.profiles(id) on delete cascade,
  favorite_player_id uuid references public.profiles(id) on delete cascade,
  connection_id uuid not null references whosin_private.player_requests(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, favorite_player_id),
  check (owner_id <> favorite_player_id)
);
create index player_favorites_connection on whosin_private.player_favorites(connection_id);
create index player_favorites_player on whosin_private.player_favorites(favorite_player_id);
alter table whosin_private.player_favorites enable row level security;
revoke all on whosin_private.player_favorites from public, anon, authenticated;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
set search_path = pg_catalog, extensions, public;
create index network_profile_username_search on public.profiles using gin (username gin_trgm_ops);
create index network_profile_name_search on public.profiles using gin (lower(name) gin_trgm_ops) where username is not null;
reset search_path;

create function whosin_private.network_identity(viewer uuid, target uuid) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', profile->'id', 'name', profile->'name', 'username', profile->'username',
    'skillLevel', profile #> '{details,skillLevel}', 'avatarVersion', profile #> '{details,avatarVersion}'
  )) from (select whosin_private.project_player_profile(viewer,target) profile) p
  where profile is not null
$$;

create or replace function public.player_directory() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'username', (select p.username from public.profiles p where p.id = auth.uid()),
    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'requestId', r.id,
        'status', case when r.accepted then 'connected'
                       when r.sender_id = auth.uid() then 'outgoing'
                       else 'incoming' end,
        'player', identity.value,
        'favorite', r.accepted and f.connection_id is not null,
        'connectedAt', r.accepted_at
      ) order by r.created_at desc,r.id)
      from whosin_private.player_requests r
      cross join lateral (select whosin_private.network_identity(auth.uid(),
        case when r.sender_id = auth.uid() then r.recipient_id else r.sender_id end) value) identity
      left join whosin_private.player_favorites f on f.owner_id = auth.uid() and f.connection_id = r.id
      where auth.uid() in (r.sender_id,r.recipient_id) and identity.value is not null
    ), '[]'::jsonb))
$$;

create function public.set_player_favorite(target_player uuid, favorite boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare viewer uuid := auth.uid(); connection uuid;
begin
  if not whosin_private.is_registered_player(viewer) then raise insufficient_privilege; end if;
  if target_player is null or viewer = target_player or favorite is null then raise invalid_parameter_value; end if;
  perform whosin_private.lock_player_pair(viewer,target_player);
  if favorite then
    select id into connection from whosin_private.player_requests
    where accepted and (sender_id,recipient_id) in ((viewer,target_player),(target_player,viewer));
    if connection is null or whosin_private.players_blocked(viewer,target_player) then
      raise no_data_found using message = 'This connection is unavailable.';
    end if;
    insert into whosin_private.player_favorites(owner_id,favorite_player_id,connection_id)
    values (viewer,target_player,connection) on conflict (owner_id,favorite_player_id) do nothing;
  else
    delete from whosin_private.player_favorites where owner_id = viewer and favorite_player_id = target_player;
  end if;
  return public.player_directory();
end
$$;

create function public.discover_players(query_text text, filters jsonb default '{}', page integer default 0, suggestions boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  search text := lower(btrim(coalesce(query_text,'')));
  in_username boolean := left(search,1) = '@';
  literal text;
  locality text;
  skill text;
  style text;
  format text;
  slot text;
  result jsonb;
  has_filters boolean;
begin
  if not whosin_private.is_registered_player(viewer) then raise insufficient_privilege; end if;
  if in_username then search := substr(search,2); end if;
  if page is null or page not between 0 and 4 or suggestions is null or char_length(search) > 60
    or jsonb_typeof(filters) is distinct from 'object'
    or exists (select from jsonb_each(filters) f where f.key not in ('skill','locality','style','format','availability')
       or jsonb_typeof(f.value) <> 'string' or char_length(f.value #>> '{}') > 60)
  then raise invalid_parameter_value using message = 'Choose valid player search options.'; end if;
  skill := nullif(btrim(filters->>'skill'),'');
  locality := nullif(lower(btrim(filters->>'locality')),'');
  style := nullif(btrim(filters->>'style'),'');
  format := nullif(btrim(filters->>'format'),'');
  slot := nullif(btrim(filters->>'availability'),'');
  if (skill is not null and skill not in ('Beginner','2.0','2.5','3.0','3.5','4.0','4.5','5.0','5.5+'))
    or (style is not null and style not in ('Recreational','Competitive','Both'))
    or (format is not null and format not in ('Singles','Doubles','Both'))
    or (slot is not null and slot not in ('Weekday mornings','Weekday afternoons','Weekday evenings',
      'Weekend mornings','Weekend afternoons','Weekend evenings'))
    then raise invalid_parameter_value using message = 'Choose valid player search options.'; end if;
  if not suggestions and char_length(search) < 3 then return '{"players":[],"nextPage":null}'; end if;
  has_filters := coalesce(skill,locality,style,format,slot) is not null;
  literal := replace(replace(replace(search,'!','!!'),'%','!%'),'_','!_');
  if not whosin_private.consume_identity_limit('search:' || viewer::text, 60) then
    raise sqlstate 'PT429' using message = 'Too many player searches. Try again in a minute.';
  end if;

  with candidates as (
    select p.id, p.username, case
      when suggestions then 3
        - (case when mine.skill_level is not null and mine.skill_level = p.skill_level then 1 else 0 end)
        - (case when mine.playing_style is not null and mine.playing_style = p.playing_style then 1 else 0 end)
        - (case when mine.preferred_format is not null and mine.preferred_format = p.preferred_format then 1 else 0 end)
      when p.username = search then 0
      when p.username like literal || '%' escape '!' then 1
      when not in_username and lower(p.name) like '%' || literal || '%' escape '!' then 2
      else 3 end as rank
    from public.profiles p
    join auth.users u on u.id = p.id and u.email_confirmed_at is not null
    join public.profiles mine on mine.id = viewer
    left join whosin_private.player_privacy preference on preference.player_id = p.id
    left join whosin_private.player_requests relationship
      on least(relationship.sender_id,relationship.recipient_id) = least(viewer,p.id)
      and greatest(relationship.sender_id,relationship.recipient_id) = greatest(viewer,p.id)
    where p.id <> viewer and p.username is not null and not whosin_private.players_blocked(viewer,p.id)
      and (case when suggestions then relationship.id is null and coalesce(preference.allow_requests,true)
        and p.profile_visibility = 'players'
        and ((mine.skill_level is not null and mine.skill_level = p.skill_level)
          or (mine.playing_style is not null and mine.playing_style = p.playing_style)
          or (mine.preferred_format is not null and mine.preferred_format = p.preferred_format))
        else p.username like '%' || literal || '%' escape '!' or
          (not in_username and lower(p.name) like '%' || literal || '%' escape '!') end)
      and (not has_filters or (
        (p.profile_visibility = 'players' or relationship.accepted is true)
        and (skill is null or p.skill_level = skill)
        and (style is null or p.playing_style = style)
        and (format is null or p.preferred_format in (format,'Both'))
        and (slot is null or slot = any(p.availability))
        and (locality is null or strpos(lower(concat_ws(' ',p.city,p.region,p.country_code)),locality) > 0)
      ))
    order by rank, p.username, p.id
    offset (page * 20) limit 21
  ), numbered as (
    select *, row_number() over (order by rank, username, id) as number from candidates
  )
  select jsonb_build_object('players',coalesce(jsonb_agg(
      whosin_private.network_identity(viewer,id) order by number) filter (where number <= 20),'[]'::jsonb),
      'nextPage', case when count(*) > 20 and page < 4 then page + 1 end)
    into result from numbered;
  return result;
end
$$;

revoke all on function whosin_private.network_identity(uuid,uuid), whosin_private.record_player_acceptance()
  from public, anon, authenticated;
revoke all on function public.discover_players(text,jsonb,integer,boolean), public.set_player_favorite(uuid,boolean) from public, anon;
grant execute on function public.discover_players(text,jsonb,integer,boolean), public.set_player_favorite(uuid,boolean) to authenticated;
notify pgrst, 'reload schema';
