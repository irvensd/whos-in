-- A person can delete their own account. Their name leaves every game.
-- A group with nobody left is removed. The next player hosts a group they created.

create or replace function public.strip_member(session jsonb, person_id text)
returns jsonb
language sql
immutable
as $$
  select session
    || jsonb_build_object(
      'rsvps', coalesce(session->'rsvps', '{}'::jsonb) - person_id,
      'inOrder', (
        select coalesce(jsonb_agg(item order by ord), '[]'::jsonb)
        from jsonb_array_elements(coalesce(session->'inOrder', '[]'::jsonb)) with ordinality as listed(item, ord)
        where item <> to_jsonb(person_id)
      ),
      'waitlistOrder', (
        select coalesce(jsonb_agg(item order by ord), '[]'::jsonb)
        from jsonb_array_elements(coalesce(session->'waitlistOrder', '[]'::jsonb)) with ordinality as listed(item, ord)
        where item <> to_jsonb(person_id)
      ),
      'payments', (
        select coalesce(jsonb_agg(item order by ord), '[]'::jsonb)
        from jsonb_array_elements(coalesce(session->'payments', '[]'::jsonb)) with ordinality as listed(item, ord)
        where item->>'memberId' is distinct from person_id
      )
    )
    || case
      when session ? 'waitlistPromotions' then jsonb_build_object('waitlistPromotions', coalesce(session->'waitlistPromotions', '{}'::jsonb) - person_id)
      else '{}'::jsonb
    end
    || case
      when session ? 'paid' then jsonb_build_object('paid', coalesce(session->'paid', '{}'::jsonb) - person_id)
      else '{}'::jsonb
    end;
$$;

create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  row public.groups%rowtype;
  person_id text;
  successor text;
  next_members jsonb;
  next_settings jsonb;
  next_body jsonb;
begin
  if uid is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  person_id := uid::text;

  for row in
    select * from public.groups
    where created_by = uid
      or exists (
        select 1 from public.group_members member
        where member.group_id = groups.id and member.user_id = uid
      )
    for update
  loop
    select member->>'id' into successor
    from jsonb_array_elements(coalesce(row.body->'members', '[]'::jsonb)) with ordinality as listed(member, ord)
    where member->>'id' is distinct from person_id
      and coalesce(member->>'guest', 'false') <> 'true'
      and (member->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    order by ord
    limit 1;

    if successor is null then
      delete from public.groups where id = row.id;
      continue;
    end if;

    select coalesce(jsonb_agg(
      case
        when row.created_by = uid and member->>'id' = successor then jsonb_set(member, '{role}', '"organizer"')
        else member
      end
      order by ord
    ), '[]'::jsonb) into next_members
    from jsonb_array_elements(coalesce(row.body->'members', '[]'::jsonb)) with ordinality as listed(member, ord)
    where member->>'id' is distinct from person_id;

    next_settings := coalesce(row.body->'settings', '{}'::jsonb);
    if next_settings->>'delegateId' = person_id then
      next_settings := next_settings - 'delegateId' - 'delegateWeek';
    end if;

    next_body := row.body || jsonb_build_object(
      'members', next_members,
      'settings', next_settings,
      'sessions', (
        select coalesce(jsonb_agg(public.strip_member(session, person_id) order by ord), '[]'::jsonb)
        from jsonb_array_elements(coalesce(row.body->'sessions', '[]'::jsonb)) with ordinality as listed(session, ord)
      )
    );
    if row.created_by = uid then
      next_body := next_body || jsonb_build_object('createdBy', successor);
    end if;

    update public.groups
      set created_by = case when row.created_by = uid then successor::uuid else row.created_by end,
          body = next_body,
          updated_at = now()
      where id = row.id;

    delete from public.group_members where group_id = row.id;
    insert into public.group_members (group_id, user_id)
    select row.id, member_id
    from unnest(public.member_ids(next_body)) member_id
    where exists (select 1 from public.profiles profile where profile.id = member_id);
  end loop;

  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.strip_member(jsonb, text) from public, anon, authenticated;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
