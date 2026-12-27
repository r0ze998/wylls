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

**The version of 2026-12-27 needs three calls for a look and asks again what was refused** ("How the chain is read", below). The public
node is enough for it. It is started anew with the keeper's repair ([WORLD4-DEPLOY-RUNBOOK.md](WORLD4-DEPLOY-RUNBOOK.md) §10.3,
step 4), on the same directory: its record goes on. A second `--rpc` is still worth having for the days when the first does not
answer.

**The version of 2026-12-24 can never post the marker in World 4**: it leaves out every Province with a neutral town, and World 4's
outer Provinces all have one. The version of 2026-12-27 can ("Where the marker goes", below).

**The version of 2026-12-24 outgrows its own record.** It takes all of it into memory at a start, and a record that it cannot read counts
as none. With the wide land open the record grows by about 12 MB a day. In the memory that the VPS unit gives it the judge would not start
any more after 8 to 10 days, and after about six weeks it would begin anew without a word. The version of 2026-12-27 reads line by line,
and what it cannot read ends the start ("When the judge does not start", below).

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
| Unexplored marker | local-play-marker.mjs markerStep | seven Provinces of ring 128 from the RPC (see below); the Season's genesis seed |
| Economy (great work), council | not built (Q-W4B-7 a) | — |

- A world first is recorded as a title and chronicle line only. Its history entry carries an empty SIMULATED prize
  (`rows: []`), so no prize row is shown (real money off).
- The answer keeps the world 3 answer's shape (ruleset `wide-flags-v1`) and adds `world4`, `research` and `marker`.
  The page fills the devnet research card's history from `research.history` only when the answer carries
  `world4.judges`, and shows the marker under the card only then. World 3's judge, answer and page are unchanged.
- `--program` refuses a herald of another program, so the judge cannot be pointed at world 3 by mistake.
- The RPC caller refuses any method that is not a read before sending it. No key, no signature, no transaction.
- `--replay D/archive-w4.jsonl --print` rebuilds the served answer from the archive alone. A look counts once its
  line is in the archive: what a full disk took of a line is no line, and the look is taken again. (The marker's land is in the archive
  once, with the look that posts the marker, and then its own Province with every look. From that look on every line names the marker's
  place, and a start puts it there, whatever the rule would choose by then.)

## How the chain is read

A look every five minutes (`--every-ms`) is three calls: the Clock, the research records, and the marker's land. (The first look also
reads the Season.) The marker's land is the Frontier account and the seven Provinces on one of which the marker will stand ("Where the
marker goes", below), all in one call and so of one moment; once the marker is posted, the Frontier and the marker's own Province.

- **Refusals.** What was refused, lost or came back incomplete is asked again, that call alone, after 5 seconds and then later each
  time, never before the time in `Retry-After`. Each call has a minute for that. What is not read by then waits for the next look, and
  what was served stays.
- **What is not there yet.** The marker is chosen once. So nothing is chosen before all seven Provinces are open, nor while the node
  that answers does not have one of them.
- **In the log:** `marker not posted (16 rings are open, it waits for ring 128)`, `marker not posted (no village yet on its 7
  Provinces, -128,62 to -128,68)`, `marker posted at -128,68 (ring 128, turn 1299)`. A failed read says why, and how often it was asked.

## Where the marker goes

The rule is that of the local worlds (`local-play-marker.mjs`): a Province of the world's outermost ring with no village and no flag
keep, as near as can be to one long march (24 tiles) from the nearest village. It is chosen once and stays there for good, also when a
village is founded beside it later or this rule is changed. Three things are settled for World 4 alone, in its judge (owner, 2026-12-27;
the answer still names the rule as in the local worlds, `unexplored-marker-local-v1`):

- **A neutral town does not rule a Province out.** World 4 opens every Province from ring 4 on with one (`free_city_min_ring` 4), so
  there would be no marker at all. The marker never stands on a site's tile, the town's neither.
- **It stands on ring 128,** the last of the ordinary land. The wide land beyond is not looked at: only an expedition goes there, and
  each of its Provinces is a flag keep's.
- **It is posted once the first village stands there,** and it then stands within one march of that village: 20 to 30 steps on foot,
  from every site where that village can stand, on the land of eight rehearsals (a march has 32 steps at most). A village that is
  founded there later may be farther away.

