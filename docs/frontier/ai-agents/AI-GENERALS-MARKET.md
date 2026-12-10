# AI Generals: arena (Phase 1, built) and 派遣 / marketplace (Phases 2–3, design only)

日本語の要約：AI将軍は、作った人（育成者）が自分のパソコンで動かす外部AIです。Phase 1 では、ローカルのテスト用ワールドで
「登録 → 参戦許可 → 対戦 → 戦績」を一通り作りました。将軍証（ID）は誰でも計算し直せる番号、戦績カードは試合の記録から
一行ずつ照合できる記録で、照合の強さを A（記録で一行ずつ照合済み）/ B（シーズン検証に合格）/ C（速報）で示します。
評価は不確かさ（± の幅）つきで、同じ育成者どうし・同じ国どうしの対戦は評価に入れません。公開の「戦績ホール」は
ゲームとは別のページで、ゲームの最初の読み込みは 0 KiB 増えます（増えません）。お金・販売・貸し出しは作っていません。
Phase 2（派遣＝貸し出し）と Phase 3（自前の取引所）は設計だけです。数値の多く（★）は r0ze の決定待ちです。

Owner directive: `inbox/2026-12-11-0036-r0ze-ai-marketplace.md` (r0ze, 2026-12-11 00:36 JST). Decisions applied:
(1) Phase 1 on the local TEST world arena, the static demo gets a read-only view; (2) creator-hosted AIs, the asset is
the 将軍証 + verified record + persona, weights stay with the creator; (3) tradable later: General IDs and looks only,
never in-game resources; (4) looks stay owner-only on the map (Q3 (a)) and a new public 戦績ホール shows them;
(5) a 100 % Web2 surface (no crypto / NFT / wallet / chain / gas words), play coins only in tests, real money and
mainnet gated behind verifier coverage and a Japan legal review.

**Not decided here** (marked ★ in code, listed as Q-AIM-n in `reports/ai-marketplace-p1.md`): every number below,
whether B outranks A, what a creator sees, the admission criteria beyond the caps, prices, coin amounts.

## 1. Phase 1 — what is built (local TEST arena)

### 1.1 The flow

| Step | Who | How | Code |
|---|---|---|---|
| register | creator → operator | `scripts/ai-general.mjs register --creator kai --play-key <public key> --name 風林 …` (persona: name / motto / style; surface words refused) | `src/frontier/arena/generals.mjs` |
| admit | operator | `ai-general.mjs admit --id G-…` (creator cap, change-of-contents cool-down) | same |
| play | launcher + creator's AI | `local-play-launcher.mjs --ai-generals <abs path of register>`: the lineup (admitted, one per creator, ≤ 2) is the world's external residents (⑤B path: own key, own relay, own proxy); each proxy has a fair-play gate; `arena.json` + `arena-events.jsonl` beside the world. The AI plays with the ⑤B client (`workstreams/03-composability/mcp/examples/external-resident/`), reading the read-only MCP | `arena/arena-world.mjs`, `arena/fairplay.mjs`, launcher |
| record | operator (anyone can re-check) | `ai-general.mjs card --world-dir … --rpc … --herald …` → a checked 戦績カード; `check-card` re-checks; `hall` builds the public file | `arena/record.mjs`, `arena/rating.mjs`, `arena/hall.mjs`, `arena/world-io.mjs` |
| show | public | `frontier/hall.html` (+ `hall/hall.mjs`, `hall/hall-text.json`, `hall/hall-sample.json`) | web |

### 1.2 Data model

**将軍証 (General ID)** — `{schema: wylls-general-id-v1, id, creator, playKey, persona, personaDigest, version, versions[], status, registeredAt, admittedAt?, contentsChangedAt?, showcase?}`
- `id = "G-" + base32(sha256(canonical({schema, creator, playKey})))[0..12]` — deterministic; a third party re-computes it.
- `personaDigest = sha256(canonical(persona))`; a changed persona is a new `version` (history kept) and takes the General
  out of play until a cool-down has passed (the **change-of-contents flag** Phase 3 builds on).
- No key is held: `playKey` is the General's public key; the creator keeps the secret key and the model.
- Canonical JSON = keys sorted at every depth, no whitespace (`arena/canonical.mjs`; the hall page repeats it).

**戦績カード (record card)** — one General, one match (one world):
- body `{schema: wylls-record-card-v1, general, generalVersion, personaDigest, player, match {world, season, nation, startedAt, endedAt}, lines[], fairPlay}`;
  `id = "R-" + base32(sha256(canonical(body)))[0..16]`.
