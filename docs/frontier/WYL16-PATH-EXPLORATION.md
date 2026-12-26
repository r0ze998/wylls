# WYL-16 path effects — EXPLORATION (walletless demo)

Owner request: r0ze 2026-12-07 23:41 「それぞれさらに演出などほしいね」「タイルのデザインも含めて」「そこ注力してガッツリやって」「朝までにほしい」
(inbox `2026-12-07-2342-r0ze-path-effects-and-tiles.md`, `2026-12-07-2345-r0ze-path-effects-priority-by-morning.md`).
Built on the ★ options without waiting for answers (as instructed); the open questions are at the end.

**Visual only.** No rule, balance, number or save change. Code: `permutation-gateway/demo/src/pathexplore.mjs` (new),
one hunk in `goalhud.mjs` (`markerSvg` delegates to the new standard), one block in `page-app.mjs` (start).
Tests: `permutation-gateway/test/web-frontier-path-exploration-fx.test.mjs`; live check in `demo/smoke-exploration.mjs`.

## Research (what the choices rest on)

| Source | What we take |
|---|---|
| Hicks, Dickinson, Holopainen, Gerling 2018, *Good Game Feel: An Empirically Grounded Framework for Juicy Design* (DiGRA) — https://dl.digra.org/index.php/dl/article/view/936 | Juice should be *responsive and coherent with the event*: each effect is tied to one real game event and scaled by importance (own plant/loss/founding big; rival events small; a quiet held turn tiny). |
| Hicks, Gerling, Dickinson, Vanden Abeele 2019, *Juicy Game Design: Understanding the Impact of Visual Embellishments on Player Experience* (CHI PLAY) | Embellishment helps when it does not hide information: banners/tags carry words (shown even with Effects off); decoration is skippable. |
| Jan Willem Nijman (Vlambeer), *The Art of Screenshake* (2013 talk) | Shake as punctuation, short and rare: 3 px/160 ms on the player's plant, 6 px/220 ms on the player's loss, 5 px/200 ms on founding; never on routine turns (owner Q-W16R-8: shake ON by default). |
| Civilization VI/VII (newly revealed tiles fade in; wonder/"Eureka" moments get a banner), Old World (event moments as cards), Humankind (era moments), Manor Lords (calm, diegetic feedback) | Newly revealed land should *announce itself, then become ordinary map* (shimmer → settle); the decisive moment (founding) gets a banner; ordinary progress stays diegetic (a ring on the ground, not a popup). |
| OSS, ideas only (no code copied): `crempp/threejs-hex-map` (MIT) — Civ-style two-tier hex fog; `yairm210/Unciv` (MPL-2.0) — tile fog states; Wesnoth fog (GPL-2.0, wiki.wesnoth.org/Fog); tldraw fog-of-war example (tldraw licence) — fog cleared per shape on a canvas | Our map already has a two-tier fog and a per-tile dissolve (`map/survey.mjs` reveals, `map/chart.mjs paintReveal`) and a reveal shimmer (`fx/stage.mjs playReveal`). We **add** to those (edge mist, settle rim) instead of a second fog system. |

## What was built (each item: event → effect)

