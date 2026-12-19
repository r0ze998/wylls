#!/usr/bin/env bash
# (mcp-devnet, owner OK r0ze 2026-12-07 18:55) The public way in to the devnet MCP server. Runbook: DEVNET-RUNBOOK.md.
#
#   run-devnet-mcp-tunnel.sh named <cloudflared config.yml> <state dir>
#       the production path: a cloudflared NAMED tunnel (stable https host on the operator's Cloudflare account; the
#       config from cloudflared-mcp.yml.example). Restarted after an exit (the host name does not change).
#   run-devnet-mcp-tunnel.sh quick <loopback port> <state dir>
#       SMOKE TESTS ONLY: a Cloudflare quick tunnel (no account; a random *.trycloudflare.com host that changes on every
#       start, forwards every path). Not restarted. The URL is written to <state dir>/quick-url and must not be announced.
#
# Both run in the foreground (use nohup) and write <state dir>/tunnel.pid (cloudflared's pid; removed on exit) and
# <state dir>/tunnel.log. Before anyone announces a URL: report it to r0ze in the inbox (owner rule 2026-12-07).
set -u
die() { printf 'run-devnet-mcp-tunnel: %s\n' "$1" >&2; exit 2; }
kind="${1:-}"; arg="${2:-}"; state="${3:-}"
[ -n "$kind" ] && [ -n "$arg" ] && [ -n "$state" ] || die "usage: run-devnet-mcp-tunnel.sh named <config.yml> <state dir> | quick <port> <state dir>"
cf="$(command -v cloudflared)" || die "cloudflared not found"
mkdir -p "$state" || die "the state dir cannot be made"
log="$state/tunnel.log"
child=""
stop() { [ -n "$child" ] && kill -TERM "$child" 2>/dev/null && wait "$child" 2>/dev/null; rm -f "$state/tunnel.pid"; exit 0; }
trap stop TERM INT HUP

case "$kind" in
  named)
    [ -f "$arg" ] || die "the config file does not exist"
    grep -q 'CHANGE-ME' "$arg" && die "the config still has CHANGE-ME values"
    grep -Eq '^[[:space:]]*-[[:space:]]*service:[[:space:]]*http_status:404' "$arg" || die "the config needs the catch-all '- service: http_status:404' as its last ingress rule"
    grep -Eq '^[[:space:]]*path:[[:space:]]*\^/public/mcp\$' "$arg" || die "the config must limit the MCP rule to path ^/public/mcp\$"
    cred="$(sed -n 's/^credentials-file:[[:space:]]*//p' "$arg" | head -1)"
    [ -n "$cred" ] && [ -f "$cred" ] || die "credentials-file is missing (cloudflared tunnel create …)"
    # its shape only (cloudflared's AccountTag/TunnelID/TunnelSecret JSON); nothing of it is printed
    python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); sys.exit(0 if all(d.get(k) for k in ("AccountTag","TunnelID","TunnelSecret")) else 1)' "$cred" 2>/dev/null \
      || die "credentials-file is not a cloudflared tunnel credential (cloudflared tunnel create … writes it)"
    "$cf" tunnel --no-autoupdate --config "$arg" ingress validate >> "$log" 2>&1 || die "cloudflared ingress validate failed (see $log)"
    backoff=10
    while true; do
      printf '%s named tunnel start\n' "$(date '+%F %T %Z')" >> "$log"
      started=$(date +%s)
      "$cf" tunnel --no-autoupdate --config "$arg" run >> "$log" 2>&1 &
      child=$!; printf '%s\n' "$child" > "$state/tunnel.pid"
      wait "$child"; rc=$?; child=""; rm -f "$state/tunnel.pid"
      printf '%s named tunnel exited rc=%s\n' "$(date '+%F %T %Z')" "$rc" >> "$log"
      # quick exits (a refused credential, no network) back off to 5 min; a run longer than 5 min resets it
      if [ $(( $(date +%s) - started )) -gt 300 ]; then backoff=10; else backoff=$(( backoff * 2 > 300 ? 300 : backoff * 2 )); fi
      sleep "$backoff" & wait $!
    done ;;
  quick)
    [[ "$arg" =~ ^[0-9]{2,5}$ ]] || die "quick: a loopback port number"
    rm -f "$state/quick-url"
    touch "$log"; from=$(( $(wc -l < "$log") + 1 ))   # only this start's lines: an older URL in the log is not this one
    printf '%s quick tunnel start → 127.0.0.1:%s (smoke only; do not announce)\n' "$(date '+%F %T %Z')" "$arg" >> "$log"
    "$cf" tunnel --no-autoupdate --url "http://127.0.0.1:$arg" >> "$log" 2>&1 &
    child=$!; printf '%s\n' "$child" > "$state/tunnel.pid"
    for _ in $(seq 1 60); do
      u="$(tail -n +"$from" "$log" | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1)"
      [ -n "$u" ] && { printf '%s\n' "$u" > "$state/quick-url"; break; }
      kill -0 "$child" 2>/dev/null || break   # cloudflared gave up (e.g. trycloudflare answered 429): no URL
      sleep 1
    done
    wait "$child"; rc=$?; child=""; rm -f "$state/tunnel.pid"
    printf '%s quick tunnel exited rc=%s\n' "$(date '+%F %T %Z')" "$rc" >> "$log" ;;
  *) die "the first argument is named or quick" ;;
esac
