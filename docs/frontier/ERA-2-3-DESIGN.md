# Research eras 2 and 3 for the continuous world (world 4) — design note

> **Status: DRAFT design note, docs only. Nothing here is decided beyond the owner answers quoted below.**
> Owner answer Q-I21-3 = (a) (r0ze 2026-12-05 08:55 JST): *the demo stays at research era 1; write the era 2/3
> design note for world 4, then ask again.* This note is that design. The questions at the end (Q-ERA-1 … Q-ERA-6)
> go back to r0ze; nothing is built until they are answered. Code wins over docs: every code fact below has a
> file:line on main `b594a9468`. Japanese: [ERA-2-3-DESIGN.ja.md](ERA-2-3-DESIGN.ja.md).

## 0. In one paragraph

Eras 2 and 3 already exist **as data** in the program's rules (12 techs, prerequisites, costs 300 / 800 / 2,000,
the world's era step at 3 techs), but rule V1 refuses every era-2/3 pledge (`open_eras = 1`) and only the four era-1
effects have code. Opening them in world 4 needs: (1) a new research rule byte (V2) and a way to give it to the world,
(2) program code for the eight era-2/3 effects (plus the verifier and page mirrors), (3) a cost scale that fits a
world with no end. A headless model with the real production numbers shows the current V1 costs are far too cheap
for a continuous world (the biggest nation takes **all 12 world firsts within 2.2 days**) and that a big nation takes
every world first under every cost scale tried. The note proposes era-1 costs unchanged, eras 2/3 ×10
(300 / 8,000 / 20,000), a cap of two world firsts per nation per era, the "science path" headline in world 4 = the
first nation to know three era-3 techs (the same "3 of the era" rule the demo already teaches), and V2 delivered by
a one-way authority op (the WideSetRules precedent). Six owner questions.

## 1. What is already decided (do not re-ask)

| Source | Decision | Effect on this note |
|---|---|---|
| r0ze 11-30 09:27 (item ㉑) | "Research eras 2/3: decide after demo play of era 1." Demo first; devnet = world 4 scope (needs r0ze OK). | This note is the "decide" step. |
| Q-I21-3 (a), 12-05 08:55 | Demo stays era 1. Design eras 2/3 for world 4, then ask again. | No demo change. Questions below. |
| Q-I21-4 (a), 12-05 08:55 | Real-world order: unexplored marker → economy → council. Devnet deploy needs a separate r0ze OK. | Eras are science-path program work; where they fit in that order is Q-ERA-6. |
| Q-RS-1 … Q-RS-10 (all recs, r0ze 11-25 08:56) | Among them: Q-RS-2 (a) production multipliers in; Q-RS-4 (a) no headcount factor; Q-RS-5 (a) live catch-up discount; Q-RS-6 (a) era 1 first, eras 2–3 later; Q-RS-7 (a) costs 300/800/2,000 *for the local slice*; **Q-RS-9 (2)** readings of four era-2/3 effects: wallcraft = siege bells +10 %, fortification = keep-take bells +10 %, navigation = village founding cost −10 %, cartography = page fog +1 (page only). | Effects table §4.2 uses these readings. Costs for world 4 are open (Q-RS-7 was the local slice only) → Q-ERA-1. |
| Q-SCI-2 (a) (item21-science) | Demo science win = know 3 of the 4 era-1 techs (= the era step). | Kept. World 4 headline → Q-ERA-3. |
| Q13 E2 / Q14 (design 01 §7) | 30-day passes; science treasury 20 % of entry; one world first pays 5 % (era 1), 10 % (era 2), 20 % (era 3) of it. | Kept (tune after play). |
| 11-23 22:42 | Seasons abolished: continuous world, win conditions are events. | No game end in world 4: "win" = events and titles. |

## 2. What the code has today (code wins)

