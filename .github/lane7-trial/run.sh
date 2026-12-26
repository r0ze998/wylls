#!/bin/bash
# run.sh <what> <page> <i/n>   part i of n of a list of screen checks, one after the other, silent; one RESULT line each, and what failed
#   int = interaction with its own key-free switch;  owed = checks that only add a check and had not run on main's page;  few = the older checks whose answer differed between pages, three times each;  again = those repaired since the last trial;  seen = the same names once each;  new = the 44 checks of this branch;  webkit = the same in WebKit;  320, 360 = the same with a phone of 320 x 568, 360 x 800;  low = 360 x 640, what a browser's own bars leave of such a phone;  old = the 63 that main has
set -uo pipefail
T=$GITHUB_WORKSPACE; X=$RUNNER_TEMP/trial; what=$1; page=$2; i=${3%/*}; n=${3#*/}; cd "$T/permutation-gateway/screens" || exit 9
if [ $what = probe ]; then cp $X/probe.mjs ./zz-probe.mjs; WK_PW=$PWD/package.json NODE_OPTIONS="--import=$X/wk/hook.mjs" timeout 300 node --import=../../scripts/ci/no-keys-guard.mjs zz-probe.mjs; exit 0; fi
if [ $what = probecr ]; then for f in $X/extra/*.mjs; do n=zz-$(basename "$f"); cp "$f" "./$n"; echo "== $n on $page"; NODE_OPTIONS="--import=$T/scripts/browser/mute-belt.mjs" timeout 600 node --import=../../scripts/ci/no-keys-guard.mjs "$n" < /dev/null; echo "== exit $?"; done; exit 0; fi
# (the same check on a smaller phone: a copy with only the phone's size changed)
small() { local w=$1 h=$2 f=$3; sed -e "s/390, 844/$w, $h/g" -e "s/width === 390/width === $w/g" -e "s/width: 390, height: 844/width: $w, height: $h/g" -e "s/390x844,1440x900/${w}x$h,1440x900/g" "$f" > "x$w-$f"; cmp -s "$f" "x$w-$f" && { echo "no 390 in $f"; exit 8; }; true; }
case $what in
  new|webkit) cp $X/new44.txt $X/list ;;
  old) cp $X/old63.txt $X/list ;;
  cal) echo calendar-readable.screen.mjs > $X/list ;;
  int) echo interaction.screen.mjs > $X/list; export WS07_KEYLESS=1 ;;
  owed) printf '%s\n' researchconfirm-readable.screen.mjs rulebook-readable.screen.mjs sampleclaim-readable.screen.mjs village-orders-readable.screen.mjs > $X/list ;;
  few) for k in 1 2 3; do printf '%s\n' notify-readable.screen.mjs bell-readable.screen.mjs desktop-wait-under-card.screen.mjs land-arrival.screen.mjs; done > $X/list ;;
  again) cp $X/again.txt $X/list; for f in $(sed -n 's/^x320-//p' $X/list | sort -u); do small 320 568 $f; done; for f in $(sed -n 's/^x360-//p' $X/list | sort -u); do small 360 800 $f; done; for f in $(sed -n 's/^x430-//p' $X/list | sort -u); do small 430 932 $f; done; for f in $(sed -n 's/^x412-//p' $X/list | sort -u); do small 412 915 $f; done; for f in $(sed -n 's/^x375-//p' $X/list | sort -u); do small 375 667 $f; done ;;
  seen) grep -v '^x3[26]0-' $X/again.txt | sort -u > $X/list ;;
  320|360) [ $what = 320 ] && h=568 || h=800; grep -v banners-room $X/new44.txt | while read -r f; do small $what $h "$f"; echo "x$what-$f"; done > $X/list ;;
  430|412|375) case $what in 430) h=932;; 412) h=915;; 375) h=667;; esac; grep -v banners-room $X/new44.txt | while read -r f; do small $what $h "$f"; echo "x$what-$f"; done > $X/list ;;
  low) grep -v banners-room $X/new44.txt | while read -r f; do small 360 640 "$f"; echo "x360-$f"; done > $X/list ;;
  *) exit 64 ;;
esac
awk -v n="$n" -v i="$i" 'NR % n == i % n' $X/list > $X/part; [ -s $X/part ] || { echo "empty part: refused"; exit 8; }
while read -r f; do [ -f "$f" ] || { echo "no such file: $f"; exit 8; }; done < $X/part
export FIX_B5B9_PORT=47170 WS08_FALLBACK_PORT=47171 WYLLS_MUTE_BELT_LOG=$RUNNER_TEMP/mute-belt.jsonl WK_LOG=$RUNNER_TEMP/webkit.log WK_PW=$PWD/package.json
if [ $what = webkit ]; then export NODE_OPTIONS="--import=$X/wk/hook.mjs"; else export NODE_OPTIONS="--import=$T/scripts/browser/mute-belt.mjs"; fi
bad=0
while read -r f <&3; do
  t0=$(date +%s); timeout 2400 node --import=../../scripts/ci/no-keys-guard.mjs --test --test-reporter=$X/rep.mjs "$f" < /dev/null > $X/out 2> $X/err; rc=$?
  echo "RESULT $([ $rc = 0 ] && echo ok || echo FAIL) $what $page $f $(grep -h '"totals"' $X/out | tail -1 | cut -c11-90) $(( $(date +%s) - t0 ))s"
  [ $rc = 0 ] || { bad=$((bad+1)); NODE_OPTIONS= node $X/faults.mjs $X/out "$f"; [ -s $X/out ] || tail -5 $X/err; }
done 3< $X/part
echo "PART $what $page $3: $(wc -l < $X/part) checks, $bad failed"; [ -s "$WK_LOG" ] && awk '{print $2,$3}' "$WK_LOG" | sort | uniq -c
exit 0
