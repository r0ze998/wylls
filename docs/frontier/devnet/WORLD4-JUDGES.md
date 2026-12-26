# World 4 off-chain judges (world4-judges)

Owner decisions: r0ze 2026-12-18 01:00 item 5, Q-W4B-7 (a) — win paths judged off chain from the chain's records
(flag keeps, science, the marker; economy and council once they exist locally; no program change); manager decision
Q-W4RD-2 (inbox 2026-12-18-0403) — a devnet research judge for world 4 (world firsts, titles, chronicle).

## State (2026-12-27)

World 4 is deployed (#806 prepared its build). Its record on devnet says it was created on 2026-12-20 at 11:41 JST and that its first turn
began at 11:57 JST.

The judges run beside its herald on the operator's Mac since 2026-12-24 (11:08 JST), started with that herald, the RPC, a
directory, `--program` and `--cluster devnet`, and write `answer.json` there.

**Many of their chain reads fail.** What runs there is the version of 2026-12-24. It asks one RPC, the public node, for every
coordinate of every opened ring at every look, without a pause, and one refused call loses the whole look: 181 of the last 400
log lines on 2026-12-25 at about 21:30 JST were such refusals (HTTP 429), for the clock, the research records and the marker. A
failed read keeps the last served answer, so a result can appear late. Today one look at the land is 8 calls; it grows with the
world, to 496 in a row with ring 128 open, which the public node never answers.

**The version of 2026-12-27 reads with a few calls and asks again what was refused** ("How the chain is read", below). The public
node is enough for it. It is started anew with the keeper's repair ([WORLD4-DEPLOY-RUNBOOK.md](WORLD4-DEPLOY-RUNBOOK.md) §10.3,
step 4), on the same directory: its record goes on. A second `--rpc` is still worth having for the days when the first does not
answer.

**The marker cannot be posted in World 4 as its rule stands** ("Where the marker goes", below).

Nothing has been judged as reached yet: no flag keep held for 24 hours, no world first in science, the marker not posted.
World 4's turns stand still ([WORLD4-LAUNCH-CHECKLIST.md](WORLD4-LAUNCH-CHECKLIST.md), "State"), so there is nothing new
to judge until the keeper has caught up. They read only: no key, no transaction, 0 SOL.

The VPS unit (`wylls-world4-judges.service`) is only a template so far.

## What runs

```
herald (world 4) ──/h/season, /h/world/wide, /h/world/wide/page (loopback)──┐
RPC (read only: Season, Clock, research records, inner Provinces) ─────────┤
                                                                          ▼
        node permutation-gateway/src/frontier/devnet-world4-judges.mjs --herald http://127.0.0.1:H --rpc URL [--rpc FALLBACK] --dir D [--program <world 4 program id>]
                                                                          │ D/archive-w4.jsonl (append), D/answer.json (atomic)
                                                                          ▼
        world 4 gateway --world-goals-file D/answer.json → GET /f/goals/state → page /gw/f/goals/state
```

`--rpc` may repeat (v1-ops-prep): primary first; the next URL is tried only on a transport failure (throw, 20 s
timeout, a non-2xx answer such as 429/5xx, a non-JSON body), never on a JSON-RPC error; every call is a read. Errors
name the URL's position, never the URL. Production template: `scripts/devnet/production/rpc/rpc-endpoints.example.json`.
`--cluster devnet` (p1-vps-migration-blockers; the VPS unit `scripts/devnet/production/systemd/wylls-world4-judges.service`
passes it): every `--rpc` URL is asked `getGenesisHash` before its first read and is never read when it is another
chain; a host naming mainnet or testnet is refused at start. A later `--rpc` with an empty value is "no fallback".

| Win path | Judge reused | Where it reads |
|---|---|---|
| Flag keeps | wide-flags.mjs (wide-flags-v1), as the world 3 devnet judge: neutral wide keeps and Free Cities held 24 h (Q-PT-7 b). World 4 keeps NeutralTerritoryV1 | the herald's wide pages |
| Science (world goal ②) | world-research.mjs researchStep: world firsts settled once their bell closed, the science path, chronicle lines | the chain's research records (one getMultipleAccounts) and the Clock |
| Unexplored marker | local-play-marker.mjs markerStep | captured wide Provinces from the herald + inner Provinces from the RPC (see below); the Season's genesis seed |
| Economy (great work), council | not built (Q-W4B-7 a) | — |

