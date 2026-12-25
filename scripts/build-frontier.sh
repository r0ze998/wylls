#!/usr/bin/env bash
# Reproducible SBPF v2 build of permutation-frontier (M1 contract §3.2),
# ported from build-program.sh.
#
#   scripts/build-frontier.sh [--twice] [--features trace|oracle|test-beacon|custody-preview|rights-test-beacon|nft-experimental]
#
# Plain build (the deployable artefact):
#   permutation-frontier/target/deploy/permutation_frontier.so
# It is refused (exit 3) unless
#   - the ELF header's e_flags is 2 (SBPF v2),
#   - the program's overflow panic messages are present (overflow checks on
#     for permutation-frontier, [profile.release.package.permutation-frontier]
#     in the root Cargo.toml; the rules crate stays unchecked for compute),
#   - none of the test-build markers PSF_ORACLE_BUILD, PSF_TRACE_BUILD and
#     PSF_TEST_BEACON_BUILD, nor PSF_CUSTODY_PREVIEW_BUILD (workstream 10,
#     not deployable until verified), nor PSF_LOCALNET_EXPEDITION_SBF_BUILD
#     (the isolated localnet lane, built only by
#     build-frontier-localnet-expedition-sbf.sh), nor
#     PSF_DEVNET_PLAYABLE_BUILD (the devnet build of the playable lane, built
#     only by build-frontier-devnet-playable-sbf.sh), is in the file,
#   - no R_SBF_64_RELATIVE relocation of a data section carries a non-zero
#     low word: platform-tools v1.52 writes a pointer into the middle of a
#     static object (e.g. a switch table of `&SPECS[i]`) as `(base << 32) |
#     offset`, and the loader (solana-sbpf 0.21) uses the high word only,
#     so such a pointer silently resolves to the object's start [measured,
#     W2-A notes]. Every build is checked (feature builds too).
# Feature builds are never deployable: --features trace|oracle|test-beacon|custody-preview
# builds into permutation-frontier/target/deploy-<feature>/, requires that
# feature's marker to be present (and the others absent), and prints
# "deployable no". --features rights-test-beacon (workstream 02-rights,
# option A, for its LiteSVM tests only) builds the cargo features
# rights-experimental,test-beacon into deploy-rights-test-beacon/ and
# requires both PSF_RIGHTS_EXPERIMENTAL_BUILD and PSF_TEST_BEACON_BUILD.
# --features nft-experimental (⑳ NFT resident ID; owner decision 2026-11-18
# 18:26 JST: local and devnet only, no sale) builds the devnet candidate
# into deploy-nft-experimental/ and requires PSF_NFT_EXPERIMENTAL_BUILD; it
# prints "deployable no" (the devnet dry-run's --nft-resident reads it). The
# playable localnet lane with NFT residents is built only by
# scripts/build-frontier-localnet-nft-sbf.sh (four markers).
#
# Prints file_sha256 (the .so), program_hash (the .so with trailing zero
# bytes stripped, comparable with on-chain program data), e_flags, the .so
# length, the --max-len to deploy with (round_up(1.25 × .so, 4 KiB), I-45)
# and the ProgramData length that max_len gives (45 + max_len: the figure
# L(kind) counts, §10.1).
#
# --twice builds twice into two fresh target directories and fails (exit 4)
# unless both artefacts hash the same. It puts a text placeholder where
# cargo-build-sbf would otherwise write a new program keypair, so it creates
# no key (exit 5 if the placeholder was replaced).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

twice=0
feature=""
while [ $# -gt 0 ]; do
  case "$1" in
    --twice) twice=1 ;;
    --features) shift; feature="${1:-}" ;;
    --features=*) feature="${1#--features=}" ;;
    -h|--help) sed -n '2,31p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done
case "$feature" in
  ""|trace|oracle|test-beacon|custody-preview|rights-test-beacon|nft-experimental) ;;
  # only via scripts/build-frontier-localnet-expedition-sbf.sh (it sets this)
  localnet-expedition-sbf) [ "${PSF_LOCALNET_EXPEDITION_SBF_LANE:-}" = 1 ] || { echo "localnet-expedition-sbf: use scripts/build-frontier-localnet-expedition-sbf.sh" >&2; exit 2; } ;;
  # only via scripts/build-frontier-localnet-conquest-sbf.sh (it sets this)
  localnet-conquest-sbf) [ "${PSF_LOCALNET_CONQUEST_SBF_LANE:-}" = 1 ] || { echo "localnet-conquest-sbf: use scripts/build-frontier-localnet-conquest-sbf.sh" >&2; exit 2; } ;;
  # only via scripts/build-frontier-localnet-nft-sbf.sh (it sets this)
  localnet-nft-sbf) [ "${PSF_LOCALNET_NFT_SBF_LANE:-}" = 1 ] || { echo "localnet-nft-sbf: use scripts/build-frontier-localnet-nft-sbf.sh" >&2; exit 2; } ;;
  # only via scripts/build-frontier-devnet-playable-sbf.sh (it sets this)
  devnet-playable-sbf) [ "${PSF_DEVNET_PLAYABLE_SBF_LANE:-}" = 1 ] || { echo "devnet-playable-sbf: use scripts/build-frontier-devnet-playable-sbf.sh" >&2; exit 2; } ;;
  *) echo "unknown feature: $feature (trace, oracle, test-beacon, custody-preview, rights-test-beacon or nft-experimental)" >&2; exit 2 ;;
