-- A person without an account can see the invited game, not the roster or payments.
create function public.invite_preview(invite_code text, target_id text, session_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  item public.groups%rowtype;
  game jsonb;
  normalized text := upper(regexp_replace(coalesce(invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  shown_venue text;
begin
  if normalized <> '' then
    select * into item from public.groups where code = normalized;
  elsif coalesce(target_id, '') <> '' then
    select * into item from public.groups where id = target_id and visibility = 'public';
  end if;
  if item.id is null then
    return null;
  end if;
  if coalesce(session_id, '') <> '' then
    select session into game
    from jsonb_array_elements(coalesce(item.body->'sessions', '[]'::jsonb)) session
    where session->>'id' = session_id;
    if game is null then
      return jsonb_build_object('name', item.name, 'missingGame', true);
    end if;
  else
    return jsonb_build_object('name', item.name, 'missingGame', false);
  end if;

  shown_venue := btrim(case
    when game->>'indoors' = 'true' and btrim(coalesce(item.body #>> '{settings,backupVenue}', '')) <> ''
      then item.body #>> '{settings,backupVenue}'
    else coalesce(nullif(btrim(coalesce(game->>'venue', '')), ''), nullif(btrim(coalesce(item.venue, '')), ''), '')
  end);

  return jsonb_build_object(
    'name', item.name,
    'date', coalesce(game->>'date', ''),
    'time', coalesce(game->>'time', ''),
    'venue', shown_venue,
    'canceled', game->>'canceledAt' is not null,
    'cap', coalesce((game->>'cap')::int, 0),
    'inCount', (
      select count(*)
      from jsonb_each(coalesce(game->'rsvps', '{}'::jsonb)) reply
      where reply.value = '"in"'::jsonb
    ),
    'missingGame', false
  );
end;
$$;

revoke all on function public.invite_preview(text, text, text) from public;
grant execute on function public.invite_preview(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
