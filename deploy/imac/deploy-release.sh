#!/bin/sh
# Deploys a SantaOps release on the host without touching other services.
# Usage: sh deploy-release.sh <release.tar> <commit>     Rollback: sh deploy-release.sh --rollback
# Steps: extract to releases/<commit>-<ts> -> npm ci -> typecheck + tests (dev backend, no Meko calls)
#        -> switch symlink atomically -> restart -> health check -> automatic rollback on failure.
set -eu
home="$HOME/SantaOps"; label="com.angela.santaops"; uid=$(id -u)
PATH="$home/runtime/node/bin:/usr/bin:/bin:/usr/sbin:/sbin"; export PATH
restart() { launchctl kickstart -k "gui/$uid/$label"; }
health() {
  i=0
  while [ $i -lt 30 ]; do
    [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:3200/api/healthz || true)" = "200" ] && { echo "health: ok"; return 0; }
    i=$((i+1)); sleep 2
  done
  echo "health: no response"; return 1
}
switch() { ln -sfn "releases/$1" "$home/current.tmp" && mv -fh "$home/current.tmp" "$home/current"; }
if [ "${1:-}" = "--rollback" ]; then
  prev=$(cat "$home/releases/.previous"); switch "$prev"; restart; health; echo "rolled back to $prev"; exit 0
fi
src="$1"; commit="$2"; name="$commit-$(date +%Y%m%d-%H%M%S)"; rel="$home/releases/$name"
mkdir -p "$rel"; tar -xf "$src" -C "$rel"; cd "$rel"
cp -f "$rel"/deploy/imac/*.sh "$home/ops/" && chmod 700 "$home/ops/"*.sh
echo "== npm ci"; npm ci --no-audit --no-fund --loglevel=error
echo "== typecheck"; npx tsc --noEmit
echo "== build"; npm run build --silent
echo "== tests (dev backend)"; SANTAOPS_TEST_DIST=1 SANTAOPS_CONTEXT_BACKEND=dev SANTAOPS_LOG=silent npx vitest run 2>&1 | tail -4
echo "$commit" > "$rel/RELEASE"
[ -L "$home/current" ] && basename "$(readlink "$home/current")" > "$home/releases/.previous"
switch "$name"; restart
health || { echo "health failed - rolling back"; [ -s "$home/releases/.previous" ] && sh "$home/ops/deploy-release.sh" --rollback; exit 1; }
# Keep the five newest releases.
ls -1t "$home/releases" | grep -v '^\.' | tail -n +6 | while read -r old; do [ "$old" != "$name" ] && rm -rf "$home/releases/$old"; done
echo "deployed $name"