**Only one place of ring 128 counts, for the village and for the marker:** the seven Provinces -128,62 to -128,68 (`MARKER_LAND`). Ring
128 has Provinces in six places, 850 tiles apart and more. The page offers a newcomer three first places: the first is in this one place
for all six nations, the third never is, and a tap on the map, or anybody's own ticket, may choose any other. The marker is posted once,
so one village elsewhere would draw it out of reach of nearly everybody, for good. A village elsewhere is as good as any other; only the
marker does not follow it.

The seven are what World 4's keeper opens there (`rim_per_wedge` 6), and World 4's genesis seed gives them to the six nations. Another
world, another setting of the keeper, or another order of the first places in the page (`home.mjs`, `outwardCandidates`) needs another
look at `MARKER_LAND`. The judge's test fails when the page's order changes.

**The judge has to be running before people settle there.** It does not matter when it first looks after ring 128 has opened, but it does
matter that at least one of the seven Provinces still has no village: while there is one on every one of them, no marker is posted (`none
of its 7 Provinces … is free` in the log). It is posted when one of them is free again, and nobody knows when that is.

## When the judge does not start

At every start the judge reads its whole record, `archive-w4.jsonl`, line by line. When the file cannot be read, or one of its lines
cannot be used, it ends with one line in its log, `the judge does not start: …`, that says which line and why. It changes nothing. (No
such file: no look was taken yet. A piece without a line break at the very end, from a full disk or a power cut, is no line, and does no
harm.) Its loop or its unit starts it again and again. Meanwhile the page shows the last answer. On the server `goals.judge` of
`scripts/devnet/health.mjs` fails once the last line is older than half an hour; on a Mac it does not know World 4's judge (it looks for
`run-world-goals.sh`) and says `not installed`.

**Do not delete the record and do not begin a new one.** The posted marker, the world firsts and the holds that are running are in it. A
judge that began anew would post the marker anew: elsewhere, or not at all.

| In the brackets | What it is |
|---|---|
| `it is look 8: did two judges write here at the same time?` | Two ran side by side, one started by hand and one by launchd, say, and most likely one of them was the version of 2026-12-24. Stop both, number the lines anew (below, with 0 in place of 412: no line is left out), and start the new one |
| `it is of another world` | The record is another world's, or `--dir` names the wrong directory. There is nothing to mend |
| `EACCES`, `EISDIR`, `EIO` and the like | Not what is in the file, but its owner, its rights, or the disk |
| anything else | This line is damaged. Go on without it (below). One look is lost, as when the node does not answer: a hold that began with it counts from the next one. The marker's place is not lost: every line names it, from the one that posted it on |

To go on without line 412, first stop the judge's loop or unit, which would start it again. Then, in the judge's directory:

```sh
[ -e archive-w4.damaged-$(date +%F) ] || cp -p archive-w4.jsonl archive-w4.damaged-$(date +%F)
LC_ALL=C awk 'NR != 412 { sub(/"n":[0-9]+/, "\"n\":" (++n)); print }' archive-w4.jsonl > archive-w4.next && cat archive-w4.next > archive-w4.jsonl
node <checkout>/permutation-gateway/src/frontier/devnet-world4-judges.mjs --replay archive-w4.jsonl
```

It is right when the last command says `replayed … readings` and the same about the marker as the judge's log did. (When it says anything
else about the marker, do not start the judge, and ask.) When it names another line, do the same with that number. Then start the judge,
and keep the damaged copy.

**`somebody else has changed …` in the log** is another matter: two judges are running. The one that finds the other's line adds nothing
and ends, and its loop or its unit starts it again, so the record stays whole. Stop one of the two.

## Not done here

- Installing the judges was not part of the change that wrote them; it was done later (see "State" above). To install them
  anywhere else (an operator step with r0ze's OK): start the judge with the world 4 herald, the RPC, a directory and
  `--program`, check one `--once` pass, and point the gateway's `--world-goals-file` at `D/answer.json`.
- The research records' V1 → V2 switch bell is not looked up (world 4 starts on V2, Q-W4RD-1); the research judge
  infers it as world-research.mjs does without a receipt.
- The localnet end-to-end page session of the brief was not run in this change (no frontier-localnet binary on the
  Mac's worktrees and no cargo build under the disk limit); the tests are key-free with synthetic chain bytes.
