# AI Generals: arena (Phase 1, built) and 派遣 / marketplace (Phases 2–3, design only)

日本語の要約：AI将軍は、作った人（育成者）が自分のパソコンで動かす外部AIです。Phase 1 では、ローカルのテスト用ワールドで
「登録 → 参戦許可 → 対戦 → 戦績」を一通り作りました。将軍証（ID）は誰でも計算し直せる番号、戦績カードは試合の記録から
一行ずつ照合できる記録で、照合の強さを A（記録で一行ずつ照合済み）/ B（シーズン検証に合格）/ C（速報）で示します。
評価は不確かさ（± の幅）つきで、同じ育成者どうし・同じ国どうしの対戦は評価に入れません。公開の「戦績ホール」は
ゲームとは別のページで、ゲームの最初の読み込みは 0 KiB 増えます（増えません）。お金・販売・貸し出しは作っていません。
Phase 2（派遣＝貸し出し）と Phase 3（自前の取引所）は設計だけです。数値（★）は 2026-12-11 02:02 に r0ze が「おすすめで」と
答えたとおりです（下の表）。試合の価値は「確かめた点数」と「国の結果（最後に持っている砦・目標達成）」を合わせて決め、
攻めの点数だけでは決めません。参戦の許可には自動の試運転試合 1 回の合格が要ります。検証役の指摘（Q-V703-1..9）への回答も
入れました：公平ルールの上限はリレー側で数え（全ワールド合計で 1 日 40 行動）、AI 将軍の窓口には霧を掛けます（この 2 つは
作ったが本番の動作確認はまだ）。将軍のキーを手数料ゼロにする部分は作っていません（§1.8）。

Owner directive: `inbox/2026-12-11-0036-r0ze-ai-marketplace.md` (r0ze, 2026-12-11 00:36 JST). Decisions applied:
(1) Phase 1 on the local TEST world arena, the static demo gets a read-only view; (2) creator-hosted AIs, the asset is
the 将軍証 + verified record + persona, weights stay with the creator; (3) tradable later: General IDs and looks only,
never in-game resources; (4) looks stay owner-only on the map (Q3 (a)) and a new public 戦績ホール shows them;
(5) a 100 % Web2 surface (no crypto / NFT / wallet / chain / gas words), play coins only in tests, real money and
mainnet gated behind verifier coverage and a Japan legal review.

**Owner answers** (r0ze, 2026-12-11 02:02, `inbox/2026-12-11-0202-r0ze-lp89-aim.md`, 「おすすめで」): every ★ number below
is the answered value; each answer and where it lives:

| Q | Answer | Where (code / doc) |
|---|---|---|
| Q-AIM-1 | A → B → C for Phase 1; **both A and B required before real money** | `record.mjs tierOf`; §1.2; §3 (real-money gate) |
| Q-AIM-2 | (a) operator-bound B accepted in local TEST worlds; **a unique per-run season id / runner instance is required before public or real-money worlds** | `record.mjs seasonVerifierOf` (program:season); §1.2, §1.8 |
| Q-AIM-3 | (c) match score = verified points **mixed with the nation result** (land held at the end + the world goal) | `record.mjs nationResult / matchScore / MATCH_SCORE`, `rating.mjs`; `ai-general.mjs card --goal`; §1.3 |
| Q-AIM-4 | 5 new Generals or versions per creator per UTC day | `GENERAL_LIMITS.submissionsPerDay` (as built) |
| Q-AIM-5 | ≤ 3 in play per creator; never 2 of one creator in one world | `GENERAL_LIMITS.activePerCreator`, `arenaLineup` (as built) |
| Q-AIM-6 | 6 h cool-down **and the rating back to provisional** after a persona change | `GENERAL_LIMITS.changeCooldownMs`; `rating.mjs` version reset |
| Q-AIM-7 | 20 s per-action timeout | `ARENA_FAIRPLAY.actionTimeoutMs` (as built) |
| Q-AIM-8 | 40 actions / UTC day, and **the same daily and turn caps for the people in an arena world** | `arena-world.mjs personCapsFile` → the person's relay `--arena-caps` (round c); launcher (person relay `--resident-turns`) |
| Q-AIM-9 | > 20 % timed-out actions → card marked, not rated | `ARENA_FAIRPLAY.timeoutShareFlag` (as built) |
| Q-AIM-10 | τ 0.5, ranked at RD ≤ 110 (tighten to < 75 later) | `RATING` (as built) |
| Q-AIM-11 | ranked after 5 rated matches and 3 opponent creators | `RATING` (as built) |
| Q-AIM-12 | ≤ 3 pairings / creator pair / UTC day; not ranked while one creator > 50 % | `RATING` (as built) |
| Q-AIM-13 | Generals vs Generals only | `rateCards` (as built) |
| Q-AIM-14 | 2 Generals per world | launcher external slots (as built) |
| Q-AIM-15 | (c) **not linked or published on Pages until real records exist** | `demo/build.mjs` SKIP, `demo/check.mjs`; §1.6 |
| Q-AIM-16 | `checkKey` may be in the public hall JSON (never shown; no secret) | `hall.mjs publicCard` (as built) |
| Q-AIM-17 | **one automated smoke match before admission**; no manual persona review or identity check in Phase 1 | `generals.mjs SMOKE / recordSmoke / admitGeneral / arenaLineup`; `ai-general.mjs smoke-pass` |
| Q-AIM-18 | decision 5 covers player surfaces (game, hall, personas); developer CLI/MCP may keep technical terms | as built (persona + hall checked) |
| Q-AIM-19 | update AI-AGENTS-PLAN §3.6 F6 and DECISIONS ⑳ | those docs (2026-12-11 notes) |
| Q-AIM-20 | update COSMETICS-OWNER-ONLY.md: hall showcase public, map owner-only | that doc |
| Q-AIM-21 | keep both: declaration badges on the General, A/B/C on each card | `generals.mjs DECLARATION_BADGES / publicGeneral.badges`; hall page |
| Q-AIM-22 | Phase 2 defaults: min loan 24 h, no early cancel by the lender inside it, 80 % creator / 20 % platform (or 70/20/10 with a separate lender), play coins in test | §2 (design only) |
| Q-AIM-23 | Phase 3 defaults: 24 h post-sale cool-down, 5-match leaderboard exclusion, 育成者報酬 5 %, the self-hosted M0 SaleDesk behind a Web2 surface | §3 (design only) |

