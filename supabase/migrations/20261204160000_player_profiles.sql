alter table public.profiles
  add column avatar_path text,
  add column bio text not null default '' check (char_length(bio) <= 160),
  add column city text not null default '' check (char_length(city) <= 60),
  add column region text not null default '' check (char_length(region) <= 60),
  add column country_code text not null default '' check (country_code = '' or country_code collate "C" ~ '^[A-Z]{2}$'),
  add column skill_level text check (skill_level in ('Beginner','2.0','2.5','3.0','3.5','4.0','4.5','5.0','5.5+')),
  add column dupr_rating numeric check (dupr_rating between 2 and 8 and scale(dupr_rating) <= 3),
  add column playing_style text check (playing_style in ('Recreational','Competitive','Both')),
  add column preferred_format text check (preferred_format in ('Singles','Doubles','Both')),
  add column dominant_hand text check (dominant_hand in ('Right-handed','Left-handed','Ambidextrous')),
  add column availability text[] not null default '{}' check (
    cardinality(availability) <= 6 and array_position(availability,null) is null and availability <@ array[
      'Weekday mornings','Weekday afternoons','Weekday evenings','Weekend mornings','Weekend afternoons','Weekend evenings']),
  add column profile_visibility text not null default 'connections' check (profile_visibility in ('connections','players')),
  add column player_profile_revision integer not null default 0,
  add constraint owned_avatar_path check (
    avatar_path is null or avatar_path collate "C" ~ ('^' || id::text || '/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.]jpg$')
  );

create function whosin_private.track_player_profile() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if new.name is distinct from old.name and char_length(btrim(new.name)) not between 1 and 60 then
    raise invalid_parameter_value using message = 'Display name must be between 1 and 60 characters.';
  end if;
  if row(new.name,new.avatar_path,new.bio,new.city,new.region,new.country_code,new.skill_level,
       new.dupr_rating,new.playing_style,new.preferred_format,new.dominant_hand,new.availability,new.profile_visibility)
     is distinct from row(old.name,old.avatar_path,old.bio,old.city,old.region,old.country_code,old.skill_level,
       old.dupr_rating,old.playing_style,old.preferred_format,old.dominant_hand,old.availability,old.profile_visibility)
  then
    new.player_profile_revision := old.player_profile_revision + 1;
  end if;
  return new;
end
$$;

create trigger player_profile_version before update on public.profiles
for each row execute function whosin_private.track_player_profile();

create function whosin_private.player_relationship(viewer uuid, target uuid) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object('requestId', r.id, 'status',
    case when r.accepted then 'connected' when r.sender_id = viewer then 'outgoing' else 'incoming' end)
  from whosin_private.player_requests r
  where least(r.sender_id,r.recipient_id) = least(viewer,target)
    and greatest(r.sender_id,r.recipient_id) = greatest(viewer,target) and viewer <> target
$$;

create function whosin_private.project_player_profile(viewer uuid, target uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
declare
  item public.profiles%rowtype;
  result jsonb;
  relationship jsonb;
begin
  if not exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = viewer and u.email_confirmed_at is not null and (viewer = target or p.username is not null)
  ) then return null; end if;

  select p.* into item from public.profiles p join auth.users u on u.id = p.id
  where p.id = target and u.email_confirmed_at is not null and (viewer = target or p.username is not null);
  if not found then return null; end if;

  relationship := whosin_private.player_relationship(viewer,target);
  result := jsonb_build_object('id', item.id, 'name', item.name, 'username', item.username, 'relationship', relationship);
  if viewer = target or item.profile_visibility = 'players' or relationship->>'status' = 'connected' then
    result := result || jsonb_build_object('details', jsonb_build_object(
      'bio', item.bio, 'city', item.city, 'region', item.region, 'countryCode', item.country_code,
      'skillLevel', item.skill_level, 'duprRating', item.dupr_rating, 'playingStyle', item.playing_style,
      'preferredFormat', item.preferred_format, 'dominantHand', item.dominant_hand,
      'availability', item.availability, 'avatarVersion', split_part(item.avatar_path,'/',2),
      'memberSince', (select to_char(u.created_at at time zone 'UTC', 'YYYY-MM') from auth.users u where u.id = target),
      'connectionCount', (select count(*) from whosin_private.player_requests r
        where r.accepted and (r.sender_id = target or r.recipient_id = target))
    ));
  end if;
  if viewer = target then
    result := result || jsonb_build_object('owner', jsonb_build_object('revision', item.player_profile_revision, 'visibility', item.profile_visibility));
  end if;
  return result;
end
$$;

