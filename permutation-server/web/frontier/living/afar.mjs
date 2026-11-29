// The living map from afar (workstream 07, living/): the same cast, at the same places, as small marks.
//
// Near, the map's tile painter draws the land and the cast stands on it (living/paint.mjs). At the middle distance and
// on the world chart that painter does not run; the map calls `afar` after its own far marks (map/fmap.mjs), and what
// the cast says is drawn here, on the tile it is on near. Not all of the cast: the troops kept in the viewer's own
// village (`reserve`), a threat at its gates (`threat`) and a building that waits its turn in the line have no mark
// from afar; on the world chart a building going up, the forge and a host that is forming have none either. (Until
// 2026-11-24 this said that nothing that is a fact near stops being one from afar; no host and no march was drawn
// here then.)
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
// The nations' borders (2026-11-24: until then every nation's land had the same rim, and whom the viewer's nation
// is at war with was said in a list of the village's screen alone):
//   at both               round the land of each other nation, just inside its rim, lines about that nation and the
//                         viewer's: war a line with teeth, passage a dotted line, alliance a plain line. Two lines —
//                         the outer in that nation's colour: what it has declared of the viewer's nation; the inner
//                         in the colour of the viewer's nation: what the viewer's has declared of it —, but where
//                         each lets the other pass, one dotted line; and from so far off that two lines could not be
//                         told apart, one line of the harsher stance (living/borders.mjs: which lines, where, and
//                         what the zoom leaves of them). Made of two public records — who holds each Province's
//                         keep, the nations' table — and of nothing the viewer's survey says. On the ground, under
//                         every other far mark, with the map's lens of the realms alone (living/index.mjs). What
//                         the lines mean is said in words at the middle distance: below.
//
// The armies (2026-11-24: until then every host was gone the moment the viewer stepped back past the tile view, the
// viewer's own among them, and its own march with them):
//   at both               the viewer's own march: its road in ink where it has been, in gold over ink where it still
//                         goes, an arrowhead in its nation's colour where the map's own marker walks near, the
//                         road's end ringed. This viewer's road alone: the cast holds no other
//   the middle distance   a host that stands is a flag in the form of the map's own flag of the tile view
//                         (map/sprites.mjs `flags`: the nation's colour, the troops written in that nation's "on"
//                         colour — palette.mjs NATION_ON, so that they can be read on a pale flag —, the stamina as
//                         a bar), on the same tile. It is not that flag in everything: the viewer's own hosts have a flag apart
//                         from the other hosts of their nation, with a gold rim, and the brass pip when one can be
//                         given an order this turn; one that is forming, or has arrived and waits, has a dashed
//                         rim; no bar is drawn where no record says the stamina; and a tile's row of flags that
//                         would lie on another tile's hangs a row lower or higher, tied to its tile (the map's own
//                         are never moved). Which hosts, in what order, in which row: living/farflags.mjs. On the
//                         label canvas, upright
//   the world chart       the same hosts as small pennons (no number; none for one that is forming)
// A host is in the cast only if it is the viewer's own or stands on a tile the viewer sees (living/actors.mjs): no
// flag here is made of a count.
//
// The traces of battles (2026-11-24: until then a fight that was decided left nothing on the far views — the map's
// own mark there is one disc at a Province's middle while a clash is due in it, whichever tile it is on):
//   at both               on the tile a fight was decided on, two crossed blades in ink on the ground — in gold over
//                         ink where a host of the viewer's own fought, or on the viewer's own village —, paler with
//                         each turn since, gone after three (on the world chart a small cross, beside where a pennon
//                         stands). Which tiles, whose to see and for how long is the memory's to say (living/
//                         traces.mjs): a tile the viewer saw when the page first held the clash's record, the
//                         viewer's own village, a tile the viewer's own host fought on. Nothing of who fought is
//                         drawn.
//
// The words (2026-11-24: until then the middle distance said one thing in words, the turn the viewer's own march
// arrives in; what a border's lines mean was said nowhere on the map):
//   the middle distance   a land's border in words, once a land in the picture, under the middle of the Province of
//                         it that is nearest the picture's middle: whose land, and what that nation and the viewer's
//                         have declared of each other — one line where both have declared the same, two where they
//                         differ (both or neither), each marked in the bright colour of the nation whose stance it
//                         says: the hue of that nation's line on the ground, which is drawn in its dark shade
//                         (living/farwords.mjs). Quieter where each lets the other pass. Only of a border this
//                         picture has drawn. Over another nation's departure, the tile view's own line of it (who,
//                         how many, the turn it arrives in, that where it goes is sealed) — of the three nearest the
//                         picture's middle among those in the picture. Over a caravan of the viewer's own that is
//                         in the picture, the tile view's line of it (what it carries, where to, the turn it
//                         arrives in).
//   the world chart       no words.
// Every line but the march's own YIELDS: it is laid only where a place near enough is free of what the frame's label
// pass knows — the labels the map places through it (a village's plate), the flags, the HUD —, of what the ground
// shows of the cast (a battle's trace, a badge, an opened seal, a cart: `farMarkBoxes`) and of the map's own warning
// of an attack (`warningBoxes`), and is left out of the picture otherwise (its mark stays). What the pass is not
// told, a line may still lie on: the map's own pictures on the ground, and the words the map writes without its
// pass (a nation's name, a pin, a provisional village's tag). No word is new: each is a sentence or a name the page
// already says. And none is of anything the cast does not hold: a seal is in the cast only where the viewer sees
// the tile it left (living/actors.mjs), a border is public.
import { L } from '../../lang.mjs';
import { RADIUS, project } from '../../map.mjs';
import { FACTION_COLORS, factionName } from '../fi18n.mjs';
import { smoothPath, tracePath } from '../fx/draw.mjs';
import { YOURS } from '../map/chart.mjs';
import { marchTagText, paintActPip, paintBellTag } from '../map/hostmarks.mjs';
import { placePoint } from '../map/opening.mjs';
import { paintS1Marks } from '../map/s1marks.mjs';
import { loadOf, paintCartArt } from '../map/structures.mjs';
import { standing, upright } from '../map/tilt.mjs';
import { NATION_ON } from '../palette.mjs';
import { paintBadge } from '../people/activity.mjs';
import { FACTION_FILL, FACTION_DARK } from '../people/avatar.mjs';
import { BORDER, depthOf, dotGapAt, insetLoop, landLoops, linesOf, onBoard, teethAt, teethOf, twoFit } from './borders.mjs';
import { pointOn, routePoints } from './carts.mjs';
import { FLAG, FLAG_ROWS, flagTroops, flagsOf, hangFlags, staminaColour } from './farflags.mjs';
import { borderLines, provincesOf, wordSpots } from './farwords.mjs';
import { SEAL_TAGS, cartText, marchPoint, sealText } from './paint.mjs';
import { paintSeal } from './seal.mjs';

