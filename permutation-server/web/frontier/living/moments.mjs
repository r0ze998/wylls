// The living map's moments (workstream 07, living/): what happens once because a record arrived, played once.
//
//   training   by the rules a training is over as the order is taken (the troops are in the reserve at once), so
//              there is no "being trained" to show. The TRAIN record has this one moment: a figure of the unit that
//              was trained comes up the gate road and goes in at the village's gate. One figure a record, whatever
//              the number (the number is on the reserve's tag); never a column, never a loop.
//
//   the turn's  when a turn changes, what the viewer's own village made in the turn that ended stands for a moment
//   making      where the village's name plate stands (the plate makes way: fx `hush`): one small plate a store, the
//               store's own picture and 「+12」, side by side (living/room.mjs), and the building that made each
//               glints once as its number comes (a village without that building: no glint). The numbers are what
//               the page saw the stores grow by (living/ledger.mjs). Nothing is carried anywhere: the stores grew
//               by the second, as the rules have it.
//   arrival     a caravan of the viewer's own that was on the road is no longer, and its time has come: what it
//               carried is named once where its road ended.
//   raised      a building of the viewer's own is done: the dust of the yard it was built in, and a light that goes
//               from the yard to the building itself in the village's picture and shines there once (the page's own
//               moment — fx/stage.mjs 'built' — lights the village and says its name).
//
// A moment is an effect of the page's effects engine (fx/engine.mjs: `add` on the top layer for a figure, a node of
// its HUD layer or `play` of the page's own caption for words), so it stops with the clock, is left out with effects
// off, and stands still with motion reduced.
import { FLATTEN, RADIUS } from '../../map.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { RESOURCES, UNITS, unitCount } from '../fi18n.mjs';
import { UNIT_ORDER } from '../fland.mjs';
import { inOutCubic, inQuad, lerp, outCubic, outQuart, span } from '../fx/ease.mjs';
import { node, setVars } from '../fx/effects.mjs';
import { TOLL_CLEAR } from '../fx/stage.mjs';
import { RESOURCE_ICON, resourceIcon } from '../hud/icons.mjs';
import { villagePlace } from '../map/plates.mjs';
import { standing } from '../map/tilt.mjs';
import { ANNEX_AT, VILLAGE, workshopSpots } from '../map/village.mjs';
import { zoomBoost } from '../people/crowds.mjs';
import { MINI_KINDS, paintMini } from '../people/minis.mjs';
import { blockSlots, chipWidth } from './room.mjs';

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

/**
 * The turn's making: when its numbers begin to stand after the turn changed — when the turn's own band has gone
 * (fx/stage.mjs TOLL_CLEAR: at the distance the page opens at, the band lies across the very place the village's
 * plate stands, and the first numbers stood on it) —, seconds between two of them, how long each stands, how far
 * the block climbs meanwhile (screen px), a row's height and the room between two plates (screen px), how long a
 * building glints (seconds).
 */
export const LEDGER = Object.freeze({ at: TOLL_CLEAR + 0.1, gap: 0.2, dur: 2.7, rise: 10, row: 31, room: 6, glint: 0.75 });

/** How far above the point a village's middle is seen at the lowest row of the block stands (screen px): `pile` the height of the village's plate pile (map.pileRise; none: over the roofs by the zoom). */
export const ledgerBase = (pile, zoom) => (pile > 0 ? pile - 34 : RADIUS * 2.1 * zoom);
/** The words of each number (「+12」) and the px between two plates of a row, for `lines` (ledgerLines). */
export function ledgerWords(lines) {
  const texts = (lines ?? []).map(l => `+${fmtNum(l.n, { maximumFractionDigits: 1 })}`);
  return { texts, pitch: texts.length ? Math.max(...texts.map(chipWidth)) + LEDGER.room : 0 };
}

/**
 * One number of a turn's making, as a node of the effects' HUD layer: the store's own picture and 「+12」 on the
 * page's caption plate (fx.css .fx-tag-plate), with no leader — it speaks of the village, not of a point on it.
 * `at`: the village's middle (world px); `tile` `{p, q, tile}` whose plate it stands in the place of; `slot`
 * (living/room.mjs blockSlots) and `pitch` (screen px between two plates of a row) say where in the block.
 */
