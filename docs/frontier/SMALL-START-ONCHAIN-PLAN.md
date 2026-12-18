# Small start + action-driven +1 tile — on-chain plan (Phase 2)

Status: **PLAN, nothing built.** Owner decision r0ze 2026-12-10 11:15 JST
(`wylls-grok-state/inbox/2026-12-10-1115-r0ze-small-start-plus1-tile.md`):
ultra-compact start (1 owned tile, 1 buildable tile, sight radius 1), +1
owned tile per completed building and per arrived march (free, at most 3
per turn, counts toward cost scaling and upkeep, AI parity), manual
「1マス取る」 unchanged (10 ore, 1 per turn). Phase 1 (demo) is built
separately (`grok/small-start`). This document is Phase 2: how the
program, verifier, keeper, herald, page and AIs get the same rules
**without changing live World 3**.

Code wins over docs. Every citation below is to `origin/main` 83cc44516.
`web/frontier/…` means `permutation-server/web/frontier/…`; Rust paths
without a crate prefix under `proc/` are `permutation-frontier/src/proc/`.
Open owner questions are **Q-SSC-n** (§7); doc↔code mismatches are
**D-small-start-chain-n** (§8).

---

## 0. The short answer

1. **On chain, tile territory exists only on wide land** (ring ≥ 129,
   `FIRST_WIDE_RING`, `frontier-abi/src/world_index/land.rs:72`;
   refused below it at `permutation-frontier/src/proc/wide_territory.rs:235`).
   A player's **first home** is a legacy heartland holding with **no tile
   record at all** (`proc/citizen.rs:1282-1539` writes none). A **wide
   village** already starts with exactly **1 owned tile**: its site tile,
   which must be owned before WideClaimSite (`wide_territory.rs:648-689`).
   So "1 owned at start" is already true on chain for every wide village;
   what the first home should get is Q-SSC-1.
2. **"Buildable 1 tile" and "sight radius 1" are not chain rules today.**
   On-chain Build takes only an item number, buildings are not placed on
   tiles (`proc/holding.rs:824-907`; BUILDINGS-ON-TILES.md:10-17, Q-BLD-12).
   Sight/fog is page code (`web/frontier/map/survey.mjs:14-56`,
   `map/fog.mjs`). `Tier::worked_radius` (`permutation-rules/src/frontier/holding.rs:109-116`)
   feeds only the opt-in land preview's village disc (`permutation-rules/src/frontier/land.rs:351`).
   **Do not change `worked_radius`** — it is in `devnet-playable-sbf`
   (`permutation-frontier/Cargo.toml:174` → `land-preview`) and would change
   World 3's FoldLand results.