1. **Fog lifting** — bus `reveal` (map/survey.mjs `reveals`, the map's own dissolve times): the fresh tiles that border
   still-unseen land shed 3 parchment-white `mist` puffs each, pushed toward the fog (≤ 10 edge tiles per reveal): the
   clouds part outward from the host's new sight. Particles = the engine's fixed pool.
2. **Explored-tile design: shimmer, then settle** — same event: one ground effect over the whole fresh patch: a wave of
   warm light crosses it along the map's light diagonal (0.55 s, 60 ms rise per tile), each tile keeps a brass survey rim
   (`#f0d48a`) that settles to the plain map over 3.5 s. ≤ 120 tiles; precomputed corners, quantised colour strings
   (no per-frame allocation).
3. **Unexplored marker tile design (standard)** — the marker keeps its cairn / pole / pennant silhouette (the launcher's
   canvas copy `map/goalmarker.mjs` and the recs1m3 test pin those paths) and gains: a dashed sky-blue survey ring lying
   on its tile (sky blue = the colour of exploration everywhere, `map/actions.mjs`), a brass finial, a compass-star
   emblem on the pennant (gold when held, grey when not), and while held the **hold as an arc** round the ring in the
   holder's colour (20/65 → 31 % of the ring). Static SVG: no animation cost. The map's own labels (a village's name
   plate, a host's pill) step round the standard and its "n/65" count as round the HUD, or are left out that frame
   (fix-rpe, Q-RPE-4: `map.setMarks`, fed by goalhud.mjs `markerMarks` from the map's camera each frame).
4. **Holding counter feedback** — once a turn (bus `bell`) while the player holds the marker: a small ring pulse in the
   player's colour (no words); at half the hold a stronger pulse + sparks + tag "Halfway: 33 / 65"; in the last 5 turns
   the tag "N turns left".
5. **Marker won / lost moments** — from the world's own exploration log entries (`planted`, `lost`, `contest`, `founded`):
   * player plants: ripple + sparks in their colour + ground dust ring + shake 3 px + banner "Marker planted — Hold it for 65 turns";
   * rival plants: ripple + sparks + tag (ember if it took the player's marker);
   * player loses: red ring + grey shards + smoke + shake 6 px + banner (loss) "Marker lost — X drove you off after N turns";
   * contest on the player's marker: sparks + tag "The marker is contested";
   * founding: double ripple + coins (player) / sparks (rival) + shake 5 px + banner "Unexplored land founded — Win path: Exploration"
     (then the existing result screen).
   Nothing after the game's result (the result screen speaks); nothing old after a reload.

**Settings.** Effects full: all. Reduced (setting or `prefers-reduced-motion`): no particles, travel or shake; rings and
the settle rim fade in/out in 200 ms; no sheen. Off: only banners and tags (they are information). Audio: none added
(the engine's sounds stay behind the page mute, muted by default). Fonts unchanged.

**Perf.** Desktop 1440×900 headless, same machine, before (origin/main 8ca9f376c) vs after: see the PR / report for the
numbers (idle and panning equal within noise). Effects are event-driven: between events the fx frame loop is idle.

## Choices made (★ = what was built)

* C1 ★ add to the existing reveal (edge mist + settle rim) rather than replace the dissolve; alt: a new fog shader.
* C2 ★ settle time 3.5 s; alt 2 s / 6 s.
* C3 ★ keep the cairn+pennant silhouette, add ring/arc/emblem (consistent with the launcher copy and current art);
  alt: a new Blender-rendered standard sprite (style A pipeline) — not done tonight, see Q-PEX-2.
* C4 ★ hold arc on the marker (graphic counter) next to the existing "held/hold" tag; tag text unchanged.
* C5 ★ banners only for the player's own plant / loss / founding; rival events are tags.
* C6 ★ shake 3 / 6 / 5 px (plant / loss / founding), never per turn.
* C7 ★ halfway + last-5-turns tags; quiet turns get only a ring.
* C8 ★ no sound added (muted-by-default rule; sound pass can come later).
* C9 ★ the launcher's canvas marker (`map/goalmarker.mjs`, local test worlds) left as it was (demo only tonight).

## Open questions for r0ze (★ = default already built)

* Q-PEX-1 新しく見えたタイルの「キラッ→落ち着く」は 3.5 秒でよい？ ★(a) 3.5 秒 (b) 2 秒 (c) 6 秒
* Q-PEX-2 未踏の印のデザイン：★(a) 今の石塚＋旗に「測量の輪・進み具合の弧・羅針の星」を足す (b) Blender で新しい旗印スプライトを作る（style A）
* Q-PEX-3 守っている間の毎ターンの合図：★(a) 小さな輪だけ（半分・残り5ターンで文字） (b) 毎ターン「+1」の数字 (c) なし
* Q-PEX-4 ローカル（ランチャー）の未踏の印にも同じデザインを入れる？ ★(a) 今はデモだけ (b) 両方
* Q-PEX-5 ライバルが印を立てた・失ったとき：★(a) 小さな札だけ (b) バナーも出す
