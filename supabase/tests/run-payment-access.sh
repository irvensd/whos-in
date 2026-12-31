#!/usr/bin/env bash
# Requires PostgreSQL server binaries (initdb, pg_ctl, psql), not Docker or Supabase.
set -euo pipefail
export LC_ALL=C
here=$(cd "$(dirname "$0")" && pwd)
bin=${PGBIN:-$(pg_config --bindir)}
for cmd in initdb pg_ctl psql; do
  [[ -x "$bin/$cmd" ]] || { echo "Set PGBIN to a PostgreSQL server bin directory" >&2; exit 1; }
done
[[ -f "$here/../migrations/20261203000000_payment_access.sql" ]] || {
  echo "Missing the payment-access migration; cannot test its permissions." >&2; exit 1;
}

# Short private socket path (also fits macOS's sockaddr_un). No TCP listener.
root=$(mktemp -d /tmp/whosin-pg.XXXXXXXX)
clean_env() { env -i PATH="$bin:/usr/bin:/bin" HOME="$root" LC_ALL=C TZ=UTC "$@"; }
cleanup() {
  if [[ -f "$root/data/postmaster.pid" ]]; then
    clean_env "$bin/pg_ctl" -D "$root/data" -m immediate -w stop >/dev/null || {
      echo "Could not stop test server; keeping $root for inspection." >&2; return 1;
    }
  fi
  rm -rf -- "$root"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
clean_env "$bin/initdb" -D "$root/data" -A trust -U postgres --no-locale -E UTF8 >/dev/null
clean_env "$bin/pg_ctl" -D "$root/data" -l "$root/server.log" \
  -o "-c listen_addresses='' -c unix_socket_directories='$root' -p 5432" -w start >/dev/null
sql() {
  clean_env "$bin/psql" -X -v ON_ERROR_STOP=1 -h "$root" -p 5432 -U postgres -d postgres "$@"
}
sql -f "$here/auth-fixture.sql"
# Bash glob order under LC_ALL=C is migration filename order.
for migration in "$here"/../migrations/*.sql; do
  echo "Applying ${migration##*/}"
  sql --single-transaction -f "$migration"
done
sql -f "$here/payment-access.sql"
sql -f "$here/partial-credit.sql"
sql -f "$here/app-failures.sql"
sql -f "$here/invite-preview.sql"
sql -f "$here/player-connections.sql"
sql -f "$here/username-registration.sql"

# Two real connections race for one normalized username. Accept either winner.
sql >/dev/null <<'SQL'
insert into auth.users(id,email) values
  ('52000000-0000-0000-0000-000000000001','claim-a@example.test'),
  ('52000000-0000-0000-0000-000000000002','claim-b@example.test');
SQL

claim_username() {
  sql -v id="$1" -v handle="$2" <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'id', true);
\set VERBOSITY verbose
select public.save_player_username(:'handle');
select pg_sleep(0.3);
commit;
SQL
}

claim_username 52000000-0000-0000-0000-000000000001 '@Task01_Race' >"$root/claim-a.log" 2>&1 &
claim_a=$!
claim_username 52000000-0000-0000-0000-000000000002 'task01_race' >"$root/claim-b.log" 2>&1 &
claim_b=$!
result_a=0
result_b=0
wait "$claim_a" || result_a=$?
wait "$claim_b" || result_b=$?
if [[ "$result_a" = 0 && "$result_b" = 3 ]] && grep -q '23505' "$root/claim-b.log"; then
  :
elif [[ "$result_a" = 3 && "$result_b" = 0 ]] && grep -q '23505' "$root/claim-a.log"; then
  :
else
  cat "$root/claim-a.log" "$root/claim-b.log" >&2
  exit 1
fi
[[ "$(sql -Atc "select count(*) from public.profiles where username = 'task01_race'")" = 1 ]]
echo "Username registration, authorization, and concurrent claims passed."
sql -f "$here/player-profiles.sql"
sql -f "$here/display-name-validation.sql"
sql -f "$here/group-join-privacy.sql"
sql -f "$here/player-safety.sql"

# Use two connections so a request waits on the real advisory lock held by
# a block. Either ordering must leave the blocked pair without a relationship.
sql >/dev/null <<'SQL'
insert into auth.users(id,email) values
  ('57000000-0000-4000-8000-000000000001','race-block@example.test'),
  ('57000000-0000-4000-8000-000000000002','race-request@example.test');