function madeChip({ at, tile = null, slot, pitch, text, resource = null, tone = 'gold' }) {
  return {
    make(doc) {
      const el = node(doc, 'span', 'fx-tag');
      el.dataset.tone = tone;
      const plate = node(doc, 'span', 'fx-tag-plate');
      // (the picture the HUD's own strip of stores shows for this store: the pack's where the pack is shown; the
      // block's heading has none)
      if (resource) { try { plate.insertAdjacentHTML?.('afterbegin', String(resourceIcon(resource, 'fx-tag-ic'))); } catch { /* no markup here: the words alone */ } }
      const ic = plate.firstElementChild;
      if (ic?.tagName === 'IMG' && ic.style) { ic.style.width = '20px'; ic.style.height = '20px'; ic.style.marginBlock = '-3px'; }
      plate.append(node(doc, 'span', 'fx-tag-text', text));
      el.append(plate);
      el.plate = plate;
      return el;
    },
    update(el, s) {
      const A = s.anchor(at.x, at.y), st = s.stage;
      const off = !!s.free.covered || A.x < st.left - 24 || A.x > st.left + st.width + 24 || A.y < st.top - 24 || A.y > st.top + st.height + 24;
      if (el.hidden !== off) el.hidden = off;
      if (off) { setVars(el, { '--fx-o': '0.000' }); return; }
      const full = s.mode === 'full';
      // where the village's plate stood: the lowest row over the roofs, the rows above it
      const base = A.y - ledgerBase(tile ? s.pileRise?.(tile) : null, s.zoom);
      const w = el.plate?.offsetWidth > 0 ? el.plate.offsetWidth : chipWidth(text), h = el.plate?.offsetHeight > 0 ? el.plate.offsetHeight : 27;
      const up = full ? LEDGER.rise * outQuart(span(s.t, 0, s.dur * 0.7)) : 0;
      const p = s.free.place(A.x + slot.col * pitch, base - (slot.rows - 1 - slot.row) * LEDGER.row - up, w, h, 4);
      setVars(el, {
        '--fx-x': `${p.x.toFixed(1)}px`, '--fx-y': `${p.y.toFixed(1)}px`,
        '--fx-o': (full ? 1 - inQuad(span(s.t, s.dur - 0.3, s.dur)) : Math.min(1, s.t / 0.25, (s.dur - s.t) / 0.25)).toFixed(3),
        '--fx-po': (full ? span(s.t, 0, 0.07) : 1).toFixed(3), '--fx-s': (full ? lerp(1.25, 1, outCubic(span(s.t, 0.02, 0.16))) : 1).toFixed(3),
      });
    },
  };
}

/** A four-pointed glint of light with its middle at (x, y): `r` its reach, `a` how bright (0..1). */
function star(ctx, x, y, r, a) {
  if (!(a > 0.01) || !(r > 0)) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, a);
  ctx.fillStyle = 'rgba(243,213,138,.38)';
  ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff6d6';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const ang = (i * Math.PI) / 4, rr = i % 2 ? r * 0.16 : i % 4 ? r * 0.72 : r; ctx.lineTo(x + Math.cos(ang - Math.PI / 2) * rr, y + Math.sin(ang - Math.PI / 2) * rr); }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/**
 * Play what a village made in a turn: `lines` (living/ledger.mjs ledgerLines: `[{store, resource, n}]`) as a block of
 * small plates where the plate of village tile `u` stands, one after the other, each with its store's own picture
 * and 「+12」; `spotOf(store)` (makerSpot) says where the building that made it stands, and that building glints as
 * its number comes. The village's own labels make way meanwhile. Returns how many numbers were played.
 */
