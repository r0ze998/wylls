> **Superseded copy (2026-10-04).** This file is v1.1 of the conquest contract and is kept as history. The normative conquest contract is v1.5 on branch `frontier/cq-integ` (`docs/frontier/conquest/CONQUEST-CONTRACT.md` there), which is not merged into this tree. The unified design is [docs/GAME-DESIGN.ja.md](../../GAME-DESIGN.ja.md) §5.

# MC "Contested Ground": the conquest milestone's integration contract

**Version v1.5** (2026-10-03, the second Wave-2 review: §21 A-46…A-56, DECISIONS CQ-K; v1.5 changes the §3.4 step 10 and §3.8 escrow wording (any open ticket), §5.4's GatherClash and SkipQuiet rows, §5.5's FoldMarch status check and SettleSiege account list, §5.8/§5.9's statement of the capture lock's named exceptions, A-34's justification, A-35(a)'s writable placeholders and A-42; the program changes are two fixes (DeclareSiege's escrow top-up, FoldMarch after the close); no rule, floor, preset, owner default, layout, tag, error code or log kind changed; the open owner items are in `integ-CQ2-NOTES.md` §7). Before: **v1.4** (2026-10-03, the Wave-2 integration: §20 A-30…A-45, DECISIONS CQ-J; v1.4 changes the §5.4 budgets of FileOutpost and FoldMarch, the §5.6/§5.8 capture-lock wording, the §3.10/§3.14 snapshot timing, the §5.5 placeholder and prev-home account pins, the §6 header-bell convention and §8.6's `siege_seat` code; no rule, floor, preset, owner default or layout changes; the open owner items are listed in `integ-CQ2-NOTES.md` §7). Before: **v1.3** (2026-10-02, the owner package that closes Wave 1, §19 A-8…A-25; owner approval DECISIONS CQ-H, records CQ-I; the integrator's reconciliation at the merge, A-26…A-28, DECISIONS CQI16…CQI18; the review response to the merged close, A-29, DECISIONS CQI19…CQI21). v1.3 changes §0, §3.1, §3.2, §3.10, §3.13, §3.14, a new §3.16, §5.1, §5.6, §7, §8.5 (V22), §8.6, §8.7, §11, §12 (Gate CQ1), §13.4 and §15: MC rules (the symmetric keep tile, provisional holdings in the Dominion snapshot, the MC train cost and the Knight bound), the criterion-10 floors (10e′), the 28-day floors, the size-stress gates and the best-response ceiling. The M1 rules, the M1 `RULESET_HASH` and every M1 digest are unchanged. v1.2 (2026-10-01, integrator amendment after the Gate CQ1 review, §18 A-1…A-7) changed §4.5, §5.2.1, §5.5, §8.4, §8.6, §8.7, §11 and §12's preamble; v1.1 was the review revision of v1.0, §17 R-01…R-26.

- **Date:** 2026-10-01. **Role:** conquest-milestone (MC) integration architect. **Status:** normative for every MC implementer from the moment the owner accepts it. Owner decisions still open are listed in §15. Each has a working default, and implementers build to it.
- **Owner decision this implements (2026-10-01):** build the territory contest, the game's core, **before** M2 money, so that the faction map changes through play. Keep "the first holding is never taken" (D9) unless the design check shows the map cannot move enough with it. Everything ends with the season. Money (fees, stakes, payouts) stays in M2. Faction scores are game points. Governance (Ministers, War decrees, March truce and hostility votes) is M3, so MC runs on stated defaults.
- **Base:** branch `codex/frontier` at **`d11d058`** (worktree `.claude/worktrees/frontier-integ`; `d11d058` is a docs-only commit over `aae8617`, the M1 exit plus the design chat's `ui-shell` merge). Called **`CQ0`** below. Planning phase: nothing in the repo was changed, no commit, no push, no server, no chain transaction.
- **Merged from:** the five area designs in `scratchpad/frontier/conquest/design/`:
  - `rules.md` (kernel rules, lab `lab/rules-mapmove`);
  - `program.md` (on-chain program, lab `lab/program-conquest`);
  - `offchain.md` (keeper, herald, verifier, bots, simulator, stack, web data, lab `lab/offchain-mapmove`);
  - `sim-balance.md` (map movement and balance, lab `lab/simbal`);
  - `game-design.md` (the loop, protection, defaults).
- **Normative above them:** DESIGN rev 3.1; M1-CONTRACT v1.13 (the frozen M1 ABI and every M1 convention not changed here); DECISIONS.md; the owner decision above. Where this contract and an area design differ, **this contract wins**. §2 lists every conflict and its resolution.
- **Evidence it relies on:**
  - M1 exit (`M1-EXIT-NOTES.md`): release `.so` `d85e1bd7…2281`, ResolveFromInputs worst 271,673 CU of 290,000, the 7-day 1,000-bot real-round season, 1,712 Departs in 7 game days (≈ 0.24 per bot per day) [measured].
  - The three map-movement labs, which agree that **holding-based colour cannot move the map** [sim]:
    - rules lab: 0–1% of provinces ever foreign under M1 rules, 7 days, 1,000 wallets;
    - off-chain lab: 0 March flips after day 1, even with relaxed siege limits;
    - balance lab: 0.2 March changes a day at 10k wallets / 28 days, with every M1-excluded feature on.
  - The **keep model** (balance lab, `lab/simbal/out/cand.md`): 8.2 March changes a day and 36% of provinces changing hands at 1k/7d; 10.1 a day and 47% with 1,000 bots over 7 days; doctrine band 6/6 when keeps score nothing; bot criterion worst cell 0.986 (M0 control 0.985) [sim].
  - Program costs (LiteSVM probe on SBPF v2): conquest step +6.6k CU worst in a resolve, FoldMarch 8,335 CU, DeclareSiege checks 6,664 CU, SettleCapture bookkeeping 8,084 CU [measured, lab].
- **Tags:** [measured], [sim], [model], [estimate], [design], as in DESIGN. **MUST / MUST NOT** bind implementers; "should" is advice.

---

## 0. The contract in one page

1. **The faction map moves through captured keeps.** Every province from ring 2 outward gets one **keep**: a fort on a fixed non-site tile, owned by a faction and by no wallet. A keep changes hands when a hostile faction holds its hex for **72 bells (12 h)** with no defender of the keep's faction on it. **The map colour of a province is its keep's holder; a March's banner is the faction holding more than half of its open keeps.** This is the one rule the labs show moves the map with D9 kept, without a snowball, with the doctrine band intact (6/6) and with the bot criterion unchanged (§3.2).
   **What to expect (v1.1, R-12; measured numbers in v1.3, A-23):** movement happens mostly on the borders; heartland interiors never change [sim]. v1.1's two estimates did not hold in Wave 1's measurement: **a captured keep is re-taken within 3 days in about 3% of cases at 7 days (p50 2.8% in Wave 1 and 2.7% with the v1.3 package [P1], 1.9–3.4% on fresh seed sets of the merged close (A-29), `--bot-profile cq`; 0.9% when the taking faction's other hosts stay, CQ1-B D-8), not about 40%** (29% at 10k / 28 days in P1; 26–30% on the merged close, A-29); and faction shares stay at about 15–20% of provinces only for equal factions: **a faction three times the size of the others ends at 22–23.5% (p50) at 7 days, not 18–21%** (20.2% p50 at 28 days) [sim]. Keeps pay nothing yet, so human players have no built-in reason to take them; bots do because they are programmed to (R-10, OD-14).
2. **The holding contest is built too, with D9 kept.** I-17's exclusions are lifted:
   - holdings 2–3 as **outposts** (site tickets at the front);
   - **sieges** declared from the hex by the hex's **lead host** (§3.4);
   - **occupation** of first holdings (never taken);
   - **capture** of holdings 2–3 and of **Free Cities** (one neutral town per province from ring 4), into a holding slot **reserved at the horn** (no raze in MC).
   Holdings carry the personal stakes; keeps carry the map.
3. **No money, no governance.** No laurels, stakes in SOL, tribute or payouts. The siege stake is 500 Gold. Dominion (DESIGN §5.6, from holding strength weight) is folded on chain per March as **game points**; keeps score nothing.
   Governance defaults: **Rivalry between every pair, no War decree, heartland sieges and heartland keeps disabled until M3**, no truce, hostility, treaty or alliance, and auto-reinforce only as client or bot automation.
4. **Everything ends with the season.**
   - No siege that cannot finish before `end_bell` may start.
   - Nothing completes at or after `end_bell`; open sieges lapse with the stake returned.
   - The control map of `end_bell − 1` is the season's final map.
5. **ABI v2, a strict superset of the frozen M1 ABI.**
   - **Province grows 4,096 → 4,736 B** (a 640-B conquest block); no v1 offset moves.
   - **One new account kind:** MarchState.
   - **New tags 0xA0–0xA7, errors 62–78, log kinds 80–89.**
   - `RULES_VERSION_FRONTIER` 10 → 11 and a new `RULESET_HASH`, so a v2 program never acts on an M1 season. The paused `m1-exit` stack keeps its own `.so`.
   - **Staged (v1.1, R-16):** Wave 1 only *adds* v2 names beside the v1 ones; Wave 2 switches the program and the node crates; Wave 3 switches the web, SDK, WASM and verifier. Readers dispatch on the version, so M1 seasons and fixtures stay readable. `codex/frontier` is not fast-forwarded until the MC exit.
6. **Off-chain:**
   - **keeper:** per-bell resolves for contested provinces; hourly FoldMarch; settles; season-end flush;
   - **herald:** a per-bell **control layer** `PSFCT1`, the faction map the design chat renders, plus an overview v2, siege files, conquest events and standings;
   - **verifier:** V14–V22 and tamper classes T25–T48;
   - **bots:** a deterministic faction campaign planner, plus conquest personas;
   - **simulator:** the MC rules, a `mapmove` gate with negative controls;
   - **stack:** a `--conquest` preset on ports 41300–41999 only, and new criteria 10–13.
7. **Web:** data and controller modules only, plus `docs/frontier/conquest/HANDOFF-UI.md`. The design chat's files are never touched (§4.5).
8. **Delivery:** 5 waves, 23 units, exclusive file ownership, an integrator on `frontier/cq-integ`, exact gate commands (§12).
   **Exit (§13):** a 7-day accelerated 1,000-bot season on real drand rounds (archive at G0 1788998400) with the release `.so`, chaos and the adversary schedule, in which:
   - **the faction map measurably moves** (criterion 10, §13.4);
   - every M1 criterion still passes;
   - the verifier passes, and every tamper class fails.
9. **Estimate (§14):** ≈ 46 engineer-weeks. That is ≈ 8 calendar weeks for a human team of six plus an integrator. At the agent pace M1 actually ran, ≈ 5–8 calendar days (50% ≈ 6.5 days, 80% ≈ 9.5 days). The main risk is a stack season whose map moves less than the simulator's: the simulator's bots march far more often than M1's stack bots did, so Wave 1 re-measures with a bot profile matched to the real cadence (R-11).

---

## 1. Scope and non-goals

**In (rules and program):**

- Keeps and the keep contest; the province and March control layer.
- Holding sieges: DeclareSiege from the hex, progress, failure, immunity, completion.
- Occupation of first holdings, with tenure, liberation and Respite.
- Capture of holdings 2–3 and Free Cities into a slot reserved at the horn; the victim retires its own hosts home.
- Genesis Free Cities. (v1.1: released dormant holdings become free sites, as in M1, not Free Cities; R-07, R-14.)
- Holdings 2–3 as outposts (FileOutpost and SettleTicket).
- Dominion folded per March (FoldMarch), with a minimal **capture-credit rule** against ping-pong farming (§3.6, R-06).
- Season-relative timer presets (Frontier-7, Frontier-28).
- The governance defaults and the season-end rules.
- ABI v2 and its gates (G1–G14 extended).

**In (off-chain and web):**

- The keeper conquest duties and the herald control layer and files.
- Verifier v3, bots (campaign planner, behaviours, personas), the simulator conquest preset and `mapmove` gate.
- The stack `--conquest` preset, adversary holds and criteria 10–13, with a report `mapmove.json` and a static `mapmove.svg` (day-end control maps).
- Relay shapes and quotas.
- Web data modules, WASM exports, the hand-off note and its fixtures.

**Out of MC (layouts reserve room; the milestone named is the target):**

| Item | Where it goes | Why it is not needed for the map to move |
|---|---|---|
| Laurels (emission, reward index, banking), the 50% occupation share, the 25% capture transfer, the full wallet-pair rules, refugee kit | M2 | Laurels are M2 money infrastructure; the map does not read them. **Corrected in v1.1 (R-06):** Dominion *does* read captures (36 control-bells each), so MC carries a minimal in-season pair rule, the capture-credit rule of §3.6; the cross-season wallet-pair rules stay in M2 |
| Fees, stakes in money, x402 joins, payouts, ScoreBoard / TallyDominion on chain | M2 | money |
| War decrees, heartland sieges, March truce and hostility, Peace/NAP/Alliance, Ministers, Wardens, Mandates | M3 | governance; MC runs on the §3.9 defaults |
| On-chain auto-reinforce, delegated command | M3 | an outcome-changing keeper write would need class W (§2, K-11) |
| Tribute (20% of production), raids, caravans | M3 | moves goods; changes no control |
| Sealed Settler marches for holdings 2–3 (tags reserved 0xA8) | M3 | outposts by ticket do the same job with existing machinery (K-07) |
| Seam Towns | not planned | genesis Free Cities cover the purpose (K-08) |
| Herald's Call **rewards** | M3 (Mandates) | MC publishes the Call as display data only (§3.10) |
| Keep Dominion, contested-March weighting of Dominion | owner decision after a doctrine re-tune | breaks the doctrine band (1 of 6) [sim] |
| Replay-page data (`frontier/demo-replay`) | hand-off only (§9.4); an add-on unit if the owner asks (OD-13) | the branch is not on `codex/frontier` |
| PosturePDAs, Skirmish, Arena, Relic Sites, Engine | M3 / later | unchanged from M1 |

**Exit:**

- Every new or changed instruction within budget on SBF at adversarial fill.
- A pre-funding test for every new creation path and a forgery test for every new keyed read.
- Property tests P1–P13.
- An in-process conquest day (test preset `MC_TEST`) with a keep flip, a siege, an occupation and a capture.
- The 7-day accelerated real-round season (§13.4) with criteria 1–13.
- Verifier PASS, and every tamper class FAIL.
- `npm test` green, the design chat's files untouched.

**Then, only with the owner's approval,** a private devnet playtest of the conquest rules (no money).

---

## 2. Conflict register (resolved)

| # | Conflict between the area designs | Resolution | Reason |
|---|---|---|---|
| K-01 | **Source of the faction map.** rules: holding strength weight with occupation, Free Cities and outposts. game-design and program: tier-weight control with occupation. off-chain: a province-level field contest (CD-1). balance: a capturable keep per province. | **Keep model** (§3.2). Province colour = keep holder; March banner = more than half the open keeps. Holding-weight control is kept only for Dominion (K-03). | Holding-weight control moved 0–2% of Marches in every lab; rules' 6.8–14% "ever foreign at one hourly fold" is mostly neutral → faction and one-hour flicker. The keep model moved 42–46% of Marches in 7-day 1k seasons with no snowball (largest share ≤ 20.1%) and passes the doctrine and bot gates [sim]. It is also the "province-level contest decided at the resolve" that off-chain CD-1 asked for. |
| K-02 | D9 | **Kept.** First holdings are occupied, never transferred. | Every lab: relaxing D9 moves the map no further (−1.2 to +0.4 points; 10k: 0.3 vs 0.5 March changes a day) and doubles homes lost [sim]. |
| K-03 | Dominion. game-design: tier weight with ×1 / ×0.25 contested weighting, in quarter-hours. rules: strength weight, 6 control-bells an hour, 36 per capture. balance: keeps must not score. | **DESIGN §5.6 as measured.** Strength weight; an occupied first holding counts for the occupier; dormant holdings count; Free Cities are a neutral side; strict majority. 6 control-bells per controlled hour, 36 per capture. **Keeps score nothing.** The contested weighting is deferred. | The doctrine band was measured 6/6 only on this configuration. Keep Dominion breaks it (1/6). The weighting is unsimulated (β pending). |
| K-04 | Siege declaration. rules: kernel horn with a 72-bell start window before arrival. game-design and program: declare only from the hex. | **From the hex** (§3.4). The start window never applies. | A horn before arrival publishes a sealed destination (GD C2). |
| K-05 | Siege stake. rules: 5 laurels. game-design and program: 500 Gold. | **500 Gold** from the declarer's source holding. | No laurels in MC (K-16). |
| K-06 | Immunity after a failed siege. game-design: always 36 bells. program F1: only when the defender's side broke it. | **Program F1, scoped per faction (v1.1, R-05).** Immunity (36 bells) and the stake to the defender only when the failing bell had a defender present or the owner's side held the hex; otherwise no immunity and the stake is burned. The immunity bars **only the besieging faction**; other factions may besiege at once. | F1 closes farming by a deserted siege; the faction scope closes farming by a staged "defence" against an alt of another faction. |
| K-07 | Holdings 2–3. game-design and program: sealed Settler march (+ SettleFounding). rules: site tickets with the outpost rule. off-chain: tickets anywhere open. | **Outposts by ticket** (§3.8) with the outpost rule, ring outside every heartland, range 3, Town prerequisite, 20% land gate. Settler marches go to M3; tags reserved. | No kernel or clash change; cohort lottery already makes speed worthless. Outposts measured +3–4 points of foreign control in the rules lab. Saves ≈ 1 engineer-week and a clash-path risk. |
| K-08 | Neutral land. game-design: Seam Towns per seam per ring band. rules: one genesis Free City per province from ring 4. | **Genesis Free Cities** (rules' version) as a season parameter (`free_city_min_ring`, 0 = off). **v1.1 (R-07, R-14):** released dormant holdings become free sites as in M1, **not** Free Cities. | Measured (F4); one placement rule instead of two. Released-home Free Cities were capturable loot, alt-farmable, and the source of a live-record state change (Free City expiry under a siege). |
| K-09 | Occupation length. rules: 288 bells, then 288 bells of Respite. game-design: 48 h (Frontier-28) / 12 h (Frontier-7). program: `occupation_max_bells` 288 / 72. | **Season parameters:** Frontier-28 tenure 288 / Respite 288; Frontier-7 tenure 72 / Respite 72. **v1.1 (R-05):** Respite is granted only on expiry or when the owner's faction liberates the hex, and it bars only the occupier's faction. | The 7-day season must not lock a home for a quarter of the season. An occupier that walks away must not hand its friend a shield. |
| K-10 | Liberation. game-design and program: occupier host gone, owner wins, or maximum length. rules: occupier faction loses the hex. | **Rules' predicate:** at the first resolved or quiet bell after which the occupier's faction does not hold the hex, or at tenure. | One predicate covers "host gone" and "owner won"; it needs a host on the hex (GD C9). |
| K-11 | Auto-reinforce. off-chain: optional on-chain launch (D class if decided at the declaring bell). rules and game-design: client/bot automation. | **Off-chain only** (client, bots, opt-in relay). No SetAutoReinforce instruction, no REINFORCE log. | An on-chain transfer would be an outcome-changing keeper write. |
| K-12 | Tribute (CollectTribute). program: in. rules: deferred. | **Deferred to M3**; tag 0xA4 reserved. | Moves goods only; no control effect. |
| K-13 | March fold under lag. rules: the Province refuses to resolve while an unfolded sample would be dropped (`MarchFoldPending`). program: a 6-hour ring; an hour whose sample was overwritten folds as "lost". | **Program's ring (K = 6) with lost hours.** | Keeps provinces independent; a lost hour needs a MarchState held more than 5 hours at the D price (≈ $75k–204k per lost March-hour) [model]. |
| K-14 | Snapshot weight. program: tier weight in tenths. rules: strength weight. | **Strength weight in centi-units** (`floor(laurel::strength_weight / 10,000)`, u16 per side). | The doctrine gate measured strength weight; ≤ 3,600 per province fits u16. |
| K-15 | Log kinds and tamper numbering. program: logs 80–88, T23–T30. off-chain: logs 80–92, T25–T36. M1 already uses T1–T24 (plus T1b, T6b, T23b, H1, H1b, V9a). | **Logs 80–89 as §6; checks V14–V22; tampers T25–T48 as §8.5** (v1.1 adds V22 and T39–T48). | No collision with M1's T23/T24. |
| K-16 | Laurels in MC. rules: laurels exist as game points (reward index, banking). game-design and program: not in MC. | **No laurels in MC.** | M2 infrastructure (reward indices, stakes, pair rules); the owner's "game points" are satisfied by Dominion and standings. |
| K-17 | Shield for a 7-day season. off-chain CD-3: 24 h. game-design: 12 h. | **24 h** in Frontier-7 (first holdings; 24 h also after day 2); outposts 2 h. | Days 1–2 are not static, and newcomers keep a full day. |
| K-18 | Heartland size. game-design: ring 2 below 2,000 expected players. Others: rings 2–3. | **`heartland_max_ring` season parameter, default 3** in both presets (the measured configuration). | The balance lab measured rings 2–3; owner may lower it (OD-7). |
| K-19 | The keep's garrison after capture. balance: 50% of the capturing host stays. | **v1.1 (R-01), the simulator's rule exactly:** the **donor** is the single largest non-civilian host of the taking faction resident on the keep tile (most troops, then lowest host id). `floor(troops × keep_garrison_bps / 10,000)` of it becomes the keep's garrison; the donor then returns home with the rest (a retire-style Leave in the same bell); a rest below `MIN_HOST_TROOPS` joins the keep too. Other hosts stay. The keep's troops are ≤ `MAX_HOST_TROOPS` in every reachable state (≤ 15,000 + `MIN_HOST_TROOPS` from a handoff, ≤ `keep_home_guard` at opening, which CreateSeason bounds). | Measured (kgar 50%: ping-pong 40–45%; 25% → 70%) with exactly this rule (`lab/simbal/frontier-sim/src/sim.rs` 3811–3830). v1.0's Σ over every host could reach 90,000 troops and make every later clash of the province fail `clash::validate` (CL-01): a permanent freeze. |
| K-20 | Siege daily cap. rules: ≤ 2 active per citizen. program: `sieges_per_day` 4. off-chain relay: ≤ 3 a day. | **≤ 2 DeclareSiege per citizen per game day** on chain; the relay quota is the same number. | A daily counter needs no decrement at siege end, so the resolve still writes only the Province. |
| K-21 | Where the keep sits in the clash. balance: `MAX_GARRISONS` 12 → 13. | **13 garrisons:** 12 sites + the keep. The camp fights only while fewer than 12 site garrisons stand, exactly as in M1. **v1.1 (R-16):** `clash::MAX_GARRISONS` stays **12** (it is in `ruleset_hash_input`, sizes `clash_model`'s camp rule and is asserted equal to `SITES_N`); a new `MAX_GARRISONS_WITH_KEEP = 13` is used only by `validate` and the keep path. | M1 outcomes stay bit-identical in provinces without a keep (rings 0–1) and in every M1 digest test; the M1 `RULESET_HASH` input is unchanged. |
| K-22 | Province size. program: 4,608 B (512-B block). | **4,736 B (640-B block)**, to hold the keep record and per-faction keep counts. | +0.00325 SOL refundable per province (§5.2). |
| K-23 | Free City and holding control during capture. | The site mirror flips at the completion bell (owner faction := captor, `gen += 1`); SettleCapture only does the bookkeeping. | Bell-exact map; lag only waits (program §6.3). |
| K-24 | (v1.1, R-03) Who may declare a siege. v1.0: the first DeclareSiege to land. | **The lead host rule:** only the owner of the hex's lead host (the largest non-civilian host of the faction holding the hex, then the lowest host id) may declare; new code `NotLead` (78). | Rosters change only at a bell's settle, so at any moment exactly one wallet may declare: no transaction race, and the capture goes to the largest contributor. |
| K-25 | (v1.1, R-04) Capture or raze. v1.0: decided at SettleCapture from `holdings_n` and the escrow. | **Holding slots reserved at the horn.** Each citizen has slots 1–3; DeclareSiege on a capture target reserves the lowest free slot and escrows one `rent(1,280)` for it; FileOutpost counts reservations. A capture always lands in its reserved slot. **No raze in MC.** | The outcome is fixed at the completion bell; settle order and settle timing choose nothing. |
| K-26 | (v1.1, R-06) Capture farming between a whale's wallets. | **Capture credit:** a capture adds to `captures_by` (and so to Dominion and the standings) only when the victim held the holding at least `capture_credit_min_bells` (Frontier-7 144, Frontier-28 288); an uncredited capture also loses the holding's stores. | Recapture ping-pong (≈ 36–100 bells per cycle) earns nothing and moves no goods. |
| K-27 | (v1.1, R-02) RetireHost timing. v1.0: N, anyone, any time. | **The victim's own call** (its wallet or session) during the season; anyone only after `end_bell`. A host never retired keeps fighting for its faction. | No third party chooses when a defender leaves a hex. |

---

## 3. Rules (normative)

### 3.1 Terms

| Term | Meaning |
|---|---|
| **keep** | One per province of ring ≥ 2. A faction-held fort on the province's keep tile. Owned by no wallet. Fights as a garrison (walls on, retaliates only). |
| **keep tile** | **v1.3 (A-8, PO-5): `keep::keep_tile_symmetric(terrain, sites, site_count, wedge)`**, the same tile in every wedge: scan the canonical (wedge-0) tile indices in order, turn each into the province's wedge (`wedge mod 6` sixths), and take the first that is passable and not a site tile. It is the wedge-0 keep turned into the wedge, and equals `keep::keep_tile` in wedge 0. The terrain carve makes it reachable from every gate and site (DESIGN §3.2). v1.1's `keep::keep_tile(terrain, sites, site_count)` (the lowest-index passable non-site tile in world order) stays in the kernel for the record but is no longer the MC rule: it put the keep in the same world direction in every province, so in 5,400 of 6,480 sampled provinces the wedges differed (CQ1-A finding 1). |
| **holder** | A keep's faction (0–5). |
| **contender** | The hostile faction currently counting progress on a keep. |
| **province control** | The keep's holder. Rings 0–1 have no keep: the Concord shows *neutral*, a Seat province shows its seat faction and is flagged *seat*. |
| **March banner** | Faction f when f holds strictly more than half of the March's open keeps; otherwise *contested*. A March with no open keep has no banner. |
| **Dominion lead** | DESIGN §5.6's holding-strength-weight controller of a March, folded hourly (§3.10). **Points only, never a map colour** (v1.1, R-15): the map shows keeps; the Dominion lead appears only in standings. It can differ from the banner. |
| **holding siege** | A siege on a holding or a Free City site (§3.4). |
| **lead host** | (v1.1) On a hex, the non-civilian resident host of the faction holding the hex with the most troops, then the lowest host id (state 1, `from_bell ≤ now_bell`, no pending op). Only its owner may declare a siege there. |
| **slot** | (v1.1) A citizen's holding positions 1–3. Slot 1 is the first holding. A slot is *free* when it holds no holding, no open outpost ticket and no capture reservation. The slot is the holding's `order` (its Dominion weight factor). |
| **keep donor** | (v1.1) The lead host of the taking faction on the keep tile at the bell a keep is taken (§3.2 step 5). |
| **heartland** | Rings 2..=`heartland_max_ring` of a faction's own wedge (default 3). |
| **Frontier-7 / Frontier-28** | The timer presets of §3.12. The exit runs Frontier-7. |

### 3.2 Keeps and the faction map

**Opening (OpenProvince):**

- Each ring ≥ 2 province gets its keep at genesis or ring opening, on `keep::keep_tile_symmetric(terrain, sites, site_count, wedge)` with the province's wedge (v1.3, A-8; §3.1).
- It is held by the province's wedge faction, with `keep_home_guard` troops (default **100**).
- It carries flag `heartland_safe` when the province is in its holder's heartland. A heartland keep can never be contested in MC: progress never counts there.

**The contest, inside every resolved or quiet bell b (kernel `keep::advance`).** The report comes from the clash's `GarrisonResult` for the keep (`holders`, `defender_present`), or from the quiet model in a skip. Rules in order:

1. If `heartland_safe`, or `b < consolidated_until_bell`: nothing counts. Any contender is cleared without an event.
2. If `defender_present`, or no hostile faction holds the hex (`holders == 0`): a running contest is **broken** (event `KEEP_BROKEN`). Contender and progress are cleared.
3. *(M3 only; unreachable in MC.)* If two or more hostile factions hold the hex: the contest **pauses**. Under Rivalry the clash's field step keeps exactly one hostile-free set per hex (`clash.rs` 1466–1471), so `holders` has at most one bit and this step never fires in MC. It stays in the kernel for M3 alliances; `KEEP_PAUSED` (code 10) and keep flags bit 1 are reserved (R-09).
4. If exactly one hostile faction f holds the hex:
   - if `contender == f`, `progress += 1`;
   - otherwise `contender := f`, `progress := 1`, `contest_from_bell := b` (event `KEEP_CONTEST`, the keep's public horn).
5. If `progress ≥ keep_bells` (default **72**), the keep is **taken** at b (event `KEEP_TAKEN`):
   - `holder := f`; the old garrison is discarded;
   - **the donor** (v1.1, K-19) is f's lead host on the keep tile after the clash: `troops := floor(donor.troops × keep_garrison_bps / 10,000)` (default 50%); the donor gets a retire-style pending Leave at b (it returns home with the rest at the bell's settle, credited by the return settle as RetireHost's is); if the rest is below `MIN_HOST_TROOPS` (100), it joins the keep too and the donor's entry is removed;
   - **cap:** `troops ≤ MAX_HOST_TROOPS` holds by construction (a host is ≤ 30,000); `keep::open`, `keep::garrison` and `keep::advance` assert it and return `KeepError::TroopsAboveCap` instead of building a garrison `clash::validate` would refuse;
   - `consolidated_until_bell := b + 1 + keep_consolidate_bells` (default **288**);
   - `gen += 1`, `changes += 1`, `since_bell := b + 1`, `last_taken_from := old holder`;
   - contender and progress cleared.

**What the keep is and is not:**

- **No declaration and no stake.** The first counted bell is public (`KEEP_CONTEST` in the CONQUEST log and the herald), so defenders get at least 71 bells (≈ 12 h) to relieve.
- **The garrison never regrows.** No instruction adds troops to it; hosts standing on the hex defend it. A keep with 0 troops still needs 72 held bells.
- **A keep pays nothing:** no goods, Works, laurels or Dominion, and it gives no combat or economic bonus. So taking land does not make a faction stronger (no snowball loop) and does not pay a script (bot criterion).
- **The downside, stated plainly (v1.1, R-10):** a human player has no built-in reason to take a keep. The simulator's keep attacks are a separate dice roll per session (`keep_aggr`), not a value judgement, so the measured movement assumes players and bots choose to attack keeps. MC therefore adds **display-only recognition** (no points, no goods, no bonus, so the bot criterion and the doctrine band are untouched): per-player *keeps taken* (the citizens with a non-civilian host on the tile at the taking bell) and *keep-bells held* (bells a citizen's host stood on a keep its faction held while a contender counted), in `/h/standings/players.json` and `final.json`, with Chronicle titles (Warden of the Marches, Breaker of Keeps). Whether keeps should score (March-banner hours at a small Dominion weight) is **OD-14**, measured in CQ1 and off by default.
- **A keep is a forward base already:** M1's Depart looks the host up in the Province it names (`proc/host.rs`, M1 §5.11 step 1: "province = the host's"), so a host that stays on a taken keep can march on from there (≤ 72 bells ahead). Only the simulator lacks this (it sends the capturer home and searches within 2 provinces of holdings); CQ1-B measures it (`--forward`, R-12).
- **Reachability:** any faction's hosts may target a keep tile, including from a shielded holding. A keep is not "another faction's holding", so M1's Reveal step 6 already allows it.
- **Clash:** the keep is the 13th garrison of its province (K-21). Garrison id `u64::MAX − 0x1_0000 − gen`, faction = holder, walls on, posture Hold, troops × 1,000 milli-troops. A keep with hostile hosts on its hex and troops > 0 is never quiet.

**Why these numbers [sim, `sim-balance.md` §6.3]:**

| Knob | Value | Effect of changing it |
|---|---|---|
| opening guard | 100 | the dominant knob: 1k/7d March changes a day 8.2 / 4.4 / 2.4 / 0.0 at 100 / 200 / 300 / 1,000 |
| contest length | 72 bells | spans waking hours in any time zone; 36 and 144 change little |
| consolidation | 288 bells | ping-pong (re-taken within 3 days) 60–75% → 40–45% |
| garrison left | 50% of the donor | 25% raises ping-pong to 70%; 100% cuts captures by 30% |
| keep interest (`keep_aggr`) | 1.0 in the simulator | 0.5 at 1k/28d: March changes 3.0 → 2.9 a day, keep captures 44.7 → 34.3 a day, provinces ever changed 42% → 38% (`out/k1_1k28.md`); 0.25 and the 7-day presets are measured in CQ1 (R-10) |

### 3.3 March banner and the control layer

- `control::march_banner(keeps of the March's open members)`:
  - f if `2 × held_by(f) > open_keeps`;
  - otherwise contested;
  - a March whose seven members are all unopened, or all rings 0–1, has none.
- The **faction map** is the per-province control and per-March banner of the herald's `PSFCT1` file for each bell (§8.4). It is a pure function of the Provinces' bytes: keep records and site mirrors. The herald, verifier, simulator, bots, stack report and WASM all call the same kernel functions (`control::*`), so the demo map, the report and the verifier cannot disagree.
- **No on-chain banner account.** The banner is derived. Dominion is the on-chain fold (§3.10).

### 3.4 Holding sieges

**Declaration (`DeclareSiege`, P), from the hex.** Checks, in order. Codes are §5.3's.

1. Season Running, `now_bell < end_bell`.
2. The declarer's source holding (it pays the stake) is final and passes the capture lock (§5.8).
3. The target site is in state 1 (holding) or 5 (Free City) (`NotBesiegeable`).
   - Holding: the Holding account is at the mirror's generation (`CapturePending`).
   - Free City: no Holding account exists.
4. **A non-civilian host of the declarer's own holding is resident on the target's site tile** (state 1, `from_bell ≤ now_bell`, no pending op), else `NotOnHex`. Only a host that has won the field there can sound the horn. **v1.1 (K-24):** that host must be the hex's **lead host** (§3.1), else `NotLead` (78). The program ranks the Province's current entries on the tile; rosters change only at a bell's settle, so within any bell exactly one wallet can pass this check, and the order in which DeclareSieges land cannot change the result.
5. The site's conquest record is kind 0 (`SiegeBusy`), and nothing is owed on it: no stake and no reservation release (flags bits 1, 2, 5; `StakeUnsettled`). For a holding, the record's immunity does not bar the declarer's faction: `barred_faction ∉ {attacker, ALL}` or `immune_until_bell ≤ now_bell` (`Immune`; this covers post-siege immunity, post-capture immunity and Respite, §3.5).
6. The citizen's declarations today < `sieges_per_day` (default **2**; `SiegeCap`).
7. A capture target (order 2–3 or Free City) needs a **free slot** (§3.1): none of slots 2–3 holds a holding, an open outpost ticket or a capture reservation (`HoldingsFull`). The lowest free slot is **reserved** for this siege (v1.1, K-25).
8. `siege::may_besiege` v3 with relation Rivalry and no March flags:
   - Seat → `ReservedSite`;
   - same faction → `Friendly`;
   - shielded and not dormant → `Shielded`;
   - Frontier protection, where "nearby" counts **only the attacker faction's first holdings** within 2 provinces (the declarer names that Province and site) → `FrontierProtected`;
   - the owner's heartland → `Heartland`.

   A Free City skips 8. For a player target, the declarer's own first holding must not be shielded unless dormant (`Shielded`).
9. `required = siege::required_bells(walls at bell_start(now), 0)`, which is 36 + walls/50, ≤ 60. The siege must be able to finish before the season ends: `siege::can_complete_before(required, snapshot vigil, now_bell + 1, end_bell)` for a holding, `end_bell − (now_bell + 1) ≥ required` for a Free City; else `TooLate`. **v1.1 (R-08), bounded:** `can_complete_before` returns true at once when `end_bell − (now_bell + 1) ≥ 288` (any 288 consecutive bells hold ≥ 96 bells outside a vigil snapshot with at most one pending change, a kernel-proved bound pinned by `cq_vigil_window_bound`); otherwise it scans forward bell by bell and stops when `required` bells are counted or the range ends: **≤ 287 `covers()` calls**, whatever the horizon or the schedule.
10. The source holding pays `siege_stake_gold` (default **500 Gold**, `Insufficient`). For a capture target, the payer tops up the Citizen's holding escrow to **`rent(1,280)` × (open ticket + capture reservations, this one included)**, as FileTicket does (v1.1, K-25). **v1.5 (A-48): any open ticket counts, a slot-1 ticket included** (v1.4's text and code said "outpost ticket": SettleTicket takes one rent for any ticket it wins, so the reservation's rent was gone and SettleCapture was `Insufficient`).

**Effects:**

- The record becomes a siege: attacker faction, `held = 1`, `progress = 0`, `required`, the owner's **vigil schedule snapshotted at the horn** (none for a Free City), declared bell, declarer tag, source Holding key, and for a capture target the **reserved slot** (2 or 3).
- The Citizen marks the slot reserved (§5.2.3).
- Log `SIEGE_DECLARED` (the public horn). The ETA is not on chain; the herald and `fconquest.mjs` compute it with the kernel (v1.1, R-08).

**Progress** (kernel `Siege::advance` / `advance_quiet`, unchanged rules, inside every resolved or quiet bell b > declared bell):

- +1 only while all three hold:
  - the attacker faction holds the site's hex (`holders` bit);
  - no defender is present;
  - `bell_start(b)` is outside the snapshotted vigil (always, for a Free City).
- The siege **fails** at the first counted bell where the attacker faction does not hold the hex.
- It **completes** when progress reaches `required`.

**Failure** (event `FAILED`):

- If the failing bell had `defender_present`, or the owner's side held the hex ("broken by the defender"):
  - the stake is owed to the target holding **at its current generation** (`owed_gen`);
  - the holding gets `immune_until_bell = b + 1 + immunity_bells` (default **36**) **against the besieging faction only** (`barred_faction := attacker`; v1.1, K-06).
- Otherwise (the besiegers left): no immunity, and the stake is burned.
- A Free City's stake is always burned.
- A reserved slot is owed back (flags bit 5): SettleSiege (N, anyone) releases it and refunds one `rent(1,280)` to the escrow's funder.

**Completion** at bell b: occupation (§3.5) for a first holding (the reserved slot, if any, is released the same way); capture due (§3.6) otherwise.

**Season end:** a siege still active when the season ends lapses. SettleSiege returns the stake to the source holding and releases the reserved slot.

### 3.5 Occupation of a first holding (D9 kept)

- **Starts** at the completion bell b of a siege on an order-1 holding.
  - The occupier is the attacker's faction; the record keeps the declarer as `actor`.
  - **Ownership never changes.** The owner keeps building, training, mustering, garrisoning and marching. The owner's side keeps the holding hex's 3 owner slots; the occupier sits in a hostile slot.
- **Control effect:** for Dominion points, the holding's strength weight counts for the occupier's faction (§3.10). It has **no effect on the map colour**: an occupation moves points only.
- **Ends** at the first resolved or quiet bell after which:
  - the occupier's faction does not hold the hex (event `LIBERATED`); this covers an occupier host that left or died, an owner's side that won the hex and a third faction that took it;
  - or `b ≥ start + occupation_tenure_bells` (event `OCCUPATION_EXPIRED`): 72 in Frontier-7, 288 in Frontier-28.
- **Respite (v1.1, K-09, R-05):** `immune_until_bell = end + respite_bells` (72 / 288) with `barred_faction := occupier`, granted **only** on `OCCUPATION_EXPIRED` or on a `LIBERATED` bell at which the **owner's faction holds the hex**. An occupier that walks away, or a third faction that takes the hex, gives no Respite (event detail bit `no_respite`). Respite never bars a faction other than the occupier's.
- **Why:** an owner's alt in another faction could otherwise occupy the home, walk away, and buy 72 / 288 bells of immunity against everyone, again and again. Now the alt's occupation shields nothing: any other faction can break it by force (taking the hex ends it with no Respite) and declare at once.
- **Nothing else moves in MC:** no tribute, no laurel share. An occupation ends when the season ends; the final map is taken at `end_bell − 1`.

### 3.6 Capture (holdings 2–3 and Free Cities)

- **At the completion bell b (in the resolve):**
  - the site mirror flips for bell b + 1: owner faction := attacker, `gen += 1`, garrison := 0, pending garrison slots cleared, walls halved (kept whole if the attacker's doctrine is F Iron), shield 0, `held_since_hour := ⌈(b + 1) / 6⌉`;
  - **capture credit (v1.1, K-26):** the capture is *credited* when `b + 1 − 6 × held_since_hour(before the flip) ≥ capture_credit_min_bells` (a genesis Free City is always credited). Only a credited capture does `captures_by[attacker] += 1` (Dominion's 36 control-bells and the standings' captures); the record keeps the credit bit;
  - the record becomes *capture due*, with the completion bell b.

  **The map's site layer changes at b + 1.**
- **SettleCapture (D, anyone)** applies the rest. **The outcome is fixed at the completion bell** (v1.1, K-25): the captor is the declarer, the slot is the one reserved at the horn, the rent is already escrowed for it, and the credit bit is set. The caller, the timing and the order of several settles change nothing.
  - **Capture of a holding:**
    - the Holding keeps its address; owner := declarer, `order := reserved slot`, `gen := mirror gen`;
    - buildings, queue and tier stay; trained reserve := 0; **stores stay if the capture is credited, else they are zeroed** (an uncredited recapture moves no goods);
    - `last_owner_action := now`; shield 0;
    - `prev_owner_tag`, `prev_gen`, `prev_home` (the victim's first holding) and `captured_bell` (= b) are recorded;
    - the victim's escrowed seal bonds are refunded to the victim's funder at once;
    - the Holding's rent moves from the captor's escrow (the reservation's rent) to the victim's rent payer (the rent swap);
    - both Citizens' slot lists and both JoinShards are updated; the reservation is consumed;
    - the stake returns to the source holding.
  - **Free City capture:** the Holding is created from the reservation's rent (Hamlet at the mirror tier, empty stores, `order := reserved slot`); **v1.4 (A-36): the stake returns to the source Holding, and the init takes only the shortfall to rent-exempt from the reservation (the rest stays escrowed for its funder).**
  - **No raze in MC.** A reservation guarantees the slot and the rent, so v1.0's raze branch is unreachable and is removed (CAPTURE_SETTLED outcomes 1 and 3 are reserved). A raze rule can return in M3 as a chosen action.
- **The victim's hosts:**
  - a host whose id names the captured Holding's previous generation keeps fighting for the victim's faction;
  - in transit, it settles normally and returns to `prev_home` (the victim's first holding), never into the captured Holding;
  - resident elsewhere, it stays where it is, defending as before, until **the victim retires it** with RetireHost (v1.1, K-27: the victim's wallet or session during the season; anyone only after `end_bell`). A host never retired simply keeps fighting until it dies or the season ends.

  The captor cannot command them, and no third party can choose when they leave a hex. One generation of history is kept; a second capture before the first victim's transits settle strands the oldest under M1's rule, and the verifier reports `DoubleCaptureStranded`.
- **Immunity after a capture:** the captured holding gets `immunity_bells` (36) **counted from the completion bell** (`immune_until_bell = b + 1 + immunity_bells`, against every faction), so a delayed settle never lengthens it.

### 3.7 Free Cities

| Rule | Value |
|---|---|
| Genesis Free Cities | one per province with `ring ≥ free_city_min_ring` (default **4**; 0 = none), placed by OpenProvince on `terrain::free_city_site(ring_seed, canonical P,Q)`, the same canonical site in every wedge |
| Garrison | `free_city_garrison` (default **300** troops), Hamlet, walls 0, no regrowth, faction NEUTRAL (hostile to all) |
| Released holdings | **v1.1 (R-07, R-14):** ReleaseDormant works as in M1: the site becomes released-free (state 3), never a Free City. A genesis Free City never expires (`neutral_until_bell` is gone), so no Free City changes state under a live siege |
| Vigil, shield, Frontier protection, heartland | none |
| Emission and control | no production; a neutral side in Dominion's denominator |
| Siege and capture | as §3.4 and §3.6; no defence immunity, no Respite; post-capture immunity as §3.6 |
| Capacity | one site in twelve from ring 4 is not ticketable; OpenRing's fill trigger counts occupied sites as in M1 |

### 3.8 Holdings 2–3: outposts

`FileOutpost` (P) files a site ticket that SettleTicket settles as order 2 or 3, through M1's cohort machinery: ≤ 3 preferred sites, the lottery by the bell's seed, displacement inside a cohort, finality by cohort. Checks:

| Rule | Value |
|---|---|
| Count | a free slot (no holding, no open ticket, **no capture reservation**; v1.1, K-25); the ticket takes the lowest free slot; one ticket set at a time (M1's Citizen ticket fields, with the slot in `slots`, §5.2.3) |
| Prerequisite | first holding final and at **Town** or better; a ticket for slot 3 needs slot 2's holding final (a slot 2 that is only reserved by a siege does not count) |
| Ring | **> `heartland_max_ring`** (outside every heartland, including the own) |
| Range | within **3 provinces** of one of the citizen's final holdings (named in the instruction, read-only) |
| Outpost rule | in a province where the citizen's faction holds **< 50%** of the province's strength weight at filing (an empty province qualifies) |
| Land gate | the Frontier's folded free sites ≥ 20% of open sites |
| Cost | settler cost `duplicate_cost(SETTLER_COST, n − 1)` from the named holding's stores, paid at filing, refunded if the ticket expires or is displaced. **Known divergence (v1.5, A-49; owner item 3):** the merged program pays it at filing and **never refunds it** (`OUTPOST_SETTLED.anchor_key` is logged 0); the simulator charges only a settled outpost. Neither side is changed until the owner decides |
| Close | refused at or after `end_bell − 24` (a cohort closes within 24 bells) |
| Shield | `outpost_shield_secs` (default **2 h**); a shielded outpost's hosts still cannot target other factions' holdings |

### 3.9 Protection and the governance defaults

| Protection | MC rule |
|---|---|
| Shield (first holdings) | `shield_secs` (Frontier-7 24 h, Frontier-28 48 h); `shield_late_secs` after `shield_late_after_secs` (24 h after day 2 / 72 h after day 7); a shielded holding can be besieged only when dormant |
| Frontier protection | holdings founded after `frontier_protect_after_secs` (12 h / 2 d) can be besieged for `frontier_protect_secs` after their shield (36 h / 7 d) only by a faction with a **first** holding within 2 provinces |
| Vigil | 8 h a day; snapshotted at the horn; changes as M1 (CL-09) |
| Heartlands | no holding sieges and no keep contests |
| Seats, Concord | never |
| First holdings | occupied, never taken; tenure, then Respite (against the occupier's faction). **The one way a home is lost is M1's dormancy release**, unchanged: in Frontier-28 after `release_after_secs` (10 days) without an owner action the site becomes a plain free site (not a Free City). In Frontier-7 no home is released (`release_after_secs` = the season length, v1.1 R-14); a home dormant for 3 days can be besieged while shielded, which means occupied, never taken |
| Immunity | 36 bells after a siege the defender broke (against the besieging faction only), and after a capture (against every faction, counted from the completion bell) |

| M3 lever | MC default (season parameters; the program refuses any other value) |
|---|---|
| Relations | **Rivalry between every pair**. Each faction is its own side for the hex fair share |
| War decree | none: heartland sieges and heartland keep contests are disabled |
| March truce / hostility | none (`false`) |
| Peace, NAP, Alliance | none |
| Mandates | Herald's Call as display data (§3.10) |
| Auto-reinforce | client, bots, opt-in relay as ordinary sealed marches; the kernel's `auto_reinforce` (same March, ≤ 25%, 4 largest) is the reference selector |
| Doctrine civic powers tied to War (A +12 bells; C war horn) | inert |

M3 plugs in by changing these inputs (`relation(f, g)`, March flags, the heartland path, a Mandate board), not the rules.

### 3.10 Dominion, standings and Herald's Call (game points)

- **Hourly snapshot.** At every bell `b = 6h`, inside that bell's resolve or skip, each Province writes `snap[h mod 6] = {h, weight[7]}`. `weight` is in centi-strength-weight units per side (factions 0–5, neutral 6):
  - each holding in site state 1, **provisional included** (v1.3, A-9, PO-7): `floor(laurel::strength_weight(tier at b, the garrison bell b leaves (after its clash and its settle; v1.4, A-34), order − 1) / 10,000)`;
  - the side is the occupier's faction while occupied, the mirror faction otherwise (dormant included), neutral for a Free City.
  - Free and released sites add nothing.
  - **Why provisional holdings count (v1.3):** finality is a Holding fact (`final_ts` and the ticket cohort) that M1's lazy flip writes only when an instruction carries the Province, so a Province-side bit would lag it, and the v2 site mirror has no free byte. The snapshot therefore reads the site state alone, as `conquest_model` already did (CQ1-C D-10). A holding is provisional for at most about 24 bells after it is won, the same for every faction. No layout changes. The per-capita denominator below ("active members", citizens with a final holding) is unchanged.
- **FoldMarch(m, h)** combines the seven members' hour-h samples in strict hour order:
  - controller = the side with `2·w ≥ Σw` **and strictly more than every other side**; otherwise contested;
  - the controller faction gets `dominion_per_hour` (**6**) control-bells and one control-hour;
  - `captures[f]` = Σ members' `captures_by[f]` (credited captures only, §3.6);
  - a member resolved only up to `≤ 6h` refuses the fold (`FoldTooEarly`; lag only waits);
  - a member whose ring slot already moved past h makes the hour **lost** (no credit to anyone, `lost_hours += 1`).
- **Faction Dominion** = Σ over MarchStates of `dominion_bells[f] + dominion_per_capture (36) × captures[f]`. The herald and verifier sum it after each fold, divide by active members (citizens with a final holding) and show it as an **unofficial** index with the clamp and γ = 0.6 damping of DESIGN §5.6. Prosperity, Knowledge and Concord are not scored in MC.
- **Standings** (herald, per hour): provinces and Marches by keep control, keeps taken and lost, Dominion, sieges won and lost, occupations, liberations, credited captures. **Per player (v1.1, R-10, display only):** keeps taken, keep-bells held, sieges won, captures, liberations; Chronicle titles in `final.json`.
- **Naming (v1.1, R-15):** the map colour is *control* (keeps). The Dominion controller of a March is shown only as *Dominion lead* in standings, never as a map colour or fill; HANDOFF-UI says so in its first line.
- **Herald's Call** (display only, no reward): at each day boundary, `control::herald_call(control map, day seed) → one March per faction`:
  - the March adjacent to the faction's controlled provinces with the most enemy-held contestable keeps per distance;
  - for the faction with the fewest provinces, its nearest March lost within 2 days (Rally).

  Bots use it as a tie-breaker; the UI may show it. M3's Mandates replace it.

### 3.11 Season end

| Item | Rule |
|---|---|
| Marches | Depart refuses `arrive_bell ≥ end_bell` (M1 O-M1-25) |
| Sieges | DeclareSiege refuses one that cannot finish before `end_bell` (`TooLate`); one active at the end lapses, and SettleSiege (N) returns the stake |
| Keep contests | no resolve exists for bells ≥ `end_bell`, so none completes at or after the end; a running contest just stops |
| Occupations | end with the season (no state crosses it) |
| Outposts | FileOutpost refused at `≥ end_bell − 24` |
| Folds | the last foldable hour is the one whose bell `6h < end_bell` |
| The final map | `PSFCT1` of `end_bell − 1` and the standings at the last fold; `/h/season/final.json` publishes them, and the verifier recomputes them (the Chronicle record) |
| After the end | only settles and closes (SettleSiege, SettleCapture, RetireHost by anyone, CloseMarch after end + 72 h) |

### 3.12 Timer presets (SeasonParams v2, fixed at CreateSeason)

| Parameter | Frontier-7 (`MC_LOCAL_7D`: exit, nightlies, demo) | Frontier-28 (`MC_SEASON_28`) |
|---|---|---|
| `heartland_max_ring` | 3 | 3 |
| `keep_bells` / `keep_consolidate_bells` | 72 / 288 | 72 / 288 |
| `keep_home_guard` / `keep_garrison_bps` | 100 / 5,000 | 100 / 5,000 |
| `sieges_per_day` / `siege_stake_gold` / `immunity_bells` | 2 / 500 / 36 | 2 / 500 / 36 |
| `occupation_tenure_bells` / `respite_bells` | 72 / 72 | 288 / 288 |
| `free_city_min_ring` / `free_city_garrison` | 4 / 300 | 4 / 300 |
| `capture_credit_min_bells` (v1.1, K-26; replaces v1.0's `free_city_window_bells` at the same offset) | 144 | 288 |
| `shield_secs` / `shield_late_secs` / `shield_late_after_secs` | 86,400 / 86,400 / 172,800 | 172,800 / 259,200 / 604,800 |
| `outpost_shield_secs` | 7,200 | 7,200 |
| `frontier_protect_secs` / `frontier_protect_after_secs` | 129,600 / 43,200 | 604,800 / 172,800 |
| `dormant_after_secs` / `release_after_secs` | **259,200 / 604,800** (v1.1, R-14: 3 days / the whole season, so no home is released in a 7-day season; v1.0's 30 h / 60 h were harsher than M1's own 7-day preset, 5 / 10 days) | 432,000 / 864,000 (M1's values) |
| `dominion_per_hour` / `dominion_per_capture` | 6 / 36 | 6 / 36 |
| `outpost_range` / `outpost_tier_min` / `outpost_share_bps` / `outpost_close_bells` | 3 / Town / 5,000 / 24 | 3 / Town / 5,000 / 24 |
| `retire_hosts` | 1 | 1 |
| relations / war / truce / hostility | Rivalry / 0 / 0 / 0 | Rivalry / 0 / 0 / 0 |

**Test preset `MC_TEST` (v1.1, R-18; itests and smokes only, never the exit or the demo):** Frontier-7 except `heartland_max_ring` 2, `free_city_min_ring` 3, `shield_secs` = `shield_late_secs` 7,200, `outpost_tier_min` Hamlet, `keep_bells` 24, `keep_consolidate_bells` 48, `occupation_tenure_bells` = `respite_bells` 24, `immunity_bells` 12, `capture_credit_min_bells` 36, `frontier_protect_secs` 0. CreateSeason accepts it (every value is inside §5.2.5's ranges); `presets.json` carries it beside `MC_LOCAL_7D` and `MC_SEASON_28`.

**Unchanged from M1:**

- siege base 36 bells, 50 walls per bell, required ≤ 60 without a doctrine extra;
- vigil 8 h;
- 4 arrival slots per faction per province-bell; ≤ 8 residents per faction, ≤ 48 per province;
- the join window and the bell length.

### 3.13 RULES_VERSION bump policy and re-runs

- **MC bumps `RULES_VERSION_FRONTIER` 10 → 11** and these module versions:

  | Module | Version |
  |---|---|
  | `SIEGE_VERSION` | 2 → 3 |
  | `HOLDING_VERSION` | 2 → 3 |
  | `CLASH_VERSION` | 3 → 4 (13 garrisons) |
  | `CAMP_VERSION` | 1 → 2 (never on the keep tile) |
  | `TERRAIN_VERSION` | 1 → 2 (`keep_tile`, `free_city_site`) |
  | `GEOMETRY_VERSION` | 1 → 2 (heartland as a parameter) |
  | `KEEP_VERSION` | new, 1; **2** since the Wave-1 close (v1.3, A-10: the symmetric keep tile; `KERNEL_VERSIONS_V2` only) |
  | `CONTROL_VERSION` | new, 1 |

  Each is added to `KERNEL_VERSIONS`. The keep constants and the conquest-parameter validation ranges join `ruleset_hash_input()`.
- **`RULESET_HASH` changes.** `frontier_abi::presets::RULESET_HASH` is regenerated and pinned by a test. The M1 value (`72c6b583…4bd9`) is kept in that test's doc comment and in DECISIONS. The v2 program refuses any Season with another hash (`RulesetMismatch`), so an M1 season can never meet a conquest program.
- **M1 outcomes stay bit-identical where conquest does not reach:** `m1_rules_keep_the_phase_b_digests`, `occupancy_empty_keeps_the_phase_b_digests` and the 4,320-input clash equivalence MUST stay green (no keep and ≤ 12 garrisons give the M1 clash).
- **Any later outcome-changing kernel change inside MC** bumps its module version again, is an amendment (§16), and re-runs:
  - the doctrine CI proxy gate;
  - the best-response criterion;
  - `mapmove-gate`;
  - overnight, the 1,500-season band.

  A change that keeps every constant but changes an algorithm MUST bump.
- **v1.3 (A-10): the Wave-1 close is such a change, made before Gate CQ1 closes.** The symmetric keep tile (§3.1), the MC train-cost table and the Knight bound (§3.16) change MC outcomes. Each kernel that carries one gets a bumped version **in the v2 version list only** (`KERNEL_VERSIONS_V2`: `keep` 1 → 2, `catalog` 1 → 2 as `CATALOG_VERSION_V2`, `doctrine` 1 → 2 as `DOCTRINE_VERSION_V2`; `W1C-A-kernels-NOTES.md`), the v2 tables join `ruleset_hash_input_v2()` (after the conquest constants: the tag `MC-TABLES-v1`, the train table and the Knight bound), and **`RULESET_HASH_V2` is re-pinned once** (`1607f62f…2a5a` → the value the integrator records after the merge in the integration notes and DECISIONS CQ-I; the kernels unit's branch pins `b6dd0f3f…8274`). The v1 version list, `ruleset_hash_input()`, M1's `RULESET_HASH` (`72c6b583…4bd9`) and every M1 digest stay bit-identical. All four re-runs above are part of the re-run of Gate CQ1 (§12).
- **Thresholds freeze at Gate CQ1** (`frontier-sim/thresholds/mc-7d-1k.json`, `mc-28d-10k.json`). **v1.3:** both files are re-derived by their defining commands on the v1.3 simulator (the E1 planner, 10e′, K2 and the symmetric keep tile) with the v1.3 floors of §13.4 and §8.7, and they freeze when the re-run Gate CQ1 is green. Changing them later is an amendment with a reason, never a tuning step on the stack.

### 3.14 Pinned constants not in SeasonParams

| Constant | Value | Kernel |
|---|---|---|
| `MAX_GARRISONS` | **12, unchanged** (sites; in `ruleset_hash_input`, the camp rule and `SITES_N`) | clash |
| `MAX_GARRISONS_WITH_KEEP` | 13 (12 sites + keep), used by `validate` and the keep path only | clash |
| keep troops | ≤ `MAX_HOST_TROOPS` (30,000) in every reachable state; `keep_home_guard ≤ MAX_HOST_TROOPS` checked by CreateSeason | keep |
| keep garrison id | `u64::MAX − 0x1_0000 − gen` | keep |
| Control sides | 7 (factions 0–5, neutral 6) | control |
| Snapshot unit | centi-strength-weight (`/ 10,000`), u16 | control |
| Snapshot ring | 6 hours | control / ABI |
| Strict majority | `2·w ≥ Σ` and strictly ahead | control |
| Banner | `2 × held > open keeps` | control |
| Lasting change (criterion 10) | ≥ 6 bells | control (`lasting_changes`) |
| Keep tile rule (v1.3, A-8) | `keep_tile_symmetric` with the province's wedge (§3.1); the same tile in every wedge | keep |
| Snapshot holdings (v1.3, A-9) | every holding in site state 1, provisional included (§3.10) | control |
| MC train cost (v1.3, A-11, K2) | the v2 train-cost table of §3.16: a Horseman pays the Spearman's ore and gold (no unit-variant surcharge); every other unit as M1's `catalog::train` | catalog |
| Knight bound (v1.3, A-12) | an MC doctrine table may not field the Knight line (§3.16) | doctrine |
| `SETTLER_COST`, `STARTER_KIT`, tier weights, `garrison_factor_bps` | unchanged | catalog / laurel |

### 3.15 Site-state invariants (v1.1, R-07)

Every one is a program check, a P12 property (§13.3) and a verifier rule (V22):

| # | Invariant | Enforced by |
|---|---|---|
| S1 | A site in state 0, 3 or 4 has an all-zero conquest record. | ReleaseDormant zeroes the record; SettleTicket and FileTicket/FileOutpost refuse a site whose record is not zero (`SiegeBusy`) |
| S2 | A record of kind 1, 2 or 3 sits only on a site in state 1 or 5. | DeclareSiege's check 3; nothing changes a site's state while such a record lives (S3, S4) |
| S3 | ReleaseDormant refuses while the site's record is kind 1, 2 or 3 or owes anything (`SiegeBusy` / `StakeUnsettled`); it runs once the record is kind 0 and settled. | ReleaseDormant |
| S4 | A genesis Free City never changes state except by capture. | no expiry exists in v1.1 |
| S5 | A stake owed to a site's Holding is paid only to that Holding at `owed_gen`; any other generation burns it. A stake owed to `src` names a generation in its host-id form. | SettleSiege |
| S6 | Every change of a site's owner (capture completion, SettleTicket, ReleaseDormant) leaves no kind-0 bits of the previous owner except the post-capture immunity the change itself writes. | the three writers |
| S7 | No raze state exists; CloseHolding is M1's (after a release only). | §3.6 |

### 3.16 Doctrines and the MC train cost (v1.3, A-11, A-12; PO-2, K2)

- **The doctrine table is M1's, unchanged** (`doctrine::DOCTRINES`): A, C, D and E field the Spearman line; B and F the Horseman line (F with `variant_bps` × 1.10).
- **Why MC changes a cost.** MC marches about 5× as much as M1. In the simulator the cavalry doctrines pay the unit-variant surcharge (the ore and gold a Horseman costs above a Spearman) on every march, and under MC B and F fell to about 11% win rate against the 16.7 ± 2 band: CI proxy 3/6, overnight 2/6 (`integ-CQ1-NOTES.md` §4.8). Changing the holding-contest economics did not restore the band at any stake level, and switching outposts off broke the bot criterion (1.068) (E4).
- **K2, the MC train cost.** In an MC season, Train (0x42) prices troops with the **v2 train-cost table** `catalog::train_v2(unit, n)`:
  - food as `catalog::train`;
  - **Horseman: ore and gold at the Spearman's rate** (`pc = 6`: ore `⌊20 k × 6 / 6⌋`, gold `⌊10 k × 6 / 6⌋` with `k = ⌈n / 100⌉`), so B and F pay no unit-variant surcharge;
  - **every other unit exactly as `catalog::train`**: the Knight keeps its full cost (`pc` 16), and so do the Archer, Pikeman, Crossbowman and Scout.

  M1 seasons keep `catalog::train`, so the M1 rules and digests are unchanged. Only Train's cost changes: Depart, Muster and every march cost are as before. The simulator charges at each march what the chain charges at Train (`catalog::train`'s doc), so under `--rules mc` it charges a doctrine unit's march the v2 table's surcharge (`catalog::variant_surcharge_v2`: 0 for every line of the season table, so B and F march like A; §8.7 item 5); `--rules m1` is unchanged.
- **The Knight bound.** `doctrine::validate_table_v2(t)` is `validate_table(t)` plus a refusal of any doctrine on a line of `bounds::REFUSED_LINES_V2 = [Knight]` (new variant `DoctrineError::RefusedLine`; an M1 refusal still comes first): **no MC doctrine table may field the Knight line.** The season table passes unchanged. With the Knight's train cost kept, a direct `Train(Knight, n)` (Train accepts any unit 0–6 whatever the faction's doctrine) is never priced below M1. The doctrine gate's Knight control stays a simulator control and must still be rejected (§12).
- **Evidence:** CI proxy 6/6, max |Δ index| 0.100% (baseline 3/6) [C]; the overnight 1,500-season band 6/6 on seeds 10000, 20000 and 30000, and E4's independent implementation gives the identical table [C]; seeds 40000 6/6 with B at 14.8% (the band edge is 14.67%) [C]; with the symmetric keep tile, overnight 6/6, max |Δ| 0.102%, and all three doctrine controls rejected [P1] (OWNER-OPTIONS-W1 PO-2). Charging the surcharge at Train only and keeping it (the chain-faithful model of the v1.2 cost) gives 2/6 [C]. **v1.3 (A-26, A-29):** the overnight 6/6 holds with a lone (human-model) faction's Rally host still sent home on arrival, a simulator defect kept on purpose because the package was measured that way; with the stay for every policy the band is 5/6 (E 18.9%). On fresh 1,500-season sets the band is not robust: seeds 90000 give 5/6 (C 18.8% against the 18.67% edge), seeds 110000 6/6; one win rate's standard error at 1,500 seasons is about 1 point, so even six balanced doctrines miss the ±2 band on some doctrine in about one set in five. The gate line runs seeds 10000 (6/6). Changing the band rule, the seeds or the doctrine tuning is the owner's (A-29).
- **Off-chain, by version (R-22):** every re-computation of a Train cost dispatches on the season: `catalog::train_v2` for an MC season, `catalog::train` for an M1 season. This covers the verifier's Train replay (`crates/verify/src/holding.rs` calls `catalog::train` today; CQ3-A), `fclient` and the bots' affordability checks (CQ2-D, CQ2-F), and any cost the WASM or the SDK shows (CQ3-D, CQ3-C). The M1 fixtures keep the v1 path.
- **Player-visible:** in an MC season a cavalry doctrine's troops cost the same ore and gold as a Spearman's. The join-page text (CQ4-E) states it.

---

## 4. Conventions every implementer follows

M1-CONTRACT §3 applies unchanged, except where this section says otherwise:

- toolchains and builds (§3.2), with `scripts/build-frontier.sh --twice`;
- code rules (§3.3): no `unwrap` in the program, checked arithmetic, fixed-offset accessors, never `CreateAccount`, recompute every keyed address, no hand-copied constants;
- the integrator's ownership of manifests and locks (§3.4, I-55);
- the tests every unit writes (§3.5).

### 4.1 Repository layout (new paths)

```
permutation-rules/src/frontier/{keep,control}.rs           new kernels (§7)
permutation-rules/tests/frontier_conquest.rs
permutation-rules/vectors/{keep-vectors-v1,control-vectors-v1}.json
frontier-abi/src/conquest_model.rs                         the shared conquest step (program, herald, verifier, itest, wasm)
frontier-abi/src/layout/{march.rs, conquest.rs}            MarchState, the Province conquest block
permutation-frontier/src/proc/conquest.rs                  0xA0–0xA2, 0xA5–0xA7
permutation-frontier/svm-tests/src/{ix,cover,world}/conquest.rs, tests/conquest.rs
frontier-sim/src/{conquest,campaign}.rs, frontier-sim/thresholds/mc-7d-1k.json, mc-28d-10k.json
frontier-node/crates/agents/src/campaign.rs
frontier-node/crates/herald/src/{cqfmt,control,conquest,standings,cqroutes}.rs
frontier-node/crates/verify/src/checks/{v14..v22}.rs
frontier-abi/src/v2/**, frontier-abi/vectors/v2/**             v1.1: the v2 names live beside v1 until each owner switches (§5.1)
scripts/cq-regen.sh                                         the integrator's generator run (§4.2)
frontier-node/crates/stack/src/mapmove.rs
frontier-node/configs/{cq-exit,cq-nightly,cq-rehearsal,cq-smoke}.toml
frontier-node/fixtures/cq/**                                recorded conquest mini-seasons
scripts/{cq-nightly.sh,cq-run-exit.sh,cq-ownership-check.sh}
permutation-server/web/frontier/{fconquest,fcontrol,fcqstate}.mjs   web data modules (ours; fcqstate holds MC's state slices, v1.1)
permutation-gateway/test/web-frontier-cq-*.test.mjs, test/fixtures/frontier/cq/**
docs/frontier/conquest/{CONQUEST-CONTRACT.md, HANDOFF-UI.md, CQ*-NOTES.md, runs/**, CQ-EXIT-NOTES.md}
```

### 4.2 Git, branches and approvals

- **Branches:**
  - Each unit works in its own worktree `.claude/worktrees/cq-<unit>` on branch **`frontier/cq-<unit>`** (for example `frontier/cq-1a-rules`).
  - Wave 1 branches are cut from `codex/frontier` at `CQ0`. **v1.1 (R-16, R-19):** a later wave's branches are cut from `frontier/cq-integ` at the previous wave's gate commit.
- **Integration branch: `frontier/cq-integ`** (worktree `.claude/worktrees/cq-integ`).
  - The integrator merges the wave's branches in the order of §11 and runs the wave gate (§12).
  - **`codex/frontier` is not fast-forwarded during MC** (v1.1). It stays the design chat's base with the M1 program and v1 web artifacts, so its preview on 41041 keeps working. The integrator fast-forwards it once, after the MC exit (Gate CQ5) and with the owner's consent.
  - At the start of every wave, and whenever `codex/frontier` moves (for example the design chat's `ui-shell` merged with the owner's consent), the integrator merges `codex/frontier` into `frontier/cq-integ` and re-runs the web and herald lines.
  - **Generated outputs** (`web/frontier/abi.mjs`, `web/sdk/frontier/**`, `permutation-gateway/client/src/frontier/abi-*.mjs`, `permutation-gateway/test/frontier-vectors.json`, the WASM build and its vectors, every `vectors/*.json`) are regenerated by the integrator (`scripts/cq-regen.sh`: the existing generators, then their `--check` lines) **in the same merge** that changes their source, in every wave.
- **Local commits only. No push, ever, without a new owner approval.**
  - Commit subject: `Frontier CQ <unit-id>: <what changed>`.
  - Body: the §-ids, K-ids and gate ids touched.
  - Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **No devnet or mainnet transaction. No install or download.** The real-round archive at `data/drand-archive-quicknet-g0-1788998400` (approved and fetched for M1) is reused read-only. A new G0 would need a new download, which is not approved.
- **Notes:** each unit writes `docs/frontier/conquest/<unit-id>-NOTES.md` (what landed, measurements, deviations, dependency requests). If a hook refuses a file named `REPORT.md`, the `-NOTES.md` name is the rule anyway.
- **Integration window:** up to two working days after each merge. The integrator may change any file except the design chat's (§4.5) to make the gate green, one commit per gate item, subject `Frontier CQ integ-W<n>: <gate item>`.
- **Out-of-ownership files:** a unit MUST NOT modify a file outside its ownership list. If it needs one, it asks the integrator, who either amends this contract (§16) or assigns the change to the owning unit.

### 4.3 Ports

- **MC binds only 41300–41999:**

  | Use | Ports |
  |---|---|
  | exit and its re-runs | base **41300** (41300–41399) |
  | unit and itest dev stacks | 41400–41599 (base 41400 + 20 × unit index) |
  | wave smokes (`cq-smoke.toml`) | base **41600** |
  | the 7-day rehearsal | base **41700** |
  | nightlies | base **41800** |

  | the design chat's MC data source: `frontier-herald --fixture conquest` (from Gate CQ3), and later a recorded rehearsal slice, read-only | **41900** (v1.1, R-20; told to the design chat in the wave-3 note) |

- **Never bound:** 41000–41099 (the paused `m1-exit` stack the owner spectates), 41041 (the design chat), 41100–41299, and M1's reserved list (4185, 4190, 4191, 4194, 18899, 17799, 28899, 27799, 26699, 5185, 5191).
- `frontier-stack` with `--conquest` refuses any port outside 41300–41999 (`check-ports` exit 1).
- In-process tests bind `127.0.0.1:0` only.
- The `m1-exit` stack's processes, files and chain are never touched. Reading its run directory is allowed only for the negative control of criterion 10 (§13.4), from a copy.

### 4.4 Tests every unit writes (prefixes, so gates filter)

| Tree | Prefix |
|---|---|
| svm-tests | `g01_cq_*` (budgets), `g02_cq_*` (pre-funding), `g03_cq_*` (forgery and re-creation), `g11_cq_*` (skip ≡ resolve), `g13_cq_*` (one per (instruction, error)), `p_cq_*` (properties P1–P13, §13.3) |
| kernels | `cq_*` in `frontier_conquest.rs` and unit tests |
| frontier-node | `cq_*`, plus `inproc_cq_day` and `g14_cq_*` (itest) |
| JS | `web-frontier-cq-*.test.mjs`, `frontier-cq-*.test.mjs` |

Every vector file has exactly one producer and one freshness test, as M1 §3.5.

### 4.5 The design chat's files (never touched by an MC unit)

On `codex/frontier` and the design chat's branch `frontier/ui-shell` (v1.1, R-19: the list now covers everything the eight `ui-shell` commits after `CQ0`, `d4a3448`…`246b1fd`, touch):

- `permutation-server/web/frontier/hud/**`, `art/**`, `people/**`, `screens/**`;
- `map/sprites.mjs`, `map/fmap.mjs`;
- `app.mjs`, `frontier.css`, `index.html`, `practice.html`, `spectate.html`, `fui.mjs`, `onboarding.mjs`, **`controller.mjs`, `fstate.mjs`** (MC no longer edits these two; §9.1 moves MC's state into new modules);
- `permutation-server/web/lang/en-frontier-play.mjs`;
- `frontier-node/crates/herald/src/roster.rs`, `frontier-node/crates/herald/tests/server.rs`;
- `permutation-gateway/screens/**`;
- `permutation-gateway/test/web-frontier-{hud,people,playtest,march}.test.mjs`;
- and `permutation-server/web/session.mjs` (M1 rule).

**Shared herald files, edited by MC only at named hooks:** `frontier-node/crates/herald/src/{lib,fold,server}.rs`. MC's herald code lives in new modules (`cqfmt`, `control`, `conquest`, `standings`, `cqroutes`); MC touches `lib.rs` only with `mod` lines, `server.rs` only with one `cqroutes::mount(…)` call, and `fold.rs` only with one `conquest::on_record(…)` dispatch and one completeness hook, each inside a `// MC hook` block. The integrator resolves conflicts there when `codex/frontier` is merged in.

`scripts/cq-ownership-check.sh <branch>…` fails when a commit **of a `frontier/cq-*` branch since that branch's own fork point** touches one of the listed paths, or touches a shared herald file outside a `// MC hook` block. **v1.2 (A-2):** every commit of `FORK..TIP` is checked, whatever parent it came through (a helper branch merged into a unit branch is counted); exempt are the commits that arrive through a merge of `codex/frontier` and the commits a merge of `frontier/cq-integ` brings in (never the branch's own first-parent commits); a merge counts for its own lines. A block runs from an opener line `// MC hook …` to an end line `// MC hook end`, **each marker alone on its line**; a marker with code before it is no marker, and an unclosed block is a violation. The paths the design chat's branch touched since `CQ0` beyond this list (its "footprint") are **reported, not enforced** (`--footprint-strict` enforces them): §11 and §9.1 give some of them to MC units (`permutation-server/web/lang/en-frontier.mjs` to CQ3-D). It runs in every gate.

MC's only map-module change is the fill and sigil source in `map/layers.mjs` (§9.1), which no design-chat commit has touched since `CQ0`. If one does before CQ3, the change moves into the hand-off instead.

---

## 5. Program interface (normative)

### 5.1 Versioning against the frozen M1 ABI

- **Frozen:** `frontier-abi` v1 (M1 §5.3–§6): byte layouts, tags 0x01–0x70, errors 1–61, log kinds 1–70, entity kinds 1–7, seed tags, `ABI_VERSION = 1`.
- **ABI v2 is a strict superset:**
  - no v1 offset, tag, error or log kind changes meaning;
  - v2 chained headers write `layout_version = 2`. **v1.1 (R-22): readers dispatch on the version.** `fclient`, the herald and the verifier read v1 and v2: a Season's `program_version` and every account's `layout_version` pick the decoders and the checks (an M1 season: V1–V13 with v1 decoders; an MC season: V1–V22). The M1 fixtures in `frontier-node/fixtures/verify/` (15 MB: `land-program`, `march-program*`, `w6s7-*`) stay as **v1 regression inputs** and are never re-recorded; T1–T24 keep running on them. The v2 program itself refuses v1 accounts (`RulesetMismatch`), as before;
  - new numbers: tags 0xA0–0xA7 (0xA8–0xAF reserved), errors 62–78, log kinds 80–89, entity kind 8 (MarchState), seed tag `mc`.
- **Staged (v1.1, R-16).** Wave 1 is additive: `frontier_abi::v2::*` (layouts, tags, errors, logs, `Ix::ALL_V2`, `AccountKind` v2 additions, `RULESET_HASH_V2`, `ruleset_hash_input_v2()`), kernel additions under new names (`geometry::is_heartland_in(p, f, max_ring)`, `clash::MAX_GARRISONS_WITH_KEEP`, `siege` v3 functions beside v2), and every v1 name keeps its value. So M1's `RULESET_HASH`, `Ix::ALL`, the fclient twin tests and the JS vectors are unchanged at Gate CQ1. **v1.3 (A-13, PO-6): the v1 WASM artefact is the one exception.** Its bytes changed in Wave 1 (205,623 → 205,686 B: it links the shared clash and camp code and `frontier-abi`'s v1 modules, a code-layout change), and the owner accepted them as **behaviour-identical**: `frontier-wasm/vectors/wasm-vectors.json` (one recorded call per export) stays byte-identical, and `web-frontier-wasm.test.mjs` replays every recorded answer through the new artefact. Every other v1 generated output stays byte-identical. A later change that moves the v1 WASM bytes again is accepted on the same two conditions only. Wave 2 switches the program, `fclient` (its twin tests compare v2 too), keeper, herald and bots; Wave 3 switches the web, SDK, WASM and verifier. v1 names are never removed (the M1 record).
- **Per season, never in place.**
  - The program crate on `codex/frontier` becomes the v2 program after Wave 2. It embeds the new `RULESET_HASH` and refuses any other Season.
  - v1 accounts are never migrated.
  - The M1 release `.so` (`d85e1bd7…2281`) stays the build of record for M1 seasons, and the paused `m1-exit` stack keeps it.
  - The MC release `.so` gets its own build record (`scripts/build-frontier.sh --twice` → `docs/frontier/conquest/CQ4-A-NOTES.md`), pinned by `scripts/cq-run-exit.sh --expect-so-sha256`.
- **Regenerated by the integrator, never hand-entered:**
  - `budgets.rs` (CU from G1; `L(kind)` from the release `.so` and its `--max-len`);
  - `presets.json` (`MC_LOCAL_7D`, `MC_SEASON_28`; the M1 presets stay for the record but CreateSeason v2 refuses `program_version = 1`);
  - every vector file;
  - the web SDK.

### 5.2 Accounts and layouts

#### 5.2.1 Province v2 (`pv‖P,Q`, 4,736 B; created by OpenProvince from its wedge's ProvinceFund)

- **Bytes 0..4,096:** exactly M1, including the 232-B reserve at 3,864 (kept for M2/M3).
- **Site mirror (64 B per site), v1 reserved bytes given a meaning:**

| Offset | v1 | v2 |
|---|---|---|
| 0 `state` | 0 free, 1 holding, 3 released-free, 4 reserved | + **5 Free City** |
| 5 | rsv | `tier_next u8` (a tier-up Build's new tier) |
| 6 | rsv u16 (with 7) | **v1.1:** `held_since_hour u16`: the hour from which the current owner holds the site (set by SettleTicket, by capture completion and at genesis for a Free City; the capture-credit rule, §3.6) |
| 28 | rsv u32 | holding: `tier_next_bell u32` (the bell from which `tier_next` counts); Free City: rsv (v1.1: no expiry) |

- **The conquest block at 4,096 (640 B):**

| Offset | Size | Field |
|---|---|---|
| 4,096 | 384 | `conquest[12] × 32 B`: one record per site (below) |
| 4,480 | 32 | `keep` (below) |
| 4,512 | 120 | `snap[6] × 20 B {hour u32, weight[7] u16, rsv u16}`, ring slot `hour mod 6` (§3.10) |
| 4,632 | 12 | `captures_by[6] u16`: completed captures in this province by captor faction (cumulative) |
| 4,644 | 12 | `keeps_taken_by[6] u16` (cumulative, display) |
| 4,656 | 80 | rsv |

- **Conquest record (32 B), a tagged union on `kind`:**

| Offset | Field | kind 0 (none) | 1 siege | 2 occupation | 3 capture due |
|---|---|---|---|---|---|
| 0 | `kind u8` | | | | |
| 1 | `faction u8` | **`barred_faction`** (v1.1): the faction the immunity bars (0–5), `0xFE` every faction (post-capture), `0xFF` none | attacker | occupier | captor |
| 2 | `flags u8` | bit 1 stake owed to the site's holding at `owed_gen`; bit 2 stake owed to `src`; **bit 5 reserved slot owed back to `actor`** | bit 0 held; bit 3 neutral target (no vigil) | **v1.2 (A-5): bit 2 stake owed to `src` from the completion bell** | **bit 4 credited** |
| 3 | `progress u8` | **`owed_gen`** (v1.1) | progress | — | — |
| 4 | `required u8` | **`slot`** to release (bit 5) | ≤ 60 | — | — |
| 5 | `target u8` | — | low nibble 1 first, 2 other, 3 Free City; **high nibble the reserved slot (2 or 3; 0 for a first holding)** | 1 | low nibble 2 or 3; high nibble the slot |
| 6 | 6 B | — | vigil snapshot `start_min u16, next_min u16, from_day u16` | — | — |
| 12 | `bell u32` | `immune_until_bell` (immunity and Respite, for `barred_faction`) | declared bell | start bell | completion bell |
| 16 | `actor u64` | the citizen whose slot is owed back (bit 5) | declarer `citizen_tag` | declarer tag | declarer tag |
| 24 | `src u64` | stake return Holding key (bit 2) | the source Holding key (host-id form `index<<44 \| site<<40 \| gen<<32`) | source key | source key |

**v1.1:** every site change rewrites the record per §3.15 (S1–S6).

- **Keep (32 B):**

| Offset | Field |
|---|---|
| 0 | `tile u8` (0xFF: no keep, rings 0–1) |
| 1 | `holder u8` (0–5) |
| 2 | `contender u8` (0xFF none) |
| 3 | `progress u8` |
| 4 | `required u8` (= `keep_bells`, ≤ 255) |
| 5 | `flags u8` (bit 0 heartland_safe; bit 1 reserved for M3: paused by a multi-faction hold, never set in MC) |
| 6 | `changes u16` |
| 8 | `troops u32` (whole troops) |
| 12 | `since_bell u32` |
| 16 | `consolidated_until_bell u32` |
| 20 | `contest_from_bell u32` |
| 24 | `gen u32` |
| 28 | `last_taken_from u8` (0xFF) |
| 29 | rsv 3 |

- **Rent:**
  - (128 + 4,736) × 5,080 = **24,709,120 lamports**, which is +3,251,200 (**+0.00325 SOL**, refundable) per province against M1;
  - ≈ 170 provinces in the exit season: +0.55 SOL of local test SOL;
  - at `R_MAX` 64 full (12,474 provinces): +40.6 SOL of refundable ProvinceFund float (+15% on DESIGN §3.4's 268 SOL).
  - OpenRing's fund check becomes `d × rent(4,736)`.
  - 4,736 B is under the 10,240-B CPI allocation limit. `init_funded` is unchanged in kind.

#### 5.2.2 Holding (1,280 B, unchanged size): v1 reserve 1,248..1,280

| Offset | Field |
|---|---|
| 1,248 | `prev_owner_tag u64` (0 = never captured) |
| 1,256 | `prev_gen u8` |
| 1,257 | `capture_flags u8` (1 captured; v1.1: no raze value) |
| 1,258 | rsv u16 |
| 1,260 | `captured_bell u32` |
| 1,264 | `prev_home u64` (the victim's first-holding key) |
| 1,272 | rsv 8 |

The field `order` (113) takes 2 and 3. `shield_until`, `founded_ts` and `founded_day` are used for outposts and captures.

#### 5.2.3 Citizen (384 B, unchanged size)

- 145 `sieges_today u8`;
- 150 `siege_day u16`;
- 187 **`slots u8`** (v1.1, K-25): bits 0–1 the open ticket's slot (0 none, 1 first holding, 2 or 3 outpost); bit 2 slot 2 reserved by a capture siege; bit 3 slot 3 reserved;
- **`holding[3]` is indexed by slot** (entry i is slot i + 1; an empty entry has `gen = 0xFF`), and `holdings_n` counts the non-empty entries. A slot is free when its entry is empty and neither the ticket nor a reservation names it.
- `ticket_escrow` and `ticket_funder` are reused as the holding escrow for outposts and captures (M1 pattern; returned by CloseCitizen). It holds `rent(1,280)` per open outpost ticket and per reservation.
- The M2 reserve at 312..384 is untouched.

#### 5.2.4 JoinShard (256 B)

- 108 `extra_holdings u32`;
- 112 `captured_in u32`;
- 116 `captured_out u32`;
- 120 `razed u32` (v1.1: reserved, always 0);
- 124 `outposts u32`.

FoldOccupancy adds `extra_holdings` to occupied sites, so Join's reserve and the 20% gate see every holding.

#### 5.2.5 Season (2,048 B): `SeasonParams` v2

- The 128-B conquest block goes at **896..1,024**, in this order (offsets from 896):

| Offset | Field |
|---|---|
| 0 | `conquest_version u8` = 1 |
| 1 | `heartland_max_ring u8` |
| 2 | `sieges_per_day u8` |
| 3 | `free_city_min_ring u8` |
| 4 | `keep_bells u16` |
| 6 | `keep_consolidate_bells u16` |
| 8 | `keep_home_guard u32` |
| 12 | `keep_garrison_bps u16` |
| 14 | `immunity_bells u16` |
| 16 | `occupation_tenure_bells u16` |
| 18 | `respite_bells u16` |
| 20 | `siege_stake_gold u32` |
| 24 | `free_city_garrison u32` |
| 28 | `capture_credit_min_bells u32` (v1.1; was `free_city_window_bells`) |
| 32 | `outpost_shield_secs u32` |
| 36 | `shield_secs u32` |
| 40 | `shield_late_secs u32` |
| 44 | `shield_late_after_secs u32` |
| 48 | `frontier_protect_secs u32` |
| 52 | `frontier_protect_after_secs u32` |
| 56 | `dormant_after_secs u32` |
| 60 | `release_after_secs u32` |
| 64 | `dominion_per_hour u16` |
| 66 | `dominion_per_capture u16` |
| 68 | `outpost_range u8` |
| 69 | `outpost_tier_min u8` |
| 70 | `outpost_share_bps u16` |
| 72 | `outpost_close_bells u16` |
| 74 | `retire_hosts u8` |
| 75 | `relations u8` (0 = Rivalry everywhere) |
| 76 | `flags u8` (bit 0 war, bit 1 truce, bit 2 hostility) |
| 77 | `placement u8` (0 wedge, 1 dispersed, 2 mixed on every ring — S1 only, ⑧ wide land (i); `frontier-abi/src/v2/presets.rs`) |
| 78 | `r_max_ceiling u16` (map growth; 0 = no extension) |
| 80 | `continuous u8` (⑧ P1) |
| 81 | `centre u8` (0 the Concord and the Seats; 1 no centre, ⑭ R2, 2026-11-19 — needs placement 2 and S1) |
| 82 | `spawn_reach u8` (0 PlaceHome in the heartland rings only; 1–8: also a settled province, or one within this many provinces of a settled witness Province named as PlaceHome's optional 10th account — ⑭ R3, 2026-11-19, needs placement 2 and S1; `presets::spawn_allows`) |
| 83 | `pacing u8` (0 legacy pacing, every world before the byte, world 3; 1 `PACING_FAST_V1`: a first home may be placed at once on a settled province up to the map's effective `r_max`, FileTicket lottery kept as the fallback, and the base part may take `min_lead` 1 and `reveal_window` 300..600 — world4-pacing-impl, owner Q-PM2-2 a / Q-PM2-3 / Q-PT-4, 2026-11-27, needs S1; `v2::pacing`) |
| 84 | `depart_stamina u8` (0: the kernel's `march_stamina(32)` = 74; otherwise 1–120, needs `pacing` ≥ 1) |
| 85 | `starter_host u16` (0 none; otherwise 100–30,000 whole troops PlaceHome musters at the founding, needs `pacing` ≥ 1) |
| 87 | `tie_order u8` (equal-troops keep donor tie-breaker, R5a: 0 lowest host id, every world before the byte, world 3; 1 beacon-masked, needs S1; `presets::TIE_ORDER_BEACON`) |
| 88 | rsv 40 |

- **CreateSeason validation:**
  - `relations == 0` and `flags == 0` (M3 values refused, `BadParams`);
  - `2 ≤ heartland_max_ring ≤ 6`, `free_city_min_ring ∈ {0} ∪ [heartland_max_ring + 1, 64]`;
  - `1 ≤ keep_bells ≤ 255`, `keep_consolidate_bells ≤ 4,320`;
  - `keep_garrison_bps ≤ 10,000`, `1 ≤ sieges_per_day ≤ 8`, tenure and Respite ≤ 4,320;
  - `keep_home_guard ≤ 30,000` and `free_city_garrison ≤ 30,000` (`MAX_HOST_TROOPS`; v1.1, R-01);
  - `capture_credit_min_bells ≤ 4,320`;
  - every timer ≤ the season length.
- The 516..896 reserve stays for M2/M3.

#### 5.2.6 MarchState (new; `mc‖m i32, n i32`; 256 B; chained header, entity kind 8, magic `PSF1MRCH`)

| Offset | Field |
|---|---|
| 0 | H (64): magic, season, `layout_version` 2, seq, head |
| 64 | `m i32` |
| 68 | `n i32` |
| 72 | `next_hour u32` |
| 76 | `controller u8` (0–5; 6 neutral; 0xFF contested or open) |
| 77 | `contested u8` |
| 78 | rsv u16 |
| 80 | `last_flip_hour u32` |
| 84 | `lost_hours u32` |
| 88 | `weight[7] u32` (the last folded hour, centi units) |
| 116 | `dominion_bells[6] u32` |
| 140 | `control_hours[6] u32` |
| 164 | `captures[6] u16` |
| 176 | `rent_to [32]` |
| 208 | rsv 48 (M3: Warden roll counts) |

- **Rent:** 1,950,720 lamports.
- **Created by** the first FoldMarch of its March (`init_with_seed`, the fee payer pays, pre-funding-safe). `next_hour = ceil(min opened_bell over present members / 6)`.
- **Closed by** CloseMarch after end + 72 h, to `rent_to`.
- **Count:** ≈ provinces / 7 plus the rim (≈ 30 in the exit season).

#### 5.2.7 No other new accounts

- No per-siege accounts.
- No keep accounts: the keep lives in its Province.
- No banner account.
- No ScoreBoard (M2).
- The Frontier is still written only by OpenRing and FoldOccupancy.

### 5.3 Error codes (new, stable forever)

| Code | Name | Code | Name |
|---|---|---|---|
| 62 | CapturePending | 70 | NotBesiegeable |
| 63 | Immune (immunity or Respite) | 71 | Friendly |
| 64 | SiegeBusy (any conquest record on the site) | 72 | FrontierProtected |
| 65 | StakeUnsettled | 73 | Heartland |
| 66 | SiegeCap | 74 | NotDue |
| 67 | NotOnHex | 75 | OutpostRule (ring, range, tier, share or close) |
| 68 | TooLate (cannot finish before `end_bell`) | 76 | FoldOutOfOrder |
| 69 | HoldingsFull (no free slot) | 77 | FoldTooEarly |
| | | **78** | **NotLead** (v1.1: the declaring host is not the hex's lead host; also RetireHost by a non-victim during the season) |

M1 codes reused: `Shielded`, `ReservedSite`, `Insufficient`, `BadAccount`, `BadAddress`, `AlreadyDone`, `RulesetMismatch`, `WrongStatus`, `NotResident`, `NotFinal`, `TransitState`, `Overflow`.

### 5.4 Tag map, classes and budgets (v2 additions and changes)

Budget means the CU ceiling the G1 gate asserts at the named worst fill (§13.1) on the release `.so`. The client and keeper limits come from `budgets.rs` (measured max + 5%, regenerated at Gate CQ4).

| Tag | Instruction | Class | Writes | CU budget | Tx B max |
|---|---|---|---|---|---|
| **0xA0** | DeclareSiege | P (relay) | Province, Citizen, source Holding (+ Citizen escrow lamports) | **30,000** (est. ≈ 25k: checks 6,664 [measured lab, horizon and vigil not recorded] + prologue and Holding settle ≈ 16.4k [M1 measured] + escrow ≈ 1.5k + lead-host ranking over ≤ 48 entries ≈ 1k). v1.1 (R-08): the TooLate kernel is bounded (§3.4 step 9: O(1) when ≥ 288 bells remain, else ≤ 287 `covers()` calls) and the ETA is off chain; G1's fill is pinned (§13.1). If G1 still exceeds 30,000, CQ1-A replaces the scan by closed-form interval arithmetic (identical results, vector-tested) before Gate CQ2 | 640 |
| **0xA1** | SettleSiege | N | Province, recipient Holding, **the reservation's Citizen when a slot is owed back** | 25,000 | 480 |
| **0xA2** | SettleCapture | D | Holding (or init), Province, 2 Citizens, 2 JoinShards, victim rent payer, stake Holding | **30,000** (est. 16k capture / 21k Free City init; bookkeeping 8,084 [measured lab]) | 720 |
| **0xA3** | FileOutpost(≤ 3) | P | Citizen (+ escrow), ≤ 3 Provinces (cohorts), named Holding (stores) | **28,000** (v1.4, A-31: G1 measured 26,458; the estimate was 24,000) | 640 |
| 0xA4 | *(reserved: CollectTribute, M3)* | | | | |
| **0xA5** | FoldMarch(m, n, hour, count ≤ 6) | D | MarchState (init on first fold) | **36,000** (v1.4, A-32: G1 measured 33,903 at §13.1's fill, first fold with the init, 6 hours, one lost hour; ≈ 15k fixed + ≈ 3.2k an hour, the per-hour `MARCH_FOLD` record being normative; v1.3 estimated 20,000 from 8,335 for one hour [lab]) | 720 |
| **0xA6** | RetireHost(entry) | **P** during the season (the victim's wallet or session, player prologue on the victim's Citizen); N after `end_bell` (v1.1, K-27) | Province | 17,000 | 480 |
| **0xA7** | CloseMarch | N | closes MarchState | 8,000 | 300 |
| 0xA8–0xAF | *(reserved: Settler march, SettleFounding, Raid, AutoReinforce)* | | | | |
| 0x01 | CreateSeason | O | as M1 + params v2 | 70k | 1,100 |
| 0x20 / 0x22 | OpenRing / OpenProvince | D | as M1 (fund check `rent(4,736)`; keep; genesis Free City) | 30k / **220k** (148.5k + est. 7k) | 600 / 400 |
| 0x23 | FoldOccupancy | D | Frontier | 30k per part | 1,232 |
| 0x34 | SettleTicket | D | as M1 (order 2–3 path) | 40k | 900 |
| 0x35 | ReleaseDormant | N | as M1 (the site becomes released-free); v1.1: refuses while the site's record is live or owes anything (S3), zeroes the record | 25k | 480 |
| 0x36 | CloseHolding | N | as M1 (v1.1: no razed path) | 15k | 330 |
| 0x40 / 0x41 / 0x42 | Harvest / Build / Train | P | as M1 + `[province r]` (capture lock); Build tier-up writes the Province (`tier_next`) | **19,000 / 23,500 / 19,000** (M1 16,409 / 19.1k / 16,641 + ≈ 1.2k) | 360 / 400 / 360 |
| 0x43–0x46, 0x50 | Muster, Dissolve, Garrison, Explore, Depart | P | as M1 (capture lock on the Province they already name) | as M1 + ≤ 0.5k within the M1 budgets | as M1 |
| 0x51 | Reveal | W | as M1; a Free City site is an allowed target while shielded | 26k | 1,100 |
| 0x52 / 0x54 | SettleDeparture / SettleTransit | D | as M1; `prev_gen` accepted; return to `prev_home` (mandatory extra account when the generations differ) | 48k / 85k | 400 / **1,022** |
| 0x60 | GatherClash | D | ClashInputs; a `prev_gen` host on a captured Holding gathers as present | **49k** (v1.5, A-46: M1's gate stands; G1 measured 46,557 with a `prev_gen` host; v1.1's 40k was an estimate) | 1,232 |
| 0x61 | ResolveFromInputs | D | Province, ClashInputs | **290,000** (271,673 [M1 measured] + conquest step 6.6k [measured lab] + keep garrison est. ≤ 6k ≈ 284k). If G1 exceeds it: **300,000** by amendment, and the worst clash budget restated 410k → 420k | 460 |
| 0x63 | SkipQuiet(b0, n ≤ 24) | D | Province | **90k + 30k per recomputed bell** (v1.5, A-46: M1's v1.7 gate, `budgets.rs`; v1.1 wrote 60k) **+ 3.5k per bell with an active record or keep contest**; prefix commit once `bells × active records > 288` (I-50 rule) | 1,232 |
| 0x47 | SettleExplore | N | as M1; a record whose host generation differs from the Holding's credits nothing | 15k | 400 |

**Heap and size:**

- The conquest step uses fixed arrays (12 records, 13 garrisons, a 61-tile faction mask). The heap stays ≤ 28 KiB (M1 peak 15,320 B).
- The release `.so` is est. 0.98–1.02 MB (+100–140 KB over 875,824 B) [estimate]. `--max-len` = round_up(1.25 × size, 4 KiB). Every `L(kind)` is regenerated.
- Every transaction stays ≤ 1,232 B and ≤ 64 locks (DeclareSiege ≈ 560 B and 12 keys; SettleCapture ≈ 560 B; FoldMarch ≈ 600 B).

### 5.5 New instructions

Common rules (M1 §5.6):

- player prologue P or keeper prologue K;
- every keyed account is checked at its canonical with-seed address;
- pre-funding-safe init;
- `pay_or_divert` with sink `Holding.pool_owed`;
- no D or N instruction writes the DefencePool except CloseHolding (N, as M1).

#### 0xA0 DeclareSiege — P, not top-level-only

- **Accounts:**
  - `[0 actor s] [1 payer s,w] [2 season r] [3 citizen w]`
  - `[4 src_holding w]`: the declarer's Holding that owns the host on the hex
  - `[5 province w]`: the target's
  - `[6 target_holding r]`: canonical; absent at its canonical address for a Free City
  - `[7 owner_citizen r]`: canonical; absent for a Free City
  - `[8 nearby_province r]`: canonical; any absent canonical address when not needed
  - `[9 system]`
- **Data:** `site u8, entry u8, nearby_site u8`.
- **Checks:** §3.4 steps 1–10, in that order.
  - "Resident" means the target Province is resolved through `now_bell − 2`, else `NotResident`.
  - The host on the hex is entry `entry`: its host id names `src_holding` at its current generation, its faction is the citizen's, its tile is the site's tile, it is not a Scout or other civilian, state 1, `from_bell ≤ now_bell`, no pending Spend, Leave or Forfeit.
  - **v1.1:** entry `entry` is the tile's lead host: no other qualifying entry on the tile has more troops, or as many troops and a lower host id (`NotLead`).
  - The vigil snapshot comes from `owner_citizen` after M1's lazy roll-forward, including a change already requested.
- **Effects:**
  - write the record (with the reserved slot for a capture target);
  - `sieges_today += 1` (reset when `siege_day ≠ day(now)`);
  - stake paid by `Holding::pay`;
  - for a capture target: Citizen `slots` bit for the reserved slot; escrow top-up to `rent(1,280)` × (open ticket + reservations);
  - log `SIEGE_DECLARED`; chains Province, Citizen and source Holding.

#### 0xA1 SettleSiege — N, anyone

- **Accounts:** `[0 payer s] [1 season r] [2 province w] [3 recipient_holding w (canonical; may be absent)] [4 slot_citizen w (canonical for the record's actor; absent when no slot is owed)] [5 ticket_funder w (v1.5, A-50: present exactly when a slot is owed back: the Citizen's `ticket_funder`, the refund's recipient)]`. With a slot owed and five accounts the program answers `TooManyAccounts`.
- **Data:** `site u8`.
- **Applies when** (v1.4, A-35: the season-end lapse needs `now_bell ≥ end_bell` **and** the Province resolved through `end_bell − 1`, else `TooEarly`; position 4 is any absent account when no slot is owed) a stake is owed (flags bit 1 → the site's Holding at `owed_gen`; bit 2 → the `src` key, **on a kind-0 or, v1.2 (A-5), a running kind-2 occupation record**, whose kind stays 2), a reserved slot is owed back (bit 5), or the record is a siege and the season has ended (no winner; recipient = `src`; the slot is released).
- **Effects:**
  - recipient `Holding::settle(now)`, then Gold += stake up to the store cap (excess burned);
  - **slot release (v1.1):** clear the Citizen's reservation bit for `slot` and refund one `rent(1,280)` from `ticket_escrow` to `ticket_funder`;
  - flags cleared (season end: kind 0);
  - an absent recipient, or one whose generation is not `owed_gen` (bit 1) or the `src` key's (bit 2), burns the stake;
  - log `SIEGE_SETTLED`.
- **Refusals:** nothing owed → `AlreadyDone`.

#### 0xA2 SettleCapture — D, anyone (the captor's client usually first, the keeper as backstop)

- **Accounts:**
  - `[0 fee_payer s,w] [1 season r] [2 holding w]` (canonical `ho‖P,Q,site`; absent for a Free City)
  - `[3 province w] [4 captor_citizen w] [5 captor_joinshard w]`
  - `[6 victim_citizen w] [7 victim_joinshard w] [8 victim_rent_payer w]` (canonical placeholders for a Free City)
  - `[9 stake_holding w]` (the record's `src`; may be absent)
  - `[10 system]`
- **Data:** `site u8, beneficiary [32]`.
- **Checks:**
  1. The record is kind 3: kind 0 → `AlreadyDone`; another kind → `NotDue`.
  2. `captor_citizen` is canonical with `citizen_tag == actor`.
  3. Holding site: `holding.gen + 1 == mirror.gen`; `victim_citizen == holding.owner_citizen`; `victim_rent_payer == holding.rent_payer`; both JoinShards are canonical for their (faction, shard).
  4. (v1.1) The captor Citizen's `slots` reserves the record's slot (it always does; a mismatch is `CaptureRule`, a program bug the verifier also checks).
- **Effects:** §3.6 (capture or Free City capture, into the reserved slot; stores kept only if credited); record → kind 0 with `barred_faction = 0xFE` and `immune_until_bell = completion bell + 1 + immunity_bells` (v1.1: from the completion bell, not from the settle).
  - Log `CAPTURE_SETTLED` with outcome 0 capture, 2 Free City capture (1 and 3 reserved: no raze in MC), and the credit bit.
  - Chains Holding, Province, both Citizens and both JoinShards.

#### 0xA3 FileOutpost — P

- **Accounts:** M1 FileTicket's list `+ [anchor_holding w]` (a final holding of the citizen; its stores pay the settler cost).
- **Data:** `n u8, sites [≤ 3] × {P i16, Q i16, site u8}, anchor_site_key u64`.
- **Checks:**
  - §3.8 (`OutpostRule` for ring, range, tier, share or close; `HoldingsFull`);
  - M1 FileTicket's checks (cohort room, free sites, land gate, escrow top-up).
- **Effects:** as FileTicket, with the ticket's slot = the lowest free slot (v1.1: a slot reserved by a capture siege is not free) and the settler cost escrowed in the anchor Holding's `pending` stores (refunded on expiry or displacement).
- SettleTicket founds the Holding with `order` = that slot, the outpost shield and no starter kit.

#### 0xA5 FoldMarch — D, anyone

- **Accounts:** `[0 fee_payer s,w] [1 season r] [2 march w] [3..9 province × 7 r]` (canonical, in `geometry::march_members(m, n)` order; absent allowed) `[10 system]`.
- **Data:** `m i32, n i32, hour u32, count u8 (1–6), beneficiary [32]`.
- **Checks:**
  - the season is Running, or Ended with `6 × (hour + count − 1) < end_bell` **and `now < end + 72 h`** (v1.5, A-49: from the moment CloseMarch is possible a fold is `WrongStatus`, so a closed March is never re-created; the end-hour rule is the Ended season's: a Running season refuses a later hour by its order, `FoldOutOfOrder`, or its lag, `FoldTooEarly`);
  - March canonical (init if absent);
  - `hour == next_hour`, else `FoldOutOfOrder`.
- **Per member and hour h:**

  | Member state | Treatment |
  |---|---|
  | absent, or `opened_bell > 6h` | weight 0 |
  | `resolved_next ≤ 6h` | `FoldTooEarly` |
  | ring slot holds h | add its weights |
  | slot moved past h | the hour is lost |

- **Effects:** §3.10 per hour; log `MARCH_FOLD` per hour.

#### 0xA6 RetireHost — P (the victim) during the season; N after `end_bell` (v1.1, K-27)

- **Accounts:** `[0 actor s] [1 payer s,w] [2 season r] [3 victim_citizen r] [4 province w] [5 captured_holding r] [6 home_holding r]`.
- **Data:** `entry u8`.
- **Checks:**
  - `retire_hosts == 1`;
  - **while `now_bell < end_bell`:** the victim's wallet or a live session key signs (v1.4, A-35: a signature check; no bucket debit, the Citizen is read-only), and `victim_citizen.citizen_tag == captured_holding.prev_owner_tag`, else `NotLead` (78). After `end_bell` the actor may be anyone;
  - the entry's host id names `captured_holding` with `id.gen == prev_gen ≠ gen`;
  - `home_holding` is `prev_home`, present at its generation;
  - entry state 1, no pending op.
- **Effects:**
  - pending op Leave at `bell(now)` with `op_a = 1` (retire), effective after that bell's clash (roster freeze);
  - the extended return settle (0x52) credits the troops to `prev_home`'s reserve;
  - log `RETIRE`.

#### 0xA7 CloseMarch — N

- **Accounts:** `[0 any s] [1 season r] [2 march w] [3 rent_to w]`.
- **Checks:** season Ended and `now ≥ end + 72 h`.
- **Effects:** close to `rent_to`; log `CLOSE`.

### 5.6 Changed M1 instructions (v2 shapes)

| Tag | Instruction | Change |
|---|---|---|
| 0x01 | CreateSeason | `program_version = 2`; SeasonParams v2 validated (§5.2.5) |
| 0x20 | OpenRing | fund check `d × rent(4,736)` |
| 0x22 | OpenProvince | writes the keep (`keep::open(P, Q, wedge, ring, terrain, sites, params)`) **on `keep::keep_tile_symmetric(terrain, sites, site_count, wedge)`** (v1.3, A-8); for `ring ≥ free_city_min_ring`, places the genesis Free City (state 5, garrison, Hamlet, `held_since_hour = 0`, permanent); the camp never on the keep tile; logs `KEEP` (placed) and `NEUTRAL` |
| 0x23 | FoldOccupancy | adds `extra_holdings` |
| 0x33 / 0x34 | FileTicket / SettleTicket | SettleTicket reads the ticket's slot from `slots`: slot 2–3 founds an outpost (Citizen `holding[slot − 1]`, JoinShard `extra_holdings`, `outposts`), sets the mirror's `held_since_hour`, asserts a zero record (S1); log `OUTPOST_SETTLED` beside `SETTLE`; FileTicket refuses while an outpost ticket is open (`TransitState`); FileTicket and FileOutpost refuse a site whose record is not zero (`SiegeBusy`) |
| 0x35 | ReleaseDormant | as M1 (site → released-free, state 3); uses `dormant_after_secs` / `release_after_secs`; **v1.1:** refuses `SiegeBusy` / `StakeUnsettled` while the record is kind 1–3 or owes anything (S3), and zeroes the record |
| 0x36 | CloseHolding | as M1 |
| 0x40–0x46, 0x50 | Harvest, Build, Train, Muster, Dissolve, Garrison, Explore, Depart | **capture lock:** refuse `CapturePending` while the Province mirrors the Holding's site as a holding of the next generation (`mirror.state == 1 ∧ mirror.gen == holding.gen + 1`; v1.4, A-30: `capture_flags` is not part of the rule); Harvest, Build and Train gain `[province r]` (Build tier-up: `w`, writes `tier_next`, `tier_next_bell = bell_at(done_at) + 1`); **v1.3 (A-11): Train pays `catalog::train_v2(unit, n)` (§3.16)** |
| 0x51 | Reveal | step 6: a site in state 5 is an allowed destination from a shielded holding (keeps already are: non-site tiles) |
| 0x52 | SettleDeparture (+ return settle) | accepts `id.gen == prev_gen` on a captured Holding; a retire Leave credits `prev_home` |
| 0x54 | SettleTransit | as 0x52; **mandatory `[prev_home_holding w]` at a fixed position when `holding.gen ≠ id.gen`**; bonds already refunded at capture are not paid twice (flag) |
| 0x60 | GatherClash | a slot whose host id has `gen == prev_gen` on a captured Holding gathers as present |
| 0x61 | ResolveFromInputs | **the conquest step** (§5.7); Free City and keep garrisons in the clash input; CLASH `input_digest` domain `PSF-CLASH-INPUT-v2` over `province[SITE_MIRROR..TICKET_COHORTS] ‖ province[4096..4736]`; log `CONQUEST` |
| 0x63 | SkipQuiet | the conquest step per skipped bell with the quiet model; prefix commit at 288 record-bells; SKIP `quiet_digest` v2 adds the conquest block |
| 0x47 | SettleExplore | a generation mismatch credits nothing |

**Not changed:** Join, beacons, ArchiveAnchors, ClaimDefence, the closes, Dissolve's semantics, DisbandStranded (still the fallback when `retire_hosts = 0`).

### 5.7 The conquest step (inside ResolveFromInputs and SkipQuiet)

A pure function, **`frontier_abi::conquest_model::step(province_bytes, bell, report, params) -> StepOut`**. The program, herald, verifier, itest and WASM all run the same code, as with `clash_model` (M1 W4-A D8). ResolveFromInputs calls it after the clash write-back and `settle_bell`; SkipQuiet calls it for every skipped bell.

**The report:**

- **Resolve:** from the kernel's `out.garrisons`, found by garrison id: sites `host_id(P, Q, site, gen, 0)`, the keep `u64::MAX − 0x1_0000 − gen`.
- **Skip:** the quiet model. One pass over the entries builds a per-tile faction mask of non-civilian residents (cached per transaction by `roster_epoch`). Then `holders = mask(tile) & !side_bit(owner)` and `defender_present = mask(tile) & side_bit(owner) ≠ 0`.

  In a quiet bell every resident stays on its tile, so this equals the kernel's report. **G11 is extended:** resolve and skip of the same quiet bell are byte-identical across the whole 4,736-B Province.

**Order within bell b** (each step reads the state the previous one left):

1. Records with `kind ≠ 0` and `b > record.bell`, by site index:
   - siege → `Siege::advance` (failure, completion; capture credit from `held_since_hour`);
   - occupation → liberation or expiry (Respite per §3.5);
   - capture due → unchanged (waits for SettleCapture).
2. *(v1.1: removed; no Free City expires. Code 6 `FREE_CITY_EXPIRED` is reserved.)*
3. Keep → `keep::advance` (§3.2), including the donor handoff (the donor's entry gets a retire-style Leave, or is removed when its rest is below `MIN_HOST_TROOPS`).
4. If `b mod 6 == 0`: the hour snapshot (§3.10).
5. One `CONQUEST` log record when anything in 1–4 happened, any record or keep contest is active, or a snapshot was written.

**Work bound:** ≤ 12 records + 1 keep per province. ≈ 263 CU per record-bell in a skip and ≈ 365 CU per active record per resolve [measured lab].

### 5.8 Capture lock and the victim's hosts

- From the completing resolve on, `mirror.gen = holding.gen + 1`. **v1.4 (A-30): this is the whole lock: `frontier_abi::v2::prologue::capture_locked(province, site, holding_gen)`, which never reads `capture_flags` (a second capture of an already captured Holding must lock like the first).** Every instruction that writes that Holding refuses `CapturePending` until SettleCapture: Harvest, Build, Train, Muster, Dissolve, Garrison, Explore and Depart (each names the Province), and every settle except SettleCapture.
  - The victim cannot drain stores or train after completion; the captor cannot act before the settle.
  - Draining before completion, while progress is public, is ordinary play.
  - **v1.5 (A-49): the lock holds for every Holding-writing instruction that names the Holding's own Province.** The named exceptions, each an owner/ABI question and none decided: a return settle or SettleDeparture in a foreign Province, Depart and Dissolve from a forward hex, DeclareSiege's source Holding and the stake recipients of SettleCapture and SettleSiege when `nearby` is not the Holding's own Province (R-C1, owner item 6; `host::p_cq_p3_foreign_province_gap`, ignored, the only PENDING row); FileOutpost's anchor when its Province is not one of the ticket's (Q-1, owner item 1); Explore away from home (D-6: it touches stores only, and SettleExplore credits nothing for it). P3 is therefore **green for the own-Province half, partial overall**.
- **The M1 generation trap is fixed** (`program.md` §6.2). A capture that only bumped the generation would leave the captured Holding's transits unsettleable forever (`SettleTransit` → `BAD_ACCOUNT`; GatherClash drops the host). That is a permissionless freeze. The transit path accepts `prev_gen`, and P9 is a failing-first test against M1's code.

### 5.9 Security properties (each one a test, §13.3)

| Property | How |
|---|---|
| **No permissionless freeze** | Every conquest record reaches kind 0 or a Holding through permissionless calls (P6). A siege needs a host on the hex and fails the bell it loses it. Capture due → SettleCapture (D), which always succeeds because the slot and rent were reserved at the horn. A stake or slot owed → SettleSiege (N) any time. FoldMarch only waits (`FoldTooEarly`) or loses an hour; it never blocks a Province. **v1.1:** every keep garrison and Free City garrison is ≤ `MAX_HOST_TROOPS` in every reachable state, so `clash::validate` accepts every input the program can build (P13); v1.0's Σ handoff could freeze a province for the season. |
| **No last-look** | Outcomes come only from clashes over frozen rosters in the resolve or skip of their bell. The horn is declared from the hex, so it reveals nothing sealed, and only the lead host's owner can declare, so landing order inside a bell decides nothing (P2). The vigil is snapshotted at the horn. The capture lock holds. Capture versus slot, credit and immunity are fixed at the completion bell, so settles choose nothing (P2, P4). Only the victim retires its hosts during the season, so no third party times a defender's departure (P11). The keep contest has no instruction at all. |
| **Lag only waits** | A held Province pauses its sieges, keep contest and snapshots; every bell is still counted in order with the same inputs (G7 extended, P4). |
| **No new hot global writer** | No global siege table, capture counter or banner account. Dominion is per March, the keep per Province. |
| **Locks and prices** (D class, cap 0.5; DESIGN §8.7 model) | Province (DeclareSiege P, SettleCapture D, SettleSiege N, RetireHost P): delay only, $2.5k–6.8k per 10 min (unchanged). MarchState (FoldMarch D): folds wait; a hold over 5 hours loses hours, ≈ $75k–204k per lost March-hour. Holding/Citizen/JoinShard at SettleCapture: bookkeeping waits, the mirror already shows the outcome. |
| **Pre-funding** | New creation paths: MarchState (FoldMarch); Holding by SettleCapture (Free City) and by SettleTicket order 2–3 (same path as M1's fresh path). G2: 19 + 2 = **21 creation paths**. |
| **Forgery** | Each keyed read recomputed: DeclareSiege (target Province, target Holding, owner Citizen, nearby Province, source Holding from the entry's host id); SettleCapture (Holding, both Citizens with `citizen_tag == actor` for the captor, both JoinShards from each Citizen's faction and shard); FoldMarch (the 7 members from `march_members`, the March); RetireHost (`prev_home` from the Holding; v1.1: the victim Citizen from `prev_owner_tag`); SettleSiege (the recipient from the record and `owed_gen`; v1.1: the slot Citizen from `actor`); FileOutpost (the anchor Holding). |
| **Immunity farming** | Immunity and the stake payment only when the defender's side broke the siege (K-06; P10). v1.1: immunity and Respite bar only the besieging or occupying faction, and Respite needs expiry or the owner's own liberation (P10, persona `respite_farmer`). |
| **Capture farming** | (v1.1, K-26) A capture credits Dominion and moves stores only when the victim held the holding ≥ `capture_credit_min_bells` (persona `pingpong_pair`, T47). |
| **The 8-byte tag** | `citizen_tag` matched together with the canonical address of a present program-owned Citizen: a 2⁻⁶⁴ collision, ≈ 2⁶⁴ wallet keys to grind. |

---

## 6. Log records (PS2, verifier and herald input)

New kinds. The encoding is M1's (§6 of M1-CONTRACT): every body ≤ 128 B, chained per entity.

| Kind | Name | Key | Payload | Chains |
|---|---|---|---|---|
| 80 | SIEGE_DECLARED | P, Q, site | attacker u8, owner faction u8 (6 = Free City), target u8 (with the reserved slot), declarer tag u64, required u8, vigil {start u16, next u16, from_day u16}, stake u32, src key u64, owner tag u64, lead host id u64 (v1.1; replaces v1.0's on-chain `earliest_completion_bell`, which the herald now computes) | Province, Citizen, Holding (src) |
| 81 | SIEGE_SETTLED | P, Q, site | reason u8 (0 to defender, 1 to attacker on completion, 2 season end, 3 burned), recipient key u64, amount u32, burned u32, slot released u8 (v1.1) | Province, Holding (recipient) |
| 82 | CONQUEST | P, Q, bell | n u8, events [≤ 14] × {site u8 (0xFE keep), code u8, faction u8, progress u8}, records digest [32] (sha256 of `province[4096..4512]`), keep {holder u8, contender u8, progress u8, troops u32, donor host id u64 when taken}, snapshot present u8 + weight[7] u16 | Province |
| 83 | CAPTURE_SETTLED | P, Q, site | outcome u8 (0 capture, 2 Free City capture), credited u8, captor tag u64, victim tag u64 (0 Free City), new gen u8, slot u8, rent moved u64, bonds refunded u64, walls after u32 | Holding, Province, Citizen × 2, JoinShard × 2 |
| 84 | KEEP | P, Q | cause u8 (0 placed, 1 taken), holder u8, from u8, troops u32, consolidated_until u32, gen u32 | Province |
| 85 | MARCH_FOLD | m, n, hour | weight[7] u32, controller u8, contested u8, credit u8, lost u8, captures[6] u16 | MarchState |
| 86 | RETIRE | host_id | troops u32, home key u64, by u8 (0 victim, 1 after end, 2 keep donor) | Province |
| 87 | NEUTRAL | P, Q, site | kind u8 (0 genesis Free City; 1 and 2 reserved), garrison u32, tier u8 | Province |
| 88 | OUTPOST_SETTLED | P, Q, site | citizen tag u64, order u8, gen u8, shield_until i64, anchor key u64 | Holding, Province, Citizen, JoinShard |
| 89 | *(reserved)* | | | |

**CONQUEST event codes:**

| Code | Event | Code | Event |
|---|---|---|---|
| 1 | SIEGE_FAILED (detail bit: broken by defender) | 6 | *(reserved; v1.0 FREE_CITY_EXPIRED)* |
| 2 | OCCUPIED | 7 | KEEP_CONTEST (contender, progress 1) |
| 3 | CAPTURE_DUE (detail bit: credited) | 8 | KEEP_BROKEN |
| 4 | LIBERATED (detail bit: `no_respite`) | 9 | KEEP_TAKEN |
| 5 | OCCUPATION_EXPIRED | 10 | *(reserved for M3: KEEP_PAUSED, unreachable under Rivalry)* |

Per-bell siege and keep progress is not logged as separate records. The herald and verifier recompute it with `conquest_model` over the replayed clash, and the CONQUEST records digest pins the state after every bell that emits one.

---

## 7. Kernel interfaces (`permutation-rules::frontier`, pinned signatures)

```rust
// keep.rs (KEEP_VERSION 2 since the Wave-1 close, A-10; 1 in Wave 1)
pub struct KeepParams { pub bells: u8, pub consolidate_bells: u32, pub home_guard: u32, pub garrison_bps: u16 }
pub struct Keep { pub tile: u8, pub holder: u8, pub contender: u8, pub progress: u8, pub required: u8,
                  pub heartland_safe: bool, pub paused: bool, pub changes: u16, pub troops: u32,
                  pub since_bell: u32, pub consolidated_until_bell: u32, pub contest_from_bell: u32,
                  pub gen: u32, pub last_taken_from: u8 }
pub fn keep_tile(terrain: &[u8; 61], sites: &[u8], site_count: u8) -> Option<u8>;              // v1.1 rule, kept for the record
/// v1.3 (A-8, PO-5): the MC keep tile. The canonical (wedge-0) indices in order, each turned into `wedge mod 6`;
/// the first passable non-site tile. Equals `keep_tile` in wedge 0; the same tile relative to the wedge everywhere.
pub fn keep_tile_symmetric(terrain: &[u8; 61], sites: &[u8], site_count: u8, wedge: u8) -> Option<u8>;
// v1.3 (A-29): the ABI bridge `frontier_abi::v2::kernel::keep::keep_tile(terrain, sites, site_count, wedge)` IS
// `keep_tile_symmetric` (same name as the kernel's v1.1 scan, different meaning: it takes the wedge). CQ2-A, CQ3-A
// and CQ3-D call the bridge or `keep_tile_symmetric`, never the kernel's `keep_tile`.
pub fn open(p: ProvinceCoord, wedge: u8, heartland_max_ring: u8, tile: u8, prm: &KeepParams, bell: u32) -> Option<Keep>; // None for rings 0–1
pub fn garrison(k: &Keep) -> Result<clash::Garrison, KeepError>; // id u64::MAX − 0x1_0000 − gen, walls on, Hold; TroopsAboveCap if > MAX_HOST_TROOPS
pub struct KeepReport { pub holders: u8, pub defender_present: bool }
pub enum KeepEvent { None, Contest(u8), Broken, Paused /* M3 only */, Taken { from: u8, to: u8, garrison: u32, donor: u8, donor_removed: bool } }
pub enum KeepError { TroopsAboveCap }
/// v1.1 (K-19): `capturers` = (entry index, host id, troops) of the contender's non-civilian residents on the
/// tile after the clash. On Taken, the donor = max troops then min host id; its troops are reduced in place.
pub fn advance(k: &mut Keep, b: u32, r: KeepReport, prm: &KeepParams, capturers: &mut [(u8, u64, u32)]) -> Result<KeepEvent, KeepError>;
pub fn lead_host(cands: &[(u8, u64, u32)]) -> Option<u8>;    // shared by the keep donor and DeclareSiege's lead-host check

// control.rs (CONTROL_VERSION 1)
pub const SIDES: usize = 7;
pub fn site_weight_centi(tier: Tier, garrison: MilliTroops, order: u8) -> u16;   // floor(strength_weight / 10_000)
pub fn controller(w: &[u32; SIDES]) -> Controller;            // Unsettled | Side(s) | Contested (strict rule)
pub fn province_control(keep: Option<&Keep>, ring: u16, seat_faction: Option<u8>) -> ProvinceControl;
pub fn march_banner(members: &[ProvinceControl]) -> Banner;
pub fn lasting_changes(series: &[(u32, [u8; N])], min_bells: u32) -> Vec<Change>; // criterion 10's definition, §13.4
pub fn herald_call(map: &ControlMap, day_seed: &[u8; 32]) -> [Option<MarchId>; 6];

// siege.rs (SIEGE_VERSION 3): additions
pub struct SiegeCheck { /* M1 fields */ pub heartland_max_ring: u8, pub frontier_protect_secs: i64,
                        pub frontier_protect_after_secs: i64, pub genesis_ts: i64 }   // attacker_nearby = first holdings only (caller)
pub fn advance(&mut self, b: u32, start: i64, r: BellReport, vigil: Option<&Vigil>) -> SiegeStatus; // Option: Free City
/// v1.1 (R-08): O(1) when end_bell − from ≥ 288 (VIGIL_WINDOW_BOUND); else a forward scan that stops at
/// `required` counted bells: ≤ 287 covers() calls. `cq_covers_bound` counts calls through a test hook.
pub fn can_complete_before(required: u8, vigil: Option<&Vigil>, from: u32, end_bell: u32, genesis: i64) -> bool;
/// Off chain only (herald, wasm, bots): a forward scan bounded by `required` + the vigil bells of ≤ 3 days.
pub fn earliest_completion_bell(required: u8, vigil: Option<&Vigil>, from: u32, genesis: i64) -> u32;
pub fn broken_by_defender(r: BellReport) -> bool;            // defender_present || owner side holds
/// v1.1 (R-05): `respite` is true only on expiry or when the owner's faction holds the hex.
pub fn occupation_ends(holds_occupier: bool, owner_holds: bool, b: u32, start: u32, tenure: u32) -> Option<OccupationEnd /* { kind, respite: bool } */>;
pub fn capture_credited(b: u32, held_since_hour: u16, min_bells: u32, genesis_free_city: bool) -> bool; // v1.1 (K-26)

// holding.rs (HOLDING_VERSION 3): additions
pub fn may_found_outpost(c: &OutpostCheck) -> Result<(), OutpostRefusal>;   // ring, range, tier, share, gate, close, count
pub fn capture_effects(h: &Holding, captor_doctrine: Doctrine) -> CaptureEffects;  // walls, reserve, queue
pub struct LifecycleParams { pub shield_secs: i64, pub shield_late_secs: i64, pub shield_late_after_secs: i64,
                             pub dormant_after_secs: i64, pub release_after_secs: i64, pub outpost_shield_secs: i64 }

// v1.1 (R-16): every change below is ADDITIVE in Wave 1; the v1 signatures and constants keep their values.
// geometry.rs (GEOMETRY_VERSION 2): is_heartland_in(p, faction, heartland_max_ring) (new);
//                                   is_heartland(p, f) == is_heartland_in(p, f, 3) stays; march_members unchanged
// terrain.rs (TERRAIN_VERSION 2): free_city_site(ring_seed, canonical P,Q) -> u8
// camp.rs (CAMP_VERSION 2): place_v2(..., keep_tile: Option<u8>) never returns keep_tile; place(...) stays
// clash.rs (CLASH_VERSION 4): MAX_GARRISONS stays 12; MAX_GARRISONS_WITH_KEEP = 13 for validate;
//                             the camp joins only while fewer than 12 site garrisons stand (unchanged)
// siege.rs: v3 additions beside the v2 API; the program's vigil path (proc/citizen.rs) keeps compiling

// v1.3 (A-11, A-12; §3.16): additive too; `catalog::train` and `doctrine::validate_table` keep their behaviour.
// catalog.rs: the MC train-cost table (its version and table bytes join `ruleset_hash_input_v2` only)
pub const TRAIN_PROD_COST_V2: [i64; 7] = [6, 7, 6, 12, 14, 16, 10];   // unit ids 0..=6: only the Horseman (2) drops from 9 to 6
pub fn train_v2(unit: u8, n: u32) -> Option<Cost>;   // as train(unit, n) with TRAIN_PROD_COST_V2; Horseman = Spearman, every other unit == train
// doctrine.rs: the Knight bound for MC tables
pub fn validate_table_v2(t: &[Doctrine; 6]) -> Result<(), DoctrineError>;   // validate_table, then Err(RefusedLine) for a line in REFUSED_LINES_V2 = [Knight]
```

**v1.3 names:** these signatures are what the contract pins. If the kernels unit of the Wave-1 close (`frontier/cq-w1c-kernels`) lands a different name or shape, its notes say so and the integrator reconciles this section by amendment in the same window; the behaviour of §3.1, §3.16 and §3.10 is what binds.

**Reachable-state test (v1.1, R-01):** `cq_keep_states_validate` builds keeps from every handoff the kernel can produce (up to six 30,000-troop capturers on the tile, `MIN_HOST_TROOPS` remainders, home guards up to the CreateSeason maximum) and asserts `clash::validate` accepts the province's input with that keep and 12 Free City or site garrisons.

`frontier_abi::conquest_model` wraps these over the Province bytes:

- `step`;
- `control_weights(province, bell)`;
- `snapshot_slot`;
- `fold(members, hour)`;
- `decode_records`.

Its unit tests share `control-vectors-v1.json` and `keep-vectors-v1.json` with the kernels.

---

## 8. Off-chain interfaces

### 8.1 Shared spine (`fclient`)

`fclient` gains:

- **instruction builders** for 0xA0–0xA3, 0xA5–0xA7 and the v2 shapes of §5.6;
- **decoders** for Province v2 (the conquest block, keep, snapshots), MarchState, SeasonParams v2;
- **the PS2 parser** for kinds 80–89;
- **`L(kind)`** for the new kinds.

Herald, keeper, bots, verifier and stack use only these, never their own offsets.

### 8.2 Keeper (`frontier-keeper`)

**New duties (added to M1 §8.2):**

| Duty | Trigger | Deadline | Transactions | Class |
|---|---|---|---|---|
| Contested bells | a Province with an active siege, occupation or keep contest, or hostile residents on a garrison or keep hex | close → resolve p99 ≤ 8 slots (criterion 3's active rule) | GatherClash (fast path), ResolveFromInputs **every bell**; the skip planner never batches such a province | D |
| Idle provinces | no activity | at least every **4 game hours** (the fold ring holds 6); **v1.1 (R-23) fold-driven skip:** when a March's oldest unfolded hour is ≥ 3 game hours old, its lagging idle members are skipped at once | SkipQuiet | D |
| Capture settlement | a record of kind 3 | none (the outcome is fixed); p99 ≤ 12 slots after the completing resolve, outside adversary-hold windows (criterion 12) | SettleCapture. **v1.1:** no RetireHost during the season (the victim's own call, K-27) | D |
| Stakes and slots | a stake or slot owed, or the season ended with an active siege | none | SettleSiege | N |
| March folds | each hour h once all 7 members resolved through bell 6h | p99 ≤ **5 game hours** (v1.1, R-23), zero lost hours outside the `march-fold` hold | FoldMarch(m, h, ≤ 6 hours) for every March with an open member | D |
| Horn watcher | SIEGE_DECLARED, KEEP_CONTEST, OCCUPIED, CAPTURE_DUE, LIBERATED, KEEP_TAKEN | — | moves the province to the front of the resolve queue; `/v1/status` counters; an operator alert above a rate | — |
| Season-end flush | `end_bell` | before EndSeason + 2 game hours | the last resolves and skips; FoldMarch for the last hours; SettleCapture for every completion; SettleSiege for every lapsed siege and owed slot; RetireHost (now permissionless) for every remaining previous-generation host | D / N |
| Closes | end + 72 h | — | CloseMarch | N |

**Order of operations** (extends M1's): resolve(p, b) → SettleDeparture → gather(dest) → resolve(dest, b) → SettleCapture for completions of b → FoldMarch(hour) after the hour's last member resolve.

**Status, metrics and journal:**

- `/v1/status` gains `conquest {sieges_active, keeps_contested, occupations, settle_pending, fold_lag_hours_p99, horns_last_bell}`.
- Prometheus gains `fk_contested_resolve_latency_slots`, `fk_fold_lag_hours` and `fk_capture_settle_pending`.
- The journal gains a `conquest` table.
- **Crash safety is unchanged:** queues are rebuilt from the Provinces and MarchStates.

**Adversary model:** holding a contested Province, a MarchState or a capture's accounts only delays. Outcomes are fixed at the bell (§5.9).

**Cost [estimate]:**

- A contested province resolves every bell for the contest or siege length plus vigil pauses: ≈ 72–120 resolves for a keep contest, ≈ 50–80 for a holding siege.
- At the measured 1k rates (≈ 48 keep captures and ≈ 6 holding outcomes a day [sim]) that is ≈ 25–35k extra resolves per season, ≈ 15–25% more than the M1 exit season's ≈ 144k transactions. That is within the keeper's budget at 20×, and the exit run measures it.
- Hourly folds: ≈ 30 Marches × 168 hours ≈ 5k FoldMarch per season.
- Fold-driven skips (v1.1): at most one extra SkipQuiet per idle member per 3 game hours, i.e. at most +33% on M1's idle skips (6 per idle province-day measured → ≤ 8); the rehearsal measures it.

### 8.3 Relay (`permutation-gateway/src/frontier/`)

- **Shape allowlist:**
  - + DeclareSiege and FileOutpost (P, sponsored);
  - + SettleSiege, SettleCapture, FoldMarch and CloseMarch as settle shapes, charged to the requester (v1.3 rule);
  - + RetireHost as a P shape (the victim, sponsored) during the season, and a settle shape after `end_bell` (v1.1).
- **Drain guard:** DeclareSiege's escrow top-up and FileOutpost's escrow are allowances for that kind (escrowed, refunded to the payer); everything else is 0.
- **Quota:** ≤ `sieges_per_day` DeclareSiege per citizen per game day. Beyond it, `QuotaExceeded` with no simulation and no charge.
- **Bodies:** refusals keep `{error, code, detail}` (M1 v1.12). The program's new codes come from `frontier-abi/vectors/errors.json`.

### 8.4 Herald (`frontier-herald`, lib `herald-fold`)

**Formats (v1.2, A-3):** CF-1…CF-8 of `CQ1-D-NOTES.md` §3 are part of this section, with `herald/src/cqfmt.rs` and `frontier-node/fixtures/cq/formats/` as their reference (`PSFSD1`'s faction record: 26 B of fields and 6 reserved bytes).

**Code placement (v1.1, R-19):** new modules `cqfmt`, `control`, `conquest`, `standings`, `cqroutes`; `lib.rs`, `fold.rs` and `server.rs` are touched only at the `// MC hook` blocks of §4.5; `roster.rs` and `tests/server.rs` are the design chat's. The herald reads M1 seasons with v1 decoders and MC seasons with v2 (§5.1).

**Fold additions:**

- `herald-fold` decodes kinds 80–89 and keeps per-province conquest state with `conquest_model`: records, keep, snapshots.
- It replays per-bell siege and keep progress over the clash it already recomputes, and checks each CONQUEST records digest. A mismatch raises the `conquest_mismatch` alarm.
- When every opened province has resolved or skipped through b, it writes bell b's control file (M1's completeness rule for overviews).
- Determinism, atomic immutable writes and `.gz` siblings follow M1.

**Paths (all additive; every existing `/h/*` path stays byte-identical):**

| Path | Content | Cache |
|---|---|---|
| `GET /h/control/{bell}.bin`, `/h/control/latest.bin` | `PSFCT1`, the faction map (below) | immutable once complete; latest `max-age=2` |
| `GET /h/overview2/{ring}/{bell}.bin` (+ `latest.bin`) | `PSFOV2` (below); `PSFOV1` unchanged at `/h/overview/…` | as v1 |
| `GET /h/sieges/latest.json`, `/h/sieges/{bell}.json` | active holding sieges and keep contests (below) | latest `max-age=2`; per-bell immutable once complete |
| `GET /h/siege/{P},{Q},{site}/{declared}.json` | one siege: its records and per-bell series `[{bell, holds, defender, vigil, progress}]`, the end and what followed | immutable once ended |
| `GET /h/keep/{P},{Q}.json` | a keep's history: holders, contests, captures | `max-age=5` |
| `GET /h/conquest/{day}.json` | the day's conquest events (below) | immutable once the day is complete |
| `GET /h/standings/series.bin` (`PSFSD1`), `/h/standings/latest.json` | per-hour standings, `official: false` | `max-age=30` / 5 |
| `GET /h/standings/players.json` | (v1.1, R-10) per-player keeps taken, keep-bells held, sieges won, credited captures, liberations; top 100 per faction plus the caller's row via `/h/me` | `max-age=30` |
| `GET /h/call/{day}.json` | Herald's Call per faction (§3.10) | immutable |
| `GET /h/season/final.json` | after EndSeason: the final control map, standings, the movement summary of §13.4 (the same figures criterion 10 reads) | immutable |
| `GET /h/me/{wallet}` | adds `alerts[]` (horn on own holding, keep contest in own province, occupied, captured, liberated) and `sieges[]` | `no-store` |

**`PSFCT1` (`/h/control/{bell}.bin`):**

```
header 32 B : magic "PSFCT1\0\0" · season u64 · bell u32 · n_prov u16 · n_march u16 · reserved u64
province    : n_prov × 8 B, dense province order (kernel ProvinceCoord::index over rings 0..open)
  0 control u8      0–5 keep holder (Seat: seat faction) · 6 neutral (Concord) · 7 unopened (⑭ R2: in a centre-free season index 0 and ring 1 carry their keep holder, never 6)
  1 contender u8    0–5 · 7 none
  2 progress u8     keep progress (0..required)
  3 required u8     keep_bells
  4 flags u8        1 control changed this bell · 2 consolidating · 4 heartland (never contestable) · 8 seat or Concord (⑭ R2: never set in a centre-free season; decoders check only that it marks no ring ≥ 2)
                    · 16 keep taken this bell · 32 contest broken this bell · 64 clash this bell · 128 reserved
  5 holdings u8     low nibble active holding sieges (sat. 15) · high nibble occupations (sat. 15)
  6 points_lead u8  the side leading the province's strength weight (0–6; 7 none). Points, never a map colour (v1.1, R-15)
  7 points_share u8 that side's share × 255
march       : n_march × 4 B, sorted by the March's centre province index
  0 banner u8       0–5 · 7 contested/none (keep majority, §3.3). The only March colour
  1 points_lead u8  Dominion lead at the last fold (0–6; 7 contested/none). Standings only, never a map colour
  2 keeps u8        keeps held by the banner faction (or the largest holder)
  3 flags u8        1 banner changed this bell · 2 Dominion changed at the last fold · 4 Herald's Call target (any faction)
                    · 8 truce (M3, 0) · 16 hostility (M3, 0)
```

The exit season's control layer is ≈ 1.5 KB per bell and ≈ 1.5 MB per season before gzip; at 50k players ≈ 61 KB per bell [computed].

**`PSFOV2` (`/h/overview2/{ring}/{bell}.bin`):** v1's header with magic `PSFOV2\0\0`. Each record is 40 B, sorted by (P, Q):

| Bytes | Field |
|---|---|
| 0–23 | **exactly the v1 record** (owners are titles: an occupied first holding stays its owner's) |
| 24–28 | occupier per site, 12 × 3 bits (0–5, 7 none) |
| 29–31 | siege state per site, 12 × 2 bits (0 none, 1 progressing, 2 paused by vigil, 3 capture due) |
| 32–34 | site kind, 12 × 2 bits (0 first, 1 holding 2–3, 2 Free City, 3 reserved or free) |
| 35 | keep tile |
| 36–37 | keep troops (u16, saturating) |
| 38 | immune mask (sites with `immune_until > bell`, low 8 sites) |
| 39 | immune mask (sites 8–11) + reserved |

**`/h/sieges/latest.json`:**

```json
{"v":1,"bell":0,"sieges":[{"key":"sg:P,Q,site,declared","p":0,"q":0,"site":0,"kind":"first|other|free",
  "owner":"tag","ownerFaction":0,"attacker":"tag","attackerFaction":0,"declared":0,"required":36,"progress":0,
  "status":"progressing|paused","pauseReason":"vigil|defender|null","etaBell":0}],
 "keeps":[{"p":0,"q":0,"holder":0,"contender":1,"progress":0,"required":72,"since":0,"etaBell":0}]}
```

**`/h/conquest/{day}.json`:**

```json
{"v":1,"day":0,"events":[{"seq":"u64","bell":0,"sig":"…","kind":"siege_declared|siege_failed|occupied|liberated|occupation_expired|capture_due|captured|keep_contest|keep_broken|keep_taken|province_control|march_banner|march_points_lead|free_city|outpost|retired",
  "p":0,"q":0,"site":null,"march":null,"from":0,"to":0,"citizens":["tag"],"detail":{}}]}
```

Every event names the PS2 record it comes from (`sig`, `seq`). `province_control` and `march_banner` are derived from `PSFCT1`.

**`PSFSD1` (`/h/standings/series.bin`):**

- header 32 B: magic `PSFSD1\0\0`, season u64, `first_hour` u32, `n` u32, reserved;
- per hour, 6 factions × 32 B:
  - provinces u16 (keep control), banners u16, keeps_taken u16 (cum), keeps_lost u16 (cum), dominion_bells u32 (cum, from folds);
  - captures u16 (cum), occupations_active u16, sieges_won u16 (cum), sieges_lost u16 (cum), liberations u16 (cum);
  - holdings u16, members_active u16, reserved u32.

**WebSocket additions:**

- Subscription: `{op:"sub", control:true, sieges:true, standings:true}`.
- Server messages:
  - `kind:"control"`: the bell's changed province records `[index u16, record 8 B]…`, ≤ 64 per message, otherwise a resync hint naming the file;
  - `kind:"siege"`: JSON delta;
  - `kind:"alert"` in the wallet scope.
- Ingest → WS p99 ≤ 2 s (criterion 6). The horn alert latency is criterion 12.

**Trust:** the herald is never a trust root. Every file names its slot and source records. The verifier can check every control file (`--herald-dir`, V21).

**Fixture mode:** `frontier-herald --fixture conquest` serves a recorded mini-season (from CQ3-E, `MC_TEST`) with a keep taken, a broken contest, a siege broken by a defender, an occupation and its liberation, a Free City capture, an uncredited recapture and an outpost (v1.1: no raze). The web tests and the design chat use it; from Gate CQ3 the integrator runs it read-only on port 41900 for the design chat (§4.3).

### 8.5 Verifier v3 (`frontier-verify`)

**Checks:**

| # | Check | FAIL codes |
|---|---|---|
| V14 | **Siege legality:** every SIEGE_DECLARED re-judged from post-states at the declaring bell: host on the hex **and the lead host** (v1.1), `may_besiege` v3 with the season's defaults, faction-scoped immunity, cap, **slot reservation and escrow**, `TooLate`, stake | `SiegeIllegal`, `SiegeAfterEndRule` |
| V15 | **Siege progress:** every bell from declaration to end replayed with `Siege::advance` / `advance_quiet` over the replayed BellReport (V7's clash replay) and the snapshotted vigil; must equal the CONQUEST events and digests; civilians never count | `SiegeProgressMismatch`, `SiegeEndMismatch` |
| V16 | **Completion effects:** occupation (occupier, tenure, liberation predicate, **Respite only on expiry or owner liberation, barred faction**), capture due (mirror flip, walls, **credit** and `captures_by`), immunity only when broken by the defender and **only against the besieger's faction**; **stake routing** (owed to the right Holding at `owed_gen`, or burned); **a first holding never changes owner** | `CompletionMismatch`, **`FirstHoldingTransferred`**, `LiberationMismatch`, `ImmunityMismatch`, `StakeMisrouted` |
| V17 | **Capture bookkeeping:** SettleCapture owners, generations, the reserved slot, lists, JoinShards, rent swap, bond refunds, stores kept only if credited; **the capture lock: no Holding-writing instruction on the captured Holding between its CAPTURE_DUE and its CAPTURE_SETTLED**; RetireHost legality (**signed by the victim during the season, anyone only after `end_bell`**) and the `prev_gen` transit path; `DoubleCaptureStranded` reported | `CaptureRule`, `CaptureBookkeeping`, `CaptureLockBroken`, `RetireMismatch` |
| V18 | **Keep contests:** `keep::advance` replayed every bell (resolve and skip): contest start, break, capture, **the donor handoff (the right entry, 50%, the Leave, the cap)**, consolidation, heartland safety | `KeepMismatch`, `KeepInHeartland` |
| V19 | **Control and folds:** each snapshot equals `control` over the replayed state at bell 6h; each MARCH_FOLD equals the fold over the stamped snapshots (lost hours only when a slot really moved past); per-faction Dominion = Σ of credited captures and control-bells | `SnapshotMismatch`, `MarchFoldMismatch`, `CaptureCreditMismatch` |
| V20 | **Season end:** no completion, keep capture or occupation start at or after `end_bell`; every lapsed siege's stake returned and slot released; no outpost filed at or after `end_bell − 24` | **`CompletionAfterEnd`**, `SiegeNotSettled`, `OutpostAfterClose` |
| V21 | (optional `--herald-dir`; FAIL in the stack) every `PSFCT1`, `PSFOV2`, `conquest/{day}.json`, **`sieges/{bell}.json`, `PSFSD1`, `standings/players.json`, `call/{day}.json`** and `final.json` equals the verifier's recompute (v1.1: bots and players act on the sieges, standings and call files) | `HeraldControlMismatch` |
| V22 | (v1.1) **Land and neutral legality:** every FileOutpost and order-2/3 SettleTicket re-judged (ring > `heartland_max_ring`, range 3 from a named final holding, Town prerequisite, share < 50% at filing, the 20% land gate, the free slot, settler-cost escrow and refund); every genesis Free City placed on `terrain::free_city_site` with `free_city_garrison`, Hamlet, walls 0; every keep opened on `keep_tile_symmetric` (v1.3, A-8) with the wedge holder, `keep_home_guard` and the right heartland flag; the site-state invariants S1–S6 (§3.15) after every instruction | `OutpostIllegal`, `NeutralMismatch`, `KeepPlacement`, `SiteStateBroken` |

V1–V13 are unchanged. V7's quiet check also refuses a SkipQuiet over a bell where a siege or keep hex had hostile residents and a live garrison (never quiet). **v1.1 (R-22):** the verifier dispatches on the Season's `program_version`: an M1 season runs V1–V13 with v1 decoders (the recorded M1 fixtures stay valid inputs), an MC season V1–V22.

**Tamper classes (each MUST FAIL with the named code; all required):**

| # | Tamper | Code |
|---|---|---|
| T25 | a declaration in a heartland | `SiegeIllegal` |
| T26 | a declaration against a shielded holding | `SiegeIllegal` |
| T27 | a declaration without a host on the hex | `SiegeIllegal` |
| T28 | +1 progress on a vigil-covered bell | `SiegeProgressMismatch` |
| T29 | progress counted while a defender stood on the hex | `SiegeProgressMismatch` |
| T30 | a first holding's owner rewritten to the occupier | `FirstHoldingTransferred` |
| T31 | a capture into a slot that was not reserved at the horn (or a fourth holding) | `CaptureRule` |
| T32 | a capture's bond refund paid to the captor's funder | `CaptureBookkeeping` |
| T33 | a completion logged at `end_bell` | `CompletionAfterEnd` |
| T34 | a keep taken after 71 bells | `KeepMismatch` |
| T35 | a heartland keep's progress counted | `KeepInHeartland` |
| T36 | a MARCH_FOLD controller flipped, or a fold credited with a member missing | `MarchFoldMismatch` |
| T37 | a snapshot weight off by one tier | `SnapshotMismatch` |
| T38 | a herald control file with one province recoloured | `HeraldControlMismatch` |
| T39 | (v1.1) an outpost filed in a heartland ring (interior outpost) | `OutpostIllegal` |
| T40 | a genesis Free City's garrison raised at OpenProvince | `NeutralMismatch` |
| T41 | a Harvest on a captured Holding between CAPTURE_DUE and CAPTURE_SETTLED | `CaptureLockBroken` |
| T42 | a RetireHost during the season signed by someone other than the victim (foreign retire) | `RetireMismatch` |
| T43 | a stake paid to the site's next owner (wrong generation) | `StakeMisrouted` |
| T44 | immunity granted after a deserted siege, or Respite after an occupier walked away | `ImmunityMismatch` |
| T45 | a keep garrison taken from a host other than the donor, or above 50% of it | `KeepMismatch` |
| T46 | a declaration by a host that is not the hex's lead host | `SiegeIllegal` |
| T47 | a recapture within `capture_credit_min_bells` credited to `captures_by` | `CaptureCreditMismatch` |
| T48 | a `/h/sieges/{bell}.json` with one siege's progress changed | `HeraldControlMismatch` |

**Checks of the checks:** `mutate-v14` … `mutate-v22` features; each lets its own tampers PASS and every other class still FAIL (`crates/verify/mutate.sh`).

**Honest-but-adverse fixtures (MUST PASS):**

- a siege paused by the vigil across midnight, with a vigil change requested mid-siege (the snapshot wins);
- a siege completed in a skip run;
- a besieged Province held past its close (late, at the right bell);
- an occupation ended by the occupier's host leaving (no Respite);
- (v1.1, replaces v1.0's "a contest paused by a two-faction hold", which Rivalry makes impossible: `clash.rs` 1466–1471) a keep contest broken by a defender's arrival and restarted by another faction the next bell;
- a keep taken while its garrison was already 0, with six capturing hosts on the tile (the donor alone pays);
- a Free City captured by Iron (walls kept);
- (replaces "a raze at the 3-holding cap") one citizen's two capture sieges completing in the same bell, settled in reverse order (slots 2 and 3 as reserved);
- a recapture inside `capture_credit_min_bells` (uncredited, stores zeroed);
- a season-end lapse with a slot released;
- a lost fold hour under a 6-hour MarchState hold;
- an M1 fixture (`march-program.json.gz`) verified through the v1 path.

### 8.6 Bots (`frontier-agents`, `frontier-bots`)

**Campaigns without messages:** `agents::campaign::plan(fleet_seed, faction, epoch) -> Plan`, pure and deterministic. **v1.2 (A-6):** a holding-siege target needs `siege::can_complete_before(required(walls), vigil, muster + 1, end_bell)` at plan time (the simulator's planner, which CQ2-F ports with D-6/D-7).

- **Epoch:** the last completed game hour.
- **Inputs:** only immutable herald files of that epoch: `PSFCT1` of its last bell, `PSFOV2`, `/h/sieges/{bell}.json`, `PSFSD1`, `/h/call/{day}.json`. Every bot of a faction computes the same plan.
- **Targets:**
  - contestable enemy keeps adjacent to the faction's controlled provinces or holdings (Herald's Call March first, then by score = value ÷ estimated defence);
  - enemy holdings 2–3 and first holdings outside heartlands;
  - Free Cities.
- **Up to `⌈members / 40⌉` campaigns** with hysteresis: keep a campaign until it is won, has failed twice, or its target is illegal.
- **v1.3 (A-14, PO-1 (a), the E1 planner; measured on `exp/cq-e1-planner` 18962c7):**
  - **Occupation slot:** `occ_slots` = **1** campaign per faction is kept for a first holding to occupy (a home: a player holding of order ≤ 1, not a Free City). **v1.3 (A-29, wording corrected to the measured code, `frontier-sim/src/sim_campaign.rs` `mc_campaign_fill`):**
    - **Candidates:** the holdings on the faction's front (provinces within two of its holdings) that pass the planner's existing legality filter (`may_besiege` v3: outside every heartland, not shielded, not Frontier-protected; a free record; completable at plan time, A-6), have no live siege and no pending strike, and are **active**: a dormant home (Frontier-7 dormancy) is not a candidate (a dormant holding 2–3 or Free City still is, for capture).
    - **Order:** every candidate (keeps, holdings, Free Cities) is ranked by **score = value ÷ estimated defence**, descending, ties by target (keeps before holdings, then by index). A home's value is 1.0, a holding 2–3's or a Free City's 1.5, a keep's its keep value; **under the keep rules a target in the faction's Herald's Call March has its value doubled** (keeps included). The slot takes the best-scoring home ("the weakest defence first" holds only among homes outside the Call March).
    - **Slots:** the slot is skipped when the faction already runs an occupation campaign. **The occupation pick counts against `holding_slots` (= 1):** the holding-slot fill then adds only player holdings not already picked, up to `holding_slots` minus the faction's running player-holding campaigns minus this plan's occupation picks. So with a legal home in reach the occupation **is** the faction's holding-slot campaign, and no holding 2–3 enters through that slot (one may still enter by score in the last step). The remaining campaigns, up to `⌈members / 40⌉`, are filled by score from every candidate.
    - (Without the slot the plan never picks a home: by value ÷ defence a home, value 1.0 with a grown garrison, never outranks an outpost or a Free City.)
  - **Hold rule:** each host of an occupation strike gets the retreat order `retreat_bps = clamp(10,000 × group / own, 6,667, 60,000)` (`group` = the strike's troops, `own` = the host's; 60,000 = `clash::RETREAT_MAX_BPS`): it withdraws on arrival only when the frozen defence on the hex outweighs the whole group, never below M1's 2/3 rule.
  - **Rally stay:** a Rally host that arrives on a target's hex stays while the strike is pending or the target's MC siege is live. This also fixes a simulator defect: under MC the clash read the M1 siege record, which MC never sets, and sent every arriving Rally host home. **v1.3 (A-26): the stay applies to the hosts of campaign factions under `--rules mc`**, as E1 measured it; a lone faction's Rally host still goes home on arrival. (A-14/A-15 first wrote "every policy" after P1's `--planner stay=2`; the P1 binary that measured the lone rows did not contain that path, and the stay for every policy fails the overnight doctrine band 5/6, `W1C-B-sim-NOTES.md` §3.1.)
  - Cost: Departs per bot-day 0.158 → 0.177 (+5 to +12%) under `--bot-profile cq` [C, E1 without the symmetric keep]; **with the whole package 0.182 p50 on the thresholds seeds (+15%) and 0.166–0.182 on fresh sets** (A-29); the bot-activity gate (§8.8) reads the re-derived rates.
  - **CQ2-F ports these three additions** with the plan-time `TooLate` check (A-6) and D-6/D-7, and §8.7 item 6's field-equality test covers the occupation slot's candidates and ranking (the dormancy filter, the Call doubling) and **its sharing of the holding slot**, the hold rule's `retreat_bps` and the campaign-only rally stay (A-21, A-26, A-29).
- **Assignment:** members within one march (≤ 3 provinces) ranked by spare troops; assault group and reserve; **one common arrival bell** (`muster_bell`, clamped to `end_bell − 1`).
- **Defence:** hosts that can arrive before 25% progress go to a contested keep or besieged hex; the levy (Train + Muster) on a besieged own holding.
- **Boldness margin per archetype:** very skilled 1.3, skilled 1.5, daily 2.0, casual 3.0, idle never. These are pinned by the simulator gate, not tuned on the stack.

**Behaviours** (honest; every write through the relay):

| Behaviour | Who | Rule |
|---|---|---|
| Expand | daily and up | FileOutpost at front provinces where the faction holds < 50% |
| Take the keep | campaign assault group | sealed march to the keep tile; stay; relieve before leaving |
| Besiege | campaign siege group | strike the holding's hex, then the **lead host's owner** declares from the hex when legal (`may_besiege` and the lead-host rank run locally on the freshest state the bot has, re-checked at send time; designed races are allowed by criterion 13's ratio) |
| Defend / relieve | holdings in the threatened March; standing order 25% for skilled and up | as the plan |
| Occupy and hold | the completing host | stays; a second host relieves it |
| Liberate | members near an occupied own holding | strike when stronger by the margin |
| Capture | a declarer with a free slot | holdings 2–3, Free Cities |
| Retire | a victim of a capture | RetireHost its previous-generation hosts when they are not defending (v1.1: only the victim can) |
| Opportunist | casual | Free Cities, dormant holdings, camps |

**Adversarial conquest personas** (on in the exit, each ≤ 1% of bots; criterion 13):

| Persona | Behaviour | Expected outcome |
|---|---|---|
| `siege_heartland` | declares in an enemy heartland | refused `Heartland` |
| `siege_shielded` | declares on a shielded holding | refused `Shielded` |
| `siege_seat` | declares on a Seat | refused `NotBesiegeable` (v1.4, A-38; step 3) |
| `siege_late` | declares when it cannot finish before `end_bell` | refused `TooLate` |
| `siege_double` | declares on a besieged site | refused `SiegeBusy` |
| `siege_offhex` | declares without a host on the hex | refused `NotOnHex` |
| `first_taker` | completes a siege on a first holding | occupation only; V16 sees no transfer |
| `capture_cap` | has no free slot (holdings, ticket and reservations) and declares on a holding 2–3; then files an outpost while a capture siege holds its last slot | refused `HoldingsFull` both times (v1.1: no raze) |
| `lead_racer` | (v1.1) a faction-mate with a smaller host on the hex declares in the same bell as the lead host's owner | refused `NotLead`; the record is the lead's whatever the landing order |
| `retire_foreign` | (v1.1) the captor calls RetireHost on the victim's host standing on a contested hex | refused `NotLead`; the host stays and fights |
| `respite_farmer` | (v1.1) an alt in another faction occupies the persona's home, then walks away | `LIBERATED` with `no_respite`; a third faction may declare the next bell |
| `pingpong_pair` | (v1.1) two wallets of one operator in two factions capture one outpost back and forth | captures after the first are uncredited (`captures_by` unchanged, stores zeroed) |
| `phantom_defender` | a Scout on a besieged hex or keep tile | progress continues; civilians never count |
| `vigil_hopper` | changes vigil right before a horn | the horn's snapshot applies |
| `immunity_farmer` | an alt declares, then leaves the hex | the siege fails with no immunity; stake burned |
| `keep_heartland` | marches on an enemy heartland keep | no progress (flag heartland) |
| `keep_consolidation` | attacks a keep inside its consolidation | no progress until `consolidated_until_bell` |
| `outpost_interior` | files an outpost where its faction holds ≥ 50% | refused `OutpostRule` |
| `siege_spammer` | many declarations | relay `QuotaExceeded` beyond `sieges_per_day`; program `SiegeCap` |

**Reports:** `bots/report.json` gains `conquest {campaigns[], keeps {contested, taken, lost}, sieges {declared, won, lost, refused_by_code}, occupations, liberations, captures, outposts, personas{…}}` and **(v1.1, R-11) `activity {departs_per_bot_day, keep_marches_per_bot_day, keep_captures_per_bot_day, declares_per_bot_day}`** per game day. `frontier-bots --conquest` turns the layer on.

### 8.7 Simulator (`frontier-sim`)

1. **`--rules m1|mc`** (default `m1`; every M1 digest and gate unchanged) and **`--policy lone|campaign`** (default `lone`).
   - `mc` = §3 exactly, calling the real `keep`, `control`, `siege` v3 and `holding` v3 kernels.
   - The launch-floor fix lands under `mc`: a siege host is at least `MIN_HOST_TROOPS`; 87% of legal sieges were silently dropped [sim].
   - The dormant and Free City inputs of `control` also land under `mc`.
   - **v1.3 (A-15): the owner package is the default `mc` behaviour, on the real kernels, not a set of flags.** Under `--rules mc` the simulator places keeps with `keep::keep_tile_symmetric` (§3.1), prices doctrine troops by K2 (§3.16: no unit-variant surcharge on the doctrine units' marches), runs the E1 planner (§8.6: occupation slot, hold rule) and the rally-stay fix for campaign factions (A-26). The experiment knobs (`--e3`, `--planner`, `--keep-sym`, `--alt-10e`, `--floor`, `--drop`) are not ported; any switch kept for attribution defaults to the package and is never used by a gate line. `--rules m1` is unchanged (every M1 digest and gate).
2. **`--days N`**: join days clamp to `min(21, N − 1)`; the 7-day schedule joins 60% on day 0 and the rest over days 1–5.
3. **`frontier-sim mapmove`**: prints criterion 10's metrics (§13.4) per seed and their p10, p50 and p90, computed with `control::lasting_changes` and `march_banner` from per-bell control series.
   - `--json <file>` writes them; `--check <file>` refuses drift.
4. **`frontier-sim mapmove-gate`**: PASS when every criterion-10 metric meets its threshold on ≥ 4 of 5 seeds (every seed when 4 seeds run). `--controls` adds two negative controls, both of which MUST FAIL:
   - `--rules m1 --policy lone`;
   - `--rules mc-weightmap --policy campaign`, the holding-weight map without keeps.

   **v1.3 (A-16):** the gated 7-day figures are §13.4's v1.3 table: **10e′ replaces 10e** (`Metrics::net_movement_open`, E2's definition, §13.4), and the old 10e (P₂ from bell 287) is printed beside it, not gated. The occupation and liberation floors stay on the bot row (`--bot-profile cq`).

   **Which figures reject the `mc-weightmap` control (v1.3, A-29):** at 7 days **10a, 10b and 10d** (0 of 5 on the gate seeds, 0 of 20 on every fresh 20-seed set). **10e′ does not separate it from keeps** (the control passes 10e′ on 4/5 gate seeds and on 17–20 of 20 fresh seeds), nor does 10c on fresh seeds (3/5 on the gate seeds, 18–19 of 20 on fresh sets), nor 10f or any 10h count. At 28 days the Marches floor rejects it (the banner floor alone does not).

   The 10k / 28-day gate (`thresholds/mc-28d-10k.json`, balance lab §8; **floors v1.3, A-17, PO-3**):
   - ≥ **3.5** March banner changes a day (v1.2: 5);
   - ≥ **10%** of Marches with ≥ 2 banners (v1.2: 15%);
   - largest faction ≤ 22% and smallest ≥ 12% of provinces at the end;
   - ≤ 30% of days without a banner change.

   **It runs with `--controls`** (v1.3): both negative controls MUST FAIL it. The banner-change floor alone does not always reject the `mc-weightmap` control (up to 5.21 a day); the Marches floor does (the control's best seed 0.046) [C, P1].
   **Size stress (v1.3, A-18, PO-4; no rules change):** `mapmove --sizes … --check-leader-max 0.22` passes when faction 0 (the large one) ends at ≤ 22% of controlled provinces on ≥ 8 of 10 seeds. Gated: **2:1:1:1:1:1 at 7 days** (campaign, the human mix and `--bot-profile cq`) and **2:1 and 3:1 at 10k / 28 days** (campaign, overnight). **3:1 at 7 days is reported**, not gated. The exact lines are §12's.
5. **Doctrine and criterion** re-runs with `--rules mc`: the CI proxy (`doctrine-gate --set kernel --rules mc --controls`), the 1,500-season band overnight (`doctrines … --rules mc --gate`, 6/6), and `criterion --best-response --rules mc --gate`.
   - **v1.3 (A-11, A-19):** the doctrine lines run with K2 as the `mc` default (§3.16); the three controls (draft, Knight, A boost) MUST still be rejected. The best-response line passes when every cell is < 1.0 **and the MC worst cell is ≤ 0.995** on the gate seeds (`--seeds 3 --first-seed 30001`); MC − M1 is printed (6 decimals) and reported, not gated (CQH2).
   - The keep-Dominion variant (`--rules mc,keepdom`) is a documented negative control for the band. It is expected to break it (1/6).
6. **Campaign policy:** the same planner as §8.6, or a faithful port with a field-equality test of its scoring (as I-36 did for profiles). **v1.3 (A-21):** the test also covers the E1 additions (the occupation slot's candidates and order, **its sharing of the single holding slot** (A-29), the hold rule's `retreat_bps`, the campaign-only rally stay (A-26)); CQ2-F writes it.
7. **v1.1 measurements owed before the thresholds freeze (Gate CQ1; R-10, R-11, R-12, R-13, R-26):**
   - **Bot profiles.** `Arch::Bot` today plays 24 sessions a day at aggression 0.5 plus a keep roll per session (`model.rs`), one to two orders of magnitude above M1's stack bots (1,712 Departs by 1,000 bots in 7 days ≈ 0.24 per bot-day [measured]). CQ1-B adds **`--bot-profile cq`**: one decision per bot per planner epoch (1 game hour), acting only when the campaign plan assigns it, which is the cadence the stack's bots will run; and **`--bot-profile m1`**, matched to 0.24 Departs per bot-day, as a sensitivity row. The CQ1-B notes print Departs, keep marches and keep captures per bot-day for each. **`thresholds/mc-7d-1k.json` is derived from `--bot-profile cq`**, and those per-bot-day rates become the stack's bot-activity gate (§8.8).
   - **Keep interest:** `keep_aggr` 0.25 / 0.5 / 1.0 rows at 1k/7d and 10k/28d, so the owner sees how movement scales with player interest in keeps.
   - **Coordination:** the 3:1:1:1:1:1 size stress under `--policy campaign`, and a run where one faction plays `campaign` and the other five `lone`; the leader's end share and its Q1 → end trend are reported. If the campaign faction ends above 22% of provinces, the snowball claim is withdrawn and the owner is told before Wave 2.
   - **Net movement:** a 7-day metric, control at `end_bell − 1` against bell 287 (criterion 10e's definition), for every 7-day row (the balance lab's "vs 7 d before" column is 0.0% by construction there).
   - **Forward staging:** `--forward` lets campaign targets be chosen within 2 provinces of a held keep with a resident host, as the chain already allows (§3.2); movement, net movement and snowball are reported with and without it. Off in the thresholds unless the owner decides otherwise (OD-15).
   - **Banner-hour Dominion (OD-14):** `--rules mc,bannerdom` (March-banner hours at a small weight, e.g. 1 control-bell per banner-hour) through the doctrine CI gate; reported, off by default.
   - **The v1.1 rule changes** (donor handoff, lead host, slots, faction-scoped immunity and Respite, capture credit, Frontier-7 dormancy) are all in `--rules mc`; the K-01 package is re-measured as a whole against `out/cand.md`.

### 8.8 Stack (`frontier-stack`)

- **`--conquest`:**
  - creates the Season with `MC_LOCAL_7D` (or the config's preset);
  - turns on the bots' campaign layer and conquest personas, and the conquest holds;
  - confines ports to 41300–41999.
- **Configs:**
  - `cq-exit.toml`: base 41300, `run_id = "cq-exit"`, `season_id = 8`, `g0 = 1788998400`, the M1 archive path, scale 20, 7 days, `drain_bells = 26`, 1,000 bots, chaos, adversary, 5,000 viewers for 24 game hours, keeper B backup delay 8, funded beneficiaries;
  - `cq-rehearsal.toml`: base 41700, test key, otherwise as exit;
  - `cq-nightly.toml`: base 41800, test key, **`MC_TEST`**, 100 bots × **2** game days at 100× (v1.1, R-18: under Frontier-7 no first holding can be besieged on day 1);
  - `cq-smoke.toml`: base 41600, `MC_TEST`.
- **New adversary holds** (each must fire; `hold-skipped` makes a run not exit-grade):

| Hold | Expected effect |
|---|---|
| `contested-province` | hold a Province with an active keep contest or siege for 20 bells from a completing bell; the completion lands at its recorded bell (V15 / V18); settles wait |
| `march-fold` | hold one MarchState for 3 game hours; the folds land late with identical values, no lost hour |
| `capture-settle` | hold a capture's Citizens for 20 bells, **across an outpost SettleTicket of the captor** (v1.1); SettleCapture waits; the outcome is unchanged (the slot was reserved) |

- **Bot-activity gate (v1.1, R-11):** `cq-nightly` and the rehearsal fail when the bots' Departs, keep marches or keep captures per bot-day fall below **50%** of the `--bot-profile cq` simulator rates frozen in `thresholds/mc-7d-1k.json`, so a quiet bot layer is caught before the 9-hour rehearsal.
- **`frontier-stack report`** gains criteria 10–13, **criterion 7's per-day bots-vs-simulator comparison (v1.1, R-26: M1 never computed it; "n.a." in every M1 run)**, `mapmove.json` (the figures, per day and per faction) and **`mapmove.svg`**: seven small hex maps of the day-end control layer, plus the per-day lasting-change bars, drawn by the report in the stack's fixed palette. This is a report artifact, not web UI, so the owner can see the map move without the design chat's renderer.

---

## 9. Web data contracts and the design-chat hand-off

### 9.1 What MC changes on the web (ours)

| File | Change |
|---|---|
| `web/frontier/herald.mjs` | `decodeControl` (PSFCT1), `decodeOverviewV2`, `decodeStandings`, `fetchSieges`, `fetchConquestDay`, `fetchCall`, `fetchFinal`; WS `control` / `siege` / `alert`; v1 decoders unchanged |
| `web/frontier/fcqstate.mjs` (new; v1.1, R-19) | MC's state slices `control`, `sieges`, `standings`, `alerts`, `call` with their update events, and its own herald feed (`startConquestFeed({base})`: poll + WS `{control, sieges, standings}`), started lazily on first use. **`fstate.mjs` and `controller.mjs` are not edited** (they are the design chat's since `ui-shell` changed them after `CQ0`); HANDOFF-UI names the one call the design chat may add to start the feed early |
| `web/frontier/fcontrol.mjs` (new) | pure helpers over the `control` slice: `provinceControl(i)`, `marchBanner(m)`, `controlChanges(prev, cur)` (criterion 10's lasting-change logic, shared vectors with the report), and **`mapFaction(p, q, rec)`** (v1.1, R-17): the keep holder when the control slice has the province, else `majorityOwner(rec)` (M1 data) |
| `web/frontier/fconquest.mjs` (new) | siege composer data: legality via WASM `may_besiege` and the lead-host rank on the herald state (the relay's simulation stays authoritative), required bells and ETA (vigil-aware, the kernel's off-chain `earliest_completion_bell`), "who can arrive together" (`reachable`), keep contest ETA; **action builders** for DeclareSiege, FileOutpost and RetireHost through the relay shapes (the composer UI that calls them is the design chat's) |
| `web/frontier/fland.mjs` | outpost data: the outpost rule, range and share hints, the 20% gate |
| `web/frontier/fi18n.mjs`, `web/lang/en-frontier.mjs` | JA/EN text for errors 62–78 and the event kinds (generated table from `errors.json`); additive |
| `web/frontier/abi.mjs`, `fcodec.mjs`, `web/sdk/frontier/**` | regenerated from `frontier-abi`. **v1.1 (R-20):** `abi.mjs` exports `RULESET_HASHES = {m1, mc}`; `fchainio`'s pin (`setPin`, ours) accepts both in **read-only spectate mode** (v1 decoders for an M1 season) and only the MC hash for play. The v2 WASM carries both rule sets (the kernel changes are additive, §5.1), and `wasm.mjs` (ours) reports the pinned season's hash from `rulesetHash()`, so `app.mjs`'s `seasonKernel` check (the design chat's file) passes for practice and in-browser verification of an M1 season too. The design chat's preview of the paused M1 herald keeps working after it merges MC |
| `web/frontier/map/layers.mjs` | **one change:** `provinceFill(rec)` and `paintProvince`'s sigil take their faction from `fcontrol.mapFaction(p, q, rec)` (same palette, no new visual element), which falls back to `majorityOwner` for M1 data. This covers the vector path (`?art=0`). **The art path (the default) is `sprites.mjs paintStrategic`, the design chat's file**, which tints and draws the sigil from `majorityOwner(e.rec)`: until the design chat switches it to `mapFaction` (HANDOFF-UI's explicit request), art mode shows the old colouring (R-17) |
| `frontier-wasm` exports | `may_besiege`, `siege_required_bells`, `siege_eta`, `bells_outside_vigil`, `keep_eta`, `province_control`, `march_banner`, `march_of`, `is_heartland`, `may_found_outpost` |

Untouched: §4.5's list. `npm test` covers decoder vectors shared with Rust, the `controlChanges` vectors shared with the report, `web-lang` completeness, `web-sdk` freshness and the WASM hash.

### 9.2 Facts the design chat can render (semantics, not visuals)

| Fact | Source | States | Notes |
|---|---|---|---|
| **The faction map** | `PSFCT1` province `control` (slice `control`), via `fcontrol.mapFaction(p, q, rec)` | faction 0–5, neutral (Concord), unopened; heartland and seat flags | The map fill **and the province sigil**. `layers.mjs` (vector path) already switches to it. **Request to the design chat:** switch `sprites.mjs paintStrategic`'s tint and sigil, and any other `majorityOwner` use that colours a province, to `mapFaction`; until then art mode shows holding majorities |
| A keep and its contest | `PSFCT1` contender, progress/required, flags; `PSFOV2` keep tile and troops; `/h/sieges` `keeps[]` | held, contested (contender, progress, ETA), consolidating, heartland-safe | the keep sits on a fixed tile; a contest is public from its first bell |
| March banner and Dominion lead | `PSFCT1` marches | banner faction or contested; Dominion lead (points); Herald's Call flag | **only the banner may colour the map.** The Dominion lead is a standings figure: show faction totals, never a second March colour. They differ by design, and an occupation moves only points (v1.1, R-15) |
| Site title and occupier | `PSFOV2` owners + occupiers + kinds | owner; occupier; first, outpost or Free City | D9: a first holding's title never changes |
| A holding siege | `PSFOV2` siege bits; `/h/sieges/latest.json`; `/h/siege/…` | progressing, paused (vigil, defender), capture due; progress, required, ETA | the horn is a WS alert |
| Immunity and Respite | `PSFOV2` immune masks | — | "cannot be besieged until bell b" |
| Events of a bell | `PSFCT1` flags; `/h/conquest/{day}.json` | keep taken, contest broken, siege completed or failed, occupation began or ended, capture (credited or not), outpost, retire | for flashes, ticker and captions |
| Standings | `PSFSD1`, `/h/standings/latest.json` | per faction per hour | unofficial game points |
| Herald's Call | `/h/call/{day}.json` | one March per faction, Rally flag | display only |
| Own alerts | `/h/me`, WS `alert` | horn, keep contest at home, occupied, captured, liberated | sound and notification policy are the design chat's |
| Composer data | `fconquest.mjs`, `fland.mjs` | legal or the refusal code; required bells, ETA | error text in `fi18n.mjs` |
| Reserved for M3 | `PSFCT1` march flags 8 and 16 | truce, hostility | always 0 in MC |

### 9.3 `docs/frontier/conquest/HANDOFF-UI.md` (written by CQ3-D, refreshed by CQ4-D)

It contains:

- the facts table above, with every field and state;
- the decoders and state slices and their update events;
- the WS messages;
- **the fixture files** (`herald --fixture conquest`; `permutation-gateway/test/fixtures/frontier/cq/*`: a mini-season with every event kind; from CQ4-D, a recorded slice of the rehearsal season);
- the reserved M3 bits;
- what is not available yet (Dominion per member is unofficial; no rewards for the Call);
- the one-line note on `layers.mjs`;
- (v1.1) **the explicit requests**: switch `sprites.mjs paintStrategic` (tint and sigil) to `fcontrol.mapFaction`; optionally call `fcqstate.startConquestFeed()` from the controller; wire the composer to `fconquest`'s action builders; never paint the Dominion lead as a colour;
- (v1.1) the data sources: `herald --fixture conquest` on 41900 from Gate CQ3; the spectate mode that accepts the M1 and MC hashes; and the statement that **until the design chat ships the `sprites.mjs` switch, the moving map is visible in vector mode (`?art=0`) and in the report's `mapmove.svg`**.

The design chat is told when the hand-off lands (the integrator's wave-3 note). MC does not wait for the design chat.

### 9.4 Replay page (`frontier/demo-replay`)

Out of MC's units. The hand-off documents how the replay's data stores read `PSFCT1`, `/h/conquest/{day}.json` and `PSFSD1` through the same `herald.mjs` decoders and `fcontrol.controlChanges`. An add-on unit can be assigned by amendment if the owner wants the English demo video to be cut from the replay page in MC (OD-13).

---

## 10. Operations constants

| Item | Value |
|---|---|
| Ports | §4.3 |
| Province v2 rent | 24,709,120 lamports (+3,251,200 vs M1) |
| MarchState rent | 1,950,720 lamports |
| RFI gate | 290,000 (fallback 300,000 by amendment) |
| Worst clash budget | 410k (420k with the fallback) |
| Budgets | §5.4, regenerated at Gate CQ4 |
| Release `.so` | recorded by CQ4-A (`--twice`), est. 0.98–1.02 MB |
| Exit archive | `data/drand-archive-quicknet-g0-1788998400`, G0 **1788998400** (M1's, reused read-only) |
| Thresholds | `frontier-sim/thresholds/mc-7d-1k.json`, `mc-28d-10k.json` (frozen at Gate CQ1) |

---

## 11. Implementation units and file ownership

**Ownership rules:**

- A unit owns exactly the paths listed for its wave (globs are recursive). Every other path is read-only for it.
- Paths no unit lists are frozen for the wave, except for the integrator's files (every dependency section of every `Cargo.toml`, every lockfile, `package.json`, `rust-toolchain.toml`, `.gitignore`) and the integration window.
- **§4.5's design-chat files belong to no unit in any wave.**
- `frontier-abi/src/layout/**` is **frozen after Gate CQ1**, and `permutation-frontier/src/layout/**` after Gate CQ2. Changes are by amendment only, with vectors regenerated in the same merge.
- Within a wave, a unit that needs another unit's new API codes against the signatures pinned in §5–§9, and the integrator merges in the listed order.
- Unit ids are `CQ<wave>-<letter>`; branch names are `frontier/cq-<wave><letter>-<name>`.

### Wave 1 — Rules measured, ABI v2 pinned. Merge order: CQ1-A, CQ1-C, CQ1-B, CQ1-D

| Unit | Brief | Owns |
|---|---|---|
| **CQ1-A rules-conquest** | Kernels per §7: `keep` (new), `control` (new, incl. `lasting_changes` and `herald_call`), `siege` v3, `holding` v3 (outposts, capture effects, lifecycle params), `geometry` v2 (heartland param), `terrain` v2 (`keep_tile`, `free_city_site`), `camp` v2, `clash` v4 (13 garrisons; the camp rule unchanged); `RULES_VERSION_FRONTIER` 11 and the `ruleset_hash_input_v2` additions; vectors; tests (`cq_*`), including keep-contest closed form over quiet runs (equal to bell by bell), the strict controller rule, `lasting_changes` on hand-built series, M1 digests unchanged. **v1.1:** every change additive (§5.1, §7: `is_heartland_in`, `MAX_GARRISONS` stays 12, `MAX_GARRISONS_WITH_KEEP`, siege v3 beside v2), so `permutation-frontier`, `frontier-abi` v1 and `frontier-sim` keep compiling unchanged; the donor handoff and `lead_host`; `cq_keep_states_validate` (R-01); the bounded `can_complete_before` with `cq_vigil_window_bound` and `cq_covers_bound` (R-08); `capture_credited`; `occupation_ends` with Respite (R-05) | `permutation-rules/src/frontier/{keep,control,siege,holding,geometry,terrain,camp,clash,mod}.rs`; **`permutation-rules/tests/frontier_*.rs`** (all of them, incl. `frontier_world.rs`, `frontier_bounds.rs`, `frontier_clash_*.rs`); `permutation-rules/vectors/{keep,control}-vectors-v1.json`; `docs/frontier/conquest/CQ1-A-NOTES.md` |
| **CQ1-B sim-conquest** | `frontier-sim`: `--rules mc`, `--policy campaign`, `--days`, the launch-floor fix under `mc`, `mapmove`, `mapmove-gate --controls`, the 10k/28d gate; doctrine and criterion runs on `mc`; **writes `thresholds/mc-7d-1k.json` and `mc-28d-10k.json`** (p10/p50/p90 over 10 seeds and the floors of §13.4); reports the K-01 package's numbers against the balance lab's (`out/cand.md`) in its notes. **v1.1:** the measurements of §8.7 item 7 (bot profiles `cq` and `m1` with per-bot-day rates, `keep_aggr` 0.25/0.5/1.0, the coordination stresses, 7-day net movement from bell 287, `--forward`, `bannerdom`, the v1.1 rules); thresholds derived from `--bot-profile cq` | `frontier-sim/**` (manifest dependency sections: integrator); `docs/frontier/conquest/CQ1-B-NOTES.md` |
| **CQ1-C abi-v2** | `frontier-abi` v2 **under new names beside v1** (`frontier_abi::v2::*`; v1.1, R-16): layouts §5.2 (Province v2 block, site mirror v2 fields, Holding / Citizen / JoinShard reserve fields, SeasonParams v2, MarchState), tags §5.4 (`Ix::ALL_V2`), errors §5.3, logs §6, budget placeholders and `L(kind)` sets, presets `MC_LOCAL_7D`, `MC_SEASON_28` and `MC_TEST`, `conquest_model` (§5.7) over the CQ1-A kernels, **`clash_model` v2** (keep and Free City garrisons in the input, `PSF-CLASH-INPUT-v2` digest, the skip tile-mask quiet model; v1 `clash_model` unchanged), `prologue` and `entry` updates, `abi-vectors` (+ `v2/conquest.json`, `v2/presets.json`, `v2/errors.json`), the `RULESET_HASH_V2` pin test (M1's `RULESET_HASH` unchanged and still pinned) | `frontier-abi/**`; `docs/frontier/conquest/CQ1-C-NOTES.md` |
| **CQ1-D formats-docs** | The herald format codecs `PSFCT1`, `PSFOV2`, `PSFSD1` and the JSON schemas of §8.4 (`herald/src/cqfmt.rs`, encoder and decoder) with shared vectors; the JS decoders in `herald.mjs` (additive) with `web-frontier-cq-formats.test.mjs`; `scripts/cq-ownership-check.sh`; docs: this contract committed as `docs/frontier/conquest/CONQUEST-CONTRACT.md`, `DECISIONS.md` part CQ (K-01…K-27, OD-1…OD-16, R-01…R-26), a DESIGN rev 3.2 section "Conquest milestone" (the keep, the control layer, the defaults) | `frontier-node/crates/herald/src/cqfmt.rs`; `frontier-node/fixtures/cq/formats/**`; `permutation-server/web/frontier/herald.mjs`; `permutation-gateway/test/web-frontier-cq-formats.test.mjs`; `permutation-gateway/test/fixtures/frontier/cq/formats/**`; `scripts/cq-ownership-check.sh`; `docs/frontier/**` except other units' notes |

**Integrator in wave 1:**

- cuts `frontier/cq-integ` at `CQ0`;
- applies dependency requests;
- runs `scripts/cq-regen.sh` after each merge (in Wave 1 every v1 generated output must come out byte-identical, which proves the staging; **v1.3 (A-13, PO-6): except the v1 WASM bytes, accepted when behaviour-identical as §5.1 states**);
- runs the overnight items of Gate CQ1;
- records `CQ0` and the new `RULESET_HASH` in `CQ1-NOTES` (`docs/frontier/conquest/integ-CQ1-NOTES.md`).

**Wave-1 close (v1.3, A-22; owner CQH3).** Three units cut from `frontier/cq-integ` at `f1a5510` land the owner package before Gate CQ1 is re-run; the integrator merges `codex/frontier` `5ed36fa` first, then the units, re-pins `RULESET_HASH_V2` once, regenerates the outputs (`scripts/cq-regen.sh`) and re-runs Gate CQ1 in full, overnight lines included:

| Unit | Brief | Owns |
|---|---|---|
| **W1C-A-kernels** (`frontier/cq-w1c-kernels`) | `keep_tile_symmetric` as the MC keep tile (§3.1), `catalog::train_v2` and `doctrine::validate_table_v2` (§3.16), their versions in `KERNEL_VERSIONS_V2` and `ruleset_hash_input_v2` (§3.13), tests and vectors; M1 digests and `RULESET_HASH` unchanged | as its brief; its `W1C-*-NOTES.md` |
| **W1C-B-sim** (`frontier/cq-w1c-sim`) | the package as the default `--rules mc` behaviour (§8.7 item 1: E1 planner, rally stay, K2, the symmetric keep tile), 10e′ and the v1.3 floors (§8.7 item 4, §13.4), the size-stress and 28-day `--controls` lines, the 0.995 ceiling; both thresholds files re-derived | as its brief (`frontier-sim/**`); its `W1C-*-NOTES.md` |
| **W1C-C-contract** (`frontier/cq-w1c-contract`) | this v1.3 (§19), DECISIONS part CQ-I, the v1.3 section of `SUMMARY.ja.md`, DESIGN §24's v1.3 pointers | `docs/frontier/**` except other units' notes and the integration notes; `docs/frontier/conquest/W1C-C-contract-NOTES.md` |

### Wave 2 — Program, keeper, herald, bots. Merge order: CQ2-A, CQ2-B, CQ2-C, CQ2-D, CQ2-E, CQ2-F

| Unit | Brief | Owns |
|---|---|---|
| **CQ2-A prog-core-land** | v2 plumbing (`layout/**` accessors, dispatch for 0xA0–0xA7, errors, events, init paths); CreateSeason v2; OpenRing / OpenProvince (keep **on `keep_tile_symmetric`, v1.3**, genesis Free City, rent); FoldOccupancy; FileOutpost (0xA3) and SettleTicket into slots 2–3 (v1.1: Citizen `slots`, slot-indexed `holding[]`, `held_since_hour`); ReleaseDormant with the S3 refusal and the record reset (§3.15); the capture lock and `[province]` on Harvest, Build, Train and Explore (Build `tier_next`); **v1.3: Train's cost from `catalog::train_v2` in an MC season (§3.16)**; Reveal's Free City rule; SettleExplore; svm `g01_cq_`/`g02_cq_`/`g03_cq_`/`g13_cq_` rows for these. **Its first commit** (the v2 dispatch table for every tag of §5.4 with the handler names of §5.5 as `NotImplemented` stubs in `proc/conquest.rs`, `proc/mod.rs`, the `layout/**` accessors and the svm registries) **is pre-merged by the integrator on day 1 of the wave**; CQ2-B and CQ2-C rebase on it, and `proc/conquest.rs` belongs to CQ2-C from then on | `permutation-frontier/src/{lib,ix,error,addr,init,events,prologue}.rs`; `permutation-frontier/src/layout/**`; `permutation-frontier/src/proc/{mod,season,map,citizen,holding,reveal}.rs`; `permutation-frontier/svm-tests/src/{ix,cover,world}/mod.rs`; `permutation-frontier/svm-tests/src/{ix,cover}/{season,map,citizen,holding,reveal}.rs`; `permutation-frontier/svm-tests/src/world/{land,holding}.rs`; `permutation-frontier/svm-tests/tests/{map,citizen,holding,reveal,harness,coverage}.rs`; `permutation-frontier/svm-tests/tests/common/**`; `docs/frontier/conquest/CQ2-A-NOTES.md` |
| **CQ2-B prog-clash** | ResolveFromInputs and SkipQuiet with the conquest step (§5.7): keep and Free City garrisons, the donor handoff, snapshots (**v1.3, A-29: a test in which a provisional holding's weight appears in `snap[]` before its `final_ts`**, PO-7), CONQUEST log, digests v2; GatherClash `prev_gen`; **G1 RFI worst at 13 garrisons with 12 completions at an hour boundary and a keep taken with six 30,000-troop capturers** (+ M1's 1,240 fills) → the 290k / 300k decision recorded; G11 extended (`g11_cq_`); the quiet model and its tile-mask cache; **fixes to the shared models it is the first to execute** (v1.1, R-21) | `permutation-frontier/src/proc/clash.rs`; `permutation-frontier/svm-tests/src/{ix,cover,world}/clash.rs`; `permutation-frontier/svm-tests/tests/clash.rs`; **`frontier-abi/src/{conquest_model,clash_model}.rs` and their vectors** (layout/** stays frozen; vectors regenerated in the same merge); `docs/frontier/conquest/CQ2-B-NOTES.md` |
| **CQ2-C prog-conquest** | `proc/conquest.rs`: DeclareSiege, SettleSiege, SettleCapture, FoldMarch, RetireHost, CloseMarch; the `prev_gen` / `prev_home` transit path (SettleDeparture and its return settle in `proc/host.rs`, SettleTransit in `proc/transit.rs`); the capture lock on Muster, Dissolve, Garrison and Depart (`proc/host.rs`); v1.1: the lead-host check, slot reservations and their release, faction-scoped immunity, the victim-only RetireHost, the donor Leave path shared with RetireHost; properties P1–P13 (`p_cq_*`); `g01_cq_`/`g02_cq_`/`g03_cq_`/`g13_cq_` rows for these | `permutation-frontier/src/proc/{conquest,transit,host}.rs`; `permutation-frontier/svm-tests/src/{ix,cover}/{conquest,transit,host}.rs`; `permutation-frontier/svm-tests/src/world/{conquest,transit}.rs`; `permutation-frontier/svm-tests/tests/{conquest,transit,host}.rs`; `docs/frontier/conquest/CQ2-C-NOTES.md` |
| **CQ2-D keeper-cq** | `fclient` (§8.1) **with version-dispatching readers (v1 and v2) and its twin tests switched to compare both** (`instructions_are_frontier_abis` over `Ix::ALL` and `Ix::ALL_V2`, `magics_and_rent_are_frontier_abis` with MarchState and Province v2; R-16, R-22), and the keeper duties of §8.2 (contested-bell planner, 4-hour idle skips and fold-driven skips, settles, folds, horn watcher, season-end flush, status and metrics); in-process tests over the native `conquest_model` and the test-beacon `.so` once CQ2-A/B/C merge | `frontier-node/crates/{fclient,keeper}/**`; `docs/frontier/conquest/CQ2-D-NOTES.md` |
| **CQ2-E herald-cq** | Fold of kinds 80–89, the files and routes of §8.4 (incl. `standings/players.json`), WS additions, standings, Call, final.json, `--fixture conquest` (a synthetic fixture now; the recorded one from CQ3-E); v1/v2 dispatch; determinism and completeness tests (`cq_*`); **v1.2 (A-4): the JSON shapes §8.4 does not pin (`/h/standings/{latest,players}.json`, `/h/call/{day}.json`, `/h/season/final.json`, `/h/siege/…json`, `/h/keep/…json`) as additions to `cqfmt.rs` with vectors; the pinned codecs and their vectors stay byte-stable** | `frontier-node/crates/{herald,findex}/**` **except** `herald/src/roster.rs` and `herald/tests/server.rs` (the design chat's); `herald/src/cqfmt.rs` **additively only** (v1.2, A-4); `herald/src/{lib,fold,server}.rs` only inside `// MC hook` blocks (§4.5); `docs/frontier/conquest/CQ2-E-NOTES.md` |
| **CQ2-F bots-cq** | `agents::campaign`, the behaviours and personas of §8.6 (**v1.3: with the E1 additions, the occupation slot, the hold rule and the rally stay, and §8.7 item 6's field-equality test over them**; affordability with `train_v2`), `--conquest`, the report additions; `campaign::plan` identical across 32 bots with shuffled observation order; personas' expected codes on recorded herald fixtures | `frontier-node/crates/{agents,bots}/**`; `docs/frontier/conquest/CQ2-F-NOTES.md` |

### Wave 3 — Verifier, stack, relay, web data, integration. Merge order: CQ3-E, CQ3-A, CQ3-B, CQ3-C, CQ3-D

| Unit | Brief | Owns |
|---|---|---|
| **CQ3-A verifier-cq** | V14–V22, T25–T48, `mutate-v14…v22`, the honest-but-adverse fixtures of §8.5 (recorded from CQ3-E's mini-seasons), report schema additions; **the v1/v2 dispatch (R-22): M1 seasons and the existing `fixtures/verify/*` run V1–V13 through the v1 path unchanged, so T1–T24 and every M1 `tamper_` test keep their inputs; nothing is re-recorded** | `frontier-node/crates/verify/**`; `frontier-node/fixtures/**` (except `fixtures/cq/{formats,mini,g14}/**`); `docs/frontier/conquest/CQ3-A-NOTES.md` |
| **CQ3-B stack-cq** | `--conquest` (§8.8), the configs, the three holds, criteria 10–13 deciders and `mapmove.json` / `mapmove.svg`, **criterion 7's per-day bots-vs-simulator comparison (R-26) and the bot-activity gate (R-11)**, the 41300–41999 port guard, `scripts/cq-nightly.sh`, `scripts/cq-run-exit.sh` (`--expect-so-sha256`, `--adversary`); the criterion-10 decider tested on a recorded static run (MUST FAIL) and a recorded moving run (MUST PASS) | `frontier-node/crates/{stack,localnet,drand-replay}/**`; `frontier-node/configs/**`; `scripts/{cq-nightly.sh,cq-run-exit.sh}`; `docs/frontier/conquest/CQ3-B-NOTES.md` |
| **CQ3-C relay-sdk-cq** | Relay shapes, allowances and quotas (§8.3); JS SDK codecs, shapes and budgets for v2; `sync-web-sdk.mjs --check` | `permutation-gateway/src/frontier/**`; `permutation-gateway/client/src/frontier/**`; `permutation-gateway/test/frontier-*.test.mjs`; `permutation-gateway/scripts/sync-web-sdk.mjs`; `permutation-server/web/sdk/frontier/**` (generated); `docs/frontier/conquest/CQ3-C-NOTES.md` |
| **CQ3-D web-data-cq** | §9.1's files, WASM exports (both rule sets, the pinned hash), JA/EN strings (additive), `HANDOFF-UI.md` with its explicit requests, web tests and fixtures; **E7's script checks the vector path (`?art=0`)** | `permutation-server/web/frontier/{herald,fcqstate,fcontrol,fconquest,fland,fi18n,abi,fcodec,fchainio,wasm}.mjs`; `permutation-server/web/frontier/map/layers.mjs`; `permutation-server/web/lang/en-frontier.mjs`; `frontier-wasm/**` (lock: integrator); `scripts/build-wasm.sh`; `permutation-gateway/test/web-frontier-cq-*.test.mjs` (except `-formats`); `permutation-gateway/test/fixtures/frontier/cq/**` (except `formats/`); `docs/frontier/conquest/HANDOFF-UI.md`; `docs/frontier/conquest/CQ3-D-NOTES.md` |
| **CQ3-E itest-cq** | `inproc_cq_day` (100 bots + keeper + herald over `ChainPort::InProcess`, test key, **one game day at `MC_TEST`** with scripted actors where needed (v1.1, R-18): ≥ 1 keep taken, ≥ 1 contest broken, ≥ 1 siege broken by a defender, ≥ 1 occupation and liberation, ≥ 1 Free City capture, ≥ 1 outpost); `g14_cq_` (100 bots × 2 game days at `MC_TEST` through the program with the native `conquest_model` re-run every bell; must show ≥ 1 keep taken and ≥ 1 siege completed; verifier PASS; a tampered CONQUEST digest → FAIL); records the mini-season fixtures for CQ3-A and the herald; fixes found in keeper, herald, bots and the shared models | `frontier-node/crates/{itest,keeper,herald,findex,agents,bots,fclient}/**` (herald exceptions as CQ2-E); **`frontier-abi/src/{conquest_model,clash_model}.rs` and their vectors** (R-21); `frontier-node/fixtures/cq/{mini,g14}/**`; `docs/frontier/conquest/CQ3-E-NOTES.md` |

CQ3-E merges first, because the verifier's fixtures come from its recordings. CQ3-A codes against synthetic fixtures until then.

### Wave 4 — Hardening and runs. Merge order: CQ4-A, CQ4-B, CQ4-D, CQ4-C, CQ4-E

| Unit | Brief | Owns |
|---|---|---|
| **CQ4-A prog-gates** | G1–G13 complete for every new and changed kind (`RELEASE_CHECK=1`: no pending row, no `NotImplemented`); budgets and `L(kind)` regenerated from the release `.so`; **the MC release build record** (`--twice`); the RFI decision applied (amendment if 300k) | `permutation-frontier/**`; `frontier-abi/src/budgets.rs`; `frontier-abi/vectors/budgets.json`; `docs/frontier/conquest/CQ4-A-NOTES.md` |
| **CQ4-B node-fix** | Fixes in keeper, herald, verifier, bots, itest, localnet, relay and SDK from the nightlies and the rehearsal | `frontier-node/crates/{fclient,findex,keeper,herald,verify,agents,bots,itest,localnet,drand-replay}/**`; `frontier-node/fixtures/**`; `permutation-gateway/src/frontier/**`; `permutation-gateway/client/src/frontier/**`; `permutation-gateway/test/frontier-*.test.mjs`; `permutation-server/web/sdk/frontier/**`; `docs/frontier/conquest/CQ4-B-NOTES.md` |
| **CQ4-C season-ops** | Three consecutive green nightlies (41800); **the 7-day test-key rehearsal** (41700, `cq-rehearsal.toml`, chaos, adversary, 5,000 viewers): all of §13.4's criteria, marked "not exit-grade"; criterion 7's stack-vs-sim comparison; run records | `frontier-node/crates/stack/**`; `frontier-node/configs/**`; `docs/frontier/conquest/runs/**`; `docs/frontier/conquest/CQ4-C-NOTES.md` |
| **CQ4-D web-fix** | Web data fixes; `HANDOFF-UI.md` refreshed with a recorded slice of the rehearsal; WASM hash; `npm test` | as CQ3-D's list |
| **CQ4-E docs** | DESIGN rev 3.2 conquest section final (measured numbers), DECISIONS, the join-page rule text (what a player can lose, D9, keeps), the keeper guide additions, the cost model of §8.2 with the rehearsal's numbers | `docs/frontier/**` except `docs/frontier/conquest/{runs/**,CQ4-[A-D]-NOTES.md,HANDOFF-UI.md}`; `docs/frontier/conquest/CQ4-E-NOTES.md` |

### Wave 5 — Exit. Merge order: CQ5-B, CQ5-A, CQ5-C

| Unit | Brief | Owns |
|---|---|---|
| **CQ5-A exit-run** | The exit season (§13.4) with real rounds and the MC release `.so`, verify, tamper, report; a re-run after any CQ5-B fix that touches the program, the kernels or the keeper | `frontier-node/crates/stack/**`; `frontier-node/configs/**`; `docs/frontier/conquest/runs/**` |
| **CQ5-B last-fixes** | Any fix the exit finds, anywhere except stack, configs, docs and §4.5's files; a kernel fix that changes outcomes follows §3.13 | `permutation-frontier/**`; `frontier-abi/**`; `permutation-rules/**`; `frontier-sim/**`; `frontier-node/crates/{fclient,findex,keeper,herald,verify,agents,bots,itest,localnet,drand-replay}/**` (herald exceptions as CQ2-E); `frontier-node/fixtures/**`; `permutation-gateway/**` (except package files, `screens/**` and §4.5's design-chat tests); §9.1's web files; `frontier-wasm/**`; `scripts/**` |
| **CQ5-C exit-report** | `docs/frontier/conquest/CQ-EXIT-NOTES.md` (EN) with the `mapmove.svg` and the criteria; a JA summary; DECISIONS final; the owner's playtest decision sheet | `docs/frontier/**` except `docs/frontier/conquest/runs/**` |

---

## 12. Wave gates (exact commands)

**Common preamble.** Run from the integration worktree `$R` (`.claude/worktrees/cq-integ`) on `frontier/cq-integ` after the wave's merges. `CQ0` is recorded in `integ-CQ1-NOTES.md`.

```sh
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
cd "$R"; CQ0=39ff369                  # v1.2 (A-1): the commit carrying this contract on codex/frontier
for p in ${CQ_PORTS:-}; do            # empty for gates CQ1–CQ3 except the itest line (127.0.0.1:0)
  { [ "$p" -ge 41300 ] && [ "$p" -le 41999 ]; } || { echo "MC port $p is outside 41300-41999"; exit 1; }
  if lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "MC port $p is busy"; exit 1; fi
done
scripts/cq-ownership-check.sh $(git for-each-ref --format='%(refname:short)' 'refs/heads/frontier/cq-*' | grep -v cq-integ)   # v1.1: first-parent, each branch's own fork point
git diff --quiet "$(git merge-base HEAD codex/frontier)" -- permutation-server/web/session.mjs permutation-chain/src   # v1.3 (A-25): MC never touches them; codex/frontier's own commits may
scripts/cq-regen.sh --check                                    # v1.1: every generated output fresh (§4.2)
```

The ownership check is skipped in Gate CQ1 until CQ1-D has merged the script: CQ1's last line runs it.

**Gate CQ1** (all must exit 0; **v1.3 (A-20): re-run in full after the Wave-1 close**, on the tree with `codex/frontier` `5ed36fa` and the three close units merged, `RULESET_HASH_V2` re-pinned and both thresholds files re-derived):

```sh
cargo fmt --all -- --check
cargo clippy --locked -p permutation-rules -p frontier-abi --all-targets -- -D warnings
cargo test --locked --release -p permutation-rules            # incl. cq_*, m1_rules_keep_the_phase_b_digests, occupancy_empty_keeps_the_phase_b_digests, the 4,320-input equivalence
cargo test --locked -p frontier-abi
cargo run --locked -p frontier-abi --bin abi-vectors -- --check
cargo test --locked -p permutation-chain
(cd frontier-sim && cargo fmt -- --check && cargo clippy --locked --release --all-targets -- -D warnings && cargo test --locked --release)
(cd frontier-sim && cargo run --release -- criterion --best-response --seeds 3 --first-seed 30001 --gate)               # M1 rules: unchanged
(cd frontier-sim && cargo run --release -- doctrine-gate --controls)                                                  # M1 rules: unchanged
(cd frontier-sim && cargo run --release -- criterion --best-response --seeds 3 --first-seed 30001 --rules mc --policy campaign --gate)   # v1.3: every cell < 1.0 and MC worst cell ≤ 0.995 (A-19)
(cd frontier-sim && cargo run --release -- doctrine-gate --set kernel --rules mc --controls)                                            # v1.3: K2 is the mc default; 6/6 and the three controls rejected (A-11)
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --bot-profile cq --agents 1000 --bots 0.99 --days 7 --seeds 10 --first-seed 2001 --check thresholds/mc-7d-1k.json)   # v1.3: the re-derived file
(cd frontier-sim && cargo run --release -- mapmove-gate --rules mc --policy campaign --bot-profile cq --agents 1000 --bots 0.99 --days 7 --seeds 5 --first-seed 1101 --thresholds thresholds/mc-7d-1k.json --controls)   # v1.3: §13.4's v1.3 floors, 10e′
# v1.3 size stress at 7 days (A-18, PO-4), gated: faction 0 ≤ 22% of controlled provinces on ≥ 8 of 10 seeds
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --sizes 2,1,1,1,1,1 --agents 1000 --days 7 --seeds 10 --first-seed 2001 --check-leader-max 0.22)
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --bot-profile cq --bots 0.99 --sizes 2,1,1,1,1,1 --agents 1000 --days 7 --seeds 10 --first-seed 2001 --check-leader-max 0.22)
# v1.1 reported rows (R-10…R-13), printed into the notes; not exit-gating except the coordination check below
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --bot-profile m1 --agents 1000 --bots 0.99 --days 7 --seeds 10 --first-seed 2001)
(cd frontier-sim && for k in 0.25 0.5 1.0; do cargo run --release -- mapmove --rules mc --policy campaign --bot-profile cq --keep-aggr $k --agents 1000 --days 7 --seeds 10 --first-seed 2001; done)
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --sizes 3,1,1,1,1,1 --agents 1000 --days 7 --seeds 10 --first-seed 2001)   # v1.3: 3:1 at 7 days is reported (A-18)
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign:0,lone:1-5 --agents 1000 --days 7 --seeds 10 --first-seed 2001 --check-leader-max 0.22)
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --forward --agents 1000 --days 7 --seeds 10 --first-seed 2001)
(cd frontier-sim && cargo run --release -- doctrine-gate --set kernel --rules mc,bannerdom --controls --report-only)
(cd frontier-node && cargo fmt --all -- --check && cargo clippy --locked --workspace --all-targets -- -D warnings && cargo test --locked --workspace)   # v1.1: green because Wave 1 is additive (§5.1)
(cd permutation-gateway && npm ci --ignore-scripts && npm test)                                                                                         # likewise: v1 vectors and SDK unchanged; the v1 WASM replays its recorded answers (v1.3, A-13)
cargo check --locked -p permutation-frontier                                                                                                            # v1.1: the M1 program still compiles against the additive kernels
scripts/cq-ownership-check.sh $(git for-each-ref --format='%(refname:short)' 'refs/heads/frontier/cq-1*' 'refs/heads/frontier/cq-w1c-*')         # v1.3: the close units too
```

**Overnight (must pass before Gate CQ2 opens):**

```sh
(cd frontier-sim && cargo run --release -- doctrines --agents 10000 --seeds 250 --first-seed 10000 --set kernel --rules mc --policy lone --gate)   # 6/6 in band (v1.3: K2)
(cd frontier-sim && cargo run --release -- mapmove-gate --rules mc --policy campaign --agents 10000 --days 28 --seeds 4 --first-seed 1101 --thresholds thresholds/mc-28d-10k.json --controls)   # v1.3: floors 3.5 a day / 10% (A-17), --controls
# v1.3 size stress at 10k / 28 days (A-18), gated: faction 0 ≤ 22% on ≥ 8 of 10 seeds
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --sizes 2,1,1,1,1,1 --agents 10000 --days 28 --seeds 10 --first-seed 2001 --check-leader-max 0.22)
(cd frontier-sim && cargo run --release -- mapmove --rules mc --policy campaign --sizes 3,1,1,1,1,1 --agents 10000 --days 28 --seeds 10 --first-seed 2001 --check-leader-max 0.22)
```

**Pass beyond exit codes** (v1.3, A-20):

- M1 digests identical; M1's criterion (0.985170) and M1 doctrine table unchanged.
- `mapmove-gate` (7 days): the MC rules pass on ≥ 4 of 5 seeds against §13.4's **v1.3** floors (10e′ in place of 10e; 10a 45, 10c 13%, occupations 10, liberations 1), and **both negative controls FAIL**.
- The re-derived thresholds file's p10 values (from `--bot-profile cq`) are ≥ 2 × every floor of §13.4, **10e′ and every 10h count included**. If not, the rules or floors are amended before CQ2, never after, and only with the owner (CQH3).
- Doctrine band: **CI proxy:** every doctrine within `balance::gate_check` (\|Δ index\| ≤ 0.2%, win rate within 16.7 ± 10; the ±2-point band is displayed, not gated, at 360 seasons); **overnight:** 6/6 within 16.7 ± 2 points (v1.3, A-29 wording); in both, the three doctrine controls (draft, Knight, A boost) rejected.
- **Best-response (CQH2, replaces "≤ the M1 control + 0.005"):** every cell < 1.0, and **the MC worst cell ≤ 0.995** on the gate seeds (`--seeds 3 --first-seed 30001`). MC − M1 is reported to 6 decimals, not gated.
- **M1's `RULESET_HASH` unchanged**; `RULESET_HASH_V2` **re-pinned once** after the close's kernel changes (v1.3, A-10), the value recorded in the integration notes and DECISIONS CQ-I.
- The campaign-vs-lone coordination run ends with the campaign faction ≤ 22% of provinces on ≥ 8 of 10 seeds; if not, the integrator stops and the owner decides (OD-16) before Wave 2.
- **Size stress (A-18):** 2:1 at 7 days ≤ 22% on ≥ 8 of 10 seeds in both gated rows; 2:1 and 3:1 at 10k / 28 days likewise (overnight); 3:1 at 7 days reported.
- **28-day gate (A-17):** the MC rules pass on 4 of 4 seeds against 3.5 banner changes a day and 10% of Marches with ≥ 2 banners, and **both negative controls FAIL**.
- **v1 generated outputs (A-13, PO-6):** byte-identical to `CQ0`, **except the v1 WASM bytes**, which pass when `frontier-wasm/vectors/wasm-vectors.json` is byte-identical and `web-frontier-wasm.test.mjs` replays every recorded answer (`scripts/cq-regen.sh --v1-unchanged 39ff369` may then differ in the WASM artefact and its `.sha256` only). **v1.3 (A-27):** the comparison that gates is against `git merge-base HEAD codex/frontier` (`scripts/cq-regen.sh --v1-unchanged "$(git merge-base HEAD codex/frontier)"`), as A-25 did for the preamble: `codex/frontier`'s own owner-approved commits may change a v1 output (the Wylls rename `8c1b5ea` rewrote the header comment of `permutation-server/web/sdk/codec.mjs`); the run against `39ff369` is still printed in the integration notes.
- **`codex/frontier` is not fast-forwarded** (§4.2).
- **If any gated line fails after the v1.3 package, Wave 2 does not start and the integrator goes back to the owner with the numbers (CQH3).** v1.1's tuning of `keep_home_guard`, `keep_consolidate_bells` and `free_city_min_ring` is no longer a fallback the integrator may apply alone: `keep_consolidate_bells` 144 failed on seeds 6101–6105 [C], and every §3.12 lever is a player-visible rule.

**Gate CQ2:**

```sh
# everything in Gate CQ1 except the overnight lines, then:
cargo clippy --locked -p permutation-frontier --all-targets -- -D warnings
cargo test --locked -p permutation-frontier --no-default-features
scripts/build-frontier.sh --twice
(cd permutation-frontier/svm-tests && ./run.sh --release -- g01_cq_ g02_cq_ g03_cq_ g11_cq_ g13_cq_ p_cq_)
(cd permutation-frontier/svm-tests && ./run.sh --release)                       # every M1 test still green on v2
(cd permutation-frontier/svm-tests && PSF_TRACE=1 ./run.sh --release -- g01_cq_resolve_worst g01_cq_skip_worst g01_cq_fold g01_cq_declare g01_cq_settle_capture --nocapture)
(cd frontier-node && cargo test --locked --release --workspace -- cq_)
```

Pass:

- ResolveFromInputs worst ≤ 290,000 CU (or the 300,000 amendment recorded with the clash budget restated);
- heap ≤ 28 KiB;
- every new kind within §5.4;
- P1–P13 green, P9 failing-first against M1's transit code (recorded in CQ2-C notes);
- `cq-regen.sh --check` green with the v2 generated outputs (the web reads both versions, §9.1);
- G11 byte-identical over 4,736 B;
- keeper, herald and bots `cq_*` green.

**Gate CQ3:**

```sh
# everything in Gate CQ2, then:
(cd frontier-node && cargo test --locked --release --workspace -- --include-ignored inproc_cq_day g14_cq_ lag_gate crash_injection)
(S=$PWD/permutation-frontier/target/deploy-test-beacon/permutation_frontier.so; cd frontier-node && PSF_FRONTIER_SO=$S cargo test --locked --release -p keeper --test play -- --include-ignored)
(cd frontier-node && cargo test --locked --release -p verify -- --include-ignored tamper_)
(cd frontier-node && cargo build --locked --release --workspace && crates/verify/mutate.sh)
(cd permutation-gateway && npm test && node scripts/sync-web-sdk.mjs --check)
scripts/build-wasm.sh --check
S=frontier-node/target/release/frontier-stack
$S check-ports --config frontier-node/configs/cq-smoke.toml
$S up --mode accel --beacon test-key --scale 100 --days 2 --bots 100 --conquest --preset mc-test --run-id cq3-smoke --base-port 41600
$S verify --run-id cq3-smoke --herald-check && $S tamper --run-id cq3-smoke && $S report --run-id cq3-smoke
$S down --run-id cq3-smoke
```

Pass:

- `inproc_cq_day` (`MC_TEST`) shows every listed event with **zero stuck province-bells**, every transit settled exactly once, and every conquest record terminal or legitimately open at the end of the day;
- G14-CQ PASS, and its tamper FAILs;
- V1–V22 PASS on the fixtures (the M1 fixtures through the v1 path); T1–T24 and T25–T48 FAIL with their codes;
- every `mutate-*` build lets its tampers PASS;
- the smoke run's criterion-10 report is produced (not gating at 1 day), verify PASS, tamper all FAIL;
- `HANDOFF-UI.md` and its fixtures present;
- `npm test` green.

**Gate CQ4:**

```sh
(cd permutation-frontier/svm-tests && RELEASE_CHECK=1 ./run.sh --release)
scripts/build-frontier.sh --twice                                     # the MC release build record (CQ4-A notes)
scripts/cq-nightly.sh                                                  # base 41800, test key; three consecutive nights green
S=frontier-node/target/release/frontier-stack
$S check-ports --config frontier-node/configs/cq-rehearsal.toml
$S up --config frontier-node/configs/cq-rehearsal.toml                # base 41700, test key, 7 days, 1,000 bots, chaos, adversary, 5,000 viewers
$S verify --run-id cq-rehearsal --herald-check && $S tamper --run-id cq-rehearsal && $S report --run-id cq-rehearsal
$S down --run-id cq-rehearsal
```

Pass:

- G1–G13 green with no pending row;
- three green nightlies, each with criteria 11–13;
- **the rehearsal meets every criterion of §13.4 (1–13)** except the real-round environment row (not exit-grade);
- budgets regenerated; release hash recorded.

If criterion 10 fails on the rehearsal while the simulator passes, CQ4-B and CQ4-C diagnose the bots against criterion 7's per-day comparison. Fixes go to bots or keeper, never to the thresholds. A rules change is an amendment that re-runs Gate CQ1's simulator lines.

**Gate CQ5 = the MC exit:** §13 in full on the final commit (MC release `.so`, real rounds), then the exit report.

---

## 13. Exit test plan

Everything runs on the **MC release SBPF v2 `.so`** built by `scripts/build-frontier.sh` (hash recorded by CQ4-A), except trace builds for heap reports.

### 13.1 E1 — SBF budgets at adversarial fill (G1)

M1 §13.1's fills, plus:

| Instruction | Adversarial fill |
|---|---|
| ResolveFromInputs | M1's 1,240 fills **with the keep as a 13th garrison**; plus 12 sites each with an active siege, all completing at an hour boundary (snapshot), the keep taken in the same bell with **six 30,000-troop capturing hosts on the tile** (v1.1: the donor alone pays; the next bell's clash must validate), on top of the worst Phase B fill |
| SkipQuiet | 24 bells, 12 active records (occupations) + a keep contest with an empty garrison, 4 hour boundaries; prefix commit at 288 record-bells |
| DeclareSiege | the full check path **pinned (v1.1, R-08): Frontier-28, day 0 (≈ 4,000 bells left), the owner's vigil with a pending CL-09 change, `end_bell − now` = 287 (the scan's worst case) and also ≥ 288 (the O(1) path)**, 48 entries on the Province with 6 on the tile (lead-host ranking), Frontier protection proof, a capture target with a slot reservation and escrow top-up; plus a kernel bound test of ≤ 287 `covers()` calls |
| SettleCapture | holding capture with 4 transit bonds refunded and the rent swap; Free City capture with init (v1.1: no raze) |
| SettleSiege | stake to the defender plus a slot release with the escrow refund |
| RetireHost | the victim's session key, a host with a long return path |
| FoldMarch | 7 present members, first-fold init, 6 hours in one call, one lost hour |
| FileOutpost | 3 sites in 3 provinces with full cohorts and the anchor Holding's stores |
| OpenProvince | the worst of ring 2..10 × 6 wedges with a keep and a Free City |
| SettleTransit | a returning host of a captured Holding with `prev_home` |
| Harvest, Build, Train | M1's fills + the Province read |
| every kind | `g01_loaded_limit_*` against the release `.so` |

### 13.2 E2/E3 — Pre-funding and forgery (G2, G3)

- **Pre-funding:** 21 creation paths (M1's 19, plus MarchState and the Free City capture Holding). The outpost Holding uses SettleTicket's fresh path and is tested on its order-2 branch.
- **Re-creation after close:** MarchState (season status); a captured Holding's address (the generation and `capture_flags` stop a re-creation; M1's rules otherwise).
- **Forgery:** one test per new keyed read (§5.9), including a forged member Province in FoldMarch, a captor Citizen of the right faction and the wrong tag, a `prev_home` of another citizen, a forged nearby Province, and a forged anchor Holding in FileOutpost.

### 13.3 E4 — Property tests (LiteSVM, prefix `p_cq_`)

| Id | Property |
|---|---|
| P1 | Siege equivalence: the program's progress = a native replay of `Siege::advance` over 1,000 random rosters and vigils (incl. CL-09 changes and the horn snapshot) |
| P2 | No last-look (v1.1 rewritten so it tests what it claims): (a) for random sets of DeclareSieges by several citizens of the holding faction landing in one bell, every permutation of their order gives the same record (only the lead host's owner succeeds; the others get `NotLead`); (b) for two capture completions of one citizen in one bell, every order and delay of the two SettleCaptures, including one held across the captor's outpost SettleTicket, gives the same slots, owners, credit and immunity; (c) FoldMarch's timing within the ring changes nothing |
| P3 | Capture lock: every Holding-writing instruction between completion and SettleCapture refuses `CapturePending` |
| P4 | Lag gate: holding the Province, the anchors, the MarchState or the victim's Holding past completion leaves the final state byte-identical (folds: no lost hour within 5 hours) |
| P5 | Keep equivalence: the program's keep = a native replay of `keep::advance` over 1,000 random rosters, incl. pauses, breaks, consolidation and the garrison handoff; skip ≡ resolve |
| P6 | Every record terminates: a random walk over every instruction reaches kind 0 or a Holding for every record using only permissionless calls |
| P7 | The captor cannot command the victim's hosts; RetireHost sends them to `prev_home` only |
| P8 | Bonds go to the victim's funder |
| P9 | The transits of a captured Holding settle (fails on M1's code: failing-first) |
| P10 | Immunity only when broken by the defender; a deserted siege grants none and burns the stake; immunity and Respite bar only the recorded faction; an occupier that walks away gives no Respite |
| P11 | (v1.1) RetireHost: during the season only the victim's wallet or session succeeds (others `NotLead`); for any bell at which a third party could call it, the outcome equals not calling it |
| P12 | (v1.1) Site-state invariants S1–S6 (§3.15) hold after every step of P6's random walk, which now includes ReleaseDormant, SettleTicket, FileOutpost, capture completion and SettleSiege |
| P13 | (v1.1) Every reachable keep and Free City garrison is ≤ `MAX_HOST_TROOPS` and `clash::validate` accepts every input the program builds (random walks with up to six 30,000-troop hosts on keep tiles) |
| G7 | Lag invariance (M1), now with the conquest step |
| G11 | Skip ≡ resolve, byte-identical over 4,736 B, with records and a keep contest |
| G13 | One test per (new or changed instruction, error code); `RELEASE_CHECK=1` |
| G14-CQ | 100 bots × 2 game days through the program, native `conquest_model` every bell; verifier PASS; a tampered CONQUEST digest → FAIL |

### 13.4 E5 — The 7-day accelerated real-round conquest season (Mode A)

```sh
scripts/cq-run-exit.sh --expect-so-sha256 <MC release build record> --adversary
#  = frontier-stack up --config frontier-node/configs/cq-exit.toml
#    (up --mode accel --beacon archive --scale 20 --days 7 --bots 1000 --conquest --run-id cq-exit
#        --base-port 41300 --chaos --adversary --viewers 5000 --viewer-window-hours 24; g0 1788998400)
frontier-node/target/release/frontier-stack verify --run-id cq-exit --herald-check
frontier-node/target/release/frontier-stack tamper --run-id cq-exit
frontier-node/target/release/frontier-stack report --run-id cq-exit
frontier-node/target/release/frontier-stack down --run-id cq-exit
```

**Environment (exit-grade):**

- the pinned MC release `.so` (deployed with its `--max-len`);
- `drand-replay` with the M1 archive of real quicknet rounds at **G0 1788998400**;
- the Season from `MC_LOCAL_7D` (Frontier-7);
- relay, keepers A and B (each ≥ 150 reveal payers, ≥ 32 delay payers, ≥ 4 funders, funded beneficiaries), the herald;
- **1,000 bots** with M1's 13 personas, the 19 conquest personas and the campaign layer;
- **the adversary schedule:** M1's §13.4 holds plus `contested-province`, `march-fold` and `capture-settle`; every hold must fire;
- **chaos:** `kill -9` a random component every 2–6 game hours, restart after 0–60 game seconds;
- 5,000 simulated viewers (4,000 polling, 1,000 WS subscribed to `control`) for 24 game hours;
- ports 41300–41399; 400-ms slots, 8 game seconds each;
- wall time ≈ 8.7 h plus pre-season.

**Pass criteria.** M1's 1–9 still pass, as written in M1 §13.4 (v1.13 with A1–A3), with these additions in bold:

1. The season reaches `end_bell` and EndSeason lands. Within 2 game hours after the end:
   - zero province-bells stuck;
   - zero transits unsettled or in state 1–2 older than `close + 2 bells`;
   - every ClashInputs closable after grace;
   - **every capture-due record settled, every lapsed siege's stake and reserved slot settled, every hour < `end_bell / 6` folded for every March; every province-bell resolved or skipped (no frozen province, R-01).**
2. Max CU per kind in play ≤ its §5.4 budget; the Reveal CU distribution reported, **and the ResolveFromInputs distribution for contested bells**.
3. Keeper latencies in slots at 20× as M1, **plus contested provinces: S → resolve p99 ≤ 8 slots** (no contested-province exclusion).
4. Liveness as M1 (no valid seal unrevealed outside above-cap hold windows; A2's `unrevealed_by_rule`).
5. M1's 13 personas as M1 v1.13.
6. Herald: file p99 ≤ 250 ms, ingest → WS p99 ≤ 2 s, error rate < 0.1% at 5,000 viewers for 24 game hours (A3), **with the `control` WS subscription in the load**.
7. Bots vs `frontier-sim --rules mc --policy campaign --bot-profile cq` per day: Departs, keep marches and captures, sieges declared, completed and failed, occupations, captures, lasting changes; within an order of magnitude. Reported, not gating. **v1.1 (R-26): computed by CQ3-B's report (M1 never computed it: "n.a." in every M1 run); the bot-activity gate of §8.8 is its gating cousin in the nightlies and the rehearsal.**
8. Bad seals as M1.
9. Tickets as M1, **outpost cohorts included**; `ticket_holder` never keeps a site it did not win.

**Criterion 10 — the faction map moved (gating).**

Every figure is computed from the herald's `PSFCT1` series with `control::lasting_changes` and `march_banner` (the verifier recomputes the series, V21). The same code is printed by `frontier-sim mapmove`.

*Population:*

- **P** = provinces of ring ≥ 2 outside every heartland, opened by bell 144 (the end of game day 1).
- **P₂** = those opened by bell 288 (v1.1's 10e population; reported only from v1.3).
- **P′** (v1.3, A-16) = every province of ring > `heartland_max_ring` (outside every heartland) that is **open at bell 287 or opens later**, up to `end_bell − 1`. Its reference bell is `r(p) = max(open bell of p, 287)`.

*Definitions:*

- **Lasting change:** province p has control f at bell b and g ≠ f at b − 1, both factions, and keeps f for bells b … b + 5 (or to `end_bell − 1`).
- **Game day d** covers bells `144(d − 1)` … `144d − 1`.

| # | Metric | Threshold (v1.1, R-25): **every row must reach its fixed floor**; `½ × p10` from `thresholds/mc-7d-1k.json` is reported beside it, not gated |
|---|---|---|
| 10a | lasting changes in the season | floor **45** (v1.3; v1.2: 60) |
| 10b | game days 2–7, each with ≥ 1 lasting change | **6 of 6** (fixed) |
| 10c | share of P with ≥ 2 distinct controllers during the season | floor **13%** (v1.3; v1.2: 15%) |
| 10d | March banner changes (faction to a different faction, through any contested interval) in the season | floor **6**, and ≥ 10% of Marches with ≥ 2 banners |
| 10e′ | (v1.3, A-16; replaces 10e) net movement: among the provinces of P′ whose control at `r(p)` and at `end_bell − 1` are both factions, the share whose control at `end_bell − 1` differs from that at `r(p)` | floor **6%**. v1.1's 10e (the same over P₂ from bell 287, floor 10%) is reported beside it, not gated |
| 10f | breadth: factions with ≥ 1 lasting gain and ≥ 1 lasting loss | **≥ 4 of 6** (fixed) |
| 10g | balance at `end_bell − 1`: the largest faction's share of controlled provinces / the smallest's | **≤ 30% / ≥ 8%** (fixed) |
| 10h | the holding contest was played: sieges declared / completed / failed (any cause); occupations; liberations; captures (holdings 2–3 and Free Cities); outposts founded | floors **20 / 10 / 3; 10; 1; 5; 10** (v1.3: occupations 3 → 10, on the bot row) |
| 10i | D9: first holdings that changed owner | **0** (V16) |

**The v1.3 floors (A-16, PO-1 (b); owner CQH1 (1)).** Every other row is unchanged. The 2 × rule (the thresholds file's p10 ≥ 2 × floor, §12) is kept for every map figure and every 10h count. Measured p10 below: the P1 package measurement (E1 planner + 10e′ + K2 + the symmetric keep tile, `--bot-profile cq`, seeds 2002–2011, `exp/cq-p1-combo` 60def25) [P1]; the re-derived thresholds file replaces them at the re-run Gate CQ1.

| # | v1.2 floor | v1.3 floor | p10 [P1] (p10 / floor) | Why |
|---|---|---|---|---|
| 10a lasting changes | 60 | **45** | 98.4 (2.19×; 2.08–2.17× on the other gate sets) | at 60 the thresholds p10 (92.8 in Wave 1, 93.8 with E1, 98.4 with E1 and the symmetric keep) stays below 2 × 60 = 120; the §3.12 levers that reach 2× (all three together, p10 121.4 on the gate seeds) are player-visible rule changes, and `keep_consolidate_bells` 144 alone failed on seeds 6101–6105 [C]. 45 keeps the 2 × rule with margin |
| 10c ≥ 2 controllers | 15% | **13%** | 0.289 (2.22×; 2.13–2.22×) | p10 0.289 < 0.30 = 2 × 15%. 14% gave only 1.98× on seeds 4002–4011 [C], so 13% |
| 10e net movement | 10% of P₂ | **10e′ ≥ 6% of P′** | 0.150 (2.5×; 2.37–2.63×) | 10e counted only P₂ (rings 4–7); the planner's contest follows the ring openings outward, so 80–85% of keep changes after bell 287 happen in rings 8–12, outside P₂ by definition (`integ-CQ1-NOTES.md` §4.7). With the E1 planner 10e's p10 stayed at 0.074 against the 0.20 needed [C], and the old floors failed 10e on 10 of 20 new seeds [P1]. 10e′ counts every province outside the heartlands open at bell 287 or later, from the later of its opening and bell 287 |
| 10h occupations | 3 | **10** (bot row) | 39.5 (3.95×; ≥ 3.4× on every set) | the E1 planner occupies first holdings: p10 36.8 occupations and 25 liberations on the thresholds seeds, 37.4 / 22.2 and 37.8 / 24.4 on two new sets [C]. 10 still keeps ≥ 3.4× |
| 10h liberations | 1 | 1 (unchanged) | 25.9 | — |

With these floors the package passes the cq gate on seeds 1102–1106, 10002–10021, 13002–13021 and 6102–6106 and the `m1` profile 20 of 20, and both negative controls fail on every set [P1]. Cost: Departs per bot-day 0.158 → 0.177 [C] (0.182 with the whole package, 0.166–0.182 on fresh sets, A-29). **v1.3 (A-29):** the re-run figures of `integ-CQ1-NOTES.md` §10–§11 supersede the [P1] columns above; the p10 / floor ranges over the gate sets and two fresh 20-seed sets are 10a 2.05–2.21×, 10c 2.05–2.44×, 10e′ 2.17–2.57×, occupations 3.40–3.95× (every value ≥ 2×; 10c's thinnest margin is p10 0.267 on 18002–18021 against the 0.26 that 2× needs). The `mc-weightmap` control is rejected by 10a, 10b and 10d, not by 10e′ or 10c (§8.7 item 4). **Not gated and still below the floors:** the human-mix campaign row (5% simulated bots) fails occupations, liberations and 10e′ (OD-14: humans who only follow a plan do not move the map enough on their own) [P1].

*Negative controls* (the decider's tests, CQ3-B; they MUST FAIL criterion 10):

- a copy of the M1 exit season's overview series converted to a control series by wedge, which is the static map the owner saw;
- a synthetic series in which every change reverts within 5 bells (flicker);
- a series that moves only from heartland provinces (outside P).

*Reference [sim, balance lab, `out/cand.md`, g100/sh288, 8 seeds]:*

| Population, 1k agents × 7 days | province changes a day | provinces ever changed | March changes a day | days without a March change | largest faction at the end |
|---|---|---|---|---|---|
| human mix | 27.8 | 36% | 8.2 | 22% | 18.0% (worst seed 18.6%) |
| 99% simulated bots (`Arch::Bot`) | 42.6 | 47% | 10.1 | 3% | 18.0% (19.4%) |

**v1.1 (R-11, R-25):** the bot row assumes bots that play 24 sessions a day with a keep roll in each, one to two orders of magnitude more active than M1's stack bots (≈ 0.24 Departs per bot-day). The human-mix row is the conservative reference, and it is already close to the CI gate (22% of days without a March change against a 30% limit). The floors sit about 2× below the thresholds file's p10, not "4–6× below the simulator", and the p10 now comes from `--bot-profile cq` (the stack's real cadence). **v1.3:** the floors above are partly fitted on the same seeds that measure them (OWNER-OPTIONS-W1, open risks), which is why the 2 × rule stays and the re-run uses the re-derived file. A pass means the stack's bots play the contest at the cadence the simulator assumed; the bot-activity gate (§8.8) checks that cadence directly.

**Criterion 11 — conquest correctness (gating):** `verify --herald-check` PASS, including V14–V22, with `HeraldControlMismatch` = 0 and `DoubleCaptureStranded` reported.

**Criterion 12 — horn and settle latency (gating):**

| Measure | Target |
|---|---|
| SIEGE_DECLARED and KEEP_CONTEST → WS `alert` | p99 ≤ 2 s |
| capture-due → SettleCapture landed | p99 ≤ 12 slots, **excluding captures whose accounts were inside an adversary hold window** (v1.1, R-24; held cases reported separately with their delay) |
| FoldMarch lag | p99 ≤ **5 game hours** (v1.1, R-23: the keeper's idle cadence is 4 h, so 2 h could not pass), and **zero lost hours outside the `march-fold` hold window** (the real gate) |
| contested resolves (criterion 3's rule) | as criterion 3, **excluding the `contested-province` hold window**, reported separately |

**Criterion 13 — conquest personas (gating):** every conquest persona observed or exercised with its expected outcome (as criterion 5's v1.13 rule). **v1.1 (R-24), honest refusals by ratio:** honest DeclareSiege and FileOutpost refusals by rule are **≤ 2% of honest attempts**, counting only refusals that the bot's own `may_besiege` / lead-host / `may_found_outpost` check on the state it held at send time should have caught. Designed races never count: `NotResident` within the keeper's lag, `NotLead` across a bell boundary, `Immune` / `TooLate` / `SiegeBusy` drift between the planning epoch and the send, and outpost share, cohort or land-gate drift. (M1 failed G14 and `inproc_day` on exactly such a zero-tolerance rule.)

**Report additions:**

- `mapmove.json` and `mapmove.svg`;
- per-faction gains and losses;
- the 10 most contested provinces;
- resolves per contested province-day;
- refused declarations per (persona, code), and the designed-race refusals per code;
- bot activity per bot-day against the `--bot-profile cq` rates;
- the keeper's extra cost against the M1 exit (§8.2's estimate checked).

### 13.5 E6 — Verifier

`frontier-verify` over the exit season's RPC and archive:

- **PASS** in < 10 min on 8 threads;
- the tamper suite on a copy of the run: **every required class FAILS** with its code: M1's 23 (T1–T22, T24) **and T25–T48 (24)**, so **47 required**; the extras (T1b, T6b, T23, T23b, H1, H1b, V9a) are judged too;
- each `mutate-<check>` build lets its own tampers PASS;
- the honest-but-adverse fixtures PASS.

### 13.6 E7 — Web

- `(cd permutation-gateway && npm test)`: every `web-frontier-*` test incl. `-cq-*`, v9 web tests unchanged, `web-lang` completeness, `web-sdk` freshness, the `web-frontier-wasm` hash.
- `scripts/cq-ownership-check.sh` green.
- The spectator page on the exit stack shows the control fill moving **in vector mode (`?art=0`)**. This is checked by script, with no design judgment: at a bell where `PSFCT1` flags 1, the rendered province's `mapFaction` and the fill colour `provinceFill` returns both change to the new holder (v1.1, R-17: v1.0 checked only the state slice). Art mode (the default) is checked the same way **only after the design chat ships the `sprites.mjs` switch**; until then the demo's moving map is vector mode and `mapmove.svg`, and the exit notes say so.
- The design chat's screenshot matrix is theirs, not an MC gate.

### 13.7 E8 — Measurements owed

- The ResolveFromInputs worst and in-play distribution with the keep;
- the extra keeper transactions per contested province-day and per season (§8.2);
- the fold lag distribution;
- the PSFCT1 size per bell;
- the release `.so` size and `--max-len`.

These go to DESIGN rev 3.2 (CQ5-C) and to the M2 capacity model.

### 13.8 After the exit

Only with the owner's explicit approval: a private devnet conquest playtest (50–200 people, no money, `MC_SEASON_28` or Frontier-7). Every devnet step and every push needs its own approval.

---

## 14. Estimate (honest)

| Wave | Units | Unit engineer-weeks [estimate] | Calendar, human team (6 + integrator) | Main uncertainty |
|---|---|---|---|---|
| CQ1 rules, sim, ABI, formats | 4 | 8.7 (A 2.8, B 3.2, C 1.7, D 1.0) | 1.5 wk + overnight | the K-01 package re-measured with the v1.1 rules and a real-cadence bot profile; a failed `mapmove-gate` forces a tuning amendment (+1–3 days) |
| CQ2 program, keeper, herald, bots | 6 | 14.8 (A 2.6, B 2.1, C 3.3, D 2.3, E 2.0, F 2.5) | 2 wk | the RFI margin (est. 284k of 290k); the `prev_gen` transit path; slots and reservations |
| CQ3 verifier, stack, relay, web, itest | 5 | 10.0 (A 3.2, B 2.3, C 1.0, D 2.0, E 1.5) | 1.5 wk | the first in-process conquest day |
| CQ4 hardening and the rehearsal | 5 | 6.5 (A 2.0, B 1.5, C 1.5, D 1.0, E 0.5) | 1.5 wk | **whether the stack's bots move the map as the simulator's do** |
| CQ5 exit | 3 | 2.5 | 1 wk | re-runs after late fixes (≈ 9 h each) |
| Integrator (5 windows, manifests, gates, staging, regeneration) | 1 | 3.5 | throughout | gate wall time |
| **Total** | 23 + integrator | **≈ 46** | **≈ 8 weeks nominal; 50% by 8.5, 80% by 10.5** | |

v1.1 delta (+3.5 ew): slots and reservations (+0.6), lead host (+0.2), capture credit (+0.3), faction-scoped immunity and Respite (+0.2), V22 and ten tampers (+0.7), version-dispatching readers (+0.6), the extra simulator measurements (+0.7), staging and regeneration (+0.5), web self-feed and hash table (+0.2); minus the raze path and released Free Cities (−0.5).

**At the pace M1 actually ran:**

- M1's 62.5-engineer-week plan ran from the contract (2026-09-27 18:27) to the close (2026-10-01) in about **3.5 days** with parallel agents [measured: `git log`].
- MC is ≈ 68% of that size, plus the same fixed wall times:
  - each 7-day accelerated season ≈ 8.7 h; plan one rehearsal and two exit attempts;
  - overnight doctrine runs;
  - owner-decision latency.
- **Estimate with agents: ≈ 5–8 calendar days; 50% by ≈ 6.5 days, 80% by ≈ 9.5 days** [estimate].
- **The largest risk:** criterion 10 passes in the simulator and fails on the stack. That would be a bot-behaviour gap, as M1's 0.24 Departs per bot per day showed. v1.1 attacks it three ways: thresholds from a simulator profile at the stack bots' real cadence, a bot-activity gate in every nightly, and criterion 7's per-day comparison built for diagnosis. A failure still costs one diagnosis loop of 1–3 days.

**Gate wall time:**

| Gate | Time |
|---|---|
| CQ1 | ≈ 3 h + two overnight lines |
| CQ2 | ≈ 4 h |
| CQ3 | ≈ 5 h (incl. mutate builds and the smoke) |
| CQ4 | three nights + ≈ 9 h rehearsal |
| CQ5 | ≈ 9 h per exit attempt |

**What would cut time, in this order:**

| Cut | Saving | Note |
|---|---|---|
| RetireHost (state the harsh rule instead: the victim's hosts of a captured holding are lost) | −1.0 ew | |
| genesis Free Cities (`free_city_min_ring = 0`; captures then come only from released Free Cities and outposts) | −0.5 ew | needs a CQ1 re-measure |
| the `PSFOV2` overview (control layer only) | −0.5 ew | |
| Herald's Call | −0.3 ew | |

**What must not be cut:** the keep, criterion 10 and its negative controls, the verifier's conquest checks and tampers, the lag and capture-lock properties, P9.

---

## 15. Owner decisions (working defaults in force until decided)

| # | Question | Working default (implementers build to it) | Blocks |
|---|---|---|---|
| OD-1 | **The faction map is coloured by keeps** (one fort per province, held by a faction, owned by no wallet, taken by holding its hex 12 h), instead of by holdings | yes (K-01) | CQ1-A |
| OD-2 | D9: the first holding is never taken (occupied at most) | keep (K-02) | CQ1-A |
| OD-3 | Keeps give the map only: no Dominion, goods or bonus. Dominion stays DESIGN §5.6 from holdings, game points, unofficial | yes (K-03); revisit with a doctrine re-tune | CQ1-A, CQ2-C |
| OD-4 | Holdings 2–3 by outpost tickets at the front (faction < 50% of the province), sealed Settler marches in M3 | yes (K-07) | CQ1-A, CQ2-A |
| OD-5 | Genesis Free Cities: one neutral town per province from ring 4; released dormant homes become plain free sites as in M1, not Free Cities (v1.1) | yes (K-08) | CQ1-A |
| OD-6 | Occupation: Dominion points only (the map colour does not change); 12 h (7-day) / 48 h (28-day) at most; then equal Respite **against the occupier's faction only, and only after expiry or the owner's own liberation** (v1.1); no tribute; no laurels in MC | yes (K-09, K-12, K-16) | CQ1-A |
| OD-7 | Heartlands (rings 2–3 of the own wedge): no sieges and no keep contests until M3; all factions in Rivalry | yes (K-18; `heartland_max_ring` can drop to 2) | CQ1-A |
| OD-8 | Frontier-7 timers for the exit and the demo (24-h shield, **3 days dormant, no release within the 7-day season** (v1.1, R-14; v1.0 had 30 h / 60 h), 36 h Frontier protection) | yes (K-17) | CQ1-C |
| OD-9 | Siege stake 500 Gold; immunity only when the defender broke the siege, **against the besieging faction only** (v1.1); ≤ 2 sieges a day per citizen; **only the hex's largest host may sound the horn** (v1.1, K-24) | yes (K-05, K-06, K-20, K-24) | CQ1-A |
| OD-10 | A captured holding loses its garrison and trained troops; the victim's hosts keep fighting until **the victim** sends them home (v1.1, K-27); a capture lands in a slot reserved at the horn, so there is no raze (K-25); a quick recapture (inside 1 day / 2 days) earns no points and moves no stores (K-26); the refugee kit waits for M2 | yes | CQ2-C |
| OD-11 | Criterion 10 ("the map moved") gates the exit, with §13.4's floors | yes | CQ3-B |
| OD-12 | The Province account grows to 4,736 B (+0.00325 SOL refundable per province; +40.6 SOL float at full map) | yes (K-22) | CQ1-C |
| OD-13 | The replay page (`frontier/demo-replay`) data for the English demo: hand-off only, or an add-on unit in wave 4 | hand-off only | none |
| OD-14 | (v1.1, R-10) **Should keeps score?** Humans have no built-in reason to take keeps yet. Option: March-banner hours at a small Dominion weight (`bannerdom`), measured through the doctrine gate in CQ1 | no (display-only recognition: per-player keep standings and titles); revisit with CQ1's numbers | none (CQ1-B measures either way) |
| OD-15 | (v1.1, R-12) Should the bots use a held keep as a forward base (the chain already allows it)? | no, until CQ1-B's `--forward` rows show no snowball | CQ2-F |
| OD-16 | (v1.1, R-13) If a coordinated (campaign) faction ends above 22% of provinces against lone factions in CQ1, what then: accept, or add a limit (e.g. the arrival cap per faction per province-bell lowered at fronts)? | stop and ask before Wave 2 | Wave 2 |

**v1.3 (A-24):** the owner settled the Gate CQ1 items PO-1…PO-8 (DECISIONS CQ-G, CQ-H; OWNER-OPTIONS-W1); §19 lists what each changed. OD-1…OD-16 are unchanged and remain working defaults. On OD-16: the coordination check still passes (10/10), and size, not coordination, is what lifts a faction above 22% at 7 days; the owner chose no rules change for it (PO-4), so the size stress is gated and reported as §12 states. On OD-14: the human-mix campaign row still does not reach the 7-day floors (§13.4), which keeps OD-14 open.

Every OD here is a game rule visible to players, except OD-12 (cost) and OD-13 (scope). The join-page text (CQ4-E) states OD-2, OD-6, OD-7, OD-8 (how a home can still be lost: dormancy release in long seasons), OD-9 and OD-10 in plain words.

---

## 16. Amendments, sources and links

**Amendments:**

- Only the integrator changes this file. Each change bumps the version line, lists the sections changed and is copied into `DECISIONS.md` part CQ if it resolves a conflict.
- Layout, tag, error-code and log-kind changes after Gate CQ1 require an amendment and regenerated vectors in the same merge.
- An outcome-changing kernel change follows §3.13.

**This contract:**

- `scratchpad/frontier/conquest/CONQUEST-CONTRACT.md`;
- committed by CQ1-D as `docs/frontier/conquest/CONQUEST-CONTRACT.md`;
- the owner's summary: `scratchpad/frontier/conquest/SUMMARY.ja.md`.

**Area designs (informative):** `scratchpad/frontier/conquest/design/{rules,program,offchain,sim-balance,game-design}.md`.

**Labs:**

- `scratchpad/frontier/conquest/lab/simbal/out/{cand,main,sens,snowball,doct_R,doct_Rdom,criterion_R}.md` (the keep model);
- `lab/rules-mapmove/out/*` (holding-weight control, Free Cities, outposts);
- `lab/offchain-mapmove/out/*.md` (field control, base rules);
- `lab/program-conquest/results.txt` (CU).

**Repo (read-only during planning), at `CQ0` = `d11d058`:**

- `docs/frontier/DESIGN.md` (rev 3.1: §3, §4, §5.4–§5.6, §6, §6.6, §8);
- `docs/frontier/m1/M1-CONTRACT.md` (v1.13);
- `docs/frontier/m1/M1-EXIT-NOTES.md`;
- `docs/frontier/DECISIONS.md`;
- the kernels in `permutation-rules/src/frontier/`;
- the program in `permutation-frontier/src/proc/`;
- `frontier-node/configs/m1-exit.toml`.

---

## 17. Revision notes (v1.0 → v1.1, 2026-10-01)

Each review issue was checked against the repo at `CQ0` (`d11d058`), the `frontier/ui-shell` branch and the labs. Verdicts: **accepted** (the issue is real and the contract changed), **accepted, worse than stated** (real, and the check found more), **partly rebutted** (part of the claim is false; the evidence is given). Nothing in the repo was changed.

| # | Severity | Issue | Verdict and evidence | What changed |
|---|---|---|---|---|
| R-01 | blocker | A keep garrison above 30,000 troops freezes a province | **Accepted.** `clash::validate` refuses any garrison above `MAX_HOST_TROOPS` (`clash.rs` 878, `host.rs` 27: 30,000 troops); `HEX_HOST_CAP` = 6 (`host.rs` 38), so v1.0's Σ-of-every-host rule could reach 90,000 and fail every later resolve of the province (and with it DeclareSiege, the hour snapshots, FoldMarch and the herald's PSFCT1 completeness). The simulator takes 50% of a single host and sends it home (`lab/simbal/frontier-sim/src/sim.rs` 3811–3830), so it never passes 15,000. | K-19 and §3.2 step 5 now follow the simulator exactly (one donor, 50%, the donor returns home, a remainder below `MIN_HOST_TROOPS` joins the keep); the cap is asserted by `keep::open/garrison/advance`; CreateSeason bounds the guards; `cq_keep_states_validate`, P13, a six-30,000-host G1 fill and T45; criterion 1 adds "no frozen province". Because the rule now equals the measured one, the K-19 numbers stand. |
| R-02 | major | RetireHost lets anyone time a victim's defenders away | **Accepted.** v1.0's N-class call took effect after the current bell's clash at any bell the caller chose, so it picked outcomes. | K-27: only the victim (wallet or session) may retire during the season; anyone after `end_bell`; a never-retired host keeps fighting. Class P during the season, `NotLead` for others, P11, T42, persona `retire_foreign`; the keeper no longer retires hosts during the season. |
| R-03 | major | DeclareSiege is a first-come race | **Accepted.** Under Rivalry only one faction holds a hex after the clash, so the race is among citizens of that faction, and the first transaction took the capture rights. | K-24, the lead-host rule: only the owner of the hex's largest non-civilian host may declare (`NotLead`, 78). Rosters change only at a bell's settle, so exactly one wallet qualifies at any time. P2 rewritten to test permutations; T46; persona `lead_racer`. |
| R-04 | major | Capture or raze depends on settle timing and order | **Accepted, worse than stated.** Besides the raze flip, v1.0 set `order := holdings_n + 1` at the settle, and order sets the Dominion weight (`laurel::order_quarters`: 4 / 2 / 1 quarters), so settle order also chose the weight; immunity counted from the settle. | K-25: slots 1–3, the lowest free slot reserved at the horn with one `rent(1,280)` escrowed per reservation, counted by FileOutpost, released by SettleSiege on failure or lapse; a capture always lands in its reserved slot; **raze removed**; immunity counted from the completion bell. P2(b), the two-completions fixture, the `capture-settle` hold now spans an outpost SettleTicket. |
| R-05 | major | Respite and SiegeBusy farming by a friendly faction or an alt | **Accepted, worse than stated.** K-06 also let an alt besiege and the owner's own host "break" it for 36 bells of immunity against everyone plus the stake. | Respite only on expiry or the owner's own liberation; immunity and Respite bar **only the recorded faction** (`barred_faction`); post-capture immunity stays global (it needs a completed siege). An alt's siege or occupation still holds the site's single record, but any other faction can end it by taking the hex and declare at once. P10 extended, T44, persona `respite_farmer`. |
| R-06 | major | Sybil capture ping-pong farms Dominion | **Accepted.** v1.0 §1's reason for deferring pair rules ("Dominion does not read them") was wrong: each capture adds 36 control-bells. | K-26: a capture credits `captures_by` (Dominion, standings) and keeps the stores only if the victim held the holding ≥ `capture_credit_min_bells` (144 / 288), from a new `held_since_hour` in the site mirror. The cross-season wallet-pair rules stay in M2; §1 corrected. T47, persona `pingpong_pair`. Released homes no longer become capturable Free Cities (R-07), which also removes the alt-dormancy loot path. |
| R-07 | major | A site's state can change under a live record | **Accepted.** (a) Free City expiry under a siege; (b) ReleaseDormant on a besieged or occupied home; (c) raze leaving the Holding behind a free site; (d) kind-0 bits surviving an owner change. | (a) removed: released homes become plain free sites (M1), genesis Free Cities never expire. (b) ReleaseDormant refuses while a record is live or owes anything, and zeroes the record. (c) removed with raze. (d) `owed_gen` on stakes, record resets on every owner change. New §3.15 (S1–S7), P12, V22's `SiteStateBroken`. |
| R-08 | major | DeclareSiege's 30k CU has no basis for the vigil arithmetic | **Accepted.** `bells_outside_vigil` (`siege.rs` 355–405) does up to 144 + 143 `covers()` calls per segment, and a 3-entry schedule gives up to ~10 segments; `advance_quiet` binary-searches over it (`siege.rs` 508–520); the lab's 6,664 CU did not record its horizon or vigil. | `can_complete_before` is O(1) when ≥ 288 bells remain (a pinned kernel bound) and otherwise a forward scan of ≤ 287 calls; `earliest_completion_bell` leaves the chain (herald and WASM compute the ETA; SIEGE_DECLARED carries the lead host id instead). G1's DeclareSiege fill is pinned (Frontier-28 day 0, a pending change, both paths); a fallback to closed-form arithmetic if G1 still exceeds 30,000. |
| R-09 | major | Verifier gaps | **Accepted, all six.** (6) confirmed: the field step keeps one hostile-free set (`clash.rs` 1466–1471), so a two-faction hold cannot happen under Rivalry. | V22 (outposts, Free Cities, keep placement, S1–S6); capture lock, stake routing, credit and RetireHost legality in V16, V17 and V19; V21 covers sieges, standings, players and call files; T39–T48 (47 required classes); keep pause marked M3-only (code 10 and flags bit 1 reserved); the fixture replaced. |
| R-10 | blocker | Real players have no reason to take keeps | **Partly rebutted, mostly accepted.** True: a keep pays nothing, and the simulator's keep attacks are a per-session dice roll (`sim.rs` 1536–1539) with a value/defence choice of target but no value test of attacking at all. Partly false that movement "measures obedience" only: halving keep interest (`kaggr` 0.5, `out/k1_1k28.md`) moved March changes 3.0 → 2.9 a day and provinces ever changed 42% → 38%. A Dominion payoff is not adopted by default because keep Dominion broke the doctrine band (1 of 6, `doct_Rdom.md`). | Display-only recognition (per-player keep standings, `players.json`, Chronicle titles); `keep_aggr` 0.25 / 0.5 / 1.0 rows in CQ1; the `bannerdom` variant through the doctrine gate (OD-14); the plain statement in §0, §3.2 and the summary. Severity kept as a known product risk, not a build blocker. |
| R-11 | major | The 1k-bot reference assumes far more activity than the stack bots showed | **Accepted.** `Arch::Bot` = 24 sessions a day, aggression 0.5 (`model.rs` 139–148); M1's stack bots made ≈ 0.24 Departs per bot-day (M1-EXIT-NOTES). | `--bot-profile cq` (the planner's cadence) and `m1` (0.24) in CQ1; thresholds derived from `cq`; a stack-side bot-activity gate in the nightlies and the rehearsal; the summary uses the human-mix row (≈ 28 provinces and ≈ 8 March changes a day). |
| R-12 | major | Borders move but the balance of power never does | **Partly rebutted.** Confirmed by the data: leader 16.5–18%, 38–55% re-taken within 3 days, 76% of provinces never change at 10k/28d, 0.0% "vs 7 d before" in every 7-day row, a guild gains nothing. That compression is the intended no-snowball property, not a defect. **False:** "captured keeps cannot be used as a march base": M1's Depart looks the host up in the Province the call names (`permutation-frontier/src/proc/host.rs` Depart step 3; M1-CONTRACT §5.11 step 1, "province = the host's"), so a host on a taken keep can march on. Only the simulator lacks it. | Expectations stated plainly (§0, summary); a 7-day net-movement metric in CQ1 for criterion 10e; `--forward` measured; OD-15 decides whether bots use forward staging. |
| R-13 | major | Snowball resistance measured without coordination | **Accepted.** `sim-balance.md` §6.1 says so itself. | CQ1 runs the 3:1 size stress under `campaign` and a one-campaign-faction run; a stop rule at 22% (OD-16); the summary caveat. |
| R-14 | major | The summary says the first holding is never lost | **Accepted, worse than stated.** v1.0's Frontier-7 dormancy (30 h / 60 h) was harsher than M1's own 7-day preset (`frontier-abi/src/presets.rs` 391–392: 5 days / 10 days), and a released home became capturable loot. | Frontier-7: dormant after 3 days, release after 7 days (never within the season); released homes become plain free sites in both presets; the summary states the one exception (Frontier-28, 10 days without action). The casual-profile home-loss count is reported by CQ1-B. |
| R-15 | major | Two different "controls" per March | **Accepted.** | The Dominion controller is renamed *Dominion lead*, is never a map colour (PSFCT1 fields renamed `points_lead`), and the hand-off says so; the summary says "occupation moves only points; map colour and point ranking can disagree". |
| R-16 | blocker | Gates CQ1 and CQ2 cannot go green | **Accepted, worse than stated.** Confirmed: fclient's twin tests (`frontier-node/crates/fclient/src/abi.rs` 1113, 1141; `PROVINCE = 4_096` at 238). Also: `MAX_GARRISONS` feeds `ruleset_hash_input` (`permutation-rules/src/frontier/mod.rs` 73), the camp rule in `frontier-abi/src/clash_model.rs` 666 and 1157, and `layout/province.rs` 50 asserts it equals `SITES_N`, so v1.0's 12 → 13 would have changed M1's hash and camp outcomes. Correction: `permutation-frontier/src/proc/clash.rs` names it only in a comment. | Staged ABI (§5.1): Wave 1 additive (v2 under new names, `MAX_GARRISONS` stays 12, `MAX_GARRISONS_WITH_KEEP`, `is_heartland_in`); CQ1-A owns every `permutation-rules/tests/frontier_*.rs`; the integrator regenerates generated outputs in the same merge; Wave 2 switches the node crates (CQ2-D owns the twin tests); `codex/frontier` is not fast-forwarded until the exit. |
| R-17 | major | The live map will not visibly move | **Accepted.** `layers.mjs` 73–76 and `sprites.mjs` 203–206 colour from `majorityOwner`; art is on by default (`app.mjs` 31); `fmap.mjs` calls `paintProvince` and `paintStrategic`. | `fcontrol.mapFaction`; `layers.mjs` fill and sigil switched (vector path); an explicit request to the design chat for `sprites.mjs`; E7 checks the rendered faction in vector mode, and art mode only after the design chat ships; the demo's moving map until then is `?art=0` and `mapmove.svg`. |
| R-18 | major | `inproc_cq_day` cannot show its events under Frontier-7 | **Accepted.** | `MC_TEST` preset (§3.12); `inproc_cq_day`, G14-CQ, the nightlies and the smoke run on it with pinned events. |
| R-19 | major | The design chat's footprint is larger than §4.5 lists | **Accepted, worse than stated.** Eight `ui-shell` commits after `CQ0` (`d4a3448`…`246b1fd`) also touch `controller.mjs`, `fstate.mjs`, `fui.mjs`, `onboarding.mjs`, `screens/*` and `web-frontier-march.test.mjs`, besides the herald and gateway files named. | §4.5 extended; MC stops editing `controller.mjs` / `fstate.mjs` (new `fcqstate.mjs`); herald hooks only; ownership check by first-parent history from each branch's fork point, ignoring merged `codex/frontier` commits. |
| R-20 | major | The ruleset pin breaks the design chat's live preview | **Accepted.** `fchainio.mjs` 36–39 `setPin` and `app.mjs` 286 `seasonKernel`. | `RULESET_HASHES {m1, mc}`; spectate accepts both; the v2 WASM carries both rule sets and reports the pinned season's hash; `codex/frontier` keeps v1 until the exit; a fixture herald on 41900. |
| R-21 | major | Shared models frozen in Wave 1, first used in Wave 2 | **Accepted.** | `clash_model` v2 in CQ1-C's brief; `frontier-abi/src/{conquest_model,clash_model}.rs` owned by CQ2-B in Wave 2 and CQ3-E in Wave 3 (layout frozen; vectors in the same merge). |
| R-22 | major | The verifier's M1 fixtures are v1 | **Accepted.** `frontier-node/fixtures/verify/` is 15 MB of v1 recordings used by `tests/{fixtures,camp_clear,tamper}.rs`. | Version-dispatching readers in fclient, herald and verifier; the M1 fixtures stay as v1 regression inputs, never re-recorded (§5.1, CQ3-A). |
| R-23 | major | FoldMarch lag p99 ≤ 2 h conflicts with 4-hour idle skips | **Accepted.** | Target ≤ 5 game hours, zero lost hours as the real gate, plus fold-driven skips (≤ +33% idle skips). |
| R-24 | major | Latency and persona criteria fail on designed holds and races | **Accepted** (two review issues: SettleCapture p99 vs the `capture-settle` hold; criterion 13's zero tolerance). | Hold windows excluded from every latency criterion and reported apart; criterion 13 becomes ≤ 2% of honest attempts, counting only refusals the bot's own send-time check should have caught, with designed race codes listed. |
| R-25 | major | Exit thresholds "4–6× below the simulator" | **Accepted.** `max(floor, ½ × p10)` sits ≈ 2× below the simulator. | Gate on the fixed floors, report `½ × p10`; the reference table shows the human-mix and bot rows; p10 from `--bot-profile cq`. |
| R-26 | major | No diagnosis tool; 10e without evidence | **Accepted.** Criterion 7 was "n.a." in every M1 run (M1-EXIT-NOTES E5). | Criterion 7's per-day comparison in CQ3-B's brief and the report; 10e measured by CQ1-B (R-12) before the floors freeze. |

**Net effect on scope:** raze and released Free Cities leave MC; slots, the lead host, faction-scoped immunity, capture credit and the victim-only RetireHost enter. ABI numbers: errors 62–78, tamper classes T25–T48, checks V14–V22, properties P1–P13. Estimate ≈ 46 engineer-weeks (from 42.5). New owner decisions OD-14…OD-16; OD-5, OD-6, OD-8, OD-9 and OD-10 reworded.

---

## 18. Amendments v1.1 → v1.2 (integrator, after the Gate CQ1 review, 2026-10-01)

The integrator's amendments of §16 from the review of Wave 1 (`integ-CQ1-NOTES.md` §7). None changes a rule, a floor, a preset, an owner default or a layout; the open owner items stay open (`integ-CQ1-NOTES.md` §6, PO-1…PO-8).

| # | Sections | Amendment | Why |
|---|---|---|---|
| A-1 | §12 preamble | `CQ0 = 39ff369`, the commit that carries this contract, the owner summary and the area designs on `codex/frontier` (`d11d058` was the planning base, its grandparent) | the gate runs from the committed contract |
| A-2 | §4.5 | the ownership check walks every parent (a helper branch merged into a unit branch no longer escapes), exempts what merges of `codex/frontier` and `frontier/cq-integ` bring in, requires each hook marker alone on its line (`// MC hook …` / `// MC hook end`, the end marker CQ1-D chose), treats an unclosed block as a violation, and reports the design chat's footprint beyond §4.5's list instead of enforcing it | the review found a merge bypass, an inline-marker bypass, and a footprint rule that would fail Gate CQ3 on CQ3-D's own `en-frontier.mjs` (§11, §9.1) |
| A-3 | §8.4 | **CF-1…CF-8 of `CQ1-D-NOTES.md` §3 are ratified as written** and normative with `herald/src/cqfmt.rs` and `frontier-node/fixtures/cq/formats/` (one producer, one freshness test). In particular **`PSFSD1`'s 32-B faction record ends in 6 reserved bytes** (offset 26..32: the listed fields end at byte 26, so the tail is 6 reserved bytes, not the `u32` §8.4 wrote, which would sum to 30 B) | CF-5 fixes an arithmetic slip; the others fill choices §8.4 left open; CQ2-E builds on them |
| A-4 | §11 (CQ2-E) | CQ2-E extends `cqfmt.rs` additively with the JSON shapes §8.4 does not pin, with vectors | CQ1-D's request D-5: the unpinned files had no owner |
| A-5 | §5.2.1, §5.5 | **An occupation record (kind 2) uses flags bit 2**: the siege's stake is owed to `src` from the completion bell (SettleSiege may pay it while the occupation runs, `SIEGE_SETTLED` reason 1; an unpaid bit carries into the kind-0 record when the occupation ends; ReleaseDormant's S3 refusal covers it). SettleSiege "applies when a stake is owed" includes kind 2 | §3.5 is silent; CQ1-C's D-9 owed it only at the end, so an occupation running at `end_bell` never returned its stake; the simulator returns it at completion. Implemented in `conquest_model` (integ-W1) |
| A-6 | §8.6, §8.7 item 7, §8.8 | The campaign planner checks `siege::can_complete_before` **at plan time** (from the muster or arrival bell), so an honest planned strike is not refused `TooLate` at the horn; CQ2-F ports it with D-6/D-7. `mapmove --check` also compares the p50 of the per-bot-day rates §8.8 takes as reference, and each thresholds file's `note` states its bot profile's cadence (`cq`: military decisions per hourly epoch, economy, defence and outposts at M1's session cadence) | the simulator refused 9–22 planned strikes a season `TooLate`, which criterion 13 would count against honest bots; the reference rates were not drift-checked |
| A-7 | §8.7 item 1 | The simulator calls `may_besiege_v3`, `keep::keep_tile`, `holding::capture_effects` (walls), `may_found_outpost` and `lowest_free_slot` itself (no mirrors). The Herald's Call stays the simulator's own tie-breaker (CQ1-B D-5): `control::herald_call` needs a day seed the simulator does not model | a mirror had already diverged (Frontier protection at `founded − genesis = after`) |

Not amended, for the owner: §3.10's "final holding" against `conquest_model`'s provisional holdings (PO-7), and every gate failure of Gate CQ1 (PO-1…PO-4).

---

## 19. Amendments v1.2 → v1.3 (owner package, 2026-10-02)

The owner approved the parameter package of `OWNER-OPTIONS-W1.md` (EN; `OWNER-OPTIONS-W1.ja.md` is what the owner read) for PO-1…PO-7 as written, and replaced PO-8's relative margin by an absolute ceiling (DECISIONS **CQ-H**: CQH1, CQH2; 「３つとも構わないので進めて」). This section writes that package into the contract; DECISIONS part **CQ-I** records each amendment with its source. Tags as in the sheet: **[C]** = confirmed by a skeptic or measured by the integrator; **[P1]** = measured in the combined package run (`exp/cq-p1-combo` 60def25), not yet re-run by a skeptic. The re-run of Gate CQ1 on the merged close (§12) replaces every [P1] figure.

**What does not change:** the M1 rules, M1's `RULESET_HASH` (`72c6b583…4bd9`), every M1 digest, every v1 vector and generated output (except the v1 WASM bytes, A-13), OD-1…OD-16, every §3.12 preset value, every layout (`frontier-abi/src/layout/**` still freezes at Gate CQ1), every tag, error code and log kind.

| # | Sections | Amendment | Source |
|---|---|---|---|
| A-8 | §3.1, §3.2, §3.14, §5.6 (OpenProvince), §7, §8.5 (V22), §11 (CQ2-A) | **The keep tile is `keep::keep_tile_symmetric(terrain, sites, site_count, wedge)`**: the wedge-0 keep turned into the province's wedge, so every wedge has its keep in the same place relative to its own land. `keep_tile` stays in the kernel for the record; the simulator's call of §18 A-7 becomes `keep_tile_symmetric`. No layout change (the keep record already stores its tile) | PO-5; CQG5; CQH1 (5); CQ1-A finding 1. With the full package it passes the cq gate on 1102–1106 and 10002–10021, the 28-day gate 4/4 and the overnight band 6/6; the thresholds barely move (10a p10 93.8 → 98.4) [P1] |
| A-9 | §3.10, §3.14 | **The hourly Dominion snapshot counts every holding in site state 1, provisional included** (was "each final holding"). The per-capita denominator (citizens with a final holding) is unchanged. No layout change; `conquest_model` already counts this way (CQ1-C D-10) | PO-7; CQG7; CQH1 (7). A provisional holding lasts at most about 24 bells per new holding, the same for every faction |
| A-10 | §3.13, §12 | The close's kernel changes (A-8, A-11, A-12) are outcome-changing MC changes made before Gate CQ1 closes: bumped versions in `KERNEL_VERSIONS_V2` only, the v2 tables in `ruleset_hash_input_v2()`, **`RULESET_HASH_V2` re-pinned once** by the integrator; both thresholds files re-derived by their defining commands on the v1.3 simulator and frozen at the re-run gate | CQH3 ("RULESET_HASH_V2 re-pin"; "re-derived thresholds"); §3.13's own rule |
| A-11 | §3.14, new §3.16, §5.6 (Train), §7, §8.7 item 5, §11 (CQ2-A, CQ2-F) | **K2: in an MC season Train pays `catalog::train_v2`**, in which the Horseman pays the Spearman's ore and gold (no unit-variant surcharge) and every other unit pays as `catalog::train`. A Train cost change only, not a Depart change. The simulator's MC default charges the season table's doctrine units no variant surcharge on their marches (its model of the same cost). Every off-chain re-computation of a Train cost dispatches on the season's version | PO-2; CQG2; CQH1 (2). CI proxy 6/6, max \|Δ\| 0.100% (baseline 3/6) [C]; overnight 6/6 on seeds 10000, 20000, 30000, identical in E4's implementation [C]; 40000 6/6 with B at 14.8% [C]; with the symmetric keep 6/6, 0.102% [P1] |
| A-12 | §3.14, §3.16, §7 | **The Knight bound:** `doctrine::validate_table_v2` refuses a Knight line in an MC doctrine table, and `train_v2` keeps the Knight's full cost. The sheet offered either bound; v1.3 takes both, because Train accepts any unit whatever the faction's doctrine, so a table check alone would not stop a direct Knight purchase at a lowered price if the Knight lost its surcharge too. The season table is unchanged and passes | PO-2 ("validate_table v2 refuses Knight lines … (or keeps a Knight cost)"; JA: 「MC では Knight 系ユニットを選べないようにします」); CQH1 (2). The doctrine gate's three controls are rejected with K2 [C, P1] |
| A-13 | §5.1, §11 (integrator), §12 | **The v1 WASM bytes are accepted as behaviour-identical**: the one v1 generated output whose bytes may differ from `CQ0`, on two conditions, `wasm-vectors.json` byte-identical and every recorded answer replayed by `web-frontier-wasm.test.mjs`. Every other v1 output stays byte-identical | PO-6; CQG6; CQH1 (6); `integ-CQ1-NOTES.md` §2 (205,623 → 205,686 B; vectors byte-identical; 6/6 replays) |
| A-14 | §8.6 | **The E1 planner** (normative for the simulator and for CQ2-F's port): one occupation slot per faction for a legal, active (not dormant) first holding, ranked with every target by value ÷ estimated defence (the Herald's Call March doubling the value), **and counting against the faction's single holding slot**, so with a legal home in reach the occupation is the holding-slot campaign (wording corrected by A-29; §8.6 gives the rule); the hold rule `retreat_bps = clamp(10,000 × group / own, 6,667, 60,000)`; Rally hosts stay while the strike is pending or the MC siege is live (this also fixes the simulator defect that sent every arriving Rally host home under MC) | PO-1 (a); CQG1; CQH1 (1). Occupations p10 36.8 and liberations 25 on the thresholds seeds, 37.4 / 22.2 and 37.8 / 24.4 on two new sets [C]; Departs per bot-day 0.158 → 0.177 [C] |
| A-15 | §8.7 item 1 | **The package is the default `--rules mc` behaviour** on the real kernels (symmetric keep tile, K2, E1 planner, rally stay; **v1.3 A-26: for campaign factions**, not every policy); the experiments' scratch knobs are not ported; `--rules m1` unchanged | CQH3 ("simulator: E1 + 10e′ + K2 + size-stress lines"); brief of the close |
| A-16 | §8.7 item 4, §13.4 | **Criterion 10's 7-day floors:** 10e′ (every province outside the heartlands open at bell 287 or later, its control at `max(open, 287)` against `end_bell − 1`) at **6%** replaces 10e; **10a 60 → 45**; **10c 15% → 13%**; **occupations 3 → 10** (on the bot row); liberations 1, unchanged; the 2 × rule kept for every map figure and every 10h count. The table of §13.4 gives each old → new floor with its reason; 10e is reported beside 10e′ | PO-1 (b); CQG1; CQH1 (1). p10 / floor 10a 2.08–2.17×, 10c 2.13–2.22×, 10e′ 2.37–2.63×, occupations ≥ 3.4× [P1]; 10c at 14% only 1.98× on 4002–4011 [C]; package PASS on 1102–1106, 10002–10021, 13002–13021, 6102–6106, `m1` profile 20/20, both controls FAIL on every set [P1] |
| A-17 | §8.7 item 4, §12 (O-B) | **The 10k / 28-day floors:** banner changes **≥ 3.5 a day** (was 5) and Marches with ≥ 2 banners **≥ 10%** (was 15%); the O-B line runs with **`--controls`**, and both controls must fail | PO-3; CQG3; CQH1 (3). Base p10 4.65 / 0.138, worst seed 4.43 / 0.130 [C]; with E1 4/4 on seeds 1101 and 9101 and with the symmetric keep [P1]; the weightmap control fails Marches 0/4 (max 0.046) [P1]; the banner floor alone does not always reject it (up to 5.21 a day) [C]. 4 a day / 12% was not taken (margin 1.08–1.16×) |
| A-18 | §8.7 item 4, §12 | **Size stress, no rules change:** at 7 days the 2:1 stress is gated (campaign, the human mix and `--bot-profile cq`: faction 0 ≤ 22% on ≥ 8 of 10 seeds) and 3:1 is reported; at 10k / 28 days both 2:1 and 3:1 are gated (overnight) | PO-4; CQG4; CQH1 (4). 2:1 human mix 20/20 and 20/20, cq 19/20 and 17/20 [C]; with E1 10/10 and 9/10 [P1]; 3:1 at 7 days 6/10 and 3/10, at 28 days 10/10 with end share p50 0.202 [P1]. A member count in the faction picker is left to a later UI wave (optional) |
| A-19 | §8.7 item 5, §12 | **Best-response:** every cell < 1.0 (the criterion's own test) and **the MC worst cell ≤ 0.995** on the gate seeds; "MC worst ≤ M1 control + 0.005" (and CQG8's +0.006) is withdrawn; MC − M1 is reported only | PO-8; **CQH2 (supersedes CQG8)**. MC worst cells across four seed sets reach at most 0.992770; MC − M1 swings with the seed set alone from +0.00003 to +0.0098 (base) and +0.0023 to +0.0080 (E1); +0.006 would fail E1 on 2 of 4 sets [C, except the 50001 rows and E1 30101, P1] |
| A-20 | §12 | **Gate CQ1 is re-run in full** on the merged close, overnight lines included, with the v1.3 lines and pass conditions; any further regression goes back to the owner; v1.1's integrator-alone tuning fallback (§3.12 levers) is withdrawn | CQH3 |
| A-21 | §8.7 item 6, §11 (CQ2-F) | §8.7 item 6's field-equality test also covers the E1 additions — the occupation slot's candidates (dormancy filter) and order (value ÷ defence, Call doubling), **the occupation pick counting against `holding_slots`** (A-29), the hold rule's `retreat_bps`, the campaign-only rally stay (A-26); CQ2-F ports them | OWNER-OPTIONS-W1, plan impact ("port the planner additions and extend the §8.7 item 6 field-equality test", ≈ 0.5 ew in CQ2-F) |
| A-22 | §11 | The Wave-1 close units (kernels, sim, this contract), cut from `frontier/cq-integ` at `f1a5510`; the integrator merges `codex/frontier` `5ed36fa` first, then the units | CQH3; CQH4 (`5ed36fa`) |
| A-23 | §0 item 1 | "What to expect" carries the measured numbers that replace v1.1's estimates: a captured keep re-taken within 3 days ≈ 3% at 7 days (p50 2.8% Wave 1, 2.7% [P1]), not ≈ 40%; a faction three times the size of the others ends at 22–23.5% (p50) at 7 days, not 18–21% (20.2% at 28 days [P1]) | `integ-CQ1-NOTES.md` §4.1, §4.4, §7 (keeps re-taken: CQ2-F should check the planner's defence before porting); OWNER-OPTIONS-W1 PO-4 |
| A-24 | §15 | PO-1…PO-8 settled; OD-1…OD-16 unchanged; the OD-14 and OD-16 notes | CQ-G, CQ-H |
| A-25 | §12 preamble | The "MC never touches `session.mjs` or `permutation-chain/src`" line compares against **the `codex/frontier` commit last merged** (`git merge-base HEAD codex/frontier`) instead of `CQ0`. At `f1a5510` the old line already exits 1: the owner-approved Wylls rename on `codex/frontier` (`8c1b5ea`, merged into `frontier/cq-integ` before the close) changed one doc comment in `permutation-chain/src/lib.rs` and the key-backup text in `session.mjs`. The new line exits 0 at `f1a5510` and keeps the check's purpose (no MC unit edits these paths) | the close's own gate run (`W1C-C-contract-NOTES.md` §5); a process fix, no rule or floor |
| A-26 | §8.6, §8.7 item 1, A-14, A-15 | **Rally stay applies to campaign factions** (integrator, at the merge of the close; reconciles the text with the merged simulator). A-14/A-15 wrote "every policy", after P1's `--planner stay=2`. The package the owner approved was measured with the stay for campaign factions only: the P1 binary that ran the lone rows did not contain the `stay=2` path (its lone gate `L01` = `L02` byte for byte; on the W1C-B branch the two differ), and P1's overnight band table `D03` (6/6, 0.102%) is reproduced to the printed digit only without the stay for lone factions. With the stay for every policy the overnight band fails 5/6 (E 18.9%; `W1C-B-sim-NOTES.md` §3.1). So E1's rule is the package; a lone faction's Rally host still goes home on arrival under MC. CQ2-F ports the campaign-only rule | W1C-B-sim-NOTES §3.1; `integ-CQ1-NOTES.md` §10; no rule, floor or owner default changed |
| A-27 | §12 (pass conditions) | The v1-outputs condition compares against **`git merge-base HEAD codex/frontier`** (as A-25 for the preamble); the WASM exception of A-13 is unchanged | `integ-CQ1-NOTES.md` §10 (the run against `39ff369` differs also in `web/sdk/codec.mjs`'s header comment, from `8c1b5ea`); a process fix |
| A-28 | §3.13, §7 | **`RULESET_HASH_V2` = `b6dd0f3f260d9ef3e9a71c5010b56c42693578f4d8c394623d56deb9fed98274`**, confirmed on the merged tree (`cq_m1_ruleset_hash_unchanged_and_v2_pinned`, `ruleset_hash_v2_is_the_kernels`); M1 `RULESET_HASH` `72c6b583…4bd9` unchanged. The simulator's K2 now calls `catalog::train_v2` itself (`frontier-sim/src/k2.rs`; W1C-B's shim removed) | `integ-CQ1-NOTES.md` §10; DECISIONS CQI12, CQI18 |
| A-29 | §0, §3.13, §3.16, §7, §8.6, §8.7 items 4 and 6, §11 (CQ2-B), §12, §13.4, A-14, A-21 | **The review response to the merged close** (integrator, round 4; text and test only, no rule, floor, default or gate line changed): (1) §8.6 and A-14 now state the occupation slot as the code runs it: the occupation pick counts against `holding_slots` (1), candidates are active (a dormant home is skipped), ranked by value ÷ estimated defence with the Herald's Call doubling; A-21 names the slot sharing. (2) §7 and §3.13 carry `KEEP_VERSION` 2; §7 records that the bridge `frontier_abi::v2::kernel::keep::keep_tile(…, wedge)` is `keep_tile_symmetric`, not the kernel's `keep_tile`. (3) **The re-run figures supersede the [P1] numbers** of §8.6, §13.4 and A-14…A-23 (`integ-CQ1-NOTES.md` §10–§11). The four that changed: Departs per bot-day 0.182 p50 with the whole package (+15%; 0.166–0.182 on fresh sets), not 0.177 (+5 to +12%); 3:1 at 7 days (human mix) 5/10 on the gate's seeds (8/10 on 21001), not 6/10; the p10 / floor ranges 10a 2.05–2.21×, 10c 2.05–2.44×, 10e′ 2.17–2.57×; keeps re-taken within 3 days at 10k / 28 days 26–30%, not 29%. (4) §8.7 item 4 and §13.4 say which 7-day figures reject the `mc-weightmap` control (10a, 10b, 10d; not 10e′, not 10c on fresh seeds). (5) §12's doctrine condition is worded as the gate checks it (CI proxy: `balance::gate_check`; overnight: ±2 points). (6) PO-7: `cq_control_weights_count_provisional_holdings` is a layout-level pin (the Province carries no finality); CQ2-B owes the program-side test (a provisional holding's weight in `snap[]` before its `final_ts`), and the herald (CQ2-E) and V19 (CQ3-A) read the snapshot as written, with no finality filter. (7) A-26's behaviour is pinned by `frontier-sim` `cq_rally_stay_is_campaign_only` (`McStats::dbg[15]` counts lone Rally hosts sent home from a live siege; a diagnostic, no outcome change) | review of the merged close (W1C-C-contract review, package-reproduction review); `integ-CQ1-NOTES.md` §11; DECISIONS CQI19…CQI21 |

**Open risks the owner was told** (OWNER-OPTIONS-W1, "Plan impact"): the [P1] numbers are not yet skeptic-verified; the floors are partly fitted on the same seeds; B sits consistently about 0.1% low in the doctrine index; the human-mix campaign row still does not move the map (OD-14). **Added by the review of the merged close (A-29; owner information, no decision taken):** (a) **the overnight doctrine band's 6/6 depends on a simulator defect kept on purpose for lone (human-model) factions:** their arriving Rally hosts are still sent home under MC (A-26); on chain no such defect exists, and with the stay for every policy the band is 5/6 (E 18.9%), so fixing it for humans needs a band re-tune; (b) **the band is not robust on fresh seeds:** 5/6 on seeds 90000 (C 18.8%), 6/6 on 110000; the gate line (seeds 10000) is 6/6; B is again the lowest index on every fresh set (−0.077% to −0.150%); (c) **PO-8's 0.995 ceiling is close to its noise on some sets:** fresh worst cells 0.989038–0.994331 (80001: 0.00067 under the ceiling), MC − M1 +0.004159 to +0.010532, above the sheet's quoted range on two sets; every cell < 1.0 everywhere, and the gate line (30001, 0.989299) is unaffected. Any change to the band rule, the seed counts, the ceiling or the gate seeds is the owner's. **Estimate:** +3–4 engineer-days before Wave 2 and +0.5 engineer-week in CQ2-F; about +1.5–2.5 calendar days at M1's agent pace (§14 otherwise unchanged).

---

## 20. Amendments v1.3 → v1.4 (Wave 2 integration, 2026-10-03)

The integrator's amendments from the merge of CQ2-A…CQ2-F and the review of Wave 2 (`integ-CQ2-NOTES.md`; DECISIONS part **CQ-J** records each with its source). **None changes a player-visible rule, a floor, a preset, an owner default, a layout or a tag, an error code or a log kind.** Each row either writes a unit's pinned deviation into the contract after the merged code and the simulator agree on it, fixes a contract sentence that was wrong against the program (an estimate, a flag clause), or pins an interface the first run left open. What would change a rule, an owner default or the ABI beyond this contract is **not** here: it is the owner's (`integ-CQ2-NOTES.md` §7: Q-1, Q-2, R5/R6, D-3, D-2, R-C1, CF-16, K-27 wording).

| # | Sections | Amendment | Why |
|---|---|---|---|
| A-30 | §5.6 (0x40–0x46, 0x50), §5.8, V17 | **One capture lock, one definition: `frontier_abi::v2::prologue::capture_locked(province, site, holding_gen)`** = the Province mirrors the Holding's site as a holding of the next generation (`state == 1 ∧ mirror.gen == holding.gen + 1`). **`capture_flags` is not part of the rule** (v1.3's "and `capture_flags == 0`" is deleted; the helper lost its flag argument). The program's two call sites (`proc/holding.rs`, `proc/conquest.rs`) call it; V17's "no Holding-writing instruction between CAPTURE_DUE and CAPTURE_SETTLED" is unchanged | with the flag clause a second capture of an already captured Holding (flag 1) was unlocked on Harvest, Build, Train, Explore and FileOutpost (CQ2-A review item 1, D-14; CQ2-C D-7, R-C2). Equal to `mirror.gen ≠ holding.gen` on every state a live Holding can reach; the exact `+ 1` and the state test keep M1 seasons and released sites unlocked |
| A-31 | §5.4 (0xA3), §13.1 | **FileOutpost's CU budget 24,000 → 28,000** (G1 measured 26,458 at 3 sites in 3 Provinces with 7 open cohorts each, anchor stores; measured + 5%, §5.4's rule). Tx 640 B unchanged | CQ2-A R4: the HARVEST record (the verifier's only trace of the anchor's stores change), TICKET and the escrow transfer are required; the per-Province cost is M1's cohort machinery |
| A-32 | §5.4 (0xA5), §13.1 | **FoldMarch's CU budget 20,000 → 36,000** (G1 measured 33,903 at §13.1's fill: first fold with the init, 6 hours, 7 members, one lost hour; +6%). The count stays ≤ 6 and `MARCH_FOLD` stays one record per hour. Steady state: 14,984 CU for one hour, 27,558 for five | CQ2-C R-C3: ≈ 15,000 fixed (v2 prologue, seven keyed Province derivations, the March derivation, the init) plus ≈ 3,210 an hour (fold ≈ 1,600, the normative record with its chain advance ≈ 1,300, `apply_fold` ≈ 300): even a zero-cost setup leaves 19,260 at six hours. The alternative (cap the count at 1 for the first fold and 2 afterwards, which triples a keeper's calls to catch a March up) is a keeper-cost choice; the budget is the smaller change. The estimate of 20,000 came from the lab's 8,335 CU for one hour |
| A-33 | §5.4 preamble, §10 | **The v2 `L(kind)` placeholder is re-rounded to the measured `.so`:** `PLACEHOLDER_SO_LEN_V2` 1 MiB → **1,179,648 B** (1.125 MiB; `max_len` 1,474,560). The merged release `.so` measured **1,132,312 B** (`max_len` 1,417,216; §5.4's estimate was 0.98–1.02 MB). `vectors/v2/budgets.json` regenerated; CQ4-A still regenerates every budget and `L(kind)` from the MC release build of record. `g01_loaded_limit_table_covers_the_release_so` reads the v2 table (it compared the v2 `.so` with M1's placeholder), `season_records` compares `RULESET_HASH_V2` | CQ2-A R2/R3, CQ2-B and CQ2-C notes: the program grew by the whole MC surface; M1's table keeps covering M1's `.so` |
| A-34 | §3.10, §3.14 | **The Dominion snapshot's garrison is the garrison the bell leaves**, after its clash and its settle (v1.3's "the garrison at the bell" was ambiguous). The code is the shared model every reader runs (`conquest_model`); **the simulator reads the state one bell earlier (v1.5, A-47 corrects this clause)** | CQ2-B D-3 (R6): the program, herald, keeper and bots agree; the A-29 test ("a provisional holding's weight appears in `snap[]` before its `final_ts`") pins the rest |
| A-35 | §5.5 (0xA0, 0xA1, 0xA2, 0xA6), §5.9, §3.4 step 2 | **Pins of the account lists and the lapse the first run left open.** (a) *Placeholders.* A position the table marks "absent" or "canonical placeholder" is **any account that is System-owned with no data** (`init::is_absent`); clients use the Season with-seed address `zz‖hex(n)` (`fclient::Addresses::absent(n)`, `n` distinct inside one list), a tag outside §4.1's table, so it is never a program account. DeclareSiege `[7 owner_citizen]` for a Free City and `[8 nearby_province]` when no proof is needed; SettleSiege `[4 slot_citizen]` when no slot is owed (never the site Holding); SettleCapture `[6..8]` for a Free City. (b) *SettleTransit's `[prev_home_holding]`* is mandatory exactly when `holding.gen ≠ id.gen` and the Holding is a captured one (14 accounts; 13 on that path is `TooManyAccounts` before any effect); the ordinary path's 14th account is the camp Citizen. (c) *SettleSiege's season-end lapse* applies when `now_bell ≥ end_bell` **and the Province has resolved every bell of the season** (`resolved_next ≥ end_bell`), else `TooEarly` before any effect ("lag only waits", §5.9; a siege may complete at `end_bell − 1` in a resolve that lands after `end_bell`). RetireHost after `end_bell` follows the same guard. (d) *RetireHost in the season* checks the victim's wallet or a live session key by signature; it does not run the player prologue's bucket debit or `last_action_ts` (the victim Citizen is read-only) | CQ2-C D-5, D-8, D-9, D-13 and the first review's blockers 1 and 2 (the bugs are fixed in the program; this writes the interface); CQ2-D D-1…D-3 (the keeper builds exactly this, tested against CQ2-C's source) |
| A-36 | §3.6 | **A Free City capture returns the stake to the source Holding, as a holding capture does**, and the new Holding's init is funded by the shortfall to rent-exempt from the reservation's rent (what remains of the reserved rent stays escrowed for its funder). §3.4's "a Free City's stake is always burned" is the failure case | the simulator returns the stake on every capture (`sim_mc.rs mc_stake_back` after the Free City branch), and the contract was silent for the Free City success case; the pre-funding-safe init cannot move the whole reservation (CQ2-C D-4, D-12). Owner information in `integ-CQ2-NOTES.md` §7 |
| A-37 | §6 | **Every MC record's PS2 header bell is the bell the transaction landed in** (M1's rule). A record that describes another bell carries it in its **key**: CONQUEST's key is `(P, Q, step bell b)`, MARCH_FOLD's `(m, n, hour)`. Readers (herald, verifier, keeper) take the event's bell from the key, never from the header | the first herald run dated a CONQUEST event by the header bell, which is the landing bell of a late resolve (CQ2-E blocker 1, fixed: the herald reads the key, as `proc/clash.rs` writes it) |
| A-38 | §8.6 (`siege_seat`) | **`siege_seat` is refused `NotBesiegeable`** (§3.4 step 3: a Seat's reserved site is in state 4). `ReservedSite` stays in §5.3 for step 8's Seat test, which no MC flow reaches (it needs a holding in a ring-1 Province). The persona's expected code and the §8.6 table follow | CQ2-F D-4, tested against the merged `proc/conquest.rs` |
| A-39 | §5.3 | "M1 codes reused: … `BadParams`" is struck: M1 has no `BadParams`; CreateSeason v2 refuses invalid parameters with `BadData`, as M1's did | CQ2-A R10, D-1 |
| A-40 | §3.8, §5.5 (0xA3, 0x34) | **Pinned FileOutpost / SettleTicket behaviour that the contract left open** (CQ2-A D-2…D-15; each is an implementation of the contract's text, none a new rule): the handler lives in `proc/citizen.rs`; an emptied holding entry is `gen 0xFF`; `held_since_hour = ⌈now_bell / 6⌉` at founding; the first-holding shield is written at founding from the season; Harvest, Build and Train carry the own Province and run the lazy finality flip; a tier-up Build folds the previous tier-up into the mirror; the settler cost is an owner touch of the anchor (it resets the anchor's dormancy); the anchor's stores change is logged as `HARVEST` with the anchor's key; the land gate is `Capacity`; the share counts every holding by its owner's faction and every Free City in the total. **Not pinned (owner, `integ-CQ2-NOTES.md` §7):** the settler-cost refund and `OUTPOST_SETTLED.anchor_key` (R5, R6), the unlisted-anchor lock (Q-1), slot-3 and Town prerequisites on an outpost anchor (Q-2), a genesis Free City's count in `n_sites_used` (D-3) | CQ2-A notes §4, §7 |
| A-41 | §8.4 | **CF-1…CF-19 of the herald are ratified** (CF-1…CF-8 by A-3; CF-9…CF-19 here), with two exceptions kept open: **CF-16** (the keep-bells counter behind Warden of the Marches) is the owner's, and **CF-14's timing** is pinned as "a `PSFSD1` row's map figures are the control file of `min(6h + 5, end_bell − 1)`; its cumulative fields and `members_active` are display values read as of the transaction that completes the row, and V21 checks only the map figures" (CQ2-E R-8). CF-9's day seed `sha256("PSF-HERALD-CALL-DAY" ‖ genesis_seed ‖ day u32 LE)` is the herald's display convention; the simulator's Call tie-breaker stays its own (§18 A-7) and the bots read the herald's `/h/call/{day}.json`. **R-10's deviations are accepted:** five `// MC hook` blocks in `herald/src/{lib,fold,server}.rs` (the ownership check passes; §4.5 named two), `findex` decoding M1 seasons through the v2 decoder (the golden index-row digests of `cq_m1_golden.rs` prove M1 seasons byte-identical), and the herald reading `frontier-abi` v2 directly until `fclient`'s decoders are used | CQ2-E notes §3, R-1, R-8, R-10 |
| A-42 | §8.1, §11 (CQ3-E) | The bots' `cqtx.rs` (CQ2-F D-2) is replaced by `fclient`'s v2 builders in CQ3-E, once an in-process test drives both against the program; until then `cq_tx_shapes_follow_the_v2_tables` pins its shapes **(v1.5, A-56: applied early; `cqtx.rs` is an adapter over `fclient::ix::v2` and the test is `cq_tx_shapes_are_fclients_and_follow_the_v2_tables`)** | CQ2-F R-items; no ownership change |
| A-43 | §11 (CQ3-E, CQ4-A) | **Dependency requests applied by the integrator:** `frontier-node/Cargo.lock` and the `agents` and `bots` manifests gain `frontier-abi` (CQ2-F R1, R2; no external crate, no version change); `scripts/cq-regen.sh` runs herald `cq_json_vectors_fresh` (CQ2-E R-7); the three svm-harness commits of CQ2-A (records, chain, budget; its R1) are kept, CQ2-B and CQ2-C built on the same files and merged without a conflict. CQ4-A takes `RELEASE_CHECK=1`: the one PENDING row that remains (`host::p_cq_p3_foreign_province_gap`, R-C1) is listed in `integ-CQ2-NOTES.md` §6 | §4.2 |
| A-44 | §12 (Gate CQ2) | Gate CQ2's "every new kind within §5.4" is read against §5.4 **as amended here** (A-31, A-32); "P9 failing-first against M1's transit code" is recorded in `CQ2-C-NOTES.md` §6 (5 of 6 `cq_` transit tests fail on M1's `transit.rs`); the `g01_cq_resolve_worst` margin is 3,777 CU (1.30%) under 290,000 (CQ2-B: the 300,000 amendment is not needed) | CQ2-B, CQ2-C notes |
| A-45 | §5.4 | Reported, not amended: the RFI worst is **285,648 CU** (G1, 1,244 fills, conquest shape) against 290,000; the loaded-data limits and tx ceilings of the new kinds follow `frontier_abi::v2::budgets` (RetireHost 386 B and CloseMarch 318 B exceed §5.4's tx column; the ceiling is raised to the estimate, CQ1-C D-11) | CQ2-B, CQ2-C |

**Open contract defects the owner or Wave 3 must close** (not amended): R-C1 below (the capture lock cannot see a Holding's own Province when an instruction names another: a return settle or SettleDeparture in a foreign Province can credit a captured Holding in the capture window, and a victim can pay a siege stake out of its capture-locked Holding; `host::p_cq_p3_foreign_province_gap` reproduces it and stays ignored) needs an optional trailing `[holding_province r]` account, an ABI change, so it is the owner's (`integ-CQ2-NOTES.md` §7, item 6).

---

## 21. Amendments v1.4 → v1.5 (the second Wave-2 review, 2026-10-03)

The integrator's response to the second adversarial review of the merged Wave 2 (`integ-CQ2-NOTES.md` §9; DECISIONS part **CQ-K**). Two program defects were fixed (A-48, A-49), both reproduced failing-first on the merged `.so`; every other row writes down what the merged, tested code does or corrects a justification. **None changes a player-visible rule, a floor, a preset, an owner default, a layout, a tag, an error code or a log kind.**

| # | Sections | Amendment | Why |
|---|---|---|---|
| A-46 | §5.4 (0x60, 0x63), A-44 | **GatherClash 49k; SkipQuiet 90k + 30k per recomputed bell (+ 3.5k per active-record bell).** M1's gates stand (`frontier_abi::v2::budgets`, the program's tests); v1.1's 40k and 60k were estimates the merged tests never gated. G1 measured GatherClash `prev_gen` at 46,557 | CQ2-B second review, minor 4 |
| A-47 | §3.10, §3.14, A-34 | **A-34's justification is corrected.** The simulator does **not** read the same state: it samples at `b % 6 == 5` after bell `6h − 1` resolved (`sim.rs` `hourly_fold` / `mc_sample_control`), the state committed at `bell_start(6h)`; the program, herald and keeper sample at bell `6h` after its own clash and settle. They differ by one bell of garrison losses and settled changes in each snapshot. **Accepted as negligible for the balance thresholds and not re-measured; aligning either side re-runs the Gate CQ1 simulator lines** (owner item 15). The A-29 end-to-end program test is delivered (`cq_snapshot_counts_a_holding_the_ticket_path_made_before_its_final_ts`) | CQ2-B second review, B1 and B2 |
| A-48 | §3.4 step 10, §3.8, §5.5 (0xA0) | **DeclareSiege's escrow top-up counts any open ticket (a slot-1 ticket too):** `rent(1,280) × ((ticket ≠ 0) + reservations)`. v1.4's text and code counted only an outpost ticket; a slot-1 ticket open beside a reservation left one rent in the escrow, SettleTicket took it when the ticket won, and SettleCapture answered `Insufficient` for good (a permissionless freeze of the captured record and a capture-locked victim Holding to the season's end, against §5.9). Test: `g13_cq_declare_siege_counts_a_slot_one_ticket_in_the_escrow` (through SettleCapture) | CQ2-C second review, C1 |
| A-49 | §3.8, §5.5 (0xA5), §5.8, §5.9 P3, §13.2 | **(a) FoldMarch of an Ended Season is `WrongStatus` from `end + 72 h`** (the moment CloseMarch is possible), so a closed March is never re-created (§13.2's "re-creation after close"); the grace itself still folds; the end-hour rule (`6 × (hour + count − 1) < end_bell`) is the Ended season's alone (a Running season refuses such an hour as `FoldOutOfOrder` or `FoldTooEarly`; the test changed from `WrongStatus` to `FoldOutOfOrder`). Tests `g13_cq_close_march_after_the_grace`, `g13_cq_fold_march_in_the_grace_but_not_after_it`; the herald counts one `MARCH_FOLD` per `(March, hour)`. **(b) The capture lock's named exceptions** are written into §5.8: it holds for every Holding-writing instruction that names the Holding's own Province; the exceptions are R-C1's (foreign-Province settles, forward-hex Depart / Dissolve, DeclareSiege's source and stake recipients: owner item 6), FileOutpost's anchor in an unlisted Province (Q-1: owner item 1) and Explore away from home (D-6). P3 is green for the own-Province half and for a second capture (`capture_flags` already 1), partial overall. **(c) Known divergence, not a decision:** §3.8's settler cost is "refunded if the ticket expires or is displaced"; the program never refunds it and logs `OUTPOST_SETTLED.anchor_key` as 0 (owner item 3) | CQ2-C C2, C3; CQ2-A A1, A2 |
| A-50 | §5.5 (0xA1), A-35(a) | **SettleSiege's sixth account** `[5 ticket_funder w]` is present exactly when a slot is owed back (the Citizen's `ticket_funder`, the refund's recipient); five accounts with a slot owed return `TooManyAccounts` | CQ2-C second review, C5 |
| A-51 | §5.5, §5.9 ("No new hot global writer"), A-35(a) | **Writable placeholders are per `(Province, site)`.** A-35(a)'s Season-wide `zz‖hex(n)` address, used at SettleSiege `[4]` and SettleCapture `[6..8]` (both writable), would make every placeholder-using settle of every Province contend for one write lock, which a third party can hold with cheap transactions. Clients use `fclient::Addresses::absent_at(n, p, q, site)` (seed `zz‖hex(n)‖hex(p as u16)‖hex(q as u16)‖hex(site)`, 14 B of hex text like every other seed) at writable positions and `absent(n)` at read-only ones (DeclareSiege `[7]`, `[8]`). The program checks only "System-owned, no data" (`init::is_absent`), so nothing on chain changes | CQ2-D second review, D1 |
| A-52 | §3.10, §5.2.1 | **The site mirror's `ORDER` is 1-based** (a first holding 1, outposts 2 and 3; SettleTicket writes `slot.max(1)`, DeclareSiege's first-holding test is `ORDER == 1`, `conquest_model::control_weights` uses `ORDER − 1`); a Free City's is 0 (counted as order 1 by the weight kernel). Every reader (herald, planner, verifier) reads it as is. The bots' planner added 1 to it and so saw no home and no anchor | CQ2-F second review, F1 |
| A-53 | §8.6, §8.8 | **Bots harness.** `--conquest` runs the roster the thresholds file was derived on: **99% `Arch::Bot`** (`mapmove --bots 0.99`), because only `Arch::Bot` follows the planner's epoch; `--bot-share F` overrides, M1's 5% stays without `--conquest`. The plan's outpost rule (range, minimum tier, share, close bells) comes from the Season's `ConquestParams`. The plan is **total**: a board entry whose target the next epoch no longer has is dropped, and an unreadable opened Province makes the epoch unready. The send-time re-check re-reads the latest Province file for the record and for the host's roster entry. The plan reads `/h/me`, `/h/province/.../latest` and `/h/season` beside the immutable files (a multi-process fleet may therefore plan differently: CQ2-F D-13) | CQ2-F F3, F4, F8 |
| A-54 | §8.6 (personas), §13.2 criterion 13 | **Six personas are not yet staged:** `phantom_defender`, `immunity_farmer`, `vigil_hopper`, `respite_farmer`, `pingpong_pair` and `capture_cap` run an ordinary march or horn, not the table's behaviour (a Scout muster, a leave step, a vigil change, a second wallet and faction, an outpost leg). `CqPersona::staged()` is false for them; the report prints `staged: false` and never judges them `observed`. **Criterion 13 must not be read as met for them until CQ3-B / CQ3-E stage them.** `siege_seat`'s expected code is `NotBesiegeable` (A-38 applied; `ReservedSite` still accepted) | CQ2-F F5, F6 |
| A-55 | §8.2, K-27 | **The keeper's `return_waits` needs `prev_home ≠ 0`**, as the program's `settle_return` does (a victim with no first holding at the capture can never RetireHost, so its returns are stranded, not awaited); the season-end flush skips such a Holding. The conquest duty (settles, folds, flush) runs inside the play duty: a role set with `fold` but no play role folds M1's land only | CQ2-D second review, D2, D3 |
| A-56 | §8.1, A-42, A-44, A-45 | **A-42 is applied early:** the bots' `cqtx.rs` is a thin adapter over `fclient::ix::v2` (one builder everywhere); CQ3-E may inline it. **A-44 is read** "P1–P13 green, P3 partial (A-49), P2(b), P5, P12 and P13 at model level"; the P12 walk does not include the land instructions (owed to CQ3-E's keeper-driven world). **A-45's** RFI worst is restated: measured conquest-shape maximum **286,918 CU** with a 15,000- or 30,000-troop keep and a due camp check (`g01_cq_resolve_heavy_keep_and_due_camp`; 285,649 without), the literal row with both additions estimated at 287,493 (margin 0.86%); the gate holds, the 300,000 amendment is not needed | CQ2-B B3; CQ2-C C4; CQ2-F F2 |

**New owner questions (not decided; defaults in force):** 13. a tier-up Build issued in the bell the previous tier-up completed folds the new tier into the site mirror at once instead of at its `tier_next_bell` (CQ2-A D-12; affects one hour's snapshot weight); 14. two clocks define "dormant" (the season's `dormant_after_secs` for sieges and ReleaseDormant, M1's 5-day constant for production halving and `FLAG_DORMANT_CACHE`); 15. the snapshot's sampling moment differs by one bell between the simulator and the chain (A-47). Items 1–12 of `integ-CQ2-NOTES.md` §7 stand.
