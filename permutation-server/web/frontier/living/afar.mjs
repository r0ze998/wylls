// The living map from afar (workstream 07, living/): the same cast, at the same places, as small marks.
//
// Near, the map's tile painter draws the land and the cast stands on it (living/paint.mjs). At the middle distance and
// on the world chart that painter does not run; the map calls `afar` after its own far marks (map/fmap.mjs), and what
// the cast says is drawn here, each thing at the place it has near. (Not all of the cast yet: the troops kept in the
// viewer's own village — `reserve` — and a threat at its gates — `threat` — have no mark of their own from afar.
// Until 2026-11-24 this said that nothing that is a fact near stops being one from afar; no host and no march was
// drawn here then.)
//
//   the middle distance   a caravan on its inked road with the turns marked, its cart at a size that reads; the S1
//                         things the map draws near (storehouses, towers, palisades: map/s1marks.mjs, the map's own
//                         painter); the page's own round badge (people/activity.mjs paintBadge) for a building going
//                         up, with its share as a ring, and for another nation's departure where it left; the forge
//                         as a point of light, or a dark point
//   the world chart       the caravans' roads as lines with a bead where each cart is; a departure as a point
//   at both               another nation's host that has arrived and waits for its arrival turn to be decided: its
//                         opened seal where it arrived, ringed in its nation's colour (a ring alone on the world chart)
//
// A departure is its origin and nothing more here too: no line, no heading (the badge is the page's own "departed"
// flag, the one its tooltips use). Sizes are in screen px, so a mark is as large on any zoom.
//
// The armies (2026-11-24: until then every host was gone the moment the viewer stepped back past the tile view, the
// viewer's own among them, and its own march with them):
//   at both               the viewer's own march: its road in ink where it has been, in gold over ink where it still
//                         goes, an arrowhead in its nation's colour where the map's own marker walks near, the
//                         road's end ringed. This viewer's road alone: the cast holds no other
//   the middle distance   a host that stands is the map's own flag of the tile view (map/sprites.mjs `flags`: the
//                         nation's colour, the troops, the stamina as a bar), on the same tile — so a host is the
//                         same thing at the same place on either side of the step between the two views. The
//                         viewer's own has a gold rim, and the brass pip when it can be given an order this turn; one
//                         that is forming, or has arrived and waits, has a dashed rim. On the label canvas, upright
//   the world chart       the same hosts as small pennons (no number)
// A host is in the cast only if it is the viewer's own or stands on a tile the viewer sees (living/actors.mjs): no
// flag here is made of a count.
import { RADIUS, project } from '../../map.mjs';
import { FACTION_COLORS } from '../fi18n.mjs';
import { smoothPath, tracePath } from '../fx/draw.mjs';
import { YOURS } from '../map/chart.mjs';
import { marchTagText, paintActPip, paintBellTag } from '../map/hostmarks.mjs';
import { placePoint } from '../map/opening.mjs';
import { paintS1Marks } from '../map/s1marks.mjs';
import { loadOf, paintCartArt } from '../map/structures.mjs';
import { standing, upright } from '../map/tilt.mjs';
import { paintBadge } from '../people/activity.mjs';
import { FACTION_FILL, FACTION_DARK } from '../people/avatar.mjs';
import { pointOn, routePoints } from './carts.mjs';
import { marchPoint } from './paint.mjs';
import { paintSeal } from './seal.mjs';

const TAU = Math.PI * 2;
/**
 * A host's flag from afar, screen px: the map's own flag of the tile view where its figures are too small to stand
 * (map/sprites.mjs `flags` — a test reads the two together): `w` × `h`, `gap` between two flags of one tile, its top
 * `drop` under the tile's middle (`home`: under a village's own picture, for a host of the viewer's that stands on
 * its village), a dark back `back` wider all round with `foot` more below for the stamina's bar (`bar` high), the
 * figures `font` high; the gold rim of the viewer's own `rim` wide. `pennon`: how tall the world chart's pennon is.
 */
