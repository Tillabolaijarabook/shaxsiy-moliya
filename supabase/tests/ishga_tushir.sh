#!/bin/sh
# Mahalliy sinov: toza baza → Supabase nusxasi → migratsiyalar → sinovlar
set -e
cd "$(dirname "$0")/.."
DB=moliya_test
su postgres -c "psql -q -c 'drop database if exists $DB' -c 'create database $DB'" >/dev/null 2>&1
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/00_supabase_stub.sql" >/dev/null
for f in migrations/*.sql; do su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f $f" >/dev/null; done
for f in tests/[0-9][0-9]_*.sql; do
  [ "$f" = tests/00_supabase_stub.sql ] && continue
  echo "=== $f"
  su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f $f" 2>&1
done
