#!/usr/bin/env bash
# (mcp-devnet, owner OK r0ze 2026-12-07 18:55: public MCP for DEVNET, item ③) Supervisor of the PUBLIC read-only MCP
# server (bin/wylls-mcp-public.mjs) in front of the devnet herald. Runbook: DEVNET-RUNBOOK.md.
#
#   deploy/devnet/run-devnet-mcp.sh <env file>          # foreground; run it under nohup / a launchd job
#   deploy/devnet/run-devnet-mcp.sh <env file> --check  # check the env file and exit (0 = would start)
#
# The env file is KEY=VALUE lines (deploy/devnet/devnet-mcp.env.example). It is PARSED, never sourced: only
# WYLLS_MCP_PUBLIC_* names plus WYLLS_MCP_DEVNET_STATE / WYLLS_MCP_DEVNET_NODE are accepted, nothing is executed.
#
# The owner's devnet policy is enforced here, before the server's own checks (PUBLIC-EXPOSURE.md §9/§10, owner
# 2026-12-02 + 2026-12-07):
#   - keys only (WYLLS_MCP_PUBLIC_ANONYMOUS refused), loopback bind (…_ALLOW_REMOTE_BIND / a non-loopback …_HOST refused);
#   - the world pin is required: WYLLS_MCP_PUBLIC_EXPECT_PROGRAM and WYLLS_MCP_PUBLIC_EXPECT_CLUSTER=devnet
#     (mainnet-beta / testnet are refused: the owner allows devnet only);
#   - an audit log is required (14-day retention, salted address hashes: the server's defaults on a public origin);
#   - the key file must exist with mode 0600.
# (2026-12-23, p1-mcp-world4-public, the Phase 1 pillar r0ze approved 2026-12-23 13:26: public reads without a key and
# sponsored play for World 4) Three things are accepted ONLY when the env file says so in its own words:
#   - WYLLS_MCP_DEVNET_OPEN_READS=1 (this script's own line): callers without a key may read
#     (WYLLS_MCP_PUBLIC_ANONYMOUS=1 is then accepted, and the key file becomes optional). Without it: keys only, as before.
#   - WYLLS_MCP_PUBLIC_PLAY=dry-run|on: the play tools (src/public-play.mjs: player-signed transactions forwarded to the
#     gateway's sponsored routes). Then required: the gateway's PUBLIC listener on loopback (WYLLS_MCP_PUBLIC_GATEWAY),
#     a halt file (WYLLS_MCP_PUBLIC_PLAY_HALT: touch it to pause every write without a restart), and
#     WYLLS_MCP_PUBLIC_TRUST_PROXY=1 (else every caller would count as one network at the gateway's per-network caps).
#   - WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS=1: writes without a key, only together with WYLLS_MCP_DEVNET_OPEN_READS=1.
# Without those lines the server has no write tool at all (src/public-tools.mjs: reads only). The server holds no key in any mode.
#
# Files in $WYLLS_MCP_DEVNET_STATE (default: the env file's directory): supervisor.pid, server.pid (removed on exit),
# mcp.log (the server's stderr: never a token; key ids, outcomes and counts only).
set -u
here="$(cd "$(dirname "$0")" && pwd)"
pkg="$(cd "$here/../.." && pwd)"
envf="${1:-}"
mode="${2:-run}"
die() { printf 'run-devnet-mcp: %s\n' "$1" >&2; exit 2; }
[ -n "$envf" ] && [ -f "$envf" ] || die "usage: run-devnet-mcp.sh <env file> [--check]"
case "$mode" in run|--check) ;; *) die "the second argument may only be --check" ;; esac

# --- parse (never source) -------------------------------------------------------------------------------------------
# (bash 3.2 on macOS: no associative arrays) the settings as KEY=VALUE entries; a later line of a key wins
envargs=()
lineno=0
while IFS= read -r line || [ -n "$line" ]; do
  lineno=$((lineno + 1))
  case "$line" in ''|'#'*) continue ;; esac
  [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || die "line $lineno: not KEY=VALUE"
  k="${BASH_REMATCH[1]}"; v="${BASH_REMATCH[2]}"
  case "$k" in WYLLS_MCP_PUBLIC_*|WYLLS_MCP_DEVNET_STATE|WYLLS_MCP_DEVNET_NODE|WYLLS_MCP_DEVNET_OPEN_READS) ;; *) die "line $lineno: $k is not a setting of this server" ;; esac
  [[ "$v" == *'$'* || "$v" == *'`'* ]] && die "line $lineno: $k: no \$ or backquote in values (the file is not a shell script)"
  envargs+=("$k=$v")
