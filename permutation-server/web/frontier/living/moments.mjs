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
//   opening     another nation's seal that the viewer could see is opened (its public REVEAL record has been
//               read): the seal that lay over the place its host left breaks there, in its nation's own wax, a
//               line says whose it was and how many, and, where the viewer sees the tile the host arrived on, the
//               line says where that is, a spark goes there, and a ring opens on that tile and stays for some
//               seconds (from then the host lies on that tile as an opened seal: living/actors.mjs `landed`). Of a
//               host that arrived out of sight nothing is said but that its seal is open. No road is drawn and
//               nothing moves before the record is there.
//
// A moment is an effect of the page's effects engine (fx/engine.mjs: `add` on the top layer for a figure, a node of
// its HUD layer or `play` of the page's own caption for words), so it stops with the clock, is left out with effects
// off, and stands still with motion reduced.
import { FLATTEN, RADIUS } from '../../map.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { RESOURCES, factionName } from '../fi18n.mjs';
import { troopsOf } from '../fmarch.mjs';
import { farPip, isFar } from '../fx/draw.mjs';
import { envelope, inOutCubic, inQuad, lerp, outBack, outCubic, outQuart, span } from '../fx/ease.mjs';
import { TONE, groundRing, lighter, node, radial, rgba, setVars } from '../fx/effects.mjs';
import { REDUCED_FADE } from '../fx/motion.mjs';
import { TOLL_CLEAR } from '../fx/stage.mjs';
import { RESOURCE_ICON, resourceIcon } from '../hud/icons.mjs';
import { placePoint } from '../map/opening.mjs';
import { villagePlace } from '../map/plates.mjs';
import { FACTION_FILL, FACTION_LIGHT } from '../people/avatar.mjs';
import { standing } from '../map/tilt.mjs';
import { ANNEX_AT, VILLAGE, workshopSpots } from '../map/village.mjs';
import { zoomBoost } from '../people/crowds.mjs';
import { MINI_KINDS, paintMini } from '../people/minis.mjs';
import { blockSlots, chipWidth } from './room.mjs';
import { SEAL_LIFT, isNation, paintSeal, sealShards } from './seal.mjs';
import { openedLine } from './words.mjs';

/** How flat a village's ground is drawn (map/village.mjs). */
const F = FLATTEN * 0.8;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = k => k * k * (3 - 2 * k);

/** Where the gate of village tile `u` stands (world px): the near middle of its ring (map/village.mjs: the gate is at the ring's front). */
export function gateOf(u) {
  const pl = villagePlace(u), tier = Math.max(0, Math.min(3, u?.tier ?? 1));
  return { x: u.x + pl.x, y: u.y + pl.y + VILLAGE.ring[tier] * F * RADIUS * pl.scale };
}

/**
 * The entry of a trained unit: seconds in all, the share of them it walks, where it starts from the gate (hex radii:
 * before the palisade to the left of the gate road, where the land there allows it — living/paint.mjs entryFrom), how
 * far in it goes, how tall it is (of a host's token), and how far before the gate the foot of the gate road is (hex
 * radii): where the figure stands with motion reduced, and where it starts where the land on neither side of the road
 * allows a figure (938).
 */
export const TRAIN_ENTRY = Object.freeze({ dur: 2.4, walk: 0.76, from: Object.freeze({ x: -0.72, y: 0.82 }), into: 0.1, height: 0.86, foot: 0.12 });
/** A start `{x, y}` (hex radii from the gate) of finite numbers, or TRAIN_ENTRY.from. */
const startOf = from => (Number.isFinite(from?.x) && Number.isFinite(from?.y) ? from : TRAIN_ENTRY.from);

/** Where the figure of a training's entry is at `k` (0..1 of the moment): `{x, y, alpha}`; `gate` world px; `from` where it starts (hex radii from the gate). */
export function trainEntryAt(gate, k, from = TRAIN_ENTRY.from) {
  const w = smooth(clamp01(k / TRAIN_ENTRY.walk)), f = startOf(from);
  const x0 = gate.x + RADIUS * f.x, y0 = gate.y + RADIUS * f.y, y1 = gate.y - RADIUS * TRAIN_ENTRY.into;
  const alpha = k < 0.08 ? k / 0.08 : k > TRAIN_ENTRY.walk ? clamp01(1 - (k - TRAIN_ENTRY.walk) / (1 - TRAIN_ENTRY.walk)) : 1;
  return { x: x0 + (gate.x - x0) * w, y: y0 + (y1 - y0) * w, alpha };
}

