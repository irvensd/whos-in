-- Match JavaScript trim() and count Unicode code points, including emoji.
create function whosin_private.valid_display_name(raw_name text) returns text
language plpgsql immutable set search_path = pg_catalog as $$
declare
  normalized text := btrim(raw_name, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
begin
  if normalized is null or char_length(normalized) not between 1 and 60 then
    raise invalid_parameter_value using message = 'Display name must be between 1 and 60 characters.';
  end if;
  return normalized;
end
$$;

create function whosin_private.validate_signup_display_name() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  -- Auth-created legacy and administrative accounts may have no signup metadata.
  if new.raw_user_meta_data ? 'name' or new.raw_user_meta_data ? 'requested_username' then
    if jsonb_typeof(new.raw_user_meta_data->'name') is distinct from 'string' then
      raise invalid_parameter_value using message = 'Display name must be between 1 and 60 characters.';
    end if;
    new.raw_user_meta_data := jsonb_set(new.raw_user_meta_data, '{name}',
      to_jsonb(whosin_private.valid_display_name(new.raw_user_meta_data->>'name')));
  end if;
  return new;
end
$$;

create trigger validate_signup_display_name before insert on auth.users
for each row execute function whosin_private.validate_signup_display_name();

create function whosin_private.validate_profile_display_name() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if tg_op = 'UPDATE' then
    if new.name is not distinct from old.name then return new; end if;
  end if;
  new.name := whosin_private.valid_display_name(new.name);
  return new;
end
$$;

-- Runs before the profile version trigger so revision checks use the canonical name.
create trigger normalize_profile_display_name before insert or update of name on public.profiles
for each row execute function whosin_private.validate_profile_display_name();

-- Normalize before the versioned save computes the name it also writes to group rosters.
alter function public.save_player_profile(jsonb,integer) set schema whosin_private;

create function public.save_player_profile(profile_input jsonb, expected_revision integer) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if jsonb_typeof(profile_input->'name') = 'string' then
    profile_input := jsonb_set(profile_input, '{name}',
      to_jsonb(whosin_private.valid_display_name(profile_input->>'name')));
  end if;
  return whosin_private.save_player_profile(profile_input, expected_revision);
end
$$;

revoke all on function whosin_private.valid_display_name(text), whosin_private.validate_signup_display_name(),
  whosin_private.validate_profile_display_name(), whosin_private.save_player_profile(jsonb,integer)
  from public, anon, authenticated;
revoke all on function public.save_player_profile(jsonb,integer) from public, anon;
grant execute on function public.save_player_profile(jsonb,integer) to authenticated;
notify pgrst, 'reload schema';
