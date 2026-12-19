# Battle playback (WYL-16)

r0ze, 2026-12-07 (inbox `2026-12-07-2021-r0ze-characters-effects.md`): battles should look different from one another and
have more going on. Item 1 of that note is a **playback**: an existing battle result, shown as a short
move → attack → hit → kill sequence. It is visual only. No damage, balance or rule number changes.

## What it is

When a person asks for a clash by name, it plays as the short playback. That covers a notice's 見る / View, the turn
card's 見る, the notification list, the report's 戦いを再生 / Replay battle, and the inspector. The playback is the
existing scene (`people/battle.mjs`) with the same figures, the same record and the same numbers. Only the clock is bent
(`people/warp.mjs`, `PLAYBACK.knots`):

| real s | scene s | beat |
|---|---|---|
| 0.00–0.50 | 1.2–2.2 | **move**: the lines step in (the full scene's 1.2 s emergence from the mist is left out) |
| 0.50–1.30 | 2.2–3.85 | **attack / hit**: three exchanges, 0.27 s apart, each held 34 ms (two frames) |
| 1.30–1.60 | 3.85–4.15 | **kill**: the deciding blow at the scene's own pace, so its 70 ms hit-stop is 70 ms on screen |
| 1.60–2.30 | 4.15–5.5 | the fates play out (falls, retreat, the holder's standard, outcome plates) |
| 2.30–3.20 | 5.5 (still) | the result stands, with the record's losses and outcome |
| 3.20–3.50 | 5.5–7.0 | the scene's own exit |

The sequence takes **2.3 s**, inside the brief's limit of 2.5 s. After it, the result stays up for 0.9 s so the numbers
can be read, then leaves. A scene the page stages on its own (this turn's results, auto-play) keeps the 戦いの演出 /
Clash scenes pace it had before.

**Skip**: the playback can be skipped with the Skip button, with Escape, or by pressing the map. Skipping removes what
is still to come (particles, shakes and sounds are tagged per staging, `fx.cut(tag)`; the sounds through their own
gains, `fx/audio.mjs cut`). The result then shows at once for 1.1 s and leaves through the same 0.3 s exit, and a
camera that flew to the clash comes back 0.9 s after that. The button is a real `<button>` of the page, not part of the aria-hidden
`#fx-hud`. It sits in the bottom-right corner of the free stage (clear of the scene's centred block) through `fx.free().place`, so it is never drawn over the HUD or the goal
card, in line with the strict caption rule of #541/#542.

**Reduced motion** (the system's `prefers-reduced-motion: reduce`, or the player's 動きの演出 / Motion effects =
Reduced): the result is shown at once, with no movement, particles or shake, and there is no Skip. **Effects off**:
only the two loss numbers and the title.

**Screen shake** has its own on/off switch, under More → Settings → 画面の揺れ / Screen shake (`FS.ui.shake`, `'on'` |
`'off'` as in the other WYL-16 pieces, default `'on'`; `fx/motion.mjs shakeOn`). Turning shake off leaves the travel and the particles in place.

## Truth

`people/playback.mjs playbackBeats(scene)` lists the beats using the scene alone. The scene itself is built from the
CLASH record the page already holds (`map/ownclash.mjs recordScene`): its inputs, the province before, and the
province right after the turn made from the record's own outcome (recomputed by the page's kernel and held to the
record's outcome digest). Without the kernel, the page's reading of the province counts only while it is still the one
right after that turn (no later clash, the report's rule), and a host gone from it is not known unless the turn's
destroyed count covers it — a host bounced or retreated off the tile is gone from the roster too, and was once staged
as fallen (verify-pr577b F-1). The numbers
behave as follows:

- Each hit shows the scene's running total of losses (`LOSS_BY_HIT`). The kill shows the record's own losses per side
  (whole troops: before − after).
- The figures that fall are the ones `battlePlan` lets fall. A side the record shows at 0 has every figure down by the
  kill.
- The outcome is `battleVerdict`'s, read from the record's fates.

The record does not say who struck whom or in what order. The three exchanges are staging, as in the full scene: who
wins each one follows `exchangeWinners`, from the losses. Tests: `permutation-gateway/test/web-frontier-wyl16-playback.test.mjs`
(P1–P7). The browser check is `permutation-gateway/demo/wyl16-playback-check.mjs`; it compares the numbers the playback
draws with the report's.

## Why these choices (sources)

- **Make the impact the slow part and everything around it fast; keep a short hit-stop.** Nijman, *The Art of
  Screenshake* (INDIGO Classes 2013, https://www.youtube.com/watch?v=AJdEqssNZ-U, 18:02) describes "sleep" on a hit of
  about 20 ms, "nobody really notices it". Here the exchanges hold for 34 ms (two frames at 60 Hz) and the deciding
  blow for 70 ms.
- **One big shake, on the blow that decides the fight.** Hicks, Dickinson, Holopainen & Gerling, *Good Game Feel: An
  Empirically Grounded Framework for Juicy Design* (DiGRA 2018, https://doi.org/10.26503/dl.v2018i1.936):
  - A4 Feedback Coherence: "Does feedback reflect the importance of the event?"
  - Juice should "direct the players attention, not divide it" (p. 8).
  - Warns against "too much screenshake" (pp. 8–9).

  So in the playback the exchanges only nudge (2 / 2 / 2.5 px, 120–130 ms) and the kill is the one big shake
  (6 px, 220 ms). The full 7 s scene keeps its own 3 / 4 / 5 / 7.5 px.
- **Shake shape.** Eiserloh, *Math for Game Programmers: Juicing Your Cameras With Math* (GDC 2016,
  https://www.youtube.com/watch?v=tu-Qe66AvtY) says to drive shake by trauma², use smooth noise instead of per-frame
  random numbers, and use translation in 2D. The engine already does this: amplitude × (1 − k)² on `noise1`, translation
  only, never on the HUD (`fx/engine.mjs shakeAt`).
- **A switch to turn shake off.** Nijman (32:17): Nuclear Throne needed an option to disable shake because "some people
  were getting really nauseous". WCAG 2.2 SC 2.3.3 *Animation from Interactions*
  (https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html): "Motion animation triggered by
  interaction can be disabled". See also MDN `prefers-reduced-motion`
  (https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion).
- **Open-source turn-based and hex games compared.** Only the ideas and the numbers are taken. No code is copied. The
  licences are listed so it stays that way.

  | Game | Licence | What it does (file) | What we take |
  |---|---|---|---|
  | Battle for Wesnoth | GPL-2.0-or-later | Default melee attack runs from −150 ms to +150 ms: the lunge goes out 0 → 0.6 hex in 150 ms and back in 150 ms, so the hit lands at t = 0. On a hit, the defender gets a red 0.5 blend for 2 × 75 ms. A death fades out over 600 ms. ([src/units/animation.cpp L560–590 @7650a88](https://github.com/wesnoth/wesnoth/blob/7650a88df0b40cd0ee1d2e72cbdfcf5cd74909f0/src/units/animation.cpp#L560-L590)) | anticipation → contact → recovery around a single hit frame; a short tint on the struck side (our `HIT_TINT`, two frames) |
  | Unciv | MPL-2.0 | The attacker lunges 10 units toward the target in 0.3 s with sine easing and returns in 0.3 s. The struck unit tints red for 0.2 + 0.2 s. A red "−N" rises over 1.2 s, and the health bar shrinks over 0.5 s. ([BattleTableHelpers.kt L29–217 @4f9e44e](https://github.com/yairm210/Unciv/blob/4f9e44ec9dc9727f2ae1a04e667d671981afbcf9/core/src/com/unciv/ui/screens/worldscreen/bottombar/BattleTableHelpers.kt#L29-L217)) | a short, eased approach before the number; the number counts up as a running total |
  | freeciv-web | AGPL-3.0 | An explosion sprite plays only on a kill: 5 frames × 5 steps, frame-counted, so its timing depends on the frame rate. ([packhand.js L1000–1018](https://github.com/freeciv/freeciv-web/blob/c19ce060fadc99663f8aba3652ca94b07174467c/freeciv-web/src/main/webapp/javascript/packhand.js#L1000-L1018)) | the biggest effect is kept for the kill. We do **not** count frames: our cues run on the effects clock, so they are frame-rate independent and can be frozen or rewound |
  | tween.js | MIT | Penner's easings (`Cubic.Out`, `Back` s = 1.70158). ([src/Easing.ts](https://github.com/tweenjs/tween.js/blob/09f2a635d7021d4f0c6be50a182ebc5be79ee2ba/src/Easing.ts#L45-L197)) | the same standard curves as our own `fx/ease.mjs` (`outCubic`, `outBack`); nothing is vendored |

## Art direction, fonts, sound

- **Art.** The playback draws the game's own painted miniatures (`docs/frontier/art/units/README.md`, style A) and
  the existing contact, dust and spark vocabulary of `fx/README.md`. No new art.
- **Fonts.** The brief asks for Cinzel + Inter. The repository loads neither: titles use the Mincho / Georgia serif
  stack and the UI uses the system sans (see the discrepancy in the report). The Skip button uses the page's own
  `.btn` style.
- **Sound.** The same sounds, still muted by default; a skip silences the ones still to come.

## Framing and the camera (wyl16-panlimit, owner #577 P-4 (a))

A playback is framed in the part of the map the HUD leaves free while it plays, wherever the clash is, including the
outermost open ring.

- **A flight is not held by the pan's limit.** The limit (`map/camera.mjs clampCentre`: the cloud sea never takes more
  than about a third of the picture) applies to a person's pans, wheel and keys only. `map.flyTo` carries no clamp, so
  the page's flight to the clash and the effects layer's own (`fx/battle.mjs`, `flyTo(to, ms, { exact: true })`) end
  exactly where the scene asks, also past the limit.
- **Replay pressed in a report.** The report is a dialog in the middle of the map. It used to be still open when the
  scene measured its stage, so the scene was aimed at the strip under the dialog (y ≈ 998 on a 900 px screen) and
  played half under the dock, on any tile. `app.mjs playBattle` now leaves the report once the clash is read and there
  is a scene, and draws the page without it, before the flight and the staging. This happens in the same stretch as
  the request's validity check (no second wait). `battleFrame` measures the free stage afresh (`fx.free(true)`) instead
  of taking the answer of up to a quarter of a second ago.
- **After the playback** the camera goes back to where it was (`hud/camkeep.mjs`, unchanged). When there is no way back
  and the camera is still where the scene's flights left it, `map.settleInside()` brings a view that rests past the
  limit back inside it, with the same short settle a released drag uses. A place the player went to meanwhile is
  theirs and is left alone.

- **The HUD steps back while it plays** (owner Q-W16L-1 (a), 2026-12-08 06:20). From the moment the camera flies to
  the clash until it comes back, `app.mjs` `playbackQuiet` (`hud/playquiet.mjs`) sets `html[data-playback]`: the goal card, the
  Travelers (`#demo-trav-list`) / Relations chips, the camps chip and the notices (`#feed`) fade to 12 % and take no presses (frontier.css), and a
  phone's sheet folds to its handle (it is set to its peek and the peek is held to the handle's height). Before this a
  replay at 667 × 375 played wholly under the More sheet. The sheet goes back to the height it had, unless the player
  moved it meanwhile; a change of world under the scene restores everything too. The Skip button is in `#fx-hud` and
  stays. No transition, so reduced motion looks the same.

Tests: `permutation-gateway/test/web-frontier-wyl16-panlimit.test.mjs` (L1–L6). The browser check is
`permutation-gateway/demo/wyl16-panlimit-check.mjs`.
