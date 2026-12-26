#!/bin/sh
# One-time setup of the isolated SantaOps app home and its launchd jobs. Idempotent.
# Touches nothing outside ~/SantaOps and its three com.angela.santaops* LaunchAgents.
set -eu
home="$HOME/SantaOps"; uid=$(id -u); la="$HOME/Library/LaunchAgents"
mkdir -p "$home/releases" "$home/logs" "$home/state" "$home/ops" "$home/runtime"
chmod 700 "$home" "$home/state"
# Own copy of the existing verified Node 22 runtime (no download, not shared with other apps).
if [ ! -x "$home/runtime/node/bin/node" ]; then
  [ -f "$home/host.env" ] && . "$home/host.env"
  : "${SANTAOPS_NODE_SRC:?set SANTAOPS_NODE_SRC (an existing Node 22 directory) in ~/SantaOps/host.env}"
  src=$(readlink -f "$SANTAOPS_NODE_SRC" 2>/dev/null || echo "$SANTAOPS_NODE_SRC")
  cp -R "$src" "$home/runtime/$(basename "$src")"; ln -sfn "$(basename "$src")" "$home/runtime/node"
fi
"$home/runtime/node/bin/node" -v
cp -f "$(dirname "$0")"/*.sh "$home/ops/"; chmod 700 "$home/ops/"*.sh
[ -f "$home/app.env" ] || { echo "app.env missing: install it first (mode 600)"; exit 1; }
chmod 600 "$home/app.env"
for job in santaops santaops.origin-tunnel santaops.monitor; do
  cp -f "$(dirname "$0")/com.angela.$job.plist" "$la/"
  sed -i '' "s#__HOME__#$HOME#g" "$la/com.angela.$job.plist"
  launchctl bootout "gui/$uid/com.angela.$job" 2>/dev/null || true
  launchctl bootstrap "gui/$uid" "$la/com.angela.$job.plist"
done
echo "installed"