| Fact | Where |
|---|---|
| 12 techs, eras 1–3, prerequisites (writing←agriculture, wallcraft←masonry, iron←bronze, cartography←roads, currency←writing, fortification←wallcraft+iron, navigation←cartography, administration←writing). Ids are stored; never renumber. | `permutation-rules/src/frontier/research.rs:37-51` (ids), `:70-143` (table) |
| `RESEARCH_V1`: era_cost 300/800/2,000, discount 20 %/other nation (max 3), techs_to_advance 3, **open_eras 1**, effects only for agriculture (+10 % food), masonry (−10 % build time), bronze (−10 % training ore), roads (−5 % travel time). | `research.rs:212-225` |
| `TestAllEras` (rule byte 255): every era open, **no era-2/3 effects**; refused by the program's StartResearch. | `research.rs:186-189, 227-230` |
| Pledge refusal `EraClosed` when `tech.era > world_era` **or** `> open_eras`. | `research.rs:310-330` |
| The world's era **does** step on chain under V1 (`era_after` does not look at `open_eras`): the nation that learns 3 era-1 techs writes `era = 2` and `era_bell[1]`, but era 2 stays closed. | `research.rs:385-402` (`era_after`); `frontier-abi/src/world_index/research.rs:184-220` |
| The rule byte is written **once**, by the Season authority's WideStartResearch (0xDB op 1). There is no op that changes a world's research rule. Ops: start, pause, pledge (0xDA op 8), settle (0xDC op 15), apply (0xDC op 16). | `permutation-frontier/src/proc/wide_research.rs:5-14, 207` |
| Village effect mask = 2 spare bytes (`VillageResearch`: 12 tech bits + faction + rebased); effects read `effective(faction)`; captured villages → 0. All 12 techs already fit. | `research.rs:415` (`VillageResearch`) |
| Verifier does not replay research ops (known gap). | `wide_research.rs:22-24` |
| Science production: Hamlet base 5/h per village, science building +3/h (cost wood 60, stone 60, gold 20). | `permutation-rules/src/frontier/catalog.rs:92-96`; design 02 §5.1 |
| Bell = 600 s, 144 bells/day. | `permutation-rules/src/frontier/travel.rs:28-30` |
| Siege needs `36 + walls/50` bells (+ doctrine extra). | `permutation-rules/src/frontier/siege.rs:50, 83-86` |
| Keep hold: 72 bells in today's presets; **world 4 (`pacing_fast`) = 36 bells** (`KEEP_BELLS_FAST`). | `frontier-abi/src/v2/presets.rs:649, 948, 963-975` |
| Settler (2nd/3rd village) cost food 800, wood 800, stone 400, gold 200. | `catalog.rs:136` |
| `dealt_bps` (army damage dealt) is computed from the faction doctrine at **16** call sites in the program crate (`.dealt_bps(`; 29 non-test lines mention it, 72 with tests). Design 02's "about 15 places" is right. | `git grep -n dealt_bps -- permutation-frontier/src` (e.g. `proc/host.rs:272`, `proc/reveal.rs:1107`, `proc/wide.rs:5578`) |
| Demo: era 1 only, cost 60, win = the era step. | `permutation-gateway/screens/demoscience.mjs:6-37` |
| Local goals judge: science `live: false`; the local research view shows techs `≤ world.era` and `≤ openEras`. Prize payout text 5/10/20 % by era. | `permutation-gateway/src/frontier/world-goals.mjs:48`; `world-research.mjs:15, 37, 76-79` |
| Goal prize program: science is operator-attested with a dispute window "until the game records them". | `permutation-prize/src/goals.rs:130` |

## 3. Precedent from shipped games (2–4 compared)

