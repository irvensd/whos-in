begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('58000000-0000-4000-8000-000000000001','discovery-a@example.test','{"name":"Discovery Viewer"}'),
 ('58000000-0000-4000-8000-000000000002','discovery-b@example.test','{"name":"Morgan Pickle"}'),
 ('58000000-0000-4000-8000-000000000003','discovery-c@example.test','{"name":"Green Match"}'),
 ('58000000-0000-4000-8000-000000000004','discovery-d@example.test','{"name":"Morgan Lane"}');
update public.profiles set username = case right(id::text,1)
 when '1' then 'viewer_fixture' when '2' then 'morgan' when '3' then 'morgan_pickles' else 'pickle_player' end,
 skill_level = '3.5', city = 'Houston', playing_style = 'Competitive', preferred_format = 'Both',
 profile_visibility = case when right(id::text,1) = '3' then 'connections' else 'players' end
where id::text like '58000000-0000-4000-8000-%';
insert into auth.users(id,email,raw_user_meta_data)
select md5('discovery-page-' || i)::uuid, 'discovery-page-' || i || '@example.test',
 jsonb_build_object('name','Page Fixture ' || i)
from generate_series(1,24) i;
update public.profiles p set username = 'discovery_page_' || i
from generate_series(1,24) i where p.id = md5('discovery-page-' || i)::uuid;

do $$
declare
  a uuid := '58000000-0000-4000-8000-000000000001';
  b uuid := '58000000-0000-4000-8000-000000000002';
  c uuid := '58000000-0000-4000-8000-000000000003';
  d uuid := '58000000-0000-4000-8000-000000000004';
  f oid := 'whosin_private.player_favorites'::regclass;
  first_page jsonb;
  result jsonb;
  request_id uuid;
begin
  set local role anon;
  if has_function_privilege('public.discover_players(text,jsonb,integer,boolean)','execute')
    or has_function_privilege('public.set_player_favorite(uuid,boolean)','execute') then raise exception 'Anonymous access'; end if;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  if has_table_privilege(f,'select,insert,delete') then raise exception 'Direct favorite access'; end if;
  result := public.discover_players('Morgan');
  if (result #>> '{players,0,username}') is distinct from 'morgan'
    or (result #>> '{players,1,username}') is distinct from 'morgan_pickles'
    or (result #>> '{players,2,username}') is distinct from 'pickle_player' then raise exception 'Ranking failed'; end if;
  if (result #> '{players,1}') ?| array['skillLevel','avatarVersion','city','email','venmo'] then raise exception 'Private discovery data'; end if;
  if public.discover_players('@MORGaN')->'players' @> jsonb_build_array(jsonb_build_object('id',d)) then raise exception 'Handle search matched name'; end if;
  if jsonb_array_length(public.discover_players('gan_pic')->'players') <> 1 then raise exception 'Partial handle failed'; end if;
  if jsonb_array_length(public.discover_players('mo')->'players') <> 0 then raise exception 'Unbounded short search'; end if;
  result := public.discover_players('morgan','{"skill":"3.5","locality":"Houston","format":"Doubles"}');
  if jsonb_array_length(result->'players') <> 2 or result->'players' @> jsonb_build_array(jsonb_build_object('id',c)) then
    raise exception 'Filter exposed a connections-only profile';
  end if;
  first_page := public.discover_players('discovery_page_');
  result := public.discover_players('discovery_page_','{}',1);
  if jsonb_array_length(first_page->'players') <> 20 or first_page->>'nextPage' <> '1' or jsonb_array_length(result->'players') <> 4 or result->>'nextPage' is not null
    or exists (select from jsonb_array_elements(first_page->'players') x join jsonb_array_elements(result->'players') y on x->'id' = y->'id')
  then raise exception 'Pagination was not bounded or stable'; end if;
  result := public.discover_players('','{}',0,true);
  if not (result->'players' @> jsonb_build_array(jsonb_build_object('id',b))) or
    result->'players' @> jsonb_build_array(jsonb_build_object('id',c)) then raise exception 'Suggestion selection'; end if;
  begin
    perform public.set_player_favorite(b,true);
    raise exception 'Non-connection favorited';
  exception when no_data_found then null;
  end;
  request_id := (public.send_player_request(b) #>> '{connections,0,requestId}')::uuid;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.respond_player_request(request_id,true);
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.set_player_favorite(b,true);
  result := public.set_player_favorite(b,true);
  if (result #>> '{connections,0,favorite}') <> 'true' or result #>> '{connections,0,connectedAt}' is null then raise exception 'Favorite or acceptance time missing'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  if (public.player_directory() #>> '{connections,0,favorite}') <> 'false' then raise exception 'Favorite visible to the target'; end if;
  perform set_config('request.jwt.claim.sub',d::text,true);
  perform public.save_player_safety('players',false,'connections','connections');
  perform set_config('request.jwt.claim.sub',a::text,true);
  result := public.discover_players('','{}',0,true);
  if result->'players' @> jsonb_build_array(jsonb_build_object('id',b))
    or result->'players' @> jsonb_build_array(jsonb_build_object('id',d)) then raise exception 'Suggestion ignored connection or request preference'; end if;
  perform public.set_player_block(b,true);
  if public.search_player('morgan') is not null or
    public.discover_players('morgan')->'players' @> jsonb_build_array(jsonb_build_object('id',b))
    or public.player_directory()->'connections' <> '[]'::jsonb then raise exception 'Block was bypassed'; end if;
  reset role;
  if exists (select from whosin_private.player_favorites where owner_id = a) then raise exception 'Favorite survived a block'; end if;
end
$$;
rollback;
\echo 'Discovery privacy, ranking, filters, pagination, suggestions and favorite authorization passed.'
