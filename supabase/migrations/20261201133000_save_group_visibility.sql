-- visibility was both a column and a PL/pgSQL variable, so every update failed
-- with "column reference visibility is ambiguous".
create or replace function public.save_group(next_body jsonb, expected_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  gid text := next_body->>'id';
  existing public.groups%rowtype;
  stored public.groups%rowtype;
  old_ids uuid[];
  new_ids uuid[];
  next_visibility text := case when next_body->>'visibility' = 'public' then 'public' else 'private' end;
begin
  if uid is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  if gid is null or gid = '' or coalesce(next_body->>'name', '') = '' then
    raise exception 'Name the group.';
  end if;
  if coalesce(next_body->>'code', '') !~ '^[A-Z0-9]{6}$' then
    raise exception 'That group code is not valid.';
  end if;

  new_ids := public.member_ids(next_body);
  select * into existing from public.groups where id = gid for update;

  if existing.id is null then
    if next_body->>'createdBy' is distinct from uid::text or not (uid = any (new_ids)) then
      raise exception 'Add your name first.' using errcode = '42501';
    end if;
    insert into public.groups (id, code, name, venue, visibility, created_by, body)
    values (
      gid,
      next_body->>'code',
      next_body->>'name',
      coalesce(next_body->>'venue', ''),
      next_visibility,
      uid,
      next_body
    );
  else
    old_ids := public.member_ids(existing.body);
    if not (uid = any (old_ids)) and not (uid = any (new_ids) and old_ids <@ new_ids) then
      raise exception 'You are not in this group.' using errcode = '42501';
    end if;
    if existing.created_by::text is distinct from next_body->>'createdBy' then
      raise exception 'That action is not supported.' using errcode = '42501';
    end if;
    if expected_at is null or existing.updated_at is distinct from expected_at then
      raise exception 'Someone else updated this group. Try again.' using errcode = '40001';
    end if;
    update public.groups
      set code = next_body->>'code',
          name = next_body->>'name',
          venue = coalesce(next_body->>'venue', ''),
          visibility = next_visibility,
          body = next_body,
          updated_at = now()
      where id = gid;
  end if;

  delete from public.group_members where group_id = gid;
  insert into public.group_members (group_id, user_id)
  select gid, member_id
  from unnest(new_ids) member_id
  where exists (select 1 from public.profiles profile where profile.id = member_id);

  select * into stored from public.groups where id = gid;
  return jsonb_build_object(
    'body', stored.body,
    'updated_at', stored.updated_at,
    'member_count', jsonb_array_length(coalesce(stored.body->'members', '[]'::jsonb))
  );
end;
$$;