export const FLAG = Object.freeze({ w: 44, h: 15, gap: 3, drop: 4, home: 12, back: 1.5, foot: 7, bar: 3, font: 12, rim: 1.6, pennon: 12 });
/**
 * Where a flag hangs that would lie on another: the rows it is tried in, from its own (0) — one lower, one higher,
 * two lower, … (a row: the flag with its bar, and two px). Three rows away is as far as a flag is still read with its
 * tile; in a crowd that leaves it no room in any of them it stays in its own row and lies on its neighbour, as the
 * map's own flags of the tile view do (they are never moved).
 */
export const FLAG_ROWS = Object.freeze([0, 1, -1, 2, -2, 3, -3]);
/** The viewer's own march from afar, screen px: its arrowhead's length at the middle distance and on the world chart, and the ring at its road's end. */
export const MARCH_AFAR = Object.freeze({ head: 9, headWorld: 6.5, end: 6.5, endWorld: 4.5 });
/**
 * Screen sizes of the far marks, px: a cart's body, a badge's radius, the forge's point, a bead on the world chart,
 * a departure's point there, and the opened seal of a host that has arrived (its radius at the middle distance).
 */
export const AFAR = Object.freeze({ cart: 30, badge: 9, forge: 4.2, bead: 3.4, seal: 3, landed: 6 });

/** A caravan's road and where its cart is, world px: `{pts, at}` (the tiles' middles: from afar a village's gate is the village). */
const roadOf = a => { const pts = routePoints(a.hexes); return { pts, at: pointOn(pts, a) }; };
/** How far along a smoothed path (fx/draw.mjs smoothPath) the point `at` lies, 0..1: the share of the path's length at the place of the path nearest to it. */
export function shareOn(path, at) {
  const { pts, len, total } = path;
  if (!(pts?.length > 1) || !(total > 0)) return 0;
  let best = Infinity, share = 0;
  for (let j = 1; j < pts.length; j++) {
    const ax = pts[j - 1].x, ay = pts[j - 1].y, sx = pts[j].x - ax, sy = pts[j].y - ay, s2 = sx * sx + sy * sy;
    const t = s2 > 0 ? Math.max(0, Math.min(1, ((at.x - ax) * sx + (at.y - ay) * sy) / s2)) : 0;
    const d = Math.hypot(ax + sx * t - at.x, ay + sy * t - at.y);
    if (d < best) { best = d; share = (len[j - 1] + Math.sqrt(s2) * t) / total; }
  }
  return share;
}

/**
 * Paint the cast from afar into `ctx` (the map's world space). `st`: `{zoom, lod ('province' | 'world'), still}` as
 * the map gives it; `marks`: the map's own S1 marks of this frame (`{vaults, structures, caravans}`, without the
 * caravans the cast walks), `faction` the viewer's; `standAt(x, y)` what the tilt asks of a figure there; `drawn`
 * takes `{id, part: 'far:…'}` of each mark. Returns how many marks of the cast were drawn.
 */
