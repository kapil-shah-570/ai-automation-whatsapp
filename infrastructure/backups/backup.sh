#!/bin/sh
# Backs up the live database and uploaded files, and keeps the last 14 days.
# Daily at 02:30 (crontab -e):  30 2 * * * /path/to/project/infrastructure/backups/backup.sh
# Copy the files off this server too: a backup on the same disk is lost with it.
set -eu
cd "$(dirname "$0")/../.."
umask 077
DIR="${BACKUP_DIR:-$HOME/aba-backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DIR"
DC="docker compose -f docker-compose.prod.yml"
# Written under a temporary name first, so a failed backup never looks like a good one.
$DC exec -T mongo mongodump --quiet --archive --gzip --db ai_business_automation > "$DIR/.db.part"
mv "$DIR/.db.part" "$DIR/db-$STAMP.archive.gz"
$DC exec -T api tar -czf - -C /app uploads > "$DIR/.uploads.part"
mv "$DIR/.uploads.part" "$DIR/uploads-$STAMP.tar.gz"
find "$DIR" -name 'db-*.archive.gz' -mtime +14 -delete
find "$DIR" -name 'uploads-*.tar.gz' -mtime +14 -delete
echo "Backup saved in $DIR ($STAMP)"
