# Diplomacy path: effects and tiles (walletless demo)

r0ze 2026-12-07 23:41 (inbox `2026-12-07-2342-r0ze-path-effects-and-tiles.md`, `2026-12-07-2345-r0ze-path-effects-priority-by-morning.md`):
more presentation for each win path, tile design included. This page covers the **diplomacy** path (the world council).
It changes **only what is drawn**: no rule, balance or number changes. Code: `permutation-gateway/demo/src/diplomacyfx.mjs`.
Tests: `permutation-gateway/test/web-frontier-demo-path-diplomacy.test.mjs`. Browser check: `permutation-gateway/demo/path-diplomacy-check.mjs`.

## Where it reads from

- The world's diplomacy log, through `live.diplomacyLog()` (`screens/demodiplo.mjs`). This log only grows, so the module
  reads just the new entries every 700 ms.
- The goal record, through `live.goal()` (where caravans stand, truces, the streak, the player's pledge). It is read when
  the log has moved, ~350 ms after a press on the goal card, and at least every 3 s.
- It never writes anything. The test freezes every input and checks the council state's JSON is the same afterwards.
- A page's first read shows the still marks but plays nothing. This follows fx/README: nothing plays for what a page
  finds when it opens.

## What plays (each one comes from a real record)

| Record | Player's own | Another nation's |
|---|---|---|
| `aid` (caravan leaves) | ripple + the material's particles + tag "Aid on the road → X" | small ripple + a few particles |
| `delivered` | flash in the receiver's colour, coins, tag "Aid reached X", "+N favour" | flash, a few coins |
| `truce` | olive ripples on both nations' castles, leaves at the middle, tag "Truce: A – B" | ripples, a few leaves |
| `truce-kept` | brass ripple + leaves at the middle, "+N favour" | ripple + leaves |
| `truce-broken` | ember ripple + shards, tag "Truce broken: A – B" | ripple + shards |
| `favour-back` | "−N favour" over the player's castle | — |
| pledge (vote, +1 vote, vote against) | a sigil in the player's colour (brass for +1, ember for against) flies from the player's castle to the target and lands with a ring + tag | — |
| `session` (the council) | every nation's ballot flies at once from its castle to the nation it named, 90 ms apart. The chosen castle then gets a brass flash, a ring in its colour, coins and a standard raised. If it is the player's nation, a 3 px / 160 ms shake (full motion only). | same |
| (after a session) | fix-rwp's `#demo-council` banner, when it is on the page, gets a laurel border (CSS). Otherwise the engine's banner says "World council — X chosen (k/need)", or "nobody chosen (3 nations needed)". | |
| `elected` | coins and a wide ring over the elected castle (the result screen is the page's own) | same |

Sounds go through `fx.sound` (`shimmer`, `bell`, `seal`). They are silent while the page's sound is muted, which is the default.

## The tiles (still marks)

These are painted with the map via `fx.onPaint('ground')`, so they have no animation loop of their own. Their geometry
is worked out once per record change, and painting creates no new objects. They show in every motion level because they
are state, not motion.

- **Council seat:** the nation holding a council streak gets a brass laurel wreath round its castle tile, on a flat brass
  glow, with the streak shown as pips under it (k of need). The player's own seat is brighter. The seat follows the
  chosen nation (⑭: no fixed centre). path-tiles' council-site art stands beside the same castle (`map/pathtiles.mjs`).
- **Peace mark:** while a truce holds, an olive dashed arc runs between the two nations' castles, with a dark bed under it
  so it shows on parchment. Both castle tiles get a calm olive rim. The arc's middle is left to path-tiles' `peace` banner tile.
- **Gift road:** a dashed brass line, also on a dark bed, from an aid caravan to the receiving castle. The player's own is
  brighter. The caravan's own dot is drawn by goalhud.mjs.

## Motion levels (`fx/motion.mjs`)

- **full:** everything above.
- **reduced:** no ballot flight (each sigil fades in where it lands), no particles, no shake. The ripples and flashes use
  the engine's 200 ms reduced form.
- **off:** no motion. The engine still shows its information effects plainly (captions, the favour numbers, the banner),
  as for every effect on the page.

## Research

- Hicks et al. 2018, "Juicy game design: understanding the impact of visual embellishments on player experience"
  (CHI PLAY '18): event feedback should match the size of the act. Here the player's own acts get the loud form and
  other nations' acts a quiet cue.
- Vlambeer / Jan Willem Nijman, "The art of screenshake" (2013): a small, short shake, kept for the big moment only (the
  council choosing the player).
- Civ VI World Congress and Civ V's United Nations: the vote is its own moment with a result. Old World: event cards
  placed on the map. Humankind: era-star moments.
- OSS, compared (no code copied):
  - Unciv `InfluenceTable.kt` (MPL-2.0, commit 6a3903066102): city-state influence drawn on the city button, coloured by
    relationship. This is why favour and seat feedback sit on the map, at the castle.
  - freeciv `client/text.c` (GPL-2.0): the diplomatic state is shown on every foreign tile. This is why the peace mark is drawn on the land.

## Choices (★ = built) and open questions

See `reports/path-diplomacy.md` (the manager compiles them into `reports/path-effects.md`).
