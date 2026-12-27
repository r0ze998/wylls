#!/usr/bin/env bash
# judge.sh before|after OUTPUT: is the outcome the one that the cause predicts?
# before = the test's setup as it was; after = with the cure. In both a half-done fold was put in by hand first.
set -u
form=$1; f=$2; bad=0
no() { echo "NOT AS PREDICTED: $*"; bad=1; }
count() { grep -cE "$1" "$f" || true; }
for t in p4 p5 p6; do
  red=$(count "^test ${t}_[a-z0-9_]* \.\.\. FAILED$"); green=$(count "^test ${t}_[a-z0-9_]* \.\.\. ok$")
  echo "$t: red $red, green $green"
  case $form in
    before) [ "$red" = 1 ] && [ "$green" = 0 ] || no "$t should be red" ;;
    after) [ "$green" = 1 ] && [ "$red" = 0 ] || no "$t should be green" ;;
    *) no "which form?" ;;
  esac
done
cap=$(count '^ *"code": 10,$'); vwl=$(count 'no wedge is at θ = 1 bps occupancy on the Frontier \(the program refuses Capacity\)')
echo "the program's Capacity (10): $cap; the verifier's sentence: $vwl"
if [ "$form" = before ]; then
  [ "$cap" -ge 1 ] || no "p4 red for another reason than Capacity"
  [ "$vwl" -ge 6 ] || no "p5 and p6 (three requests each) red for another reason than the verifier's sentence"
fi
[ $bad = 0 ] && echo "AS PREDICTED ($form)"
exit $bad