| Game | How eras / ages work | What we take | Source |
|---|---|---|---|
| **Civilization VII** | Three Ages per game. An Age Progress meter fills a little each turn and more from Legacy Path milestones (science, military, culture, economy). When it fills, **every player transitions at once**; tech/civic trees reset to the next Age's trees; legacy points carry bonuses. | A **world-wide** step that everyone gets at the same time (our world era already works like this). We do *not* reset trees: in a continuous world a reset would erase what late joiners can still learn. | https://civilization.2k.com/civ-vii/game-guide/gameplay/ages-explanation , https://civilization.2k.com/en-GB/civ-vii/game-guide/dev-diary/ages/ |
| **Humankind** | Each empire advances **on its own** after 7 Era Stars (of ~21 per era); stars give Fame (the score). Staying longer in an era earns more Fame. A catch-up gives an extra star when several others have already advanced. | Era goals are **not exclusive** in Humankind (every empire can earn its stars). Supports a cap / non-exclusive option for world firsts (Q-ERA-2). Catch-up for laggards ≈ our discount. | https://humankind.fandom.com/wiki/Era , https://www.gamesradar.com/humankind-tips-guide |
| **Old World** | No era step found (unverified). Techs are drawn as cards: four from the pile, pick one, the rest are discarded — "no golden path". | Shows a tech system can carry choice without eras. Not adopted (our table is fixed by design 01). | https://www.designer-notes.com/?p=1703 |
| **Unciv** (OSS Civ V clone, commit `26e3243`) | Era is **per civilization** = the era of its most advanced researched tech (`TechManager.kt:497-522`); entering an era fires triggers (`moveToNewEra`, `TechManager.kt:436-495`). Catch-up: a tech's cost is divided by `1 + 0.3 × (major civs that know it ÷ civs alive)` (`TechManager.kt:96-103`, used at `:113`). Civ V tech costs by column: ancient 20–55, classical 105–175, medieval 275–485 (`Techs.json:5-229`), i.e. by column means ×≈3.8, then ×≈2.7 per era. | Our 300 → 800 → 2,000 (×2.67, ×2.5) is similar, a little flatter on the first step. Unciv's catch-up is milder (max −23 % at all civs) than ours (−60 % at 3 nations). | https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/core/src/com/unciv/logic/civilization/managers/TechManager.kt#L96-L120 , https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/core/src/com/unciv/logic/civilization/managers/TechManager.kt#L436-L522 , https://github.com/yairm210/Unciv/blob/26e324305685ef7eb742e82354d2bb214c7f151d/android/assets/jsons/Civ%20V%20-%20Gods%20%26%20Kings/Techs.json#L1-L230 |

Difference that matters: every one of these games **ends**. Civ VII's last Age and Humankind's fame race both have a
finish line; WYLLS world 4 has none. So eras here are not "chapters before the end" but **steps of a ladder that a
late joiner must also be able to climb**. That is why this note keeps the trees (no reset), keeps the catch-up
discount, and sizes costs against the 30-day pass instead of a game length.

## 4. The design

### 4.1 What changes between eras

| | Era 1 (live in V1) | Era 2 | Era 3 |
|---|---|---|---|
| Opens when | research start bell | the first nation knows 3 era-1 techs (already on chain) | the first nation knows 3 era-2 techs |
| Techs | agriculture, masonry, bronze, roads | writing, wallcraft, iron, cartography | currency, fortification, navigation, administration |
| Base cost V1 | 300 | 800 | 2,000 |
| **Proposed world-4 cost** (Q-ERA-1 rec) | **300** (unchanged) | **8,000** | **20,000** |
| World-first prize (design 01 §7.2) | 5 % of the science treasury | 10 % | 20 % |
| Effects kind | economy (food, build, ore, travel) | science rate, defence, army strength, sight | gold, keep defence, expansion, storage |
| Who can learn | everyone, any time (prerequisites) | everyone after the era opens | same |

Nothing else changes at an era step: no tree reset, no new resources, no new buildings, no map change. The step is a
world event (receipt `PSR1` era step, already logged) shown on the goals card and in the chronicle.

### 4.2 Effects of the eight era-2/3 techs (world 4 numbers)

