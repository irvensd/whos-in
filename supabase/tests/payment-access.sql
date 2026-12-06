-- Run only through run-payment-access.sh. Autocommit intentionally models
-- separate RPC requests: a handoff must get a new updated_at.
\set host     '10000000-0000-4000-8000-000000000001'
\set player   '10000000-0000-4000-8000-000000000002'
\set delegate '10000000-0000-4000-8000-000000000003'
\set outsider '10000000-0000-4000-8000-000000000004'
insert into auth.users (id, email) values
  (:'host', 'host@example.invalid'), (:'player', 'player@example.invalid'),
  (:'delegate', 'delegate@example.invalid'), (:'outsider', 'outsider@example.invalid');
set role authenticated;
set timezone = 'UTC';
set request.jwt.claim.sub = :'host';

create function pg_temp.check_it(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAILED: %', label; end if;
end $$;

-- A "row" is the public RPC envelope, not a row selected with admin rights.
create function pg_temp.reads() returns table(api text, result jsonb) language sql as $$
  values ('visible_groups', public.visible_groups()->0),
         ('group_by_code', public.group_by_code('WEEK01')),
         ('group_for_join', public.group_for_join('group-one'))
$$;
create function pg_temp.limited(result jsonb, own_paid boolean, label text, detached boolean default false)
returns void language plpgsql as $$
declare game jsonb := result #> '{body,sessions,0}';
begin
  perform pg_temp.check_it(game->>'id' = 'game-one', label || ': missing game');
  perform pg_temp.check_it(coalesce(game->'payments', '[]') = '[]', label || ': disclosed records');
  perform pg_temp.check_it(
    (case when detached then coalesce(game->'paid', '{}') else game->'paid' end)
      = case when own_paid then jsonb_build_object(auth.uid()::text, true) else '{}'::jsonb end,
    label || ': incorrect paid status');
end $$;
create function pg_temp.full_record(result jsonb, records jsonb, label text) returns void language sql as $$
  select pg_temp.check_it(result #> '{body,sessions,0,payments}' = records
    and result #> '{body,sessions,0,feeLocked}' = '8'::jsonb, label || ': wrong ledger or fee')
$$;
create function pg_temp.save(doc jsonb, version text) returns jsonb language sql as $$
  select public.save_group(next_body => doc, expected_at => version::timestamptz)
$$;
create function pg_temp.next_doc() returns jsonb language sql as $$
  select public.group_by_code('WEEK01')
$$;

select pg_temp.check_it(current_user = 'authenticated' and auth.uid() = :'host'::uuid, 'fixture identity');
select pg_temp.check_it(not has_column_privilege(current_user,'public.groups','body','SELECT'),
  'canonical group document is not directly readable');
select pg_temp.save(jsonb_build_object(
  'id', 'group-one', 'name', 'Permission fixtures', 'code', 'WEEK01', 'visibility', 'public',
  'createdBy', :'host', 'venue', 'Court', 'settings', '{}'::jsonb,
  'members', jsonb_build_array(
    jsonb_build_object('id', :'host','name','Host','role','organizer','guest',false)),
  'sessions', '[{"id":"game-one","date":"2026-12-03","time":"19:00","venue":"Court",
    "courts":1,"cap":4,"totalCost":16,"splitMode":"even","fixedPerPlayer":0,"createdAt":1,
    "rsvps":{},"inOrder":[],"waitlistOrder":[],"payments":[]}]'::jsonb
), null);
set request.jwt.claim.sub = :'player';
select public.join_group('WEEK01');
set request.jwt.claim.sub = :'delegate';
select public.join_group('WEEK01');
set request.jwt.claim.sub = :'host';

-- The host records two payments, then voids one. Compare exact record arrays
-- to check that amount, method, recorder, and void history all survive.
select jsonb_build_array(
  jsonb_build_object('id','record-a','memberId',:'player','memberName','Player',
    'method','cash','amountCents',800,'recordedBy',:'host','recordedAt',101),
  jsonb_build_object('id','record-b','memberId',:'delegate','memberName','Delegate',
    'method','venmo','amountCents',800,'recordedBy',:'host','recordedAt',102)
) as records \gset
select pg_temp.full_record(pg_temp.save(
  jsonb_set(jsonb_set(r->'body','{sessions,0,payments}', :'records'),'{sessions,0,feeLocked}','8'),
  r->>'updated_at'), :'records', 'host record response') from pg_temp.next_doc() r;
