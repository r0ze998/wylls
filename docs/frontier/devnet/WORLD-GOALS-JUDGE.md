# The devnet world goals judge (off chain, no money) — deploy design

Status: **live on devnet since 2026-11-29 16:58 JST** (PTWG-6, with r0ze's OK): the judge runs beside the herald
(reads the herald on 127.0.0.1:41140 every 5 minutes; data dir `~/wylls-devnet-run/world-goals-3/`), and the gateway
runs with `--world-goals-file ~/wylls-devnet-run/world-goals-3/answer.json`; the page's card shows the judged view.
`scripts/devnet/health.mjs` checks it (`goals.*`, only once `<run-dir>/run-world-goals.sh` exists — before that it
reports "not installed"; the dir is the running judge's `--dir`, else `--goals-dir`, else the highest
`<run-dir>/world-goals-<n>`). Process ids and supervisor scripts are the operator's: **check with the operator**.
(Before 11-29 it was designed and tested offline only.) Owner decisions: 2026-11-26 15:48 JST, Q-PT-6 (c) — show the
goals as "planned — not judged yet" first, then run an off-chain judgement with no money; Q-PT-7 (b) — the flag keeps
are the neutral keeps and Free Cities of the wide land, captured and held for 24 hours.

## What runs where

```
 chain ──(herald's own RPC reads, unchanged)──▶ herald :H   /h/season, /h/world/wide, /h/world/wide/page
                                                   │ loopback only
                                                   ▼
                          node permutation-gateway/src/frontier/devnet-world-goals.mjs --herald http://127.0.0.1:H --dir D
                                                   │ writes D/archive.jsonl (append) and D/answer.json (atomic rename)
                                                   ▼
                          gateway (relay) --world-goals-file D/answer.json      GET /f/goals/state (public listener)
                                                   │
 browser ──▶ tunnel ──▶ herald /gw/f/goals/state ──┘   (the page reads it once a minute)
```

- **No extra devnet RPC.** The judge reads only the herald's public routes on loopback; the herald answers them from its
  fold (the wide Provinces it already captured). The relay reads only a file. The page reads only `/gw/f/goals/state`.
  So the devnet RPC load is exactly what it is today.
- **No key, no signature, no on-chain write, no money.** The judge process opens no key file and has no RPC URL.
  `--herald` must be a loopback URL (refused otherwise).
- **Deterministic and reproducible.** The judge (`src/frontier/wide-flags.mjs`) never reads a clock. Every bell it uses
  is one the captured bytes carry: the keep's `since_bell`, `gen` and `last_taken_from`, and the Province's
  `resolved_next`. `archive.jsonl` holds, for every read, the decoded fields the judge used plus each Province capture's
  slot and sha256. `node src/frontier/devnet-world-goals.mjs --replay D/archive.jsonl --print` rebuilds the served answer
  from the archive alone (byte-equal: test `frontier-devnet-world-goals.test.mjs`). With the herald's or the chain's
  history, anyone can check each recorded capture against its slot and hash.

## The rule as built (`wide-flags-v1`)

| Part | Rule | Open question |
|---|---|---|
| Flags | every keep of an opened wide Province (ring ≥ 129; all start unowned in world 3), and every Free City site (site state 5) the judge has seen | Q-PTWG-1 (which ones count) |
| Hold | a keep held by nation n since `since_bell` s counts once its Province is resolved through s + 144 (`resolved_next ≥ s + 144`). A Province nobody acts in may not be resolved for a long time (seen in the local world-3 replica: wide `resolved_next` 4–7 while the chain was past bell 28), so its hold waits | Q-PTWG-7 |
| Lost before 24 h | a capture by another nation changes holder, `since_bell` and `gen`: the first holder gets nothing | — |
| A hold the judge did not see end | if the next capture names the old holder (`last_taken_from`, `gen` + 1), the old holder's hold is [s, s₂ − 1) and counts if long enough | — |
| Achievement | the first nation to hold a flag 144 turns takes that flag (once per flag) | Q-PTWG-2 |
| Standings | per nation: flags taken, flags held now (not yet taken) | Q-PTWG-3 (is there a "winner") |
| Free City | counted from the first capture that shows it held by a nation (the Province bytes have no capture bell for a site) | Q-PTWG-4; and Q-PTWG-5: **the devnet program cannot capture a Free City** (P14 (b)); the page says so: `DEVNET_FREE_CITIES_TAKEABLE = false` in `hud/worldgoals.mjs` shows “Free Cities: not yet possible in this world (they count as flag keeps once they can be taken)” on both cards (rec (b)) |

The provisional rules (the recommended answers, used until r0ze answers) are one value each in
`WIDE_FLAGS_DEFAULTS` (`permutation-gateway/src/frontier/wide-flags.mjs`): `holdBells` (144, decided), `firstOnly`
(Q-PTWG-2: `true` = (a), `false` = (b)), `freeCities` (Q-PTWG-1 (a) / Q-PTWG-5: `false` drops Free Cities). Each
archive line records the rules it was judged with, so a replay uses the same rules. Q-PTWG-3 (no winner), Q-PTWG-4 and
Q-PTWG-7 (strict: resolved bells only) are how the code works, not values.

## Install (done 2026-11-29; for a re-install or a new world, with r0ze's OK)

The run directory is `~/wylls-devnet-run` (`health.mjs --run-dir` default): put the judge's dir **there**, or
`health.mjs`'s fallback (`<run-dir>/world-goals-<n>`) will not find it when the judge is stopped (unless
`health.mjs --goals-dir DIR` names it). `health.mjs` looks for the judge only when the supervisor script
`<run-dir>/run-world-goals.sh` exists (`JUDGE_SCRIPT`); without that file `goals.judge` is OK "not installed".

