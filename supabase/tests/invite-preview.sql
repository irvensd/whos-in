-- The group left by payment-access.sql is public and includes payment records.
set role anon;
do $$
declare result jsonb := public.invite_preview('WEEK01', '', 'game-one');
begin
  if result->>'name' is distinct from 'Permission fixtures' then
    raise exception 'invite preview missing the game name: %', result;
  end if;
  if result->>'date' is distinct from '2026-12-03' or result->>'venue' is distinct from 'Court' then
    raise exception 'invite preview missing the game: %', result;
  end if;
  if result::text ~* 'payment|member|Host|venmo' then
    raise exception 'invite preview disclosed private fields: %', result;
  end if;
  if public.invite_preview('', 'group-one', 'game-one')->>'name' is distinct from 'Permission fixtures' then
    raise exception 'public invite could not be opened';
  end if;
end $$;

set role postgres;
update public.groups
set visibility = 'private',
    body = jsonb_set(body, '{visibility}', '"private"')
where id = 'group-one';
set role anon;
do $$
begin
  if public.invite_preview('', 'group-one', 'game-one') is not null then
    raise exception 'private game was visible without its code';
  end if;
  if public.invite_preview('WEEK01', '', 'missing')->>'missingGame' is distinct from 'true' then
    raise exception 'missing game was not reported';
  end if;
end $$;
\echo Invite preview tests passed.
