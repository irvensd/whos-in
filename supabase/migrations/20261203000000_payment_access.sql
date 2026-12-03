-- Keep the canonical ledger in the existing document. Only the RPCs below may
-- expose it. Wrapping the existing storage primitives preserves legacy records,
-- membership indexing, account deletion, and optimistic concurrency.
create schema whosin_private;
revoke all on schema whosin_private from public, anon, authenticated;
alter function public.save_group(jsonb,timestamptz) set schema whosin_private;
alter function public.visible_groups() set schema whosin_private;
alter function public.group_by_code(text) set schema whosin_private;
alter function public.group_for_join(text) set schema whosin_private;
revoke all on all functions in schema whosin_private from public, anon, authenticated;
drop policy "members read groups" on public.groups;
revoke all on public.groups from public, anon, authenticated;

create function whosin_private.runner(doc jsonb) returns text
language sql stable set search_path = pg_catalog as $$
  select case when doc #>> '{settings,delegateWeek}' =
    to_char(date_trunc('week', now() at time zone coalesce(doc #>> '{settings,delegateTimeZone}', 'UTC')), 'YYYY-MM-DD')
    and (doc #>> '{settings,delegateId}') = any(public.member_ids(doc)::text[])
    then doc #>> '{settings,delegateId}' else doc->>'createdBy' end
$$;

create function whosin_private.status(game jsonb, person text) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select case when person is not null and case when jsonb_typeof(game->'payments') = 'array'
    then exists (select from jsonb_array_elements(game->'payments') p
                 where p->>'memberId' = person and p->>'voidedAt' is null)
    else (game->'paid'->person) = 'true'::jsonb end
    then jsonb_build_object(person, true) else '{}'::jsonb end
$$;

create function whosin_private.project(envelope jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
declare
  doc jsonb := envelope->'body';
  viewer text := auth.uid()::text;
  games jsonb;
begin
  if not (viewer = any(public.member_ids(doc)::text[])) then viewer := null; end if;
  if viewer = whosin_private.runner(doc) then return envelope; end if;
  select coalesce(jsonb_agg((game - 'payments' - 'paid') ||
      jsonb_build_object('paid', whosin_private.status(game, viewer)) order by n), '[]')
    into games from jsonb_array_elements(doc->'sessions') with ordinality as s(game,n);
  return jsonb_set(envelope, '{body}', doc || jsonb_build_object('sessions',games,'_paymentView','status'));
end $$;

create function public.visible_groups() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(whosin_private.project(item) order by n),'[]')
  from jsonb_array_elements(whosin_private.visible_groups()) with ordinality as r(item,n)
$$;
create function public.group_by_code(invite_code text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select whosin_private.project(whosin_private.group_by_code(invite_code))
$$;
create function public.group_for_join(target_id text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select whosin_private.project(whosin_private.group_for_join(target_id))
$$;

create function public.save_group(next_body jsonb, expected_at timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  who text := auth.uid()::text;
  stored public.groups%rowtype;
  doc jsonb := next_body - '_paymentView';
  active_runner text;
  viewer text;
  game jsonb;
  original jsonb;
  template jsonb;
  added_week boolean := false;
  games jsonb := '[]';
  saved jsonb;
begin
  if who is null then raise insufficient_privilege using message = 'Sign in to continue.'; end if;
  select * into stored from public.groups where id = doc->>'id' for update;
  if found then
    if not (who = any(public.member_ids(stored.body)::text[])) then
      if stored.visibility <> 'public' and stored.code is distinct from doc->>'code' then
        raise insufficient_privilege using message = 'This group is private.';
      end if;
    else viewer := who;
    end if;
    if expected_at is distinct from stored.updated_at then
      raise serialization_failure using message = 'Someone else updated this group. Try again.';
    end if;
    active_runner := whosin_private.runner(stored.body);
    if who <> stored.created_by::text and
      (doc #> '{settings,venmo}',doc #> '{settings,cashapp}',doc #> '{settings,backupVenue}',doc->'visibility',doc->'code')
      is distinct from
      (stored.body #> '{settings,venmo}',stored.body #> '{settings,cashapp}',stored.body #> '{settings,backupVenue}',
       stored.body->'visibility',stored.body->'code') then
      raise insufficient_privilege using message = 'Only the group creator can change these settings.';
    end if;
    -- Decide authority from the locked *previous* row, never from a role,
    -- creator, handoff, or roster supplied in this request.
    if (doc #> '{settings,delegateId}', doc #> '{settings,delegateWeek}', doc #> '{settings,delegateTimeZone}')
        is distinct from (stored.body #> '{settings,delegateId}', stored.body #> '{settings,delegateWeek}', stored.body #> '{settings,delegateTimeZone}')
        and (who <> stored.created_by::text or active_runner <> who) then
      raise insufficient_privilege using message = 'Only the current host can hand off the week.';
    end if;
    if who = active_runner and next_body ? '_paymentView' then
      raise serialization_failure using message = 'Your role changed. Refresh the group.';
    end if;
    if who <> active_runner then
      -- No removal/replacement of other identities (especially the delegate).
      if (select coalesce(jsonb_agg(m order by n),'[]') from jsonb_array_elements(doc->'members')
            with ordinality as a(m,n) where m->>'id' <> who and not (
              who = stored.created_by::text and m->'guest' = 'true'::jsonb
              and not exists (select from jsonb_array_elements(stored.body->'members') om where om->>'id' = m->>'id')))
          is distinct from
         (select coalesce(jsonb_agg(m order by n),'[]') from jsonb_array_elements(stored.body->'members')
            with ordinality as a(m,n) where m->>'id' <> who)
         or (who <> stored.created_by::text and doc->'settings' is distinct from stored.body->'settings')
         or doc->'name' is distinct from stored.body->'name'
         or doc->'venue' is distinct from stored.body->'venue'
         or doc->'code' is distinct from stored.body->'code'
         or jsonb_typeof(doc->'sessions') is distinct from 'array' then
        raise insufficient_privilege using message = 'That group change requires the host.';
      end if;
      if exists (select from jsonb_array_elements(doc->'sessions') s group by s->>'id'
                 having count(*) > 1 or s->>'id' is null)
        or exists (select from jsonb_array_elements(stored.body->'sessions') old
                   where not exists (select from jsonb_array_elements(doc->'sessions') s where s->>'id' = old->>'id')) then
        raise insufficient_privilege using message = 'Players cannot replace game history.';
      end if;
      for game in select value from jsonb_array_elements(doc->'sessions') loop
        select s into original from jsonb_array_elements(stored.body->'sessions') s where s->>'id' = game->>'id';
        if original is null then
          -- Any member may materialize the standing week, but cannot use
          -- that exception to set a different price or replace a game.
          select s into template from jsonb_array_elements(stored.body->'sessions') s
            order by s->>'date' desc, s->>'time' desc limit 1;
          if added_week or template is null or viewer is null
            or game->>'id' is distinct from 's_' || replace(game->>'date','-','')
            or (game->>'date')::date <= (template->>'date')::date
            or ((game->>'date')::date - (template->>'date')::date) % 7 <> 0
            or (game->'time',game->'venue',game->'courts',game->'cap',game->'totalCost',
                game->>'splitMode',game->'fixedPerPlayer')
               is distinct from (template->'time',template->'venue',template->'courts',template->'cap',template->'totalCost',
                 coalesce(template->>'splitMode','even'),coalesce(template->'fixedPerPlayer','0'))
            or game->'rsvps' is distinct from '{}'::jsonb
            or game->'inOrder' is distinct from '[]'::jsonb
            or game->'waitlistOrder' is distinct from '[]'::jsonb
            or game ?| array['canceledAt','indoors','waitlistPromotions'] then
            raise insufficient_privilege using message = 'Only the person running the week can schedule a different game.';
          end if;
          added_week := true;
        end if;
        -- Clients may omit empty arrays. No client-supplied records are ever
        -- persisted on this path, even if they look like a legitimate record.
        if coalesce(game->'payments','[]') <> '[]'
           or coalesce(game->'paid','{}') <> whosin_private.status(original,viewer)
           or game->'feeLocked' is distinct from original->'feeLocked' then
          raise insufficient_privilege using message = 'Only the person running the week can change payments.';
        end if;
        if original is not null and
           game - array['payments','paid','rsvps','waitlistOrder','inOrder','waitlistPromotions']
           is distinct from original - array['payments','paid','rsvps','waitlistOrder','inOrder','waitlistPromotions'] then
          raise insufficient_privilege using message = 'Only the person running the week can edit this game.';
        end if;
        game := game - 'payments' - 'paid';
        if original ? 'payments' then game := game || jsonb_build_object('payments',original->'payments');
        elsif original is null then game := game || '{"payments":[]}'::jsonb; end if;
        if original ? 'paid' then game := game || jsonb_build_object('paid',original->'paid'); end if;
        games := games || jsonb_build_array(game);
      end loop;
      doc := jsonb_set(doc,'{sessions}',games);
    end if;
  elsif expected_at is not null then
    raise serialization_failure using message = 'This group changed. Refresh the group.';
  elsif next_body ? '_paymentView' or whosin_private.runner(doc) is distinct from who then
    raise insufficient_privilege using message = 'Create the group as its host first.';
  end if;
  saved := whosin_private.save_group(doc, expected_at);
  -- Recompute after a handoff, leave, or join. The writer need not still be
  -- authorized to see the records that were in the locked row.
  return whosin_private.project(saved);
end $$;

revoke all on function public.visible_groups(), public.group_by_code(text),
  public.group_for_join(text), public.save_group(jsonb,timestamptz) from public, anon;
grant execute on function public.visible_groups(), public.group_by_code(text),
  public.group_for_join(text), public.save_group(jsonb,timestamptz) to authenticated;

notify pgrst, 'reload schema';
