begin;

do $$
declare
  viewer uuid := '54000000-0000-0000-0000-000000000001';
  boundary text := repeat('🎾', 60);
  bad_name text;
begin
  foreach bad_name in array array['', U&'\00A0\0009', repeat('A', 61)]
  loop
    begin
      insert into auth.users(id,email,raw_user_meta_data)
      values (viewer, 'display-name-fixture@example.test', jsonb_build_object('name',bad_name,'requested_username','name_fixture'));
      raise exception 'signup accepted an invalid display name';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  insert into auth.users(id,email,raw_user_meta_data)
  values (viewer, 'display-name-fixture@example.test',
    jsonb_build_object('name',U&'\00A0' || boundary || E'\t','requested_username','name_fixture'));
  if (select name from public.profiles where id = viewer) is distinct from boundary then
    raise exception 'signup did not normalize a 60-character Unicode name';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','54000000-0000-0000-0000-000000000001',true);
do $$
declare
  boundary text := repeat('é', 60);
  edit jsonb := '{"bio":"","city":"","region":"","countryCode":"","skillLevel":null,"duprRating":null,"playingStyle":null,"preferredFormat":null,"dominantHand":null,"availability":[],"visibility":"connections"}';
begin
  begin
    perform public.save_player_profile(edit || jsonb_build_object('name',repeat('A',61)),0);
    raise exception 'profile edit accepted an overlong display name';
  exception when invalid_parameter_value then null;
  end;
  begin
    update public.profiles set name = U&'\00A0\0009' where id = auth.uid();
    raise exception 'direct profile write accepted an empty display name';
  exception when invalid_parameter_value then null;
  end;
  if (public.save_player_profile(edit || jsonb_build_object('name',U&'\3000' || boundary || E'\t'),0)->>'name') is distinct from boundary then
    raise exception 'profile edit did not normalize a 60-character Unicode name';
  end if;
end $$;

rollback;
\echo 'Signup and profile display name validation passed.'