3. ★ **Recommended design**: one new instruction **WideTerritoryGrow
   (0xDC op 17, provisional)** that turns an *earned credit* (a completed
   building in a wide village, or a resolved march arrival on wide land)
   into one free tile chosen by a **pure, shared, deterministic function**.
   It touches **no existing instruction** (Build, WideEconomy, WideResolve,
   WideSettleTransit, WideClaimTile stay byte-identical), creates **no new
   account** (the tile's province record already exists by construction),
   and runs only in worlds whose province trailer says **TerritoryRule::V2**
   (new byte 2). World 3's provinces hold byte 1 → every new path refuses
   there.
4. ★ Ship it **inside the World 4 bundle** (new program id, Q-W4B-1 (a),
   still unanswered) as item **K**; the rule-byte gate keeps it World-3-safe
   even if r0ze later chooses an in-place upgrade.

---

## 1. Code map (what fixes today's start and territory)

| Area | Where (code) | What it does today | Touched by the plan? |
|---|---|---|---|
| Home founding | `proc/citizen.rs:1282-1539` (PlaceHome 0x38), `founded_holding` `:1612-1625`, kit `permutation-rules/src/frontier/catalog.rs:139` | Hamlet + starter kit; writes Holding, Citizen slot 1, site; **no territory**; starter host only if Season byte 85–86 > 0 (`:1513-1530`; World 3 = 0) | Only if Q-SSC-1 (b)/(c) |
| Worked radius | `permutation-rules/src/frontier/holding.rs:109-116` (1/2/2/3); only caller land kernel `land.rs:246-353` via FoldLand 0xCD `proc/land.rs` (feature `land-preview`) | Nation "village land" disc in the land preview (legacy land) | **No** (World 3 risk) |
| Wide holding | `frontier-abi/src/world_index/holding.rs:325-354` (`wide_holding`, 1,344 B; trailer RSV 7 B at +57, RSV_7 1 B) | Wide village record | Yes: 2 B of trailer RSV = `grow_credited` (V2 only) |
| Holding v2 | `frontier-abi/src/v2/layout/player.rs:93-135` (1,280 B) | No free reserved bytes (RSV_1258 = research mask, `proc/holding.rs:438-517`) | No |
| Building completion | `proc/holding.rs:877-878` (queue item with `done_at`), kernel `Holding::settle` `permutation-rules/src/frontier/holding.rs:720-776` | **Lazy**: applied, back-dated, by whatever instruction next settles the holding; no event, no crank | No (read only) |
| Built copies | `proc/holding.rs:642-662` `copy_number` | Copies = (production − tier base)/rate per item + queued | Reused to count completed buildings |
| Territory records | `frontier-abi/src/world_index/territory.rs:211-398` | TerritoryProvince 672 B (`wn‖h`), TerritoryPlayer 320 B (`wu‖h`, RSV 16 B at 304, 2 B at 130) | Player: V2 fields in RSV 304..320 |
| Territory rule byte | `territory.rs:60-94` (`TerritoryRule::V1=1`), `rules.rs` `KeepHolderRule::NeutralTerritoryV1=4` (table v3), copied into province trailer `RSV_53` at WideOpenProvince (`proc/wide.rs:935`, `land.rs:150-157`) | Runtime per-world gate; 0 = no territory | New `V2=2`, `NeutralTerritoryV2=5`, table v4 |
| Manual claim | `proc/wide_territory.rs:205-402` (0xDA op 7), kernel `judge_claim`/`apply_claim` `territory.rs:744-819` | 10 ore + 2 % per owned (`:134-137`), 1 per bell (`LAST_CLAIM_BELL@124`, `CLAIMS_IN_BELL@128`), reach 3, keep tile and owned tiles refused; site/camp tiles **not** refused | **No** |
| Upkeep / decay / conquest | `wide_territory.rs:406-640` (0xDC ops 12/13/14), `territory.rs:652-923` | 990 milli-food/h per tile + 480 per province beyond 3; unpaid blocks claims; decay after 24 bells | No (auto tiles enter `tiles`/`hist` like claims) |
| Turn | `frontier-abi/src/prologue.rs:961-964` `bell_at = ⌊(t−genesis)/600⌋`; `territory.rs:60-61` | One turn = one bell | Cap counter keyed by bell |
| March arrival | WideResolve 0xDC op 1 (9 accounts, `wide_ix.rs:2546-2556`, keeper class D), arrival records in `wide_clash_inputs` (`world_index/arrival.rs:280-345`, `FATE_STAYS=1`, `TILE@104`, `CITIZEN@56`, `RSV_312` 8 B) | Path is **not stored** after Reveal; destination province + tile + citizen + host ref are; clash inputs live until season close (`proc/wide.rs:2484-2540`) | Read only + 3 B arrival mask in `RSV_312` (V2 only) |
| Expeditions | `EXPEDITION_ENABLED=false` (`wide_expedition_exec.rs:367`) | off | Out of scope |
| CU | `frontier-abi/src/budgets.rs`, `v2/budgets.rs`; LiteSVM `permutation-frontier/svm-tests/tests/g01_budget_*.rs` | **No CU row for WideClaimTile/Settle/Decay/Conquer**; ResolveFromInputs 289,165/290,000; Reveal 27,865/28,000 (WORLD4-DRYRUN) | New rows for ClaimTile + Grow; no existing row moves |
| Keeper territory role | `frontier-node/crates/keeper/src/territory.rs:1-150`, planner `widelane.rs:384+`, config `config.rs:421-428` | Settle/decay/conquer; **finds provinces only from WideClaimTile txs** (`territory.rs:137-150`) | Add Grow planning + decode op 17 |
| Verifier | VWL part 6 `frontier-node/crates/verify/src/checks/vwl_wide_territory*.rs` (re-runs ops with the shared ABI kernels, byte compare, mixed txs = MissingData); coverage `v0_coverage.rs:244-266`; VX/VG re-exec with pinned `.so` | Judges ClaimTile/Settle/Decay/Conquer | Add Grow; V2 summary fields; clash-inputs mask |
| Herald | `herald/src/wide.rs:595-720` (captures `PSFXWTN1`/`PSFXWTU1` post-states), `/h/world/wide/territory[/player/{citizen}]` (`wide_territory.rs:94,155-200`) | No territory event kind (WideKind ends at 24) | Serve V2 fields (`autoInBell`, credits) |
| Page | claim card `web/frontier/screens/holding.mjs:304-308` (hard-coded "10 ore"), `fdevnet-territory.mjs:24-48`, decoder `flocalplay-territory.mjs:231-245` (hard offsets), sight `map/survey.mjs:37-56`, fog `map/fog.mjs:54-58` | Client-only sight/fog | V2 decode, auto-tile line, sight by rule |
| AIs | operator `permutation-gateway/src/frontier/local-play-operator-policy.mjs:255,392-560`; ⑬ `workstreams/13-citizens/resident/local/territory.mjs`; MCP `workstreams/03-composability/mcp/src/local-play-territory.mjs:284-301` | Paid claims only | Send/expect Grow; count auto tiles separately |

---

## 2. Design options

### 2.1 Where the +1 happens

**(a) +1 on building completion**

| Option | How | For | Against |
|---|---|---|---|
| A1 inside Build/WideEconomy | grant when the queue item completes | none — there is no completion moment; completion is lazy inside any settle (`holding.rs:720-776`), so every instruction that settles a holding would need territory accounts | Changes ~all holding instructions, CU rows, VWL part 4, World 3 replay risk |
| A2 count at enqueue | Build bumps a counter; tile granted later | simple counter | Legacy Build has no per-world byte (legacy province has no trailer) → needs a Season byte and a Build change → World 3 replay risk |
| **★ A3 credit pull (WideTerritoryGrow)** | `completed = Σ_items built_copies(holding)` (the program's own `copy_number` arithmetic, `proc/holding.rs:642-662`, queued items excluded, after `load_touched` settle); credit = `completed − grow_credited`; `grow_credited` (u16) lives in the **wide holding trailer RSV** and moves with the village on capture (no burst for a captor) | no existing instruction changes; idempotent; never loses a credit; anyone may crank | needs a crank (keeper or player); first-home buildings earn nothing until Q-SSC-1 |

Risk to check in slice S2: two catalog items sharing one resource would
make per-item copies ambiguous (`catalog::BUILDINGS`); if so, A3 counts
per resource with each item's own rate exactly as `copy_number` does, and
the test vectors pin it. Tier upgrades raise the base and production
together (copy count unchanged) — pin with a test.

**(b) +1 on march arrival**

| Option | How | For | Against |
|---|---|---|---|
| B1 inside WideResolve | grant per STAYS arrival | atomic | 9 fixed accounts, keeper-only, no territory accounts, variable per arrival; wide resolve already bids 600k CU; changes VWL part 5 |
| B2 trailing accounts on WideSettleTransit | grant when the march settles | atomic with settlement | 17+ accounts already; changes an existing wire in V2 worlds |
| **★ B3 credit pull (same WideTerritoryGrow)** | source = (resolved clash inputs of `(dest, bell)`, position k); requires `FLAG_RESOLVED`, `fate == FATE_STAYS`, `citizen == claimer`; marks bit k in a 24-bit mask in `wide_clash_inputs.RSV_312` (V2 worlds only; clash inputs live until season close) | no existing instruction changes; double-grant impossible | an extra crank; mask bytes must be accepted by every reader in V2 worlds |

### 2.2 The instruction (★ A3 + B3)

`WideTerritoryGrow` — 0xDC op 17 (provisional; ops 1–7, 10–16 are used,
`wide_ix.rs:571-612`), class D (anyone; the keeper or the player).

Data: `source (0 = building, 1 = arrival) ‖ tile (u8)` (+ `bell u32 ‖ k u8`
for arrivals). Accounts: payer, season, citizen (r), territory_player (w),
territory_province (w, the tile's), source account (wide holding (w) or
clash inputs (w)), village province (r, terrain/sites/keep/camp of the
target province). **No system program: Grow never creates an account.**

Checks, in order (every refusal before every write):
1. province trailer byte = `TerritoryRule::V2` (else `NotImplemented` —
   this is the World 3 gate);
2. the credit exists (A3 or B3 above) and belongs to the citizen;
3. upkeep settled this second (as Decay, `wide_territory.rs:478`) and not
   unpaid (Q-SSC-5);
4. cap: `auto_in_bell < 3` for this bell (§2.4);
5. `tile == auto_tile(...)` (§2.3) — the sender cannot pick another tile;
6. apply: `add_tile(dist)` (counts toward cost scaling and upkeep exactly
   like a claim), `owner[tile] = tag`, bump `auto_in_bell`, `claimed += 1`,
   `grow_credited += 1` or set mask bit k. Manual `claims_in_bell` is
   **not** touched (owner: auto tiles do not use the 1/turn manual limit).

Rent: none (records exist: a wide village's province record exists
because its site tile is owned; the player summary exists for the same
reason; an arrival whose destination province has no record falls back to
the home-village rule, §2.3). Fee: the sender. Q-SSC-7 asks whether the
keeper should crank it for everyone.

### 2.3 Deterministic tile choice — one shared pure function

`frontier_abi::world_index::territory::auto_tile(input) -> Option<u8>`,
mirrored 1:1 in JS for the demo/page, both run against one JSON vector
file (§4). Inputs: the province record (owners), the province's sites
(12 tiles + held flags), keep tile, camp tile(s), passable mask (terrain),
the claimer tag, the **anchor** tile, and (building source only) the item
of the village's first building.

Hex geometry is already identical on both sides: tile index order =
offsets sorted by q then r (`permutation-rules/src/frontier/geometry.rs:362-390`
= `web/frontier/fgeo.mjs:87-92`); neighbour order E, NE, NW, W, SW, SE
(`fgeo.mjs:16-17`); cube distance.

Candidates `C` = tiles `t` of **this province** with
- `owner[t] == 0`, `t != keep_tile` (flag castles are keeps on chain),
  `t` not a site tile (held or free), `t` not a camp tile, `t` passable
  (water skipped — Q-SSC-6);
- `t` adjacent (one step, same province) to a tile the claimer owns here.

Order (lexicographic, smallest wins):
- **building source**, anchor = the village's site tile:
  1. first building of the village only: `−terrain_bonus(item, terrain[t])`
     (Farm grassland 3 / plains 2, Lumber forest 3, Quarry hills 2, Mine
     hills or mountain 2 — the demo's `fplots.mjs:13-17` table; others 0);
  2. `distance(t, anchor)`;
  3. tile index `t`.
- **arrival source**, anchor = the arrival's destination tile (`TILE@104`)
  in the destination province:
  1. if the destination tile itself is in `C` → it;
  2. else `distance(t, destination)`, then `distance(t, nearest own
     village site in this province or ∞)`, then `t`;
  3. if `C` is empty in the destination province (march into a province
     where the player owns nothing) → apply the **building order** in the
     province of the march's origin village (anchor = its site tile).
  This replaces the demo's "nearest along path": **the path is not stored
  on chain after Reveal**, so "along path" cannot be checked by the
  program or the verifier (Q-SSC-2; the demo should use this rule too).
- `C` empty everywhere → no tile; the credit is **kept** (Q-SSC-4).

Not cross-province in v1: a candidate across a province border is not
considered (it would need a second province record and possibly its
creation = rent). Documented limitation; Q-SSC-2 asks.

### 2.4 The 3-per-turn cap

Counter in the player summary's reserved tail (V2 records only):
`AUTO_BELL u32 @304`, `AUTO_IN_BELL u8 @308`, `RSV @309` (11 B left).
Turn = bell (`prologue.rs:961-964`), the same clock as the manual
`CLAIMS_IN_BELL`. Credits beyond 3 wait for the next bell (★ carry over,
Q-SSC-4). The family version of a V2 record is **2** (`TERRITORY_FAMILY_VERSION`
stays 1 for V1 records; `read` accepts v1 with the old reserved-zero rule and
v2 with the new fields) so no V1 record ever changes meaning.

### 2.5 Start: 1 owned / 1 buildable / sight 1

| Rule | Chain today | Plan |
|---|---|---|
| 1 owned tile | wide village: its site tile is owned (already 1); first home: 0 (no territory on legacy land) | Q-SSC-1: ★ (a) keep — first home has no tiles; (b) a V2 world gives the first home's province a territory record at PlaceHome (needs a Season byte ≥ 87 + legacy-province territory, ~3 slices); (c) new worlds found first homes on wide land |
| 1 buildable tile | no on-chain tile buildings (Q-BLD-12) | nothing on chain; page derives "buildable = owned tiles" for V2 worlds |
| sight radius 1 | client only (`survey.mjs`, `fog.mjs`) | page reads the province rule byte: V2 → radius 1; **V1 (World 3) keeps radius 4** (Q-SSC-9). Chain enforces nothing — account data is public anyway |
| `worked_radius` | land preview only | unchanged (World 3 FoldLand) |

### 2.6 AI parity

All AI kinds earn credits exactly as players (same instruction). ★ The
keeper territory role cranks Grow for every citizen with a credit (fees
only, never rent), so AIs need no code to *get* tiles; they need code to
*count* them: operator policy `OPERATOR_TILES_MAX`/pace and ⑬
`TERRITORY_LIMITS` must read `autoInBell`/`claimed` separately from paid
`claimsInBell`, and MCP `get_territory_status` gains `autoInBell`,
`pendingCredits`.

---

## 3. World 3 safety (hard requirement)

**World 3 = program `GGFRJr9d…MCrr`, season 3, preset `S1_DEVNET_TERRITORY`,
params hash `50edfaaa…dc95`, `.so` 245ce1ab (3,517,568 B), keeper A
(role territory).** (reports/devnet-upgrade-3.md:33,
NEW-WORLD-RUNBOOK.md:7-14.)

| Layer | What World 3 sees after the change | Why |
|---|---|---|
| Rules | unchanged | every new path requires province trailer byte = 2; World 3's trailers hold 1 (`NeutralTerritoryV1`, table v3); op 17 → `NotImplemented` there |
| Existing instructions | byte-identical behaviour | ★ design edits no existing handler; `worked_radius`, Build, WideEconomy, WideResolve, WideSettleTransit, WideClaimTile, Settle/Decay/Conquer untouched |
| Accounts | no layout change | V1 summaries keep family version 1 and the reserved-zero rule; wide-holding RSV and clash-inputs RSV_312 are written only by op 17 (never in V1 worlds); readers accept non-zero only when the province/summary rule is V2 |
| Params hash | `50edfaaa…` unchanged | the territory rule lives in the WideSetRules config record, not in the Season params (`presets.rs:639-641`); no Season byte is used by ★ (Q-SSC-1 (b) would use byte 87, zero for World 3 = the #279 pattern) |
| Verifier | identical results | VWL part 6 adds an op-17 arm; World 3 has no op-17 tx; replay of the World 3 archive and `playable-territory-whole.json.gz` must give 0 diffs |

How earlier changes were gated (for comparison):
#206 reach = keep-holder byte 3; #209 territory = province trailer byte
RSV_53 + config table v3 (shipped before World 3's CreateSeason); #221 =
upgrade 1 before AnnounceSeason 3; #279 pacing = Season bytes 83–85, zero
in World 3, proven by params hash unchanged + 37 recordings / 6,783 tx
replayed with 0 differences + a deliberately broken build showing 11
(reports/world4-pacing-impl.md:19-36). **No in-place upgrade has ever been
done under a running world** (NEW-WORLD-RUNBOOK.md:135-139).

**Recommendation: ship as World 4 bundle item K** (new program id,
Q-W4B-1 (a), unanswered; the world-4 `.so` already changes 7 World 3 txs
through the F fix, WORLD4-DRYRUN §3.4, so the bundle cannot go in place
anyway). The rule-byte gate is still built so that an in-place option
stays open (Q-SSC-8).

Proof list for the build run (same as #279):
1. params hash of `S1_DEVNET_TERRITORY` = `50edfaaa…` (golden test
   `presets.rs:1586` unchanged);
2. replay the 37 recordings / 6,783 tx and the `playable-territory-whole`
   fixture on the new `.so` → 0 diffs; a deliberately broken build (op 17
   allowed in V1) → non-zero diffs (the test can fail);
3. `.so --twice` sha stable; wasm modules byte-identical unless §4 says
   otherwise;
4. keeper A binary untouched (World 3 keeps 76cd9bb8); World 4 gets its own
   keeper.

Rollback: on a new program id — abandon the world (no World 3 effect). If
ever in place (not recommended): redeploy the previous `.so` (245ce1ab,
gz fixture sha-checked) with a fresh buffer before any V2 world exists;
after a V2 world exists, fix forward only. Services: `mv X.prev X`.

---

## 4. Test plan

| Layer | Tests to add | Lane |
|---|---|---|
| Pure (`frontier-abi` territory) | `auto_tile` over `docs/frontier/small-start/auto-tile-vectors.json` (≥ 40 cases: ties, keep/site/camp/water skips, first-building terrain, arrival dest/fallback, empty C); V2 summary read/write round trip; V1 record with non-zero RSV still refused; cap rollover at bell change | CI "Frontier M1 rules, ABI and program" (`ci.yml:632-635`) |
| Demo/page (JS) | same JSON vectors through the JS mirror (explicit file names, never a glob) | `gateway` job (`ci.yml:334`); guard-pin repin (`node-key-reviewed.txt`) |
| Program host tests | `wide_land_runtime_tests.rs` territory module: Grow building/arrival, double-grant refused, cap 3, unpaid refused, V1 province refused (`NotImplemented`), captor inherits `grow_credited` | `cargo test -p permutation-frontier --features wide-world-experimental --lib -- --test-threads=1` |
| LiteSVM / CU | new rows: WideClaimTile and WideTerritoryGrow (worst case: 61-tile scan + settle); `g01_loaded_limit` size table | `key-tests` (manual, `ci.yml:1972`) — SBF build needed |
| Verifier | VWL part 6 op-17 arm; coverage classes op 17 as judged; new fixture `playable-territory-grow-*.json.gz` recorded by an ignored `record_*` test (`tests/playable_territory.rs:556-564` pattern) + its pinned `.so`; World 3 fixture unchanged | "Verifier playable lane" (`ci.yml:992-1001`) |
| Keeper | planner unit tests for grow (credits from holdings + resolved clash inputs), op-17 decode in `claimed_provinces`; pinned test count (`cargo-test-count.py`) moves | "Keeper playable lane" (`ci.yml:1023-1038`) |
| Herald | V2 summary decode; endpoint fields | `frontier-node` herald tests |
| Localnet e2e | play-local `--wide` world with `NeutralTerritoryV2`: build a farm in a wide village → +1 tile next bell crank; march arrival → +1; 4 credits in one bell → 3 + 1 next bell | local only (ports from that run's brief) |

CU rows at risk: **none of the existing ones** (no existing handler
changes). New rows are new. If Q-SSC-1 (b) is chosen, PlaceHome (40,000)
becomes at risk.

Two CI rounds: only if `auto_tile` is compiled into the wasm kernels
(`frontier-wasm`, `build-wasm.sh --check` module hashes) — ★ keep it out
of wasm (the page uses the JS mirror + shared vectors), so one round.
The params-hash golden must **not** move (it is the World 3 proof).

Devnet rehearsal needs from r0ze: deploy OK with exact sha/so_len/program
id (World 4 OK-1..OK-5, WORLD4-BUNDLE-PLAN.md:168-179); never `--final`;
never 01:30–03:30 JST; no mainnet/testnet.

---

## 5. Work breakdown (mergeable slices, ≤ ~1 day each)

| # | Slice | Files | Cargo / disk | Depends |
|---|---|---|---|---|
| S0 | (this PR) plan + questions | docs only | no | — |
| S1 | pure `auto_tile` + JSON vectors + JS mirror test | `frontier-abi/src/world_index/territory.rs` (+tests), `docs/frontier/small-start/auto-tile-vectors.json`, `web/frontier/territory-auto.mjs` (+test) | host `cargo test -p frontier-abi` (~2–3 GiB target) | Q-SSC-2/6 answers; coordinate with small-start demo |
| S2 | `TerritoryRule::V2`, `KeepHolderRule::NeutralTerritoryV2=5`, config table v4, V2 summary fields (family v2), wide-holding `grow_credited`, clash-inputs arrival mask accessors | `territory.rs`, `rules.rs`, `world_index/holding.rs`, `world_index/arrival.rs` | host tests | S1 |
| S3 | program op 17 WideTerritoryGrow + `wide_ix` builder/shape | `proc/wide_territory.rs`, `proc/wide.rs` dispatch, `wide_ix.rs`, `wide_land_runtime_tests.rs` | host tests (`--test-threads=1`) | S2 |
| S4 | verifier VWL part 6 + coverage + fixture | `verify/src/checks/vwl_wide_territory*.rs`, `v0_coverage.rs`, `tests/playable_territory.rs`, fixtures | SBF build for the fixture (5–6 GiB) | S3 |
| S5 | keeper grow planning + herald V2 fields | `keeper/src/territory.rs`, `widelane.rs`, `herald/src/wide_territory.rs` | host tests | S3 |
| S6 | page + AIs: decoder V2, auto line, sight by rule byte, operator/⑬/MCP counts | `flocalplay-territory.mjs`, `fdevnet-territory.mjs`, `screens/holding.mjs`, `map/survey.mjs`, policy/resident/MCP files | npm (per package dir) | S5; first-load delta report |
| S7 | localnet play-local V2 world + CU rows + World 3 replay proof | `scripts/`, `svm-tests`, report | SBF build, LiteSVM | S4–S6 |
| S8 | World 4 bundle item K (plan update, measured size/CU) | `docs/frontier/devnet/WORLD4-BUNDLE-PLAN.md` | — | Q-W4B-1, S7 |
| (opt) S9 | first home territory (Q-SSC-1 b) | `citizen.rs`, presets byte 87, territory | SBF | Q-SSC-1 |

---

## 6. What the chain will NOT enforce

- Sight radius (client presentation).
- Buildable area (no tile buildings on chain until Q-BLD-12).
- "Along the path" (path not stored) — replaced by §2.3's arrival rule.
- Cross-province auto tiles (v1).

## 7. Open owner questions (Q-SSC-n, ★ = recommendation)

Also in `wylls-grok-state/inbox/2026-12-10-*-small-start-chain-questions.md`.

1. **Q-SSC-1** First home (legacy heartland, no tile territory on chain):
   ★ (a) keep — on chain the small start and +1 tiles apply to wide
   villages and wide land; (b) V2 worlds give the first home's province
   territory (Season byte 87, PlaceHome change, +2–3 slices); (c) new
   worlds found first homes on wide land.
2. **Q-SSC-2** March arrival rule on chain: ★ destination tile if free and
   next to own land, else the nearest such tile to the destination in that
   province, else the building rule around the march's origin village; no
   "along the path" (not stored). Demo mirrors it. Same-province only in v1.
3. **Q-SSC-3** Which arrivals count: ★ every arrival that **stays**
   (fate STAYS, own land included); bounced/retreated/destroyed/withdrawn
   do not.
4. **Q-SSC-4** Credits above 3 per turn or with no free tile: ★ kept for
   later turns; (b) lost.
5. **Q-SSC-5** Upkeep unpaid: ★ auto tiles stop (credits kept) like manual
   claims; (b) auto tiles still come.
6. **Q-SSC-6** Water/impassable tiles: ★ skipped by the auto rule (owner
   list names sites/camps/castles only); (b) allowed.
7. **Q-SSC-7** Who triggers the +1: ★ keeper cranks it for everyone (pays
   fees, never rent); (b) only the player's own transactions.
8. **Q-SSC-8** Shipping: ★ World 4 bundle item K on the new program id;
   (b) in-place upgrade of GGFRJr9d… later (gate makes it possible, but no
   in-place upgrade under a running world was ever done).
9. **Q-SSC-9** World 3 page sight: ★ World 3 keeps radius 4 (radius 1 only
   for V2 worlds and the demo); (b) radius 1 everywhere.
10. **Q-SSC-10** Captured wide village: ★ its credit counter moves with it
    (captor gets no tiles for buildings it did not build).

## 8. Discrepancies (D-small-start-chain-n)

1. The decision/brief point at `frontier-abi/src/world_index/holding.rs`
   `worked_radius`; it is `Tier::worked_radius` in
   `permutation-rules/src/frontier/holding.rs:109-116`, used on chain only
   by the land preview (`land.rs:351`).
2. `docs/integration/CLAUDE-CONTINUOUS-TERRITORY-R1-20261115.md:19` says
   worked radius is never used; the land kernel's fold uses it.
3. `BUILDINGS-ON-TILES.md:49` cites `rules.mjs:73` (constant is at `:74`,
   whose comment points to `holding.rs:73-80`, not `:110`).
4. `docs/frontier/ux/UX-DESIGN.md:279` "village land 7 tiles; it does not
   grow" vs the tiered radius 1/2/2/3.
5. Decision: "initial sight radius 4 = 61 tiles in `map/survey.mjs`" — true
   for the village (3 + worked radius), but `map/fog.mjs:54-58` also lights
   a held province to radius 6 (`FOG_RULES.territory`), which would
   override radius 1.
6. Decision: "owned tiles: 1 (village tile)" — the demo counts only claimed
   tiles (`LAND.tiles.size`, `liveworld.mjs:291-330`); on chain a wide
   village's site tile **is** a claimed tile; the first home owns none.
7. Demo manual claim skips no flag castle and no terrain
   (`sampleland.mjs:57-115`) while demo AI claims skip castle tiles
   (`liveworld.mjs:333-356`); on chain the manual claim refuses only the
   keep and owned tiles (sites/camps allowed).
8. Decision "+2 % claim cost scaling": both sides floor to whole ore, so
   the cost stays 10 until 5 tiles are owned (`territory.rs:134-137`,
   `flocalplay-territory.mjs:67-70`).
9. Decision "0.99 food/h upkeep" omits the distance part (+0.48 food/h per
   tile per province beyond 3, `territory.rs:128-133`).
10. Keeper territory role finds territory provinces only from WideClaimTile
    transactions (`keeper/src/territory.rs:137-150`); any new writer of
    tile ownership must be added there (requirement for S5).
11. `web/frontier/screens/holding.mjs:306` hard-codes "10 ore" — wrong after
    5 owned tiles on chain.
