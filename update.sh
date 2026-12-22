#!/bin/bash
# Baithak ko ghar ke server par lagata ya update karta hai. Accounts aur messages rehte hain.
# Messages kabhi delete na hon:  sudo MESSAGE_DAYS=0 bash update.sh
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Aise chalayein: sudo bash update.sh"; exit 1; }

echo "1/3 Naya version ban raha hai (chand minute)..."
docker build -q -t baithak . >/dev/null

if docker container inspect baithak >/dev/null 2>&1; then
  backup="$(dirname "$PWD")/baithak-backup-$(date +%Y%m%d-%H%M%S)"
  echo "2/3 Purane data ka backup: $backup"
  docker stop baithak >/dev/null
  (umask 077; mkdir "$backup")
  docker cp -q baithak:/data "$backup/" || { docker start baithak >/dev/null; echo "Backup nahi ho saka. Purana version wapas chala diya hai."; exit 1; }
  docker rm baithak >/dev/null
fi

echo "3/3 Chala rahe hain..."
docker run -d --name baithak --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -e TRUST_PROXY=1 -e MESSAGE_DAYS="${MESSAGE_DAYS:-7}" -v baithak:/data baithak >/dev/null
for _ in $(seq 20); do
  if docker exec baithak wget -q -O /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
    echo "Ho gaya. Baithak chal raha hai."
    exit 0
  fi
  sleep 1
done
echo "Masla hai, server jawab nahi de raha. Yeh lines dekhein:"
docker logs --tail 20 baithak
exit 1
