begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('63000000-0000-4000-8000-000000000001','delete-host@example.test','{"name":"Delete Host"}'),
 ('63000000-0000-4000-8000-000000000002','delete-member@example.test','{"name":"Delete Member"}'),
 ('63000000-0000-4000-8000-000000000003','delete-invitee@example.test','{"name":"Delete Invitee"}');
update public.profiles set username = 'delete_fixture_' || right(id::text,1)
where id::text like '63000000-0000-4000-8000-%';

do $$
declare
  host uuid := '63000000-0000-4000-8000-000000000001';
  player uuid := '63000000-0000-4000-8000-000000000002';
  invitee uuid := '63000000-0000-4000-8000-000000000003';
  gid constant text := 'g_deletefixture';
  code constant text := 'DEL234';
  doc jsonb;
  saved jsonb;
begin
  if has_function_privilege('anon', 'public.delete_group(text)', 'execute') then
    raise exception 'Anonymous deletion is granted';
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', host::text, true);
  doc := jsonb_build_object('id', gid, 'code', code, 'name', 'Delete fixture', 'visibility', 'private',
    'createdBy', host, 'venue', '', 'settings', '{}'::jsonb, 'sessions', '[]'::jsonb,
    'members', jsonb_build_array(jsonb_build_object('id', host, 'name', 'Delete Host', 'role', 'organizer', 'guest', false)));
  saved := public.create_invitable_group(doc);
  perform public.create_invitable_group(doc || '{"id":"g_deletekeep","code":"DEL235"}'::jsonb);

  perform set_config('request.jwt.claim.sub', player::text, true);
  perform public.join_group(invite_code => code);
  begin
    perform public.delete_group(gid);
    raise exception 'A member deleted a group they did not create';
  exception when insufficient_privilege then null; end;
  reset role;

  insert into whosin_private.group_invitations(group_id,sender_id,recipient_id,request_id,expires_at)
  values (gid,host,invitee,'delete-fixture',now() + interval '1 day');
  insert into whosin_private.group_restrictions(group_id,player_id) values (gid,invitee);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', host::text, true);
  perform public.delete_group(gid);
  perform public.delete_group(gid);
  if public.invite_preview(invite_code => code, target_id => '', session_id => '') is not null then
    raise exception 'Deleted group still has an invite preview';
  end if;

  begin
    perform public.save_group(saved->'body', (saved->>'updated_at')::timestamptz);
    raise exception 'An old save restored the deleted group';
  exception when serialization_failure then null; end;
  reset role;

  if exists (select 1 from public.groups where id = gid)
     or exists (select 1 from public.group_members where group_id = gid)
     or exists (select 1 from whosin_private.group_invitations where group_id = gid)
     or exists (select 1 from whosin_private.group_restrictions where group_id = gid)
     or not exists (select 1 from public.groups where id = 'g_deletekeep') then
    raise exception 'Deletion did not remove exactly the target group and related rows';
  end if;
end;
$$;
rollback;
