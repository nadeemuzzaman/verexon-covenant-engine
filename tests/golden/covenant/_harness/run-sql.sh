#!/bin/bash
# Runs every golden SQL test against a fresh database built from the repo's migrations.
# Usage: run-sql.sh [repo_dir] [psql connection args...]
# Default: repo at /home/claude/nadeemuzzaman/verexon-covenant-engine, Postgres on -h /tmp -p 55432 -U postgres.
# Each test prints "GOLDEN PASS <id>" or "GOLDEN FAIL <id>: <reason>". Exit code = number of failures.
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO=${1:-/home/claude/nadeemuzzaman/verexon-covenant-engine}
PSQL=${PSQL:-"psql -h /tmp -p 55432 -U postgres"}
DB=cov_golden
fails=0
for t in "$HERE"/../COV-*/test.sql; do
  $PSQL -q -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
  $PSQL -q -v ON_ERROR_STOP=1 -d $DB -f "$HERE/supabase_shim.sql" >/dev/null 2>&1
  for m in "$REPO"/supabase/migrations/cov_00*.sql; do $PSQL -q -v ON_ERROR_STOP=1 -d $DB -f "$m" >/dev/null 2>&1 || { echo "migration failed: $m"; exit 99; }; done
  out=$($PSQL -q -d $DB -f "$t" 2>&1)
  line=$(echo "$out" | grep -oE "GOLDEN (PASS|FAIL)[^\"]*" | head -1)
  [ -z "$line" ] && line="GOLDEN ERROR $(basename $(dirname $t)): $(echo "$out" | tail -3 | tr '\n' ' ')"
  echo "$line"
  echo "$line" | grep -q "GOLDEN PASS" || fails=$((fails+1))
done
exit $fails