esac

want="solana-cargo-build-sbf 3.1.9"
have="$(cargo-build-sbf --version | head -1)"
[ "$have" = "$want" ] || { echo "need $want (have $have)" >&2; exit 1; }

if [ "$feature" = localnet-expedition-sbf ] || [ "$feature" = localnet-conquest-sbf ] || [ "$feature" = localnet-nft-sbf ] || [ "$feature" = devnet-playable-sbf ]; then
  tools="$HOME/.cache/solana/v1.52/platform-tools"
  for t in "$tools/rust/bin/rustc" "$tools/llvm/bin/clang"; do
    [ -x "$t" ] || { echo "$feature: installed platform-tools missing $t; refusing (no install or download)" >&2; exit 1; }
  done
fi

manifest=permutation-frontier/Cargo.toml
out=permutation-frontier/target/deploy
[ -n "$feature" ] && out="permutation-frontier/target/deploy-$feature"

build() { # build <sbf-out-dir> [<cargo target dir>]
  local dir="$1" tgt="${2:-}"
  local args=(--manifest-path "$manifest" --tools-version v1.52 --arch v2 --sbf-out-dir "$dir")
  case "$feature" in
    "") ;;
    rights-test-beacon) args+=(--features "rights-experimental,test-beacon") ;;
    *) args+=(--features "$feature") ;;
  esac
  # The isolated localnet lane never downloads anything: installed
  # platform-tools only (checked before any build) and no network.
  case "$feature" in localnet-expedition-sbf|localnet-conquest-sbf|localnet-nft-sbf|devnet-playable-sbf) args+=(--offline --skip-tools-install) ;; esac
  # The devnet playable build keeps the release profile (opt-level 3): every smaller profile measured
  # (opt-level s/z, s for frontier-abi alone) pushes S1 instructions past their CU rows, and those rows are the
  # cu_limit the clients request on chain (reports/devnet-playable-lane.md).
  if [ -n "$tgt" ]; then
    CARGO_TARGET_DIR="$tgt" cargo-build-sbf "${args[@]}" -- --locked
  else
    cargo-build-sbf "${args[@]}" -- --locked
  fi
}

sha() { shasum -a 256 "$1" | cut -d' ' -f1; }
program_hash() { # sha256 of the file with trailing zero bytes stripped
  node -e 'const d=require("fs").readFileSync(process.argv[1]);let n=d.length;while(n&&d[n-1]===0)n--;console.log(require("crypto").createHash("sha256").update(d.subarray(0,n)).digest("hex"))' "$1"
}
e_flags() { # ELF64 little-endian: e_flags is the u32 at offset 48
  od -An -t u4 -j 48 -N 4 "$1" | tr -d ' '
}
count() { { LC_ALL=C grep -a -o -E "$1" "$2" || true; } | wc -l | tr -d ' '; }
data_relocs_with_addend() { # R_SBF_64_RELATIVE in non-text sections with a non-zero low word
  node -e '
const d=require("fs").readFileSync(process.argv[1]);
const u16=o=>d.readUInt16LE(o), u32=o=>d.readUInt32LE(o), u64=o=>Number(d.readBigUInt64LE(o));
const shoff=u64(0x28), shes=u16(0x3a), shn=u16(0x3c);
const sh=[];for(let i=0;i<shn;i++){const o=shoff+i*shes;sh.push({type:u32(o+4),flags:u64(o+8),addr:u64(o+16),off:u64(o+24),size:u64(o+32),ent:u64(o+56)});}
let bad=0;
for(const s of sh){ if(s.type!==9) continue; // SHT_REL
  for(let o=s.off;o<s.off+s.size;o+=16){ const r_off=u64(o), type=u32(o+8); if(type!==8) continue;
    const t=sh.find(x=>x.addr&&r_off>=x.addr&&r_off<x.addr+x.size); if(!t||(t.flags&4)) continue; // text: lddw pairs are fine
    if(u32(t.off+(r_off-t.addr))!==0) bad++; } }
console.log(bad);' "$1"
}

