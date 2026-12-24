#!/bin/bash
# Lists the backups, or brings one back:  sudo bash restore.sh NAME
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Run it like this: sudo bash restore.sh"; exit 1; }
NAME=baithak
BACKUPS="${ENCLAVE_BACKUPS:-$(dirname "$PWD")/enclave-backups}"

if [ $# = 0 ]; then
  echo "Backups in $BACKUPS:"
  found=
  for b in "$BACKUPS"/*/; do
    [ -f "$b/baithak.db" ] || continue
    found=1
    echo "  $(basename "$b")   $(du -sh "$b" | cut -f1)"
  done
  [ -n "$found" ] || echo "  none yet"
  echo "To bring one back: sudo bash $(basename "$PWD")/restore.sh NAME"
  exit 0
fi

from="$BACKUPS/$(basename "$1")"
[ -f "$from/baithak.db" ] || { echo "There is no backup called $1."; exit 1; }
docker container inspect "$NAME" >/dev/null 2>&1 || { echo "Enclave is not installed. Run update.sh first."; exit 1; }

saved="$BACKUPS/$(date +%Y-%m-%d_%H%M%S)_before-restore"
echo "1/2 Saving how things are now to $saved"
docker stop "$NAME" >/dev/null
trap 'docker start "$NAME" >/dev/null' EXIT
(umask 077; mkdir "$saved")
docker cp -q "$NAME:/data/." "$saved/"

echo "2/2 Bringing back $(basename "$from")"
# Everything is copied first and swapped in at the end. Leftover -wal files must go, they belong to the other database.
docker run --rm --user 0 --network none -v "$NAME:/data" -v "$from:/from:ro" "$NAME" sh -ec '
  rm -rf /data/.incoming; mkdir /data/.incoming
  cp -r /from/. /data/.incoming/; mkdir -p /data/.incoming/files
  chown -R node:node /data/.incoming
  rm -rf /data/baithak.db* /data/files
  mv /data/.incoming/* /data/; rmdir /data/.incoming'
trap - EXIT
docker start "$NAME" >/dev/null
for _ in $(seq 20); do
  if docker exec "$NAME" wget -q -O /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
    echo "Done. Enclave is running with the backup."
    exit 0
  fi
  sleep 1
done
echo "Something is wrong, the server is not responding. Check these lines:"
docker logs --tail 20 "$NAME"
exit 1