const TAU = Math.PI * 2;
export { FLAG, FLAG_ROWS };
/** The viewer's own march from afar, screen px: its arrowhead's length at the middle distance and on the world chart, and the ring at its road's end. */
export const MARCH_AFAR = Object.freeze({ head: 9, headWorld: 6.5, end: 6.5, endWorld: 4.5 });
/**
 * Screen sizes of the far marks, px: a cart's body, a badge's radius, the forge's point, a bead on the world chart,
 * a departure's point there, and the opened seal of a host that has arrived (its radius at the middle distance).
 */
export const AFAR = Object.freeze({ cart: 30, badge: 9, forge: 4.2, bead: 3.4, seal: 3, landed: 6 });
/**
 * A battle's trace from afar, screen px: its half-size at the middle distance (`r`) and on the world chart
 * (`rWorld`); how far over its tile's middle it lies (`up`, `upWorld`: a host's flag hangs under the middle) and how
 * far to the left of it on the world chart (`leftWorld`: a pennon's pole stands on the middle); the widths of its
 * strokes — the pale halo, the ink, the ink under the viewer's own gold, that gold — at the two distances; and how
 * it pales with each turn of its age (`fade`: the first turn, the second, the third).
 * (The first numbers — half-size 7, the third turn at 0.46 of the first — were seen on the sample world's page: in
 * its third turn the viewer's own trace was all but lost on brown land beside its village's ring. Hence these.)
 */
export const TRACE = Object.freeze({ r: 8, rWorld: 4.4, up: 8, upWorld: 3, leftWorld: 6.5,
  halo: Object.freeze([5, 3.8]), ink: Object.freeze([2, 1.6]), under: Object.freeze([3.2, 2.6]), gold: Object.freeze([1.5, 1.2]), fade: Object.freeze([1, 0.8, 0.6]) });
const TRACE_HALO = 'rgba(250,246,232,.8)', TRACE_INK = 'rgba(20,14,6,.92)';
/**
 * The far words, screen px: their size (the march's own line has it too); how far a line that yields may stand from
 * where it is asked (`reach`: as a line of the tile view that yields, living/index.mjs YIELD_REACH); a land's words —
 * how far under the middle of a Province they are asked (`under`: what the map draws ON that middle, and on the
 * tiles beside it, stays in sight — a keep drawn at the middle distance reaches some 20 px under the middle of its
 * tile: at 14 the plate lay on the foot of a keep, seen on the sample world's page), the room between its two lines
 * (`stack`), how far inside the picture's sides that middle must lie (`margin`) and how many of the land's Provinces
 * are tried (`tries`), and how clear they are written where the two nations let each other pass (`quiet`: the
 * quiet case of the borders, one dotted line; war and alliance are written whole) —; and how far over a departure's
 * badge (`seal`) and over a cart (`cart`) its line is asked.
 * (No far line is tied to what it names by a thin line, as a line of the tile view that stands away is: none stands
 * farther than `reach` from where it is asked — and what makes a line stand aside is most often another line of
 * the same place, which a tie would cross. A first version tied them. On the sample world's page two hosts had left
 * one tile and their lines stood one over the other: by that version's rule the tie of the upper ran through the
 * lower — worked out from the code then; the picture of that moment was too small to show it.)
 */
