# War-round results (off chain, read only)

Status: **draft, rules provisional** (r0ze 2026-12-07 00:17 JST, inbox `2026-12-07-0017-r0ze-round-results-script.md`).
A weekly, invite-only "war round" on devnet World 3 is judged after the fact from what the chain already records
between two turns. The script **only reads**: no key, no signature, no transaction, no write, no rule or speed change, no
tunnel or endpoint. Owner questions **Q-RR-1 (tie rule), Q-RR-2 (which castles / what score), Q-RR-3 (which nations can
win), Q-RR-4 (round 1's exact turns)** are open; every provisional choice is one value in `ROUND_RULES_DEFAULTS`
(`permutation-gateway/src/frontier/round-results.mjs`) or a CLI flag.

Code: `permutation-gateway/src/frontier/round-results-read.mjs` (reads), `.../round-results.mjs` (the judge, pure),
`permutation-gateway/scripts/round-results.mjs` (CLI). Tests: `permutation-gateway/test/frontier-round-results.test.mjs`
(key free, offline, on real World 3 reads recorded once: `test/fixtures/round-results-world3/`).

## What it reads (and only that)

One public devnet RPC (default `https://api.devnet.solana.com`, free, no account). The client refuses anything that is
not `https` on a host naming devnet, any URL with credentials or an API key, any host naming mainnet/testnet, and any
method outside `getGenesisHash / getAccountInfo / getMultipleAccounts / getProgramAccounts / getSignaturesForAddress /
getTransaction` (refused before a request is made). It checks the cluster's genesis hash is devnet's before the first
read, spaces calls (`--gap-ms`, default 350) and honours 429 `Retry-After`.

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
- **Unresolved provinces**: the chain writes a capture when the province is resolved. A castle province not resolved
  through the end turn with hosts or a contest on it is `pending` and the status is `provisional`: re-run after the
  keeper has resolved it.
- The turn ↔ time mapping is genesis + turn × 600 s; the devnet Clock can run a few minutes off wall time.

## The judgement (round-results-v1, PROVISIONAL)

| Step | Rule | Flag / value | Question |
|---|---|---|---|
| Castles | `contestable` (default): every keep without the heartland flag (World 3: 14 legacy keeps — Aster 2, Borealis 3, Cinder 3, Dunmar 2, Ember 2, Fjordal 2) and every wide keep; `wide-flags`: only the World goals judge's flags (wide keeps; 0 in World 3); `all`: also heartland keeps (never contested) | `--castles` | Q-RR-2 |
| Holder at a turn | the `to` of the castle's last capture at or before that turn, else the `from` of its first capture after it, else its holder now | — | — |
| Score | `held` (default, the brief's words): castles held at the end of the end turn; `gained`: held at the end − held at the start | `--score` | Q-RR-2 |
| Eligible | `with-residents` (default): nations with ≥ 1 resident who joined by the end turn; `all`: all six (nations hold castles from the opening whether anyone plays them) | `--eligible` | Q-RR-3 |
| Winner | the eligible nation with the highest score | — | — |
| **Tie step** | **default: none — a tie is reported as `result.tie = true` with `result.tied`, no winner is named.** Pluggable steps, applied in order: `captures` (most captures in the round), `earliest` (earliest to reach its final castle count and keep it), `shared` (every remaining nation wins) | `--tie-break captures,earliest,shared` | **Q-RR-1** |

Captures are credited to the **wallet** that owned the donor host (the host that became the keep's garrison) when the
chain still links it (Holding generation unchanged); otherwise `captor: null` and a note.

## Output (JSON schema `wylls-round-results` v1)

```jsonc
{
  "schema": "wylls-round-results", "v": 1, "ruleset": "round-results-v1",
  "effects": { "money": "none", "chain": "none (read only)" },
  "world":  { "programId", "seasonId", "seasonAddress", "genesisTs", "bellSecs" },
  "round":  { "startTurn", "endTurn", "turns", "startsAt", "endsAt" },          // ISO UTC; endsAt = start of endTurn + 1
  "read":   { "chainTurn", "status": "final" | "provisional" | "in-progress", "source": {kind, url|dir}, "rpcCalls" },
  "rules":  { "castles", "score", "eligible", "tieBreak": [], "provisional": true, "questions": ["Q-RR-1", "Q-RR-2", "Q-RR-3"] },
  "result": { "decided", "winners": [nation], "tie", "tied": [nation], "shared"?, "reason"?, "tieStep"? },
  "nations": [{ "nation", "eligible", "score", "castlesHeldAtEnd", "castlesHeldAtStart", "capturesInRound",
                "castlesLostInRound", "finalCountSinceTurn", "residents": [wallet], "castlesAtEnd": ["l:p,q" | "w:p,q"] }],
  "players": [{ "wallet", "nation", "joinTurn", "joinedByEnd", "captures", "nationCastlesAtEnd" }],
  "captures": [{ "castle", "kind": "legacy" | "wide", "p", "q", "turn", "from", "to", "captor": {wallet, citizen, nation} | null,
                 "donorHost", "garrison", "gen", "signature", "slot", "evidence": "conquest-log" | "account" }],
  "castles": [{ "key", "kind", "p", "q", "ring", "heartland", "holderAtStart", "holderAtEnd", "holderNow", "since", "gen",
                "capturesInRound", "resolvedThrough", "pending", "evidence", "problems"?, "onlyLastCaptureVisible"?, "uncertain"? }],
  "notes": [string],
  "digest": "sha256 of the answer (without the read source)"
}
```

Nations are faction numbers 0–5 = Aster, Borealis, Cinder, Dunmar, Ember, Fjordal (アステル, ボレアリス, シンダー,
ダンマール, エンバー, フィヨルダル). `status`: `in-progress` while the chain is at or before the end turn; `provisional`
when a castle is `pending` or the log disagrees with an account (`problems`); else `final`. The summaries (`--summary
en|ja|both`) are a few lines for a recap post: the window in JST, the winner or the tie, the standings, the captures.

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

Dry run on real World 3 data (2026-12-07 00:41 JST, turns 1502–1513, 6 reads, status final): no captures; Aster "wins"
with 2 castles only because it is the only nation with a resident (`with-residents`); with `--eligible all` it is a reported tie (Borealis, Cinder
at 3). Evidence: `wylls-grok-state/evidence/round-results/`.

## Round 1 runbook (Saturday 2026-12-12, 21:00 JST, ≈ 2 h / 12 turns) — commands only, all read only

Nobody sends anything to devnet for this; every command below only reads.

1. **Before (any time on 12-12 before 20:50 JST)** — the turns of the round. Turn boundaries are at :01, :11, …: 21:00
   JST falls in turn 2355 (20:51–21:01); the first whole turn after 21:00 is **2356** (21:01–21:11), so 12 turns are
   **2356–2367** (21:01–23:01 JST) — pending Q-RR-4.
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
   If `status` is `provisional` (a castle province not resolved through turn 2367 yet, or `problems`), wait 10–20 min and
   run it again; post when it says `final`. The JSON's `digest` and `round1-rpc/` let anyone re-check the answer offline
   (`--replay round1-rpc`).
4. **If tied**: the JSON says `result.tie: true` with `result.tied`; no winner is named until Q-RR-1 is answered. Once
   answered, re-run with the chosen `--tie-break` (or change `ROUND_RULES_DEFAULTS.tieBreak`).

Readiness item (operator, read only): every World 3 Province's `resolved_next` was 27–90 on 2026-12-07 while the chain
was at turn 1514 (no Province transaction since 2026-11-27). Captures are only written when the keeper (or a player's
transaction) resolves the province; check keeper A is running and landing resolves before Saturday.
