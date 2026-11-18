// The living map from afar (workstream 07, living/): the same cast, at the same places, as small marks.
//
// Near, the map's tile painter draws the land and the cast stands on it (living/paint.mjs). At the middle distance and
// on the world chart that painter does not run; the map calls `afar` after its own far marks (map/fmap.mjs), and what
// the cast says is drawn here, so that nothing that was a fact near stops being one when the viewer steps back:
//
//   the middle distance   a caravan on its inked road with the turns marked, its cart at a size that reads; the S1
//                         things the map draws near (storehouses, towers, palisades: map/s1marks.mjs, the map's own
//                         painter); the page's own round badge (people/activity.mjs paintBadge) for a building going
//                         up, with its share as a ring, and for another nation's departure where it left; the forge
//                         as a point of light, or a dark point
//   the world chart       the caravans' roads as lines with a bead where each cart is; a departure as a point
//
// A departure is its origin and nothing more here too: no line, no heading (the badge is the page's own "departed"
// flag, the one its tooltips use). Sizes are in screen px, so a mark is as large on any zoom.
import { RADIUS } from '../../map.mjs';
import { FACTION_COLORS } from '../fi18n.mjs';
import { YOURS } from '../map/chart.mjs';
import { placePoint } from '../map/opening.mjs';
import { paintS1Marks } from '../map/s1marks.mjs';
import { loadOf, paintCartArt } from '../map/structures.mjs';
import { standing } from '../map/tilt.mjs';
import { paintBadge } from '../people/activity.mjs';
import { FACTION_FILL, FACTION_DARK } from '../people/avatar.mjs';
import { pointOn, routePoints } from './carts.mjs';

const TAU = Math.PI * 2;
/** Screen sizes of the far marks, px: a cart's body, a badge's radius, the forge's point, a bead on the world chart. */
export const AFAR = Object.freeze({ cart: 30, badge: 9, forge: 4.2, bead: 3.4, seal: 3 });

/** A caravan's road and where its cart is, world px: `{pts, at}` (the tiles' middles: from afar a village's gate is the village). */
const roadOf = a => { const pts = routePoints(a.hexes); return { pts, at: pointOn(pts, a) }; };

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

  // ---- the armies: in each province the viewer sees, a small pennon a nation that has hosts there, with how many
  // (the viewer's own nation first). From the public overview: a count in a province, not a place in it
  for (const a of cast) {
    if (a.kind !== 'hosts') continue;
    const c = placePoint(a.place);
    if (!c) continue;
    const order = [...Array(6).keys()].filter(f => a.counts?.[f] > 0).sort((x, y) => (x === faction ? -1 : y === faction ? 1 : x - y));
    if (!order.length) continue;
    const w = (mid ? 22 : 17) * px, h = (mid ? 14 : 11) * px, gap = 3 * px, total = order.length * w + (order.length - 1) * gap;
    const x0 = c.x - total / 2, y0 = c.y + RADIUS * (mid ? 2.7 : 2.3);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${(mid ? 10.5 : 8.5) * px}px system-ui, -apple-system, "Hiragino Sans", sans-serif`;
    order.forEach((f, i) => {
      const x = x0 + i * (w + gap);
      // a pennon: the nation's colour, a notch in its fly, a dark edge (gold for the viewer's own)
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + w, y0); ctx.lineTo(x + w - h * 0.32, y0 + h / 2); ctx.lineTo(x + w, y0 + h); ctx.lineTo(x, y0 + h); ctx.closePath();
      ctx.fillStyle = FACTION_FILL[f] ?? '#8a8a80'; ctx.fill();
      ctx.strokeStyle = f === faction ? YOURS.gold : 'rgba(20,14,6,.85)'; ctx.lineWidth = (f === faction ? 1.8 : 1.2) * px; ctx.stroke();
      ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = 'rgba(20,14,6,.7)'; ctx.lineWidth = 2.2 * px;
      const label = String(a.counts[f]);
      ctx.strokeText?.(label, x + w * 0.42, y0 + h / 2 + 0.5 * px); ctx.fillText?.(label, x + w * 0.42, y0 + h / 2 + 0.5 * px);
    });
    ctx.restore();
    drawn?.push({ id: a.id, part: 'far:hosts', x: c.x, y: y0, counts: [...a.counts] });
    n++;
  }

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
  return n;
}
