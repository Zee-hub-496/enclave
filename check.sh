#!/bin/bash
# Enclave does not open for someone? This looks for the reason. It only reads, it changes nothing.
#   sudo bash enclave/check.sh
NAME=baithak
good() { echo "  OK       $1"; }
bad() { echo "  PROBLEM  $1"; echo "           -> $2"; problems=$((problems + 1)); }
problems=0
timed() { curl -s -o /dev/null -m 15 -w '%{http_code} %{time_total}' "$@" 2>/dev/null || true; }

echo "1. The app"
state=$(docker inspect -f '{{.State.Status}}' "$NAME" 2>/dev/null || echo missing)
if [ "$state" = running ]; then
  good "Running since $(docker inspect -f '{{.State.StartedAt}}' "$NAME" | cut -c1-16 | tr T ' ') UTC"
  crashes=$(docker inspect -f '{{.RestartCount}}' "$NAME")
  [ "$crashes" = 0 ] || bad "It has crashed and restarted $crashes times" "Look at: sudo docker logs --tail 50 $NAME"
else
  bad "It is not running ($state)" "Run: sudo bash enclave/update.sh"
fi
read -r code time <<<"$(timed http://127.0.0.1:3000/)"
if [ "$code" = 200 ]; then good "Answers in ${time}s on this computer"; else bad "It does not answer on this computer" "Look at: sudo docker logs --tail 50 $NAME"; fi

echo "2. This computer"
free=$(df -Pm / | awk 'NR==2 {print $4}')
if [ "$free" -gt 1000 ]; then good "$((free / 1024)) GB of disk space free"; else bad "Only $free MB of disk space free" "Delete something large"; fi
slept=$(journalctl -k --since '7 days ago' 2>/dev/null | grep -c 'PM: suspend entry')
if [ "$slept" = 0 ]; then good "It has not gone to sleep in the last 7 days"; else
  bad "It went to sleep $slept times in the last 7 days. Nobody can open Enclave while it sleeps" "Run: sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target"; fi

echo "3. The home internet"
lost=$(ping -c 20 -i 0.3 -W 2 1.1.1.1 2>/dev/null | grep -oE '[0-9.]+% packet loss' | cut -d% -f1)
lost=${lost%.*}
if [ -z "$lost" ] || [ "$lost" -ge 100 ]; then bad "No connection to the internet" "Check the router"
elif [ "$lost" -ge 10 ]; then bad "$lost% of the data gets lost on the way" "Use a cable instead of Wi-Fi, or restart the router"
else good "Steady ($lost% lost)"; fi

echo "4. The public link (Tailscale Funnel)"
host=$(tailscale status --json 2>/dev/null | tr -d ' \n' | grep -oE '"Self":\{.*' | grep -oE '"DNSName":"[^"]+' | head -1 | cut -d'"' -f4)
host=${host%.}
if [ -z "$host" ]; then bad "Tailscale is not connected" "Run: sudo tailscale up"
elif ! tailscale funnel status 2>/dev/null | grep -q 'Funnel on'; then bad "Funnel is off" "Run: sudo tailscale funnel --bg 3000"
else
  good "Funnel is on: https://$host"
  # Ask a public name server, because on this computer the name leads straight home instead of through Funnel.
  ip=$(curl -s -m 10 -H 'accept: application/dns-json' "https://1.1.1.1/dns-query?name=$host&type=A" | grep -oE '"data":"[0-9.]+' | head -1 | cut -d'"' -f4)
  if [ -z "$ip" ]; then bad "The public name could not be found" "Wait ten minutes and run this again. If it stays: sudo tailscale funnel reset, then sudo tailscale funnel --bg 3000"; else
    opened=0; slowest=0
    for _ in 1 2 3 4 5 6; do
      read -r code time <<<"$(timed --resolve "$host:443:$ip" "https://$host/")"
      if [ "$code" = 200 ]; then opened=$((opened + 1)); slowest=$(printf '%s\n%s\n' "$slowest" "$time" | sort -g | tail -1); fi
      sleep 1
    done
    if [ "$opened" -lt 6 ]; then bad "It opened only $opened out of 6 times from the outside" "Restart Tailscale: sudo systemctl restart tailscaled"
    elif awk "BEGIN {exit !($slowest > 3)}"; then bad "It opens from the outside, but slowly (up to ${slowest}s)" "The home upload speed or the Tailscale relay is slow. Try again at another time of day"
    else good "Opens 6 out of 6 times from the outside, at most ${slowest}s"; fi
  fi
fi

echo
if [ "$problems" = 0 ]; then echo "Everything here is fine. If it still does not open for one person, the reason is on their side: another network (mobile data instead of Wi-Fi) will show it."
else echo "Found $problems. Start with the first one."; fi
