-- Project only the caller's settlement flag or partial credit in cents.
create or replace function whosin_private.status(game jsonb, person text) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  with receipts as (
    select p from jsonb_array_elements(case when jsonb_typeof(game->'payments') = 'array'
       then game->'payments' else '[]'::jsonb end) p
    where p->>'memberId' = person and p->>'voidedAt' is null
  ), totals as (
    select count(*) n, bool_or(p->>'method' in ('legacy','card')) settled,
      sum(case when jsonb_typeof(p->'amountCents') = 'number' then (p->>'amountCents')::numeric else 0 end) credit
    from receipts
  ), charges as (
    select case when game->>'splitMode' = 'fixed' then game->'fixedPerPlayer' else game->'feeLocked' end fee
  )
  select case
    when person is null then '{}'
    when jsonb_typeof(game->'payments') is distinct from 'array' and game->'paid'->person = 'true'::jsonb
      then jsonb_build_object(person,true)
    when n = 0 then '{}'
    when settled or jsonb_typeof(fee) is distinct from 'number' then jsonb_build_object(person,true)
    when credit >= round(100 * fee::numeric) then jsonb_build_object(person,true)
    when credit > 0 then jsonb_build_object(person,credit)
    else '{}' end
  from totals, charges
$$;