1. On the herald/gateway host, from the source tree the gateway runs (a services swap to a commit containing this
   change): `mkdir -p ~/wylls-devnet-run/world-goals-3`.
2. Start the judge beside the herald (one process, no key; the live herald listens on 41140):
   `node permutation-gateway/src/frontier/devnet-world-goals.mjs --herald http://127.0.0.1:<herald port> --dir ~/wylls-devnet-run/world-goals-3 --every-ms 300000`
   under the same supervisor as the herald (restart on exit; SIGTERM stops it between reads). Its log line per read:
   `world goals: read N, bell B, F flags, A achievements`.
3. Restart the gateway with `--world-goals-file ~/wylls-devnet-run/world-goals-3/answer.json` (or
   `FRONTIER_WORLD_GOALS_FILE`). Until the judge has written an answer the route answers 200
   `{"ok": false, "code": "WorldGoalsNotYet"}` (an expected state, so no error status; it was 409) and the page keeps
   showing the planned card.
4. Swap the page (herald `--web`) to the same commit. Without steps 2–3 the new page shows the planned card only.
5. Check: `curl -s http://127.0.0.1:<gateway public port>/f/goals/state | jq '.ruleset, .judge'`, and the page's
   "Nation & territory" → "World goals" in EN and JA.

Cost: one read every 5 minutes of the herald's wide pages on loopback (≈ 6.5 KB per captured wide Province, at most
256 per page). The archive grows by one line per read: measured ≈ 30 KB per read for 108 wide Provinces (≈ 280 B
each), so ≈ 8.5 MB a day at one read per 5 minutes with that many Provinces.

Rollback: stop the judge, restart the gateway without `--world-goals-file` (the route answers 404; the page shows the
planned card), or roll the page back. The archive stays; a restarted judge replays it and goes on.

A new world (another season) needs another `--dir`: the judge refuses a herald of another season or world against an
existing archive.

See also: [ROUND-RESULTS.md](ROUND-RESULTS.md) — the read-only results of a short war round (castles held at a round's
end, captures between two turns) read straight from a public devnet RPC; it reuses this judge's wide-Province reader.
