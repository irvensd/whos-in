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