check() { # check <so>: the refusals; exit 3 on any
  local so="$1" bad=0
  local flags; flags="$(e_flags "$so")"
  if [ "$flags" != "2" ]; then echo "$so: e_flags $flags, not 2 (SBPF v2)" >&2; bad=1; fi
  local ovf; ovf="$(count 'attempt to (add|subtract|multiply) with overflow' "$so")"
  if [ "$ovf" -eq 0 ]; then
    echo "$so: built without overflow checks (no overflow panic message); see [profile.release.package.permutation-frontier]" >&2
    bad=1
  fi
  local m want_m
  for m in PSF_ORACLE_BUILD PSF_TRACE_BUILD PSF_TEST_BEACON_BUILD PSF_CUSTODY_PREVIEW_BUILD PSF_LOCALNET_EXPEDITION_SBF_BUILD PSF_LOCALNET_CONQUEST_SBF_BUILD PSF_RIGHTS_EXPERIMENTAL_BUILD PSF_NFT_EXPERIMENTAL_BUILD PSF_LOCALNET_NFT_SBF_BUILD PSF_DEVNET_PLAYABLE_BUILD PSF_LOCALNET_WIDE_DEPART_BUILD PSF_LOCALNET_COEXIST_SBF_BUILD PSF_LOCALNET_EXT_SBF_BUILD; do
    want_m=0
    case "$feature:$m" in
      oracle:PSF_ORACLE_BUILD|trace:PSF_TRACE_BUILD|test-beacon:PSF_TEST_BEACON_BUILD|custody-preview:PSF_CUSTODY_PREVIEW_BUILD|localnet-expedition-sbf:PSF_LOCALNET_EXPEDITION_SBF_BUILD|localnet-conquest-sbf:PSF_LOCALNET_EXPEDITION_SBF_BUILD|localnet-conquest-sbf:PSF_LOCALNET_CONQUEST_SBF_BUILD|rights-test-beacon:PSF_TEST_BEACON_BUILD|rights-test-beacon:PSF_RIGHTS_EXPERIMENTAL_BUILD|nft-experimental:PSF_NFT_EXPERIMENTAL_BUILD|localnet-nft-sbf:PSF_LOCALNET_EXPEDITION_SBF_BUILD|localnet-nft-sbf:PSF_LOCALNET_CONQUEST_SBF_BUILD|localnet-nft-sbf:PSF_LOCALNET_NFT_SBF_BUILD|localnet-nft-sbf:PSF_NFT_EXPERIMENTAL_BUILD|devnet-playable-sbf:PSF_DEVNET_PLAYABLE_BUILD) want_m=1 ;;
    esac
    local n; n="$(count "$m" "$so")"
    if [ "$want_m" = 1 ] && [ "$n" -eq 0 ]; then echo "$so: marker $m missing from a --features $feature build" >&2; bad=1; fi
    if [ "$want_m" = 0 ] && [ "$n" -ne 0 ]; then echo "$so: carries $m (a test build); refused" >&2; bad=1; fi
  done
  local rel; rel="$(data_relocs_with_addend "$so")"
  if [ "$rel" != "0" ]; then
    echo "$so: $rel data relocation(s) with a non-zero addend (mis-resolved by the SBPF loader); avoid static tables of interior pointers" >&2
    bad=1
  fi
  [ "$bad" = 0 ] || exit 3
  echo "$ovf"
}

so_name=permutation_frontier.so
if [ "$twice" = 1 ]; then
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/build-frontier.XXXXXX")"
  trap 'rm -rf "$tmp"' EXIT
  # cargo-build-sbf writes a fresh <name>-keypair.json into an out dir that has none (agave v3.1.9
  # cargo-build-sbf post_processing.rs). These two directories are temporary, so no key is wanted there:
  # a text placeholder keeps the build key-free, and the build fails if it was replaced.
  holder="PLACEHOLDER: not a key. Exists so cargo-build-sbf skips program-keypair generation (scripts/build-frontier.sh --twice)."
  for o in "$tmp/out1" "$tmp/out2"; do mkdir -p "$o"; printf '%s\n' "$holder" > "$o/${so_name%.so}-keypair.json"; done
  build "$tmp/out1" "$tmp/t1"
  build "$tmp/out2" "$tmp/t2"
  for o in "$tmp/out1" "$tmp/out2"; do
    [ "$(cat "$o/${so_name%.so}-keypair.json")" = "$holder" ] || { echo "$o: the keypair placeholder was replaced (a key was generated)" >&2; exit 5; }
  done
  h1="$(sha "$tmp/out1/$so_name")"; h2="$(sha "$tmp/out2/$so_name")"
  if [ "$h1" != "$h2" ]; then
    echo "not reproducible: $h1 vs $h2" >&2
    exit 4
  fi
  mkdir -p "$out"
  cp "$tmp/out1/$so_name" "$out/$so_name"
  echo "twice          $h1 (both builds)"
else
  build "$out"
fi
so="$out/$so_name"
ovf="$(check "$so")"
len="$(wc -c < "$so" | tr -d ' ')"
# --max-len = round_up(1.25 × .so, 4,096) (fees::deploy_max_len)
max_len=$(( ( (len * 5 + 3) / 4 + 4095 ) / 4096 * 4096 ))
echo "file_sha256    $(sha "$so")"
echo "program_hash   $(program_hash "$so")"
echo "e_flags        $(e_flags "$so")"
echo "overflow_panic $ovf"
echo "so_len         $len"
echo "max_len        $max_len"
echo "programdata    $(( max_len + 45 ))"
if [ "$feature" = devnet-playable-sbf ]; then
  echo "features       $feature"
  echo "deployable     devnet-only (scripts/devnet/dry-run.mjs --profile scripts/devnet/devnet-playable-profile.json)"
elif [ -n "$feature" ]; then
  echo "features       $feature"
  echo "deployable     no"
else
  echo "deployable     yes"
fi
