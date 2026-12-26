#!/usr/bin/env bash
# world4-dryrun: rebuild the integration tree the dry run measured (LOCAL ONLY; nothing is pushed).
#
#   scripts/world4-dryrun/integrate.sh <new-worktree-dir> [branch-name]
#
# main 8ca9f376c
#   + era 2/3 V2 stack: grok/fix-wide-research-page ad077fcd6 (#530 on #514 on #512 on #507) and
#     grok/fix-fpk507-1 8b70552b2 (#535)
#   + ⑪(b) slice 5: grok/item11b-slice5 106dea709 (#560, incl. 56307e97e Season binding, Q-VPR560-1 = A)
#   + Q-BH7-1 (a) F x1.0: f-multiplier-q-bh7-1.patch (clash_model.rs / resolve.rs read of_faction_v3)
# scripts/ci/node-key-reviewed.txt conflicts on every merge; the dry run keeps main's copy (CI file only, not
# compiled). For a PR the owners re-pin it (Q-FRR4-1 (a)).
# Not included (does not exist yet): ⑥ slice 5 (0xEF CreationRecord). ②⑨⑩ coexist is measured as its own
# lane (localnet-coexist-sbf) because lib.rs refuses coexist + devnet-playable and coexist + ext.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="$1"; br="${2:-world4-dryrun-int-$(date +%Y%m%d%H%M)}"
git fetch -q origin
git worktree add -q -b "$br" "$dir" 8ca9f376c
cd "$dir"
m() { git -c user.name=world4-dryrun -c user.email=noreply@example.invalid merge -q --no-edit "$1" || {
  [ "$(git diff --name-only --diff-filter=U)" = "scripts/ci/node-key-reviewed.txt" ] || { echo "unexpected conflict" >&2; exit 1; }
  git checkout --ours -- scripts/ci/node-key-reviewed.txt; git add scripts/ci/node-key-reviewed.txt
  git -c user.name=world4-dryrun -c user.email=noreply@example.invalid commit -q --no-edit; }; }
m ad077fcd6
m 8b70552b2
m 106dea709
git apply "$here/f-multiplier-q-bh7-1.patch"
git -c user.name=world4-dryrun -c user.email=noreply@example.invalid commit -q -am "dryrun: Q-BH7-1 (a) F x1.0"
git log --oneline -5
