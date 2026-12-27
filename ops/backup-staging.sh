#!/bin/sh
set -eu
: "${DATABASE_URL:?required}"
: "${BACKUP_DIR:?required}"
umask 077
mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/ihvt_$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --dbname="$DATABASE_URL" --format=custom --file="$file"
pg_restore --list "$file" >/dev/null
sha256sum "$file" > "$file.sha256"
printf 'Archive created: %s\n' "$file"
