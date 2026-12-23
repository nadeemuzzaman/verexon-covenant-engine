#!/bin/bash
# Builds a throwaway database from the test shim and every cov_ migration, then
# runs each supabase/test/*.test.sql against it. Local test harness only.
# Usage: PSQL="psql -h /home/claude/pgtest -p 5544 -U postgres" supabase/test/run.sh
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
PSQL=${PSQL:-"psql -h /tmp -p 5432 -U postgres"}
DB=${DB:-cov_migration_test}
$PSQL -q -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
$PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f "$HERE/_supabase_shim.sql" >/dev/null 2>&1
for m in "$HERE"/../migrations/cov_00*.sql; do
  $PSQL -q -v ON_ERROR_STOP=1 -d "$DB" -f "$m" >/dev/null 2>&1 || { echo "migration failed: $m"; $PSQL -v ON_ERROR_STOP=1 -d "$DB" -f "$m" 2>&1 | grep -i error | head -3; exit 99; }
done
fails=0
for t in "$HERE"/*.test.sql; do
  echo "== $(basename "$t")"
  out=$($PSQL -At -d "$DB" -f "$t" 2>&1) || true
  echo "$out" | grep -E "^(PASS|FAIL)|passed,|ERROR" || echo "$out" | tail -5
  echo "$out" | grep -qE "^FAIL|ERROR" && fails=$((fails + 1))
done
$PSQL -q -d postgres -c "drop database if exists $DB" >/dev/null
# Golden SQL cases from the 23 Dec 2026 audit (each on a fresh database).
echo "== golden (tests/golden/covenant/*/test.sql)"
PSQL="$PSQL" bash "$HERE/../../tests/golden/covenant/_harness/run-sql.sh" "$HERE/../.." || fails=$((fails + $?))
exit $fails
