#!/usr/bin/env bash
# Applies this app's migrations to the shared Supabase database (loatech-apps).
#
# Several Loatech apps share one database, one schema each. `supabase db push` keeps a single migration
# history per database, so two repos pushing to it would block each other. This script keeps this app's
# history in <app>_private.schema_migrations instead, and only ever runs this repo's files.
#
#   scripts/db-migrate.sh            apply pending migrations
#   scripts/db-migrate.sh --dry-run  list pending migrations, change nothing
#   scripts/db-migrate.sh --status   list applied and pending migrations
#   scripts/db-migrate.sh --baseline <version>
#                                    mark every migration up to <version> as applied without running it
#                                    (only for migrations that were applied before this script existed)
#
# Connection: DATABASE_URL in .env.db (git-ignored). Use the session pooler URL from the Supabase
# dashboard (Connect > Session pooler). Local stack: postgresql://postgres:postgres@127.0.0.1:<db port>/postgres
#
# Local development still uses `supabase start` / `supabase db reset` in this repo: the local stack is
# this app's alone, so the CLI history is fine there.
set -euo pipefail

APP="cartograph"
HISTORY="${APP}_private.schema_migrations"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/supabase/migrations"

if [[ -z "${DATABASE_URL:-}" && -f "$ROOT/.env.db" ]]; then
  # shellcheck disable=SC1091
  set -a; source "$ROOT/.env.db"; set +a
fi
: "${DATABASE_URL:?Set DATABASE_URL (or create .env.db). See the header of this script.}"

mode="apply"; baseline=""
case "${1:-}" in
  --dry-run) mode="dry" ;;
  --status) mode="status" ;;
  --baseline) mode="baseline"; baseline="${2:?--baseline needs a version}" ;;
  "") ;;
  *) echo "Unknown option: $1" >&2; exit 2 ;;
esac

psql_q() { PGOPTIONS="-c client_min_messages=warning" psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -Atq "$@"; }

psql_q -c "create schema if not exists ${APP}_private;
  revoke all on schema ${APP}_private from public, anon, authenticated;
  create table if not exists $HISTORY (
    version text primary key,
    name text not null,
    applied_at timestamptz not null default now()
  );
  revoke all on table $HISTORY from public, anon, authenticated;"

applied="$(psql_q -c "select version from $HISTORY order by version")"
pending=0
for file in "$DIR"/*.sql; do
  name="$(basename "$file" .sql)"
  version="${name%%_*}"
  if grep -qx "$version" <<<"$applied"; then
    [[ "$mode" == "status" ]] && echo "applied  $name"
    continue
  fi
  pending=$((pending + 1))
  case "$mode" in
    status|dry) echo "pending  $name" ;;
    baseline)
      if [[ "$version" > "$baseline" ]]; then continue; fi
      psql_q -c "insert into $HISTORY (version, name) values ('$version', '$name')"
      echo "marked   $name" ;;
    apply)
      echo "applying $name"
      # One transaction: the migration and its history row land together or not at all.
      PGOPTIONS="-c client_min_messages=warning" psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -q --single-transaction \
        -f "$file" \
        -c "insert into $HISTORY (version, name) values ('$version', '$name')"
      ;;
  esac
done
[[ $pending -eq 0 && "$mode" != "status" ]] && echo "Up to date."
exit 0