done < "$envf"
[ ${#envargs[@]} -gt 0 ] || die "the env file sets nothing"
get() { local e out=""; for e in "${envargs[@]}"; do case "$e" in "$1="*) out="${e#*=}" ;; esac; done; printf '%s' "$out"; }

# --- the owner's devnet policy ----------------------------------------------------------------------------------------
open="$(get WYLLS_MCP_DEVNET_OPEN_READS)"
case "$open" in ''|1) ;; *) die "WYLLS_MCP_DEVNET_OPEN_READS: 1 or absent" ;; esac
anon="$(get WYLLS_MCP_PUBLIC_ANONYMOUS)"
[ -z "$anon" ] || [ "$open" = 1 ] || die "WYLLS_MCP_PUBLIC_ANONYMOUS: access without a key is off on devnet (MCP-5) unless the file also says WYLLS_MCP_DEVNET_OPEN_READS=1 (owner 2026-12-23); remove the line or add that one"
[ -z "$(get WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND)" ] || die "WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND: the devnet server stays on loopback behind the tunnel; remove the line"
case "$(get WYLLS_MCP_PUBLIC_HOST)" in ''|127.0.0.1|localhost|::1) ;; *) die "WYLLS_MCP_PUBLIC_HOST: loopback only" ;; esac
[ -n "$(get WYLLS_MCP_PUBLIC_EXPECT_PROGRAM)" ] || die "WYLLS_MCP_PUBLIC_EXPECT_PROGRAM: required (the devnet world's program id)"
[ "$(get WYLLS_MCP_PUBLIC_EXPECT_CLUSTER)" = devnet ] || die "WYLLS_MCP_PUBLIC_EXPECT_CLUSTER: must be devnet (the owner allows devnet only)"
[ -n "$(get WYLLS_MCP_PUBLIC_HERALD)" ] || die "WYLLS_MCP_PUBLIC_HERALD: required (the devnet herald, e.g. http://127.0.0.1:41140)"
[ -n "$(get WYLLS_MCP_PUBLIC_PORT)" ] || die "WYLLS_MCP_PUBLIC_PORT: required (pick a free port; see the runbook)"
[ -n "$(get WYLLS_MCP_PUBLIC_ORIGIN)" ] || die "WYLLS_MCP_PUBLIC_ORIGIN: required (the https URL clients use; the tunnel's host)"
audit="$(get WYLLS_MCP_PUBLIC_AUDIT)"; [ -n "$audit" ] || die "WYLLS_MCP_PUBLIC_AUDIT: required on devnet (who called what; 14-day retention)"
keys="$(get WYLLS_MCP_PUBLIC_KEYS)"
if [ -z "$keys" ]; then
  [ "$open" = 1 ] && [ "$anon" = 1 ] || die "WYLLS_MCP_PUBLIC_KEYS: required (keys only on devnet, unless WYLLS_MCP_DEVNET_OPEN_READS=1 and WYLLS_MCP_PUBLIC_ANONYMOUS=1)"
else
  [ -f "$keys" ] || die "WYLLS_MCP_PUBLIC_KEYS: the key file does not exist (make it with bin/wylls-mcp-key.mjs add)"
  # GNU stat first (Linux VPS, v1-ops-prep): GNU `stat -f` is "file system status" and would print a whole report for the
  # key file before failing on '%Lp'; BSD stat (macOS) refuses -c with nothing on stdout, then -f '%Lp' answers.
  kmode="$(stat -c '%a' "$keys" 2>/dev/null || stat -f '%Lp' "$keys" 2>/dev/null)"
  [ "$kmode" = 600 ] || die "WYLLS_MCP_PUBLIC_KEYS: the key file must be mode 0600 (chmod 600)"
