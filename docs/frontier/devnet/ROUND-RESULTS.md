# War-round results (off chain, read only)

Status: **draft PR #547, review only (not merged); rules decided by r0ze 2026-12-07 00:53/00:55 JST** (request inbox
`2026-12-07-0017-r0ze-round-results-script.md`, scope `0036-r0ze-war-round-scope.md`, answers `0053-r0ze-rr.md`,
`0055-r0ze-rr-assign.md`).
A weekly, invite-only "war round" on devnet World 3 is judged after the fact from what the chain already records
between two turns. The script **only reads**: no key, no signature, no transaction, no write, no rule or speed change, no
tunnel or endpoint. r0ze chose option (a) for Q-RR-1..4: tie → most captures → earliest to the final count → shared
win; contestable castles; score = castles gained; only nations with a resident can win (invitees pick their nation
freely, no cap); round 1 = turns 2356–2367. These are the defaults of `ROUND_RULES_DEFAULTS`
(`permutation-gateway/src/frontier/round-results.mjs`); each is also a CLI flag.

Code: `permutation-gateway/src/frontier/round-results-read.mjs` (reads), `.../round-results.mjs` (the judge, pure),
`permutation-gateway/scripts/round-results.mjs` (CLI). Tests: `permutation-gateway/test/frontier-round-results.test.mjs`
(key free, offline, on real World 3 reads recorded once: `test/fixtures/round-results-world3/`).

## What it reads (and only that)

One public devnet RPC (default `https://api.devnet.solana.com`, free, no account). The client refuses, before any
request:
- anything but `https`;
- a host that does not itself name devnet, or that names mainnet/testnet;
- user:password, a query string, a fragment, or a key-like path segment (20+ letters/digits/`-`/`_`, e.g. `/v2/<key>`);
  errors and the output JSON name the host / origin only, never the full URL;
- any method outside `getGenesisHash / getAccountInfo / getMultipleAccounts / getProgramAccounts / getSignaturesForAddress /
  getTransaction`

Bad `--castles/--score/--eligible/--tie-break/--gap-ms` values are refused before any read too. The client checks the
cluster's genesis hash is devnet's before the first read, spaces calls (`--gap-ms`, default 350) and honours 429 `Retry-After`.