| Tech | Design 01 text | Reading (Q-RS-9 (2) where decided) | Knob in code | World-4 number | Build size |
|---|---|---|---|---|---|
| writing | science +10 % | production multiplier (Q-RS-2 (a)) | `net_rate`, as agriculture (`holding.rs:446` (`food_rate` call)) | 5/h → 5.5/h per Hamlet | small (same path as agriculture) |
| wallcraft | wall defence +10 % | **siege bells +10 %** (decided) | `siege::required_bells` extra (`siege.rs:83-86`) | 36 + walls/50 → ×1.1 (e.g. 60 → 66 bells) | small |
| iron | troop strength +5 % | not yet read | `dealt_bps` at 16 doctrine call sites | +5 % damage dealt | **large** (Q-ERA-5) |
| cartography | fog range +1 | **page only** (decided; chain is public) | `web/frontier/map/survey.mjs` `SIGHT`, `fog.mjs` | +1 ring of sight on the page | page only |
| currency | gold +10 % | production multiplier | `net_rate` | gold +10 % | small |
| fortification | keep defence under siege +10 % | **keep-take bells +10 %** (decided; written as 72 → 79) | keep kernel `bells` (`presets.rs:627-630`) | **world 4: 36 → 40** (ceil 39.6), see D-era23-note-1 | small |
| navigation | wide-land claim cost −10 % | **village founding cost −10 %** (decided) | `SETTLER_COST` (`catalog.rs:136`) | 800/800/400/200 → 720/720/360/180 | small |
| administration | storage cap +10 % | village store cap only (design 02 §4.2; Vault untouched) | `Tier::storage_cap` (`holding.rs:135`) | +10 % per tier | small |

Effects reach a village only through WideResearchApply (the keeper, ~11,000 lamports per village per tech per design 02
§10 step 7), as today. A captured village keeps its mask bytes, but its techs count only while the village belongs to the nation stored with them: under another nation it plays without them, and no capture path rewrites the bytes (Q-RS-10 (a); `permutation-rules/src/frontier/research.rs` `VillageResearch::effective`).

### 4.3 The "science path" in world 4

The demo's science win is the era step of era 1 ("know 3 of the era's techs"). World 4 has no end, so science gives
**events**: a world first per tech (prize kind science, operator-attested, 5/10/20 %). This note proposes one
headline on top (Q-ERA-3): **"Science path complete" = the first nation to know 3 era-3 techs** — the same rule
the demo already teaches, one era higher. It is a title/chronicle event (like ⑮ B titles), not a game end.

### 4.4 Interaction with each win path

| Path | Era 2/3 techs that touch it | Net effect | Note |
|---|---|---|---|
| Flag castles (territorial) | wallcraft (siege +10 %), fortification (keep hold +10 %) help the **defender**; iron (+5 %) helps the attacker. | Defender-leaning. A science-leading nation becomes harder to take keeps from. | In a continuous world this can slow map change. Small (+10 %), and everyone can learn it (discount). Watch in local play. |
| Science | writing (+10 % science) | Leader's lead grows slightly: model 52 → 48 h for all 12 at V1. | Small, see §5. |
| Economy (great work by caravan) | currency (+10 % gold), administration (+10 % store), era-1 roads (−5 % travel) | Helps haulers. | Great work is demo-only today; real-world order is Q-I21-4. |
| Exploration (unexplored marker) | navigation (−10 % village cost), cartography (page sight +1) | Faster reach. Sight is advisory only (the chain is public). | Marker is first in the real-world order (Q-I21-4 (a)). |
| World council (diplomacy) | none | none | Council is demo-only; aid laundering etc. is world-4 work (Q-DIP2-10). |

## 5. Numbers from a headless model (no game code changed)

Script: `~/Projects/wylls-grok-state/evidence/era23-design-note/era-model.mjs`, output `era-model-out.txt`.
Six nations shaped from design 02 §5.1: big 10 residents × 3 villages + 1 science building each (240/h),
mid 5×2+1 (80/h), wide 6×2 (60/h), ten 10×1 (50/h), small 3×1 (15/h), solo 1×1 (5/h). Each nation pledges all
science every hour into the open tech with the least remaining cost; real prerequisites, real discount, era step at 3.
**Limits:** no village store cap (2,000), no growth over time, no fighting, no AI preference; a model, not play.