fi
# (p1-mcp-world4-public) the play tools: only on purpose, only beside the gateway, always with a halt file
play="$(get WYLLS_MCP_PUBLIC_PLAY)"
case "$play" in ''|off) ;;
  dry-run|on)
    case "$(get WYLLS_MCP_PUBLIC_GATEWAY)" in http://127.0.0.1:*|http://localhost:*) ;; *) die "WYLLS_MCP_PUBLIC_GATEWAY: with play, the gateway's PUBLIC listener on this machine (http://127.0.0.1:<its --public-port>)" ;; esac
    halt="$(get WYLLS_MCP_PUBLIC_PLAY_HALT)"; [ -n "$halt" ] || die "WYLLS_MCP_PUBLIC_PLAY_HALT: required with play (the file whose presence pauses every write)"
    [ "$(get WYLLS_MCP_PUBLIC_TRUST_PROXY)" = 1 ] || die "WYLLS_MCP_PUBLIC_TRUST_PROXY: must be 1 with play (behind the tunnel every caller would otherwise count as one network)"
    [ -z "$(get WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS)" ] || [ "$open" = 1 ] || die "WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS: writes without a key need WYLLS_MCP_DEVNET_OPEN_READS=1 too"
    ;;
  *) die "WYLLS_MCP_PUBLIC_PLAY: off, dry-run or on" ;;
esac
state="$(get WYLLS_MCP_DEVNET_STATE)"; [ -n "$state" ] || state="$(cd "$(dirname "$envf")" && pwd)"
mkdir -p "$state" || die "WYLLS_MCP_DEVNET_STATE: cannot be made"
node="$(get WYLLS_MCP_DEVNET_NODE)"; [ -n "$node" ] || node="$(command -v node)"
[ -x "$node" ] || die "node not found (set WYLLS_MCP_DEVNET_NODE)"
[ -d "$pkg/node_modules/@modelcontextprotocol/sdk" ] || die "npm ci has not been run in $pkg"

# the server's own settings check (no I/O, no listen)
srvargs=()
for e in "${envargs[@]}"; do case "$e" in WYLLS_MCP_PUBLIC_*) srvargs+=("$e") ;; esac; done
chk="$(env -i PATH="$PATH" HOME="$HOME" "${srvargs[@]}" "$node" --input-type=module -e "import('$pkg/bin/public-settings.mjs').then(m => { const s = m.publicSettings(process.env); console.log(s.error ?? 'ok'); })" 2>&1)"
[ "$chk" = ok ] || die "settings: $chk"
if [ "$mode" = --check ]; then printf 'run-devnet-mcp: %s is a valid devnet setting (port %s, origin %s; reads without a key: %s; play: %s)\n' "$envf" "$(get WYLLS_MCP_PUBLIC_PORT)" "$(get WYLLS_MCP_PUBLIC_ORIGIN)" "$([ "$anon" = 1 ] && printf on || printf off)" "${play:-off}"; exit 0; fi

# --- supervise ------------------------------------------------------------------------------------------------------------
log="$state/mcp.log"
printf '%s\n' "$$" > "$state/supervisor.pid"
child=""
stop() {
  [ -n "$child" ] && kill -TERM "$child" 2>/dev/null && wait "$child" 2>/dev/null
  rm -f "$state/server.pid" "$state/supervisor.pid"
  printf '%s supervisor stopped\n' "$(date '+%F %T %Z')" >> "$log"
  exit 0
}
trap stop TERM INT HUP
backoff=10
while true; do
  # one older log is kept; the server itself writes a bounded number of lines
  if [ "$(wc -c < "$log" 2>/dev/null || echo 0)" -gt 10485760 ]; then mv -f "$log" "$log.1"; fi
  printf '%s server start (port %s, origin %s)\n' "$(date '+%F %T %Z')" "$(get WYLLS_MCP_PUBLIC_PORT)" "$(get WYLLS_MCP_PUBLIC_ORIGIN)" >> "$log"
  started=$(date +%s)
  env -i PATH="$PATH" HOME="$HOME" "${srvargs[@]}" "$node" "$pkg/bin/wylls-mcp-public.mjs" >> "$log" 2>&1 &
  child=$!
  printf '%s\n' "$child" > "$state/server.pid"
  wait "$child"; rc=$?
  rm -f "$state/server.pid"; child=""
  printf '%s server exited rc=%s\n' "$(date '+%F %T %Z')" "$rc" >> "$log"
  # a run that lasted > 5 min resets the back-off; quick exits (herald down at start, another world: exit 2) back off to 5 min
  if [ $(( $(date +%s) - started )) -gt 300 ]; then backoff=10; else backoff=$(( backoff * 2 > 300 ? 300 : backoff * 2 )); fi
  sleep "$backoff" & wait $!
done
