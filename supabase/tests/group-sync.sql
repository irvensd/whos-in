begin;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('64000000-0000-4000-8000-000000000001','sync-host@example.test',now(),'{"name":"Sync Host"}'),
 ('64000000-0000-4000-8000-000000000002','sync-member@example.test',now(),'{"name":"Sync Member"}'),
 ('64000000-0000-4000-8000-000000000003','sync-outsider@example.test',now(),'{"name":"Sync Outsider"}');

create function pg_temp.held(entry jsonb) returns jsonb language sql as $$
  select jsonb_build_object(entry->>'id', jsonb_build_object('at', entry->'updated_at', 'view', entry->'view'))
$$;
create function pg_temp.game(gid text, day text) returns jsonb language sql as $$
  select jsonb_build_object('id', gid, 'date', day, 'time', '09:00', 'venue', 'Sync Park', 'courts', 1, 'cap', 4,
    'totalCost', 20, 'splitMode', 'even', 'fixedPerPlayer', 0, 'rsvps', '{}'::jsonb, 'inOrder', '[]'::jsonb,
    'waitlistOrder', '[]'::jsonb, 'payments', '[{"id":"pay1","memberId":"64000000-0000-4000-8000-000000000002"}]'::jsonb)
$$;

do $$
declare
  host uuid := '64000000-0000-4000-8000-000000000001';
  player uuid := '64000000-0000-4000-8000-000000000002';
  outsider uuid := '64000000-0000-4000-8000-000000000003';
  gid constant text := 'g_syncfixture';
  doc jsonb;
  first_read jsonb;
  second_read jsonb;
  entry jsonb;
  found_groups jsonb;
