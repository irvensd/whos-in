insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('player-avatars','player-avatars',false,524288,array['image/jpeg']);

create policy "only the avatar service accesses player photos" on storage.objects
as restrictive for all to anon, authenticated
using (bucket_id <> 'player-avatars') with check (bucket_id <> 'player-avatars');

create table whosin_private.avatar_cleanup (
  path text primary key,
  eligible_at timestamptz not null
);
create index avatar_cleanup_eligible on whosin_private.avatar_cleanup(eligible_at);
alter table whosin_private.avatar_cleanup enable row level security;
revoke all on whosin_private.avatar_cleanup from public, anon, authenticated;

create function whosin_private.queue_avatar_cleanup() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if old.avatar_path is not null then
    insert into whosin_private.avatar_cleanup(path,eligible_at) values (old.avatar_path,now())
      on conflict (path) do update set eligible_at = excluded.eligible_at;
  end if;
  return old;
end
$$;
create trigger clean_avatar_on_account_delete before delete on public.profiles
for each row execute function whosin_private.queue_avatar_cleanup();

create function public.stage_player_avatar(viewer_id uuid, upload_path text, expected_revision integer) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not exists (select 1 from public.profiles p join auth.users u on u.id = p.id
      where p.id = viewer_id and p.player_profile_revision = expected_revision and u.email_confirmed_at is not null)
  then raise serialization_failure using message = 'Your profile changed. Reload it and try again.'; end if;
  if upload_path is null or upload_path collate "C" !~ (
    '^' || viewer_id::text || '/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.]jpg$')
  then raise invalid_parameter_value; end if;
  insert into whosin_private.avatar_cleanup(path,eligible_at) values (upload_path,now() + interval '1 hour');
end
$$;

create function public.commit_player_avatar(viewer_id uuid, upload_path text, expected_revision integer) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  previous public.profiles%rowtype;
begin
  select * into previous from public.profiles where id = viewer_id for update;
  if not found or previous.player_profile_revision is distinct from expected_revision
    or not exists (select 1 from auth.users u where u.id = viewer_id and u.email_confirmed_at is not null)
  then raise serialization_failure using message = 'Your profile changed. Reload it and try again.'; end if;
  if upload_path is not null then
    delete from whosin_private.avatar_cleanup c where c.path = upload_path and c.eligible_at > now()
      and left(c.path,length(viewer_id::text)+1) = viewer_id::text || '/';
    if not found then raise invalid_parameter_value using message = 'Upload the photo before saving it.'; end if;
  end if;
  update public.profiles set avatar_path = upload_path, updated_at = now() where id = viewer_id;
  if previous.avatar_path is not null then
    insert into whosin_private.avatar_cleanup(path,eligible_at) values (previous.avatar_path,now())
      on conflict (path) do update set eligible_at = excluded.eligible_at;
  end if;
  return whosin_private.project_player_profile(viewer_id,viewer_id);
end
$$;

create function public.authorized_player_avatar(viewer_id uuid, target_id uuid) returns text
language sql stable security definer set search_path = pg_catalog as $$
  select p.avatar_path from public.profiles p where p.id = target_id
    and (whosin_private.project_player_profile(viewer_id,target_id) ? 'details')
$$;

create function public.due_player_avatars() returns text[]
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(array_agg(path),'{}') from (
    select c.path from whosin_private.avatar_cleanup c
    where eligible_at <= now() and not exists (select 1 from public.profiles p where p.avatar_path = c.path)
    order by eligible_at limit 25
  ) due
$$;

create function public.ack_player_avatar_cleanup(deleted_paths text[]) returns void
language sql security definer set search_path = pg_catalog as $$
  delete from whosin_private.avatar_cleanup c where c.path = any(deleted_paths) and c.eligible_at <= now()
$$;

revoke all on all functions in schema whosin_private from public, anon, authenticated;
revoke all on function public.stage_player_avatar(uuid,text,integer), public.commit_player_avatar(uuid,text,integer),
  public.authorized_player_avatar(uuid,uuid), public.due_player_avatars(), public.ack_player_avatar_cleanup(text[])
  from public, anon, authenticated;
grant execute on function public.stage_player_avatar(uuid,text,integer), public.commit_player_avatar(uuid,text,integer),
  public.authorized_player_avatar(uuid,uuid), public.due_player_avatars(), public.ack_player_avatar_cleanup(text[]) to service_role;
notify pgrst, 'reload schema';
