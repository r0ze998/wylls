// How large a host's figure stands on its tile, and how it lives while it stands (WYL-16 (3), owner r0ze 2026-12-07:
// "こういうキャラとから演出とか欲しいな" — the units of the reference fill most of a hex and breathe while they wait).
//
// SIZE. A host's miniature (people/minis.mjs) is drawn so that its larger side fills HOST_FILL of the hex it stands on:
// its height against the hex's drawn height (2 R × FLATTEN), its width against the hex's width (√3 R). The figures'
// own extents are measured from the sheets (MINI_EXTENT: the opaque, non-shadow pixels of every nation's cell, both
// families), so a rider is not drawn larger than a footman only because its horse is long. Before, every host was drawn
// 0.66 R tall (× the near view's boost): a footman filled about half a hex. Where the tile already shows something —
// a village (its houses, the viewer's own at its HERO spots), a building of the buildings-on-tiles slices — or where two
// or three nations share the tile, the figure is drawn smaller (HOST_SHARE), so the houses and the other figures stay
// readable. (Prior art, compared in the PR: Battle for Wesnoth draws a unit as a 72 px sprite on a 72 px hex — the
// unit fills its hex — and its HP bar at a fixed offset inside the hex (src/units/drawer.cpp, GPL-2.0); Unciv sizes a
// unit's sprite group to the whole tile (core/.../tilegroups/layers/TileLayerUnitSprite.kt, MPL-2.0). No code is copied
// from either: only the proportion is taken.)
//
// IDLE. A standing figure breathes: a slow vertical stretch about its feet (with a smaller opposite squash across, so
// its volume holds — the squash-and-stretch principle), each figure on its own phase and period, so a row of hosts never
// pulses in step; a rider's horse also shifts its weight now and then (the sheet's step frame for a moment, a hair of
// sideways sway). Like the land's idle life (fx/idle.mjs) it is a pure function of the clock and the figure's own
// phase: no state, the same picture for the same time. Amplitudes are a few per cent — "juice" that supports the
// picture without hiding it (Hicks, Dickinson, Holopainen & Gerling 2018, "Good Game Feel: An Empirically Grounded
// Framework for Juicy Design", DiGRA 2018, doi 10.26503/dl.v2018i1.936: juice "needs to be applied to game elements
// strategically as to not overwhelm the player"; its framework's C4.B "Supplementary feedback" is "subtle additional
// feedback" — an idle breath says nothing new, so it must stay small). Wesnoth's idle animations play on a random 20–40 s timer per
// unit and can be switched off in its preferences (src/units/animation_component.cpp get_next_idle_tick): the
// occasional weight shift here follows that "rare, random, per unit" rhythm (HORSE_SHIFT). The breath's curve is the
// sinusoidal in-out ease (Penner's equations as in tween.js Easing.Sinusoidal.InOut, MIT), written closed-form.
//
// REDUCED MOTION. Nothing breathes or shifts unless motion is full (fx/motion.mjs: the system's prefers-reduced-motion
// and the player's "Motion effects" setting, the calmer of the two): the figure then stands still on its first frame.
import { RADIUS, FLATTEN } from '../../map.mjs';
import { motion } from '../fx/motion.mjs';
import { MINI_CELL_U } from './minis.mjs';

/**
 * A host's figure fills this share of its hex on the flat plane (its larger side: height against the hex's height, width
 * against its width). The figure stands upright on the tilted board (map/tilt.mjs) while the hex lies on it and is
 * foreshortened, so on the screen it fills more — and by a different amount per kind, because MINI_EXTENT is one box
 * per kind for both sheet families and no sheet's figure is exactly that box. Drawn pixels (verify-pr575 / -575b,
 * 1440×900, a host alone on open ground, the figure's opaque height over the drawn hex's height; the kinds the demo
 * stands): the demo's sheets (units/@1x|@2x) at zoom 1 — spearman 72, scout 79, knight 80, settler 87, pikeman 101 %;
 * at the nearest zoom (2.2) — scout 76, spearman 78, knight 81, settler 94, pikeman 107 %. The handover pack
 * (units/mobs-v1) at zoom 1 — spearman 61, pikeman 61, scout 66, knight 66, settler 78 %; at 2.2 — 62–84 %. Beside a
 * village, on a building or on a shared tile: 47–62 %. (wyl16-units-check.mjs U1's 76–96 % is this constant times
 * MINI_EXTENT on the projected hex — a computed number, not the drawn pixels. Owner r0ze 2026-12-07 22:40 kept the
 * build as it is; Q-VPR575B-1 (a): the build stays, the written numbers are the measured ones.)
 */
export const HOST_FILL = 0.72;
/**
 * The drawn size is scaled by this where the tile is shared: `village` a village or a building stands on it (its houses
 * stay readable), `two` / `three` nations' hosts stand on it side by side.
 */
