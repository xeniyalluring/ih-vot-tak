#!/usr/bin/env bash
set -euo pipefail
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}"
DB="${PGDATABASE:-ihvt_ci}"
TEST_DB="ihvt_restore_check"
TMP=$(mktemp -d)
trap 'dropdb --if-exists "$TEST_DB" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
psql -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE IF NOT EXISTS ci_restore_probe (id integer PRIMARY KEY, marker text NOT NULL);
INSERT INTO ci_restore_probe VALUES (1, 'IHVT_RESTORE_OK') ON CONFLICT (id) DO UPDATE SET marker=EXCLUDED.marker;
SQL
pg_dump -Fc -f "$TMP/backup.dump" "$DB"
pg_restore --list "$TMP/backup.dump" > "$TMP/archive.list"
test -s "$TMP/archive.list"
dropdb --if-exists "$TEST_DB"
createdb "$TEST_DB"
pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d "$TEST_DB" "$TMP/backup.dump"
ACTUAL=$(psql -At -d "$TEST_DB" -c 'SELECT marker FROM ci_restore_probe WHERE id=1')
test "$ACTUAL" = 'IHVT_RESTORE_OK'
COUNT=$(psql -At -d "$TEST_DB" -c 'SELECT count(*) FROM ci_restore_probe')
test "$COUNT" = '1'
echo 'PASS: backup restored and data verified'
