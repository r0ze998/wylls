#!/bin/bash
# killed.sh : killed again and again (killed.py), and what the watch says of it afterwards
. "$(dirname "$0")/lib.sh"
U=wylls-status.service; look() { sc reset-failed $U 2>/dev/null || true; sc start $U || true; }
sc reset-failed 'wylls-*' || true; for u in $ALL; do sc restart "wylls-$u.service" || true; done; sleep 5   # (from here on systemd counts from 0)
runs 'before' "$ALL"
look   # (the watch notes how often each of them was started so far)
as python3 "$T/killed.py" || bad=1
runs 'ten seconds after the last one came back' "$ALL"
says=(); for k in herald gateway keeper judges mcp residents tunnel; do says+=("+service.$k=dies again and again"); done
look; as cat "$R/var/lib/wylls/status/status.jsonl" | python3 "$T/last.py" 'the watch afterwards' any "${says[@]}" || bad=1
exit $bad