export const HOST_SHARE = Object.freeze({ village: 0.66, two: 0.8, three: 0.68 });
/**
 * The figures' extents in a sheet's cell (shares of the cell): `[height, width]` from the feet's ground line up / across,
 * the larger of the two sheet families (the earlier units/@1x and the handover pack units/mobs-v1/@1x), every nation.
 * Measured 2026-12-07 (wyl16-units; opaque pixels, alpha > 200, the baked black shadow left out).
 */
export const MINI_EXTENT = Object.freeze({
  spearman: [0.531, 0.237], archer: [0.45, 0.237], horseman: [0.638, 0.563], pikeman: [0.512, 0.337],
  crossbowman: [0.431, 0.256], knight: [0.638, 0.731], scout: [0.45, 0.237], settler: [0.419, 0.237],
});
const HEX_H = 2 * FLATTEN, HEX_W = Math.sqrt(3);

/**
 * A host token's height (world px, the `s` of paintToken / paintMini) on a tile of radius `R`: its figure fills
 * HOST_FILL of the hex, scaled by HOST_SHARE where the tile is shared. `groups` 1..3, `village` a village or a building
 * stands on the tile.
 */
export function hostSize(kind, { R = RADIUS, groups = 1, village = false } = {}) {
  const [h, w] = MINI_EXTENT[kind] ?? MINI_EXTENT.spearman;
  const s = R * HOST_FILL * Math.min(HEX_H / (h * MINI_CELL_U), HEX_W / (w * MINI_CELL_U));
  const share = village ? HOST_SHARE.village : groups >= 3 ? HOST_SHARE.three : groups === 2 ? HOST_SHARE.two : 1;
  return s * share;
}

/**
 * The figure's top over its feet (world px) for a token of height `s`, by MINI_EXTENT: where its pill sits
 * (map/plates.mjs) and how far up the host's press area reaches (map/fmap.mjs hostAt). As MINI_EXTENT is one box per
 * kind, the pill is a little over a spearman's head and a pikeman's pike crosses it (verify-pr575 D-2).
 */
export function hostTop(kind, s) {
  const [h] = MINI_EXTENT[kind] ?? MINI_EXTENT.spearman;
  // (the extent runs from the base's lower rim, MINI_FOOT_DROP of a cell under the feet, to the figure's top)
  return Math.max(0, h - MINI_FOOT_DROP) * MINI_CELL_U * s + s * 0.04;
}
/** How far the base reaches under the feet' anchor, in shares of a cell (measured with MINI_EXTENT: 0.825 − 0.74). */
const MINI_FOOT_DROP = 0.085;

/** The breath: a period of BREATH_S[0]..[1] seconds per figure (a resting soldier about 15–20 breaths a minute). */
export const BREATH_S = Object.freeze([3.0, 4.2]);
/** How far a breath stretches the figure up (share of its height) and squashes it across. */
export const BREATH_AMP = Object.freeze({ up: 0.016, across: 0.007 });
/** A rider's horse shifts its weight about every `every` seconds (± half), for `hold` seconds, swaying `sway` of the token's height. */
export const HORSE_SHIFT = Object.freeze({ every: 7, hold: 0.32, sway: 0.012 });
const RIDERS = new Set(['horseman', 'knight']);
const TAU = Math.PI * 2;
const frac = x => x - Math.floor(x);

/**
 * How a standing figure lives at clock time `t` (seconds): `{sx, sy, dx, frame}` — its stretch across and up about its
 * feet, its sideways sway (share of its height) and the sheet frame to show (0 standing, 1 the step frame). `phase`
 * 0..1 is the figure's own (people/units.mjs provinceTokens gives every token one). Still (`{1, 1, 0, 0}`) unless motion
 * is full, or `still`.
 */
export function hostIdle(t, phase = 0, kind = 'spearman', { still = false, level = null } = {}) {
  if (still || (level ?? motion()) !== 'full' || !Number.isFinite(t)) return { sx: 1, sy: 1, dx: 0, frame: 0 };
  const ph = frac(phase), period = BREATH_S[0] + (BREATH_S[1] - BREATH_S[0]) * frac(ph * 7.31);
  // the sinusoidal in-out ease, as a loop: 0 → 1 → 0 over one period (Easing.Sinusoidal.InOut on the way up and back)
  const k = frac(t / period + ph), b = 0.5 - 0.5 * Math.cos(k * TAU);
  let sy = 1 + BREATH_AMP.up * b, sx = 1 - BREATH_AMP.across * b, dx = 0, frame = 0;
  if (RIDERS.has(kind)) {
    // a weight shift: once per window of `every` s (its start in the window by the figure's phase), the step frame for `hold` s
    const win = HORSE_SHIFT.every * (0.5 + frac(ph * 3.17)), u = frac(t / win + ph * 1.9) * win;
    if (u < HORSE_SHIFT.hold) { frame = 1; dx = HORSE_SHIFT.sway * Math.sin((u / HORSE_SHIFT.hold) * Math.PI); }
    sy = 1 + BREATH_AMP.up * 0.7 * b; sx = 1 - BREATH_AMP.across * 0.7 * b;
  }
  return { sx, sy, dx, frame };
}
