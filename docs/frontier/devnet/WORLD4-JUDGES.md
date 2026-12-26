# World 4 off-chain judges (world4-judges)

Owner decisions: r0ze 2026-12-18 01:00 item 5, Q-W4B-7 (a) — win paths judged off chain from the chain's records
(flag keeps, science, the marker; economy and council once they exist locally; no program change); manager decision
Q-W4RD-2 (inbox 2026-12-18-0403) — a devnet research judge for world 4 (world firsts, titles, chronicle).

## State (2026-12-25)

World 4 is deployed (#806 prepared its build). Its record on devnet says it was created on 2026-12-20 at 11:41 JST and that its first turn
began at 11:57 JST.

The judges run beside its herald on the operator's Mac since 2026-12-24 (11:08 JST), started with that herald, the RPC, a
directory, `--program` and `--cluster devnet`, and write `answer.json` there.

**Many of their chain reads fail.** They have one RPC URL and no fallback, and it often answers HTTP 429 (too many requests):
181 of the last 400 log lines on 2026-12-25 at about 21:30 JST were such refusals, for the clock, the research records and
the marker. A failed read keeps the last served answer, so a result can appear late. They need a dedicated RPC, and a
fallback, before the opening.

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
| Unexplored marker | local-play-marker.mjs markerStep | captured wide Provinces from the herald + inner Provinces from the RPC; the Season's genesis seed |
| Economy (great work), council | not built (Q-W4B-7 a) | — |

- A world first is recorded as a title and chronicle line only. Its history entry carries an empty SIMULATED prize
  (`rows: []`), so no prize row is shown (real money off).
- The answer keeps the world 3 answer's shape (ruleset `wide-flags-v1`) and adds `world4`, `research` and `marker`.
  The page fills the devnet research card's history from `research.history` only when the answer carries
  `world4.judges`, and shows the marker under the card only then. World 3's judge, answer and page are unchanged.
- `--program` refuses a herald of another program, so the judge cannot be pointed at world 3 by mistake.
- The RPC caller refuses any method that is not a read before sending it. No key, no signature, no transaction.
- `--replay D/archive-w4.jsonl --print` rebuilds the served answer from the archive alone.

## Not done here

- Installing the judges was not part of the change that wrote them; it was done later (see "State" above). To install them
  anywhere else (an operator step with r0ze's OK): start the judge with the world 4 herald, the RPC, a directory and
  `--program`, check one `--once` pass, and point the gateway's `--world-goals-file` at `D/answer.json`.
- The research records' V1 → V2 switch bell is not looked up (world 4 starts on V2, Q-W4RD-1); the research judge
  infers it as world-research.mjs does without a receipt.
- The localnet end-to-end page session of the brief was not run in this change (no frontier-localnet binary on the
  Mac's worktrees and no cargo build under the disk limit); the tests are key-free with synthetic chain bytes.