export function playLedger(engine, lines, { u = null, turn = null, spotOf = () => null, standAt = () => null, seed = 0 } = {}) {
  if (!engine?.add || !u || !lines?.length) return 0;
  const pl = villagePlace(u), at = { x: u.x + pl.x, y: u.y + pl.y };
  const tile = [u.p, u.pq, u.idx].every(Number.isInteger) ? { p: u.p, q: u.pq, tile: u.idx } : null;
  const { texts, pitch } = ledgerWords(lines), slots = blockSlots(lines.length);
  // the block's heading: the turn whose making it is (`turn`). Without it the numbers, which stand as the turn
  // changes, read as something handed out at the change — the stores grew by the second all through that turn
  if (Number.isInteger(turn)) engine.add({ layer: 'hud', name: 'living:made', dur: LEDGER.dur + (lines.length - 1) * LEDGER.gap + 0.1, delay: LEDGER.at - 0.1, seed: `living:ledger|${seed}|head`,
    dom: madeChip({ at, tile, slot: { col: 0, row: -1, rows: slots[0].rows }, pitch, text: L`ターン ${fmtNum(turn)}`, tone: 'ivory' }) });
  let n = 0;
  lines.forEach((l, i) => {
    const delay = LEDGER.at + i * LEDGER.gap;
    const h = engine.add({ layer: 'hud', name: 'living:made', dur: LEDGER.dur, delay, seed: `living:ledger|${seed}|${l.store}`, dom: madeChip({ at, tile, slot: slots[i], pitch, text: texts[i], resource: l.resource }) });
    if (!h) return;
    n++;
    // the building that made it glints once as its number comes (motion reduced: the number alone)
    const spot = spotOf(l.store);
    if (spot?.at === 'building') engine.add({ layer: 'top', name: 'living:glint', dur: LEDGER.glint, delay, seed: `living:glint|${seed}|${l.store}`, draw(ctx, s) {
      if (s.mode !== 'full') return;
      const r = RADIUS * 0.36 * outCubic(span(s.k, 0, 0.45)), a = 1 - inQuad(span(s.k, 0.4, 1));
      standing(ctx, standAt(spot.x, spot.y), spot.x, spot.y, () => star(ctx, spot.x, spot.y - RADIUS * 0.34, r, a));
    } });
  });
  if (n && tile) engine.hush?.(tile, LEDGER.dur + (n - 1) * LEDGER.gap + 0.25, LEDGER.at - 0.3);
  return n;
}

/**
 * A march of the viewer's own has set out (told once: living/index.mjs): who and how many, over the tile they left —
 * 「槍兵 300 · 出陣 · ターン 61 に到着」, every part a phrase the page already says. The page's own moment (the seal,
 * the column) says where to and that only the viewer sees it; this says who. `origin` `{p, q, tile}`; a host whose
 * number the page's records did not say is named by its kind alone. Returns whether a caption was played.
 */
export function playDeparture(engine, { origin = null, unit = null, troops = null, arriveBell = null, seed = 0 } = {}) {
  if (!engine?.play || !origin || ![origin.p, origin.q, origin.tile].every(Number.isInteger) || !Number.isInteger(unit) || !UNIT_ORDER[unit]) return false;
  const who = troops > 0 ? unitCount(UNIT_ORDER[unit], troops) : UNITS[UNIT_ORDER[unit]] ?? '';
  const when = Number.isInteger(arriveBell) ? L`出陣 · ターン ${fmtNum(arriveBell)} に到着` : '';
  const text = [who, when].filter(Boolean).join(' · ');
  if (!text) return false;
  engine.play('tag', { p: origin.p, q: origin.q, tile: origin.tile, text, icon: 'march', tone: 'gold', lift: 1.5, delay: 0.55, dur: 3.6, seed: `living:depart|${seed}` });
  return true;
}

/** A building done: how long the moment is (seconds), and the shares of it the yard's dust, the light's way and its shine take. */
// (the dust begins a moment after the page's own flash, which would wash it out; the light is large enough to be
// followed at the distance the page opens at: the third critique round's close pictures showed neither)
export const RAISED = Object.freeze({ dur: 1.9, dust: [0.06, 0.62], fly: [0.2, 0.62], shine: [0.58, 1] });
/**
 * Play a building's completion at the yard it was built in: `plot` `{x, y, s}` (the scaffold's foot and its size,
 * world px), `spot` (makerSpot of the building itself, or null where the village's picture has none): the yard's
 * dust, then a light from the yard to the building, which shines once. Returns the effect's handle or null.
 */