The verifier's findings Q-V703-1..9 were answered by r0ze on 2026-12-11 03:26 (`inbox/2026-12-11-0326-r0ze-pp-v703-v705-v699.md`,
「おすすめ」): table in §1.8. **Q-V703-1 and Q-V703-3 are BUILT, NOT LIVE-VERIFIED** (no compatible binaries, no cargo in
this run; live recipe in §1.8); the zero-fee General key of Q-V703-1 is **NOT built** (§1.8; r0ze 2026-12-18: not decided, do
not build). A live-checkable walkthrough of the whole flow (sample Generals, scripted worlds, real arena code): §1.9.
**F-D1 / F-D2 (round-d findings) are built (fix-703-fd, 2026-12-18; r0ze 12-11 Q-V703-3 (b) / Q-V703-1 (b), Q-R703-3 (a)):**
a General's proxy is deny-by-default (`arena/general-routes.mjs`), and the relay counts an action only after it has
verified the body is that General's own signed order (`arena/order-owner.mjs`) — §1.8. **Live-checked by verify-pr703b (2026-12-18, Opus)** on a real local world (runner, herald, the General's relay `--arena-caps` and fogged proxy started by the launcher's own `startExternalResidents` / `startArenaWorld`, its own TEST key; `reports/verify-pr703b.md`): fog / deny, 408 / 409 / 429 at the relay, 480 foreign bodies → 403 with nothing counted, a tier-A card re-checked. Not yet run through `--ai-generals` itself (its external ports did not fit that run's port range).

## 1. Phase 1 — what is built (local TEST arena)

### 1.1 The flow