begin
  if has_function_privilege('anon', 'public.sync_groups(jsonb,text)', 'execute')
     or has_function_privilege('anon', 'public.search_groups(text,text,integer)', 'execute')
     or has_table_privilege('authenticated', 'whosin_private.group_changes', 'select') then
    raise exception 'Unexpected grants on group sync';
  end if;
  perform set_config('request.headers','{"x-client-info":"whosin/venues-1"}',true);

  doc := jsonb_build_object('id', gid, 'code', 'SYNC23', 'name', 'Zzsync crew', 'visibility', 'private',
    'createdBy', host, 'venue', 'Sync Park', 'settings', '{}'::jsonb,
    'sessions', jsonb_build_array(pg_temp.game('a','2030-01-01'), pg_temp.game('b','2030-01-08'),
      pg_temp.game('c','2030-01-15'), pg_temp.game('d','2030-01-22')),
    'members', jsonb_build_array(jsonb_build_object('id', host, 'name', 'Sync Host', 'role', 'organizer', 'guest', false)));
  perform set_config('request.jwt.claim.sub', host::text, true);
  set local role authenticated;
  perform public.save_group(doc, null);
  perform set_config('request.jwt.claim.sub', player::text, true);
  perform public.join_group(invite_code => 'SYNC23');

  -- A first read is complete, and a repeat read carries no body.
  first_read := public.sync_groups()->0;
  if first_read->>'view' <> 'status' or jsonb_array_length(first_read #> '{body,sessions}') <> 4
     or not exists (
       select from jsonb_array_elements(public.visible_groups()) v where v->'body' = first_read->'body') then
    raise exception 'First read differs from the full group: %', first_read;
  end if;
  entry := public.sync_groups(pg_temp.held(first_read))->0;
  if entry ? 'body' or entry->>'id' <> gid then raise exception 'Unchanged group was sent again'; end if;
  entry := public.sync_groups(jsonb_build_object(gid, '{"at":"nonsense","view":"status"}'::jsonb))->0;
  if jsonb_array_length(entry #> '{body,sessions}') is distinct from 4 then raise exception 'Bad version was trusted'; end if;

  -- Two edits later, only the changed games arrive, still without payment records.
  reset role;
  update public.groups set body = jsonb_set(body, '{sessions,1,rsvps}', '{"x":"in"}'), updated_at = updated_at + interval '1 second' where id = gid;
  update public.groups set body = jsonb_set(body, '{sessions,3,rsvps}', '{"x":"out"}'), updated_at = updated_at + interval '1 second' where id = gid;
  set local role authenticated;
  second_read := public.sync_groups(pg_temp.held(first_read), gid)->0;
  if second_read->'order' is distinct from '["a","b","c","d"]'::jsonb
     or (select jsonb_agg(g->'id') from jsonb_array_elements(second_read #> '{body,sessions}') g) is distinct from '["b","d"]'::jsonb
     or second_read #> '{body,sessions,0}' ? 'payments'
     or second_read #>> '{body,_paymentView}' is distinct from 'status' then
    raise exception 'Expected only the changed games: %', second_read;
  end if;

  -- Removed and added games show up in the order.
  reset role;
  update public.groups set body = jsonb_set(body, '{sessions}', (body #- '{sessions,0}')->'sessions' || jsonb_build_array(pg_temp.game('e','2030-01-29'))),
    updated_at = updated_at + interval '1 second' where id = gid;
  set local role authenticated;
  entry := public.sync_groups(pg_temp.held(second_read))->0;
  if entry->'order' is distinct from '["b","c","d","e"]'::jsonb or entry #>> '{body,sessions,0,id}' is distinct from 'e' then
    raise exception 'Game list change was lost: %', entry;
  end if;

  -- A change of view resends everything, even at the same version.
  entry := public.sync_groups(pg_temp.held(entry || '{"view":"full"}'))->0;
  if entry ? 'order' or jsonb_array_length(entry #> '{body,sessions}') is distinct from 4 then
    raise exception 'A change of view did not resend the group';
  end if;

  -- A version outside the recorded history gets the whole group.
  reset role;
  delete from whosin_private.group_changes where group_id = gid and after_at = (select max(after_at) from whosin_private.group_changes where group_id = gid);
  set local role authenticated;
  entry := public.sync_groups(pg_temp.held(first_read))->0;
  if entry ? 'order' or jsonb_array_length(entry #> '{body,sessions}') is distinct from 4 then
    raise exception 'A gap in history produced a partial group';
  end if;

  -- Members find their private group. Outsiders see nothing.
  found_groups := public.search_groups('zzsync', '2030-01-08T09:01');
  if found_groups #>> '{groups,0,id}' is distinct from gid or found_groups #>> '{groups,0,memberCount}' <> '2'
     or found_groups #>> '{groups,0,next,date}' is distinct from '2030-01-15' then
    raise exception 'Unexpected search result: %', found_groups;
  end if;
  perform set_config('request.jwt.claim.sub', outsider::text, true);
  if public.sync_groups() <> '[]' or public.sync_groups('{}', gid) <> '[]'
     or public.search_groups('zzsync')->'groups' <> '[]' then
    raise exception 'An outsider reached a private group';
  end if;

  -- Public groups open as a preview and stay out of the member list.
  reset role;
  update public.groups set visibility = 'public', venue = '12 Hidden Rd',
    body = body || '{"visibility":"public","venue":"12 Hidden Rd"}', updated_at = updated_at + interval '1 second' where id = gid;
  set local role authenticated;
  entry := public.sync_groups('{}', gid)->0;
  if public.sync_groups() <> '[]' or entry->>'view' is distinct from 'preview'
     or entry #> '{body,members}' <> '[]' or entry #>> '{body,code}' <> '' or entry #>> '{body,venue}' <> '' then
    raise exception 'Unexpected public preview: %', entry;
  end if;
  if public.sync_groups(pg_temp.held(entry), gid)->0 ? 'body' then raise exception 'Unchanged preview was sent again'; end if;
  if public.search_groups('hidden')->'groups' <> '[]' or public.search_groups('zzsync') #>> '{groups,0,venue}' is distinct from '' then
    raise exception 'Search exposed a hidden venue';
  end if;

  -- Results come in pages, and wildcards are plain text.
  reset role;
  insert into public.groups(id, code, name, venue, visibility, created_by, body)
  select 'g_syncpage' || n, 'SP' || lpad(n::text, 4, '0'), 'Zzsync page ' || lpad(n::text, 2, '0'), '', 'public', host,
    doc || jsonb_build_object('id', 'g_syncpage' || n, 'visibility', 'public')
  from generate_series(1, 30) n;
  set local role authenticated;
  found_groups := public.search_groups('zzsync');
  if jsonb_array_length(found_groups->'groups') <> 30 or found_groups->>'nextPage' is distinct from '1'
     or found_groups #>> '{groups,0,id}' <> gid then
    raise exception 'Unexpected first page of search results';
  end if;
  found_groups := public.search_groups('zzsync', null, 1);
  if jsonb_array_length(found_groups->'groups') <> 1 or found_groups->>'nextPage' is not null
     or public.search_groups('zzsync%')->'groups' <> '[]' then
    raise exception 'Unexpected second page of search results';
  end if;
end
$$;
rollback;
