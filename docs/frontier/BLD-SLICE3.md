# Buildings on tiles: slice 3 plan (design note, no code)

Status: **PLAN ONLY. Nothing is built by this note.** Written 2026-12-06 against main `a50263617` (slice 1 = #508 and
slice 2 = #511 are merged; the live walletless demo has them). The design is `BUILDINGS-ON-TILES.md` in draft PR #505
(branch `grok/bld-design`, not on main). Owner answers used: Q-BLD-2..14 (12-05 12:37), BLD-I1..I6 (14:04, 15:32),
Q-BLD-S2-1 (a) (17:00), Q-V508-1 (a) (18:08), Q-LP66-1..4 all (a) (12-06 07:00). New questions are Q-BLD3-1..8 (§6).

All file:line references are to main `a50263617`. Web paths are under `permutation-server/web/frontier/` unless they
start with another folder.

## 日本語の要約

- スライス 1・2 で「マスを選んで建てる」「地形の得」「造幣所・書庫のとなりの得」「ほかの国も同じ決まり」「ターンの +15」までは main に入っています。
- #505 の設計のうち、まだ main にないもの（§1）：ほかの国の建物の絵（決まりだけあり、絵なし）、レンズの各マスの数字バッジ、「ここに建てる／戻る」の 2 段階、建設中の足場 3 段階、完成の光がそのマスに出ること、遠くから見たときの簡単な絵、古いセーブの移し替え、チェーン側（Build は種類だけ）。
- 初めての人が分からないこと（§2、loop-play66）：カードは基本の数字だけで「どのマスが得か」が押すまで見えない／「いちばん良い」の理由がない／マスが満杯のとき何も出ない／スマホ縦では光るマスが一覧の下に隠れる／「近くのマスを取る」をねらえない。Q-LP66-1〜4 は 07:00 にすべて (a) と答え済みですが、まだ誰も作っていません。
- 候補は 5 つ（§3）：**A 分かるようにする**（Q-LP66-1〜4 の答え＋カードの行＋内訳）／**B 地図で見える**（ほかの国の建物の絵・足場・完成の光・遠景）／**C レンズ v2**（各マスのバッジ・2 段階）／**D 決まりを増やす**（バランスが変わる）／**E チェーンの計画**（devnet のプログラム変更が要る。測るだけ）。
- **推奨は A**（ページだけ。プログラムも devnet も変えません）。次に B。E は Q-BLD-12 のとおり別の OK が出るまで作りません。
- r0ze さんへの質問は Q-BLD3-1〜8（inbox `2026-12-06-0852-bld-plan-3-questions.md`）。Q-LP66-1〜4 は別件（答え済み）で、ここでは聞き直していません。

## 1. What the #505 design still lacks on main

"Has" = what main has now, with evidence. "Lacks" = the design's wording that is not built.

| # | design item (#505) | on main now (evidence) | lacks |
|---|---|---|---|
| G1 | §5.2 every lit tile carries a forecast badge ("+15 food"); the best tile has a gold edge | The lens is `pickTile` kind `build` (`map/picktile.mjs:30`, `app.mjs:2260-2261`). The number is shown for **the cursor's tile only** (map note, `app.mjs:2254`) and in the list card's rows (`hud/plots.mjs:101-115`). | badges on the other lit tiles; a "best" mark on the map itself |
| G2 | §5.3 two steps: tap selects, a short card with **Build here** / **Back**, because the tile is permanent | One tap, click or Enter builds: `app.mjs:2260-2278` (the pick's answer goes straight to `ACTIONS.build`), list rows `plot-here` `app.mjs:4388`. Nothing on the lens says the building cannot move. | the confirm step, or a line that says "cannot be moved" (Q-BLD3-2) |
| G3 | §3.3 "every bonus is shown in the lens before the player commits and **in the village card after**" | The build card row prints the base rate only: `screens/holding.mjs:488-496` (`c.perHour`). `plotBestLine` ("Best tile: Grassland +15/h" / "No free tile") exists at `hud/plots.mjs:74-78` and **has no caller**. The world sends the bonus split `parts` (`permutation-gateway/screens/liveworld.mjs:1454`); **no page code reads it** (only `o.bonus`, `hud/plots.mjs:25`). | the card line; a breakdown ("12 + 3 grassland + 3 wheat") anywhere |
| G4 | T1 a staked plot whose scaffold rises in 3 steps (stakes → frame → roof) with the ring timer | One picture (stakes + scaffold + ring) for the whole build: `map/tilebuild.mjs:145-162`. Only while the **first** copy is under way: with a finished copy the tile shows that level and no scaffold (`map/sprites.mjs:1536-1543`, `done > 0`). | the 3 steps; a scaffold while level 2/3 is under way |
| G5 | T2 the completion effect on the building | The `built` moment is keyed by the **village's site** (`people/moments.mjs:67`), and `build_complete` plays at that tile (`fx/sheetfx.mjs:323`). Read from code; not checked in a browser in this run. | the effect on the building's own tile |
| G6 | T3 level-up picture | Level 2/3 art exists for all six kinds (`map/tilebuild.mjs:50-140`). | nothing marks the turn a level is gained (same root as G5) |
| G7 | T7 / §3.4 the other nations' plots and buildings are drawn on their land while in sight | The rule and production exist: `npcPlotBuild` (`permutation-gateway/screens/liveworld.mjs:1412-1426`). The world can list them: `nationPlots` (`liveworld.mjs:2221`) — **no caller on the page**. The map draws plots of the active (own) village only (`map/sprites.mjs:1525`). PLAY-DEMO §5a says "their tiles are not drawn on the map yet" (`docs/frontier/PLAY-DEMO.md:784`). | the drawing; a fog rule for it (Q-BLD3-5) |
| G8 | §4 / S1 far-zoom simplified building pictures | At far zoom no tile building is drawn (`map/sprites.mjs:1462`, `!far && plotsBy`); below zoom 0.75 the village annexes come back (`map/sprites.mjs:54`, `:1513`), as Q-BLD-13 decided. `tilebuild.mjs` has no far variant. | simplified far pictures (the annexes cover the need in part) |
| G9 | §6 old saves: buildings placed once by the best-tile rule on load | `H.plots ??= []` (`liveworld.mjs:1383`). No migration code found. What a save made before #508 shows after reload was **not checked**. | the migration, or a check that it is not needed |
| G10 | §5.6 phone: bottom sheet **and** "the map tap still works" | The list exists (`hud/plots.mjs:101-115`). On 390×844 every lit tile is under the list card (loop-play66 BREAK-1). Q-LP66-4 = (a) decided, not built. | lit tiles in sight on a portrait phone |
| G11 | T6 turn pulse on every own building tile | Built: `fx/stage.mjs:129-140`, emitted at `app.mjs:4059-4060`. On a 390×844 phone the toll's notice covers the village and most "+N" are hidden (verify-pr511 §3, D-verify-pr511-2). | visibility on a portrait phone |
| G12 | Q-BLD-8 the other nations earn the same bonuses | In code (`liveworld.mjs:1416-1421`). Measured: 13,600 rival placements, bonus 0 in every one on the fixed map (verify-pr511 §1). | a case where it pays (rule/balance; Q-BLD3-6) |
| G13 | Q-BLD-6 Mint adjacency measured | Built (`fplots.mjs:67-93`). The balance harness never builds a Mint (bld-impl-2 "Remaining gaps"); only unit and world tests cover it. | a play measurement of the Mint half |
| G14 | Q-BLD-5 Mine on Iron +2 | In the rule (`fplots.mjs:61`) and unit tests (`permutation-gateway/test/web-frontier-demo-plots.test.mjs:29`, `:111`). No Iron tile was in reach in 10 live games (loop-play66 "Remaining gaps"). | a play check |
| G15 | Q-BLD-7 buildings go with a captured village | Plots live on the Holding and nothing moves them (`fplots.mjs:205-211`). The demo world captures no villages, so the case does not exist. | nothing to build until villages can be captured in the demo |
| G16 | (implied) a built tile says what stands on it | No tile-card code reads plots: the only page readers are `controller.mjs`, `app.mjs`, `hud/plots.mjs`, `hud/rulebook.mjs`, `map/board.mjs`, `map/sprites.mjs`. | a line on the tile card ("Farm, level 2: Food +30/h") |
| G17 | "later": devnet / on-chain (Q-BLD-12) | `plots: true` only in `permutation-gateway/demo/src/boot.mjs:112`. The program's Build names an item only (`permutation-frontier/src/proc/holding.rs:778-800`); the rules' `Holding` has no plots (`permutation-rules/src/frontier/holding.rs:365-392`). | everything on chain; needs a separate OK |
| G18 | the design doc itself | `docs/frontier/PLAY-DEMO.md:755` and `fplots.mjs:1` point at `docs/frontier/BUILDINGS-ON-TILES.md`, which is only in draft #505. | the file on main, or other links (Q-BLD3-8) |

Built and matching the design (no gap): W2 land and reach (`fplots.mjs:134-156`), one kind per tile and level 3
(`fplots.mjs:176-178`), terrain bonus numbers (`fplots.mjs:56-63`), adjacency (`fplots.mjs:81-93`), best-tile order
(`fplots.mjs:188-193`), quick buttons on the best tile (`app.mjs:2279`, `:4393`), keyboard and screen-reader line
(`hud/plots.mjs:62-70`), refusal texts (`hud/plots.mjs:80-91`), copy counting from plots (`map/board.mjs:337-342`).

## 2. What a first-time player still cannot understand about tiles

From loop-play66 (10 full live games on #508; slice 2 was not live then) and verify-pr511. The "decided" column says
whether an owner answer already covers it.

| # | what the player meets | source | decided? |
|---|---|---|---|
| N1 | The build card says "Farm Food +12/h". That one tile gives 15 and another 12 is visible only after pressing Build. | LP66 "First-time player", G3 | partly: Q-LP66-1 (a) puts "Best tile: …" on the row |
| N2 | A row says "Grassland · Food +15" with no reason. The player cannot tell why this plains gives 17 and that one 14 (Wheat). The placed toast drops the resource too. | LP66 nit-3, G3 | no (Q-BLD3-3) |
| N3 | Four rows with the same number, one marked "Best". For Mint and Library every row ties. | LP66 | yes: Q-LP66-3 (a) "Best: nearest" |
| N4 | Following "Best" for the Quarry took Borealis's only forest tile, the Lumber camp's only +3. | LP66 k1 | yes: Q-LP66-3 (a) |
| N5 | Build pressed with no free tile: nothing happens on screen. "While you wait" keeps offering that building. | LP66 BREAK-4 | yes: Q-LP66-1 (a) |
| N6 | "Claim a tile nearby" to make room, but the claim takes a tile 5 hexes away; the player cannot aim. | LP66, `controller.mjs:1312` | yes: Q-LP66-2 (a) |
| N7 | Portrait phone: "Press a lit tile on the map" while all lit tiles are under the list. | LP66 BREAK-1 | yes: Q-LP66-4 (a) |
| N8 | A build row is disabled with no reason when the queue is full. | LP66 nit-5 | no (small; in scope A) |
| N9 | "Build: Mine" in "While you wait" builds at once on the best tile; the same words on the card open the lens. A keyboard player gets the first without knowing. | LP66 nit-2 | no (Q-BLD3-4) |
| N10 | JA: the toast says 学術, the goal card says 科学, for the same thing. | LP66 nit-4 | no (Q-BLD3-7) |
| N11 | Sideways phone: 5 chips, 2 whole, the title half under the top HUD. | LP66 `meas-j2.txt` | no (in scope A) |
| N12 | The "+15" at the turn is mostly hidden on a portrait phone. | verify-pr511 | no (in scope A or B) |
| N13 | Nothing says a building can never be moved before the one tap that places it. | G2 (read from code; not a loop-play finding) | no (Q-BLD3-2) |
| N14 | The Mint/Library neighbour rule is told only inside their own lens; the card does not say a Library wants neighbours. | slice 2 was not live in LP66; read from `hud/plots.mjs:42-45` | not play-checked yet (loop-play67 should) |

Not seen by any play run yet: the scaffold art while building, a town's radius-2 land, Iron tiles, the floater's fold
of more than 6 tiles, slice 2 on the live demo.

Q-LP66-1..4 are answered (all (a), inbox `2026-12-06-0700-r0ze-lp66.md`) and no run has been given them: `fix-lp66`
was told not to build them (its brief predates the answers) and covers only BREAK-3 (#522).

## 3. Candidate scopes for slice 3

Effort is an estimate from the size of slices 1 and 2 (each one worker run plus one verify run). None of it is measured.

### A. Explain the tile (recommended)

- **What:** build the four answered items Q-LP66-1..4 (a); put the best tile's rate on each build-card row (use
  `plotBestLine`); show where the number comes from in the lens rows and the placed toast ("12 + 3 grassland + 3
  wheat", from `parts`, which the world already sends); say why a full-queue row is disabled; sideways chip row and
  title in sight; the turn "+N" in sight on a portrait phone; a line on the tile card for a built tile (G16).
- **Player value:** the player sees, before pressing, that tiles differ and why. Covers N1–N8, N11, N12, G3, G10, G16.
- **Chain / program:** none. Page and the demo's in-page world only. Devnet and local play do not show plots.
- **CU / size risk:** none on chain. Page text only.
- **Balance risk:** one item. Q-LP66-3 (a) changes the tie order of `plotOptions` (`fplots.mjs:192`), which the quick
  buttons and the other nations also use. It can only move ties (equal bonus), but adjacency depends on where
  buildings stand, so the 4,080-game before/after run must be repeated. Q-LP66-2 (a) (nearest free tile) makes claims
  add building land, which the scripted players may or may not use.
- **Tests:** unit tests for the new tie rule (the k1 forest case), the card line and the breakdown words; smoke-plots
  extended: no-free-tile press shows a visible refusal, portrait 390×844 has at least one lit tile not covered, claim
  lands within 3; race-side-check, cover-keys, S0; balance before/after on the same seeds; independent Playwright
  play-through EN/JA at 390×844, 667×375, 1440×900, muted.
- **Effort:** about one worker run (3–4 h) and one verify run (2–3 h).

### B. The map shows it

- **What:** draw the other nations' buildings on their land (G7); scaffold in steps and for level 2/3 (G4); the
  completion effect on the building's own tile and at a level-up (G5, G6); simplified far-zoom pictures (G8).
- **Player value:** r0ze's 11:34 aim, "the map changes every turn": rivals visibly build, own tiles visibly grow.
  It explains nothing about the choice itself (N1–N8 stay).
- **Chain / program:** none. Page only; `nationPlots` already exists in the demo world.
- **CU / size risk:** none on chain. Page risk: drawing cost with six nations' plots at tile zoom on a phone (measure
  frame time before/after), and fog: rival buildings must follow the fog rules (Q-BLD3-5).
- **Balance risk:** none (drawing only).
- **Tests:** a unit test that fogged tiles carry no rival building; art capture near/far for the six kinds × three
  levels × own/rival; frame-time probe; smoke-plots: completion effect at the building's tile; Playwright play-through.
- **Effort:** about one long worker run (4–6 h) and one verify run (2–3 h).

### C. Lens v2

- **What:** a forecast badge on every lit tile and a "best" mark on the map (G1); the confirm step or a "cannot be
  moved" line (G2, Q-BLD3-2); quick buttons named differently from the card's (N9, Q-BLD3-4).
- **Player value:** the map itself carries the numbers on desktop; the permanent choice is announced. On phones the
  list already carries the numbers, so the gain there is small.
- **Chain / program:** none.
- **CU / size risk:** none on chain. Page risk: badges at 11 px (the Q-TP-5 floor) on small hexes may collide; a
  confirm step adds a tap to every build, against Q-BLD-11's fast flow.
- **Tests:** badge overlap probe at each size; keyboard path (Enter, Enter); smoke-plots updated for two steps.
- **Effort:** about one worker run (3–4 h) and one verify run.

### D. More to decide (rule change)

- **What:** make placement matter more: e.g. let the other nations' bonus be real (G12), a use for Horses tiles, a
  cap or bonus per village tier. Every item is a new rule.
- **Player value:** unknown until designed; the present rule already gives 6 kinds a reason to choose.
- **Chain / program:** none while demo only; each new rule widens what a later chain version must carry.
- **CU / size risk:** none now.
- **Balance risk:** high. Slice 2's one adjacency rule moved science win rates by +12 to +27 points (bld-impl-2).
  Every item needs owner options first and an 8,160-game run.
- **Tests:** as slice 2 (unit, world probe, balance gate, independent seeds).
- **Effort:** design questions first; then about two worker runs.

### E. Chain plan: Build with a tile (measure only)

- **What:** a written plan and local measurements for the program: `Build { item, tile }`, plots stored with the
  village, terrain read from the province, the bonus in production. No devnet, no deploy.
- **Player value:** none now. It is the only path for devnet players to ever place buildings.
- **Chain / program:** **a devnet program change** when built: new instruction data, a larger or second account for
  the plots (`Holding` has no room for them today, `permutation-rules/src/frontier/holding.rs:365-392`), every reader
  of the account updated (keeper, herald, verifier, resident tools, page), and a world upgrade. Q-BLD-12 (a) says
  devnet keeps today's pictures until a separate OK; the next world-4 upgrade already carries research eras (#507).
- **CU / size risk:** real and unmeasured. Build's budget row is 23,500 CU (`frontier-abi/src/v2/budgets.rs:75`); the
  research work measured 27,634 of 28,000 on its worst row (STATE 12-05 16:03), so headroom is small in this program.
  A tile check adds a land test, a terrain read and a plots scan to Build; the `.so` grows; the CU tables are the
  limits clients request, so they must be regenerated with the same build profile.
- **Tests:** svm-tests CU rows for Build before/after on a local build; account-size and rent numbers; a kernel
  transcription test (the demo's `fplots.mjs` against the Rust rule).
- **Effort:** plan and measurement about one worker run with cargo (4–6 h). The implementation itself is several
  worker-days and is not proposed here.

## 4. Recommendation

**Slice 3 = A (explain the tile).** Reasons: four of its items are already decided by r0ze and unassigned; it is the
cheapest; it needs no program or devnet change; and loop-play66 shows the choice is built but a newcomer cannot read
it. B (the map shows it) is the natural slice 4 and is independent of A, so the two can run in parallel if workers
are free. C waits for Q-BLD3-2 and Q-BLD3-4. D waits for a design round. E stays behind Q-BLD-12.

Before A starts: loop-play67 should play slice 2 on the live demo (N14 and the Mint are unplayed), and one check of a
pre-#508 save (G9).

## 5. Doc ↔ code discrepancies found while writing

- **D-bld-plan-3-1:** design §5.3 says a second step ("Build here" / "Back") because the tile is permanent; code
  builds on one tap (`app.mjs:2260-2278`). PLAY-DEMO §5a describes the one-tap code correctly.
- **D-bld-plan-3-2:** design §3.3 says the bonus is shown "in the village card after"; the card shows the base rate
  (`screens/holding.mjs:488-496`). Same root as D-loop-play66-6.
- **D-bld-plan-3-3:** design §6 says old saves are migrated on load; no such code (`liveworld.mjs:1383`).
- **D-bld-plan-3-4:** design T2 puts the completion effect on the building; code plays it at the village's site
  (`people/moments.mjs:67`, `fx/sheetfx.mjs:323`). Read from code only.
- **D-bld-plan-3-5:** `docs/frontier/PLAY-DEMO.md:755` and `fplots.mjs:1` name `docs/frontier/BUILDINGS-ON-TILES.md`
  as the design; the file is not on main (draft #505).
- **D-bld-plan-3-6:** design §5.2 badges on every lit tile; code shows the number for the cursor's tile and in the
  list (`app.mjs:2254`). bld-impl-1 reported this as a remaining gap.
- **D-bld-plan-3-7:** this run's brief calls Q-LP66-1..4 open; STATE and inbox `2026-12-06-0700-r0ze-lp66.md` record
  all four as answered (a) at 07:00. Not a code discrepancy.

## 6. Questions for r0ze

In `wylls-grok-state/inbox/2026-12-06-0852-bld-plan-3-questions.md`, each with options and a recommendation:
Q-BLD3-1 scope of slice 3 · Q-BLD3-2 one tap or two for a permanent building · Q-BLD3-3 show the bonus breakdown ·
Q-BLD3-4 name of the quick buttons · Q-BLD3-5 fog rule for rival buildings · Q-BLD3-6 rivals' bonus is always 0 ·
Q-BLD3-7 JA word 科学 / 学術 · Q-BLD3-8 what to do with the #505 design file. Q-LP66-1..4 are separate and answered.