| Read | Calls | Gives |
|---|---|---|
| Season, Clock (`getAccountInfo`) | 2 | genesis time, turn length (600 s), the chain's turn now |
| legacy Provinces (`getProgramAccounts`, magic `PSF1PROV` + season id) | 1 | every legacy keep: holder, `since_bell`, capture `gen`, `last_taken_from`, heartland flag, `resolved_next`, hosts on it |
| wide Provinces (`getProgramAccounts`, 4,864 B, `PSFXWPV1` + season id) | 1 | every wide keep (ring ≥ 129) and its territory captor record |
| Citizens (`getProgramAccounts`, the world-goals judge's `members()`) | 1 | resident wallet → nation, join turn |
| a keep's Province history (`getSignaturesForAddress` + `getTransaction`) | only for keeps the account says were taken at or after the start | every capture: the CONQUEST record (PS2 kind 82, event `KEEP_TAKEN`: turn, from, to, donor host) and the KEEP record (kind 84: new generation) the resolve logged |
| donor host's Holding + Citizen (`getAccountInfo`) | 2 per capturing host | the capturing wallet (achievements.mjs `Deriver.ownerOfHost`) |

Reused, not re-implemented: `chainReader` (season/bell/members, `local-play-world-goals.mjs`), `Deriver`, `recordsOf`,
`conquestEvents` (`achievements.mjs`), `readWideProvince` (`wide-flags.mjs`, the devnet World goals judge), the codec,
the address derivations and the PS2 decoder (`flog.mjs`). A round with no captures costs ≈ 6 reads; each castle taken in
the round adds one history walk (one `getSignaturesForAddress` page + one `getTransaction` per transaction on that
Province since the round's first turn).

Known limits (also printed in `notes`):
- **Wide keeps**: the wide resolve logs digests only (PSW1 `WIDE_RESOLVE`), so only a wide keep's **last** capture is on
  chain (from the account + captor record); earlier ones in the round are not listed (`onlyLastCaptureVisible`). World 3
  has no wide land open (2026-12-07: 0 wide Provinces).
- **Unresolved provinces**: the chain writes a capture only when the province is resolved. **Any** castle province not
  resolved through the end turn (quiet or not) is listed in `read.unresolved` (`resolvedThrough`, `hostsOrContest`),
  marked `pending` with `unresolvedTurns`, a `notes` line starts with `UNRESOLVED:`, both summaries end with an
  "UNRESOLVED / 未解決" line, and the status is `provisional`. Re-run after the keeper has resolved them. On 2026-12-07
  every World 3 province was unresolved since 11-28 (the 14 castle provinces resolved through turns 26–60, all 51 provinces 26–89; keeper-w3, inbox
  `2026-12-07-0105-keeper-w3.md`, owner question Q-KW3-1).
- The turn ↔ time mapping is genesis + turn × 600 s; the devnet Clock can run a few minutes off wall time.

## The judgement (round-results-v1, r0ze's rules)

| Step | Rule | Flag / value | Question |
|---|---|---|---|
| Castles | `contestable` (default, Q-RR-2 (a)): every keep without the heartland flag (World 3: 14 legacy keeps — Aster 2, Borealis 3, Cinder 3, Dunmar 2, Ember 2, Fjordal 2) and every wide keep; `wide-flags`: only the World goals judge's flags (wide keeps; 0 in World 3); `all`: also heartland keeps (never contested) | `--castles` | Q-RR-2 |
| Holder at a turn | the `to` of the castle's last capture at or before that turn, else the `from` of its first capture after it, else its holder now | — | — |
| Score | `gained` (default, Q-RR-2 (a)): castles held at the end − held at the start (World 3 nations start with 2 or 3); `held`: castles held at the end of the end turn | `--score` | Q-RR-2 |
| Eligible | `with-residents` (default, Q-RR-3 (a)): nations with ≥ 1 resident who joined by the end turn (invitees pick their nation freely, no cap); `all`: all six | `--eligible` | Q-RR-3 |
| Winner | the eligible nation with the highest score — **only when the status is `final`**. While the result is `in-progress` or `provisional` (an unresolved castle province or a log/account problem) **no winner is named** (r0ze 2026-12-07 06:19): `result.decided: false`, `winners: []`, and the would-be winner(s) are `result.provisionalLeaders`; the summaries say "Provisional leader: … — not a winner yet" / 「暫定首位: …（…まだ勝者ではありません）」 | — | — |
| **Tie step** | **default (Q-RR-1 (a)): `captures` (most captures in the round) → `earliest` (earliest to reach its final castle count and keep it to the end) → `shared` (every remaining nation wins).** `result.tied` and `result.tieStep.applied` show which step decided; the summaries say it ("Tie between … decided by: …"). `--tie-break none` reports a tie without a winner | `--tie-break` | Q-RR-1 |

Captures are credited to the **wallet** that owned the donor host (the host that became the keep's garrison) when the
chain still links it (Holding generation unchanged); otherwise `captor: null` and a note.

## Output (JSON schema `wylls-round-results` v1)

```jsonc
{
  "schema": "wylls-round-results", "v": 1, "ruleset": "round-results-v1",
  "effects": { "money": "none", "chain": "none (read only)" },
  "world":  { "programId", "seasonId", "seasonAddress", "genesisTs", "bellSecs" },
  "round":  { "startTurn", "endTurn", "turns", "startsAt", "endsAt" },          // ISO UTC; endsAt = start of endTurn + 1
  "read":   { "chainTurn", "status": "final" | "provisional" | "in-progress",
              "unresolved": [{ "castle", "resolvedThrough", "hostsOrContest" }], "source": {kind, url|dir}, "rpcCalls" },
  "rules":  { "castles", "score", "eligible", "tieBreak": ["captures", "earliest", "shared"], "decided": "r0ze 2026-12-07 …" },
  "result": { "decided",                        // true only when read.status is "final"
              "winners": [nation],               // empty unless decided
              "provisional"?: true, "provisionalLeaders"?: [nation],   // not final: who would win now
              "tie", "tied": [nation], "shared"?, "tieStep"?,
              "reasonCode"?: "in-progress" | "provisional" | "no-eligible" | "still-tied" | "no-tie-step", "reason"? },
  "nations": [{ "nation", "eligible", "score", "castlesHeldAtEnd", "castlesHeldAtStart", "capturesInRound",
                "castlesLostInRound", "finalCountSinceTurn", "residents": [wallet], "castlesAtEnd": ["l:p,q" | "w:p,q"] }],
  "players": [{ "wallet", "nation", "joinTurn", "joinedByEnd", "captures", "nationCastlesAtEnd" }],
  "captures": [{ "castle", "kind": "legacy" | "wide", "p", "q", "turn", "from", "to", "captor": {wallet, citizen, nation} | null,
                 "donorHost", "garrison", "gen", "signature", "slot", "evidence": "conquest-log" | "account" }],
  "castles": [{ "key", "kind", "p", "q", "ring", "heartland", "holderAtStart", "holderAtEnd", "holderNow", "since", "gen",
                "capturesInRound", "resolvedThrough", "pending", "unresolvedTurns"?, "hostsOrContest"?, "evidence", "problems"?, "onlyLastCaptureVisible"?, "uncertain"? }],
  "notes": [string],
  "digest": "sha256 of the answer (without the read source)"
}
```

Nations are faction numbers 0–5 = Aster, Borealis, Cinder, Dunmar, Ember, Fjordal (アステル, ボレアリス, シンダー,
ダンマール, エンバー, フィヨルダル). `status`: `in-progress` while the chain is at or before the end turn; `provisional`
when a castle province is unresolved through the end turn (`read.unresolved`) or the log disagrees with an account
(`problems`); else `final`. The summaries (`--summary
en|ja|both`) are a few lines for a recap post: the window in JST, the winner (final only), the provisional leader or the tie,
the standings, the captures; the Japanese one uses Japanese reason texts throughout.

## Usage

```sh
cd permutation-gateway
# the turn running at a time (reads the Season + Clock only)
node scripts/round-results.mjs --turn-at 2026-12-12T21:00:00+09:00
# a round's results: JSON to a file, EN + JA summaries to stdout
node scripts/round-results.mjs --start <first turn> --end <last turn> --out results.json --summary both
# same, recording every RPC answer (to replay or attach as evidence) / replaying with no network
node scripts/round-results.mjs --start S --end E --record rpc-dir --out results.json
node scripts/round-results.mjs --start S --end E --replay rpc-dir
# audit: also walk the history of castles the accounts say were never taken
node scripts/round-results.mjs --start S --end E --scan-all
```

Dry run on real World 3 data with r0ze's rules (2026-12-07 06:28 JST, turns 1536–1547, chain turn 1548, 6 reads):
status **provisional** — all 14 castle provinces UNRESOLVED (resolved through turns 26–60); no captures; **no winner
named**: Aster (the only nation with a resident) is the *provisional leader* at +0 (2→2). With `--eligible all` the
six-way 0 tie runs captures → earliest → shared (shared provisional leaders). Evidence:
`wylls-grok-state/evidence/round-results/dryrun-1536-1547/` (command + output).

Reads use `confirmed` commitment and the snapshot spans a few calls at different slots: before posting a `final`, run it
once more a minute later and check the `digest` is unchanged.

## Round 1 runbook (Saturday 2026-12-12, 21:00 JST, ≈ 2 h / 12 turns) — commands only, all read only

Nobody sends anything to devnet for this; every command below only reads.

1. **Before (any time on 12-12 before 20:50 JST)** — the turns of the round. Turn boundaries are at :01, :11, …: 21:00
   JST falls in turn 2355 (20:51–21:01); the first whole turn after 21:00 is **2356** (21:01–21:11), so 12 turns are
   **2356–2367** (21:01–23:01 JST) — decided (Q-RR-4 (a)).
   ```sh
   node scripts/round-results.mjs --turn-at 2026-12-12T21:00:00+09:00
   node scripts/round-results.mjs --turn-at 2026-12-12T23:00:00+09:00
   ```
   Baseline (who holds which castle before the round; nothing taken yet → no history read):
   ```sh
   node scripts/round-results.mjs --start 2356 --end 2367 --out round1-baseline.json --summary both   # status in-progress
   ```
2. **During** (optional, every ~30 min, ≈ 6 reads + histories of castles taken): the same command; `status` stays
   `in-progress`.
3. **After 23:01 JST** (chain turn ≥ 2368), the results with a record of every answer:
   ```sh
   node scripts/round-results.mjs --start 2356 --end 2367 --record round1-rpc --out round1-results.json --summary both
   ```
   If `status` is `provisional`, read the `UNRESOLVED` line / `read.unresolved` (a castle province not resolved through
   turn 2367 yet) or `castles[].problems`; wait 10–20 min and run it again; post when it says `final` (only then does it print a winner; before that it prints the
   provisional leader). If provinces
   stay unresolved (the keeper is not resolving), do not post a winner: the captures may not be on chain yet. The JSON's `digest` and `round1-rpc/` let anyone re-check the answer offline
   (`--replay round1-rpc`).
4. **If tied on score**: the default tie step decides (most captures → earliest to the final count → shared win); the
   summary names the step ("Tie between … decided by: …" / 「同点（…）の決め方: …」).

**Readiness (blocking for a meaningful result):** World 3's provinces have not been resolved since 2026-11-28
(resolved_next 27–90 while the chain was at turn 1522 on 12-07; keeper-w3 report, inbox `2026-12-07-0105-keeper-w3.md`,
owner question **Q-KW3-1** open; r0ze OK'd running keeper A for resolves only at 00:53). Captures are only written when
the keeper (or a player's transaction) resolves the province. Before Saturday, check (read only) that resolved_next has
caught up: the dry-run command above must print no `UNRESOLVED` line for a recent window. Until then every result is
`provisional`.
