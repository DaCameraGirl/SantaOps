#!/bin/sh
# Forwards the SantaOps origin (host 127.0.0.1:3200) into the production VM as 127.0.0.1:3120,
# where the existing cloudflared reaches it.
set -eu
# Host-specific names (VM, shared Node runtime) live in the private ~/SantaOps/host.env, not in the repository.
[ -f "$HOME/SantaOps/host.env" ] && . "$HOME/SantaOps/host.env"
: "${SANTAOPS_VM:?set SANTAOPS_VM in ~/SantaOps/host.env}"
# Own connection (not the shared Lima control master), so launchd supervises a long-lived process
# and a dropped forward is restarted. Cancel a forward a previous run may have left on the master.
# After a hard kill or network drop, the VM keeps the dead session's 3120 listener. launchd runs only one
# copy of this job, so any sshd-session still holding 3120 is stale: end exactly that process, nothing else.
"$HOME/.local/bin/limactl" shell "$SANTAOPS_VM" -- sh -c 'p=$(sudo -n ss -ltnpH "sport = :3120" | sed -n "s/.*\"sshd-session\",pid=\([0-9]*\).*/\1/p"); [ -n "$p" ] && sudo -n kill "$p" && sleep 1; true' >/dev/null 2>&1 || true
/usr/bin/ssh -F "$HOME/.lima/$SANTAOPS_VM/ssh.config" -O cancel -R 127.0.0.1:3120:127.0.0.1:3200 "lima-$SANTAOPS_VM" >/dev/null 2>&1 || true
exec /usr/bin/ssh -F "$HOME/.lima/$SANTAOPS_VM/ssh.config" \
  -o ControlMaster=no -o ControlPath=none -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -N -R 127.0.0.1:3120:127.0.0.1:3200 "lima-$SANTAOPS_VM"