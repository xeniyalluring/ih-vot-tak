#!/bin/sh
set -eu
: "${BACKUP_FILE:?Specify BACKUP_FILE}"
: "${RESTORE_DATABASE_URL:?Specify a dedicated EMPTY staging database URL}"
: "${CONFIRM_ISOLATED_RESTORE:?Set to YES after confirming isolation}"
[ "$CONFIRM_ISOLATED_RESTORE" = YES ] || { echo 'Confirmation required' >&2; exit 2; }
[ -f "$BACKUP_FILE" ] || { echo 'Backup not found' >&2; exit 2; }
case "$RESTORE_DATABASE_URL" in *production*|*prod*) echo 'Refusing a URL containing prod' >&2;exit 2;; esac
pg_restore --list "$BACKUP_FILE" >/dev/null
# Require an empty database: no user tables in public schema.
count=$(psql "$RESTORE_DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'")
[ "$count" = 0 ] || { echo 'Target database is not empty' >&2;exit 2; }
pg_restore --exit-on-error --no-owner --no-acl --single-transaction --dbname="$RESTORE_DATABASE_URL" "$BACKUP_FILE"
psql "$RESTORE_DATABASE_URL" -X -v ON_ERROR_STOP=1 -c "SELECT count(*) AS users_count FROM users; SELECT count(*) AS claims_count FROM claims; SELECT count(*) AS ledger_count FROM ledger;"
if [ "${RUN_MFA_CHECK:-NO}" = YES ];then DATABASE_URL="$RESTORE_DATABASE_URL" node ./check-mfa-secrets.mjs;fi
printf 'PASS: archive restored into isolated database and core tables queried\n'