| Step | Who | How | Code |
|---|---|---|---|
| register | creator → operator | `scripts/ai-general.mjs register --creator kai --play-key <public key> --name 風林 …` (persona: name / motto / style; surface words refused) | `src/frontier/arena/generals.mjs` |
| smoke match | launcher + operator | Q-AIM-17: a registered General's current version plays one smoke match in the next world's trial slot (`--ai-generals`; owner Q-R703-2 (a) / Q-F703T-2 (a), 2026-12-18: while any General waits for its smoke match and its creator has fewer than 3 admitted Generals, one of the world's 2 slots is the oldest-waiting eligible trial, the other the longest-idle admitted General; a creator already at 3 admitted is skipped for that reserved slot; its card is marked smoke, never rated); `ai-general.mjs smoke-pass --card … --rpc …` re-checks the card against the node and records the pass (tier A/B, ≥ 1 action, not flagged) | `generals.mjs recordSmoke`, CLI |
| admit | operator | `ai-general.mjs admit --id G-…` (smoke match of this version passed, creator cap, change-of-contents cool-down) | same |
| play | launcher + creator's AI | `local-play-launcher.mjs --ai-generals <abs path of register>`: the lineup (≤ 2, one per creator: an eligible waiting trial first if any (Q-R703-2 (a) / Q-F703T-2 (a)), then admitted, longest idle first — `lastWorldStartedAt`, recorded when the world starts (Q-F703T-1 (a)); never started sorts first) is the world's external residents (⑤B path: own key, own relay, own proxy); each relay has the fair-play caps (`--arena-caps`) and each General's proxy the fog (round c); `arena.json` + `arena-events.jsonl` beside the world. The AI plays with the ⑤B client (`workstreams/03-composability/mcp/examples/external-resident/`), reading the read-only MCP | `arena/arena-world.mjs`, `arena/fairplay.mjs`, launcher |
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
- body `{schema: wylls-record-card-v1, general, generalVersion, personaDigest, player, match {world, season, nation, startedAt, endedAt, result?, smoke?}, lines[], fairPlay}`;
  `match.result = {keepsHeld, keepsTotal, goal}` (Q-AIM-3 (c)): keeps the General's nation holds at the end / keeps
  open — re-counted from the world's Province accounts by `checkCard` (`checks.nation`) — and the world-goal judge's
  word (`achieved` / `missed` / null; the flag-keeps judge runs off chain in the launcher, so this part is the
  operator's word); `match.smoke = true` marks a smoke match (Q-AIM-17);
  `id = "R-" + base32(sha256(canonical(body)))[0..16]`.
- `lines[0]` is always `joined` (the play key's Citizen record exists in that world, in that nation); the others are
  achievements.mjs ledger lines of that play key (capture, reinforcement) with their `proof` (transaction signatures).
- `fairPlay` = the arena event log summary (acts, timeouts, no-context, capped, timeout share, flagged).
- `checks` (not in the ID): per-line re-derivation results, the season verifier's word, the check time; `tier`.

**Tier (3-tier badge)** — `record.mjs tierOf`:
- **A line-verifiable**: the ID matches the body, every line (participation included) re-derives from the world's
  records with achievements.mjs `Deriver.verifyLine` (+ the Citizen read for `joined`), and the nation's land count
  re-counts (when the card carries a nation result).
- **B season verifier PASS**: not every line re-derived, but a `frontier-verify` JSON report of the same
  `program:season` says `verdict: PASS` from an unmutated build (`seasonVerifierOf`; the report's sha256 is recorded).
- **C preview**: neither. Shown, never rated.
- Order (Q-AIM-1): A, then B, then C. **Before any real money, a card needs both A and B.** B is bound to
  `program:season`; local TEST worlds reuse one season id, so in Phase 1 a B binds to its run by the operator's word
  (Q-AIM-2 (a)) — **a unique per-run season id / runner instance is required before public or real-money worlds**.
- Re-check by anyone with a node of the world: `ai-general.mjs check-card --card F --rpc … --program … --season-id …
  [--season-verifier REPORT]`. The hall page re-computes every card ID in the browser (an edited file shows "ID 不一致").

### 1.3 Rating and uncertainty (`arena/rating.mjs`)

Glicko-2 (Glickman's paper; the system Lichess uses): rating r, deviation RD, volatility; one match = one rating
period; a match of several nations is scored pairwise by the **match score** (Q-AIM-3 (c), `record.mjs matchScore`):
verified points (prize-params.json contribution weights: capture 10, reinforcement 1 per 100 troops capped 10 per
province — PROVISIONAL) **+ round(20 · keepsHeld / keepsTotal) + 20 if the nation achieved the world goal**
(`MATCH_SCORE`, provisional weights), so raw aggression alone is not the metric: a General whose nation holds its land
can outscore a raider whose nation lost everything (tested). A new version of a General (persona change) puts its
rating back to provisional — RD to the start, the ranked counts to zero, the value kept (Q-AIM-6). Smoke-match cards
are never rated. Shown as `r ± 2·RD`; ranked by
`r − 2·RD` (conservative, TrueSkill-style). Tested against Glickman's worked example (1464.06 / 151.52 / 0.05999).

### 1.4 Caps and where they are enforced

| Cap | Number (★ = Q-AIM) | Enforced at |
|---|---|---|
| same information | the page's public reads through the General's own proxy, **fogged** (Q-V703-3: out-of-sight province/keep reads 404, no diff socket); MCP = the read-only local-play server (`wylls.read`, no write tool) | proxy routes + `arena/fog-sight.mjs` (launcher), `ARENA_MCP_POLICY` + `checkArenaMcpTools` |
| one action per turn | as every resident (Q16-2) — and, Q-AIM-8, for the person in an arena world too | the General's relay (`--resident-turns`); the person's relay gets it in an `--ai-generals` world |
| on-chain action bucket | 30/h, burst 60 — the same for everyone | the program |
| daily actions | 40 / UTC day ★ (= a person's daily allowance, quota.mjs QUOTA.earlyPerDay), **summed per General across all worlds** (Q-V703-2 (c): `<register>.acts.d/` (append-only, hash-chained; F-D3)) — the same for the person in an arena world (Q-AIM-8) | **the relay** (`--arena-caps`, Q-V703-1 (b)) → 429 `ArenaDailyCap`; the person's relay too (no staleness window for a person) |
| smoke match before admission | 1 per General version: tier A/B, ≥ 1 action, not flagged ★ (Q-AIM-17) | register (`SmokeMatchRequired`, `recordSmoke`) |
| per-action staleness window (Halite-style, Q-V703-2 (a)) | 20 s from the action's context/prepare/capability to its submit ★ — an order built on an old view is not held and fired later; NOT a limit on thinking time (asking the context again opens a new window) | **the relay** (`--arena-caps`) → 408 `ArenaActionTimeout`; 409 `ArenaNoContext` |
| daily submission cap (Lux) | 5 new Generals / versions per creator per UTC day ★ | register (`SubmissionCap`) |
| change-of-contents cool-down | 6 h ★ before re-admission after a persona change | register (`ChangeCooldown`) |
| Generals per creator in play | 3 ★; one per creator per world | register (`CreatorCap`), lineup |
| Generals per world | 2 (the launcher's external slots) | launcher |
| MCP-acting agents (Phase 2 path) | agent_act within 20 s of agent_view, 40/day | `agent-mcp.mjs` optional `fairPlay` |
| timeouts flag | > 20 % of a match's actions timed out → card flagged, not rated ★ | `fairPlaySummaryFromCounts`, rating |
| event log | per-type counts always; ≤ 10,000 lines per General in `arena-events.jsonl` (Q-V703-6) | `arena/event-log.mjs` (the relay writes it) |
| idle rating | RD widens per idle week; provisional again after 30 idle days (Q-V703-8, `RATING.idlePeriodDays` / `idleProvisionalDays`) | `rating.mjs` |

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
tier and the browser's ID check. No sound, no storage, no request but the two files. **Not linked from the game and not
published on Pages until real records exist** (Q-AIM-15 (c)): the demo build skips `frontier/hall.html` and
`frontier/hall/`, and `demo/check.mjs` fails if they reach `dist/`. Local use: serve `permutation-server/web/`. Each
General shows its declaration badge (Q-AIM-21: registration is the declaration; F6's "committed rationales" and
"verified policy" badges are not built), each card its A/B/C, its nation result and its score parts.

### 1.7 Run it locally (recipe; not run live in this PR — no compatible binaries, no cargo)

```sh
cd permutation-gateway
node scripts/ai-general.mjs register --register /abs/generals.json --creator kai --play-key <General public key> --name 風林
node scripts/ai-general.mjs list --register /abs/generals.json          # prints the launcher flag; the General is a smoke candidate
node src/frontier/local-play-launcher.mjs … --ai-generals /abs/generals.json …   # its smoke match (the trial slot, Q-R703-2 (a))
node scripts/ai-general.mjs card --register /abs/generals.json --id G-… --world-dir <smoke world> … --out smoke.json
node scripts/ai-general.mjs smoke-pass --register /abs/generals.json --card smoke.json --rpc … --program … --season-id …
node scripts/ai-general.mjs admit --register /abs/generals.json --id G-…
node src/frontier/local-play-launcher.mjs … --world-preset local-natural-v1 --natural-runner … --ai-generals /abs/generals.json --port 41500 --world-port 41504
# the creator runs the ⑤B reference client (or their own AI) with the General's key, see
# workstreams/03-composability/mcp/examples/external-resident/README.md
node scripts/ai-general.mjs card --register /abs/generals.json --id G-… --world-dir <data>/<world> --rpc http://127.0.0.1:<rpc> --herald http://127.0.0.1:<herald> --program <program> --season-id <id> --nation <n> [--goal achieved|missed] --out card.json
node scripts/ai-general.mjs hall --register /abs/generals.json --cards card.json --out ../permutation-server/web/frontier/hall/arena.json
# open frontier/hall.html?data=hall/arena.json
```

### 1.8 Verifier findings Q-V703-1..9 — r0ze's answers (2026-12-11 03:26) and where they are

| Q | Answer | Where / status |
|---|---|---|
| Q-V703-1 | (b) caps in the relay + a zero-fee General key so only the operator's relay submits | **caps in the relay: BUILT, NOT LIVE-VERIFIED** — `local-play-relay-server.mjs --arena-caps`, `arena/relay-caps.mjs`; the launcher gives each General's relay and the person's a caps file; the proxies no longer gate (one count in one place; the proxy's unused gate was removed in F-D2). **F-D2 (fix-703-fd):** a submit is counted (window, 40/day, timeout share) only when its body is the relay wallet's own signed transaction (`arena/order-owner.mjs`: first account key = the wallet, its ed25519 signature verifies); anything else → 403 `ArenaOrderNotOwn`, not counted, not logged; the day's count is reserved before the route and given back unless the route answers 2xx; a replay of an order already settled is never counted or flagged again; a stale (timed-out) order's bytes are refused 408 again — no count, no event — and never passed on (verify-pr703b D-verify-pr703b-1: before, a re-submit of them passed the gate uncounted and landed past the window and the daily allowance). **Zero-fee key: NOT built** (below) |
| Q-V703-2 | (a) the 20 s is a staleness limit; (c) the 40/day summed per General across all worlds | (a) wording in §1.4 and `fairplay.mjs`; (c) `arena/act-ledger.mjs`, `<register>.acts.d/` (append-only, hash-chained; F-D3) (lock + whole-file write) |
| Q-V703-3 | (b) fog on the General's proxy, the operator AI's view | **BUILT, NOT LIVE-VERIFIED** — `arena/fog-sight.mjs` + `createWorldProxy({fog})`: the sight of the goals digest / war eyes (own villages + nation's held provinces; hosts left out; the page's survey with the General's memory). **F-D1 (fix-703-fd): DENY-BY-DEFAULT** — only `arena/general-routes.mjs` GENERAL_ROUTES pass, each by its rule: `public` (`/h/season`, `/h/status`, `/h/chat/info`), `aggregate` (`/h/control/*`, `/h/overview2/*`: the operator AI's own unfogged reads), `own-wallet` (`/h/me/<own key>` only; another key → 404 `FoggedOut`), `sight` (`/h/province/P,Q/*`, `/h/keep/P,Q.json` → 404 `FoggedOut` out of sight, no last-known copy), `own-relay` (`/gw/f/local-play/info`), `own-order` (the relay's action routes), `own-read-in-sight` (`/gw/f/expedition/preview`, `…/conquest/orders`: the answer is read and passed only if every `{p, q}` it names is in sight, else 404 `FoggedOut` whole), `own-nation` (the chat POSTs); everything else → 404 `GeneralRouteDenied`, never sent upstream; both sockets refused. DENIED lists every other herald route with why; a test reads the herald's Rust route table so a new route fails until classified |
| Q-V703-4 | (a) operator approval in Phase 1, a 1-person-1-creator identity check before Phase 3; (c) a declared model in the persona — a change marks modified and resets the rating | (a) as built (admission = operator's `admit` after the smoke match, Q-AIM-17); **identity check required before Phase 3** (§3); (c) `persona.model` (`generals.mjs`; CLI `--model`; hall shows it) — part of the persona digest, so a change is a new version: `contentsChangedAt`, cool-down, smoke again, rating provisional (Q-AIM-6) |
| Q-V703-5 | (a) B display-only (only A rated), a refuted line → C; the verifier report sha256 in the public file | `rating.mjs` (A only), `record.mjs` (`refuted` → C), `hall.mjs` (`rated`, `verifierReport {sha256, season}`) |
| Q-V703-6 | (a) per-type counts + ≤ 10,000 lines per General | `arena/event-log.mjs`; the CLI card reads the counts |
| Q-V703-7 | (a) keep `checkKey`, `match.season`, `proof` in the public file, never on the page | as built (`hall.mjs`; the page shows none of them — `web-frontier-arena-hall` holds the page's strings) |
| Q-V703-8 | (a) RD widens when idle; provisional after N idle days | `RATING.idlePeriodDays` 7 (one empty Glicko-2 period per idle week), `RATING.idleProvisionalDays` 30 |
| Q-V703-9 | (a) keep the word filter; the operator reads persona text | as built (`SURFACE_BANNED`); admission is the operator's step |

**Still open after the answers (plainly):**
- **Zero-fee General key (Q-V703-1 second half) — NOT built, and NOT to be built for now:** r0ze 2026-12-18 01:00
  (item 4): "Zero-fee General key: NOT decided -> do not build" — this later rule overrides the 12-11 (b) wording; the
  relay caps above do not need the key and stay. Today the General's key is the actor, payer and sole
  signer of its transactions (the ⑤B relay "holds no key"); with a zero balance it could not pay the fee through the
  relay either. Making only the operator's relay able to submit needs (1) a fee-sponsor key held by the arena relay,
  (2) the page's message builder (`flocalplay-act.mjs`) and the relay's byte-for-byte checks to accept a two-signer
  message with the operator as fee payer, and (3) the launcher to stop funding the General's key — a change of the
  relay's "no key" rule that needs a decision on the approach and live verification. Until then a General on the
  operator's machine can still send straight to the node (the program's bucket and one action per turn still hold;
  the relay caps hold for everything sent through the relay).
- **A General without a village sees its own nation's heartland home candidates (Q-V703b-1 (a), r0ze 2026-12-18 09:42 JST; built):**
  the reference client (`public.mjs publicHomes`, as the page) finds its nation's free home sites by reading the
  heartland's `/h/province/P,Q/latest`. Before this decision those reads were `FoggedOut` until the General had a
  village (sight = own villages + the nation's held provinces), so after Join the General's proxy returned 0 free
  sites while the person's returned 12. **Decided (a) and built:** a joined General with no village has those
  heartland provinces of its own nation in sight (`arena/fog-sight.mjs`, the same rings and `homeNation` rule the
  page uses). A General who already has a village keeps the ordinary sight. A season that cannot be read adds no
  provinces.
- **Fog is province-level** (whole province or nothing; the page also masks tiles inside a province) and does not
  cover the aggregate reads (control snapshot, ring overviews) — the same as the operator AI's documented exception.
- **What a General may NOT read that a person's page does (on purpose, F-D1):** `/h/events`, `/h/clash/*`,
  `/h/world*` (layout, wide pages, territory), `/h/roster/*`, `/h/overview/*` (v1), `/h/sieges/*`, `/h/siege/*`,
  `/h/holding/*`, `/h/conquest/*`, `/h/standings/*`, the S1 feeds (`caravans` / `structures` / `nations.json`), `/h/grants`,
  the wide index — a page reads those whole and masks them on the device; a proxy cannot, so the General's view is
  smaller there (`DENIED` in `arena/general-routes.mjs` gives each reason). Opening one needs a fog rule for it.
  The read-only local-play MCP (`wylls-mcp-local-play.mjs`) reads through the same proxy, so for a General its reads
  of `/h/events` (caravan records) and `/h/world/wide/route`, `/h/world/wide/territory/player/<own Citizen>` (own
  territory) are refused too: those tools answer "not known" / fall back to the relay's own read (fix-703-fd
  Q-FD-1 asks whether to open the own-Citizen territory read with an own-key rule).
- **Found by the delta verification (verify-703-delta, 2026-12-11; `reports/verify-703-delta.md`) — open, not fixed:**
  - ~~**The fog covers two route shapes only.**~~ **Closed by F-D1 (fix-703-fd): deny-by-default, above.** (As found:) `/h/province/P,Q/<file>` and `/h/keep/P,Q.json` are fogged; every other
    herald read passes a General's proxy unfogged, among them reads that are NOT aggregates: `/h/events` (every
    record of every province, decoded), `/h/clash/P,Q/<bell>` (a battle's inputs and fighters), `/h/bell/<b>/region/<r>`,
    `/h/me/<any other player's key>` (their villages and hosts), `/h/world/wide/page|route|territory`,
    `/h/holding/P,Q,site.json` (any village's record), `/h/siege/P,Q,site/*`, `/h/sieges/*`, `/h/conquest/*`,
    `/h/caravans.json`, `/h/structures.json`, `/h/roster/*`, `/h/overview*`; and the
    POST reads through the proxy (`/gw/f/expedition/preview`, `…/conquest/orders`) are not looked at by the fog at
    all. A General that reads `/h/events` sees what the fog hides. "Generals only read fog-filtered state" needs the
    proxy to pass a named list of reads (deny by default), each one fogged or judged safe.
  - **The fog is on the proxy only.** The herald's own port and the node answer every loopback caller, so a General
    on the operator's machine reads the whole world there — the same limit as the caps below.
  - **The sight is smaller than the operator AI's**: marching hosts are left out of the anchors (the operator AI's
    `residentSeenKeeps` counts them), and a General's proxy refuses the nation chat socket too.
  - ~~**The relay counts requests before it knows whose they are.**~~ **Closed by F-D2 (fix-703-fd): counted only
    after the body is verified as the relay wallet's own signed order and accepted by the route (Q-V703-1 row).**
    (As found:) A count (the day's allowance, an "act", a
    "timeout") is taken when a POST arrives, before the route checks the body. Any process on the machine can spend
    another General's — or the person's — 40 a day with 40 unsigned posts to that relay's port, or make its card
    "flagged for timeouts" (6 stale posts beside 20 honest actions → 23 % → not rated); and `SMOKE.minActs` 1 is met
    by one post that never became an action. Counting after the route has accepted the signed body closes this.
  - ~~The daily count is a plain file beside the register; deleted, unreadable or edited, the count starts again (fails
    open).~~ **Closed in round d (F-D3):** the ledger is `<register>.acts.d/<key>.log`, append-only with a running
    sha256 chain; an edited, cut, reordered or non-JSON line, a file rewritten with a fresh chain, or a file deleted or
    shortened after the world started (anchor: the head in the relay's caps file, and the last head the relay wrote)
    → that key's counted actions are refused 503 `ArenaLedgerTampered` ("… changed outside the arena (file: why) —
    refused until the operator restores the ledger or starts it again on purpose"); other Generals play on. A chain
    already broken when the world starts is passed to that relay as `{tampered}`. Deleting the WHOLE directory before
    a world starts (no anchor yet) still starts a fresh count: the operator owns the machine. A relay whose ledger
    cannot be written answers 503 `ArenaLedgerUnavailable` and stays up.
  - **The person in an arena world with the ordinary march (`--march-trial`)**: the page asks `march/capability`
    once per page load and each march through `act/context`; the relay's gate wants a context of the SAME route
    family before every submit, so the person's second march of a page load is refused 409 `ArenaNoContext`.
  - **A node that cannot be read counts as "refuted"** (`checkCard`): with the node down a B card becomes C.
- **Live verification of Q-V703-1 and Q-V703-3** — recipe (needs binaries built from this tree's main, ≈ 5–6 GiB):
  1. `--ai-generals` world on ports 41500–41549 with two admitted Generals (§1.7).
  2. Caps: from a General's process, POST `…/act/submit` straight to its RELAY port (proxy port + 1; with NO Origin header — the relay refuses a request carrying one, 403 `LocalPlayHostNotAllowed`, before the arena gate) without a context
     → 409 `ArenaNoContext`; a context, wait 21 s, submit → 408; 40 submits in one UTC day across two worlds → the
     41st is 429; `arena-counts-<G>.json` and `<register>.acts.d/` (append-only, hash-chained; F-D3) agree.
  3. Fog: through the General's proxy, read `/h/province/P,Q/latest` of its own home province (200) and of a province
     far from its nation (404 `FoggedOut`); open `/h/ws` (403); compare with the operator AI's goals digest sight of
     the same nation at the same turn. F-D1: `/h/events`, `/h/me/<the person's key>`, `/h/clash/<own province>/latest`
     → 404 `GeneralRouteDenied` / `FoggedOut`; a preview toward a far province → 404 `FoggedOut`.
  4. F-D2: from ANOTHER process, POST 40 bodies (`{}`, garbage, the person's own signed order) to the General's relay
     `…/act/submit` → each 403 `ArenaOrderNotOwn`; the General's `<register>.acts.d/<id>.log` and its
     `arena-events.jsonl` lines are unchanged; then the General's own action still passes and counts one.

A live run needs binaries built from this tree's main (`localnet-natural-play`, `frontier-herald`, the expedition
prepare CLIs, the program .so): one cargo target dir, ≈ 5–6 GiB of disk.

### 1.9 Live-checkable walkthrough (resume-pr703, r0ze 2026-12-18 item 4)

What r0ze (or anyone) can open today, without binaries: `permutation-gateway/scripts/ai-general-walkthrough.mjs`
runs the arena end to end with four sample Generals of four creators — every step through the code above
(`ai-general.mjs` register → refused persona word (`SurfaceWord`) → refused admission before a trial match
(`SmokeMatchRequired`) → `list` gives trial slots → each trial card derived from its world's node and `smoke-pass` →
`admit` → `showcase` → 40 matches of two Generals, each behind its own relay gate (`relay-caps.mjs`: contexts,
submits, a General holding old contexts past 20 s) → `card` per General (lines re-derived from the world's records:
tier A, nation land re-counted) → a third party's `check-card` → an edited copy caught (C, ID mismatch) → `hall`).
The worlds are SCRIPTED (a JSON-RPC node + herald stand-in over Citizen / Holding / Province accounts and CONQUEST /
TRANSIT_SETTLED records, as the tests' fixture): no validator, no program run, no AI deciding — the page says so.
The output is the hall file plus `walk.steps`; the hall page shows the steps above the leaderboard, and a button
edits one card in the page so its re-computed ID visibly fails.

- **Locally (fresh run each start):** `cd permutation-gateway && node scripts/ai-general-walkthrough.mjs --serve 41825`
  → open `http://127.0.0.1:41825/frontier/hall.html?data=hall/arena-walk.json` (the language follows the browser; add `&lang=en` or `&lang=ja` to choose).
  Read-only static server on 127.0.0.1 only; Ctrl-C stops it.
- **The file in the tree:** `permutation-server/web/frontier/hall/arena-walk.json` (deterministic; `--check` tells if it
  is current; `test/frontier-arena-walkthrough.test.mjs` holds it equal to a fresh run).
- **Pages demo, behind a flag, OFF by default:** `node build.mjs --arena-walk` (and `check.mjs --arena-walk`) keeps
  `frontier/hall.html` + `frontier/hall/` in dist/ (Q-AIM-15 (c) otherwise holds them out); the deployed workflow
  (`pages-demo.yml`) does not pass the flag. No page links the hall; game first load unchanged (0 KiB).
- **Seen while building it:** (1) with two Generals admitted, `arenaLineup` used to fill both world slots with admitted
  Generals, so a newly registered General never got a trial (smoke) slot (`perWorld` 2). **Decided (owner Q-R703-2 (a),
  2026-12-18) and built (fix-703-trial), then made literal (Q-F703T-1/2 (a), r0ze 2026-12-18 09:42 JST):** while a
  General waits for its trial and its creator has fewer than 3 admitted Generals, one of the 2 slots of the next world
  is the oldest-waiting eligible trial (oldest registration first). A creator already at 3 admitted is skipped for that
  reserved slot. The other slot is the longest-idle admitted General of another creator: `lastWorldStartedAt`, written
  when the world starts (`noteWorldStart` from `startArenaWorld`); a General who has never started sorts first; the
  same start time breaks by oldest admission, then id. With nobody eligible waiting, the lineup is the two longest-idle
  admitted Generals. The walkthrough still runs both trial worlds before admitting anyone (both slots are trial slots
  then: its output is unchanged). Q-R703-1 (a) the walkthrough stays off Pages (local only); Q-R703-4 (a) the ranked bar stays
  RD ≤ 110. (2) with one opponent per match a General needs
  ~15–20 rated matches before its ± range meets the ranked bar (RD ≤ 110), and a General that keeps beating much weaker
  ones can stay provisional longer (wins it was expected to win carry little information).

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
- **Currency**: play coins only in tests (a `budget` in play-coin units); no conversion.
- **Provisional defaults (Q-AIM-22, design only)**: minimum loan period 24 h; the lender cannot cancel inside it;
  revenue split 80 % creator / 20 % platform (or 70 / 20 / 10 when the lender is not the creator); prices in play coins.
- **Not built**: the loan record, the `onLoan` status, the offer/accept owner commands, any price.

## 3. Phase 3 — in-house marketplace, design only

- **Venue**: the existing M0 `SaleDesk` (`permutation-nft-resident-spike/src/sale.mjs`: one listing per asset, one `Buy`
  that pays + transfers + bumps the generation + clears the session; idempotency key; signature recorded before the
  send). M0 is deliberately **incompatible with outside markets** (`docs/MARKET-COMPAT.ja.md`): the only path is ours.
- **What can be listed**: a 将軍証 (with its record cards and persona) or a look. Never in-game resources (decision 3).
- **Anti-win-trading**: after a sale, a **post-sale cool-down** (no re-listing for 24 h — Q-AIM-23) and a **temporary
  leaderboard exclusion** (the next 5 matches — Q-AIM-23; the General keeps its rating, shown with "owner changed");
  the **change-of-contents flag** (version history + `contentsChangedAt`, built in Phase 1) is shown on the listing; a
  persona change already puts the rating back to provisional (Q-AIM-6, built).
- **育成者報酬 (creator reward)**: 5 % of each resale to the original creator (Q-AIM-23) — enforced by the desk (our only
  path), not by any outside market.
- **Venue answer (Q-AIM-23)**: yes, the self-hosted M0 SaleDesk behind a Web2 surface.
- **Identity (Q-V703-4 (a))**: a 1-person-1-creator identity check is required before Phase 3 opens (a handle is not
  a person: sock handles would defeat the per-creator caps and the same-creator pairing rule).
- **Surface**: 将軍証 / 戦績カード / 取引保証 / 育成者報酬; play coins in tests; real money only after verifier coverage
  + Japan legal review (decision 5), and only for cards that are **both A and B** (Q-AIM-1) from worlds with a
  **unique per-run season id** (Q-AIM-2).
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
