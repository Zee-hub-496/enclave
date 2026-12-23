#!/bin/bash
# Installs or updates Enclave on a home server. Accounts and messages are kept.
# To keep messages forever:  sudo MESSAGE_DAYS=0 bash update.sh
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Run it like this: sudo bash update.sh"; exit 1; }
# The container and volume keep the app's first name, so existing data stays attached.
NAME=baithak
BACKUPS="$(dirname "$PWD")/enclave-backups"
# The app runs as user 1000 inside the container and writes its daily backup here.
install -d -m 700 -o 1000 -g 1000 "$BACKUPS"

# Files that older versions had and this one does not.
rm -f public/{crypto,media,motion,net,hero}.js public/style.css public/jaali.svg public/arch.svg
rm -f public/{inner,rings,room}.svg public/anek{.woff2,-license.txt} web/public/{arch,inner,rings,room}.svg web/public/anek{.woff2,-license.txt}

echo "1/3 Building the new version (this can take a few minutes)..."
docker build -q -t "$NAME" . >/dev/null

if docker container inspect "$NAME" >/dev/null 2>&1; then
  backup="$BACKUPS/$(date +%Y-%m-%d_%H%M%S)_before-update"
  echo "2/3 Backing up existing data to $backup"
  docker stop "$NAME" >/dev/null
  (umask 077; mkdir "$backup")
  docker cp -q "$NAME:/data/." "$backup/" || { docker start "$NAME" >/dev/null; echo "Backup failed. The old version is running again."; exit 1; }
  docker rm "$NAME" >/dev/null
  # Keep the three newest of these copies.
  find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d -name '*_before-*' | sort | head -n -3 | while read -r old; do rm -rf "$old"; done
fi

echo "3/3 Starting..."
docker run -d --name "$NAME" --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -e TRUST_PROXY=1 -e MESSAGE_DAYS="${MESSAGE_DAYS:-7}" -e MAX_USERS="${MAX_USERS:-2000}" \
  -e MAX_STORAGE_MB="${MAX_STORAGE_MB:-5000}" -e MAX_USER_MB="${MAX_USER_MB:-500}" -v "$NAME:/data" \
  -e BACKUP_PATH=/backup -e BACKUP_DAYS="${BACKUP_DAYS:-3}" -e TZ="$(timedatectl show -p Timezone --value 2>/dev/null || echo UTC)" \
  -v "$BACKUPS:/backup" "$NAME" >/dev/null
for _ in $(seq 20); do
  if docker exec "$NAME" wget -q -O /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
    echo "Done. Enclave is running."
    echo "Daily backups are kept in $BACKUPS"
    exit 0
  fi
  sleep 1
done
echo "Something is wrong, the server is not responding. Check these lines:"
docker logs --tail 20 "$NAME"
exit 1
