#!/usr/bin/env bash
# Menjalankan migration + smoke test pada cluster PostgreSQL sementara.
# Tidak memerlukan Docker maupun Supabase.
#
#   bash scripts/test-db.sh
#
# Env opsional: PGBIN (default /usr/lib/postgresql/17/bin), PGPORT_TEST (55432).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/17/bin}"
PORT="${PGPORT_TEST:-55432}"
TMP="$(mktemp -d)"
SOCK="$TMP/sock"
DATA="$TMP/data"

cleanup() {
  "$PGBIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

if [ ! -x "$PGBIN/initdb" ]; then
  echo "initdb tidak ditemukan di $PGBIN. Set PGBIN ke binari PostgreSQL Anda." >&2
  exit 1
fi

mkdir -p "$SOCK"
"$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $SOCK" -l "$TMP/pg.log" start >/dev/null
sleep 1
"$PGBIN/createdb" -h "$SOCK" -p "$PORT" -U postgres pk_test

run() {
  psql -h "$SOCK" -p "$PORT" -U postgres -d pk_test -q -v ON_ERROR_STOP=1 -f "$1" >"$TMP/out.log" 2>&1 || {
    echo "GAGAL: $1"
    cat "$TMP/out.log"
    exit 1
  }
}

run "$ROOT/supabase/tests/00_supabase_stub.sql"
run "$ROOT/supabase/migrations/0001_schema.sql"
run "$ROOT/supabase/migrations/0002_rls.sql"
run "$ROOT/supabase/migrations/0003_functions.sql"
run "$ROOT/supabase/migrations/0004_seed_master.sql"

echo "Migration + seed OK"
psql -h "$SOCK" -p "$PORT" -U postgres -d pk_test -v ON_ERROR_STOP=1 -f "$ROOT/supabase/tests/smoke.sql"
