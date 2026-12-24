# Battle aftermath on the tiles (WYL-16)

r0ze, 2026-12-07 (inbox `2026-12-07-2021-r0ze-characters-effects.md`, item 2): "battle aftermath that stays on tiles for a while (debris, scorched ground, damaged castles, riderless mounts)". Visual only: no damage, balance or other number changes.

Code: `permutation-server/web/frontier/fx/aftermath.mjs` (installed by `fx/stage.mjs installStage` through `fx/aftermath-load.mjs`, which loads it as a chunk of its own on idle or at the first battle and replays the bus events heard before — lazy-budget-2). Tests: `permutation-gateway/test/web-frontier-aftermath.test.mjs`. Demo sample: `?fx=aftermath` (laid at the page's own turn; `&fxage=N` makes every sample mark N turns older; `&fxmotion=reduced`). Real play-through check: `permutation-gateway/demo/smoke.mjs --camps` (the camp the guest clears keeps its aftermath mark).

## What is drawn, and from what

Every mark is read from the scene the page already builds from the clash record (`people/battle.mjs battleScene`). The marks follow the clash record, not the scene setting (owner Q-VPR576-1 a). Every way the page reads a clash reports its scene on the bus as `aftermath {scene, world, turn}`:
- `app.mjs playBattle`, for a scene it stages, and also for one it does not stage because it is off screen. A staged scene is reported again as `battle {play}`, and its marks appear when its 7 s phase has played.
- `tickFeed` → `recordMarks` → `layAftermath`, for the viewer's own battles of the turn when "Clash scenes: only on request" is set. The page then stages no scene and never calls `playBattle`, so `layAftermath` reads the clash record and builds the same scene for the marks alone (verify-pr576b F2).
- `clashTold`, for a battle in the viewer's province: its report is read for the notice line, and the scene is reported when it is not staged (scenes off, or a battle among other nations). `turn` is the page's own turn; the page also sends `turn:known {turn}` once, at its first turn before any toll, so the marks' age is right after a reload.

| Mark | When | Layer | Lasts (turns of age) |
|---|---|---|---|
| Scorched ground: 3–4 overlapping soft soot blots + ash flecks, seeded by the record id; bigger and darker for each repeat battle on the tile (`depth` 1–3) | any tile where troops were lost or a side was destroyed | ground pass (under trees, buildings, hosts) | 0–5 |
| Debris: broken spear shafts, round shields lying flat in the cloth of a side that lost men, helmets; count = 1 + log2(1 + losses), 2–7 | the same | over the props, under the hosts | 0–4 |
| Riderless mounts: the token art's own horse (`people/units.mjs riderlessHorse`, the horse the riders sit on) with an empty saddle and the losing side's saddle cloth; one per cavalry side (Horseman, Knight) that lost riders, two if it was destroyed, at most 3 | cavalry losses the record states | over the props, under the hosts (upright on the tilted board, `fx/draw.mjs stood`) | 0–2 |
| Damaged castle: soot multiplied over the walls, a fallen-stone pile at the foot, a thin smoke column | a village tile or a keep whose defenders took losses | over the props | 0–4 (smoke 0–1) |
| Burnt-out camp: charred tent poles over the scorch | a camp destroyed | over the props | 0–4 |

A side whose losses the record does not give (`after: null`) adds no horse and no debris. A mark under fog (`unopened` / `distant` / not in sight) is not drawn, the same rule as idle life (`fx/idle.mjs`). Nothing is drawn at the far view (hex radius < 22 screen px).

## Never over the HUD, units or labels

The marks are painted only inside the map's tile painter (`fx.onPaint('ground' | 'over')`): the ground pass is the map's `between` hook, the over pass is `map/sprites.mjs fxOver`, called after the props and before "pass 2b: hosts on their tiles". Hosts and people are drawn after them; the map's words lie on the flat label canvas above; the HUD is DOM over the viewport. The module adds no top-canvas, screen or HUD effect and touches no DOM (both pinned by the test). A standing host on a marked tile covers the middle of the mark; debris and horses lie on the tile's rim so they show beside it.

## How long: N = 6 turns, faded by the turn

* **Age counts from the turn the marks first show** (`shown`), not from the clash's own turn (verify-pr576 F1, owner A-3 a: 6 turns). The page hears of a clash a turn or two after it was fought (the clash of turn 49 is announced at turn 51 in the demo) and stages it for 7 s; counted from turn 49 the marks first showed at age 3, so horses and smoke never reached the screen. Now `shown` = the page's turn when it builds the scene, moved on to the page's turn when a staged scene ends (a toll during the 7 s does not age it). A clash already 6 or more turns old when the page first builds it (an old report's 見る) lays nothing new.

