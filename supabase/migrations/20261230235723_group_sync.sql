-- The app reads only its own groups and only what changed since its last read.
-- Public groups are found through a separate, paged search. visible_groups
-- stays in place for app versions released before this change.

-- Recent edits to each group, so a refresh can send just the games that changed.
create table whosin_private.group_changes (
  group_id text not null references public.groups(id) on delete cascade,
  before_at timestamptz not null,
  after_at timestamptz not null,
  games text[] not null,
  primary key (group_id, after_at),
  check (after_at > before_at)
);
alter table whosin_private.group_changes enable row level security;
revoke all on whosin_private.group_changes from public, anon, authenticated;

-- Game ids in order, or null when they can't identify every game.
create function whosin_private.game_ids(doc jsonb) returns text[]
language sql immutable set search_path = pg_catalog as $$
  select case
    when jsonb_typeof(doc->'sessions') is distinct from 'array' then null
    when count(*) <> count(distinct game->>'id') then null
    else coalesce(array_agg(game->>'id' order by n), '{}') end
  from jsonb_array_elements(case when jsonb_typeof(doc->'sessions') = 'array' then doc->'sessions' else '[]' end)
    with ordinality as s(game, n)
$$;

create function whosin_private.record_group_change() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  changed text[];
begin
  if new.updated_at = old.updated_at and new.body = old.body then return null; end if;
  -- Versions are told apart by updated_at, so anything but a step forward starts over.
  if new.updated_at <= old.updated_at
     or whosin_private.game_ids(old.body) is null or whosin_private.game_ids(new.body) is null then
    delete from whosin_private.group_changes where group_id = new.id;
    return null;
  end if;
  select coalesce(array_agg(fresh->>'id'), '{}') into changed
  from jsonb_array_elements(new.body->'sessions') fresh
  left join jsonb_array_elements(old.body->'sessions') prior on prior->>'id' = fresh->>'id'
  where prior is distinct from fresh;
  insert into whosin_private.group_changes(group_id, before_at, after_at, games)
  values (new.id, old.updated_at, new.updated_at, changed);
  delete from whosin_private.group_changes where group_id = new.id and after_at < (
    select after_at from whosin_private.group_changes where group_id = new.id
    order by after_at desc offset 99 limit 1);
  return null;
end
$$;

create trigger record_group_change after update of body, updated_at on public.groups
  for each row execute function whosin_private.record_group_change();

-- Games changed between two versions, or null when the history doesn't cover them.
create function whosin_private.changed_games(target text, since timestamptz, latest timestamptz) returns text[]
language sql stable set search_path = pg_catalog as $$
  select case when count(*) > 0 and max(after_at) = latest and bool_and(before_at = expected) then
    coalesce((select array_agg(distinct game) from whosin_private.group_changes c, unnest(c.games) game
      where c.group_id = target and c.after_at > since), '{}') end
  from (
    select before_at, after_at, coalesce(lag(after_at) over (order by after_at), since) as expected
    from whosin_private.group_changes where group_id = target and after_at > since
  ) steps
$$;