update public.profiles set username = 'safety_race_' || right(id::text,1)
where id::text like '57000000-0000-4000-8000-%';
SQL

sql >"$root/block-race.log" 2>&1 <<'SQL' &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000001',true);
select public.set_player_block('57000000-0000-4000-8000-000000000002',true);
select pg_sleep(0.3);
commit;
SQL
block_race=$!
sql >"$root/request-race.log" 2>&1 <<'SQL' &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000002',true);
do $$ begin
  perform public.send_player_request('57000000-0000-4000-8000-000000000001');
exception when no_data_found then null;
end $$;
commit;
SQL
request_race=$!
wait "$block_race" || { cat "$root/block-race.log" >&2; exit 1; }
wait "$request_race" || { cat "$root/request-race.log" >&2; exit 1; }
[[ "$(sql -Atc "select count(*) from whosin_private.player_requests where sender_id = '57000000-0000-4000-8000-000000000002'")" = 0 ]]
echo "Concurrent request and block left the pair disconnected."
sql -f "$here/player-discovery.sql"

# Two authenticated sessions race to favorite and end a new accepted relationship.
sql >/dev/null <<'SQL'
insert into auth.users(id,email) values
  ('59000000-0000-4000-8000-000000000001','favorite-race-a@example.test'),
  ('59000000-0000-4000-8000-000000000002','favorite-race-b@example.test');
update public.profiles set username = 'favorite_race_' || right(id::text,1)
where id::text like '59000000-0000-4000-8000-%';
insert into whosin_private.player_requests(id,sender_id,recipient_id,accepted) values
  ('59000000-0000-4000-8000-000000000010','59000000-0000-4000-8000-000000000001','59000000-0000-4000-8000-000000000002',true);
SQL
sql >"$root/favorite-race.log" 2>&1 <<'SQL' &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','59000000-0000-4000-8000-000000000001',true);
do $$ begin
  perform public.set_player_favorite('59000000-0000-4000-8000-000000000002',true);
exception when no_data_found then null;
end $$;
select pg_sleep(0.3);
commit;
SQL
favorite_race=$!
sql >"$root/removal-race.log" 2>&1 <<'SQL' &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','59000000-0000-4000-8000-000000000002',true);
select public.end_player_connection('59000000-0000-4000-8000-000000000010', true);
commit;
SQL
removal_race=$!
wait "$favorite_race" || { cat "$root/favorite-race.log" >&2; exit 1; }
wait "$removal_race" || { cat "$root/removal-race.log" >&2; exit 1; }
[[ "$(sql -Atc "select count(*) from whosin_private.player_favorites where owner_id = '59000000-0000-4000-8000-000000000001'")" = 0 ]]
echo "Concurrent favoriting and removal left no stale favorite."
sql -f "$here/group-invitations.sql"

sql >/dev/null <<'SQL'
insert into auth.users(id,email,raw_user_meta_data) values
  ('61000000-0000-4000-8000-000000000001','host-invite-race@example.test','{"name":"Race Host"}'),
  ('61000000-0000-4000-8000-000000000002','player-invite-race@example.test','{"name":"Race Player"}');
update public.profiles set username='invite_race_' || right(id::text,1)
  where id::text like '61000000-0000-4000-8000-%';
set role authenticated;
set request.jwt.claim.sub = '61000000-0000-4000-8000-000000000002';
select public.save_player_safety('connections',true,'players','connections');
set request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
select public.create_invitable_group(
  '{"id":"g_inviterace","name":"Invitation race","code":"GRACE1","visibility":"private",
   "createdBy":"61000000-0000-4000-8000-000000000001",
   "members":[{"id":"61000000-0000-4000-8000-000000000001","name":"Race Host","role":"organizer","guest":false}],
   "sessions":[],"settings":{}}');