* **Hold 2 turns.** A keep is fought over two turns (`map/ownclash.mjs`: the arrival's clash, then the next turn's); the battle's turn and the next look the same, so the two read as one battlefield.
* **Then one equal step a turn** (0.8, 0.6, 0.4, 0.2) and gone at age 6. In the natural world a turn is 10 min (`docs/frontier/PLAY-LOCAL.md`), so a battlefield stays about an hour — a player who checks in once an hour still finds it; in the walletless demo (12 s turns) it is about 72 s, long enough to see it after the result card sequence and the next turn's notices.
* **Layers leave in order** (after Mindustry's decals, opaque most of their life, then gone — here in stages, so the tile reads as a battlefield that is being cleared): smoke shows at ages 0–1, horses 0–2, debris and walls 0–4, the scorch 0–5.
* **By the turn, not the clock.** Between two turns the picture is still: the marks never ask the map for a frame (no timers, no animation loop), and reduced motion shows exactly the same static marks. Only the smoke column drifts, in full motion, when the map repaints anyway (idle life asks ~6 frames a second at the near view); in reduced motion it stands still. Effects "off" hides the marks, as every decoration (`fx/motion.mjs`).

## Sources and the approaches compared

* Hicks, Dickinson, Holopainen & Gerling, "Good Game Feel: An Empirically Grounded Framework for Juicy Design", DiGRA 2018 (https://dl.digra.org/index.php/dl/article/view/936). Used: **E4 Ambient Feedback** ("feedback about the state of the world that is available without explicit player input", framework table p. ~11) — the marks tell where fighting happened without opening a report; **D4 Meaningful Actions** ("consequences within the game"); **thematic coherence** (renamed from "worldness", p. ~12) — the marks reuse the map's own art (the token horse, the soot colours of the camp fire, the nation cloth colours); and the paper's warning that redundant juice becomes **overwhelming** (Table 5, p. ~9) — hence still, low-contrast marks under everything rather than more motion.
* Jan Willem Nijman (Vlambeer), "The Art of Screenshake", 2013 (https://www.youtube.com/watch?v=AJdEqssNZ-U): **permanence** — what a fight leaves (shells, bodies) stays on screen. The only written list of the talk's steps I could reach is a community recreation's list naming "Permanence" (DK Liao, itch.io; the page now answers 404) and the Game Developer write-up (https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games), which describes the 30 tweaks but does not list this one; the citation is to the talk itself.
* OSS, compared (no code copied; both are GPL-3.0, this repo is MIT):
  * **OpenRA `SmudgeLayer`** (https://github.com/OpenRA/OpenRA/blob/bleed/OpenRA.Mods.Common/Traits/World/SmudgeLayer.cs, GPL-3.0): per-cell scorch/crater sprites in a terrain sprite layer drawn under units; a new hit on a smudged cell **deepens** it (`Depth`++ up to the sequence length); optional smoke on creation; smudges are permanent until removed. Taken: one mark per cell, repeat hits deepen it (`depth` 1–3), drawn in the ground layer.
  * **Mindustry `Decal` / `Fx.decal`** (https://github.com/Anuken/Mindustry/blob/master/core/src/mindustry/entities/comp/DecalComp.java, GPL-3.0): pooled, not serialised entities on `Layer.scorch` (under units) with a lifetime (3600 ticks = 60 s by default) and alpha `1 − curve(fin, 0.98)`: fully opaque, then a short fade at the very end. Taken: a lifetime and a hold-then-fade, marks kept in memory only; changed: the lifetime is counted in game turns (the game's own clock), not frames, and the fade is in steps so the picture is still between turns.
  * Considered and not taken: per-frame tweened fades (Unciv's libGDX `Actions` / Interpolation in its battle table, MPL-2.0, https://github.com/yairm210/Unciv) — a fade by wall-clock would need a repaint loop for an hour-long mark and would not hold still in reduced motion.
* Wylls art direction: the effects brief `docs/frontier/ux/UX-DESIGN.md` §8 (rules of the house in `permutation-server/web/frontier/fx/README.md`: driven by a real record, seeded by its id, context-tolerant, nothing in reduced motion travels) and the art pack's own figures (`people/units.mjs` horse, nation fills from `people/avatar.mjs`). No separate "visual style" document exists under `docs/` (see the run report).

## Cost (measured, walletless demo, 7 marks in view, the map forced to repaint every frame for 5 s)

Headless Chromium 1208 with the GPU (Metal) on the owner's Mac, `devicePixelRatio` 2 (1440×900) and 3 (390×844); `book.painted.ms` times the two painters themselves:

| View | Frames/s with marks | Frames/s without | Painters per frame |
|---|---:|---:|---:|
| 1440×900 | 120.0 | 121.7 | 0.29 ms |
| 390×844 | 120.8 | 121.8 | 0.23 ms |
| 390×844, CPU ×4 slower | 92.7 | 97.7 | 1.14 ms |

(120 = the display's refresh: every frame within budget; no frame over 33.4 ms at 1×.) Without the GPU (software raster) the base map itself runs ~17 frames/s under a forced repaint at 1440×900@2× with or without marks — the marks are not the cost there either.

## Open

* A real **damaged castle sprite** (a ruined variant of the village and keep art) needs new art in the pack; until then the damage is an overlay (soot, fallen stones, smoke) on the existing building. Question for r0ze in the run report.
* The screen-shake switch was added by #575, #576 and #577 alike. `fx/motion.mjs` here holds the union of the three APIs (`SHAKE_LEVELS`, `setShakeSource`, `resolveShake`, `shakeWanted`, `shakeOn`), so the PR that lands second deletes its own copy of that block and keeps its call sites. The settings row, its handler, `fui.mjs` `shake` ('on' / 'off'; `false` reads as off) and the `startFx` wiring are the same in all three.
* The marks live in the page's memory: a reload shows none until the next battle (owner A-2 a, 2026-12-07 22:40: no reload persistence). Overlay only, no damaged sprites (A-1 a); effects "off" hides the marks (A-4 a).