/**
 * Play a training's entry at village tile `tile`: `{unit, faction}` of the record, `standAt(x, y)` the tilt's ask
 * (map.standAt), `from` where the figure starts (hex radii from the gate: living/paint.mjs entryFrom says where the
 * land allows it; TRAIN_ENTRY.from where it is not said). It walks turned the way it goes. Returns the effect's
 * handle, or null when nothing was added (effects off, no engine).
 */
export function playTraining(engine, { tile, unit = 0, faction = 0, standAt = () => null, seed = 0, from = TRAIN_ENTRY.from } = {}) {
  // (a nation is asked as the seal's wax asks it — living/seal.mjs isNation —: `null >= 0` is true, and until
  // 2026-12-06 a record of no nation sent the figure's painter after a sheet of nation "null", which does not exist)
  if (!engine?.add || !tile || !isNation(faction)) return null;
  const gate = gateOf(tile), kind = MINI_KINDS[unit] ?? MINI_KINDS[0], start = startOf(from), face = start.x > 0 ? -1 : 1;
  return engine.add({ layer: 'top', name: 'living:train', dur: TRAIN_ENTRY.dur, seed, draw(ctx, s) {
    const still = s.mode !== 'full';
    // (motion reduced: the figure stands at the gate for the moment and is gone; it does not walk)
    const at = still ? { x: gate.x, y: gate.y + RADIUS * TRAIN_ENTRY.foot, alpha: s.k > 0.7 ? clamp01(1 - (s.k - 0.7) / 0.3) : 1 } : trainEntryAt(gate, s.k, start);
    const h = RADIUS * 0.66 * zoomBoost(RADIUS * s.zoom) * TRAIN_ENTRY.height;
    standing(ctx, standAt(at.x, at.y), at.x, at.y, () => paintMini(ctx, at.x, at.y, h, kind, { faction, face, walking: !still, step: s.t * 2.3, alpha: at.alpha, shade: 0.8 }));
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
 * A seal's opening: seconds after its start the seal breaks (as the page's own piece does, fx/pieces.mjs unseal),
 * how long the breaking takes in all, how long the spark takes from the broken seal to where the host arrived, how
 * long the line stands, the pause between two seals that open in one look (they are opened by one round and read
 * with one poll: they break one after the other, close together, so that each can be seen), how large the seal is
 * as it breaks (screen px across), and the ring on the tile the host arrived on: how long it stands (`ring`,
 * seconds), how far it reaches (`reach`, hex radii: about the tile itself), how long it takes to open and to go.
 * `over`: how long the seal that lay there is left lying under the piece of its breaking, seconds — that piece
 * starts where the seal lay (with the seal whole, at the size it lay at, when things move; in two halves that fade
 * in, with motion reduced), and a frame or two of both keeps the board from being without it.
 * (Until 2026-11-22 the line stood 2.6 s and the ring was the page's own ripple, gone in a second — a third of a
 * second with motion reduced —, and the line did not say where: the independent review of 2026-11-21, its second point.)
 */
export const OPENING = Object.freeze({ break: 0.3, dur: 1.5, fly: 0.55, flyMax: 0.95, speed: 620, words: 3, gap: 0.14, size: 40, ring: 3.4, reach: 0.8, ringIn: 0.45, ringOut: 0.8, over: 0.07 });
/** How long the spark of an opening is on its way over `d` world px: `fly` seconds at the least, `speed` px a second, `flyMax` at the most. */
export const sparkSecs = d => Math.min(OPENING.flyMax, Math.max(OPENING.fly, (Number(d) || 0) / OPENING.speed));
/**
 * The line of an opening (living/words.mjs openedLine): the page's own word for a seal that was opened, whose it was
 * and how many, and — `where`, the name of the tile the host arrived on, given only where the viewer sees that
 * tile — where it arrived; `yours`: that tile is a village of the viewer's own. A record that names no nation: the
 * number alone, and no place (as that line always said a host of no nation).
 */
export function openingWords(o, where = '', yours = false) {
  const who = isNation(o?.faction) ? factionName(o.faction) : null;
  return openedLine({ L, num: fmtNum }, { who, n: troopsOf(o?.troops ?? 0), where, yours });
}

/**
 * The seal of nation `faction` breaks where it lay: `at` the ground point under it (world px), `r0` how large it lay
 * (its radius, screen px). It swells to the size a breaking seal has and shivers; at `OPENING.break` it falls in
 * two, its wax flies in its own colours, a light goes out from it. The page's own piece for a seal that breaks
 * (fx/pieces.mjs unseal) with two differences: the wax and the device are the nation's (living/seal.mjs), and it
 * begins as the seal that lay there, not as a new one that pops up. Motion reduced: the seal in two halves, for a
 * moment. From afar: the page's own point. Returns the effect's handle (null with effects off).
 */
function breakSeal(engine, { at, faction = null, colour, r0 = 10, delay = 0, seed = 0 }) {
  if (!engine?.add) return null;
  const x = at.x, y = at.y - RADIUS * SEAL_LIFT;
  engine.emit?.('mist', { x: at.x, y: at.y, n: 9, seed: `${seed}|mist`, delay, radius: RADIUS * 0.4, power: 1.3, life: 0.6 });
  engine.emit?.('shard', { x, y: at.y, z: RADIUS * SEAL_LIFT, n: 8, seed: `${seed}|wax`, delay: delay + OPENING.break, power: 0.7, up: 0.6, size: 0.7, colors: sealShards(faction) });
  engine.emit?.('spark', { x, y: at.y, z: RADIUS * SEAL_LIFT, n: 14, seed: `${seed}|sp`, delay: delay + OPENING.break, power: 0.8, colors: ['#fff6dc', TONE.brassHi, colour] });
  return engine.add({ layer: 'top', name: 'living:unseal', dur: OPENING.dur, delay, seed: `${seed}|seal`, draw(ctx, s) {
    const t = s.t, px = s.px, R1 = (OPENING.size / 2) * px;
    if (s.mode !== 'full') {
      if (isFar(s) || t > 1.2) return;
      paintSeal(ctx, x, y, R1, { faction, alpha: envelope(t, 1.2, REDUCED_FADE, REDUCED_FADE), split: 0.7, px });
      return;
    }
    if (isFar(s)) { farPip(ctx, s, at.x, at.y, colour, t); return; }
    if (t < OPENING.break) {
      // as it lay, then larger, and it shivers
      const r = lerp(Math.min(R1, r0 * px), R1, outBack(span(t, 0, 0.2), 1.6));
      paintSeal(ctx, x, y, r, { faction, sx: 1 + 0.06 * Math.sin(t * 60) * span(t, 0.12, OPENING.break), sy: 1, px });
      return;
    }
    const u = t - OPENING.break;
    paintSeal(ctx, x, y, R1, { faction, split: outCubic(span(u, 0, 0.6)), alpha: 1 - inQuad(span(u, 0.25, 0.8)), px });
    const kf = span(u, 0, 0.3);
    if (kf < 1) {
      lighter(ctx);
      ctx.fillStyle = radial(ctx, x, y, 0, R1 * 3, [[0, rgba(TONE.white, (1 - kf) * (1 - kf))], [0.4, rgba(TONE.brassHi, 0.6 * (1 - kf))], [1, rgba(colour, 0)]]);
      ctx.beginPath(); ctx.arc(x, y, R1 * 3, 0, Math.PI * 2); ctx.fill();
      const len = R1 * 3.2 * outBack(Math.min(1, kf * 2.2), 2) * (1 - inQuad(kf));
      ctx.lineCap = 'round'; ctx.strokeStyle = rgba('#fff3d0', 0.9 * (1 - kf)); ctx.lineWidth = 2.2 * px;
      for (const ang of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
        const m = ang % (Math.PI / 2) === 0 ? 1 : 0.5;
        ctx.beginPath(); ctx.moveTo(x - Math.cos(ang) * len * m, y - Math.sin(ang) * len * m); ctx.lineTo(x + Math.cos(ang) * len * m, y + Math.sin(ang) * len * m); ctx.stroke();
      }
    }
  } });
}

/**
 * The ring on the tile a host has arrived on (`at`: the tile's middle, world px): it opens, stands for
 * `OPENING.ring` seconds in all — it swells once, slowly, by a twentieth, draws in by nearly as much, and comes
 * to rest (one slow wave, not two) — and goes. It lies on the ground, about as wide as the tile: this tile is the
 * one. The nation's colour over a dark line, so that it is seen on light ground and on dark, the tile under it lit
 * faintly in the same colour. With motion reduced it does not open or swell: it stands, and fades in and out.
 * Returns the effect's handle, or null where the engine added none (effects off: the opened seal and its line say
 * it then, and `playOpening` has them shown as the seal over the place the host left goes).
 */
function landingRing(engine, { at, colour, light, delay = 0, seed = 0 }) {
  if (!engine?.add) return null;
  return engine.add({ layer: 'ground', name: 'living:landing', dur: OPENING.ring, delay, seed: `${seed}|ring`, draw(ctx, s) {
    const t = s.t, k = s.px, full = s.mode === 'full', R = RADIUS * OPENING.reach;
    const o = full ? Math.min(span(t, 0, 0.1), 1 - inQuad(span(t, OPENING.ring - OPENING.ringOut, OPENING.ring))) : envelope(t, OPENING.ring, REDUCED_FADE, REDUCED_FADE);
    const beat = full ? 1 + 0.05 * Math.sin(Math.max(0, t - OPENING.ringIn) * 2.5) * (1 - span(t, OPENING.ring - OPENING.ringOut - 0.4, OPENING.ring - OPENING.ringOut)) : 1;
    const rr = (full ? lerp(RADIUS * 0.18, R, outCubic(span(t, 0, OPENING.ringIn))) : R) * beat;
    ctx.save();
    ctx.globalAlpha = o * 0.16; ctx.fillStyle = colour; groundRing(ctx, at.x, at.y, rr); ctx.fill();
    ctx.globalAlpha = o * 0.8; ctx.strokeStyle = '#140e06'; ctx.lineWidth = 5.8 * k; groundRing(ctx, at.x, at.y, rr); ctx.stroke();
    ctx.globalAlpha = o; ctx.strokeStyle = colour; ctx.lineWidth = 3.4 * k; groundRing(ctx, at.x, at.y, rr); ctx.stroke();
    ctx.globalAlpha = o * 0.85; ctx.strokeStyle = light; ctx.lineWidth = 1.1 * k; groundRing(ctx, at.x, at.y, rr); ctx.stroke();
    ctx.restore();
  } });
}

/**
 * Another nation's seal is opened (living/actors.mjs newOpenings: its REVEAL record has been read): the seal over the
 * place its host left breaks open where it lay, in its own wax (`breakSeal`), and a line says whose it was and how
 * many. `o.to`, the tile the host arrived on, is there only where the viewer sees that tile: the line then says
 * where it arrived (`where`: that tile's name; `yours`: it is a village of the viewer's own), a spark goes from the
 * broken seal to it, and a ring opens there and stays (`landingRing`). Without `o.to` nothing is said of where.
 * From afar the piece is a point.
 * The spark flies only where things move and `trace` is on: with `trace: false`, and with motion reduced, nothing
 * is on its way and nothing waits for it — the ring opens as the seal breaks. With effects off no ring is added at
 * all. `spot` `{x, y, r}`: where the seal lay — the ground point under it (two seals of one place lie side by side;
 * without it, over the tile's middle) — and how large (its radius, screen px).
 * Returns false where nothing was played, else `{lands, goes}`, both in seconds from now, for living/index.mjs,
 * which holds what the board shows meanwhile:
 *   `goes`   when the seal that lay over the place the host left is to be taken off the board: `OPENING.over`
 *            into the piece of its breaking, which begins after `delay` where that seal lay; where the engine
 *            added no such piece — effects off, or no point on the board for that place — at `delay` itself.
 *   `lands`  when what lies on the tile the host arrived on may be shown: when the ring opens there; where the
 *            engine added no ring — effects off —, at `goes`, the very moment the seal that lay is taken off — the
 *            two are one number then. Null where nothing is kept back: the tile is not in sight (nothing lies
 *            there for the viewer), the place the host left has no point on the board, or the engine cannot add.
 * (Until 2026-11-23 the ring waited out the flight of a spark that was not drawn — with motion reduced about a
 * second —, and with effects off the opened seal was kept back as long for a ring that never came, with nothing of
 * the host on the board meanwhile: the independent review of 2026-11-22. A first mending kept nothing back with
 * effects off: the opened seal then lay on its tile a second before the seal over the place it left was gone —
 * one host in two places, seen on the sample world the same day. A second had it shown at `delay`, while the seal
 * that lay was left for `over` more, as if a piece broke it: both were drawn for those 0.07 s — the review of that
 * mending, the same day. That is why the two moments are said here, by the one function that knows what was added.)
 */
export function playOpening(engine, o, { delay = 0, trace = true, spot = null, where = '', yours = false } = {}) {
  const at = o?.from;
  if (!engine?.play || !at || ![at.p, at.q, at.tile].every(Number.isInteger)) return false;
  const here = { p: at.p, q: at.q, tile: at.tile }, f = o.faction, colour = FACTION_FILL[f] ?? '#b07a12', seed = `living:opening|${o.host}|${o.bell}`;
  const from = spot && Number.isFinite(spot.x) && Number.isFinite(spot.y) ? { x: spot.x, y: spot.y } : placePoint(at);
  const to = o.to && [o.to.p, o.to.q, o.to.tile].every(Number.isInteger) ? placePoint(o.to) : null;
  const piece = from ? breakSeal(engine, { at: from, faction: Number.isInteger(f) ? f : null, colour, r0: spot?.r > 0 ? spot.r : OPENING.size / 4, delay, seed }) : null;
  // (when the seal that lay there is taken off: a moment into the piece that breaks it; with no piece, at `delay`)
  const goes = delay + (piece ? OPENING.over : 0);
  engine.play('tag', { ...here, text: openingWords(o, to ? where : '', yours), icon: 'seal', color: colour, delay: delay + OPENING.break + 0.04, dur: OPENING.words, seed });
  engine.hush?.(here, OPENING.words + 0.5, delay);
  engine.sound?.('shimmer', { delay: delay + OPENING.break, seed });
  if (!from || !to || !engine.add) return { lands: null, goes };
  const a = { x: from.x, y: from.y - RADIUS * SEAL_LIFT }, b = { x: to.x, y: to.y - RADIUS * 0.12 }, light = FACTION_LIGHT[f] ?? '#fff6dc';
  // (the spark: only where things move, and not with `trace` off)
  const full = (engine.motionLevel?.() ?? 'full') === 'full', flies = trace && full;
  const way = Math.hypot(b.x - a.x, b.y - a.y), fly = flies ? sparkSecs(way) : 0, lands = delay + OPENING.break + Math.max(0, fly - 0.05);
  // (the ring on the tile it arrived on: it opens as the spark gets there — without a spark, as the seal breaks —
  // and stays; with motion full the page's own ripple goes out from it first. Where the engine adds no ring —
  // effects off — what lies on that tile is shown at the very moment the seal over the place the host left is
  // taken off, `goes`: not before it, or the host would lie in two places, and not after it, or it would lie in none)
  if (!landingRing(engine, { at: to, colour, light, delay: lands, seed })) return { lands: goes, goes };
  if (full) engine.play('ripple', { p: o.to.p, q: o.to.q, tile: o.to.tile, color: light, radius: 1.5, delay: lands, seed: `${seed}|at` });
  if (!flies) return { lands, goes };
  // (the way of the spark: a straight line lifted a little in its middle — it is no road, and it is gone in under a second)
  const along = q => { const e = inOutCubic(q); return { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e) - Math.sin(Math.PI * e) * Math.min(RADIUS * 0.9, way * 0.16) }; };
  engine.add({ layer: 'top', name: 'living:opening', dur: fly, delay: delay + OPENING.break, seed: `${seed}|spark`, draw(ctx, s) {
    const px = s.px, N = 12, reach = 0.2;
    ctx.save();
    ctx.lineCap = 'round';
    // its tail: the way it has just come, thinner and fainter toward its end — the nation's colour over a dark line,
    // so that it is seen over light ground and over dark. (A first spark was a row of soft dots four screen px
    // across: on the fields it could hardly be found in its own photographs — 2026-11-21)
    for (const dark of [true, false]) {
      for (let i = N; i >= 1; i--) {
        const p0 = along(Math.max(0, s.k - (i / N) * reach)), p1 = along(Math.max(0, s.k - ((i - 1) / N) * reach)), w = 1 - (i - 0.5) / N;
        ctx.globalAlpha = (dark ? 0.5 : 0.92) * w;
        ctx.strokeStyle = dark ? 'rgba(20,14,6,1)' : colour;
        ctx.lineWidth = ((dark ? 7.4 : 4.4) * w + (dark ? 1.6 : 0.8)) * px;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      }
    }
    // its head: a bead of the nation's light colour, rimmed dark
    const h = along(s.k);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(20,14,6,.78)'; ctx.beginPath(); ctx.arc(h.x, h.y, 6.8 * px, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(h.x, h.y, 5.6 * px, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = light; ctx.beginPath(); ctx.arc(h.x, h.y, 3.4 * px, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } });
  return { lands, goes };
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