| Costs (era 1/2/3) | writing | cap | era 2 opens | era 3 opens | era-3 world firsts | big: all 12 | ten 10×1: all 12 | solo: all 12 | nations with ≥1 world first |
|---|---|---|---|---|---|---|---|---|---|
| 300 / 800 / 2,000 (V1) | off | – | 4 h | 15 h | 1.1–2.2 d | 2.2 d | 5.1 d | 41 d | **1 (big: 12/12)** |
| 300 / 800 / 2,000 | on | – | 4 h | 15 h | 1.1–2.0 d | 2.0 d | 4.7 d | 38 d | 1 |
| 900 / 2,400 / 6,000 (all ×3) | off | – | 12 h | 1.9 d | 3.3–6.5 d | 6.5 d | 15 d | 124 d | 1 |
| ×3, writing + √(res/10) headcount | on | – | 12 h | 1.8 d | 3.1–6.0 d | 6.0 d | 14 d | 115 d | 1 |
| 3,000 / 8,000 / 20,000 (all ×10) | off | – | 1.6 d | 6.3 d | 11–21.5 d | 21.5 d | 51 d | >400 d | 1 |
| 300 / 2,400 / 6,000 | on | – | 4 h | 1.4 d | 2.7–5.6 d | 5.6 d | 13 d | 107 d | 1 |
| **300 / 8,000 / 20,000** | on | – | 4 h | 4.1 d | **8.6–18 d** | 18 d | 42.5 d | 346 d | 1 |
| 300 / 800 / 2,000 | on | **2/era** | 4 h | 15 h | 1.1–4.7 d | 2.0 d | 4.7 d | 38 d | **2** (big, mid)¹ |
| **300 / 8,000 / 20,000** | on | **2/era** | 4 h | 4.1 d | **8.6–42.5 d** | 18 d | 42.5 d | 346 d | **2** (big, mid)¹ |

¹ The hourly model first gave a third nation (ten) one era-2 first, but only by list order: mid, wide and ten learn
that tech in the same hour (often the same bell). In the real rule, nations that learn a tech at the same bell are all
world firsts (design 01 §3.2), so the honest reading is "at least 2 nations; the catch-up group often ties". An
independent per-bell re-model (verify-pr501) gives 2 nations and 1.0–4.8 d / 8.5–43.2 d for these two rows.

Readings:
1. **V1 costs end the science race in about two days** for a grown nation. With a 30-day pass (E2), science world
   firsts would all be paid in the first pass and the science treasury would then fill with nothing left to pay.
2. **One nation takes every world first** under every cost scale. Cost scale changes *when*, not *who*. The headcount
   factor (√(res/10), floor 1) does nothing at ≤ 10 residents: size comes from villages and buildings.
3. The catch-up discount works: the three middle nations finish all 12 within one hour of each other.
4. A cap of two world firsts per nation per era spreads them to at least two nations (more when the catch-up group
   ties at one bell) and stretches the last era-3 first to about 42.5 days without slowing anyone's learning.
5. writing's +10 % changes the leader's time by about 8 %: small, as design 01 intended.

## 6. Real-world (world 4, on-chain) constraints

1. **Rule byte.** The research rule is set once at WideStartResearch, with no change op. A V2 rule (open eras 3,
   world-4 costs, eight new effect bps) must either exist before world 4 starts research, or be given later by a new
   authority op (Q-ERA-4). Precedent for the later op: the operator's WideSetRules sets the keep-holder rule on an
   existing world (`presets.rs:936-944`, doc comment of `S1_DEVNET_TERRITORY`).