export function playRaised(engine, { plot = null, spot = null, standAt = () => null, seed = 0 } = {}) {
  if (!engine?.add || !plot || !Number.isFinite(plot.x) || !Number.isFinite(plot.y)) return null;
  const S = plot.s > 0 ? plot.s : RADIUS * 0.6, to = spot?.at === 'building' ? spot : null;
  const h01 = i => { const v = Math.sin((i + 1) * 12.9898 + (Number(seed) || 0) * 0.37) * 43758.5453; return v - Math.floor(v); };
  return engine.add({ layer: 'top', name: 'living:raised', dur: RAISED.dur, seed: `living:raised|${seed}`, draw(ctx, s) {
    // (motion reduced: the page's own caption says it; nothing flies)
    if (s.mode !== 'full') return;
    const k = s.k, kd = span(k, RAISED.dust[0], RAISED.dust[1]);
    if (kd > 0 && kd < 1) {
      ctx.save();
      for (let i = 0; i < 10; i++) {
        const side = i % 2 ? 1 : -1, out = S * (0.2 + 0.5 * h01(i)) * outCubic(kd), up = S * (0.06 + 0.34 * h01(i + 9)) * kd;
        const x = plot.x + side * (S * 0.1 + out), y = plot.y - S * 0.04 - up, rx = S * (0.13 + 0.2 * kd), a = (1 - kd) ** 1.3;
        // (a puff has a shaded underside: pale dust alone is lost on pale ground)
        ctx.fillStyle = `rgba(120,96,62,${(0.34 * a).toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse?.(x, y + rx * 0.22, rx, rx * 0.62, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(232,218,186,${(0.8 * a).toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse?.(x, y, rx, rx * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    if (!to) return;
    const from = { x: plot.x, y: plot.y - S * 0.5 }, end = { x: to.x, y: to.y - RADIUS * 0.34 };
    const along = q => { const e = inOutCubic(q); return { x: lerp(from.x, end.x, e), y: lerp(from.y, end.y, e) - Math.sin(Math.PI * e) * RADIUS * 0.8 }; };
    const kf = span(k, RAISED.fly[0], RAISED.fly[1]);
    if (kf > 0 && kf < 1) {
      ctx.save();
      const head = along(kf);
      ctx.fillStyle = 'rgba(243,213,138,.4)';
      ctx.beginPath(); ctx.arc(head.x, head.y, 11 * s.px, 0, Math.PI * 2); ctx.fill();
      for (let i = 9; i >= 0; i--) {
        const p = along(Math.max(0, kf - i * 0.03));
        ctx.fillStyle = i ? `rgba(243,213,138,${(0.62 * (1 - i / 10)).toFixed(3)})` : '#fffbe6';
        ctx.beginPath(); ctx.arc(p.x, p.y, (i ? 3.6 : 4.8) * s.px * (1 - i * 0.07), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    const ks = span(k, RAISED.shine[0], RAISED.shine[1]);
    if (ks > 0) {
      // the building it is: a ring on its ground and a glint over its roof
      ctx.save();
      ctx.strokeStyle = `rgba(243,213,138,${(0.85 * (1 - ks)).toFixed(3)})`; ctx.lineWidth = 2.4 * s.px;
      ctx.beginPath(); ctx.ellipse?.(to.x, to.y, RADIUS * (0.2 + 0.4 * outCubic(ks)), RADIUS * (0.2 + 0.4 * outCubic(ks)) * FLATTEN, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      standing(ctx, standAt(to.x, to.y), to.x, to.y, () => star(ctx, end.x, end.y, RADIUS * 0.5 * outCubic(span(ks, 0, 0.4)), 1 - inQuad(span(ks, 0.35, 1))));
    }
  } });
}

/**
 * Play a caravan's arrival where its road ended (`x`, `y` world px): what it carried most of, named once —
 * 「到着 · 鉱石 200」 with that store's icon. `cargo`: by store; `order`: the stores' names by index. `village`
 * `{p, q, tile}`: the village it arrived at — the caption then stands over that village as the page's own captions
 * do (above its name plate, a leader down to it), not on its roofs; a storehouse's stands over the road's end.
 */
export function playArrival(engine, { x, y, cargo = [], order = [], village = null, seed = 0 } = {}) {
  if (!engine?.play || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  let best = -1;
  cargo.forEach((v, i) => { if (v > 0 && (best < 0 || v > cargo[best])) best = i; });
  const what = best >= 0 ? `${RESOURCES[order[best]] ?? ''} ${fmtNum(cargo[best])}`.trim() : '';
  const at = village && [village.p, village.q, village.tile].every(Number.isInteger) ? { p: village.p, q: village.q, tile: village.tile, lift: 1.5 } : { x, y, lift: 0.7, foot: 0.05, rise: 18 };
  engine.play('tag', { ...at, text: [L`到着`, what].filter(Boolean).join(' · '), icon: best >= 0 ? RESOURCE_ICON[order[best]] ?? null : null, tone: 'gold', dur: 2.8, seed: `living:arrival|${seed}` });
  engine.sound?.('tick', { delay: 0.05, seed: `living:arrival|${seed}` });
  return true;
}
