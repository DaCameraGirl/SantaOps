#!/bin/sh
# Forwards the SantaOps origin (iMac 127.0.0.1:3200) into the production VM as 127.0.0.1:3120,
# where the existing cheetahcloud cloudflared reaches it. Same pattern as music (3100) and Cheetah AI (3110).
set -eu
exec /usr/bin/ssh -F "$HOME/.lima/cheetah/ssh.config" \
  -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -N -R 127.0.0.1:3120:127.0.0.1:3200 lima-cheetah