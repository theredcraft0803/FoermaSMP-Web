#!/bin/sh
# Sichert Datenbank und Karten nach backups/. Das Backend wird dafür kurz angehalten.
set -eu
cd "$(dirname "$0")/.."
umask 077
mkdir -p backups
file="backups/claimmap-$(date +%Y%m%d-%H%M%S).tar.gz"

docker compose stop backend
trap 'docker compose start backend' EXIT
docker compose run --rm --no-deps -T backend tar czf - -C /data . > "$file.part"
tar tzf "$file.part" > /dev/null
mv "$file.part" "$file"
echo "Backup erstellt: $file"
