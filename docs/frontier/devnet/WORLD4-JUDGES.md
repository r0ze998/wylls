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

**The version of 2026-12-24 can never post the marker in World 4**: it leaves out every Province with a neutral town, and World 4's
outer Provinces all have one. The version of 2026-12-27 can ("Where the marker goes", below).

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
| Unexplored marker | local-play-marker.mjs markerStep | the ordinary land's Provinces from the RPC (see below); the Season's genesis seed |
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
| Ring 128 has no Province yet, as while the keeper opens ring after ring | 1 (2 from ring 99 on): the Frontier and the rings' own records. Nothing can be chosen yet, so nothing else is read |
| It has Provinces, and the marker is not posted | about 13 the first time, 4 at the next looks: the rings' records say how many Provinces each ring has; a ring that has more than are known is searched; then all of them are read |
| The marker is posted | 1: its own Province |

- **One moment.** The marker is chosen once, so the land it is chosen from is taken only when as many Provinces are found in every
  ring as its record said just before. What opens during the search, or what a node does not have yet, makes the look begin again.
- **Pace.** One call at a time, 2 seconds apart, at most 5 of a kind in 10 seconds: the keeper and the herald use the same node.
- **Refusals.** What was refused, lost or came back incomplete is asked again, that piece alone, after 5 seconds and then later
  each time, never before the time in `Retry-After`. The clock and the research have a minute for it, the marker's land four. What is
  not read by then waits for the next look, and what was served stays.
- **In the log:** `marker not posted (16 rings are open, it waits for ring 128)`, `marker not posted (ring 128 has 42 Provinces and no
  village yet)`, `marker posted at -128,67 (ring 128, turn 1290)`. A failed read says why, and how often it was asked.

## Where the marker goes

The rule is that of the local worlds (`local-play-marker.mjs`): a Province of the world's outermost ring with no village and no flag
keep, as near as can be to one long march (24 tiles) from the nearest village. It is chosen once and stays there for good. Three
things are settled for World 4 alone, in its judge (owner, 2026-12-27):

- **A neutral town does not rule a Province out.** World 4 opens every Province from ring 4 on with one (`free_city_min_ring` 4), so
  there would be no marker at all. The marker never stands on a site's tile, the town's neither.
- **It stands on ring 128,** the last of the ordinary land. The wide land beyond is not looked at: only an expedition goes there, and
  each of its Provinces is a flag keep's.
- **It is posted once the first village stands on ring 128.** It then stands within one march of that village (20 to 29 steps in
  eight rehearsals on World 4's own land; a march has 32 at most). Ring 128 has Provinces in six places, some 850 tiles apart, and the page
  offers newcomers of every nation their first village in one of them. Before anybody lives out there, the villages of the heartland
  would decide which of the six gets the marker, and it might be one that no newcomer can reach. Also, anybody may open a Province:
  without this, one opened while the world still grows could draw the marker to a nearer ring for good.

So there is no hurry: it does not matter when the judge first looks after ring 128 has opened.

## Not done here

- Installing the judges was not part of the change that wrote them; it was done later (see "State" above). To install them
  anywhere else (an operator step with r0ze's OK): start the judge with the world 4 herald, the RPC, a directory and
  `--program`, check one `--once` pass, and point the gateway's `--world-goals-file` at `D/answer.json`.
- The research records' V1 → V2 switch bell is not looked up (world 4 starts on V2, Q-W4RD-1); the research judge
  infers it as world-research.mjs does without a receipt.
- The localnet end-to-end page session of the brief was not run in this change (no frontier-localnet binary on the
  Mac's worktrees and no cargo build under the disk limit); the tests are key-free with synthetic chain bytes.
