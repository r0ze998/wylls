#!/usr/bin/env bash
# harden.sh — a fresh Ubuntu 24.04 x86_64 server made ready for World 4: packages, users, directories, SSH, firewall, nginx, logs
# (PRODUCTION-VPS-RUNBOOK.md §1-§3). Run it as root, after you can log in with an SSH key.
#
#   sudo bash harden.sh                                  says what it would do, changes nothing
#   sudo bash harden.sh --go                             does it
#   sudo ADMIN_SSH_CIDR=203.0.113.7/32 bash harden.sh --go    SSH from this address only
#
# Safe to run twice: each step looks first and does only what is missing. It deletes nothing; a file it changes is kept beside
# /etc/wylls/backup first. It starts no WYLLS service and opens no port but SSH.
# (Tests set WYLLS_ROOT=<directory> and put stand-ins for the system's commands first on PATH.)
set -euo pipefail
R=${WYLLS_ROOT:-}
GO=0
for a in "$@"; do case "$a" in --go) GO=1 ;; --dry-run) GO=0 ;; *) echo "harden: unknown argument $a" >&2; exit 2 ;; esac; done
HERE=$(cd "$(dirname "$0")" && pwd)
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
say() { echo "[harden] $*"; }
stop() { echo "[harden] STOP: $*" >&2; exit 1; }
run() { if [ $GO = 1 ]; then "$@"; else echo "WOULD: $*"; fi; }
# put MODE TARGET: standard input becomes the file. The same content is left alone; other content is kept in the backup first.
put() {
  local mode=$1 target=$2 new; new=$(cat; echo x); new=${new%x}
  if [ -f "$R$target" ] && [ "$(cat "$R$target"; echo x)" = "${new}x" ]; then say "$target is as it should be"; return 1; fi
  if [ $GO = 0 ]; then echo "WOULD: write $target"; return 0; fi
  if [ -f "$R$target" ]; then mkdir -p "$R/etc/wylls/backup/$STAMP"; cp -p "$R$target" "$R/etc/wylls/backup/$STAMP/"; fi
  mkdir -p "$(dirname "$R$target")"
  printf '%s' "$new" > "$R$target.new"; chmod "$mode" "$R$target.new"; mv "$R$target.new" "$R$target"; say "wrote $target"
}
[ $GO = 0 ] || [ -n "$R" ] || [ "$(id -u)" = 0 ] || stop "run it as root (sudo)"
[ $GO = 1 ] || say "nothing is changed without --go"

# --- the machine
[ -f "$R/etc/os-release" ] || stop "not a Linux server (no /etc/os-release)"
OS=$(. "$R/etc/os-release"; echo "${ID:-}-${VERSION_ID:-}")
[ "$OS" = ubuntu-24.04 ] || stop "this is $OS. The release's programs are built for Ubuntu 24.04 (they need its C library, runbook §4)"
[ "$(uname -m)" = x86_64 ] || stop "this machine is $(uname -m); the release's programs are x86_64"

# --- packages, time
MISSING=""
for p in ca-certificates curl git nginx openssl sqlite3 ufw unattended-upgrades xz-utils; do dpkg -s "$p" >/dev/null 2>&1 || MISSING="$MISSING $p"; done
# the firewall comes before nginx: Ubuntu's nginx opens port 80 to everybody as soon as it is installed
if [ -n "$MISSING" ]; then export DEBIAN_FRONTEND=noninteractive; run apt-get update -q; case "$MISSING" in *" ufw"*) run apt-get install -y -q ufw ;; esac; else say "packages are installed"; fi

# --- firewall: SSH in, nothing else. The rule for SSH comes before the firewall is switched on.
# (Ubuntu starts sshd through a socket: without this directory `sshd -t` and `sshd -T` fail while nobody is logged in)
if [ $GO = 1 ]; then mkdir -p "$R/run/sshd"; fi
SSH_PORT=$( (sshd -T 2>/dev/null || true) | awk '$1=="port"{print $2; exit}'); SSH_PORT=${SSH_PORT:-22}
run ufw default deny incoming
run ufw default allow outgoing
if [ -n "${ADMIN_SSH_CIDR:-}" ]; then
  run ufw allow from "$ADMIN_SSH_CIDR" to any port "$SSH_PORT" proto tcp
  if ufw status 2>/dev/null | grep -qE "^$SSH_PORT/tcp +ALLOW +Anywhere"; then say "NOTE: an older rule still lets everybody reach SSH. When the new one works: ufw delete allow $SSH_PORT/tcp"; fi
# (a second run without ADMIN_SSH_CIDR must not open again what the first one closed)
elif { ufw show added 2>/dev/null || true; } | awk -v p="$SSH_PORT" '/^ufw (allow|limit) / && $3!="out" && ($0 ~ ("port " p "( |$)") || $3==p || $3==(p "/tcp") || $3=="OpenSSH" || $3=="ssh"){f=1} END{exit !f}'; then say "the firewall's rules for SSH are kept as they are (ufw status shows them)"
else run ufw allow "$SSH_PORT/tcp"; say "SSH is open to every address (keys only). ADMIN_SSH_CIDR=<your address>/32 closes it"; fi
if ufw status 2>/dev/null | grep -q '^Status: active'; then say "the firewall is on"; else run ufw --force enable; fi