export function paintAfar(ctx, st, cast, { marks = null, faction = null, standAt = () => null, drawn = null } = {}) {
  const z = st.zoom, px = 1 / z, mid = st.lod === 'province';
  let n = 0;
  const stand = (x, y, fn) => standing(ctx, standAt(x, y), x, y, fn);
  // the S1 things the map draws near, at the middle distance too (its own painter, its own art)
  if (mid && marks) { try { paintS1Marks(ctx, marks, { zoom: z, faction, stand }); } catch { /* a mark that cannot be drawn is left out */ } }

  // ---- caravans: the road, the turns along it, the cart (a bead on the world chart)
  for (const a of cast) {
    if (a.kind !== 'cart' || !(a.hexes?.length > 1)) continue;
    const { pts, at } = roadOf(a), colour = a.own ? YOURS.gold : FACTION_COLORS[a.faction] ?? '#9a9a9a';
    const line = (from, to, head = null, tail = null) => {
      ctx.beginPath();
      if (head) ctx.moveTo(head.x, head.y); else ctx.moveTo(pts[from].x, pts[from].y);
      for (let i = head ? from : from + 1; i <= to; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (tail) ctx.lineTo(tail.x, tail.y);
      ctx.stroke();
    };
    const last = pts.length - 1, k = Math.min(a.k, last);
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash?.([]);
    // where it has been, in ink; where it goes, in its owner's colour over a dark line
    ctx.strokeStyle = 'rgba(20,14,6,.5)'; ctx.lineWidth = (mid ? 2.2 : 1.6) * px;
    line(0, k, null, at);
    ctx.strokeStyle = 'rgba(20,14,6,.38)'; ctx.lineWidth = (mid ? 4 : 3) * px;
    line(Math.min(k + 1, last), last, at);
    ctx.strokeStyle = colour; ctx.lineWidth = (mid ? 2 : 1.5) * px; ctx.setLineDash?.(mid ? [6 * px, 5 * px] : []);
    line(Math.min(k + 1, last), last, at);
    ctx.setLineDash?.([]);
    if (mid) {
      // the turns: a bar across the road where the cart stands as each turn begins; the road's end ringed
      for (const m of a.marks ?? []) {
        const p = pointOn(pts, m), i = Math.min(m.k, pts.length - 2), sx = pts[i + 1].x - pts[i].x, sy = pts[i + 1].y - pts[i].y, len = Math.hypot(sx, sy) || 1;
        const nx = -sy / len, ny = sx / len;
        ctx.strokeStyle = 'rgba(14,22,20,.85)'; ctx.lineWidth = 3.2 * px;
        ctx.beginPath(); ctx.moveTo(p.x - nx * 5 * px, p.y - ny * 5 * px); ctx.lineTo(p.x + nx * 5 * px, p.y + ny * 5 * px); ctx.stroke();
        ctx.strokeStyle = '#f4efe0'; ctx.lineWidth = 1.4 * px;
        ctx.beginPath(); ctx.moveTo(p.x - nx * 4 * px, p.y - ny * 4 * px); ctx.lineTo(p.x + nx * 4 * px, p.y + ny * 4 * px); ctx.stroke();
      }
      ctx.strokeStyle = colour; ctx.lineWidth = 1.8 * px;
      ctx.beginPath(); ctx.arc(pts[last].x, pts[last].y, 6 * px, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    if (mid) {
      // the cart itself, at a size that reads (never smaller than it stands on its tile)
      const u = Math.max(RADIUS * 0.95 * 1.25, AFAR.cart * px);
      stand(at.x, at.y, () => paintCartArt(ctx, at.x, at.y, u, { faction: a.faction ?? 0, own: a.own, load: loadOf(a.cargo), dir: at.dir }));
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(20,14,6,.7)'; ctx.beginPath(); ctx.arc(at.x, at.y, (AFAR.bead + 1.2) * px, 0, TAU); ctx.fill();
      ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(at.x, at.y, AFAR.bead * px, 0, TAU); ctx.fill();
      ctx.restore();
    }
    drawn?.push({ id: a.id, part: 'far:cart', x: at.x, y: at.y, k: a.k, f: a.f });
    n++;
  }

  // ---- the viewer's own march on the road: where it has been, in ink; where it still goes, in gold over ink (as a
  // caravan of the viewer's own); the road's end ringed; an arrowhead in its nation's colour where the map's own
  // marker walks near (living/paint.mjs marchPoint). A road is drawn of a march of the viewer's own alone
  for (const a of cast) {
    if (a.kind !== 'march' || !a.own || !(a.hexes?.length > 1)) continue;
    const path = smoothPath(a.hexes.map(h => project(h.q, h.r))), at = marchPoint(a);
    if (!(path.pts?.length > 1) || !(path.total > 0) || !at) continue;
    // (how far along the path its marker stands — the marker's point is the map's own, and lies on this path)
    const pts = path.pts, share = shareOn(path, at);
    const end = pts[pts.length - 1], f = a.faction ?? 6;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash?.([]);
    ctx.strokeStyle = 'rgba(20,14,6,.55)'; ctx.lineWidth = (mid ? 2.6 : 1.8) * px;
    if (tracePath(ctx, path, 0, share)) ctx.stroke();
    ctx.strokeStyle = 'rgba(20,14,6,.42)'; ctx.lineWidth = (mid ? 4.4 : 3.2) * px;
    if (tracePath(ctx, path, share, 1)) ctx.stroke();
    ctx.strokeStyle = YOURS.gold; ctx.lineWidth = (mid ? 2.2 : 1.6) * px; ctx.setLineDash?.(mid ? [7 * px, 5 * px] : []);
    if (tracePath(ctx, path, share, 1)) ctx.stroke();
    ctx.setLineDash?.([]);
    const er = (mid ? MARCH_AFAR.end : MARCH_AFAR.endWorld) * px;
    ctx.strokeStyle = 'rgba(20,14,6,.62)'; ctx.lineWidth = (mid ? 3.6 : 2.8) * px; ctx.beginPath(); ctx.arc(end.x, end.y, er, 0, TAU); ctx.stroke();
    ctx.strokeStyle = YOURS.gold; ctx.lineWidth = (mid ? 1.9 : 1.5) * px; ctx.beginPath(); ctx.arc(end.x, end.y, er, 0, TAU); ctx.stroke();
    // the arrowhead, the way it goes
    const L = (mid ? MARCH_AFAR.head : MARCH_AFAR.headWorld) * px, way = Math.hypot(at.dx ?? 1, at.dy ?? 0) || 1, ux = (at.dx ?? 1) / way, uy = (at.dy ?? 0) / way;
    const head = () => { ctx.beginPath(); ctx.moveTo(at.x + ux * L * 0.62, at.y + uy * L * 0.62); ctx.lineTo(at.x - ux * L * 0.5 - uy * L * 0.48, at.y - uy * L * 0.5 + ux * L * 0.48); ctx.lineTo(at.x - ux * L * 0.2, at.y - uy * L * 0.2); ctx.lineTo(at.x - ux * L * 0.5 + uy * L * 0.48, at.y - uy * L * 0.5 - ux * L * 0.48); ctx.closePath(); };
    ctx.lineJoin = 'round';
    head(); ctx.strokeStyle = 'rgba(20,14,6,.85)'; ctx.lineWidth = 4.4 * px; ctx.stroke();
    head(); ctx.strokeStyle = YOURS.gold; ctx.lineWidth = 2.4 * px; ctx.stroke();
    head(); ctx.fillStyle = FACTION_FILL[f] ?? '#8a8a80'; ctx.fill();
    ctx.restore();
    drawn?.push({ id: a.id, part: 'far:march', x: at.x, y: at.y, share, end: { x: end.x, y: end.y } });
    n++;
  }

  // ---- the viewer's own village: a building going up (the page's badge, its share round it), the forge's light
  for (const a of cast) {
    if (a.kind === 'build' && !a.queued && mid) {
      const p = placePoint(a.place);
      if (!p) continue;
      const x = p.x - RADIUS * 0.9, y = p.y - RADIUS * 0.35, r = AFAR.badge;
      const f = a.faction ?? 6;
      stand(x, y, () => {
        paintBadge(ctx, x, y, 'build', { faction: f, zoom: z, r, fill: FACTION_FILL[f] ?? '#8a8a80', dark: FACTION_DARK[f] ?? '#3a3a34' });
        // how far along it is: a ring round the badge, filled from the top
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(14,22,20,.6)'; ctx.lineWidth = 3.6 * px; ctx.beginPath(); ctx.arc(x, y, (r + 4) * px, 0, TAU); ctx.stroke();
        if (a.share > 0.004) { ctx.strokeStyle = '#f3d58a'; ctx.lineWidth = 2.2 * px; ctx.beginPath(); ctx.arc(x, y, (r + 4) * px, -Math.PI / 2, -Math.PI / 2 + TAU * a.share); ctx.stroke(); }
        ctx.restore();
      });
      drawn?.push({ id: a.id, part: 'far:build', x, y, share: a.share });
      n++;
    } else if (a.kind === 'workshop' && mid) {
      const p = placePoint(a.place);
      if (!p) continue;
      const x = p.x + RADIUS * 1.0, y = p.y - RADIUS * 0.3, r = AFAR.forge * px, lit = a.state !== 'cold', k = a.state === 'full' ? 1 : 0.5;
      ctx.save();
      if (lit) {
        const g = ctx.createRadialGradient?.(x, y, 0, x, y, r * 3.4);
        if (g?.addColorStop) { g.addColorStop(0, `rgba(255,190,90,${(0.75 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(255,150,60,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, TAU); ctx.fill(); }
      }
      ctx.fillStyle = 'rgba(20,14,6,.8)'; ctx.beginPath(); ctx.arc(x, y, r + 1.2 * px, 0, TAU); ctx.fill();
      ctx.fillStyle = a.state === 'full' ? '#ffd27a' : a.state === 'short' ? '#c2562a' : '#4a443e'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.restore();
      drawn?.push({ id: a.id, part: 'far:forge', x, y, state: a.state });
      n++;
    }
  }

  // (No pennon with a count of hosts stands in a province: living/facts.mjs says why. The armies from afar are still
  // to be made, from the hosts the near view shows, each at its own tile.)

  // ---- another nation's departure: the page's "departed" badge where it left (a point on the world chart)
  for (const a of cast) {
    if (a.kind !== 'seal') continue;
    const p = placePoint(a.place);
    if (!p) continue;
    const f = a.faction ?? 6;
    if (mid) stand(p.x, p.y - RADIUS * 0.5, () => paintBadge(ctx, p.x, p.y - RADIUS * 0.5, 'depart', { faction: f, zoom: z, r: AFAR.badge, fill: FACTION_FILL[f] ?? '#8a8a80', dark: FACTION_DARK[f] ?? '#3a3a34' }));
    else {
      ctx.save();
      ctx.fillStyle = 'rgba(20,14,6,.75)'; ctx.beginPath(); ctx.arc(p.x, p.y, (AFAR.seal + 1.2) * px, 0, TAU); ctx.fill();
      ctx.fillStyle = FACTION_FILL[f] ?? '#b07a12'; ctx.beginPath(); ctx.arc(p.x, p.y, AFAR.seal * px, 0, TAU); ctx.fill();
      ctx.restore();
    }
    drawn?.push({ id: a.id, part: 'far:seal', x: p.x, y: p.y });
    n++;
  }

  // ---- another nation's host that has arrived and waits for its turn to be decided: its opened seal on the tile it
  // arrived on, ringed in its nation's colour (on the world chart a ring with no point in it: a departure is a point)
  for (const a of cast) {
    if (a.kind !== 'landed') continue;
    const p = placePoint(a.place);
    if (!p) continue;
    const colour = FACTION_FILL[a.faction ?? 6] ?? '#8a8a80', rr = (mid ? AFAR.landed * 1.6 : AFAR.seal + 1.8) * px;
    ctx.save();
    ctx.strokeStyle = 'rgba(20,14,6,.72)'; ctx.lineWidth = (mid ? 3.6 : 2.8) * px; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = colour; ctx.lineWidth = (mid ? 1.9 : 1.5) * px; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.stroke();
    ctx.restore();
    // (the seal in its nation's own wax, as it lies near — living/seal.mjs —; at this size it carries no sigil)
    if (mid) paintSeal(ctx, p.x, p.y, AFAR.landed * px, { faction: a.faction, split: 0.36, crest: false });
    drawn?.push({ id: a.id, part: 'far:landed', x: p.x, y: p.y, wax: Number.isInteger(a.faction) ? a.faction : null });
    n++;
  }
  return n;
}

/**
 * The hosts of the cast as the far views tell them: one flag for the hosts of one nation that stand on one tile —
 * the viewer's own apart from the other hosts of its nation —, `[{id, x, y (the tile's middle, world px), at: {p, q,
 * tile}, faction, own, n (hosts), troops, stamina (the weakest's; null where no record says it), ready (one of them
 * can be given an order this turn), home (the viewer's own, on its own village), state (null: they stand | 'forming'
 * | 'sealed': arrived, the seal not yet open | 'waiting': arrived and open, the turn not yet decided), i (its place
 * among the flags of its tile), hosts: [the actors' ids]}]`, in a stable order.
 * A host of another nation that stands on a village of its own nation has no flag: the map's own flags leave it to
 * that village's plate, and from afar the village is its mark. A host with nothing to count (no troops said, and
 * standing) has none either, as near.
 */
export function farFlags(cast) {
  const groups = new Map();
  const add = (a, state, order) => {
    const at = a.place, c = at && [at.p, at.q, at.tile].every(Number.isInteger) ? placePoint(at) : null;
    if (!c) return;
    const tile = `${at.p},${at.q},${at.tile}`, key = `${tile}|${a.faction ?? 'x'}|${a.own ? 1 : 0}|${state ?? ''}`;
    const g = groups.get(key) ?? { id: `flag:${key}`, tile, x: c.x, y: c.y, at: { p: at.p, q: at.q, tile: at.tile }, faction: a.faction ?? null, own: !!a.own, n: 0, troops: 0, stamina: null, ready: false, home: false, state: state ?? null, order, hosts: [] };
    g.n++;
    g.troops += Number(a.troops) > 0 ? Number(a.troops) : 0;
    if (Number.isFinite(a.stamina)) g.stamina = g.stamina === null ? a.stamina : Math.min(g.stamina, a.stamina);
    g.ready ||= !!a.ready; g.home ||= !!a.home; g.order = Math.min(g.order, order);
    g.hosts.push(a.id);
    groups.set(key, g);
  };
  for (const a of cast ?? []) {
    if (a.kind === 'host') { if (a.own || !a.garrison) add(a, a.forming ? 'forming' : null, a.own ? -1 : Number.isInteger(a.order) ? a.order : 0); }
    else if (!a.own) continue;
    else if (a.kind === 'forming') add(a, 'forming', -1);
    else if (a.kind === 'await') add(a, 'sealed', -1);
    else if (a.kind === 'pending') add(a, 'waiting', -1);
  }
  const out = [...groups.values()].filter(g => g.troops > 0 || g.state === 'sealed' || g.state === 'waiting')
    .sort((a, b) => (a.tile < b.tile ? -1 : a.tile > b.tile ? 1 : 0) || (a.own === b.own ? 0 : a.own ? -1 : 1) || a.order - b.order || (a.faction ?? 9) - (b.faction ?? 9) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const seats = new Map();
  for (const g of out) { g.i = seats.get(g.tile) ?? 0; seats.set(g.tile, g.i + 1); delete g.order; }
  return out;
}

/** Troops as the map's own flag says them: 950, 1.2k, 12k; `?` where none is said. */
const flagTroops = n => (!(n > 0) ? '?' : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
/** The colour of a host's stamina bar, as the map's own flag has it: spent, not enough for a march yet, enough. */
const staminaColour = s => (s < 40 ? '#e0533d' : s < 74 ? '#e0a83d' : '#5fbf6a');

/**
 * Paint the hosts of the cast from afar into `g` — the map's upright label canvas, in the map's world space, armed
 * upright (map/tilt.mjs) —: at the middle distance each as the map's own flag of the tile view, on its tile; on the
 * world chart as a small pennon. `pass`: the frame's label pass (map/labelpass.mjs): a flag's box is taken in it, so
 * that no line of the cast is laid over a flag. `drawn` takes `{id, part: 'far:host', …}` of each. Returns how many.
 */
export function paintFarFlags(g, cast, { zoom = 1, lod = 'province', drawn = null, pass = null } = {}) {
  if (!g?.save || !(zoom > 0)) return 0;
  const k = 1 / zoom, mid = lod === 'province';
  let n = 0;
  // (from here two tiles that lie side by side are closer than a flag is wide — seen on the sample world,
  // 2026-11-24: the flag of a host at the gates lay on the flag of the hosts in the village. The flags of ONE tile
  // stay side by side, as the map's own stand — two hosts that met on a tile are read as a pair —, and a tile's row
  // of flags that would lie on a row already placed hangs a row lower, or with no room there a row higher, and so
  // on: still under its own tile's middle across. A tile with a flag of the viewer's own is placed first, then the
  // others from the top of the picture down. A tile that is a village of the viewer's own hangs its row under the
  // village's picture, whoever stands there with the viewer's own hosts)
  const flags = farFlags(cast), drops = new Map(), placed = [];
  if (mid) {
    const w = FLAG.w * k, h = (FLAG.h + FLAG.foot) * k, pitch = (FLAG.h + FLAG.foot + 2) * k;
    const lies = b => placed.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    const tiles = new Map();
    for (const f of flags) { const t = tiles.get(f.tile) ?? { tile: f.tile, x: f.x, y: f.y, n: 0, own: false, home: false }; t.n++; t.own ||= f.own; t.home ||= f.home; tiles.set(f.tile, t); }
    for (const t of [...tiles.values()].sort((a, b) => (a.own === b.own ? 0 : a.own ? -1 : 1) || a.y - b.y || a.x - b.x)) {
      const drop = (t.home ? FLAG.home : FLAG.drop) * k;
      const box = { x: t.x - w / 2 - FLAG.back * k, y: t.y + drop - FLAG.back * k, w: t.n * w + (t.n - 1) * FLAG.gap * k + 2 * FLAG.back * k, h };
      const row = FLAG_ROWS.find(r => !lies({ ...box, y: box.y + r * pitch })) ?? 0;
      drops.set(t.tile, { y: drop + row * pitch, row });
      placed.push({ ...box, y: box.y + row * pitch });
      // a row that hangs away from its tile is tied to it: a thin line from the tile's middle to the row's near
      // edge, and a dot on the tile (as a line of the cast that stands away from what it names, living/index.mjs)
      if (row !== 0) {
        const to = row > 0 ? t.y + drop + row * pitch - FLAG.back * k : t.y + drop + row * pitch + (FLAG.h + FLAG.foot - FLAG.back) * k;
        upright(g, t.x, t.y, () => {
          g.save();
          g.lineCap = 'round'; g.setLineDash?.([]);
          g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(t.x, to); g.stroke();
          g.strokeStyle = 'rgba(244,239,224,.95)'; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(t.x, to); g.stroke();
          g.fillStyle = 'rgba(14,22,20,.8)'; g.beginPath(); g.arc(t.x, t.y, 3 * k, 0, TAU); g.fill();
          g.fillStyle = 'rgba(244,239,224,.95)'; g.beginPath(); g.arc(t.x, t.y, 1.9 * k, 0, TAU); g.fill();
          g.restore();
        });
      }
    }
  }
  for (const f of flags) {
    const colour = FACTION_COLORS[f.faction] ?? '#8a8f86', gold = '#f3d58a';
    if (!mid) {
      // the world chart: a pennon on its pole, the viewer's own rimmed in gold (a host that is still forming has none)
      if (f.state === 'forming') continue;
      const x = f.x + f.i * 7 * k, y = f.y, top = y - FLAG.pennon * k;
      upright(g, f.x, f.y, () => {
        g.save();
        g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash?.([]);
        // (its foot: a dark spot on the ground — under the viewer's own a gold disc, so that it is told from the
        // other hosts of its nation at this size, where a rim round the cloth is two px of a dozen)
        g.fillStyle = 'rgba(20,14,6,.5)'; g.beginPath(); g.ellipse?.(x, y, (f.own ? 4.2 : 2.8) * k, (f.own ? 2.6 : 1.4) * k, 0, 0, TAU); g.fill();
        if (f.own) { g.fillStyle = gold; g.beginPath(); g.ellipse?.(x, y, 3 * k, 1.7 * k, 0, 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(20,14,6,.9)'; g.lineWidth = 2.4 * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x, top); g.stroke();
        g.strokeStyle = f.own ? gold : '#efe6d2'; g.lineWidth = 1 * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x, top); g.stroke();
        const cloth = () => { g.beginPath(); g.moveTo(x, top); g.lineTo(x + 9.5 * k, top + 1.7 * k); g.lineTo(x + 6.4 * k, top + 3.5 * k); g.lineTo(x + 9.5 * k, top + 5.3 * k); g.lineTo(x, top + 7 * k); g.closePath(); };
        cloth(); g.strokeStyle = 'rgba(20,14,6,.9)'; g.lineWidth = (f.own ? 3.2 : 2) * k; g.stroke();
        if (f.own) { cloth(); g.strokeStyle = gold; g.lineWidth = 1.5 * k; g.stroke(); }
        cloth(); g.fillStyle = colour; g.fill();
        g.restore();
      });
      drawn?.push({ id: f.id, part: 'far:host', form: 'pennon', x, y, at: f.at, faction: f.faction, own: f.own, n: f.n, state: f.state, hosts: [...f.hosts] });
      n++;
      continue;
    }
    // the middle distance: the map's own flag (map/sprites.mjs `flags`), on the same tile and at the same size
    const w = FLAG.w * k, h = FLAG.h * k, hung = drops.get(f.tile), x = f.x - w / 2 + f.i * (w + FLAG.gap * k), y = f.y + (hung?.y ?? FLAG.drop * k);
    const text = `⚔${flagTroops(f.troops)}`, dashed = f.state !== null;
    upright(g, f.x, f.y, () => {
      g.save();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash?.([]);
      g.beginPath(); g.roundRect?.(x - FLAG.back * k, y - FLAG.back * k, w + 2 * FLAG.back * k, h + FLAG.foot * k, 6 * k); g.fillStyle = '#1a1d22'; g.fill();
      // (one that is not standing yet — forming, or arrived and not decided — is paler under its dashed rim)
      if (dashed) g.globalAlpha *= 0.78;
      g.beginPath(); g.roundRect?.(x, y, w, h, 5 * k); g.fillStyle = colour; g.fill();
      if (dashed) g.globalAlpha /= 0.78;
      // the viewer's own: a gold rim (gold is the viewer's own: UX brief §5.3); not standing yet: the rim dashed
      if (f.own || dashed) { if (dashed) g.setLineDash?.([3 * k, 2 * k]); g.strokeStyle = f.own ? gold : '#fffaf0'; g.lineWidth = (f.own ? FLAG.rim : 1.2) * k; g.stroke(); g.setLineDash?.([]); }
      g.fillStyle = '#fffaf0'; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;
      g.fillText?.(text, x + w / 2 - (f.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);
      // more than one host: their number in a small dot at the flag's corner
      if (f.n > 1) { g.fillStyle = '#1a1d22'; g.beginPath(); g.arc(x + w - 1 * k, y + 1 * k, 8 * k, 0, TAU); g.fill(); g.fillStyle = '#fffaf0'; g.fillText?.(String(f.n), x + w - 1 * k, y + 1.5 * k); }
      if (f.stamina !== null) {
        const st = Math.max(0, Math.min(1, f.stamina / 120));
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect?.(x, y + h + 1.5 * k, w, FLAG.bar * k);
        g.fillStyle = staminaColour(f.stamina); g.fillRect?.(x, y + h + 1.5 * k, w * st, FLAG.bar * k);
      }
      // it can be given an order this turn: the brass pip of the tile view (map/hostmarks.mjs), at the flag's near corner
      if (f.own && f.ready && f.state === null) paintActPip(g, x - 1 * k, y - 1 * k, k);
      g.restore();
    });
    const box = { x: x - FLAG.back * k, y: y - FLAG.back * k, w: w + 2 * FLAG.back * k, h: h + FLAG.foot * k };
    try { pass?.block?.(f.x, f.y, box); } catch { /* a pass that takes no boxes */ }
    drawn?.push({ id: f.id, part: 'far:host', form: 'flag', x, y, w, h, at: f.at, text, faction: f.faction, own: f.own, n: f.n, troops: f.troops, stamina: f.stamina, ready: f.own && f.ready && f.state === null, state: f.state, hosts: [...f.hosts],
      ...(hung?.row ? { row: hung.row } : {}) });
    n++;
  }
  return n;
}

/**
 * The words of the viewer's own march from afar (the middle distance only): over its arrowhead, the map's own line of
 * the tile view — 「ターン 48 に到着 · あなたにだけ見えます」 (map/hostmarks.mjs marchTagText) —, placed by the frame's
 * label pass. `drawn` takes `{id, part: 'far:tag', text}`. Returns how many lines were laid.
 */
export function paintFarWords(g, cast, { zoom = 1, lod = 'province', drawn = null, pass = null } = {}) {
  if (!g?.save || !(zoom > 0) || lod !== 'province') return 0;
  let n = 0;
  for (const a of cast ?? []) {
    if (a.kind !== 'march' || !a.own || !(a.hexes?.length > 1)) continue;
    const at = marchPoint(a), text = marchTagText(Number.isInteger(a.arriveBell) ? a.arriveBell : null);
    if (!at || !text) continue;
    const box = paintBellTag(g, at.x, at.y, text, { zoom, place: 'above', gap: 12, anchor: { x: at.x, y: at.y }, pass, size: 11.5 });
    if (!box) continue;
    drawn?.push({ id: a.id, part: 'far:tag', text });
    n++;
  }
  return n;
}
