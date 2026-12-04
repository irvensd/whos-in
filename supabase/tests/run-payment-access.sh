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