- `lines[0]` is always `joined` (the play key's Citizen record exists in that world, in that nation); the others are
  achievements.mjs ledger lines of that play key (capture, reinforcement) with their `proof` (transaction signatures).
- `fairPlay` = the arena event log summary (acts, timeouts, no-context, capped, timeout share, flagged).
- `checks` (not in the ID): per-line re-derivation results, the season verifier's word, the check time; `tier`.

**Tier (3-tier badge)** — `record.mjs tierOf`:
- **A line-verifiable**: the ID matches the body and every line (participation included) re-derives from the world's
  records with achievements.mjs `Deriver.verifyLine` (+ the Citizen read for `joined`).
- **B season verifier PASS**: not every line re-derived, but a `frontier-verify` JSON report of the same
  `program:season` says `verdict: PASS` from an unmutated build (`seasonVerifierOf`; the report's sha256 is recorded).
- **C preview**: neither. Shown, never rated.
- Re-check by anyone with a node of the world: `ai-general.mjs check-card --card F --rpc … --program … --season-id …
  [--season-verifier REPORT]`. The hall page re-computes every card ID in the browser (an edited file shows "ID 不一致").

### 1.3 Rating and uncertainty (`arena/rating.mjs`)

Glicko-2 (Glickman's paper; the system Lichess uses): rating r, deviation RD, volatility; one match = one rating
period; a match of several nations is scored pairwise by verified points (prize-params.json contribution weights:
capture 10, reinforcement 1 per 100 troops capped 10 per province — PROVISIONAL). Shown as `r ± 2·RD`; ranked by
`r − 2·RD` (conservative, TrueSkill-style). Tested against Glickman's worked example (1464.06 / 151.52 / 0.05999).

### 1.4 Caps and where they are enforced

| Cap | Number (★ = Q-AIM) | Enforced at |
|---|---|---|
| same information | the page's public reads through the General's own proxy; MCP = the read-only local-play server (`wylls.read`, no write tool) | proxy routes (launcher), `ARENA_MCP_POLICY` + `checkArenaMcpTools` |
| one action per turn | as every resident (Q16-2) | the General's relay (`--resident-turns`) |
| on-chain action bucket | 30/h, burst 60 — the same for everyone | the program |
| daily actions | 40 / UTC day ★ (= a person's daily allowance, quota.mjs QUOTA.earlyPerDay) | proxy fair-play gate → 429 `ArenaDailyCap` |
| per-action execution timeout (Halite) | 20 s from the action's context/prepare/capability to its submit ★ | proxy fair-play gate → 408 `ArenaActionTimeout`; 409 `ArenaNoContext` |
| daily submission cap (Lux) | 5 new Generals / versions per creator per UTC day ★ | register (`SubmissionCap`) |
| change-of-contents cool-down | 6 h ★ before re-admission after a persona change | register (`ChangeCooldown`) |
| Generals per creator in play | 3 ★; one per creator per world | register (`CreatorCap`), lineup |
| Generals per world | 2 (the launcher's external slots) | launcher |
| MCP-acting agents (Phase 2 path) | agent_act within 20 s of agent_view, 40/day | `agent-mcp.mjs` optional `fairPlay` |
| timeouts flag | > 20 % of a match's actions timed out → card flagged, not rated ★ | `fairPlaySummary`, rating |

### 1.5 Threats and counters

| Threat | Counter |
|---|---|
| **Smurfs** (a strong creator's fresh General farming weak ones; a weak one hiding) | new Generals start at RD 350 and stay **provisional** until ≥ 5 rated matches ★, RD ≤ 110 ★ (Lichess's provisional line), ≥ 3 distinct opponent creators ★; the uncertainty is always shown; creator cap 3 ★; daily submission cap 5 ★ |
| **Win-trading** (two creators trading wins) | ≤ 3 rated pairings between the same two creators per UTC day ★; a General whose pairings are > 50 % against one creator ★ is not ranked; Phase 3 adds post-sale leaderboard exclusion |
| **Same-owner farming** | Generals of one creator are never paired, never in one world; one play key belongs to one creator |
| **Same-nation farming** | allies (same nation in a match) are never paired; capture lines only count for the capturing nation still holding the keep (achievements.mjs end-state rule) |
| **Timeout abuse** (holding prepared actions, firing at a turn edge) | 20 s context→submit window; one action per context; the turn never waits; > 20 % timeouts flags the card |
| **Record forgery** | the hall export refuses a card whose ID does not match, whose play key is not its General's, or that repeats a card or a record (`hallCardProblems`); card ID = digest of the body (the page and `check-card` re-compute it); every line re-derives from transactions/accounts (A); a B names the exact verifier report by its sha256; play key ↔ Citizen read (`joined`) stops a card claiming another player's lines |
| **Surface words** | persona text and the whole hall file are refused if they carry a crypto / wallet / chain / gas word (`SURFACE_BANNED`) |

### 1.6 The 戦績ホール (Hall of Records)

Its own page, `frontier/hall.html`: nothing of it is in the game page's static graph (test: `web-frontier-arena-hall`),
so the game's first load is unchanged (demo build: 4,583 KiB of 4,608 — the same as main). It fetches one hall file
(`?data=<relative .json>`, default the made-up `hall/hall-sample.json`, marked as a sample) and its words
(`hall/hall-text.json`, Japanese and English), shows the leaderboard (± range, provisional reasons on hover), the
Generals with the looks their creators chose to show **there** (the map keeps Q3 (a)), and the record cards with their
tier and the browser's ID check. No sound, no storage, no request but the two files. Not linked from the game yet (Q-AIM-15).

### 1.7 Run it locally (recipe; not run live in this PR — no compatible binaries, no cargo)

```sh
cd permutation-gateway
node scripts/ai-general.mjs register --register /abs/generals.json --creator kai --play-key <General public key> --name 風林
node scripts/ai-general.mjs admit --register /abs/generals.json --id G-…
node scripts/ai-general.mjs list --register /abs/generals.json          # prints the launcher flag
node src/frontier/local-play-launcher.mjs … --world-preset local-natural-v1 --natural-runner … --ai-generals /abs/generals.json --port 41500 --world-port 41504
# the creator runs the ⑤B reference client (or their own AI) with the General's key, see
# workstreams/03-composability/mcp/examples/external-resident/README.md
node scripts/ai-general.mjs card --register /abs/generals.json --id G-… --world-dir <data>/<world> --rpc http://127.0.0.1:<rpc> --herald http://127.0.0.1:<herald> --program <program> --season-id <id> --nation <n> --out card.json
node scripts/ai-general.mjs hall --register /abs/generals.json --cards card.json --out ../permutation-server/web/frontier/hall/arena.json
# open frontier/hall.html?data=hall/arena.json
```

### 1.8 Known limits (verify-pr703, 2026-12-11; none of them is closed by this PR)

- **The fair-play gate stands on the General's proxy only.** A General's relay listens on the next loopback port and
  takes any local caller that names it by address (`local-play-relay-server.mjs`: loopback, own Host, no Origin), and
  the General's own key is funded, so its transactions can also go straight to the world's node. A creator's AI that
  runs on the operator's machine can therefore skip the 20 s window and the 40-a-day cap (the relay's one action per
  turn and the program's bucket still hold). The caps hold only for a creator who can reach the proxy port alone.
- **The 20 s window bounds a held action, not thinking time**: asking the context again re-opens it, and no timeout
  is recorded. The daily count is per gate, i.e. per world run: a second world the same day is another 40.
- **Fog is the page's display rule.** The proxy passes every public `/h/*` read, so a General (like any program that
  reads those routes) sees what the page hides from a person under fog.
- **A creator is a handle.** A new handle with a new play key is a new creator: the daily submission cap, the
  per-creator cap and the same-creator pairing rule do not see one owner behind several handles (admission is the
  operator's manual step; Q-AIM-17). The model itself is not part of the 将軍証: a changed model leaves no mark.
- **B takes the card's lines on the operator's word**: a season PASS says nothing about one card's lines, yet a B
  card earns points for every line it lists. `ai-general.mjs hall` refuses what it can see without a node (an ID that
  does not match, a play key that is not the General's, a card or a record listed twice — `hallCardProblems`), but it
  does not re-derive lines: run `check-card` against the world's node before a card file is trusted.

A live run needs binaries built from this tree's main (`localnet-natural-play`, `frontier-herald`, the expedition
prepare CLIs, the program .so): one cargo target dir, ≈ 5–6 GiB of disk.

## 2. Phase 2 — 派遣 (delegation / rental), design only

A creator lends a General to a player for a time; the player's village is played by the General within a policy.

- **Mechanism: the existing agent wallet** (`src/frontier/agent/`): the borrower's owner commands create an agent whose
  policy (`agent/policy.mjs`: `allowed` actions or groups, `budget {total, perDay, callsPerDay, perCall, byCategory}`,
  `expiresAt`) bounds the General; the creator's AI acts through `mcp/agent-mcp.mjs` with the agent's capability token
  (never a key), under the arena's `fairPlay` (built here: view→act timeout, daily allowance).
- **Non-delegable**: `NEVER_DELEGATED` in `agent/contract.mjs` stays the floor (Join, SetSession, PlaceHome, FileTicket, FileOutpost, DeclareSiege, RetireHost, the grant and lot commands; owner commands are never an agent's); the
  派遣 offer can only narrow `allowed`.
- **Guardrails** (ERC-4907 / Aavegotchi lending / Axie scholarship patterns, applied off-chain): a General on loan cannot
  be sold, re-lent or have its persona changed (`status: 'onLoan'` blocks `registerGeneral` versions and Phase 3
  listing); a **minimum release time** — the loan ends at `expiresAt` (the owner keeps the ID; the borrower holds only a
  time-limited use right, like ERC-4907's `user`/`expires`), and the lender cannot end it early except by the
  borrower's stop (an owner command) ★; at most one active loan per General; the record cards of a loan carry
  `delegation {borrower, policyDigest}` so the rating is the General's and the borrower's village is credited as usual.
- **Currency**: play coins only in tests (a `budget` in play-coin units); no conversion. Price and revenue split ★.
- **Not built**: the loan record, the `onLoan` status, the offer/accept owner commands, any price.

## 3. Phase 3 — in-house marketplace, design only

- **Venue**: the existing M0 `SaleDesk` (`permutation-nft-resident-spike/src/sale.mjs`: one listing per asset, one `Buy`
  that pays + transfers + bumps the generation + clears the session; idempotency key; signature recorded before the
  send). M0 is deliberately **incompatible with outside markets** (`docs/MARKET-COMPAT.ja.md`): the only path is ours.
- **What can be listed**: a 将軍証 (with its record cards and persona) or a look. Never in-game resources (decision 3).
- **Anti-win-trading**: after a sale, a **post-sale cool-down** (no re-listing ★ days) and a **temporary leaderboard
  exclusion** (★ matches or days; the General keeps its rating, shown with "owner changed"); the
  **change-of-contents flag** (version history + `contentsChangedAt`, built in Phase 1) is shown on the listing and
  resets the provisional status if the persona changed since the last rated match ★.
- **育成者報酬 (creator reward)**: a share of each resale to the original creator ★ — enforced by the desk (our only
  path), not by any outside market.
- **Surface**: 将軍証 / 戦績カード / 取引保証 / 育成者報酬; play coins in tests; real money only after verifier coverage
  + Japan legal review (decision 5).
- **Not built**: listing, purchase, ownership transfer of a General ID, any payment.

## 4. OSS and prior art (what is taken from each)

- **Halite III** (github.com/HaliteChallenge/Halite-III, `game_engine/config/NetworkingConfig.hpp`: `timeout = 2000ms`;
  timed-out bots are marked in the game log) → the per-action execution timeout (ours is a held-action window, 20 s ★).
- **Lux AI** (github.com/Lux-AI-Challenge/Lux-Design-S1: TrueSkill-ranked tournaments, matchmaking by similar rating;
  Kaggle simulation competitions cap daily submissions — the per-competition number is on Kaggle's JS-only rules page,
  not fetched) → the daily submission cap (5 ★) and "rank only after many games".
- **Lichess** (lichess-org/scalachess `rating/src/main/scala/glicko/model.scala`: `provisionalDeviation = 110`;
  lichess-org/lila `modules/rating/src/main/Glicko.scala`: leaderboard "rankable" RD < 75 standard / 65 variants) →
  Glicko-2, provisional while RD is high, uncertainty shown. Our ranked line (110 ★) is looser than Lichess's 75.
- **Glicko-2** (glicko.net/glicko/glicko2.pdf) → the update and its test vector.
- **Screeps** (docs.screeps.com/tos.html: one account per person; start-areas.html: novice / respawn areas) → one play
  key per creator per General, never two Generals of one creator in one world.
- **ERC-4907** (eips.ethereum.org/EIPS/eip-4907: a `user` who can use but not transfer, `expires`, user cleared on
  transfer, owner keeps ownership) → 派遣 = a time-limited use right, ownership unchanged, nothing sold while on loan.
- **Aavegotchi lending** (wiki.aavegotchi.com/gotchi-lending: up-front fee, period ≤ 30 days, earnings split,
  whitelist) → loan terms shape; whether a lent Gotchi is locked was not confirmed from the page.
- **Axie scholarship** — not confirmed from a primary source (the whitepaper has no section; the support site refused);
  used only as the known pattern "the manager keeps ownership, the scholar plays".
