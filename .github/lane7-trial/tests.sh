#!/bin/bash
# tests.sh <i/n>   the gateway tests that need no key: an explicit list, checked not to be empty, the no-keys guard preloaded (Node 20)
set -uo pipefail
i=${1%/*}; n=${1#*/}; X=$RUNNER_TEMP/trial; cd "$GITHUB_WORKSPACE" || exit 9
grep -v '^#' scripts/ci/node-key-tests.txt | grep . | LC_ALL=C sort > $X/keylist
{ ls permutation-gateway/test/*.test.mjs | grep -vE 'nft|resident|prize|session|wallet|viewer-own-citizen|ws07|outbound-arrival-pick|boundary' | LC_ALL=C sort | LC_ALL=C comm -23 - $X/keylist; } > $X/list
[ "$(wc -l < $X/list)" -gt 700 ] || { echo "list too short: refused"; exit 8; }
awk -v n="$n" -v i="$i" 'NR % n == i % n' $X/list | sed 's#^permutation-gateway/##' > $X/part; [ -s $X/part ] || { echo "empty part: refused"; exit 8; }
cd permutation-gateway; while read -r f; do [ -f "$f" ] || { echo "no such file: $f"; exit 8; }; done < $X/part
node --import "$GITHUB_WORKSPACE/scripts/ci/no-keys-guard.mjs" --test --test-concurrency=2 --test-reporter=$X/rep.mjs $(cat $X/part) < /dev/null > $X/out 2> $X/err; rc=$?
echo "RESULT tests part $1: $(wc -l < $X/part) files, $(grep -h '"totals"' $X/out | tail -1), exit $rc"
node -e 'const fs=require("fs");for(const l of fs.readFileSync(process.argv[1],"utf8").split("\n").filter(Boolean)){const j=JSON.parse(l);if(j.fail)console.log("  FAULT "+j.file+" | "+j.fail+" | "+j.error.replace(/\s+/g," ").slice(0,900))}' $X/out
exit $rc
