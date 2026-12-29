#!/usr/bin/env bash
# Nightly MongoDB backup script with 14-day retention
# Schedule via crontab: 0 4 * * * /var/www/sadda-adda/deploy/backup-mongo.sh
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/sadda-adda-mongo}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [[ -z "${MONGODB_URI:-}" ]]; then
  echo "ERROR: MONGODB_URI must be set" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
OUT_FILE="$BACKUP_DIR/sadda-adda-$TIMESTAMP.archive.gz"

mongodump --uri="$MONGODB_URI" --archive="$OUT_FILE" --gzip
echo "Backup written to $OUT_FILE"

# Remove archives older than retention period
find "$BACKUP_DIR" -name "sadda-adda-*.archive.gz" -type f -mtime +"$RETENTION_DAYS" -delete
echo "Pruned backups older than $RETENTION_DAYS days"

# Recovery command (run only when restoring):
#   mongorestore --uri="$MONGODB_URI" --archive="<file.archive.gz>" --gzip --drop
