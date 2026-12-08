create function public.delete_group(target_group text) returns void
language plpgsql security definer set search_path = pg_catalog as $$
declare
  viewer uuid := auth.uid();
  owner_id uuid;
begin
  if viewer is null then
    raise invalid_authorization_specification using message = 'Sign in to continue.';
  end if;

  select g.created_by into owner_id
  from public.groups g
  where g.id = target_group
  for update;

  -- A request can be retried after the original deletion committed.
  if not found then return; end if;

  if owner_id <> viewer then
    raise insufficient_privilege using message = 'Only the group creator can delete this group.';
  end if;

  delete from public.groups where id = target_group;
end
$$;

revoke all on function public.delete_group(text) from public, anon;
grant execute on function public.delete_group(text) to authenticated;

notify pgrst, 'reload schema';