# shellcheck disable=SC2086
if [ -n "$MISSING" ]; then run apt-get install -y -q $MISSING; fi
run timedatectl set-ntp true

# --- users and directories
getent group wylls >/dev/null || run groupadd --system wylls
for u in herald gateway keeper goals mcp ai tunnel status backup; do
  id "wylls-$u" >/dev/null 2>&1 || run useradd --system --gid wylls --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "wylls-$u"
done
run install -d -o root -g root  -m 0755 "$R/opt/wylls" "$R/opt/wylls/releases" "$R/usr/local/lib/wylls" "$R/var/lib/wylls"
run install -d -o root -g wylls -m 0750 "$R/etc/wylls"
run install -d -o root -g root  -m 0700 "$R/etc/wylls/credentials" "$R/etc/wylls/backup"

# --- the services' ports. They lie in the range Linux takes a port from for every outgoing connection (32768-60999): without this, a
# service that restarts can find its own port in use by a connection between two other programs here, for as long as that one lasts
put 0644 /etc/sysctl.d/60-wylls-ports.conf <<'CONF' || true
# WYLLS: never hand these ports out by yourself. A program that asks for one of them still gets it.
net.ipv4.ip_local_reserved_ports = 41100-41299
CONF
run sysctl -q -p "$R/etc/sysctl.d/60-wylls-ports.conf" || say "NOTE: this machine does not let me keep 41100-41299 for the services: after a restart one of them may have to try more than once"

# --- SSH: keys only. Never without a key that somebody can log in with: that would lock everybody out.
KEYS=0
for f in "$R"/root/.ssh/authorized_keys "$R"/home/*/.ssh/authorized_keys; do if [ -s "$f" ] && ssh-keygen -l -f "$f" >/dev/null 2>&1; then KEYS=1; fi; done
if [ $KEYS = 0 ]; then say "SSH IS NOT CLOSED TO PASSWORDS: no usable authorized_keys was found. Add your key, log in with it once, run this again"
else
  NEW=0
  # sshd takes the FIRST value it reads and reads these files in order of name: cloud images ship 50-cloud-init.conf with
  # "PasswordAuthentication yes", so a file called 60-… would change nothing
  if printf '%s\n' '# WYLLS (runbook §3): keys only' 'PasswordAuthentication no' 'KbdInteractiveAuthentication no' 'PermitRootLogin prohibit-password' | put 0644 /etc/ssh/sshd_config.d/01-wylls.conf; then NEW=1; fi
  if [ $GO = 1 ]; then
    # always, not only when the file is new: `sshd -T` below reads the files, and an earlier run may have ended before the running sshd did
    if sshd -t; then systemctl try-reload-or-restart ssh
    elif [ $NEW = 1 ]; then mv "$R/etc/ssh/sshd_config.d/01-wylls.conf" "$R/etc/wylls/backup/01-wylls.conf.refused"; stop "sshd refuses the new file: it is taken out again, SSH is as before"
    else stop "sshd refuses its settings (sshd -t): mend them before you close this window"; fi
  fi
  if [ $GO = 1 ]; then [ "$(sshd -T 2>/dev/null | awk '$1=="passwordauthentication"{print $2}')" = no ] || stop "sshd still says it takes passwords: look at /etc/ssh/sshd_config and sshd_config.d"; say "SSH takes keys only (its settings read back, and reloaded)"; fi
fi

# --- nginx: its own welcome page off (it answers on every address), and room for sockets
if [ -L "$R/etc/nginx/sites-enabled/default" ] || [ -f "$R/etc/nginx/sites-enabled/default" ]; then run mkdir -p "$R/etc/wylls/backup/$STAMP"; run mv "$R/etc/nginx/sites-enabled/default" "$R/etc/wylls/backup/$STAMP/nginx-sites-enabled-default"; NGINX=1; fi
if [ -f "$R/etc/nginx/nginx.conf" ]; then
  if awk 'BEGIN{r=0} /^worker_rlimit_nofile/{r=1} {sub(/worker_connections +[0-9]+;/,"worker_connections 8192;"); a[NR]=$0} END{for(i=1;i<=NR;i++){ if(!r && a[i] ~ /^events/) print "worker_rlimit_nofile 32768;"; print a[i] }}' "$R/etc/nginx/nginx.conf" | put 0644 /etc/nginx/nginx.conf; then NGINX=1; fi
fi
if [ "${NGINX:-0}" = 1 ] && [ $GO = 1 ]; then nginx -t || stop "nginx refuses its settings; the old ones are in /etc/wylls/backup/$STAMP"; systemctl restart nginx; fi

# --- logs: the journal's size, and the one file the status view writes
P="$HERE/.."
if put 0644 /etc/systemd/journald.conf.d/wylls.conf < "$P/logrotate/journald-wylls.conf.example"; then run systemctl restart systemd-journald; fi
put 0644 /etc/logrotate.d/wylls < "$P/logrotate/wylls.example" || true

say "done. Next: install.sh"
