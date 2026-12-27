#!/bin/bash
# stand-ins.sh : a stand-in in the place of every program of the game; the units keep everything else. (The herald and the keeper are stand-ins already, in the release itself: standin.c.)
. "$(dirname "$0")/lib.sh"
sc reset-failed 'wylls-*' || true
for u in world4-judges gateway mcp-public ai-supervisor tunnel; do
  args=$(sed -n 's/^ExecStart=[^ ]* *//p' "$R/etc/systemd/system/wylls-$u.service" | sed -E 's/^--preserve-symlinks-main (--import [^ ]+ )?[^ ]+ *//')
  as mkdir -p "$R/etc/systemd/system/wylls-$u.service.d"
  { echo '[Service]'; if [ $u = ai-supervisor ]; then echo 'ExecStartPre='; fi; echo 'ExecStart='; echo "ExecStart=/usr/bin/python3 /opt/wylls-trial/standin.py $u $args"; } | as tee "$R/etc/systemd/system/wylls-$u.service.d/trial.conf" > /dev/null
done
sc daemon-reload
at=$(now)
for u in herald world4-judges mcp-public keeper gateway ai-supervisor tunnel; do sc enable --now "wylls-$u.service" || true; sleep "${PAUSE:-3}"; done
runs 'after their start' "$ALL"
for u in $ALL; do shows "wylls-$u: what stands before its program (the check of the release's files) takes $(( ($(prop "wylls-$u.service" ActiveEnterTimestampMonotonic) - $(prop "wylls-$u.service" InactiveExitTimestampMonotonic)) / 1000 )) ms at each start"; done
sudo journalctl -u 'wylls-*' -o cat --no-pager --since "$at" | tail -60 | cut -c1-600
exit $bad
