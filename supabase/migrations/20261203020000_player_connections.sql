alter table public.profiles
  add column username text,
  add constraint profiles_username_format check (username ~ '^[abcdefghijklmnopqrstuvwxyz0123456789_]{3,24}$'),
  add constraint profiles_username_unique unique (username);

create table whosin_private.player_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create unique index player_requests_pair on whosin_private.player_requests
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id));
create index player_requests_sender on whosin_private.player_requests (sender_id);
create index player_requests_recipient on whosin_private.player_requests (recipient_id);
alter table whosin_private.player_requests enable row level security;
revoke all on whosin_private.player_requests from public, anon, authenticated;

create function public.player_directory() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'username', (select p.username from public.profiles p where p.id = auth.uid()),
    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'requestId', r.id,
        'status', case when r.accepted then 'connected'
                       when r.sender_id = auth.uid() then 'outgoing'
                       else 'incoming' end,
        'player', jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username)
      ) order by r.created_at desc, r.id)
      from whosin_private.player_requests r
      join public.profiles p on p.id = case when r.sender_id = auth.uid() then r.recipient_id else r.sender_id end
      where auth.uid() in (r.sender_id, r.recipient_id)
    ), '[]'::jsonb)
  );
$$;

create function public.search_player(username_query text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username)
  from public.profiles p
  where p.username = username_query and p.id <> auth.uid();
$$;

create function public.save_player_username(next_username text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  if next_username is null or next_username !~ '^[abcdefghijklmnopqrstuvwxyz0123456789_]{3,24}$' then
    raise exception 'Use 3–24 letters, numbers, or underscores.' using errcode = '22023';
  end if;
  update public.profiles set username = next_username where id = auth.uid();
  return public.player_directory();
exception when unique_violation then
  raise exception 'That username is already taken.' using errcode = '23505';
end;
$$;

create function public.send_player_request(target_player uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = viewer and username is not null) then
    raise exception 'Set your username before sending a request.' using errcode = '22023';
  end if;
  if target_player = viewer or not exists (select 1 from public.profiles where id = target_player and username is not null) then
    raise exception 'That player was not found.' using errcode = 'P0002';
  end if;
  insert into whosin_private.player_requests (sender_id, recipient_id)
    values (viewer, target_player)
    on conflict do nothing;
  return public.player_directory();
end;
$$;

create function public.respond_player_request(target_request uuid, accept_request boolean) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  request_accepted boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in to continue.' using errcode = '28000';
  end if;
  if accept_request is null then
    raise exception 'Choose a valid player action.' using errcode = '22023';
  end if;
  select accepted into request_accepted from whosin_private.player_requests
    where id = target_request and recipient_id = auth.uid() for update;
  if not found then
    raise exception 'That request is no longer available.' using errcode = 'P0002';
  end if;
  if not request_accepted then
    if accept_request then
      update whosin_private.player_requests set accepted = true where id = target_request;
    else
      delete from whosin_private.player_requests where id = target_request;
    end if;
  end if;
  return public.player_directory();
end;
$$;

revoke all on function public.player_directory(), public.search_player(text), public.save_player_username(text),
  public.send_player_request(uuid), public.respond_player_request(uuid, boolean) from public, anon, authenticated;
grant execute on function public.player_directory(), public.search_player(text), public.save_player_username(text),
  public.send_player_request(uuid), public.respond_player_request(uuid, boolean) to authenticated;