export const FAR_WORDS = Object.freeze({ size: 11.5, reach: 34, under: 22, stack: 3, margin: 80, tries: 3, quiet: 0.78, seal: 13, cart: 22 });
/** The face of a tag's words, as the map's tag painter sets it (map/hostmarks.mjs paintBellTag; a test holds the two together as text): a plate is measured with it before it is asked a place. */
const WORD_FACE = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Noto Serif JP", "Noto Serif CJK JP", Georgia, "Times New Roman", serif';
/** The page's translator, for the lines made in living/farwords.mjs. */
const SAY = Object.freeze({ L });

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
 * takes `{id, part: 'far:…'}` of each mark. `flags`: this picture's hosts get their flags (`paintFarFlags`, laid
 * later on the canvas of the words — the caller says whether that step runs for this picture): the opened seal of a
 * host that has a flag is then left out, so that one host is not two marks on one tile; with no flags laid the
 * opened seal is its mark. `warn(e)`: told of a mark that could not be drawn (the others are drawn).
 * Returns how many marks of the cast were drawn.
 */
export function paintAfar(ctx, st, cast, { marks = null, faction = null, standAt = () => null, drawn = null, flags = false, warn = null } = {}) {
  const z = st.zoom, px = 1 / z, mid = st.lod === 'province';
  let n = 0;
  const note = e => { try { warn?.(e); } catch { /* the caller's own note failed */ } };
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
  // (a road that cannot be drawn is left out and told of — `warn` —: the marks after it are drawn all the same)
  for (const a of cast) {
    if (a.kind !== 'march' || !a.own || !(a.hexes?.length > 1)) continue;
    try {
      const path = smoothPath(a.hexes.map(h => project(h.q, h.r))), at = marchPoint(a);
      if (!(path.pts?.length > 1) || !(path.total > 0) || !at) continue;
      // (how far along the path its marker stands — the marker's point is the map's own, and lies on this path)
      const pts = path.pts, share = shareOn(path, at);
      const end = pts[pts.length - 1], f = a.faction ?? 6;
      ctx.save();
      try {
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
      } finally { ctx.restore(); }
      drawn?.push({ id: a.id, part: 'far:march', x: at.x, y: at.y, share, end: { x: end.x, y: end.y } });
      n++;
    } catch (e) { note(e); }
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

  // (No pennon with a count of hosts stands in a province: living/facts.mjs says why. The armies from afar are the
  // hosts of the cast, each on its own tile: `paintFarFlags`, below.)

  // ---- where a fight was decided (living/traces.mjs): two crossed blades on its tile, on the ground — pale under
  // ink, the viewer's own fight in gold over ink —, paler with each turn of its age. At the middle distance each
  // blade has its guard; on the world chart it is a small cross beside where a pennon stands
  // (a trace that cannot be drawn is left out and told of — `warn` —: the marks after it are drawn all the same)
  for (const a of cast) {
    if (a.kind !== 'trace') continue;
    try {
      const p = placePoint(a.place);
      if (!p) continue;
      const i = mid ? 0 : 1, r = (mid ? TRACE.r : TRACE.rWorld) * px, x = p.x - (mid ? 0 : TRACE.leftWorld * px), y = p.y - (mid ? TRACE.up : TRACE.upWorld) * px;
      const age = Number.isInteger(a.age) && a.age > 0 ? a.age : 0;
      const blades = () => {
        ctx.beginPath();
        for (const s of [-1, 1]) {
          // a blade from its hilt (low, on side s) to its point (high, on the other side); its guard across it, a
          // third of the way up
          const hx = x + s * r * 0.74, hy = y + r * 0.74, tx = x - s * r * 0.74, ty = y - r * 0.74;
          ctx.moveTo(hx, hy); ctx.lineTo(tx, ty);
          if (mid) { const gx = hx + (tx - hx) * 0.3, gy = hy + (ty - hy) * 0.3, nx = -Math.SQRT1_2 * r * 0.3, ny = s * Math.SQRT1_2 * r * 0.3; ctx.moveTo(gx - nx, gy - ny); ctx.lineTo(gx + nx, gy + ny); }
        }
      };
      ctx.save();
      try {
        ctx.globalAlpha *= TRACE.fade[Math.min(age, TRACE.fade.length - 1)];
        ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash?.([]);
        blades(); ctx.strokeStyle = TRACE_HALO; ctx.lineWidth = TRACE.halo[i] * px; ctx.stroke();
        blades(); ctx.strokeStyle = TRACE_INK; ctx.lineWidth = (a.own ? TRACE.under[i] : TRACE.ink[i]) * px; ctx.stroke();
        if (a.own) { blades(); ctx.strokeStyle = YOURS.gold; ctx.lineWidth = TRACE.gold[i] * px; ctx.stroke(); }
      } finally { ctx.restore(); }
      drawn?.push({ id: a.id, part: 'far:trace', x, y, r, age, own: !!a.own, bell: a.bell });
      n++;
    } catch (e) { note(e); }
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

  // ---- another nation's host that has arrived and waits for its turn to be decided: its opened seal on the tile it
  // arrived on, ringed in its nation's colour (on the world chart a ring with no point in it: a departure is a point)
  // (Once its arrival turn is decided the Province holds the host, and from afar it is in the cast as a host that
  // stands while this opened seal is still told for a while — living/facts.mjs LANDED_GRACE. Where this picture
  // gives that host a flag, the flag is its mark and the seal is left out: `flags`. Near, the map's own token of the
  // host does the same through the facts — `standing`.)
  const flagged = flags ? new Set(farFlags(cast).filter(f => mid || f.state !== 'forming').flatMap(f => f.hosts)) : null;
  for (const a of cast) {
    if (a.kind !== 'landed' || flagged?.has(`host:${a.id.slice('landed:'.length)}`)) continue;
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

/** A border's line on the ground: the pale halo under a line, and the gap between two dots of a dotted line as a share of a tile's edge. */
const BORDER_HALO = 'rgba(250,246,232,.74)';
/**
 * Paint the nations' borders of the cast into `ctx` (the map's world space, on the ground, under every other far
 * mark): round the land of each other nation, just inside its rim, the lines living/borders.mjs gives — the outer in
 * that nation's colour (what it has declared of the viewer's nation), the inner in the colour of the viewer's nation
 * `faction` (what the viewer's has declared of it): war a line with teeth, passage a dotted line, alliance a plain
 * line; where each lets the other pass, one dotted line for both. `how`: 'two' — both lines always —, 'one' — a
 * single line of the harsher stance (the other ways to draw it). At a zoom at which two lines cannot be told apart
 * a border is that single line (living/borders.mjs twoFit). `drawn` takes `{id, part: 'far:border', nation, theirs,
 * ours, provinces, loops, lines: [{of, kind, by}]}` of each; `warn(e)` is told of a border that could not be drawn.
 * Made of the two public records the cast's `border` actors carry, and of nothing the viewer's survey says.
 * Returns how many borders were drawn.
 */
export function paintBorders(ctx, st, cast, { faction = null, how = '', drawn = null, warn = null } = {}) {
  const z = st.zoom, px = 1 / z, mid = st.lod === 'province';
  let n = 0;
  if (!(z > 0)) return 0;
  // (what the zoom leaves of the lines' sizes: living/borders.mjs — the same for every border of this picture)
  const fit = twoFit(z), teeth = teethAt(z, mid), gap = dotGapAt(z, mid);
  for (const a of cast ?? []) {
    if (a.kind !== 'border') continue;
    try {
      const loops = landLoops(a.land), lines = linesOf({ nation: a.faction, theirs: a.theirs, ours: a.ours }, faction, { how, fit });
      if (!loops.length) continue;
      ctx.save();
      try {
        // (round ends: a dot of a dotted line is a dash of no length with a round end — with a flat end there is no dot)
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        for (const line of lines) {
          const colour = FACTION_DARK[line.by] ?? '#3a3a34', dots = line.kind === 'dots', deep = depthOf(line.inset, z);
          for (const loop of loops) {
            // (the line on the plane the board is drawn from, then as the board shows it)
            const on = insetLoop(loop, deep), path = on.map(onBoard);
            const trace = () => { ctx.beginPath(); path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };
            // (a dotted line: dots a share of a tile's edge apart, and never nearer than BORDER.gap on screen)
            ctx.setLineDash?.(dots ? [0.01 * px, gap] : []);
            ctx.strokeStyle = BORDER_HALO; ctx.lineWidth = (dots ? BORDER.dot + 1.8 : BORDER.halo) * px; trace(); ctx.stroke();
            ctx.strokeStyle = colour; ctx.lineWidth = (dots ? BORDER.dot : BORDER.width) * px; trace(); ctx.stroke();
            ctx.setLineDash?.([]);
            if (line.kind === 'teeth') {
              // the teeth: all of a loop's in one shape — their feet on the line, their points off it, made on the
              // plane with the line (a tooth that points out of the land is no higher than its line is deep: its
              // point stays inside the land's rim)
              const h = line.out ? Math.min(BORDER.tooth * px, deep) : BORDER.tooth * px;
              ctx.beginPath();
              // (no tooth on a side shorter than half a tile's edge, one where two would be narrower than BORDER.foot on screen)
              for (const tooth of teethOf(on, { per: teeth.per, every: teeth.every, h, out: line.out, short: RADIUS / 2, foot: BORDER.foot * px })) { const [f0, tip, f1] = tooth.map(onBoard); ctx.moveTo(f0.x, f0.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(f1.x, f1.y); ctx.closePath(); }
              ctx.fillStyle = colour; ctx.fill();
            }
          }
        }
      } finally { ctx.restore(); }
      drawn?.push({ id: a.id, part: 'far:border', nation: a.faction, theirs: a.theirs, ours: a.ours, provinces: a.land.length, loops: loops.length, lines: lines.map(l => ({ of: l.of, kind: l.kind, by: l.by })) });
      n++;
    } catch (e) { try { warn?.(e); } catch { /* the caller's own note failed */ } }
  }
  return n;
}

/** The hosts of the cast as the far views tell them — living/farflags.mjs `flagsOf`, each on the middle of its tile as the board has it. */
export const farFlags = cast => flagsOf(cast, placePoint);

/**
 * Paint the hosts of the cast from afar into `g` — the map's upright label canvas, in the map's world space, armed
 * upright (map/tilt.mjs) —: at the middle distance each as a flag in the form of the map's own of the tile view, on
 * its tile (living/farflags.mjs: which hosts, their order, the row a tile's flags hang in); on the world chart as a
 * small pennon. `pass`: the frame's label pass (map/labelpass.mjs): a flag's box is taken in it, so that no line of
 * the cast is laid over a flag. `drawn` takes `{id, part: 'far:host', …}` of each. Returns how many.
 */
export function paintFarFlags(g, cast, { zoom = 1, lod = 'province', drawn = null, pass = null } = {}) {
  if (!g?.save || !(zoom > 0)) return 0;
  const k = 1 / zoom, mid = lod === 'province';
  let n = 0;
  const flags = farFlags(cast), { drops, ties } = mid ? hangFlags(flags, k) : { drops: new Map(), ties: [] };
  // a row that hangs away from its tile is tied to it: a thin line from the tile's middle to the row's near edge,
  // and a dot on the tile (as a line of the cast that stands away from what it names, living/index.mjs)
  for (const t of ties) {
    upright(g, t.x, t.y, () => {
      g.save();
      g.lineCap = 'round'; g.setLineDash?.([]);
      g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(t.x, t.to); g.stroke();
      g.strokeStyle = 'rgba(244,239,224,.95)'; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(t.x, t.to); g.stroke();
      g.fillStyle = 'rgba(14,22,20,.8)'; g.beginPath(); g.arc(t.x, t.y, 3 * k, 0, TAU); g.fill();
      g.fillStyle = 'rgba(244,239,224,.95)'; g.beginPath(); g.arc(t.x, t.y, 1.9 * k, 0, TAU); g.fill();
      g.restore();
    });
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
    // (its figures — and the dashed rim of one that is not the viewer's own — in the nation's own "on" colour, as the
    //  map's own flag writes them: ivory could not be read on a pale flag, least of all a near-white one. palette.mjs)
    const on = NATION_ON[f.faction] ?? '#fffaf0';
    upright(g, f.x, f.y, () => {
      g.save();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash?.([]);
      g.beginPath(); g.roundRect?.(x - FLAG.back * k, y - FLAG.back * k, w + 2 * FLAG.back * k, h + FLAG.foot * k, 6 * k); g.fillStyle = '#1a1d22'; g.fill();
      // (one that is not standing yet — forming, or arrived and not decided — is paler under its dashed rim)
      if (dashed) g.globalAlpha *= 0.78;
      g.beginPath(); g.roundRect?.(x, y, w, h, 5 * k); g.fillStyle = colour; g.fill();
      if (dashed) g.globalAlpha /= 0.78;
      // the viewer's own: a gold rim (gold is the viewer's own: UX brief §5.3); not standing yet: the rim dashed
      if (f.own || dashed) { if (dashed) g.setLineDash?.([3 * k, 2 * k]); g.strokeStyle = f.own ? gold : on; g.lineWidth = (f.own ? FLAG.rim : 1.2) * k; g.stroke(); g.setLineDash?.([]); }
      g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;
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
 * What the ground of a middle-distance picture shows of the cast, as boxes the far words keep clear of: of each mark
 * `paintAfar` says it drew (`drawn`, as it fills it), the box it lies in, world px — `{id, part, ax, ay, x, y, w,
 * h}` (`ax`, `ay`: the point of the board the mark stands on). A departure's badge, an opened seal, a battle's
 * trace, a cart, a building's badge with its ring, the forge's point, the arrowhead of the viewer's own march and
 * the ring at its road's end. Sizes are the painter's own (AFAR, TRACE, MARCH_AFAR), a little more for a rim.
 * (The frame's label pass knows the labels and the HUD; of what is drawn on the ground it knows nothing. Until the
 * independent check of 2026-11-24, the night, a land's words could lie on a battle's trace, on a departure's badge
 * or on a cart that walked under the middle of a Province.)
 */
export function farMarkBoxes(drawn, zoom) {
  const out = [];
  if (!(zoom > 0)) return out;
  const k = 1 / zoom;
  const disc = (d, part, x, y, r) => out.push({ id: d.id, part, ax: x, ay: y, x: x - r, y: y - r, w: 2 * r, h: 2 * r });
  for (const d of drawn ?? []) {
    if (!Number.isFinite(d?.x) || !Number.isFinite(d?.y)) continue;
    if (d.part === 'far:seal') disc(d, d.part, d.x, d.y - RADIUS * 0.5, (AFAR.badge + 1) * k);
    else if (d.part === 'far:landed') disc(d, d.part, d.x, d.y, (AFAR.landed * 1.6 + 2) * k);
    else if (d.part === 'far:trace') disc(d, d.part, d.x, d.y, (Number.isFinite(d.r) ? d.r : TRACE.r * k) + TRACE.halo[0] / 2 * k);
    else if (d.part === 'far:build') disc(d, d.part, d.x, d.y, (AFAR.badge + 4 + 2) * k);
    else if (d.part === 'far:forge') disc(d, d.part, d.x, d.y, (AFAR.forge + 2) * k);
    else if (d.part === 'far:cart') {
      // (the cart's art about its foot — map/structures.mjs paintCartArt, drawn facing either way —: its ox ahead
      // and the gold ring of the viewer's own to the sides and under it, its load above. Measured of the art: it
      // reaches 0.48 to 0.60 of its size to the sides, 0.47 up, 0.37 down; a test holds the box against it)
      const u = Math.max(RADIUS * 0.95 * 1.25, AFAR.cart * k);
      out.push({ id: d.id, part: d.part, ax: d.x, ay: d.y, x: d.x - 0.62 * u, y: d.y - 0.47 * u, w: 1.24 * u, h: 0.84 * u });
    } else if (d.part === 'far:march') {
      disc(d, d.part, d.x, d.y, (MARCH_AFAR.head + 0.5) * k);
      if (Number.isFinite(d.end?.x) && Number.isFinite(d.end?.y)) disc(d, 'far:march:end', d.end.x, d.end.y, (MARCH_AFAR.end + 1.5) * k);
    }
  }
  return out;
}

/**
 * The map's own warnings of an attack as it writes them at the middle distance — round a holding of the viewer's
 * that an enemy may reach a red ring, and under it the earliest turn (map/fmap.mjs paintThreats) —, as boxes the far
 * words keep clear of. The map writes these words without asking its label pass, so the pass does not know them: a
 * far line could be laid on the warning (the independent check of 2026-11-24, the night, by reading).
 * `threats`: the map's source's own (`[{p, q, tile}]`), `label(w)` its words for one (its `threatLabel`); `g`: a
 * canvas to measure those words on. The ring breathes: the box is of the ring at its widest, with the words under it.
 * (This repeats the map's own measures of that label — its face, its margins, where it hangs: a test holds them
 * against map/fmap.mjs as text.)
 */
export function warningBoxes(threats, { zoom = 1, label = null, g = null } = {}) {
  const out = [], seen = new Set();
  if (!(zoom > 0)) return out;
  const k = 1 / zoom;
  for (const w of threats ?? []) {
    const key = `${w?.p},${w?.q},${w?.tile}`;
    if (!Number.isInteger(w?.tile) || seen.has(key)) continue;
    seen.add(key);
    let c = null;
    try { c = placePoint(w); } catch { c = null; }
    if (!c) continue;
    const r = Math.max(RADIUS * 1.3, 18 * k) * 1.12;
    let tw = 0;
    try {
      const text = typeof label === 'function' ? label(w) : null;
      if (text && g?.measureText) { g.save?.(); g.font = `700 ${12 * k}px system-ui, sans-serif`; tw = g.measureText(text).width + 12 * k; g.restore?.(); }
    } catch { tw = 0; }
    const half = Math.max(r, tw / 2);
    // (from the ring's top to the foot of its words — they hang 4 px under the dashed ring, 18 px high —; with no
    // words, the ring whole)
    out.push({ id: `threat:${key}`, part: 'map:threat', ax: c.x, ay: c.y, x: c.x - half, y: c.y - r, w: 2 * half, h: Math.max(2 * r, r + r * 0.78 + (tw > 0 ? (4 + 18) * k : 0)) });
  }
  return out;
}

/**
 * The words of the cast from afar (the middle distance only), into `g` — the map's upright label canvas, armed as
 * for the flags —, each placed by the frame's label pass `pass` (map/labelpass.mjs):
 *   - the viewer's own march: over its arrowhead, the map's own line of the tile view — 「ターン 48 に到着 ·
 *     あなたにだけ見えます」 (map/hostmarks.mjs marchTagText). Never left out. Like the other lines it keeps clear of
 *     `marks` where a place within the map's own reach for a label is free (it stays where it is asked otherwise):
 *     since the ground's marks are taken in the pass it no longer stands 12 px over its arrowhead everywhere — near
 *     the end of a road that runs up the picture it stands over the ring that marks that end, not on it;
 *   - another nation's departure: the tile view's own line of it (living/paint.mjs sealText) over its badge — of
 *     the `SEAL_TAGS` nearest the picture's middle among those whose badge is IN the picture (in the cast's order
 *     where the caller does not say `seen`);
 *   - a caravan of the viewer's own: the tile view's line of it (living/paint.mjs cartText) over its cart — where
 *     the cart is IN the picture (wherever it is, where the caller does not say `seen`);
 *   - a nation's border: living/farwords.mjs `borderLines`, under the middle of the Province of its land that is
 *     nearest the picture's middle (of the first `FAR_WORDS.tries` such, the first that has room) — all its lines or
 *     none. Only of a border this picture has drawn — `borders`: the ids of those (a Set) — and only where the
 *     caller says how the picture shows the world: `seen(x, y)` → where world point (x, y) is seen, px from the
 *     picture's corner; `size` `{w, h}`, the picture's, in the same px. `faction`: the viewer's nation. Where the
 *     two nations let each other pass the words are quieter (`FAR_WORDS.quiet`), as their one dotted line is.
 * Every line but the march's yields: it is laid only where a place within `FAR_WORDS.reach` of where it is asked is
 * free of the labels the pass knows, of the HUD and of `marks` — boxes (`[{ax, ay, x, y, w, h}]`, world px) that
 * are taken in the pass before any line is laid: what the ground shows (`farMarkBoxes`), the map's own warnings
 * (`warningBoxes`) —, and is left out otherwise; so is one the picture would cut. "Within reach" is the pass's own
 * measure, as for every label of the map: how far it slides a plate in from the picture's side is not counted as
 * standing aside (the plate still stands over what it names). They are laid in the order above, so that what is
 * laid first has the room: a departure and a cart — what moves, and has its turn — before a land's words.
 * `drawn` takes `{id, part: 'far:tag', text}` of a march's, a departure's or a cart's line and `{id, part:
 * 'far:words', of, by, text}` of each line of a border. `warn(e)` is told of words that could not be laid (the
 * others are). Returns how many lines were laid.
 * (What the pass does not know, the words may still lie on: the map's own pictures on the ground — a village, a
 * keep, a storehouse —, and those of the map's own words it writes without its pass: a nation's name, a pin, the
 * tag of a provisional village.)
 */
export function paintFarWords(g, cast, { zoom = 1, lod = 'province', drawn = null, pass = null, seen = null, size = null, faction = null, borders = null, marks = null, warn = null } = {}) {
  if (!g?.save || !(zoom > 0) || lod !== 'province') return 0;
  const k = 1 / zoom, sized = typeof seen === 'function' && size?.w > 0 && size?.h > 0;
  let n = 0;
  const note = e => { try { warn?.(e); } catch { /* the caller's own note failed */ } };
  // what the ground shows, and the map's warnings, keep their place: taken in the pass before any line is laid
  if (pass?.block) for (const b of marks ?? []) { try { if (b) pass.block(b.ax, b.ay, { x: b.x, y: b.y, w: b.w, h: b.h }); } catch (e) { note(e); } }
  /** A plate's size, world px, as the map's tag painter makes it of this text. */
  const plate = text => { g.save(); g.font = `600 ${FAR_WORDS.size * k}px ${WORD_FACE}`; const tw = (g.measureText?.(text)?.width ?? String(text).length * FAR_WORDS.size * k) + 22 * k; g.restore(); return { tw, th: (FAR_WORDS.size + 10) * k }; };
  /**
   * Whether a plate that yields may stand: `box` (world px) about `anchor`, the point of the board it belongs to.
   * The frame's pass is asked, without taking the place; the answer — how far it is to be moved, world px — or null:
   * no place free near enough, or one the picture would cut.
   * (How far is "near enough" is the pass's to hold, here as for every label of the map: it is handed the reach,
   * counts against it what it moves a plate out from under something — not how far it slides a plate in from the
   * picture's side, for a label whose own point is in the picture —, and answers null beyond it. For some hours of
   * 2026-11-24 the painter measured the pass's answer once more itself, the slide with it: a departure within some
   * 170 px of the picture's left or right side had no line.)
   */
  const room = (anchor, box) => {
    let move = { dx: 0, dy: 0 };
    if (pass?.place) { move = pass.place(anchor.x, anchor.y, box, { solid: false, reach: FAR_WORDS.reach }); if (!move) return null; }
    if (!sized) return move;
    const a = seen(anchor.x, anchor.y);
    if (!a) return null;
    // (a plate the picture would cut, or that lies outside it, is no line)
    const px = a.x + (box.x + move.dx - anchor.x) * zoom, py = a.y + (box.y + move.dy - anchor.y) * zoom, w = box.w * zoom, h = box.h * zoom;
    return px < 0 || py < 0 || px + w > size.w || py + h > size.h ? null : move;
  };
  /**
   * Lay a line that yields: `place` 'above' or 'below' (x, y) by `gap` screen px, as the map's tag painter places a
   * tag — where `room` says it may stand; else nothing is drawn. Returns the tag's box (world px), or null.
   */
  const lay = (x, y, text, { place = 'above', gap = 8, anchor = { x, y }, accent = null } = {}) => {
    if (!text) return null;
    const p = plate(text);
    if (!room(anchor, { x: x - p.tw / 2, y: place === 'below' ? y + gap * k : y - gap * k - p.th, w: p.tw, h: p.th })) return null;
    return paintBellTag(g, x, y, text, { zoom, place, gap, anchor, pass, size: FAR_WORDS.size, ...(accent ? { accent } : {}) });
  };
  /** Whether a mark is in the picture: the point of the board it stands on, as the picture shows it (`s`: what `seen` gave). */
  const inPicture = s => !!s && s.x >= 0 && s.y >= 0 && s.x <= size.w && s.y <= size.h;

  // ---- the viewer's own march: the turn it arrives in (never left out; clear of the marks taken above — its own
  // road's end among them — where a place near is free)
  for (const a of cast ?? []) {
    if (a.kind !== 'march' || !a.own || !(a.hexes?.length > 1)) continue;
    const at = marchPoint(a), text = marchTagText(Number.isInteger(a.arriveBell) ? a.arriveBell : null);
    if (!at || !text) continue;
    const box = paintBellTag(g, at.x, at.y, text, { zoom, place: 'above', gap: 12, anchor: { x: at.x, y: at.y }, pass, size: FAR_WORDS.size });
    if (!box) continue;
    drawn?.push({ id: a.id, part: 'far:tag', text });
    n++;
  }

  // (what is laid first has the room: after the march's own line the lines of what moves and has its turn — a
  // departure, a cart —, and the borders' words last: a land's words can stand under another of its Provinces)
  // ---- another nation's departure: the tile view's own line, over its badge — of the nearest to the picture's
  // middle, as near (living/paint.mjs tagsOf: SEAL_TAGS)
  const seals = [];
  for (const a of cast ?? []) {
    if (a.kind !== 'seal') continue;
    try {
      const p = placePoint(a.place);
      if (!p) continue;
      // (its badge stands half a tile over the middle of the tile it left: paintAfar)
      const from = { x: p.x, y: p.y - RADIUS * 0.5 };
      let d = 0;
      if (sized) {
        // (only a departure whose badge is IN the picture is among those said: the nearest three of ALL were, for
        // a while — two above the picture had the lines, and two in its corners none)
        const s = seen(from.x, from.y);
        if (!inPicture(s)) continue;
        d = Math.hypot(s.x - size.w / 2, s.y - size.h / 2);
      }
      seals.push({ a, from, d, turn: Number.isInteger(a.arriveBell) ? a.arriveBell : 0 });
    } catch (e) { note(e); }
  }
  if (sized) seals.sort((s, t) => s.d - t.d || s.turn - t.turn || (String(s.a.id) < String(t.a.id) ? -1 : 1));
  for (const { a, from } of seals.slice(0, SEAL_TAGS)) {
    try {
      const text = sealText(a), box = lay(from.x, from.y, text, { gap: FAR_WORDS.seal, anchor: from });
      if (!box) continue;
      drawn?.push({ id: a.id, part: 'far:tag', text });
      n++;
    } catch (e) { note(e); }
  }

  // ---- a caravan of the viewer's own: what it carries, where to and the turn it arrives in, over its cart
  for (const a of cast ?? []) {
    if (a.kind !== 'cart' || !a.own || !(a.hexes?.length > 1)) continue;
    try {
      const { at } = roadOf(a);
      // (as a departure's: only a cart that is IN the picture has its line — one that has walked out of it has none,
      // though a plate over it would still fit in)
      if (!at || (sized && !inPicture(seen(at.x, at.y)))) continue;
      const text = cartText(a, { named: false }), box = lay(at.x, at.y, text, { gap: FAR_WORDS.cart, anchor: { x: at.x, y: at.y } });
      if (!box) continue;
      drawn?.push({ id: a.id, part: 'far:tag', text });
      n++;
    } catch (e) { note(e); }
  }

  // ---- the nations' borders: what the lines round a land mean, once a land in the picture
  if (sized && borders?.size) for (const a of cast ?? []) {
    if (a.kind !== 'border' || !borders.has(a.id)) continue;
    try {
      const lines = borderLines(SAY, { who: factionName(a.faction), nation: a.faction, viewer: faction, theirs: a.theirs, ours: a.ours });
      if (!lines.length) continue;
      // (the middles of the land's Provinces, where the picture shows them: the nearest to the picture's middle first)
      const middles = provincesOf(a.land).map(pv => { const at = placePoint(pv), s = at ? seen(at.x, at.y) : null; return s ? { x: s.x, y: s.y, at } : null; });
      // (where each lets the other pass — the quiet case, one dotted line on the ground — the words are quiet too:
      // of four lands that all said the same in one weight, the one at war did not stand out)
      const alpha = lines.length === 1 && a.theirs === 1 && a.ours === 1 ? FAR_WORDS.quiet : 1;
      for (const spot of wordSpots(middles, { x: size.w / 2, y: size.h / 2, w: size.w, h: size.h }, FAR_WORDS.margin).slice(0, FAR_WORDS.tries)) {
        const at = spot.at, plates = lines.map(line => plate(line.text));
        // (all the lines of a border or none: they are asked a place as ONE block — its first line alone would say
        // what one nation has declared and nothing of the other —; no room for the block: the next Province)
        const wide = Math.max(...plates.map(p => p.tw)), high = plates.reduce((sum, p) => sum + p.th, 0) + FAR_WORDS.stack * k * (lines.length - 1);
        const move = room(at, { x: at.x - wide / 2, y: at.y + FAR_WORDS.under * k, w: wide, h: high });
        if (!move) continue;
        let y = at.y + FAR_WORDS.under * k + move.dy;
        for (const line of lines) {
          const box = paintBellTag(g, at.x + move.dx, y, line.text, { zoom, place: 'below', gap: 0, anchor: at, pass, size: FAR_WORDS.size, alpha, ...(FACTION_COLORS[line.by] ? { accent: FACTION_COLORS[line.by] } : {}) });
          if (!box) break;
          drawn?.push({ id: a.id, part: 'far:words', of: line.of, by: line.by, text: line.text });
          y = box.y + box.h + FAR_WORDS.stack * k; n++;
        }
        break;
      }
    } catch (e) { note(e); }
  }
  return n;
}
