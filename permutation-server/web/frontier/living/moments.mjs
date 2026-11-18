// The living map's moments (workstream 07, living/): what happens once because a record arrived, played once.
//
//   training   by the rules a training is over as the order is taken (the troops are in the reserve at once), so
//              there is no "being trained" to show. The TRAIN record has this one moment: a figure of the unit that
//              was trained comes up the gate road and goes in at the village's gate. One figure a record, whatever
//              the number (the number is on the reserve's tag); never a column, never a loop.
//
// A moment is an effect of the page's effects engine (fx/engine.mjs `add`, the top layer: over the board, in its
// world space, on the effects clock), so it stops with the clock, is left out with effects off, and stands still with
// motion reduced.
import { FLATTEN, RADIUS } from '../../map.mjs';
import { villagePlace } from '../map/plates.mjs';
import { standing } from '../map/tilt.mjs';
import { VILLAGE } from '../map/village.mjs';
import { zoomBoost } from '../people/crowds.mjs';
import { MINI_KINDS, paintMini } from '../people/minis.mjs';

/** How flat a village's ground is drawn (map/village.mjs). */
const F = FLATTEN * 0.8;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = k => k * k * (3 - 2 * k);

/** Where the gate of village tile `u` stands (world px): the near middle of its ring (map/village.mjs: the gate is at the ring's front). */
export function gateOf(u) {
  const pl = villagePlace(u), tier = Math.max(0, Math.min(3, u?.tier ?? 1));
  return { x: u.x + pl.x, y: u.y + pl.y + VILLAGE.ring[tier] * F * RADIUS * pl.scale };
}

/** The entry of a trained unit: seconds in all, the share of them it walks, where it starts from the gate (hex radii) and how far in it goes. */
export const TRAIN_ENTRY = Object.freeze({ dur: 2.4, walk: 0.76, from: Object.freeze({ x: -0.72, y: 0.82 }), into: 0.1, height: 0.86 });

/** Where the figure of a training's entry is at `k` (0..1 of the moment): `{x, y, alpha}`; `gate` world px. */
export function trainEntryAt(gate, k) {
  const w = smooth(clamp01(k / TRAIN_ENTRY.walk));
  const x0 = gate.x + RADIUS * TRAIN_ENTRY.from.x, y0 = gate.y + RADIUS * TRAIN_ENTRY.from.y, y1 = gate.y - RADIUS * TRAIN_ENTRY.into;
  const alpha = k < 0.08 ? k / 0.08 : k > TRAIN_ENTRY.walk ? clamp01(1 - (k - TRAIN_ENTRY.walk) / (1 - TRAIN_ENTRY.walk)) : 1;
  return { x: x0 + (gate.x - x0) * w, y: y0 + (y1 - y0) * w, alpha };
}

/**
 * Play a training's entry at village tile `tile`: `{unit, faction}` of the record, `standAt(x, y)` the tilt's ask
 * (map.standAt). Returns the effect's handle, or null when nothing was added (effects off, no engine).
 */
export function playTraining(engine, { tile, unit = 0, faction = 0, standAt = () => null, seed = 0 } = {}) {
  if (!engine?.add || !tile || !(faction >= 0 && faction < 6)) return null;
  const gate = gateOf(tile), kind = MINI_KINDS[unit] ?? MINI_KINDS[0];
  return engine.add({ layer: 'top', name: 'living:train', dur: TRAIN_ENTRY.dur, seed, draw(ctx, s) {
    const still = s.mode !== 'full';
    // (motion reduced: the figure stands at the gate for the moment and is gone; it does not walk)
    const at = still ? { x: gate.x, y: gate.y + RADIUS * 0.12, alpha: s.k > 0.7 ? clamp01(1 - (s.k - 0.7) / 0.3) : 1 } : trainEntryAt(gate, s.k);
    const h = RADIUS * 0.66 * zoomBoost(RADIUS * s.zoom) * TRAIN_ENTRY.height;
    standing(ctx, standAt(at.x, at.y), at.x, at.y, () => paintMini(ctx, at.x, at.y, h, kind, { faction, face: 1, walking: !still, step: s.t * 2.3, alpha: at.alpha, shade: 0.8 }));
  } });
}
