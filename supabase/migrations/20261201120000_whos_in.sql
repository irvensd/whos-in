-- Accounts live in Supabase Auth. Profiles and groups are readable only
-- through these policies and functions. The app still applies game rules
-- in TypeScript, then saves the group document here.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  venmo text not null default '',
  cashapp text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.groups (
  id text primary key,
  code text not null unique,
  name text not null,
  venue text not null default '',
  visibility text not null check (visibility in ('public', 'private')),
  created_by uuid not null references public.profiles (id),
  body jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id text not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (group_id, user_id)
);

create index if not exists group_members_user_idx on public.group_members (user_id);
create index if not exists groups_visibility_idx on public.groups (visibility);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.member_ids(doc jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg(parsed.id) filter (where parsed.id is not null), '{}'::uuid[])
  from (
    select case
      when (member->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and coalesce(member->>'guest', 'false') <> 'true'
      then (member->>'id')::uuid
      else null
    end as id
    from jsonb_array_elements(coalesce(doc->'members', '[]'::jsonb)) member
  ) parsed;
$$;

create or replace function public.redact_group(doc jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'id', doc->>'id',
    'name', coalesce(doc->>'name', ''),
    'venue', coalesce(doc->>'venue', ''),
    'visibility', 'public',
    'code', '',
    'createdBy', doc->>'createdBy',
    'members', '[]'::jsonb,
    'settings', jsonb_build_object(
      'defaultVenue', coalesce(doc->>'venue', ''),
      'defaultTime', '',
      'defaultCourts', 0,
      'venmo', '',
      'cashapp', ''
    ),
    'sessions', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', session->>'id',
          'date', coalesce(session->>'date', ''),
          'time', coalesce(session->>'time', ''),
          'venue', coalesce(session->>'venue', ''),
          'courts', coalesce((session->>'courts')::int, 0),
          'cap', coalesce((session->>'cap')::int, 0),
          'totalCost', 0,
          'splitMode', 'even',
          'fixedPerPlayer', 0,
          'createdAt', coalesce((session->>'createdAt')::bigint, 0),
          'canceledAt', session->'canceledAt',
          'rsvps', '{}'::jsonb,
          'payments', '[]'::jsonb,
          'inOrder', '[]'::jsonb,
          'waitlistOrder', '[]'::jsonb,
          'confirmedCount', (
            select count(*)
            from jsonb_each(coalesce(session->'rsvps', '{}'::jsonb)) reply
            where reply.value = '"in"'::jsonb
          ),
          'waitlistCount', (
            select count(*)
            from jsonb_each(coalesce(session->'rsvps', '{}'::jsonb)) reply
            where reply.value = '"waitlist"'::jsonb
          )
        )
      ), '[]'::jsonb)
      from jsonb_array_elements(coalesce(doc->'sessions', '[]'::jsonb)) session
    )
  );
$$;

create or replace function public.is_group_member(group_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_members.group_id = is_group_member.group_id
      and group_members.user_id = auth.uid()
  );
$$;

drop policy if exists "read own profile" on public.profiles;
drop policy if exists "insert own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "insert own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "members read groups" on public.groups;
create policy "members read groups" on public.groups
  for select to authenticated using (public.is_group_member(id) or created_by = auth.uid());

create or replace function public.visible_groups()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'body', case
        when exists (
          select 1 from public.group_members member
          where member.group_id = item.id and member.user_id = uid
        ) then item.body
        else public.redact_group(item.body)
      end,
      'updated_at', item.updated_at,
      'member_count', jsonb_array_length(coalesce(item.body->'members', '[]'::jsonb))
    ) order by item.name)
    from public.groups item
    where item.visibility = 'public'
      or item.created_by = uid
      or exists (
        select 1 from public.group_members member
        where member.group_id = item.id and member.user_id = uid
      )
  ), '[]'::jsonb);
end;
$$;

create or replace function public.group_by_code(invite_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  normalized text := upper(regexp_replace(coalesce(invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  item public.groups%rowtype;
begin
  if uid is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  select * into item from public.groups where code = normalized;
  if item.id is null then
    raise exception 'No group uses that code.';
  end if;
  return jsonb_build_object(
    'body', item.body,
    'updated_at', item.updated_at,
    'member_count', jsonb_array_length(coalesce(item.body->'members', '[]'::jsonb))
  );
end;
$$;

create or replace function public.group_for_join(target_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  item public.groups%rowtype;
  member boolean;
begin
  if uid is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  select * into item from public.groups where id = target_id;
  if item.id is null then
    raise exception 'This group is private.' using errcode = '42501';
  end if;
  member := exists (
    select 1 from public.group_members existing
    where existing.group_id = item.id and existing.user_id = uid
  );
  if item.visibility <> 'public' and not member then
    raise exception 'This group is private.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'body', item.body,
    'updated_at', item.updated_at,
    'member_count', jsonb_array_length(coalesce(item.body->'members', '[]'::jsonb))
  );
end;
$$;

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
  visibility text := case when next_body->>'visibility' = 'public' then 'public' else 'private' end;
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
      visibility,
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
          visibility = visibility,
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

revoke all on function public.visible_groups() from public, anon;
revoke all on function public.group_by_code(text) from public, anon;
revoke all on function public.group_for_join(text) from public, anon;
revoke all on function public.save_group(jsonb, timestamptz) from public, anon;
revoke all on function public.is_group_member(text) from public, anon;
grant execute on function public.visible_groups() to authenticated;
grant execute on function public.group_by_code(text) to authenticated;
grant execute on function public.group_for_join(text) to authenticated;
grant execute on function public.save_group(jsonb, timestamptz) to authenticated;
grant execute on function public.is_group_member(text) to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.groups to authenticated;