create function public.get_player_profile(target_id uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  result jsonb;
begin
  if viewer is null then raise insufficient_privilege; end if;
  if target_id is not null and target_id <> viewer
    and not whosin_private.consume_identity_limit('profiles:' || viewer::text, 120)
  then raise sqlstate 'PT429' using message = 'Too many profile requests. Try again in a minute.'; end if;
  result := whosin_private.project_player_profile(viewer,coalesce(target_id,viewer));
  if result is null then raise no_data_found using message = 'This player profile is unavailable.'; end if;
  return result;
end
$$;

create function public.save_player_profile(profile_input jsonb, expected_revision integer) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  original public.profiles%rowtype;
  next_name text := btrim(profile_input->>'name');
  next_city text := btrim(profile_input->>'city');
  next_region text := btrim(profile_input->>'region');
  next_slots text[];
  location_pattern text := 'https?://|[+-]?[0-9]+[.][0-9]+[[:space:]]*,[[:space:]]*[+-]?[0-9]+[.][0-9]+|\m[0-9]+[[:space:]]+[^,]+[[:space:]](street|st|road|rd|avenue|ave|lane|ln|drive|dr)\M';
begin
  if viewer is null or not exists (select 1 from auth.users u where u.id = viewer and u.email_confirmed_at is not null) then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(profile_input) is distinct from 'object'
    or exists (select 1 from jsonb_each(profile_input) f where f.key <> all (array[
      'name','bio','city','region','countryCode','skillLevel','duprRating','playingStyle',
      'preferredFormat','dominantHand','availability','visibility']))
    or exists (select 1 from unnest(array['name','bio','city','region','countryCode','visibility']) f
      where jsonb_typeof(profile_input->f) is distinct from 'string')
    or exists (select 1 from unnest(array['skillLevel','playingStyle','preferredFormat','dominantHand']) f
      where coalesce(jsonb_typeof(profile_input->f),'missing') not in ('null','string'))
    or coalesce(jsonb_typeof(profile_input->'duprRating'),'missing') not in ('null','number')
    or jsonb_typeof(profile_input->'availability') is distinct from 'array'
    or not (char_length(next_name) between 1 and 60)
    or next_city ~* location_pattern or next_region ~* location_pattern
  then raise invalid_parameter_value using message = 'Check your profile fields.'; end if;

  if jsonb_array_length(profile_input->'availability') > 24
    or exists (select 1 from jsonb_array_elements_text(profile_input->'availability') v
      where v is null or v <> all(array[
        'Weekday mornings','Weekday afternoons','Weekday evenings','Weekend mornings','Weekend afternoons','Weekend evenings']))
  then raise invalid_parameter_value using message = 'Choose listed availability options.'; end if;
  select coalesce(array_agg(slot order by ord),'{}') into next_slots
  from unnest(array['Weekday mornings','Weekday afternoons','Weekday evenings','Weekend mornings','Weekend afternoons','Weekend evenings'])
    with ordinality as slots(slot, ord) where (profile_input->'availability') ? slot;

  -- Keep the same lock order as account deletion when roster names need refreshing.
  if exists (select 1 from public.profiles p where p.id = viewer and p.name <> next_name) then
    perform g.id from public.groups g join public.group_members m on m.group_id = g.id
      where m.user_id = viewer order by g.id for update of g;
  end if;
  select * into original from public.profiles where id = viewer for update;
  if not found then raise no_data_found using message = 'This player profile is unavailable.'; end if;
  if expected_revision is distinct from original.player_profile_revision then
    raise serialization_failure using message = 'Your profile changed on another device. Reload it and try again.';
  end if;
  update public.profiles set
    name = next_name, bio = btrim(profile_input->>'bio'), city = next_city, region = next_region,
    country_code = upper(btrim(profile_input->>'countryCode') collate "C"), skill_level = profile_input->>'skillLevel',
    dupr_rating = (profile_input->>'duprRating')::numeric, playing_style = profile_input->>'playingStyle',
    preferred_format = profile_input->>'preferredFormat', dominant_hand = profile_input->>'dominantHand',
    availability = next_slots, profile_visibility = profile_input->>'visibility', updated_at = now()
    where id = viewer;
  if original.name <> next_name then
    update public.groups g set body = jsonb_set(g.body,'{members}',(
      select jsonb_agg(case when member->>'id' = viewer::text and member->>'guest' is distinct from 'true'
         then jsonb_set(member,'{name}',to_jsonb(next_name)) else member end order by ord)
      from jsonb_array_elements(g.body->'members') with ordinality as m(member,ord)
    )), updated_at = now()
    where exists (select 1 from public.group_members m where m.user_id = viewer and m.group_id = g.id);
  end if;
  return whosin_private.project_player_profile(viewer,viewer);
exception when check_violation then
  raise invalid_parameter_value using message = 'Check your profile fields.';
end
$$;

revoke all on all functions in schema whosin_private from public, anon, authenticated;
revoke all on function public.get_player_profile(uuid), public.save_player_profile(jsonb,integer) from public, anon;
grant execute on function public.get_player_profile(uuid), public.save_player_profile(jsonb,integer) to authenticated;
notify pgrst, 'reload schema';
