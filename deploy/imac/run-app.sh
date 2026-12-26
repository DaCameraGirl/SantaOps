#!/bin/sh
# launchd entry point for com.angela.santaops. Loads the private env file and serves on loopback only.
set -eu
home="$HOME/SantaOps"
set -a
. "$home/app.env"
set +a
PATH="$home/runtime/node/bin:/usr/bin:/bin:/usr/sbin:/sbin"; export PATH
cd "$home/current"
# Compiled JavaScript (npm run build at deploy time); no runtime TypeScript loader, which deadlocked on restart.
exec "$home/runtime/node/bin/node" dist/server/local.js