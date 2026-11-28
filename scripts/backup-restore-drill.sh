#!/usr/bin/env bash
# Restores a database dump into a brand new throwaway database, runs smoke checks and prints how long it took.
#
#   scripts/backup-restore-drill.sh path/to/backup.dump
#   scripts/backup-restore-drill.sh            # uses the newest file in ./backups
#
# Accepts pg_dump custom format (.dump, .backup, .pgdump) or plain SQL (.sql, .sql.gz).
# Connection: the normal libpq variables (PGHOST, PGPORT, PGUSER, PGPASSWORD). The user needs CREATEDB.
# KEEP=1 leaves the restored database in place so you can look around; it is named in the output.
# Never point this at the production database: it only creates and drops its own "drill_*" database.
set -euo pipefail

DUMP="${1:-}"
if [ -z "$DUMP" ]; then
  DUMP="$(ls -t backups/* 2>/dev/null | head -n 1 || true)"
fi
if [ -z "$DUMP" ] || [ ! -f "$DUMP" ]; then
  echo "No dump file. Pass one: scripts/backup-restore-drill.sh path/to/backup.dump" >&2
  exit 2
fi
for tool in psql pg_restore createdb dropdb; do
  command -v "$tool" >/dev/null || { echo "Missing $tool (install the PostgreSQL client tools)" >&2; exit 2; }
done

DB="drill_$(date +%Y%m%d_%H%M%S)"
START=$(date +%s)
cleanup() {
  if [ "${KEEP:-0}" = "1" ]; then
    echo "Kept database $DB"
  else
    dropdb --if-exists "$DB" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

echo "Dump:     $DUMP ($(du -h "$DUMP" | cut -f1))"
echo "Restoring into new database $DB ..."
createdb "$DB"

case "$DUMP" in
  *.sql.gz) gunzip -c "$DUMP" | psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null ;;
  *.sql) psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$DUMP" >/dev/null ;;
  *) pg_restore --no-owner --no-privileges --exit-on-error -d "$DB" "$DUMP" ;;
esac
RESTORED=$(date +%s)

FAILED=0
check() { # name, sql returning one value, expected condition via test(1) on the value
  local name="$1" sql="$2" op="$3" want="$4" got
  got="$(psql -At -d "$DB" -c "$sql")"
  if [ "$got" "$op" "$want" ] 2>/dev/null; then
    printf '  ok    %-44s %s\n' "$name" "$got"
  else
    printf '  FAIL  %-44s got %s, wanted %s %s\n' "$name" "$got" "$op" "$want"
    FAILED=1
  fi
}

echo "Smoke checks:"
check "core tables exist" "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('users','bag_scans','shipments','weighing_records','points_ledger','batches','factory_orders','invoices','audit_logs','_prisma_migrations')" -eq 10
check "every migration finished" "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL" -eq 0
check "no migration was rolled back" "SELECT count(*) FROM _prisma_migrations WHERE rolled_back_at IS NOT NULL" -eq 0
check "at least one admin user" "SELECT count(*) FROM users WHERE role='admin'" -ge 1
check "points ledger is append-only (trigger present)" "SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relname='points_ledger' AND NOT t.tgisinternal" -ge 1
check "no weighing without a shipment" "SELECT count(*) FROM weighing_records w LEFT JOIN shipments s ON s.id=w.\"shipmentId\" WHERE s.id IS NULL" -eq 0
check "citizen totals match the ledger" "SELECT count(*) FROM citizen_profiles p WHERE p.\"totalPoints\" <> COALESCE((SELECT sum(points) FROM points_ledger l WHERE l.\"userId\"=p.\"userId\"),0)" -eq 0

echo "Row counts:"
psql -At -d "$DB" -F ' ' -c "SELECT 'users', count(*) FROM users UNION ALL SELECT 'bag_scans', count(*) FROM bag_scans UNION ALL SELECT 'weighing_records', count(*) FROM weighing_records UNION ALL SELECT 'points_ledger', count(*) FROM points_ledger UNION ALL SELECT 'invoices', count(*) FROM invoices" | awk '{printf "  %-20s %s\n", $1, $2}'

END=$(date +%s)
echo "Restore took $((RESTORED - START))s, checks took $((END - RESTORED))s, total $((END - START))s."
if [ "$FAILED" -ne 0 ]; then
  echo "DRILL FAILED: the backup restored but some checks did not pass." >&2
  exit 1
fi
echo "DRILL PASSED"
