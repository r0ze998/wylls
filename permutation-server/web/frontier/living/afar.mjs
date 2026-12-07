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
// (No border is drawn here. From 2026-11-24 to 2026-12-07 a line round each other nation's land told what the
// nations' table says of it and of the viewer's nation — war, passage, alliance —, with words saying what the lines
// meant. The owner's answer to the far view's proposal of 2026-12-07 (FARVIEW-2.ja.md, option A) took them out of
// the far views: the table is another record than the one the map's own marks of a relation are made of, says
// another thing — whether a palisade lets a host through, whether a tower watches it —, and was on no page anyone
// plays. How another nation stands to the viewer's is said by the map's own mark, on its flags: below.)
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
//                         would lie on another tile's — or on a battle's trace, a departure's badge or an opened
//                         seal of the ground (`flagBlocks`, 2026-12-07) — hangs a row lower or higher, tied to its
//                         tile (the map's own are never moved). Another nation's flag carries the map's own mark of how that nation
//                         stands to the viewer's — an ally's linked rings, a foe's crossed swords: map/relation.mjs,
//                         the mark the map's own pill of a host carries near, of the same public record (a
//                         Province's relations) —, in a pocket at its left: the flag is that much wider, its figures
//                         where they were (2026-12-07, FARVIEW-2.ja.md option A: until then the far flags told the
//                         nations by colour alone, which the map's own marks of a relation were made not to). None on
//                         a host of no nation, none for a viewer of no nation. Which hosts, in what order, which
//                         carry a mark, where they sit, in which row: living/farflags.mjs. On the label canvas,
//                         upright. While the map's lens of the armies is open — it counts every nation's hosts by
//                         Province itself — another's hosts have no flag here; the viewer's own keep theirs
//   the world chart       the same hosts as small pennons (no number, no mark; none for one that is forming)
// A host is in the cast only if it is the viewer's own or stands on a tile the viewer sees (living/actors.mjs): no
// flag here is made of a count.
//
// The traces of battles (2026-11-24: until then a fight that was decided left nothing on the far views — the map's
// own mark there is one disc at a Province's middle while a clash is due in it, whichever tile it is on):
//   at both               on the tile a fight was decided on, a burst of ink on the ground — of gold rimmed in ink
//                         where a host of the viewer's own fought, or on the viewer's own village —, paler with each
//                         turn since, gone after three (on the world chart smaller, beside where a pennon stands).
//                         Which tiles, whose to see and for how long is the memory's to say (living/traces.mjs): the
//                         viewer's own village, a tile the viewer's own host fought on — those always —, and a tile
//                         the viewer saw when the page first held the clash's record, while the viewer sees it NOW
//                         (living/facts.mjs hands the memory that rule). Nothing of who fought is drawn.
//                         (Until 2026-12-07 two crossed blades: the map's own marks have crossed swords for a foe,
//                         for an attack and on a host's flag — a fourth pair on the ground was the same shape for
//                         another thing, hard to tell apart this small. FARVIEW-2.ja.md 6-4, the shape B.)
//
// The words (2026-11-24: until then the middle distance said one thing in words, the turn the viewer's own march
// arrives in):
//   the middle distance   over another nation's departure, the tile view's own line of it (who, how many, the turn
//                         it arrives in, that where it goes is sealed) — of the three nearest the picture's middle
//                         among those in the picture. Over a caravan of the viewer's own that is in the picture, the
//                         tile view's line of it (what it carries, where to, the turn it arrives in). (A border's
//                         lines were said in words here too, until the borders were taken out: above.)
//   the world chart       no words.
// Every line but the march's own YIELDS: it is laid only where a place near enough is free of what the frame's label
// pass knows — the labels the map places through it (a village's plate), the flags, the HUD —, of what the ground
// shows of the cast (a battle's trace, a badge, an opened seal, a cart: `farMarkBoxes`) and of the map's own warning
// of an attack (`warningBoxes`), and is left out of the picture otherwise (its mark stays). What the pass is not
// told, a line may still lie on: the map's own pictures on the ground, and the words the map writes without its
// pass (a nation's name, a pin, a provisional village's tag). No word is new: each is a sentence or a name the page
// already says. And none is of anything the cast does not hold: a seal is in the cast only where the viewer sees
// the tile it left (living/actors.mjs).
import { RADIUS, project } from '../../map.mjs';
import { FACTION_COLORS } from '../fi18n.mjs';
import { smoothPath, tracePath } from '../fx/draw.mjs';
import { YOURS } from '../map/chart.mjs';
import { marchTagText, paintActPip, paintBellTag } from '../map/hostmarks.mjs';
import { placePoint } from '../map/opening.mjs';
import { paintRelationBadge, relationOf } from '../map/relation.mjs';
import { paintS1Marks } from '../map/s1marks.mjs';
import { loadOf, paintCartArt } from '../map/structures.mjs';
import { standing, upright } from '../map/tilt.mjs';
import { NATION_ON } from '../palette.mjs';
import { paintBadge } from '../people/activity.mjs';
import { FACTION_FILL, FACTION_DARK } from '../people/avatar.mjs';
import { pointOn, routePoints } from './carts.mjs';
import { FLAG, FLAG_MARK, FLAG_ROWS, flagTroops, flagWidth, flagsOf, hangFlags, staminaColour } from './farflags.mjs';
import { SEAL_TAGS, cartText, marchPoint, sealText } from './paint.mjs';
import { isNation, paintSeal } from './seal.mjs';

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
 * far to the left of it on the world chart (`leftWorld`: a pennon's pole stands on the middle); the widths of the
 * pale halo round its burst — of another's fight (`halo`), of the viewer's own (`haloOwn`: round more, for the gold
 * is lighter than the ink) — and of the ink round the viewer's own gold (`rim`), at the two distances; and how it
 * pales with each turn of its age (`fade`: the first turn, the second, the third).
 * (The first numbers — half-size 7, the third turn at 0.46 of the first — were seen on the sample world's page: in
 * its third turn the viewer's own trace was all but lost on brown land beside its village's ring. Hence these. The
 * burst's widths at the middle distance are the proposal's picture's, which the owner was shown on 2026-12-07:
 * FARVIEW-2.ja.md, shots/farview2/mock-trace-shapes.svg; on the world chart they are four fifths of those, as the
 * blades' were.)
 */
export const TRACE = Object.freeze({ r: 8, rWorld: 4.4, up: 8, upWorld: 3, leftWorld: 6.5,
  halo: Object.freeze([3.6, 2.9]), haloOwn: Object.freeze([4.4, 3.5]), rim: Object.freeze([1.3, 1.05]), fade: Object.freeze([1, 0.8, 0.6]) });
/**
 * The burst's outline at half-size 8 (`TRACE.r`): eight points, their lengths a little uneven so that it is ink
 * that struck and not a star, between eight hollows a third of the way out — clockwise from the top. Of the same
 * picture as the widths above.
 */
export const BURST = Object.freeze([[0, -8], [1.15, -2.77], [4.53, -4.53], [2.77, -1.15], [7.8, 0], [2.77, 1.15], [4.24, 4.24], [1.15, 2.77],
  [0, 8], [-1.15, 2.77], [-4.38, 4.38], [-2.77, 1.15], [-7.6, 0], [-2.77, -1.15], [-4.31, -4.31], [-1.15, -2.77]].map(p => Object.freeze(p)));
const TRACE_HALO = 'rgba(250,246,232,.85)', TRACE_INK = 'rgba(20,14,6,.88)', TRACE_RIM = 'rgba(20,14,6,.92)';
/**
 * The far words, screen px: their size (the march's own line has it too); how far a line that yields may stand from
 * where it is asked (`reach`: as a line of the tile view that yields, living/index.mjs YIELD_REACH); and how far over
 * a departure's badge (`seal`) and over a cart (`cart`) its line is asked. (A land's words had five numbers of their
 * own here until the borders were taken out, 2026-12-07.)
 * (No far line is tied to what it names by a thin line, as a line of the tile view that stands away is: none stands
 * farther than `reach` from where it is asked — and what makes a line stand aside is most often another line of
 * the same place, which a tie would cross. A first version tied them. On the sample world's page two hosts had left
 * one tile and their lines stood one over the other: by that version's rule the tie of the upper ran through the
 * lower — worked out from the code then; the picture of that moment was too small to show it.)
 */
export const FAR_WORDS = Object.freeze({ size: 11.5, reach: 34, seal: 13, cart: 22 });
/** The face of a tag's words, as the map's tag painter sets it (map/hostmarks.mjs paintBellTag; a test holds the two together as text): a plate is measured with it before it is asked a place. */
const WORD_FACE = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Noto Serif JP", "Noto Serif CJK JP", Georgia, "Times New Roman", serif';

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
 * opened seal is its mark. `lens`: the map's lens this picture is drawn with (`model.lens`) — with its lens of the
 * armies ('war') another's host has no flag (`farFlags`), and so keeps its opened seal. `warn(e)`: told of a mark that
 * could not be drawn (the others are drawn).
 * Returns how many marks of the cast were drawn.
 */
export function paintAfar(ctx, st, cast, { marks = null, faction = null, standAt = () => null, drawn = null, flags = false, lens = null, warn = null } = {}) {
  const z = st.zoom, px = 1 / z, mid = st.lod === 'province';
  let n = 0;
  const note = e => { try { warn?.(e); } catch { /* the caller's own note failed */ } };
  // (the map's own painters drawn here — its S1 marks, the cart's art, the page's badges, the seal — are handed a
  // canvas that dashes no line: they draw theirs whole, and dash what they dash themselves. This picture is drawn on
  // the map's ground canvas after what the map draws there, and a dash that painter leaves is given back by every
  // `restore` here. Until 2026-12-07 the cart's art was drawn in such a dash: the test of what a painter before left)
  const clean = fn => { ctx.save(); try { ctx.setLineDash?.([]); return fn(); } finally { ctx.restore(); } };
  const stand = (x, y, fn) => clean(() => standing(ctx, standAt(x, y), x, y, fn));
  // the S1 things the map draws near, at the middle distance too (its own painter, its own art)
  // (what that painter cannot draw is left out and told of — `warn` —: the cast's marks are drawn all the same.
  // Until 2026-12-07 it was left out and not told of)
  if (mid && marks) { try { clean(() => paintS1Marks(ctx, marks, { zoom: z, faction, stand })); } catch (e) { note(e); } }
  // (Each mark of the cast below is drawn on its own: one that cannot be drawn — a field of its actor that cannot be
  // read, a canvas that fails while it draws — is told of (`warn`), is not counted and is not in `drawn`, and the marks
  // after it are drawn all the same; what this painter saves of the canvas for a mark is given back however its drawing
  // ends. A mark that fails part-way may leave what it drew before it failed, with no box. Not so an actor that cannot
  // be read at all — not an object, or one whose `kind`, or a cart's or a march's `hexes`, or a march's `own` throws —:
  // the marks are picked outside the guards, and it ends the painter (the cast makes none; living/index.mjs catches it).
  // Until 2026-12-07 a cart, a building, the forge, a departure or an opened seal that failed ended the whole picture;
  // what the map's own painters save while they draw a mark here — its badge, its cart, its seal, and the stand they
  // are drawn on (map/tilt.mjs standing) — is theirs to give back: the independent review of unit 3d, its 3 rounds.)

  // ---- caravans: the road, the turns along it, the cart (a bead on the world chart)
  for (const a of cast) {
    if (a.kind !== 'cart' || !(a.hexes?.length > 1)) continue;
    try {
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
      try {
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
      } finally { ctx.restore(); }
      if (mid) {
        // the cart itself, at a size that reads (never smaller than it stands on its tile)
        // (a cart whose record names no nation of the six flies no nation's pennon, as near — living/paint.mjs: it is
        // handed null, which map/structures.mjs paintCartArt draws in the colour of none. Until 2026-12-07 it was
        // nation 0's here: a nation left out is nation 0 to that painter)
        const u = Math.max(RADIUS * 0.95 * 1.25, AFAR.cart * px);
        stand(at.x, at.y, () => paintCartArt(ctx, at.x, at.y, u, { faction: isNation(a.faction) ? a.faction : null, own: a.own, load: loadOf(a.cargo), dir: at.dir }));
      } else {
        ctx.save();
        try {
          ctx.fillStyle = 'rgba(20,14,6,.7)'; ctx.beginPath(); ctx.arc(at.x, at.y, (AFAR.bead + 1.2) * px, 0, TAU); ctx.fill();
          ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(at.x, at.y, AFAR.bead * px, 0, TAU); ctx.fill();
        } finally { ctx.restore(); }
      }
      drawn?.push({ id: a.id, part: 'far:cart', x: at.x, y: at.y, k: a.k, f: a.f });
      n++;
    } catch (e) { note(e); }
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

  // ---- a village's building going up — the viewer's own (its queue) and another village's (its public BUILD record),
  // which the cast holds only where its tile is in sight (living/actors.mjs) —: the page's "build" badge beside the
  // village, in the colour of the nation that holds the village (living/facts.mjs: the nation the near view's worker
  // at it is drawn in; grey where the records name none), its share round it; and the viewer's own forge's light
  // (Until 2026-12-07 this said "the viewer's own village" while it drew another's building too, and in grey: the
  // independent review of unit 3d)
  for (const a of cast) {
    try {
      if (a.kind === 'build' && !a.queued && mid) {
        const p = placePoint(a.place);
        if (!p) continue;
        const x = p.x - RADIUS * 0.9, y = p.y - RADIUS * 0.35, r = AFAR.badge;
        const f = a.faction ?? 6;
        stand(x, y, () => {
          paintBadge(ctx, x, y, 'build', { faction: f, zoom: z, r, fill: FACTION_FILL[f] ?? '#8a8a80', dark: FACTION_DARK[f] ?? '#3a3a34' });
          // how far along it is: a ring round the badge, filled from the top
          ctx.save();
          try {
            ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(14,22,20,.6)'; ctx.lineWidth = 3.6 * px; ctx.beginPath(); ctx.arc(x, y, (r + 4) * px, 0, TAU); ctx.stroke();
            if (a.share > 0.004) { ctx.strokeStyle = '#f3d58a'; ctx.lineWidth = 2.2 * px; ctx.beginPath(); ctx.arc(x, y, (r + 4) * px, -Math.PI / 2, -Math.PI / 2 + TAU * a.share); ctx.stroke(); }
          } finally { ctx.restore(); }
        });
        drawn?.push({ id: a.id, part: 'far:build', x, y, share: a.share });
        n++;
      } else if (a.kind === 'workshop' && mid) {
        const p = placePoint(a.place);
        if (!p) continue;
        const x = p.x + RADIUS * 1.0, y = p.y - RADIUS * 0.3, r = AFAR.forge * px, lit = a.state !== 'cold', k = a.state === 'full' ? 1 : 0.5;
        ctx.save();
        try {
          if (lit) {
            const g = ctx.createRadialGradient?.(x, y, 0, x, y, r * 3.4);
            if (g?.addColorStop) { g.addColorStop(0, `rgba(255,190,90,${(0.75 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(255,150,60,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, TAU); ctx.fill(); }
          }
          ctx.fillStyle = 'rgba(20,14,6,.8)'; ctx.beginPath(); ctx.arc(x, y, r + 1.2 * px, 0, TAU); ctx.fill();
          ctx.fillStyle = a.state === 'full' ? '#ffd27a' : a.state === 'short' ? '#c2562a' : '#4a443e'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        } finally { ctx.restore(); }
        drawn?.push({ id: a.id, part: 'far:forge', x, y, state: a.state });
        n++;
      }
    } catch (e) { note(e); }
  }

  // (No pennon with a count of hosts stands in a province: living/facts.mjs says why. The armies from afar are the
  // hosts of the cast, each on its own tile: `paintFarFlags`, below.)

  // ---- where a fight was decided (living/traces.mjs): a burst of ink on its tile, on the ground — on a pale halo; the
  // viewer's own fight of gold rimmed in ink —, paler with each turn of its age; on the world chart smaller, beside
  // where a pennon stands
  // (a trace that cannot be drawn is left out and told of — `warn` —: the marks after it are drawn all the same)
  for (const a of cast) {
    if (a.kind !== 'trace') continue;
    try {
      const p = placePoint(a.place);
      if (!p) continue;
      const i = mid ? 0 : 1, r = (mid ? TRACE.r : TRACE.rWorld) * px, x = p.x - (mid ? 0 : TRACE.leftWorld * px), y = p.y - (mid ? TRACE.up : TRACE.upWorld) * px;
      const age = Number.isInteger(a.age) && a.age > 0 ? a.age : 0, s = r / TRACE.r;
      const burst = () => { ctx.beginPath(); BURST.forEach(([bx, by], j) => (j ? ctx.lineTo(x + bx * s, y + by * s) : ctx.moveTo(x + bx * s, y + by * s))); ctx.closePath(); };
      ctx.save();
      try {
        ctx.globalAlpha *= TRACE.fade[Math.min(age, TRACE.fade.length - 1)];
        ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash?.([]);
        burst(); ctx.strokeStyle = TRACE_HALO; ctx.lineWidth = (a.own ? TRACE.haloOwn[i] : TRACE.halo[i]) * px; ctx.stroke();
        if (a.own) { burst(); ctx.fillStyle = YOURS.gold; ctx.fill(); ctx.strokeStyle = TRACE_RIM; ctx.lineWidth = TRACE.rim[i] * px; ctx.stroke(); }
        else { burst(); ctx.fillStyle = TRACE_INK; ctx.fill(); }
      } finally { ctx.restore(); }
      drawn?.push({ id: a.id, part: 'far:trace', x, y, r, age, own: !!a.own, bell: a.bell });
      n++;
    } catch (e) { note(e); }
  }

  // ---- another nation's departure: the page's "departed" badge where it left (a point on the world chart)
  for (const a of cast) {
    if (a.kind !== 'seal') continue;
    try {
      const p = placePoint(a.place);
      if (!p) continue;
      const f = a.faction ?? 6;
      if (mid) stand(p.x, p.y - RADIUS * 0.5, () => paintBadge(ctx, p.x, p.y - RADIUS * 0.5, 'depart', { faction: f, zoom: z, r: AFAR.badge, fill: FACTION_FILL[f] ?? '#8a8a80', dark: FACTION_DARK[f] ?? '#3a3a34' }));
      else {
        ctx.save();
        try {
          ctx.fillStyle = 'rgba(20,14,6,.75)'; ctx.beginPath(); ctx.arc(p.x, p.y, (AFAR.seal + 1.2) * px, 0, TAU); ctx.fill();
          ctx.fillStyle = FACTION_FILL[f] ?? '#b07a12'; ctx.beginPath(); ctx.arc(p.x, p.y, AFAR.seal * px, 0, TAU); ctx.fill();
        } finally { ctx.restore(); }
      }
      drawn?.push({ id: a.id, part: 'far:seal', x: p.x, y: p.y });
      n++;
    } catch (e) { note(e); }
  }

  // ---- another nation's host that has arrived and waits for its turn to be decided: its opened seal on the tile it
  // arrived on, ringed in its nation's colour (on the world chart a ring with no point in it: a departure is a point)
  // (Once its arrival turn is decided the Province holds the host, and from afar it is in the cast as a host that
  // stands while this opened seal is still told for a while — living/facts.mjs LANDED_GRACE. Where this picture
  // gives that host a flag, the flag is its mark and the seal is left out: `flags`. Near, the map's own token of the
  // host does the same through the facts — `standing`.)
  // (where which hosts have flags cannot be worked out, it is told of and none has: the flags are not laid then either
  // — `paintFarFlags` works them out the same way —, and each opened seal is its host's mark)
  let flagged = null;
  if (flags) { try { flagged = new Set(farFlags(cast, { lens }).filter(f => mid || f.state !== 'forming').flatMap(f => f.hosts)); } catch (e) { note(e); } }
  for (const a of cast) {
    if (a.kind !== 'landed') continue;
    try {
      if (flagged?.has(`host:${a.id.slice('landed:'.length)}`)) continue;
      const p = placePoint(a.place);
      if (!p) continue;
      const colour = FACTION_FILL[a.faction ?? 6] ?? '#8a8a80', rr = (mid ? AFAR.landed * 1.6 : AFAR.seal + 1.8) * px;
      ctx.save();
      try {
        ctx.setLineDash?.([]);
        ctx.strokeStyle = 'rgba(20,14,6,.72)'; ctx.lineWidth = (mid ? 3.6 : 2.8) * px; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.stroke();
        ctx.strokeStyle = colour; ctx.lineWidth = (mid ? 1.9 : 1.5) * px; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.stroke();
      } finally { ctx.restore(); }
      // (the seal in its nation's own wax, as it lies near — living/seal.mjs —; at this size it carries no sigil)
      if (mid) clean(() => paintSeal(ctx, p.x, p.y, AFAR.landed * px, { faction: a.faction, split: 0.36, crest: false }));
      drawn?.push({ id: a.id, part: 'far:landed', x: p.x, y: p.y, wax: Number.isInteger(a.faction) ? a.faction : null });
      n++;
    } catch (e) { note(e); }
  }
  return n;
}

/**
 * The hosts of the cast as the far views tell them — living/farflags.mjs `flagsOf`, each on the middle of its tile as
 * the board has it. `lens`: the map's lens of the picture — with its lens of the armies ('war'), which counts every
 * nation's hosts by Province itself (map/sprites.mjs paintWarLens), the viewer's own alone: two marks would tell
 * another's hosts twice, in two ways. `viewer`, `relationsAt(p, q)`: the viewer's nation as the map's own marks of a
 * relation take it, and a Province's public relations (living/facts.mjs `relations`) — each flag of another then
 * carries the mark the map's own relation gives it there (map/relation.mjs relationOf); without them, none does.
 */
export function farFlags(cast, { lens = null, viewer = null, relationsAt = null } = {}) {
  const shown = lens === 'war' ? (cast ?? []).filter(a => a?.own) : cast;
  const relation = typeof relationsAt === 'function' ? f => relationOf(viewer, f.faction, relationsAt(f.at.p, f.at.q)) : null;
  return flagsOf(shown, placePoint, { relationOf: relation });
}

/**
 * Paint the hosts of the cast from afar into `g` — the map's upright label canvas, in the map's world space, armed
 * upright (map/tilt.mjs) —: at the middle distance each as a flag in the form of the map's own of the tile view, on
 * its tile (living/farflags.mjs: which hosts, their order, which carry a mark, where they sit, the row a tile's flags
 * hang in), another nation's with the map's own mark of how it stands to the viewer's in a pocket at its left; on the
 * world chart as a small pennon, with no mark. `viewer`, `relationsAt`, `lens`: as `farFlags` takes them. `pass`: the
 * frame's label pass (map/labelpass.mjs): a flag's box is taken in it, so that no line of the cast is laid over a
 * flag. `drawn`: what this picture's ground has had drawn of the cast (`paintAfar` fills it, before) — at the middle
 * distance no row of flags hangs over a battle's trace, a departure or an opened seal among it (`flagBlocks`) —; it
 * takes `{id, part: 'far:host', …}` of each flag. `warn(e)`: told of a flag or a tie that could not be drawn (the
 * others are drawn), of a box the pass would not take, and of hosts whose flags could not be worked out — no flag is
 * laid then: `paintAfar` works them out the same way, and leaves each opened seal its host's mark. Returns how many.
 * (What this painter saves of the canvas for a flag or a tie is given back however its drawing ends. A flag that
 * fails part-way may leave on the canvas what it drew before it failed: it is not counted, not in `drawn`, and its
 * box is not taken in the pass. What the map's own painters save while they draw a flag or a tie — the mark of a
 * relation (map/relation.mjs paintRelationBadge), the brass pip, and the stand the upright canvas draws them on
 * (map/tilt.mjs armUpright) — is theirs to give back. Until 2026-12-07 one flag that could not be drawn ended them all,
 * and hosts that could not be worked out ended the painter: the independent review of unit 3d, its second round.)
 */
export function paintFarFlags(g, cast, { zoom = 1, lod = 'province', drawn = null, pass = null, viewer = null, relationsAt = null, lens = null, warn = null } = {}) {
  if (!g?.save || !(zoom > 0)) return 0;
  const k = 1 / zoom, mid = lod === 'province';
  let n = 0;
  const note = e => { try { warn?.(e); } catch { /* the caller's own note failed */ } };
  let flags, drops, ties;
  try {
    flags = farFlags(cast, { lens, viewer, relationsAt });
    ({ drops, ties } = mid ? hangFlags(flags, k, { blocks: flagBlocks(drawn, cast, zoom) }) : { drops: new Map(), ties: [] });
  } catch (e) { note(e); return 0; }
  // a row that hangs away from its tile is tied to it: a thin line from the tile's middle to the row's near edge,
  // and a dot on the tile (as a line of the cast that stands away from what it names, living/index.mjs)
  for (const t of ties) {
    try {
      upright(g, t.x, t.y, () => {
        g.save();
        try {
          g.lineCap = 'round'; g.setLineDash?.([]);
          g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(t.x, t.to); g.stroke();
          g.strokeStyle = 'rgba(244,239,224,.95)'; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(t.x, t.to); g.stroke();
          g.fillStyle = 'rgba(14,22,20,.8)'; g.beginPath(); g.arc(t.x, t.y, 3 * k, 0, TAU); g.fill();
          g.fillStyle = 'rgba(244,239,224,.95)'; g.beginPath(); g.arc(t.x, t.y, 1.9 * k, 0, TAU); g.fill();
        } finally { g.restore(); }
      });
    } catch (e) { note(e); }
  }
  for (const f of flags) {
    try {
      const colour = FACTION_COLORS[f.faction] ?? '#8a8f86', gold = '#f3d58a';
      if (!mid) {
        // the world chart: a pennon on its pole, the viewer's own rimmed in gold (a host that is still forming has none)
        if (f.state === 'forming') continue;
        const x = f.x + f.i * 7 * k, y = f.y, top = y - FLAG.pennon * k;
        upright(g, f.x, f.y, () => {
          g.save();
          try {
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
          } finally { g.restore(); }
        });
        drawn?.push({ id: f.id, part: 'far:host', form: 'pennon', x, y, at: f.at, faction: f.faction, own: f.own, n: f.n, state: f.state, hosts: [...f.hosts] });
        n++;
        continue;
      }
      // the middle distance: the map's own flag (map/sprites.mjs `flags`), on the same tile and at the same size — `x`,
      // `w` the whole flag, `body`, `wb` the map's own flag in it (another nation's has the pocket of its mark to the
      // left of that: living/farflags.mjs seatsOf, FLAG_MARK)
      const hung = drops.get(f.tile), x = f.x + f.left * k, body = f.x + f.body * k, w = flagWidth(f) * k, wb = FLAG.w * k, h = FLAG.h * k, y = f.y + (hung?.y ?? FLAG.drop * k);
      const text = `⚔${flagTroops(f.troops)}`, dashed = f.state !== null;
      // (its figures — and the dashed rim of one that is not the viewer's own — in the nation's own "on" colour, as the
      //  map's own flag writes them: ivory could not be read on a pale flag, least of all a near-white one. palette.mjs)
      const on = NATION_ON[f.faction] ?? '#fffaf0';
      upright(g, f.x, f.y, () => {
        g.save();
        try {
          g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash?.([]);
          g.beginPath(); g.roundRect?.(x - FLAG.back * k, y - FLAG.back * k, w + 2 * FLAG.back * k, h + FLAG.foot * k, 6 * k); g.fillStyle = '#1a1d22'; g.fill();
          // (one that is not standing yet — forming, or arrived and not decided — is paler under its dashed rim)
          if (dashed) g.globalAlpha *= 0.78;
          g.beginPath(); g.roundRect?.(x, y, w, h, 5 * k); g.fillStyle = colour; g.fill();
          if (dashed) g.globalAlpha /= 0.78;
          // the viewer's own: a gold rim (gold is the viewer's own: UX brief §5.3); not standing yet: the rim dashed
          if (f.own || dashed) { if (dashed) g.setLineDash?.([3 * k, 2 * k]); g.strokeStyle = f.own ? gold : on; g.lineWidth = (f.own ? FLAG.rim : 1.2) * k; g.stroke(); g.setLineDash?.([]); }
          // another nation's: the map's own mark of how it stands to the viewer's, in the pocket at its left — drawn
          // whole on one that does not stand yet, as the map's own pill draws it (map/relation.mjs)
          if (f.rel) paintRelationBadge(g, f.rel, x + FLAG_MARK.at * k, y + h / 2, FLAG_MARK.size * k, { k });
          g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;
          g.fillText?.(text, body + wb / 2 - (f.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);
          // more than one host: their number in a small dot at the flag's corner
          if (f.n > 1) { g.fillStyle = '#1a1d22'; g.beginPath(); g.arc(x + w - 1 * k, y + 1 * k, 8 * k, 0, TAU); g.fill(); g.fillStyle = '#fffaf0'; g.fillText?.(String(f.n), x + w - 1 * k, y + 1.5 * k); }
          if (f.stamina !== null) {
            const st = Math.max(0, Math.min(1, f.stamina / 120));
            g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect?.(x, y + h + 1.5 * k, w, FLAG.bar * k);
            g.fillStyle = staminaColour(f.stamina); g.fillRect?.(x, y + h + 1.5 * k, w * st, FLAG.bar * k);
          }
          // it can be given an order this turn: the brass pip of the tile view (map/hostmarks.mjs), at the flag's near corner
          if (f.own && f.ready && f.state === null) paintActPip(g, x - 1 * k, y - 1 * k, k);
        } finally { g.restore(); }
      });
      const box = { x: x - FLAG.back * k, y: y - FLAG.back * k, w: w + 2 * FLAG.back * k, h: h + FLAG.foot * k };
      // (a pass that will not take the box is told of: the flag is drawn, and counted, all the same)
      try { pass?.block?.(f.x, f.y, box); } catch (e) { note(e); }
      drawn?.push({ id: f.id, part: 'far:host', form: 'flag', x, y, w, h, at: f.at, text, faction: f.faction, own: f.own, n: f.n, troops: f.troops, stamina: f.stamina, ready: f.own && f.ready && f.state === null, state: f.state, hosts: [...f.hosts],
        rel: f.rel, ...(f.rel ? { body } : {}), ...(hung?.row ? { row: hung.row } : {}) });
      n++;
    } catch (e) { note(e); }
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
    else if (d.part === 'far:trace') disc(d, d.part, d.x, d.y, (Number.isFinite(d.r) ? d.r : TRACE.r * k) + TRACE.haloOwn[0] / 2 * k);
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

/** The marks of the ground that no row of flags hangs over (`flagBlocks`): a battle's trace, another nation's departure, another's host that has arrived. */
export const FLAG_KEEPS = Object.freeze(['far:trace', 'far:seal', 'far:landed']);
/**
 * The marks of a middle-distance picture's ground that no row of flags hangs over (living/farflags.mjs hangFlags,
 * `blocks`), world px: of the marks `paintAfar` says it drew (`drawn`, as it fills it — before the flags are laid),
 * a battle's trace, another nation's departure and the opened seal of another's host that has arrived — where a fight
 * was decided, and what another nation did at a place, which nothing else on the picture tells there (the plan's
 * acceptance 7 and 8) —, each in the box the far words keep clear of (`farMarkBoxes`), with the tile it marks
 * ("p,q,tile", its actor's in `cast`; of a mark whose actor the cast does not hold, none — every row keeps clear of
 * it): `[{id, part, tile, x, y, w, h}]`.
 * The rest of what the ground shows is not kept clear of. A cart and the arrowhead of the viewer's own march move: a
 * row that stepped aside for them would move with no fact moving. The ring at the end of the viewer's own road is said
 * by that march's own line. A building's badge — at the viewer's own village or at another's — and the forge's point
 * are a village's life, which is the near view's to tell (the plan's principle 4: near, life; from afar, the war).
 * (Until 2026-12-07 this said a building's badge was the viewer's own village's, while another village's was drawn as
 * well: the second round of the independent review of unit 3d.)
 * (Until 2026-12-07 no row kept clear of any mark: on the sample world's page the viewer's own trace lay under the
 * flag of a host on the tile above it.)
 */
export function flagBlocks(drawn, cast, zoom) {
  const tiles = new Map();
  for (const a of cast ?? []) {
    const at = a?.place;
    if (at && [at.p, at.q, at.tile].every(Number.isInteger)) tiles.set(a.id, `${at.p},${at.q},${at.tile}`);
  }
  return farMarkBoxes((drawn ?? []).filter(d => FLAG_KEEPS.includes(d?.part)), zoom)
    .map(b => ({ id: b.id, part: b.part, tile: tiles.get(b.id) ?? null, x: b.x, y: b.y, w: b.w, h: b.h }));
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
      // (the canvas is given back whatever its measure does — one that throws as well)
      if (text && g?.measureText) { g.save?.(); try { g.font = `700 ${12 * k}px system-ui, sans-serif`; tw = g.measureText(text).width + 12 * k; } finally { g.restore?.(); } }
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
 *     the cart is IN the picture (wherever it is, where the caller does not say `seen`).
 * How the picture shows the world is the caller's to say: `seen(x, y)` → where world point (x, y) is seen, px from
 * the picture's corner; `size` `{w, h}`, the picture's, in the same px.
 * Every line but the march's yields: it is laid only where a place within `FAR_WORDS.reach` of where it is asked is
 * free of the labels the pass knows, of the HUD and of `marks` — boxes (`[{ax, ay, x, y, w, h}]`, world px) that
 * are taken in the pass before any line is laid: what the ground shows (`farMarkBoxes`), the map's own warnings
 * (`warningBoxes`) —, and is left out otherwise; so is one the picture would cut. "Within reach" is the pass's own
 * measure, as for every label of the map: how far it slides a plate in from the picture's side is not counted as
 * standing aside (the plate still stands over what it names). They are laid in the order above, so that what is
 * laid first has the room.
 * `drawn` takes `{id, part: 'far:tag', text}` of each line. `warn(e)` is told of a line that could not be laid — the
 * march's own among them — and of a pass that failed when it was asked; the other lines are laid all the same, and the
 * march's own line, which is never left out, then stands where it is asked, as where no place near it is free.
 * Returns how many lines were laid. (Until 2026-12-07 a nation's border was said in words here too, under the middle
 * of a Province of its land: the borders were taken out of the far views — FARVIEW-2.ja.md, option A. Until the same
 * day the march's own line was laid outside any guard: a march or a pass that failed there ended the words — the
 * independent review of unit 3d, its second round.)
 * (What the map's tag painter saves while it lays a line — map/hostmarks.mjs paintBellTag — is its own to give back:
 * one that fails after it saved leaves that on the canvas. It asks the pass after it saved, and the pass is asked
 * through a guard here, so that a pass that fails does not leave it so.)
 * (What the pass does not know, the words may still lie on: the map's own pictures on the ground — a village, a
 * keep, a storehouse —, and those of the map's own words it writes without its pass: a nation's name, a pin, the
 * tag of a provisional village.)
 */
export function paintFarWords(g, cast, { zoom = 1, lod = 'province', drawn = null, pass = null, seen = null, size = null, marks = null, warn = null } = {}) {
  if (!g?.save || !(zoom > 0) || lod !== 'province') return 0;
  const k = 1 / zoom, sized = typeof seen === 'function' && size?.w > 0 && size?.h > 0;
  let n = 0;
  const note = e => { try { warn?.(e); } catch { /* the caller's own note failed */ } };
  // (the frame's pass as the lines ask it: one that fails is told of, and has found no place)
  const asked = typeof pass?.place === 'function' ? { place: (...a) => { try { return pass.place(...a); } catch (e) { note(e); return null; } } } : null;
  // what the ground shows, and the map's warnings, keep their place: taken in the pass before any line is laid
  if (pass?.block) for (const b of marks ?? []) { try { if (b) pass.block(b.ax, b.ay, { x: b.x, y: b.y, w: b.w, h: b.h }); } catch (e) { note(e); } }
  /** A plate's size, world px, as the map's tag painter makes it of this text (the canvas given back whatever its measure does). */
  const plate = text => {
    g.save();
    try { g.font = `600 ${FAR_WORDS.size * k}px ${WORD_FACE}`; return { tw: (g.measureText?.(text)?.width ?? String(text).length * FAR_WORDS.size * k) + 22 * k, th: (FAR_WORDS.size + 10) * k }; } finally { g.restore(); }
  };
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
    if (asked) { move = asked.place(anchor.x, anchor.y, box, { solid: false, reach: FAR_WORDS.reach }); if (!move) return null; }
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
  const lay = (x, y, text, { place = 'above', gap = 8, anchor = { x, y } } = {}) => {
    if (!text) return null;
    const p = plate(text);
    if (!room(anchor, { x: x - p.tw / 2, y: place === 'below' ? y + gap * k : y - gap * k - p.th, w: p.tw, h: p.th })) return null;
    return paintBellTag(g, x, y, text, { zoom, place, gap, anchor, pass: asked, size: FAR_WORDS.size });
  };
  /** Whether a mark is in the picture: the point of the board it stands on, as the picture shows it (`s`: what `seen` gave). */
  const inPicture = s => !!s && s.x >= 0 && s.y >= 0 && s.x <= size.w && s.y <= size.h;

  // ---- the viewer's own march: the turn it arrives in (never left out; clear of the marks taken above — its own
  // road's end among them — where a place near is free)
  // (a march whose line cannot be laid — a hole in its road, a canvas that fails — is told of, and the lines after it
  // are laid all the same; an actor that cannot be read at all ends the words where the lines are picked: paintAfar)
  for (const a of cast ?? []) {
    if (a.kind !== 'march' || !a.own || !(a.hexes?.length > 1)) continue;
    try {
      const at = marchPoint(a), text = marchTagText(Number.isInteger(a.arriveBell) ? a.arriveBell : null);
      if (!at || !text) continue;
      const box = paintBellTag(g, at.x, at.y, text, { zoom, place: 'above', gap: 12, anchor: { x: at.x, y: at.y }, pass: asked, size: FAR_WORDS.size });
      if (!box) continue;
      drawn?.push({ id: a.id, part: 'far:tag', text });
      n++;
    } catch (e) { note(e); }
  }

  // (what is laid first has the room: after the march's own line the lines of what moves and has its turn — a
  // departure, then a cart)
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
  return n;
}
