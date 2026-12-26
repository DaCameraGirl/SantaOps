#!/bin/sh
# Runs every 2 minutes (com.angela.santaops.monitor). Uses /api/healthz, which never calls Meko.
# Restarts only SantaOps' own launchd jobs after two consecutive failures. Logs one JSON line per check.
set -u
[ -f "$HOME/SantaOps/host.env" ] && . "$HOME/SantaOps/host.env"
home="$HOME/SantaOps"; uid=$(id -u); state="$home/state/monitor.fails"
log() { printf '{"ts":"%s","event":"monitor","%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$home/logs/monitor.log"; }
app=$(curl -s -m 10 -o /dev/null -w '%{http_code}' http://127.0.0.1:3200/api/healthz 2>/dev/null); app=${app:-000}
vm=$("$HOME/.local/bin/limactl" shell "${SANTAOPS_VM:?}" -- curl -s -m 10 -o /dev/null -w '%{http_code}' http://127.0.0.1:3120/api/healthz 2>/dev/null); vm=${vm:-000}
fails=$(cat "$state" 2>/dev/null || echo 0)
if [ "$app" = "200" ] && [ "$vm" = "200" ]; then echo 0 > "$state"; log "app\":$app,\"origin\":$vm,\"ok\":true"; exit 0; fi
fails=$((fails+1)); echo "$fails" > "$state"
log "app\":$app,\"origin\":$vm,\"ok\":false,\"fails\":$fails"
if [ "$fails" -ge 2 ]; then
  [ "$app" != "200" ] && launchctl kickstart -k "gui/$uid/com.angela.santaops" && log "action\":\"restart-app"
  [ "$vm" != "200" ] && launchctl kickstart -k "gui/$uid/com.angela.santaops.origin-tunnel" && log "action\":\"restart-origin-tunnel"
  echo 0 > "$state"
fi
# Keep logs bounded (about 2 MB each).
for f in "$home"/logs/*.log; do [ -f "$f" ] && [ "$(wc -c < "$f")" -gt 2000000 ] && tail -c 1000000 "$f" > "$f.tmp" && mv -f "$f.tmp" "$f"; done
exit 0