select jsonb_set(:'records', '{1,voidedAt}', '103') as ledger \gset
select pg_temp.full_record(pg_temp.save(
  jsonb_set(r->'body','{sessions,0,payments}', :'ledger'), r->>'updated_at'),
  :'ledger', 'host void response') from pg_temp.next_doc() r;
select pg_temp.full_record(result, :'ledger', api || ': host') from pg_temp.reads();

set request.jwt.claim.sub = :'outsider';
select pg_temp.limited(public.visible_groups()->0, false, 'public summary: nonmember', true);
set request.jwt.claim.sub = :'delegate';
select pg_temp.limited(result, false, api || ': voided player') from pg_temp.reads();
set request.jwt.claim.sub = :'player';
select pg_temp.limited(result, true, api || ': paid player') from pg_temp.reads();

-- Ordinary RSVP round-trip from the player's projected document.
select pg_temp.limited(pg_temp.save(jsonb_set(jsonb_set(r->'body',
  array['sessions','0','rsvps',:'player'], '"in"'),
  '{sessions,0,inOrder}', jsonb_build_array(:'player')),
  r->>'updated_at'), true, 'RSVP response') from pg_temp.next_doc() r;

-- A denied write may be rejected or its protected fields ignored. Re-read
-- the runner's authoritative view after EACH attempt; unrelated errors fail.
create function pg_temp.restricted_edit(field text, replacement jsonb) returns void language plpgsql as $$
declare r jsonb := pg_temp.next_doc(); doc jsonb := r->'body';
begin
  if field = 'sessions' then doc := jsonb_set(doc,'{sessions}', replacement);
  else doc := jsonb_set(doc,array['sessions','0',field],replacement);
  end if;
  perform pg_temp.limited(pg_temp.save(doc,r->>'updated_at'),
    coalesce((r #> '{body,sessions,0,paid}') ? auth.uid()::text, false), field || ' response');
exception when insufficient_privilege then null;
end $$;
set request.jwt.claim.sub = :'host';
select pg_temp.full_record(r, :'ledger', 'ordinary player save'),
  pg_temp.check_it(r #>> array['body','sessions','0','rsvps',:'player'] = 'in', 'RSVP persisted')
from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'player';
select pg_temp.restricted_edit('paid', '{}');
set request.jwt.claim.sub = :'host';
select pg_temp.full_record(r, :'ledger', 'paid is protected') from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'player';
select pg_temp.limited(r,true,'own paid still true') from pg_temp.next_doc() r;
select pg_temp.restricted_edit('payments', jsonb_build_array((:'records'::jsonb)->0));
select pg_temp.restricted_edit('payments', jsonb_set(:'ledger', '{0,voidedAt}', '999'));
set request.jwt.claim.sub = :'host';
select pg_temp.full_record(r, :'ledger', 'payments are protected') from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'player';
select pg_temp.restricted_edit('feeLocked', '6');
set request.jwt.claim.sub = :'host';
select pg_temp.full_record(r, :'ledger', 'fee is protected') from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'player';
select pg_temp.restricted_edit('sessions', '[]');
set request.jwt.claim.sub = :'host';
select pg_temp.full_record(r, :'ledger', 'game with records is protected') from pg_temp.next_doc() r;

-- The handoff response itself must already use the NEW runner. A write
-- based on the previous host snapshot must report an optimistic conflict.
select pg_temp.next_doc() as before_handoff \gset
select pg_temp.limited(pg_temp.save(jsonb_set(r->'body','{settings}',
  (r#>'{body,settings}') || jsonb_build_object('delegateId', :'delegate',
    'delegateWeek', to_char(date_trunc('week', current_date), 'YYYY-MM-DD'))),
  r->>'updated_at'), false, 'handoff response') from pg_temp.next_doc() r;
create function pg_temp.stale_save(snapshot jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.save(snapshot->'body',snapshot->>'updated_at');
  raise exception 'FAILED: stale host update accepted';
exception when serialization_failure then null;
end $$;
select pg_temp.stale_save(:'before_handoff');
select pg_temp.limited(result,false,api || ': former runner') from pg_temp.reads();
select pg_temp.restricted_edit('feeLocked', '7');
select pg_temp.restricted_edit('payments', :'ledger');
create function pg_temp.check_handoff_denied(settings jsonb) returns void language plpgsql as $$
declare r jsonb := pg_temp.next_doc();
begin
  perform pg_temp.save(jsonb_set(r->'body','{settings}',settings),r->>'updated_at');
  raise exception 'FAILED: unauthorized handoff accepted';
exception when insufficient_privilege then null;
end $$;
select pg_temp.check_handoff_denied('{}');
set request.jwt.claim.sub = :'player';
select pg_temp.check_handoff_denied((r#>'{body,settings}') || jsonb_build_object('delegateId',:'player'))
  from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'delegate';
select pg_temp.full_record(result, :'ledger', api || ': current delegate') from pg_temp.reads();
select jsonb_set(:'ledger', '{0,voidedAt}', '104') as voided \gset
select pg_temp.full_record(pg_temp.save(jsonb_set(r->'body','{sessions,0,payments}', :'voided'),
  r->>'updated_at'), :'voided', 'delegate void response') from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'player';
select pg_temp.limited(result,false,api || ': after delegate void') from pg_temp.reads();

-- Record the player's new payment, then let that paid player leave. The
-- response must no longer include even their previously visible paid flag.
set request.jwt.claim.sub = :'delegate';
select :'voided'::jsonb || jsonb_build_array(jsonb_build_object(
  'id','record-c','memberId',:'player','memberName','Player','method','cash',
  'amountCents',800,'recordedBy',:'delegate','recordedAt',105)) as final_ledger \gset
select pg_temp.full_record(pg_temp.save(jsonb_set(r->'body','{sessions,0,payments}', :'final_ledger'),
  r->>'updated_at'), :'final_ledger', 'delegate record response') from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'player';
select pg_temp.limited(r,true,'own payment before departure') from pg_temp.next_doc() r;
select pg_temp.limited(pg_temp.save((r->'body') #- '{members,1}',r->>'updated_at'),
  false, 'leave response', true) from pg_temp.next_doc() r;
select pg_temp.limited(public.visible_groups()->0, false, 'public summary after departure', true);
set request.jwt.claim.sub = :'delegate';
select pg_temp.full_record(r, :'final_ledger', 'history after departure') from pg_temp.next_doc() r;

-- A legacy document uses a paid map instead of records. A member can
-- materialize the standing week without erasing someone else's old status.
select pg_temp.save(jsonb_set((r->'body') #- '{sessions,0,payments}',
  '{sessions,0,paid}', jsonb_build_object(:'host',true,:'delegate',true)),r->>'updated_at') is not null
  from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'host';
select pg_temp.limited(r,true,'own legacy status') from pg_temp.next_doc() r;
select pg_temp.limited(pg_temp.save(jsonb_set(r->'body','{sessions}',
  (r#>'{body,sessions}') || jsonb_build_array(((r#>'{body,sessions,0}') - 'paid' - 'feeLocked') ||
  '{"id":"s_20261210","date":"2026-12-10","rsvps":{},"inOrder":[],"waitlistOrder":[],"payments":[]}'::jsonb)),
  r->>'updated_at'),true,'standing week response') from pg_temp.next_doc() r;
set request.jwt.claim.sub = :'delegate';
select pg_temp.check_it(r#>'{body,sessions,0,paid}' = jsonb_build_object(:'host',true,:'delegate',true)
  and r#>'{body,sessions,1,payments}' = '[]'::jsonb,'standing week preserved legacy ledger')
  from pg_temp.next_doc() r;
\echo Payment access integration tests passed.
