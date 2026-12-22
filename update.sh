#!/bin/bash
# Installs or updates Enclave on a home server. Accounts and messages are kept.
# To keep messages forever:  sudo MESSAGE_DAYS=0 bash update.sh
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Run it like this: sudo bash update.sh"; exit 1; }
# The container and volume keep the app's first name, so existing data stays attached.
NAME=baithak

echo "1/3 Building the new version (this can take a few minutes)..."
docker build -q -t "$NAME" . >/dev/null

if docker container inspect "$NAME" >/dev/null 2>&1; then
  backup="$(dirname "$PWD")/enclave-backup-$(date +%Y%m%d-%H%M%S)"
  echo "2/3 Backing up existing data to $backup"
  docker stop "$NAME" >/dev/null
  (umask 077; mkdir "$backup")
  docker cp -q "$NAME:/data" "$backup/" || { docker start "$NAME" >/dev/null; echo "Backup failed. The old version is running again."; exit 1; }
  docker rm "$NAME" >/dev/null
fi

echo "3/3 Starting..."
docker run -d --name "$NAME" --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -e TRUST_PROXY=1 -e MESSAGE_DAYS="${MESSAGE_DAYS:-7}" -e MAX_USERS="${MAX_USERS:-2000}" \
  -e MAX_STORAGE_MB="${MAX_STORAGE_MB:-5000}" -e MAX_USER_MB="${MAX_USER_MB:-500}" -v "$NAME:/data" "$NAME" >/dev/null
for _ in $(seq 20); do
  if docker exec "$NAME" wget -q -O /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
    echo "Done. Enclave is running."
    exit 0
  fi
  sleep 1
done
echo "Something is wrong, the server is not responding. Check these lines:"
docker logs --tail 20 "$NAME"
exit 1
