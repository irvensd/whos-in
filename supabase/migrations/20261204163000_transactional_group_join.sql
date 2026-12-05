-- Admission uses trusted Auth identity and a narrow request, never a full
-- group document read before the viewer is a member.
create function public.join_group(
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

-- Old clients may read groups they already belong to. A nonmember needs the
-- new admission command, and can still use the separate aggregate preview.
create function whosin_private.require_group_member_view(envelope jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
begin
  if not exists (select 1 from public.group_members where group_id = envelope #>> '{body,id}' and user_id = auth.uid())
    or not coalesce(auth.uid() = any(public.member_ids(envelope->'body')), false) then
    raise insufficient_privilege using message = 'Update Who’s In to join this group safely.';
  end if;
  return whosin_private.project(envelope);
end
$$;

create or replace function public.group_by_code(invite_code text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select whosin_private.require_group_member_view(whosin_private.group_by_code(invite_code))
$$;

create or replace function public.group_for_join(target_id text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select whosin_private.require_group_member_view(whosin_private.group_for_join(target_id))
$$;

-- Existing document writes still serve authorized members and group creation.
-- Close the legacy admission path so only join_group changes nonmember access.
alter function public.save_group(jsonb,timestamptz) rename to save_group_for_member;
alter function public.save_group_for_member(jsonb,timestamptz) set schema whosin_private;

create function public.save_group(next_body jsonb, expected_at timestamptz) returns jsonb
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
  return whosin_private.save_group_for_member(next_body, expected_at);
end
$$;

revoke all on function whosin_private.require_group_member_view(jsonb),
  whosin_private.save_group_for_member(jsonb,timestamptz) from public, anon, authenticated;
revoke all on function public.join_group(text,text,text), public.save_group(jsonb,timestamptz) from public, anon;
grant execute on function public.join_group(text,text,text), public.save_group(jsonb,timestamptz) to authenticated;
notify pgrst, 'reload schema';
