-- Bounded hourly counters. App clients cannot query the table.
create table whosin_private.app_failures (
  bucket timestamptz not null,
  category text not null,
  occurrences bigint not null default 1,
  primary key (bucket, category)
);
revoke all on whosin_private.app_failures from public, anon, authenticated;

create function public.count_app_failure(kind text) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if kind is null or kind not in ('render','sync','startup') then return; end if;
  insert into whosin_private.app_failures as f (bucket, category)
    values (date_trunc('hour',now(),'UTC'),kind)
    on conflict (bucket,category) do update set occurrences = f.occurrences + 1;
  delete from whosin_private.app_failures where bucket < now() - interval '30 days';
end $$;
revoke all on function public.count_app_failure(text) from public, anon;
grant execute on function public.count_app_failure(text) to authenticated;