SQL
concurrent_invite() {
  sql -v request_key="$1" <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
select public.send_group_invitation('g_inviterace','61000000-0000-4000-8000-000000000002', :'request_key');
select pg_sleep(0.2);
commit;
SQL
}
concurrent_invite concurrent_request_a >"$root/invite-a.log" 2>&1 &
invite_a=$!
concurrent_invite concurrent_request_b >"$root/invite-b.log" 2>&1 &
invite_b=$!
wait "$invite_a" || { cat "$root/invite-a.log" >&2; exit 1; }
wait "$invite_b" || { cat "$root/invite-b.log" >&2; exit 1; }
[[ "$(sql -Atc "select count(*) from whosin_private.group_invitations where group_id = 'g_inviterace'")" = 1 ]]
invitation_id="$(sql -Atc "select id from whosin_private.group_invitations where group_id = 'g_inviterace'")"
concurrent_response() {
  sql -v invite_id="$invitation_id" -v actor="$1" -v decision="$2" <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub',:'actor',true);
select public.respond_group_invitation(:'invite_id', :'decision');
select pg_sleep(0.2);
commit;
SQL
}
concurrent_response 61000000-0000-4000-8000-000000000002 accept >"$root/invite-accept.log" 2>&1 &
invite_accept=$!
concurrent_response 61000000-0000-4000-8000-000000000001 cancel >"$root/invite-cancel.log" 2>&1 &
invite_cancel=$!
wait "$invite_accept" || { cat "$root/invite-accept.log" >&2; exit 1; }
wait "$invite_cancel" || { cat "$root/invite-cancel.log" >&2; exit 1; }
[[ "$(sql -Atc "select (i.status in ('accepted','canceled') and
  (i.status = 'accepted') = exists(select from public.group_members m where m.group_id = i.group_id and m.user_id = i.recipient_id))
  and (i.status = 'accepted') = (i.recipient_id = any(public.member_ids(g.body)))
  from whosin_private.group_invitations i join public.groups g on g.id = i.group_id where group_id = 'g_inviterace'")" = t ]]
echo "Concurrent sends and competing accept/cancel preserved invitation and membership invariants."

# Independent groups and player pairs still share a sender's daily cap.
sql >/dev/null <<'SQL'
insert into auth.users(id,email) values
  ('61000000-0000-4000-8000-000000000003','rate-a@example.test'),
  ('61000000-0000-4000-8000-000000000004','rate-b@example.test');
update public.profiles set username='invite_race_' || right(id::text,1)
  where id in ('61000000-0000-4000-8000-000000000003','61000000-0000-4000-8000-000000000004');
insert into whosin_private.group_invitations(group_id,sender_id,recipient_id,request_id,status,closed_at,expires_at)
select 'g_inviterace','61000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000002',
  'rate-fixture-' || n,'declined',now(),now()+interval '1 day' from generate_series(1,58) n;
set role authenticated;
set request.jwt.claim.sub = '61000000-0000-4000-8000-000000000003';
select public.save_player_safety('connections',true,'players','connections');
set request.jwt.claim.sub = '61000000-0000-4000-8000-000000000004';
select public.save_player_safety('connections',true,'players','connections');
set request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
select public.create_invitable_group(jsonb_build_object(
  'id','g_ratecheck' || n,'name','Rate check ' || n,'code','GRATE' || n,'visibility','private',
  'createdBy',auth.uid(),'members',jsonb_build_array(jsonb_build_object(
    'id',auth.uid(),'name','Race Host','role','organizer','guest',false)),
  'sessions','[]'::jsonb,'settings','{}'::jsonb))
from generate_series(3,4) n;
SQL
rate_limited_send() {
  sql -v group_id="g_ratecheck$1" -v recipient="61000000-0000-4000-8000-00000000000$1" <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
set local lock_timeout = '2s';
\set VERBOSITY verbose
select public.send_group_invitation(:'group_id',:'recipient','rate-concurrent');
select pg_sleep(0.2);
commit;
SQL
}
rate_limited_send 3 >"$root/rate-a.log" 2>&1 &
rate_a=$!
rate_limited_send 4 >"$root/rate-b.log" 2>&1 &
rate_b=$!
rate_status_a=0
rate_status_b=0
wait "$rate_a" || rate_status_a=$?
wait "$rate_b" || rate_status_b=$?
if [[ "$rate_status_a" = 0 && "$rate_status_b" = 3 ]] && grep -q PT429 "$root/rate-b.log"; then
  :
elif [[ "$rate_status_a" = 3 && "$rate_status_b" = 0 ]] && grep -q PT429 "$root/rate-a.log"; then
  :
else
  cat "$root/rate-a.log" "$root/rate-b.log" >&2
  exit 1
fi
[[ "$(sql -Atc "select count(*) from whosin_private.group_invitations where sender_id = '61000000-0000-4000-8000-000000000001'")" = 60 ]]
echo "Concurrent sends in different groups enforced the same sender rate cap."

sql -f "$here/venue-locations.sql"
sql -f "$here/group-deletion.sql"
sql -f "$here/group-sync.sql"
sql -f "$here/game-replies.sql"