2. **Program changes** (all one devnet upgrade, needs r0ze's separate OK): `ResearchRule::V2` + params; the eight
   effects at the knobs in §4.2 (iron is the large one: 16 `dealt_bps` doctrine call sites, and CU on Reveal was 27,578
   of 28,000 in 11-28 measurements before #280 — re-measure); the keep-hold and siege effects read the defender
   village's mask. Today the program reads the research effect numbers from the constant `RESEARCH_V1`, not from the
   world's rule byte (`proc/holding.rs:464, 839, 992`, `proc/wide_economy.rs:314, 417`, `proc/caravan.rs:321`,
   `permutation-rules/src/frontier/holding.rs:446`); a V2 with its own effect bps needs those sites to get the world's
   rule (one more account), or the effect numbers must stay rule-independent constants.
3. **Mirrors first** (design 02 §10 order): page (`flocalplay-research.mjs`), herald, gateway judge, keeper apply,
   operator AI, and the verifier. The verifier does not yet replay research ops at all; the PR that adds eras should
   close that gap for research (as design 02 §10 recommended for territory + research).
4. **Size/CU:** not measured (no cargo in this run). Design 02 estimated research V1 at +50–90 KB; V2 effects are
   smaller except iron.
5. **Prize:** science stays operator-attested (`goals.rs:130`) until the judge reads `PSR1` receipts; eras add
   10 %/20 % postings (already in the judge text, `world-research.mjs:15`).
6. **World 3 untouched:** no research record there; nothing changes (item21-science §2 gate).
7. **Order:** Q-I21-4 (a) marker → economy → council. Eras are a separate track (science). Local build can run in
   parallel; what goes into which devnet upgrade is Q-ERA-6. **Devnet deploy needs a separate r0ze OK.**
8. **Banked science:** a nation that knows every open tech banks science up to its village store cap (2,000 per
   Hamlet village; 6,000 / 15,000 / 40,000 at Town / City / Stronghold, `holding.rs:135-142`) and spends it the
   moment the next era opens. With era-2 costs of 8,000, a 30-village nation could bank 60,000 — more than all of
   era 2 (32,000). The opener never waits (it opens the era), but the second nation could take three era-2 techs at
   one bell. If Q-ERA-4 (b) were chosen, the world era is already 2 under V1, so every nation's bank would be spent
   the moment V1 → V2 lands: the burst would hit all nations at once, not only the second one. Design 02 §5.4 kept this as catch-up; with ×10 costs it is worth a local look (no question yet).

## 7. Build order if the questions are answered (all local first)

1. Rules: `ResearchRule::V2` + params; host tests (cost, era gate, effects, cap if adopted).
2. Program: effects (writing, currency, administration, navigation, wallcraft, fortification; iron per Q-ERA-5); the
   rule-change op if Q-ERA-4 (b).
3. Mirrors: page/judge/keeper/AI/verifier (verifier research replay).
4. `play-local --wide` research with V2; r0ze plays locally (t341u).
5. localnet P-run with world-3-shaped state + the new .so.
6. deploy-preflight → **r0ze OK** → devnet upgrade → StartResearch / the rule-change op (only if Q-ERA-4 (b); no such op exists yet) on world 4.

## 8. Owner questions (also in `~/Projects/wylls-grok-state/inbox/2026-12-05-0937-era23-questions.md`)

**Q-ERA-1 — Costs of eras 2/3 in world 4.**
(a) V1 300 / 800 / 2,000. (b) all ×3. (c) **era 1 300, era 2 8,000, era 3 20,000.** (d) all ×10.
**Rec (c).** Basis: §5 — V1 ends every world first in ~2 days; (c) keeps era 1 fast for newcomers (hours) and puts
era-3 world firsts at 8.6–18 days, inside one 30-day pass, so the science treasury pays across its life. (d) also
slows era 1 (first era-1 tech 13 h instead of 2 h). Civ V (Unciv `Techs.json`) grows ≈ ×3.8 then ×2.7 per era; our jump is
larger on purpose because there is no end.

**Q-ERA-2 — One nation takes every world first.**
(a) Keep (a race; others catch up through the discount). (b) **Cap: a nation can be world first for at most 2 techs
per era**; it still learns the rest, the world first (and prize) goes to the next nation to learn it.
(c) Non-exclusive era milestones (every nation that reaches an era gets a title; prize split), Humankind-style.
**Rec (b).** Basis: §5 — 12/12 to one nation in every variant; with (b) at least 2 nations get firsts (more when the catch-up group
ties at one bell) and the last era-3 first moves to about 42.5 days, with nobody learning slower. The cap must also say
how ties count (does a shared same-bell first count toward a nation's 2?). (c) changes the prize model (design 01 §7) more.

**Q-ERA-3 — What is the "science path" headline in world 4?**
(a) Only the per-tech world-first events (design 01). (b) **Also "science path complete" = first nation to know 3
era-3 techs** (title + chronicle, no game end). (c) The era-2 and era-3 openings are the headlines.
**Rec (b).** Basis: the same "3 techs of the era" rule the demo already teaches (Q-SCI-2), one era higher, so the
player learns one rule; titles follow ⑮ B (no win/prize effect beyond the per-tech prizes).

**Q-ERA-4 — How does world 4 get rule V2?**
(a) Start world 4's research directly with V2 (needs all era-2/3 effects built and verified first).
(b) **Start with V1; add a one-way authority op V1 → V2 later** (refuses any other change).
(c) V2 at start with era 2 locked until an announced bell.
**Rec (b).** Basis: science can start in world 4 without waiting for eight effects; matches Q-RS-6 (a) "era 1 first";
the WideSetRules keep-holder op is the precedent for changing a rule on a live world.

**Q-ERA-5 — iron (+5 % troop strength).**
(a) **Build as designed, after measuring CU headroom on the wide Reveal/clash paths.** (b) Replace with a one-place
knob (e.g. training time −10 %). (c) Drop iron's effect (learnable, no effect).
**Rec (a), with (b) as the fallback if CU headroom is too small.** Basis: `dealt_bps` is computed at 16 doctrine call sites
(design 02's ~15 is right); Reveal was at 27,578/28,000 CU before #280. Design 01 is owner-adopted, so change it only if it
does not fit.

**Q-ERA-6 — When do eras go on chain, relative to Q-I21-4 (marker → economy → council)?**
(a) After the council (last). (b) Bundled with the marker's upgrade. (c) **Build locally in parallel; ship in
whichever world-4 upgrade comes next after r0ze plays it locally.**
**Rec (c).** Basis: local work does not block the marker; each devnet upgrade already needs a separate r0ze OK, so
bundling is decided at that OK.

## 9. Doc ↔ code discrepancies found

- **D-era23-note-1** Q-I21-3 text and Q-RS-9 (2) say fortification = keep hold "72 → 79". World 4 uses
  `KEEP_BELLS_FAST = 36` (`presets.rs:948`), so +10 % = 40 there. 72 → 79 is right only for 72-bell worlds.
- **D-era23-note-2** Design 01 §5.2 table still says wallcraft "wall defence +10 %", fortification "keep defence
  under siege +10 %", navigation "wide-land claim cost −10 %"; the adopted Q-RS-9 (2) readings are siege bells,
  keep-take bells and village founding cost. The table was not annotated.
- ~~**D-era23-note-3**~~ Withdrawn (verify-pr501): design 02 §4.2's "about 15 places" for iron's knob is right — 16
  doctrine call sites compute `dealt_bps` in `permutation-frontier/src`. An earlier draft of this note said 61 lines.
- **D-era23-note-4** `research.rs:17` says eras 2–3 become learnable "under a later rule byte", but the rule byte is
  written once at WideStartResearch and no op changes it, so an existing world cannot get a later byte without a new op.
- **D-era23-note-5** On chain the world era steps to 2 under V1 (`era_after` ignores `open_eras`) while era 2 stays
  closed; docs describe "era 2 opens" as one event. Harmless but surprising: a page that shows `era` must also show
  `openEras` (the local view does, `world-research.mjs:76`).
