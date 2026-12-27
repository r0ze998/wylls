#!/usr/bin/env bash
# install.sh — one commit of WYLLS onto the server: its programs, its units, its settings (PRODUCTION-VPS-RUNBOOK.md §4-§6).
# It starts no service. Run harden.sh first.
#
#   sudo bash install.sh --commit <40 hex> --stage /root/wylls-stage --world-host world4.example --mcp-host mcp.example --tunnel-id <uuid> [--go]
#
# ONE COMMIT = ONE BUILD. The programs, the page, the units and this script are all of --commit: the build must have been made from
# exactly that commit (.github/workflows/linux-release.yml). "Nothing relevant changed since" is not accepted.
#
# In --stage DIR (you put these there; docs in README.md):
#   repo/                                      a clone of the repository, checked out at the commit; this script runs from it
#   wylls-linux-x86_64-<commit>.tar.gz + SHA256SUMS.tarball     the build
#   node-v20.<x>.<y>-linux-x64.tar.xz + SHASUMS256.txt          Node 20 from nodejs.org
#   cloudflared-linux-amd64 + cloudflared.sha256                 the tunnel's program and its published sha256
#   ruleset-hash                                                 the world's rule set hash (64 hex, public)
#
# Safe to run twice: a release that is there is checked, not rewritten; settings you filled in are kept; a unit that differs is
# replaced after a copy to /etc/wylls/backup/. Without --go it says what it would do.
set -euo pipefail
R=${WYLLS_ROOT:-}
COMMIT="" STAGE="" GO=0 HOSTS=()
stop() { echo "[install] STOP: $*" >&2; exit 1; }
say() { echo "[install] $*"; }
while [ $# -gt 0 ]; do case "$1" in
  --go) GO=1; shift ;; --dry-run) GO=0; shift ;;
  --commit|--stage|--world-host|--mcp-host|--tunnel-id) [ $# -ge 2 ] || stop "$1 needs a value"
    case "$1" in --commit) COMMIT=$2 ;; --stage) STAGE=$2 ;; *) HOSTS+=("$1" "$2") ;; esac; shift 2 ;;
  *) stop "unknown argument $1" ;; esac; done
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || stop "--commit needs the full 40 characters"
[ -d "$STAGE" ] || stop "--stage: no such directory"
[ $GO = 0 ] || [ -n "$R" ] || [ "$(id -u)" = 0 ] || stop "run it as root (sudo)"
umask 022
STAGE=$(cd "$STAGE" && pwd); REPO=$(cd "$(dirname "$0")/../../../.." && pwd)
sums() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
listed() { awk -v f="$(basename "$1")" '{n=$2; sub(/^\*/,"",n); sub(/^.*\//,"",n)} n==f{print $1; exit}' "$2"; }
match() { [ -f "$1" ] || stop "missing $1"; [ -f "$2" ] || stop "missing $2"; local want; want=$(listed "$1" "$2"); [ -n "$want" ] || stop "$(basename "$1") is not listed in $(basename "$2")"; [ "$(sums "$1" | awk '{print $1}')" = "$want" ] || stop "$(basename "$1") does not match $(basename "$2")"; say "$(basename "$1") matches its sha256"; }

# --- one commit
HEAD=$(git -C "$REPO" rev-parse HEAD) || stop "git cannot read $REPO (as root, a clone that belongs to another user is refused: chown -R root: it)"
[ "$HEAD" = "$COMMIT" ] || stop "this script is from another commit than --commit: git -C $REPO checkout $COMMIT"
[ -z "$(git -C "$REPO" status --porcelain --untracked-files=no)" ] || stop "$REPO has local changes"
TAR="$STAGE/wylls-linux-x86_64-$COMMIT.tar.gz"
[ -f "$TAR" ] || stop "no build of this commit in $STAGE (wylls-linux-x86_64-$COMMIT.tar.gz). Run linux-release.yml on it; a build of another commit is not used"
match "$TAR" "$STAGE/SHA256SUMS.tarball"
NODE_TAR=$(ls "$STAGE"/node-v20.*-linux-x64.tar.* 2>/dev/null | head -1 || true); [ -n "$NODE_TAR" ] || stop "no node-v20.*-linux-x64.tar.xz in $STAGE"
match "$NODE_TAR" "$STAGE/SHASUMS256.txt"
[ -f "$STAGE/cloudflared-linux-amd64" ] && [ -f "$STAGE/cloudflared.sha256" ] || stop "cloudflared-linux-amd64 and cloudflared.sha256 are needed in $STAGE: without them the public door cannot open"
CF_SHA=$(awk '{print $1; exit}' "$STAGE/cloudflared.sha256")

# --- a server has no Node yet: use the one just checked, from a directory of our own
WORK=$(mktemp -d "${TMPDIR:-/tmp}/wylls-install.XXXXXX"); trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/node" "$WORK/build"
tar -xf "$NODE_TAR" -C "$WORK/node" --strip-components=1
tar -xzf "$TAR" -C "$WORK/build"
NODE="$WORK/node/bin/node"; [ -x "$NODE" ] || stop "the Node archive has no bin/node"
ART=$(dirname "$(find "$WORK/build" -maxdepth 2 -name COMMIT | head -1)")
[ "$(cat "$ART/COMMIT" 2>/dev/null)" = "$COMMIT" ] || stop "the build says it was made from $(cat "$ART/COMMIT" 2>/dev/null || echo '(nothing)'), not from $COMMIT"

T="$REPO/scripts/devnet/production"
ROOT=(); [ -z "$R" ] || ROOT=(--root "$R" ${WYLLS_SYSTEMCTL:+--systemctl "$WYLLS_SYSTEMCTL"})
DRY=(); [ $GO = 1 ] || DRY=(--dry-run)
if [ -d "$R/opt/wylls/releases/$COMMIT" ]; then say "the release is there already (its sums are checked by the preflight)"
else "$NODE" "$T/vps-release.mjs" stage --commit "$COMMIT" --repo "$REPO" --artefact "$ART" --node-tarball "$NODE_TAR" --node-shasums "$STAGE/SHASUMS256.txt" \
  --cloudflared "$STAGE/cloudflared-linux-amd64" --cloudflared-sha256 "$CF_SHA" ${WYLLS_STAGE_ARGS:-} "${ROOT[@]+"${ROOT[@]}"}" "${DRY[@]+"${DRY[@]}"}"; fi
"$NODE" "$T/vps-release.mjs" install --world 4 "${ROOT[@]+"${ROOT[@]}"}" "${DRY[@]+"${DRY[@]}"}"
GOFLAG=(); [ $GO = 0 ] || GOFLAG=(--go)
"$NODE" "$T/bootstrap/world-move.mjs" settings --commit "$COMMIT" --ruleset-hash "$(tr -d '[:space:]' < "$STAGE/ruleset-hash" 2>/dev/null || true)" "${HOSTS[@]+"${HOSTS[@]}"}" "${ROOT[@]+"${ROOT[@]}"}" "${GOFLAG[@]+"${GOFLAG[@]}"}"