- A world first is recorded as a title and chronicle line only. Its history entry carries an empty SIMULATED prize
  (`rows: []`), so no prize row is shown (real money off).
- The answer keeps the world 3 answer's shape (ruleset `wide-flags-v1`) and adds `world4`, `research` and `marker`.
  The page fills the devnet research card's history from `research.history` only when the answer carries
  `world4.judges`, and shows the marker under the card only then. World 3's judge, answer and page are unchanged.
- `--program` refuses a herald of another program, so the judge cannot be pointed at world 3 by mistake.
- The RPC caller refuses any method that is not a read before sending it. No key, no signature, no transaction.
- `--replay D/archive-w4.jsonl --print` rebuilds the served answer from the archive alone. (The land is in the archive once, with
  the look that posts the marker; with every look it would be 20 to 40 MB a day.)

## How the chain is read

A look every five minutes (`--every-ms`) asks for the Clock, the research records, and what the marker needs:

| The world | Calls for the marker |
|---|---|
| The outermost ring has no Province, as while the keeper opens ring after ring | 1 (2 from ring 99 on): the Frontier and the rings' own records. Nothing can be chosen yet, so nothing else is read |
| It has Provinces, or the wide land is open, and the marker is not posted | about 13 the first time, 4 at the next looks: the rings' records say how many Provinces each ring has; a ring that has more than are known is searched; then all of them are read |
| The marker is posted | 1: its own Province (0 when it stands in the wide land: the herald has it) |

- **One moment.** The marker is chosen once, so the land it is chosen from is taken only when as many Provinces are found in every
  ring as its record said just before. What opens during the search, or what a node does not have yet, makes the look begin again.
- **Pace.** One call at a time, 2 seconds apart, at most 5 of a kind in 10 seconds: the keeper and the herald use the same node.
- **Refusals.** What was refused, lost or came back incomplete is asked again, that piece alone, after 5 seconds and then later
  each time, never before the time in `Retry-After`. The clock and the research have a minute for it, the marker's land four. What is
  not read by then waits for the next look, and what was served stays. While the marker is still to be posted and its land did not
  read, that look comes after 30 seconds.
- **In the log:** `marker not posted (ring 15 is the outermost, no Province there)`, `marker not posted (ring 128 is the outermost,
  none of its 42 Provinces is free)`, `marker posted at 60,68 (ring 128, turn 1290)`. A failed read says why, and how often it was
  asked.

## Where the marker goes

The rule is the one of local worlds (`local-play-marker.mjs`): at the first look that finds one, a free Province of the outermost
ring, the wide land included. It stays there for good. While ring 128 is the outermost with Provinces that is ordinary land; from the
first Province of ring 129 on it is land that only an expedition reaches.

**In World 4 that rule finds no Province.** Free means that none of the Province's sites is in use, and a neutral town (a Free City)
counts as a use. World 4 opens every Province from ring 4 on with one: `free_city_min_ring` is 4, and the wide land has the rule
`DeployedLe32V1`, a town in every Province. All 30 Provinces that World 4 has on rings 4 and 5 today have their town. (In the wide
land each Province is a flag keep's besides, and the rule leaves those out too.) So the marker is not posted, on ring 128 or beyond,
however well the land is read. Whether a neutral town should rule a Province out is a question for the owner; until it is decided
this judge reads the land and posts nothing.

## Not done here

- Installing the judges was not part of the change that wrote them; it was done later (see "State" above). To install them
  anywhere else (an operator step with r0ze's OK): start the judge with the world 4 herald, the RPC, a directory and
  `--program`, check one `--once` pass, and point the gateway's `--world-goals-file` at `D/answer.json`.
- The research records' V1 → V2 switch bell is not looked up (world 4 starts on V2, Q-W4RD-1); the research judge
  infers it as world-research.mjs does without a receipt.
- The localnet end-to-end page session of the brief was not run in this change (no frontier-localnet binary on the
  Mac's worktrees and no cargo build under the disk limit); the tests are key-free with synthetic chain bytes.
