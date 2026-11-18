// The living map's moments (workstream 07, living/): what happens once because a record arrived, played once.
//
//   training   by the rules a training is over as the order is taken (the troops are in the reserve at once), so
//              there is no "being trained" to show. The TRAIN record has this one moment: a figure of the unit that
//              was trained comes up the gate road and goes in at the village's gate. One figure a record, whatever
//              the number (the number is on the reserve's tag); never a column, never a loop.
//
//   the turn's  when a turn changes, what the viewer's own village made in the turn that ended rises as a number over
//   making      the place that made it: the farm's food over the farm, the workshop's arms over the forge (a village
//               without that building: over the village). The numbers are what the page saw the stores grow by
//               (living/ledger.mjs). Nothing is carried anywhere: the stores grew by the second, as the rules have it.
//   arrival     a caravan of the viewer's own that was on the road is no longer, and its time has come: what it
//               carried is named once where its road ended.
//
// A moment is an effect of the page's effects engine (fx/engine.mjs: `add` on the top layer for a figure, `play` of
// the page's own caption for a number), so it stops with the clock, is left out with effects off, and stands still
// with motion reduced.
import { FLATTEN, RADIUS } from '../../map.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { RESOURCES } from '../fi18n.mjs';
import { RESOURCE_ICON } from '../hud/icons.mjs';
import { villagePlace } from '../map/plates.mjs';
import { standing } from '../map/tilt.mjs';
import { ANNEX_AT, VILLAGE, workshopSpots } from '../map/village.mjs';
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

/** The building of a village's picture that makes each store (map/village.mjs ANNEX_AT's index by store index): food the farm, …, arms the workshop, gold the market, science the school. */
export const MAKER_OF = Object.freeze({ 0: 0, 1: 1, 2: 2, 3: 3, 4: 6, 5: 4, 6: 5 });
/**
 * Where on the board what a village makes is made: for village tile `u` and store `i`, the ground point of the
 * building that makes it when the village has one (`built`: map/board.mjs buildingsOf — how many of each), else the
 * village's own middle. World px on the ground plane (`standAt`: the village's picture stands upright on its middle).
 */
export function makerSpot(u, i, built = null, standAt = () => null) {
  const pl = villagePlace(u), U = RADIUS * pl.scale, cx = u.x + pl.x, cy = u.y + pl.y, flip = ((u.q * 7 + u.r * 13) & 1) ? -1 : 1;
  const m = MAKER_OF[i], tier = Math.max(0, Math.min(3, u.tier ?? 0)), k = VILLAGE.ring[tier] / 0.78;
  if (!u.hero || m === undefined || !((built?.[m] ?? 0) > 0)) return { x: cx, y: cy, at: 'village' };
  // (the forge may have been moved beside the standard: its own function says where it is)
  const g = m === 6 ? workshopSpots(tier).foot : [ANNEX_AT[m][0] * k, ANNEX_AT[m][1] * k * F];
  const px = cx + flip * g[0] * U, py = cy + g[1] * U, st = standAt(cx, cy);
  return st ? { x: px + st.sh * (py - cy), y: cy + st.vs * (py - cy), at: 'building' } : { x: px, y: py, at: 'building' };
}

/** The turn's making: when its numbers begin to rise after the turn changed (the turn's own band has the first second), seconds between two of them, how long each stands. */
export const LEDGER = Object.freeze({ at: 1.1, gap: 0.22, dur: 2.4, rise: 26 });
/**
 * Play what a village made in a turn: `lines` (living/ledger.mjs ledgerLines: `[{store, resource, n}]`), `spotOf(store)`
 * where each rises from (makerSpot). One caption a store, with the store's own icon: 「+12」. Returns how many were played.
 */
export function playLedger(engine, lines, { spotOf = () => null, seed = 0 } = {}) {
  if (!engine?.play) return 0;
  let n = 0;
  const used = new Map();
  for (const l of lines ?? []) {
    const at = spotOf(l.store);
    if (!at) continue;
    // (two stores made at the same place — a village without those buildings — rise side by side, not on each other)
    const key = `${Math.round(at.x)},${Math.round(at.y)}`, k = used.get(key) ?? 0;
    used.set(key, k + 1);
    const aside = Math.ceil(k / 2) * (k % 2 ? 1 : -1) * RADIUS * 0.6;
    engine.play('tag', { x: at.x + aside, y: at.y, text: `+${fmtNum(l.n, { maximumFractionDigits: 1 })}`, icon: RESOURCE_ICON[l.resource] ?? null,
      tone: 'gold', lift: 0.55, foot: 0.05, rise: LEDGER.rise, delay: LEDGER.at + n * LEDGER.gap, dur: LEDGER.dur, seed: `living:ledger|${seed}|${l.store}` });
    n++;
  }
  return n;
}

/**
 * Play a caravan's arrival where its road ended (`x`, `y` world px): what it carried most of, named once —
 * 「到着 · 鉱石 200」 with that store's icon. `cargo`: by store; `order`: the stores' names by index.
 */
export function playArrival(engine, { x, y, cargo = [], order = [], seed = 0 } = {}) {
  if (!engine?.play || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  let best = -1;
  cargo.forEach((v, i) => { if (v > 0 && (best < 0 || v > cargo[best])) best = i; });
  const what = best >= 0 ? `${RESOURCES[order[best]] ?? ''} ${fmtNum(cargo[best])}`.trim() : '';
  engine.play('tag', { x, y, text: [L`到着`, what].filter(Boolean).join(' · '), icon: best >= 0 ? RESOURCE_ICON[order[best]] ?? null : null, tone: 'gold', lift: 0.7, foot: 0.05, rise: 18, dur: 2.8, seed: `living:arrival|${seed}` });
  engine.sound?.('tick', { delay: 0.05, seed: `living:arrival|${seed}` });
  return true;
}