-- known maps group ids to the version the app holds: {"at": updated_at, "view": ...}.
-- Every group comes back with its version. The body is left out when nothing changed,
-- and holds only changed games, alongside the full order of game ids, when it can.
create function public.sync_groups(known jsonb default '{}', target_id text default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  structured boolean := whosin_private.uses_structured_venues();
  item record;
  held jsonb;
  since timestamptz;
  shown text;
  entry jsonb;
  doc jsonb;
  changed text[];
  ids text[];
  result jsonb := '[]';
begin
  if viewer is null then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;
  if jsonb_typeof(known) is distinct from 'object' then known := '{}'; end if;

  for item in
    select g.id, g.name, g.body, g.updated_at, g.visibility, m.user_id is not null as member
    from public.group_members m join public.groups g on g.id = m.group_id
    where target_id is null and m.user_id = viewer
    union all
    select g.id, g.name, g.body, g.updated_at, g.visibility, exists (
      select from public.group_members m where m.group_id = g.id and m.user_id = viewer)
    from public.groups g where target_id is not null and g.id = target_id
    order by name, id
  loop
    if item.member and viewer = any(public.member_ids(item.body)) then
      -- What a member sees also depends on who runs the week, which changes with time.
      shown := case when whosin_private.runner(item.body) = viewer::text then 'full' else 'status' end;
    elsif target_id is not null and item.visibility = 'public' then
      shown := 'preview';
    else
      continue;
    end if;

    entry := jsonb_build_object('id', item.id, 'updated_at', item.updated_at, 'view', shown);
    held := known->item.id;
    since := null;
    if held->>'view' = shown then
      begin
        since := (held->>'at')::timestamptz;
      exception when others then since := null;
      end;
    end if;

    if since is distinct from item.updated_at then
      changed := null;
      if since is not null and shown <> 'preview' and structured then
        changed := whosin_private.changed_games(item.id, since, item.updated_at);
        ids := whosin_private.game_ids(item.body);
        if ids is null or cardinality(changed) * 2 > cardinality(ids) then changed := null; end if;
      end if;
      if changed is not null then
        doc := jsonb_set(item.body, '{sessions}', coalesce((
          select jsonb_agg(game order by n) from jsonb_array_elements(item.body->'sessions') with ordinality as s(game, n)
          where game->>'id' = any(changed)), '[]'));
        entry := entry || jsonb_build_object('order', to_jsonb(ids));
      elsif shown = 'preview' then
        doc := public.redact_group(item.body);
      else
        doc := item.body;
      end if;
      entry := entry || jsonb_build_object('body', whosin_private.project(jsonb_build_object('body', doc))->'body');
    end if;
    result := result || jsonb_build_array(entry);
  end loop;
  return result;
end
$$;

create index groups_public_name_idx on public.groups (lower(name), id) where visibility = 'public';
create index groups_public_search_idx on public.groups
  using gin (lower(name || ' ' || whosin_private.venue_label(venue)) extensions.gin_trgm_ops)
  where visibility = 'public';

-- Public groups and the viewer's own, a page at a time. local_now is the viewer's
-- clock as YYYY-MM-DDTHH:MM, which decides the next game.
create function public.search_groups(query_text text default '', local_now text default null, page integer default 0)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  needle text := lower(left(btrim(coalesce(query_text, '')), 100));
  pattern text;
  clock text := case when local_now ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' then local_now
    else to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI') end;
  page_size constant integer := 30;
  result jsonb;
begin
  if viewer is null then raise invalid_authorization_specification using message = 'Sign in to continue.'; end if;
  if page is null or page not between 0 and 100 then
    raise invalid_parameter_value using message = 'Search for a group name or court.';
  end if;
  pattern := '%' || replace(replace(replace(needle, '!', '!!'), '%', '!%'), '_', '!_') || '%';

  with mine as (
    select g.id, lower(g.name) as sort, true as member
    from public.group_members m join public.groups g on g.id = m.group_id
    where m.user_id = viewer and viewer = any(public.member_ids(g.body))
      and (needle = '' or lower(g.name || ' ' || g.venue) like pattern escape '!')
  ), others as (
    select g.id, lower(g.name) as sort, false as member
    from public.groups g
    where g.visibility = 'public'
      and (needle = '' or lower(g.name || ' ' || whosin_private.venue_label(g.venue)) like pattern escape '!')
      and not exists (select from mine where mine.id = g.id)
    order by lower(g.name), g.id
    limit (page + 1) * page_size + 1
  ), hits as (
    select *, row_number() over (order by sort, id) as n from (
      select * from (select * from mine union all select * from others) candidates
      order by sort, id offset page * page_size limit page_size + 1
    ) paged
  )
  select jsonb_build_object(
    'groups', coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id,
      'name', g.name,
      'venue', case when hits.member then g.venue else whosin_private.venue_label(g.venue) end,
      'visibility', g.visibility,
      'memberCount', case when jsonb_typeof(g.body->'members') = 'array' then jsonb_array_length(g.body->'members') else 0 end,
      'next', (
        select jsonb_build_object('date', coalesce(game->>'date', ''), 'time', coalesce(game->>'time', ''))
        from jsonb_array_elements(case when jsonb_typeof(g.body->'sessions') = 'array' then g.body->'sessions' else '[]' end)
          with ordinality as s(game, n)
        cross join lateral (select (coalesce(game->>'date', '') || 'T' || coalesce(nullif(game->>'time', ''), '00:00')) collate "C" as start) t
        where game->>'canceledAt' is null and t.start >= clock collate "C"
        order by t.start, s.n limit 1)
    ) order by hits.n) filter (where hits.n <= page_size), '[]'),
    'nextPage', case when count(*) > page_size and page < 100 then page + 1 end)
  into result
  from hits join public.groups g on g.id = hits.id;
  return result;
end
$$;

revoke all on function whosin_private.game_ids(jsonb), whosin_private.record_group_change(),
  whosin_private.changed_games(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.sync_groups(jsonb, text), public.search_groups(text, text, integer) from public, anon;
grant execute on function public.sync_groups(jsonb, text), public.search_groups(text, text, integer) to authenticated;

notify pgrst, 'reload schema';
