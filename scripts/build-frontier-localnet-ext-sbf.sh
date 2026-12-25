#!/usr/bin/env bash
# Isolated localnet SBF artefact of the land lane PLUS ⑪(b) slice 5 (feature `localnet-ext-sbf` =
# `localnet-land-sbf` + `ext-lane-experimental`: ExtWriteManifest / ExtPublish / ExtSetStatus / ExtGrant / ExtCall
# / ExtWithdraw on workstream 4's reserved band 0xE8-0xED, docs/design/extensions/item11b-plan.md §6.5).
# LOCALNET ONLY, never deployable, nothing to devnet. LiteSVM: permutation-frontier/svm-tests/tests/ext_lane.rs.
#
#   scripts/build-frontier-localnet-ext-sbf.sh
#
# The same tool pins and checks as scripts/build-frontier-localnet-land-sbf.sh (which this script leaves unchanged):
# - solana-cargo-build-sbf 3.1.9, installed platform-tools v1.52 only, --offline --skip-tools-install, --locked;
# - its own cargo target dir ($PSF_LOCALNET_EXT_TARGET_DIR, else permutation-frontier/target/localnet-ext-sbf)
#   and output dir permutation-frontier/target/deploy-localnet-ext-sbf/, so no other artefact is overwritten;
# - a text placeholder where cargo-build-sbf would write a program keypair (no key is ever written);
# - the refusals: SBPF v2 (e_flags 2), overflow checks present, the land lane's markers and
#   PSF_LOCALNET_EXT_SBF_BUILD present, every test / devnet / other-lane marker absent.
# The program runs only under program id [0x45; 32]. No deploy, key, wallet or network step exists here.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd)"
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
export CARGO_NET_OFFLINE=true
export CARGO_TARGET_DIR="${PSF_LOCALNET_EXT_TARGET_DIR:-$root/permutation-frontier/target/localnet-ext-sbf}"

want="solana-cargo-build-sbf 3.1.9"
have="$(cargo-build-sbf --version | head -1)"
[ "$have" = "$want" ] || { echo "need $want (have $have)" >&2; exit 1; }
tools="$HOME/.cache/solana/v1.52/platform-tools"
for t in "$tools/rust/bin/rustc" "$tools/llvm/bin/clang"; do
  [ -x "$t" ] || { echo "installed platform-tools missing $t; refusing (no install or download)" >&2; exit 1; }
done

out="$root/permutation-frontier/target/deploy-localnet-ext-sbf"
mkdir -p "$out"
[ -e "$out/permutation_frontier-keypair.json" ] || printf '%s\n' "PLACEHOLDER: not a key (build-frontier-localnet-ext-sbf.sh)." > "$out/permutation_frontier-keypair.json"
cargo-build-sbf --manifest-path permutation-frontier/Cargo.toml --tools-version v1.52 --arch v2 --sbf-out-dir "$out" \
  --features localnet-ext-sbf --offline --skip-tools-install -- --locked

so="$out/permutation_frontier.so"
count() { { LC_ALL=C grep -a -o -E "$1" "$2" || true; } | wc -l | tr -d ' '; }
bad=0
flags="$(od -An -t u4 -j 48 -N 4 "$so" | tr -d ' ')"
[ "$flags" = 2 ] || { echo "$so: e_flags $flags, not 2 (SBPF v2)" >&2; bad=1; }
ovf="$(count 'attempt to (add|subtract|multiply) with overflow' "$so")"
[ "$ovf" -gt 0 ] || { echo "$so: built without overflow checks" >&2; bad=1; }
for m in PSF_LOCALNET_EXPEDITION_SBF_BUILD PSF_LOCALNET_CONQUEST_SBF_BUILD PSF_LOCALNET_EXT_SBF_BUILD; do
  [ "$(count "$m" "$so")" -gt 0 ] || { echo "$so: marker $m missing" >&2; bad=1; }
done
for m in PSF_ORACLE_BUILD PSF_TRACE_BUILD PSF_TEST_BEACON_BUILD PSF_CUSTODY_PREVIEW_BUILD PSF_DEVNET_PLAYABLE_BUILD PSF_LOCALNET_COEXIST_SBF_BUILD PSF_RIGHTS_EXPERIMENTAL_BUILD PSF_NFT_EXPERIMENTAL_BUILD PSF_LOCALNET_NFT_SBF_BUILD; do
  [ "$(count "$m" "$so")" -eq 0 ] || { echo "$so: carries $m; refused" >&2; bad=1; }
done
[ "$bad" = 0 ] || exit 3
echo "artefact       $so"
echo "file_sha256    $(shasum -a 256 "$so" | cut -d' ' -f1)"
echo "so_len         $(wc -c < "$so" | tr -d ' ')"
echo "overflow_panic $ovf"
echo "ext_tags       0xE8-0xED (ExtWriteManifest, ExtPublish, ExtSetStatus, ExtGrant, ExtCall, ExtWithdraw; localnet only)"
echo "deployable     no"
