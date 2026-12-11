#!/bin/sh
# Ersetzt alle Daten durch den Inhalt eines Backups: sh scripts/restore.sh backups/DATEI.tar.gz
set -eu
[ $# -eq 1 ] && [ -f "$1" ] || { echo "Aufruf: sh scripts/restore.sh backups/DATEI.tar.gz" >&2; exit 1; }
file="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
cd "$(dirname "$0")/.."

# Erst prüfen, dann löschen
tar tzf "$file" | grep -q 'claimmap\.sqlite$' || { echo "Das ist kein gültiges Claim-Map-Backup." >&2; exit 1; }
printf 'Alle aktuellen Daten werden ersetzt. Fortfahren? [j/N] '
read -r answer
[ "$answer" = "j" ] || exit 1

docker compose stop backend
docker compose run --rm --no-deps -T backend sh -c 'find /data -mindepth 1 -delete && tar xzf - -C /data' < "$file"
docker compose start backend
echo "Wiederherstellung abgeschlossen."
