// The living map's painters (workstream 07, living/): how the cast (living/actors.mjs) is drawn on the board.
//
//   paintStanding   figures that stand on the land, inside the map's own tile painter (the effects engine's
//                   `over` pass: after the land's props, before the hosts), upright under the tilt
//   tagsOf          the short lines that say what an actor is doing, for the map's upright label canvas
//
// Every figure is one of the painted miniatures the map already draws its hosts with (people/minis.mjs paintMini):
// the worker at a scaffold is the nation's own Settler, the one figure of the eight that carries no weapon. Nothing
// here is drawn by hand as a person (design session 2026-10-02: hand-drawn figures do not fit the world).
// A painter draws what it is given: which actors there are is the cast's business, not the painter's.
import { FLATTEN, RADIUS, project } from '../../map.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { BUILDINGS, FACTION_COLORS, RESOURCES, RESOURCE_ORDER, UNITS, factionName, unitCount } from '../fi18n.mjs';
import { UNIT_ORDER, buildItemOf } from '../fland.mjs';
import { troopsOf } from '../fmarch.mjs';
import { pathAt, smoothPath } from '../fx/draw.mjs';
import { span } from '../hud/hud.mjs';
import { YOURS } from '../map/chart.mjs';
import { marcherTop } from '../map/marcher.mjs';
import { placePoint } from '../map/opening.mjs';
import { scaffoldAt, villageName, villagePlace } from '../map/plates.mjs';
import { S1_WORDS } from '../map/s1marks.mjs';
import { loadOf, paintCartArt } from '../map/structures.mjs';
import { L2 } from '../map/survey.mjs';
import { rowScale, standing } from '../map/tilt.mjs';
import { PEOPLE_MIN_R, PEOPLE_FULL_R, zoomBoost } from '../people/crowds.mjs';
import { MINI_KINDS, paintMini } from '../people/minis.mjs';
import { characterBody, coversHost, hexAt } from '../people/onboard.mjs';
import { pointOn, routePoints } from './carts.mjs';
import { FORGE_WARN, forgeAt, paintForge, warnSign } from './forge.mjs';
import { TRAIN_ENTRY, gateOf } from './moments.mjs';
import { WAIT_RING, ringArcs } from './rings.mjs';
import { reserveSaid } from './room.mjs';
import { SEAL_LIFT, isNation, paintSeal, tone } from './seal.mjs';
import { dueLine, landedLine, roadLine, waitLine } from './words.mjs';

/** A worker stands this far to the right of its scaffold and this far in front of it (shares of the scaffold's size), and is this tall (shares of a host's token). */
// (dx 0.36: close by the scaffold's outer pole. At 0.6 he stood where the next plot of the queue is staked, with that
// plot's hourglass over his head, and the item that waited looked like the one being built: the third critique round)
export const WORKER = Object.freeze({ dx: 0.36, dy: 0.14, height: 0.62, beat: 1.15 });

const hash01 = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; };
const inView = (st, x, y, pad) => Math.abs(x - st.view.x) < st.size.width / 2 / st.zoom + pad && Math.abs(y - st.view.y) < st.size.height / 2 / st.zoom + pad;
/** A village's tile of the map's art model (`tiles`: map/sprites.mjs), by the place of a record. */
export const villageTile = (tiles, place) => (tiles ?? []).find(u => u.p === place.p && u.pq === place.q && u.site === place.site && u.state === 1) ?? null;
/** Whether the land of a tile is alive for the viewer (the survey's level 3: in sight), as the map's own idle life asks it. */
const inSight = t => !t.cloud && t.fog !== 'unopened' && t.fog !== 'distant' && (t.lv === undefined || t.lv >= 3);

/** Where the worker of a building going up stands: `{x, y, h, scaffold}` in world px, or null where the village is not drawn. */
export function workerSpot(tiles, actor, zoom) {
  const u = villageTile(tiles, actor.place);
  if (!u || (!actor.own && !inSight(u))) return null;
  const size = RADIUS * 0.66 * zoomBoost(RADIUS * zoom), sc = scaffoldAt(u, { slot: actor.slot, queued: actor.queued }), s = size * 0.9 * sc.scale;
  // (on the scaffold's OUTER side, away from the village's houses: the first critique round found him standing on a
  // roof, red on red; he faces the work)
  const out = sc.x <= u.x ? -1 : 1;
  return { x: sc.x + out * s * WORKER.dx, y: sc.y + s * WORKER.dy, h: size * WORKER.height, face: -out, scaffold: sc, tile: u, faction: actor.own && actor.faction !== null && actor.faction !== undefined ? actor.faction : u.owner };
}

/** The yard a building goes up in: `{x, y, s, tile}` — its scaffold's foot and size in world px, the village's tile —, or null where the village is not drawn. */
export function plotOf(tiles, actor, zoom) {
  const at = workerSpot(tiles, actor, zoom);
  return at ? { x: at.scaffold.x, y: at.scaffold.y, s: (at.h / WORKER.height) * 0.9 * at.scaffold.scale, tile: at.tile } : null;
}

/**
 * The world points of a caravan's road: the middle of each tile, but for a village at either end the ground before
 * its gate (the cart is on the village's tile there all the same; it does not stand on the hall's roof).
 */
export function cartRoute(a, tiles) {
  const hexes = a.hexes ?? [];
  const before = h => {
    const u = h ? (tiles ?? []).find(t => t.q === h.q && t.r === h.r && t.site !== undefined && t.state === 1) ?? null : null;
    if (!u) return null;
    const g = gateOf(u);
    return { x: g.x + RADIUS * 0.12 * villagePlace(u).scale, y: g.y + RADIUS * 0.2 * villagePlace(u).scale };
  };
  return routePoints(hexes, { first: before(hexes[0]), last: before(hexes[hexes.length - 1]) });
}

/**
 * What the map's own line over a march's column takes above the column's head (screen px: its gap, its plate, a
 * breath — map/fmap.mjs hangs it with gap 5, map/hostmarks.mjs paintBellTag makes a 12 px line 22 px high): the
 * line that says who marches stands over it.
 */
export const MARCH_TAG_OVER = 5 + 22 + 3;
/** How far from the column that line may stand (screen px: map/labelpass.mjs LABEL_PASS.reach, as far as the map moves any label). */
export const MARCH_TAG_REACH = 96;
/**
 * Where the column of a march of the viewer's own is now: the point of its road the map's own marker stands on
 * (map/hostmarks.mjs paintSealedMarch: never on the seal itself, never before the road's first step), world px;
 * null for a march without a road.
 */
export function marchPoint(actor) {
  if (!(actor?.hexes?.length > 1)) return null;
  const path = smoothPath(actor.hexes.map(h => project(h.q, h.r)));
  if (!(path.pts?.length > 1)) return null;
  return pathAt(path, Math.min(0.94, Math.max(0.03, actor.share ?? 0))) ?? null;
}
/**
 * The warning sign beside a host that threatens the viewer's own village (hex radii about the host's ground point):
 * its middle `dx` to the right and `dy` up, its size `r`; the threat's line begins `tag` to the right, beyond the sign.
 */
export const THREAT_SIGN = Object.freeze({ dx: 0.52, dy: 0.1, r: 0.15, tag: 0.8 });
/** At most this many kinds of the reserve stand as figures (the largest first); each is this tall (shares of a host's token). */
export const RESERVE = Object.freeze({ kinds: 3, height: 0.74 });
/**
 * Another nation's seal on the board: a wax seal in that nation's own wax, its sigil pressed in it (living/seal.mjs
 * paintSeal), on the map over the place the host left. It lies as high over the tile's middle as the page's own
 * seal does when it breaks (`lift` hex radii: fx/pieces.mjs unseal), and it breaks there itself, as it lay
 * (living/moments.mjs): the seal that waits is the seal that breaks. `rest`, `due`: how large it is across, screen
 * px, on the road and with its turn come; `ring`: the ring round a seal whose turn has come, of the seal's radius;
 * `apart`: between two seals of one place, screen px.
 * (Until 2026-11-22 it was the page's own red seal with a thin rim of the nation's colour, `rim`: every nation's
 * seal was the same red, the viewer's own too — the independent review of 2026-11-21, its first point.)
 */
export const SEAL = Object.freeze({ lift: SEAL_LIFT, rest: 20, due: 27, ring: 1.62, apart: 38 });
/** The ring round the viewer's own seal on the tile it has arrived on, screen px: its radius, and how far it swells with each beat once it is whole. */
export const AWAIT = Object.freeze({ r: 19, swell: 3.5 });
/**
 * Another nation's host that has arrived, its arrival turn not yet decided: its seal lies OPENED on the tile it
 * arrived on — that nation's wax seal in its two halves (living/seal.mjs paintSeal `split`: as it fell apart when
 * it broke) — with the ring of its wait round it, in its nation's colour. `r`: the seal's radius, screen px;
 * `split`: how far its halves lie apart (of the painter's own measure); `ring`: the ring's radius, of the seal's;
 * `lift`: how far above the tile's middle it lies, `aside`: how far to the side of it when something of the
 * viewer's own is on that tile (hex radii).
 */
export const LANDED = Object.freeze({ r: 10.5, split: 0.36, ring: 1.85, lift: 0.08, aside: 0.46 });
/**
 * Where an opened seal lies at `px` world px a screen px: `{x, y, r, tile}` (never null: map/opening.mjs placePoint
 * gives every place a point, one the board does not have too). It lies beside the tile's middle when that is taken: `cast` — the viewer's own march whose road ends
 * on that tile has its seal and its marker there, and then its host —, `tokens` — a host the map draws there (a
 * village's own host stands in front of its houses, which is the middle of the next tile: the first photographs
 * had the opened seal under a soldier's feet).
 */
export function landedSpot(actor, px = 1, cast = [], tokens = []) {
  const at = actor?.place, p = placePoint(at);
  if (!p) return null;
  const here = a => a.place && a.place.p === at.p && a.place.q === at.q && a.place.tile === at.tile;
  const ends = a => { const e = a.hexes?.length > 1 ? marchPoint({ hexes: a.hexes, share: 1 }) : null; return !!e && Math.hypot(e.x - p.x, e.y - p.y) < RADIUS * 0.5; };
  const taken = (cast ?? []).some(a => a.own && (((a.kind === 'await' || a.kind === 'pending') && here(a)) || (a.kind === 'march' && ends(a))))
    || (tokens ?? []).some(t => Number.isFinite(t?.x) && Number.isFinite(t?.y) && Math.hypot(t.x - p.x, t.y - p.y) < RADIUS * 0.6);
  return { x: p.x + (taken ? RADIUS * LANDED.aside : 0), y: p.y - RADIUS * LANDED.lift, r: LANDED.r * px, tile: p, aside: taken };
}
/**
 * Which of the seals of one place each seal is: `Map(id → {i, n})`. Two hosts of one village may be on the road at
 * once — one seal a march, side by side over the place they left (`SEAL.apart` screen px between two), never one
 * on the other.
 */
export function sealSlots(cast) {
  const at = new Map(), out = new Map();
  for (const a of cast ?? []) {
    if (a.kind !== 'seal' || !a.place) continue;
    const k = `${a.place.p},${a.place.q},${a.place.tile}`;
    at.set(k, [...(at.get(k) ?? []), a.id]);
  }
  for (const ids of at.values()) ids.sort().forEach((id, i) => out.set(id, { i, n: ids.length }));
  return out;
}
/**
 * Where a seal lies and how large it is at `px` world px a screen px: `{x, y, r, due, tile}` (`tile`: the middle of
 * the tile it lies over; never null: map/opening.mjs placePoint gives every place a point, one the board does not have too). `slot` `{i, n}`: which of that place's seals it is.
 */
export function sealSpot(actor, px = 1, slot = null) {
  const p = placePoint(actor?.place);
  if (!p) return null;
  const due = !!actor.due, dx = slot && slot.n > 1 ? (slot.i - (slot.n - 1) / 2) * SEAL.apart * px : 0;
  return { x: p.x + dx, y: p.y - RADIUS * SEAL.lift, r: ((due ? SEAL.due : SEAL.rest) / 2) * px, due, tile: p };
}
/**
 * Land a figure of the cast may stand on beside a village (938): as the map's own rule for a player's character there
 * (map/sprites.mjs `openGround`, which people/onboard.mjs characterSpot asks) — land the viewer has surveyed, of grass,
 * plains or hills, with no site or village and no camp on it, and not the middle tile of a province of the first ring,
 * where the map draws a Seat's camp (map/sprites.mjs; the map's rule keeps off it whether or not the season says that
 * land is ordinary, `centreLand`). The middle of the board, province (0, 0), is land like any other since 2026-11-18.
 * `t`: a tile of the map's art model (map/sprites.mjs). (The map keeps its rule to itself: this is a copy of it, and a
 * test holds it row by row.)
 */
const OPEN_LAND = new Set(['grassland', 'plains', 'hills']);
export const openLand = t => !!t && !t.cloud && t.lv >= L2 && OPEN_LAND.has(t.name) && t.site === undefined && !t.camp && !(t.centre && t.ring === 1);
/**
 * From how near the map draws a player's character, screen px of hex radius (map/sprites.mjs, which paints the
 * board's figures: every character from HOST_FIGURE_MIN_R, where the hosts are figures too; farther out, down to
 * CHARACTER_FIGURE_MIN_R, one still that large at its share of its size — its token's `character.share`,
 * people/onboard.mjs villageShare. The living map makes the characters smaller: the viewer's own, by its village, is
 * not drawn there at all while the map is on). The map keeps its rule to itself: this is a copy of it, and a test
 * holds it to the rule's text.
 */
export const CHARACTER_DRAWN = Object.freeze({ hosts: 35, character: 20 });
/** Whether the map draws the player's character of token `t` (map.art.tokens) at `zoom`. */
export const characterDrawn = (t, zoom) => RADIUS * zoom >= CHARACTER_DRAWN.hosts || (RADIUS * zoom >= CHARACTER_DRAWN.character && RADIUS * zoom * (t.character.share ?? 1) >= CHARACTER_DRAWN.character);
/**
 * Whether a figure `h` world px tall may stand with its feet at a world point beside village tile `u`: `(x, y) =>
 * boolean` (938; the reserve's row and a training's entry ask it of their figure as tall as it is drawn from the
 * opening view out: reserveSpots). On the village's own tile, on open land (`openLand`), or on a hex the art model
 * `tiles` does not have — nothing is known of it, and nothing is moved for what is not known: a list of the village's
 * tile alone, as most tests hand, leaves every figure where it stood —; and never where a player's character stands
 * over it (people/onboard.mjs coversHost, as the character itself keeps clear of a host's figure; `tokens`: the map's
 * own figures of the frame, which hold a character standing by a village or beside a host — not the viewer's own at
 * the head of its sealed march, which the map draws on that march's ribbon: a figure here keeps clear of no figure of
 * a march, as of no host's. Unit 5's third review) — a character the map draws at `zoom` (`characterDrawn`; with no
 * zoom, every one: unit 5's review found the reserve keeping clear of a character the map did not draw, from a zoom
 * of 0.5 to about 0.8). A character
 * a battle scene has taken for its while is counted all the same — the map does not draw it then (people/onboard.mjs
 * characterTokens: its token's `alpha` 0 and `character.taken`), and it comes back where it stood when the scene
 * leaves —: nothing changes sides for a scene's while (unit 5's second review asked for this to be decided; a test
 * holds it).
 */
export function mayStand(tiles, u, tokens, h, zoom = Infinity) {
  const chars = (tokens ?? []).filter(t => t?.character && Number.isFinite(t.x) && Number.isFinite(t.y) && characterDrawn(t, zoom));
  return (x, y) => {
    const at = hexAt(x, y);
    if (at.q !== u.q || at.r !== u.r) {
      const t = (tiles ?? []).find(o => o?.q === at.q && o?.r === at.r);
      if (t && !openLand(t)) return false;
    }
    return chars.every(c => !coversHost(c, { x, y }, h, c.character.share ?? 1));
  };
}
/**
 * Where the reserve stands where neither side of the gate road has ground for one figure of it (938): its largest
 * kind alone, in the gateway — `dy` hex radii of the village's picture before the gate's middle (map/village.mjs:
 * the gate is at the palisade's front) —, in the village's own picture. (The larger picture's gate stands past the
 * village's tile, over the tile in front of it: the land under the gateway is not asked. A player's character is:
 * where one stands over the gateway — its last place, the foot of the gate road, people/onboard.mjs characterSpots;
 * it stands there where the four tiles round the village's front are closed to it — no figure of the reserve stands,
 * and its line stands there alone: tagsOf.)
 */
export const RESERVE_GATE = Object.freeze({ dy: 0.04 });
/** The gateway of village tile `u`, world px (RESERVE_GATE). */
const gatewayOf = u => { const g = gateOf(u); return { x: g.x, y: g.y + RADIUS * RESERVE_GATE.dy * villagePlace(u).scale }; };
/**
 * Where the reserve of the viewer's own village stands: one figure a kind of troops it holds (the largest kinds,
 * `RESERVE.kinds` at most), in a level row in front of the palisade beside the gate road, the largest kind nearest the
 * road — `[{unit, n, x, y, h, faction, yard, face}]`, or null where the village is not drawn. `tokens`: the map's own
 * figures this frame (a host of the village's that already stands at the row's head sends the row a step nearer the
 * viewer; no figure of the row stands where a player's character among them stands over it: `mayStand`).
 * Its yard (`yard`; 938, unit 5) is the first of these where every figure of the row may stand (`mayStand`):
 *   -1  to the left of the gate road, where it stood from the first (the plan: 「門の左前」);
 *    1  to the right of it, the row mirrored, its figures turned to the road (`face`);
 * else the one of the two where more of its figures may stand, counted from the road (the left of two as many), with
 * those figures only — the line under them names them and says the others as one number (tagsOf; living/room.mjs
 * reserveSaid) —; else, where neither has room for one, the largest kind alone in the gateway (`0`: RESERVE_GATE),
 * where no player's character stands over it; else none (its line then stands alone at the gateway: tagsOf). Of the
 * players' characters, only one the map draws at `zoom` is asked of (`mayStand`).
 * Where a figure may stand is asked of it as tall as it is drawn from the opening view out — closer in the figures
 * are drawn taller (people/crowds.mjs zoomBoost, from ZOOM_BOOST_FROM px of hex radius) —: the figures' own growing
 * moves no row — the same fact in the same place at every distance, the plan's fourth rule. A player's character the
 * row keeps clear of may move: from the same ZOOM_BOOST_FROM the map stands a character that stands outside the hosts'
 * figures a little further out, as those grow (people/onboard.mjs characterSpots, its `unit`), and the row stands
 * where it may by the character where the map stands it then. (Unit 5's second review: another player's character
 * beside a selected village, or the viewer's own drawn at `?figure=1`, moved the row from one zoom to another; the
 * viewer's own at the living map's own size moved it in none of 16,000 cases.) (Asked of the figure as tall as it was
 * drawn at the zoom, the row by the demo's village — a lake at its left front, the player's character at its last
 * place, the foot of the gate road, where the viewer's own hosts stood on its other places — stood on the right to a
 * zoom of 1.8, and from 1.9 none of it stood: the character's reach over the row's first figure grew with the figure.
 * Seen on the demo, unit 5's own look after its first review.)
 * (Until unit 5 the row stood to the left of the road whatever lay there: by a village with a lake there the reserve
 * stood on the water — seen on the demo, 2026-12-08 —, and where the player's character stood at that corner the two
 * would stand one on the other — read in the code.)
 */
export function reserveSpots(tiles, actor, zoom, tokens = []) {
  const u = villageTile(tiles, actor.place);
  if (!u) return null;
  const pl = villagePlace(u), g = gateOf(u), size = RADIUS * 0.66 * zoomBoost(RADIUS * zoom), h = size * RESERVE.height;
  const faction = actor.faction !== null && actor.faction !== undefined ? actor.faction : u.owner;
  // (`asked`: the figure as tall as it is drawn from the opening view out, whatever the zoom — where it may stand)
  const asked = RADIUS * 0.66 * RESERVE.height;
  const kinds = actor.units.slice().sort((a, b) => b.n - a.n || a.unit - b.unit).slice(0, RESERVE.kinds), may = mayStand(tiles, u, tokens, asked, zoom);
  const row = side => {
    const x0 = g.x + side * RADIUS * 0.44 * pl.scale;
    let y = g.y + RADIUS * 0.3 * pl.scale;
    if ((tokens ?? []).some(t => t.onVillage && Math.hypot(t.x - x0, t.y - y) < RADIUS * 0.5)) y += RADIUS * 0.4;
    const spots = kinds.map((k, i) => ({ unit: k.unit, n: k.n, x: x0 + side * i * RADIUS * 0.42, y, h, faction, yard: side, face: -side }));
    const room = spots.findIndex(s => !may(s.x, s.y));
    return room < 0 ? spots : spots.slice(0, room);
  };
  const left = row(-1);
  if (left.length === kinds.length) return left;
  const right = row(1);
  if (right.length === kinds.length || right.length > left.length) return right;
  if (left.length) return left;
  // (the gateway is the village's picture's, whatever tile lies under it: only a character is asked of it — `mayStand`
  // of no tiles, where every hex is one the board does not have)
  const at = gatewayOf(u);
  return mayStand([], u, tokens, asked, zoom)(at.x, at.y) ? kinds.slice(0, 1).map(k => ({ unit: k.unit, n: k.n, x: at.x, y: at.y, h, faction, yard: 0, face: 1 })) : [];
}
/**
 * Where a training's entry at village tile `u` starts (living/moments.mjs trainEntryAt's `from`: hex radii from the
 * gate; 938): where it started from the first — before the palisade, to the left of the gate road (TRAIN_ENTRY.from)
 * — where a figure may stand there (`mayStand`, as the reserve's row: `zoom` and `tokens` as theirs, the figure as
 * tall as the moment draws it from the opening view out, whatever the zoom — reserveSpots says why); else the same
 * to the right of the road; else the foot of the gate road, a few steps before the gate (TRAIN_ENTRY.foot), whatever
 * stands there — a walk of two seconds starts somewhere, and with motion reduced the figure stands there for its
 * moment wherever it would have started (living/moments.mjs playTraining). Only where it sets out is asked: its walk
 * from there to the gate is not. (Until unit 5 it started on the left whatever lay there: by a village with a lake
 * there the recruit came over the water.)
 */
export function entryFrom(tiles, u, zoom, tokens = []) {
  const g = gateOf(u), may = mayStand(tiles, u, tokens, RADIUS * 0.66 * TRAIN_ENTRY.height, zoom);
  for (const side of [-1, 1]) {
    const from = { x: side * Math.abs(TRAIN_ENTRY.from.x), y: TRAIN_ENTRY.from.y };
    if (may(g.x + RADIUS * from.x, g.y + RADIUS * from.y)) return from;
  }
  return { x: 0, y: TRAIN_ENTRY.foot };
}

/**
 * The figures of the cast, in the map's world space: `paintStanding(ctx, st, cast, {standAt, drawn})`.
 * `st` is the effects engine's painter state (`{t, zoom, tiles, mode, view, size}`); `standAt(x, y)` what the tilt asks
 * of a figure there (map.standAt), `drawn` an array that takes `{id, part, x, y}` of each figure drawn and what its part says of it besides (a reserve figure: `unit`, `n`, `yard`), `tokens` the map's own figures of the frame (map.art.tokens).
 * Returns how many of what it drew moves by the frame: a forge that burns or shows its sign, a threat's sign, a worker, a cart (not the seals, the rings round them or the reserve).
 */
export function paintStanding(ctx, st, cast, { standAt = () => null, drawn = null, tokens = [], bell = null, turnShare = 0 } = {}) {
  if (RADIUS * st.zoom < PEOPLE_MIN_R) return 0;
  const still = st.mode !== 'full';
  let n = 0;
  // another nation's seals, over the place its host left: each in its nation's own wax, with that nation's sigil
  // (living/seal.mjs) — whose seal it is can be read without its line. On the road a seal lies still. Its turn come,
  // it stirs — a slow breath, and a shiver now and then, as the page's own seal shivers before it breaks — and the
  // ring round it, in the same colour, fills with the turn that opens it at the latest (the round that ends the turn
  // opens what its owner did not: clock.mjs)
  const slots = sealSlots(cast);
  for (const a of cast) {
    if (a.kind !== 'seal') continue;
    const s = sealSpot(a, st.px, slots.get(a.id));
    if (!s || !inView(st, s.x, s.y, RADIUS * 2)) continue;
    const live = s.due && !still, h = hash01(a.id) * 6.283;
    const breath = live ? Math.sin(st.t * 2.1 + h) : 0, shiver = live ? Math.max(0, Math.sin(st.t * 0.9 + h)) ** 10 * Math.sin(st.t * 56) : 0;
    const colour = FACTION_COLORS[a.faction] ?? '#d8d2c0', k = st.px;
    ctx.save();
    ctx.lineCap = 'round';
    if (s.due) {
      // the whole of its wait: a faint dashed track; the part of the turn gone: the nation's colour over a dark line
      const share = Number.isInteger(bell) && Number(a.arriveBell) < bell ? 1 : Math.max(0, Math.min(1, turnShare)), rr = s.r * SEAL.ring;
      ctx.strokeStyle = 'rgba(20,14,6,.42)'; ctx.lineWidth = 2 * k; ctx.setLineDash?.([3.5 * k, 3.5 * k]);
      ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash?.([]);
      if (share > 0.005) {
        ctx.strokeStyle = 'rgba(14,22,20,.6)'; ctx.lineWidth = 4.6 * k;
        ctx.beginPath(); ctx.arc(s.x, s.y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share); ctx.stroke();
        ctx.strokeStyle = colour; ctx.lineWidth = 2.6 * k;
        ctx.beginPath(); ctx.arc(s.x, s.y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share); ctx.stroke();
      }
    }
    ctx.restore();
    // (the wax is the nation's own: no rim of its colour is drawn round it any more — living/seal.mjs says why)
    const r = s.r * (1 + 0.035 * breath);
    paintSeal(ctx, s.x, s.y, r, { faction: a.faction, sx: 1 + 0.07 * shiver, sy: 1, px: k });
    // (`tx`, `ty`: the ground point under it — where it breaks when it is opened, living/moments.mjs; `r`: how large
    // it lay, screen px — it breaks from that size; `wax`: the nation whose wax it is, null for none)
    drawn?.push({ id: a.id, part: 'seal', due: s.due, x: s.x, y: s.y, tx: s.x, ty: s.tile.y, r: s.r / k, wax: Number.isInteger(a.faction) ? a.faction : null });
    // (a seal asks for no frames of its own: one that stirs moves with the frames the land's idle life already has —
    // some six a second, fx/idle.mjs —, which is enough for a breath and makes of its shiver a start now and then)
  }
  // another nation's host that has arrived and waits for its arrival turn to be decided: its seal, opened, on the
  // tile its REVEAL record names (the map draws the host itself once the Province holds it — a turn and more
  // later). Round it the ring of its wait, as under the viewer's own host that waits, in its nation's colour
  for (const a of cast) {
    if (a.kind !== 'landed') continue;
    const s = landedSpot(a, st.px, cast, tokens);
    if (!s || !inView(st, s.x, s.y, RADIUS * 2)) continue;
    const colour = FACTION_COLORS[a.faction] ?? '#d8d2c0', k = st.px, rr = s.r * LANDED.ring, share = a.share === null || a.share === undefined ? null : Math.max(0, Math.min(1, a.share));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(20,14,6,.42)'; ctx.lineWidth = 2 * k; ctx.setLineDash?.([3.5 * k, 3.5 * k]);
    ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash?.([]);
    if (share > 0.005) {
      ctx.strokeStyle = 'rgba(14,22,20,.6)'; ctx.lineWidth = 4.6 * k;
      ctx.beginPath(); ctx.arc(s.x, s.y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share); ctx.stroke();
      ctx.strokeStyle = colour; ctx.lineWidth = 2.6 * k;
      ctx.beginPath(); ctx.arc(s.x, s.y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share); ctx.stroke();
    }
    ctx.restore();
    paintSeal(ctx, s.x, s.y, s.r, { faction: a.faction, split: LANDED.split, px: k });
    drawn?.push({ id: a.id, part: 'landed', x: s.x, y: s.y, share, wax: Number.isInteger(a.faction) ? a.faction : null });
  }
  // the viewer's own march that has arrived and is still sealed. The map itself has its seal on that tile — at the
  // far end of the march's ribbon, under its marker (map/hostmarks.mjs paintSealedMarch) — and says 「到着 · 開封を
  // 待っています」 over it. Round that seal a ring in the viewer's gold fills with the turn it arrived in, as the
  // ring of another nation's seal does: a player's page opens its own seal when that turn has ended and its key is
  // out (marchbook.mjs revealStep, the rule of 2026-10-31), so the ring is whole when the seal is opened; whole and
  // still unopened, it beats slowly. (It only beat, at first, and said nothing of when: the sample's script opened
  // the seal three seconds into its turn, a turn sooner than a page does — 2026-11-21. And a second seal laid over
  // the tile, where another nation's lies, was behind the map's own marker and could not be seen: 2026-11-20)
  for (const a of cast) {
    if (a.kind !== 'await') continue;
    const p = placePoint(a.place);
    if (!p || !inView(st, p.x, p.y, RADIUS * 2)) continue;
    const share = Number.isInteger(bell) && Number(a.arriveBell) < bell ? 1 : Math.max(0, Math.min(1, turnShare));
    const k = st.px, beat = share >= 1 && !still ? 0.5 + 0.5 * Math.sin(st.t * 3.4 + hash01(a.id) * 6.283) : 1, rr = (AWAIT.r + (share >= 1 ? AWAIT.swell * beat : 0)) * k;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(20,14,6,.42)'; ctx.lineWidth = 2 * k; ctx.setLineDash?.([3.5 * k, 3.5 * k]);
    ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash?.([]);
    if (share > 0.005) {
      ctx.strokeStyle = 'rgba(20,14,6,.55)'; ctx.lineWidth = 4.8 * k;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share); ctx.stroke();
      ctx.globalAlpha = 0.55 + 0.45 * beat;
      ctx.strokeStyle = YOURS.gold; ctx.lineWidth = 2.8 * k;
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share); ctx.stroke();
    }
    ctx.restore();
    drawn?.push({ id: a.id, part: 'await', share, x: p.x, y: p.y });
  }
  // the forge of the viewer's own workshops: its fire and its smoke as fast as they run (living/forge.mjs); a forge
  // that burns moves, a cold one is only its dark door
  for (const a of cast) {
    if (a.kind !== 'workshop') continue;
    const u = villageTile(st.tiles, a.place);
    // (the map draws what a village has built on the viewer's own, larger village only: there the forge stands)
    if (!u || !u.hero || !inView(st, u.x, u.y, RADIUS * 4)) continue;
    const did = paintForge(ctx, st, a, u, { standAt }), mouth = forgeAt(u).mouth;
    drawn?.push({ id: a.id, part: 'forge', state: a.state, bps: a.bps, x: mouth.x, y: mouth.y, q: u.q, r: u.r, ...did });
    // (a fire moves; so does the sign over a forge that is held back)
    if (did.fire || did.warn) n++;
  }
  // the reserve: the troops trained and not in a host stand before the gate, one figure a kind (they stand: nothing
  // here says they drill), turned to the gate road (938: a row to the right of the road faces left; `yard` says
  // which side of the road it stands — reserveSpots)
  // (a figure's nation — the reserve's here, the worker's and the driver's below — is asked as the seal's wax asks it,
  // living/seal.mjs isNation: `null >= 0` is true, and until 2026-12-06 a figure of no nation sent the figure's painter
  // after a sheet of nation "null", which does not exist)
  for (const a of cast) {
    if (a.kind !== 'reserve') continue;
    for (const s of reserveSpots(st.tiles, a, st.zoom, tokens) ?? []) {
      if (!isNation(s.faction) || !inView(st, s.x, s.y, RADIUS * 2)) continue;
      const ok = standing(ctx, standAt(s.x, s.y), s.x, s.y, () => paintMini(ctx, s.x, s.y, s.h, MINI_KINDS[s.unit] ?? MINI_KINDS[0], { faction: s.faction, face: s.face, shade: 0.75 }));
      if (ok !== false) drawn?.push({ id: a.id, part: 'reserve', unit: s.unit, n: s.n, x: s.x, y: s.y, yard: s.yard });
    }
  }
  // a threat at the gates: beside each host that threatens the village, the small warning sign a forge shows when
  // it is held back — red: a shape that says "look here" whatever the nations' colours are
  for (const a of cast) {
    if (a.kind !== 'threat') continue;
    for (const t of a.at ?? []) {
      if (!inView(st, t.x, t.y, RADIUS * 2)) continue;
      const sx = t.x + RADIUS * THREAT_SIGN.dx, sy = t.y - RADIUS * THREAT_SIGN.dy;
      standing(ctx, standAt(sx, t.y), sx, t.y, () => warnSign(ctx, sx, sy, RADIUS * THREAT_SIGN.r, THREAT_COLOUR, st.t, still));
      n++;
    }
  }
  for (const a of cast) {
    if (a.kind !== 'build' || !a.worker) continue;
    const at = workerSpot(st.tiles, a, st.zoom);
    if (!at || !inView(st, at.x, at.y, RADIUS * 2)) continue;
    if (!isNation(at.faction)) continue;
    // the worker's own unhurried beat: a step in place, turned to the work
    const step = still ? 0 : st.t * WORKER.beat + hash01(a.id);
    const ok = standing(ctx, standAt(at.x, at.y), at.x, at.y, () => paintMini(ctx, at.x, at.y, at.h, 'settler', { faction: at.faction, face: at.face, walking: !still, step, shade: 0.75 }));
    if (ok === false) continue;   // its sheet is on the way: the map draws again when it is here
    drawn?.push({ id: a.id, part: 'worker', x: at.x, y: at.y });
    n++;
  }
  // a caravan: the ox and its cart where the walk has them now, the driver (the owner's nation's Settler) beside it
  for (const a of cast) {
    if (a.kind !== 'cart' || !(a.hexes?.length > 1)) continue;
    const at = pointOn(cartRoute(a, st.tiles), a);
    if (!inView(st, at.x, at.y, RADIUS * 2)) continue;
    const u = RADIUS * 0.95 * 1.25, size = RADIUS * 0.66 * zoomBoost(RADIUS * st.zoom);
    // (the cart rocks a little as it rolls; with motion reduced it stands as it is)
    const rock = still ? 0 : Math.sin(st.t * 7 + hash01(a.id) * 6) * RADIUS * 0.008;
    // (a cart whose record names no nation of the six flies no nation's pennon: map/structures.mjs paintCartArt takes
    // a nation left out for nation 0, so it is handed null, which it draws in the colour of none — as the map's own
    // caravans of none are drawn, map/s1marks.mjs. Until 2026-12-06 it was nation 0's: the independent review)
    const flag = isNation(a.faction) ? a.faction : null;
    standing(ctx, standAt(at.x, at.y), at.x, at.y, () => paintCartArt(ctx, at.x, at.y + rock, u, { faction: flag, own: a.own, load: loadOf(a.cargo), dir: at.dir }));
    const dx = at.x - at.dir * RADIUS * 0.46, dy = at.y + RADIUS * 0.1;
    if (isNation(a.faction)) standing(ctx, standAt(dx, dy), dx, dy, () => paintMini(ctx, dx, dy, size * WORKER.height, 'settler', { faction: a.faction, face: at.dir, walking: !still, step: st.t * 1.9 + hash01(a.id), shade: 0.75 }));
    drawn?.push({ id: a.id, part: 'cart', x: at.x, y: at.y, k: a.k, f: a.f });
    n++;
  }
  return n;
}

/**
 * Where the ring of the viewer's own host that waits lies (a `pending` actor): `{cx, cy, rx, ry, share, x, y}`, world
 * px — round the host's own figure where the map draws it (`tokens`: `map.art.tokens`), else round the middle of
 * its tile; `x`, `y` the ground point the host stands on. Never null: map/opening.mjs placePoint gives every place a point, one the board does not have too.
 */
export function waitRingOf(actor, tokens = []) {
  const tok = (tokens ?? []).find(t => (t.hosts ?? []).includes(String(actor?.id ?? '').slice('pending:'.length))), p = tok ?? placePoint(actor?.place);
  if (!p) return null;
  const rx = (tok?.size ?? RADIUS * 0.66) * WAIT_RING.reach;
  return { cx: p.x, cy: p.y + RADIUS * 0.02, rx, ry: rx * FLATTEN, share: Math.max(0, Math.min(1, actor.share ?? 0)), x: p.x, y: p.y };
}
/** How bright the ring of a wait is now, 0..1: whole, it beats slowly (with motion reduced it stands). */
const waitBeat = (ring, st) => (ring.share >= 1 && st.mode === 'full' ? 0.5 + 0.5 * Math.sin(st.t * 2.6) : 1);
/**
 * The ring of a wait, on the ground (living/rings.mjs ringArcs). What is still to come: a dashed dark track, as
 * round the other rings of a wait — it lets half of the ground through. Its dashes keep their places: the track
 * is drawn from the ring's top back to where the filling has got to, so the filling comes up to a dash and takes
 * it. What is over: the viewer's own gold on a dark keyline (palette.mjs YOURS_MARK; living/rings.mjs WAIT_RING
 * says why without that mark's ivory core), with a round end where the filling has got to; neither lets the
 * ground through, and the beat of a whole ring is a change of its gold's tone, not of its opacity.
 * (Until 2026-11-22: one pale line in the cream of the page's own ring round an own host's base — the independent
 * review of 2026-11-21, its fifth point. For a day after that its near half was painted after the figures, on the
 * canvas of the map's words: living/rings.mjs says what came of it. Until 2026-11-23 the track was drawn FROM the
 * filling's end, and the whole row of dashes crept round with the filling — a tenth of a screen px a second by the
 * world's clock, two by the sample world's —: the independent review of that day, its fifth finding.)
 */
function strokeWait(ctx, ring, k, beat = 1) {
  const arcs = ringArcs(ring.share);
  // (`back`: from the arc's end to its beginning, against the clock)
  const arc = ([a0, a1], back = false) => { ctx.beginPath(); ctx.ellipse?.(ring.cx, ring.cy, ring.rx, ring.ry, 0, back ? a1 : a0, back ? a0 : a1, back); ctx.stroke(); };
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  if (arcs.track) {
    ctx.setLineDash?.([WAIT_RING.dash * k, WAIT_RING.dash * k]);
    ctx.lineDashOffset = 0;
    ctx.strokeStyle = 'rgba(20,14,6,.5)'; ctx.lineWidth = WAIT_RING.track * k;
    // (from the top, where the dashes begin, back to the filling's end)
    arc(arcs.track, true);
    ctx.setLineDash?.([]);
  }
  if (arcs.done) for (const [colour, w] of [[YOURS.key, WAIT_RING.key], [tone(YOURS.gold, -0.34 * (1 - beat)), WAIT_RING.gold]]) {
    ctx.strokeStyle = colour; ctx.lineWidth = w * k;
    arc(arcs.done);
    // (where the filling has got to: a round end)
    if (arcs.head !== null) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(ring.cx + Math.cos(arcs.head) * ring.rx, ring.cy + Math.sin(arcs.head) * ring.ry, (w / 2) * k, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

/**
 * What lies on the ground under the cast's figures, in the map's world space (the effects engine's `ground` pass:
 * under everything that stands), five kinds of mark, laid in this order: the trodden yard a village's reserve
 * stands in; the toothed ring of a threat at the viewer's gates, under each of its hosts; the ring of a host that
 * is forming, which fills through the turn before it stands; the ring of the viewer's own host that waits; a
 * caravan's road. `tokens`: the map's own host tokens of this frame (`map.art.tokens`: where the host's figure
 * stands). Returns a count: one a threat (whether or not a host of it is in the picture), and one a forming host,
 * a waiting host and a caravan's road that is in the picture; the yards are not counted.
 */
export function paintGroundMarks(ctx, st, cast, { tokens = [], drawn = null } = {}) {
  if (RADIUS * st.zoom < PEOPLE_MIN_R) return 0;
  let n = 0;
  // the yard the reserve stands in: trodden earth under its row (they wait here; a host on the board has a ring and a flag)
  for (const a of cast) {
    if (a.kind !== 'reserve') continue;
    const spots = reserveSpots(st.tiles, a, st.zoom, tokens) ?? [];
    if (!spots.length || !inView(st, spots[0].x, spots[0].y, RADIUS * 2)) continue;
    const xs = spots.map(s => s.x), x0 = Math.min(...xs), x1 = Math.max(...xs), cx = (x0 + x1) / 2, cy = spots[0].y + RADIUS * 0.02;
    // (trodden earth and nothing round it: a dashed line round the patch read as the ring of a host that had gone —
    // the third critique round)
    ctx.save();
    ctx.fillStyle = 'rgba(150,118,72,.5)';
    ctx.beginPath(); ctx.ellipse?.(cx, cy, (x1 - x0) / 2 + RADIUS * 0.34, RADIUS * 0.17, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // a threat at the gates: under each host of a nation at war that stands by the viewer's own village, a toothed
  // ring in that nation's own colour (it beats slowly; with motion reduced it stands). Toothed, so that it is no
  // host's ordinary ring; the nation's colour, because a red ring read as the viewer's own nation's — which is red —
  // and the enemy's figures as the viewer's (the third critique round)
  for (const a of cast) {
    if (a.kind !== 'threat') continue;
    const beat = st.mode === 'full' ? 0.5 + 0.5 * Math.sin(st.t * 3.2) : 0.6;
    for (const t of a.at ?? []) {
      if (!inView(st, t.x, t.y, RADIUS * 2)) continue;
      const rx = RADIUS * (0.46 + 0.04 * beat), ry = rx * FLATTEN, cy = t.y + RADIUS * 0.02, teeth = 22;
      const ring = () => { ctx.beginPath(); for (let i = 0; i <= teeth * 2; i++) { const ang = (i * Math.PI) / teeth, k = i % 2 ? 1 : 0.84; const x = t.x + Math.cos(ang) * rx * k, y = cy + Math.sin(ang) * ry * k; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); };
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(20,14,6,.8)'; ctx.lineWidth = 5 * st.px; ring(); ctx.stroke();
      ctx.globalAlpha = 0.7 + 0.3 * beat;
      ctx.strokeStyle = FACTION_COLORS[t.faction] ?? '#d8d2c0'; ctx.lineWidth = 2.6 * st.px; ring(); ctx.stroke();
      ctx.restore();
    }
    drawn?.push({ id: a.id, part: 'threat', hosts: (a.at ?? []).length, troops: a.troops });
    n++;
  }
  for (const a of cast) {
    if (a.kind !== 'forming') continue;
    const tok = (tokens ?? []).find(t => (t.hosts ?? []).includes(a.id.slice('forming:'.length)));
    if (!tok || !inView(st, tok.x, tok.y, RADIUS * 2)) continue;
    const k = st.px, rx = (tok.size ?? RADIUS * 0.66) * 0.62, ry = rx * FLATTEN, cx = tok.x, cy = tok.y + RADIUS * 0.02;
    ctx.save();
    ctx.lineCap = 'round';
    // the whole turn: a faint dashed track; the part of it gone: gold
    ctx.strokeStyle = 'rgba(243,213,138,.34)'; ctx.lineWidth = 2.2 * k; ctx.setLineDash?.([4 * k, 4 * k]);
    ctx.beginPath(); ctx.ellipse?.(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash?.([]);
    if (a.share > 0.005) {
      ctx.strokeStyle = 'rgba(14,22,20,.55)'; ctx.lineWidth = 5 * k;
      ctx.beginPath(); ctx.ellipse?.(cx, cy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.share); ctx.stroke();
      ctx.strokeStyle = '#f3d58a'; ctx.lineWidth = 2.8 * k;
      ctx.beginPath(); ctx.ellipse?.(cx, cy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.share); ctx.stroke();
    }
    ctx.restore();
    drawn?.push({ id: a.id, part: 'ring', share: a.share });
    n++;
  }
  // the viewer's own host that has arrived and is open: round it the ring of its wait, in the viewer's own gold.
  // It fills from the start of the turn it arrived in to the earliest moment the clashes of that turn can be
  // decided (living/facts.mjs `waitShare`: the turn's end, the season's reveal window, the draw's margin — with a
  // window of one turn, a minute into the turn after next); whole, it beats slowly until the pipeline says they are
  // (nothing here says that anyone fights: a fight is told by its own record, when it comes).
  // The whole ring lies here, on the ground, under all the map paints after its land: the ink of a province's
  // border, what stands on the land — on the host's own tile as on the tiles about it —, the host's own figure, its
  // troop flag from farther out, the map's words (living/rings.mjs)
  for (const a of cast) {
    if (a.kind !== 'pending') continue;
    const ring = waitRingOf(a, tokens);
    if (!ring || !inView(st, ring.x, ring.y, RADIUS * 2)) continue;
    strokeWait(ctx, ring, st.px, waitBeat(ring, st));
    drawn?.push({ id: a.id, part: 'wait', share: ring.share, stage: a.stage, rx: ring.rx / st.px });
    n++;
  }
  // a caravan's road: the way it has come in ink, the way ahead dashed in its owner's colour, a tick where it stands
  // at the start of each turn, its end ringed
  for (const a of cast) {
    if (a.kind !== 'cart' || !(a.hexes?.length > 1)) continue;
    const pts = cartRoute(a, st.tiles);
    if (!pts.some(p => inView(st, p.x, p.y, RADIUS * 3))) continue;
    const k = st.px, colour = a.own ? YOURS.gold : FACTION_COLORS[a.faction] ?? '#9a9a9a';
    const at = pointOn(pts, a), line = (from, to, head = null, tail = null) => {
      ctx.beginPath();
      if (head) ctx.moveTo(head.x, head.y); else ctx.moveTo(pts[from].x, pts[from].y);
      for (let i = head ? from : from + 1; i <= to; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (tail) ctx.lineTo(tail.x, tail.y);
      ctx.stroke();
    };
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // behind it: where it has been
    ctx.strokeStyle = 'rgba(20,14,6,.42)'; ctx.lineWidth = 2.4 * k; ctx.setLineDash?.([]);
    line(0, Math.min(a.k, pts.length - 1), null, at);
    // ahead of it: where it goes
    ctx.strokeStyle = 'rgba(20,14,6,.3)'; ctx.lineWidth = 4.4 * k;
    line(Math.min(a.k + 1, pts.length - 1), pts.length - 1, at);
    ctx.strokeStyle = colour; ctx.lineWidth = 2.1 * k; ctx.setLineDash?.([7 * k, 6 * k]);
    line(Math.min(a.k + 1, pts.length - 1), pts.length - 1, at);
    ctx.setLineDash?.([]);
    // (the road's end is a small filled point: a ring there read as the ring of a host that was no longer in it —
    // the third critique round)
    const end = pts[pts.length - 1];
    ctx.fillStyle = 'rgba(20,14,6,.7)'; ctx.beginPath(); ctx.arc(end.x, end.y, 4.4 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(end.x, end.y, 2.8 * k, 0, Math.PI * 2); ctx.fill();
    // the turns: a small bar across the road where the cart stands as each turn begins
    for (const m of a.marks ?? []) {
      const p = pointOn(pts, m), i = Math.min(m.k, pts.length - 2), sx = pts[i + 1].x - pts[i].x, sy = pts[i + 1].y - pts[i].y, len = Math.hypot(sx, sy) || 1;
      const nx = -sy / len, ny = sx / len;   // across the step it is on
      ctx.strokeStyle = 'rgba(14,22,20,.8)'; ctx.lineWidth = 3.6 * k;
      ctx.beginPath(); ctx.moveTo(p.x - nx * 6 * k, p.y - ny * 6 * k); ctx.lineTo(p.x + nx * 6 * k, p.y + ny * 6 * k); ctx.stroke();
      ctx.strokeStyle = '#f4efe0'; ctx.lineWidth = 1.6 * k;
      ctx.beginPath(); ctx.moveTo(p.x - nx * 5 * k, p.y - ny * 5 * k); ctx.lineTo(p.x + nx * 5 * k, p.y + ny * 5 * k); ctx.stroke();
    }
    ctx.restore();
    drawn?.push({ id: a.id, part: 'road', steps: a.hexes.length - 1, turns: (a.marks ?? []).length });
    n++;
  }
  return n;
}

/** The name of what a build actor is building, in the page's language ('' for what has no name of its own here). */
export const buildName = a => BUILDINGS[buildItemOf(a.item)?.resource] ?? '';
/** What the lines' words are made with: the page's own translator and its numbers (living/words.mjs takes them, and reads no module of the page itself). */
const SAY = Object.freeze({ L, num: fmtNum });
/**
 * Whose host an actor is, by its nation's name — null for a record that names no nation: the lines then say it as
 * a host of no known nation (living/words.mjs hostHead) —, and how many troops set out (the record's public mass; 0
 * where it says none).
 */
const whoOf = a => (isNation(a.faction) ? factionName(a.faction) : null), massOf = a => troopsOf(a.troops ?? 0);
/**
 * A seal's line (living/words.mjs). On the road: whose host, how many, the turn it arrives in, and that its
 * destination is sealed. Its turn come (`due`): it has arrived, and waits to be opened; still no word of where.
 * (Until 2026-11-22 these were the page's own sentence for a host on the road, people/activity.mjs, and one made
 * like it: half as long again — the independent review of 2026-11-21, its fourth point.)
 */
export function sealText(a) {
  return a.due ? dueLine(SAY, { who: whoOf(a), n: massOf(a) }) : roadLine(SAY, { who: whoOf(a), n: massOf(a), turn: Number.isInteger(a.arriveBell) ? a.arriveBell : null });
}
/**
 * The line of another nation's host that has arrived and waits: whose it is, how many set out, that it has arrived,
 * and — until that turn has come — the earliest turn its arrival turn's clashes can be decided in. `bell`: the turn now.
 */
export function landedText(a, bell = null) {
  return landedLine(SAY, { who: whoOf(a), n: massOf(a), earliest: a.earliest, bell });
}
/**
 * The line of the viewer's own host that has arrived, is open and waits: the stage its arrival turn's pipeline is
 * at and — until the draw is at hand — the earliest turn its clashes can be decided in (living/words.mjs waitLine).
 * (A first line said 「決着はターン 47 の終わり」: the rules take the turn's seals for a whole reveal window after the
 * turn has ended, and decide a minute into turn 49 — it promised the outcome a turn too soon. Seen on the sample
 * world, 2026-11-21.) `bell`: the turn now — the earliest turn is not said once it has come. Where the page does
 * not hold the season's figures: only that it is not in this turn.
 */
export function pendingText(a, bell = null) {
  return waitLine(SAY, { stage: a.stage, earliest: a.earliest, bell });
}
/**
 * A caravan's line: what it carries most of, and the turn it arrives (every part is a sentence the page already
 * says). `named`: with the word for what it is before them (said from close; from the default view the cart itself
 * says that, and the line is shorter by it). A cart with nothing to say of its load or its arrival is always named.
 */
export function cartText(a, { named = true } = {}) {
  let best = -1;
  (a.cargo ?? []).forEach((n, i) => { if (n > 0 && (best < 0 || n > a.cargo[best])) best = i; });
  const load = best >= 0 ? `${RESOURCES[RESOURCE_ORDER[best]] ?? ''} ${fmtNum(a.cargo[best])}`.trim() : '';
  const arrive = Number.isInteger(a.arriveBell) ? L`ターン ${fmtNum(a.arriveBell)} に到着` : '';
  // (where it goes: a village by its name — the page's own name for that place —, a storehouse as one)
  const dest = a.to?.kind === 'village' ? (Number.isInteger(a.to.site) ? villageName({ p: a.to.p, q: a.to.q, site: a.to.site }) : L`村`) : a.to?.kind === 'vault' ? S1_WORDS.vault() : '';
  const what = load && dest ? `${load} → ${dest}` : load || (dest ? `→ ${dest}` : '');
  return [named || (!what && !arrive) ? S1_WORDS.caravan() : '', what, arrive].filter(Boolean).join(' · ');
}
/** The colour of a threat at the gates: its rings on the ground and its tag's edge. */
export const THREAT_COLOUR = '#e24a34';
/**
 * A building's line: its name and the turn it is done in ("農場 · ターン 44 に完成"); in that turn itself, the time
 * left to the second. `bell`: the turn now. A march's tag speaks in turns: so does this.
 */
export function buildText(a, bell) {
  const name = buildName(a);
  if (Number.isInteger(a.doneBell) && Number.isInteger(bell) && a.doneBell > bell && name) return L`${name} · ターン ${fmtNum(a.doneBell)} に完成`;
  const left = span(a.left);
  return name ? `${name} ${left}` : left;
}
/** The line of an item that waits its turn in the queue: what it is and its place in the line ("次：石切り場"). */
export function queuedText(a) {
  const name = buildName(a);
  if (!name) return '';
  return a.order > 1 ? L`${fmtNum(a.order + 1)} 番目：${name}` : L`次：${name}`;
}
/** A workshop's line: what it makes an hour at full speed; short of an input, which and how fast it still runs; cold, why. */
export function workshopText(a) {
  const name = BUILDINGS.Horses ?? '', inputs = (a.lacking ?? []).map(r => RESOURCES[r] ?? r);
  const what = inputs.length > 1 ? L`${inputs[0]}と${inputs[1]}` : inputs[0] ?? '';
  const say = a.state === 'full' || !what ? L`${RESOURCES.Horses ?? ''} +${fmtNum((a.perHour ?? 0) / 1000, { maximumFractionDigits: 1 })}/時`
    : a.state === 'short' ? L`${what}不足で速さ ${fmtNum(Math.round((a.bps ?? 0) / 100))}%` : L`${what}がなく停止中`;
  return [name, say].filter(Boolean).join(' · ');
}
/** At most this many seals are told in words in one picture (the nearest to its middle): the rest keep their mark. */
export const SEAL_TAGS = 3;
/** Where the line of a second seal of one place is asked when there is no room over its own seal: this far under the middle of the tile it left (hex radii). */
export const SEAL_TAG_UNDER = 0.6;
/** How far from there that line may stand, screen px (it is tied to its seal by its thin line). */
export const SEAL_TAG_REACH = 72;
/**
 * How far the line of the viewer's own host that waits may stand from the place it is asked, screen px: under the
 * host hardly at all (`under`: that place is the line's own only while it is free as it is), beside the host as far
 * as a line that yields may (`beside`: living/index.mjs YIELD_REACH).
 */
export const WAIT_TAG = Object.freeze({ under: 8, beside: 34 });
/**
 * From this many screen px of hex radius the lesser lines are said too (the item that is next in the queue, a workshop
 * at full speed, the smaller kinds of the reserve, the word for a caravan): about twice the zoom the page opens at.
 * (It was 66: at one step in from the opening view ten lines stood round a village some sixty px wide, and the board
 * read as a table — the third critique round.)
 */
export const DETAIL_R = 88;

/**
 * Where the cast's figures stand, as boxes on the armed label canvas `g` (world px, each with the ground point it
 * stands on: `{ax, ay, x, y, w, h}`): what a tag keeps clear of (the label pass's `block`), so that no line is laid
 * over the figure it names.
 */
export function figureBoxes(cast, { tiles = [], zoom = 1, g = null, tokens = [] } = {}) {
  const out = [];
  if (RADIUS * zoom < PEOPLE_MIN_R) return out;
  let slots = null;
  const box = (x, y, h, w = h * 0.6) => { const k = rowScale(g, x, y); out.push({ ax: x, ay: y, x: x - (w * k) / 2, y: y - h * k, w: w * k, h: h * k }); };
  for (const a of cast) {
    if (a.kind === 'reserve') for (const s of reserveSpots(tiles, a, zoom, tokens) ?? []) box(s.x, s.y, s.h);
    else if (a.kind === 'build' && a.worker) { const at = workerSpot(tiles, a, zoom); if (at) box(at.x, at.y, at.h); }
    else if (a.kind === 'cart' && a.hexes?.length > 1) { const p = pointOn(cartRoute(a, tiles), a); box(p.x, p.y, RADIUS * 0.56, RADIUS * 1.3); }
    // (the warning sign beside a host that threatens: no line is laid over the sign that says "look here")
    else if (a.kind === 'threat') for (const t of a.at ?? []) box(t.x + RADIUS * THREAT_SIGN.dx, t.y + RADIUS * (THREAT_SIGN.r - THREAT_SIGN.dy), RADIUS * THREAT_SIGN.r * 2, RADIUS * THREAT_SIGN.r * 2);
    // (a seal, with the ring round it: its own line stands over it, and no other line on it)
    else if (a.kind === 'seal') { const s = sealSpot(a, 1 / zoom, (slots ??= sealSlots(cast)).get(a.id)); if (s) { const r = s.r * (s.due ? SEAL.ring : 1.15); out.push({ ax: s.tile.x, ay: s.tile.y, x: s.x - r, y: s.y - r, w: 2 * r, h: 2 * r }); } }
    else if (a.kind === 'landed') { const s = landedSpot(a, 1 / zoom, cast, tokens); if (s) { const r = s.r * LANDED.ring; out.push({ ax: s.tile.x, ay: s.tile.y, x: s.x - r, y: s.y - r, w: 2 * r, h: 2 * r }); } }
  }
  // (the players' characters, the map's own figures: no line is laid over the player, from its toes to its head and
  // as wide as what it stands on)
  for (const t of tokens) {
    if (!t?.character || t.character.taken || !(t.alpha ?? 1)) continue;
    const b = characterBody(t.character.share ?? 1);
    box(t.x, t.y + b.down * RADIUS, (b.up + b.down) * RADIUS, 2 * b.half * RADIUS * 1.15);
  }
  return out;
}

/**
 * The tags of the cast at `zoom`: `[{id, x, y, text, anchor, gap, place}]`, world px. `g` is the armed label canvas (the
 * row's scale under the tilt is asked of it); `centre` the world point in the middle of the picture.
 *   build     the building's name and the turn it is done in, over the scaffold's ring; an item that waits, its
 *             name and its place in the line, over its staked plot
 *   workshop  what the viewer's own forge makes an hour, or what it is short of and how fast it still runs
 *   reserve   「控え N」 under each figure of the viewer's own village's reserve: the troops trained and not in a host
 *   seal      where another nation's host left: its size and arrival turn, and that its destination is sealed
 * Said from a hex radius of PEOPLE_FULL_R screen px; from PEOPLE_MIN_R, where the cast's figures are drawn, the one line
 * said short of that is the reserve's where no figure of it stands (938): it says the reserve where nothing else would.
 */
export function tagsOf(cast, { tiles = [], zoom = 1, g = null, centre = null, tokens = [], bell = null, standAt = () => null } = {}) {
  const out = [];
  // (a point of a picture that stands upright on (ax, ay) is, on the ground plane, where `standing` puts it: a tag
  // that names something IN a village's picture is hung there)
  const stood = (ax, ay, x, y) => { const m = standAt(ax, ay); return m ? { x: x + m.sh * (y - ay), y: ay + m.vs * (y - ay) } : { x, y }; };
  if (RADIUS * zoom < PEOPLE_MIN_R) return out;
  // (`full`: from PEOPLE_FULL_R every line is said. Short of it the figures are drawn and say what they are, and the
  // lines are not — but for the reserve's line alone at the gateway. Unit 5's second review: the map draws a
  // character short of PEOPLE_FULL_R where it is drawn larger than the living map's own — `?figure=1` (living/detail/
  // figure.mjs), or the living map's detail off —, and the viewer's own, at its last place over the gateway, then
  // stood the reserve's figure off from 22 px to 34: nothing of the reserve was on the board there, no figure and no
  // line)
  const full = RADIUS * zoom >= PEOPLE_FULL_R;
  // (the lines that are not needed to read the board at a glance are said from this close: an item that waits, a
  // workshop at full speed — its fire and its smoke say that much from any distance)
  const close = RADIUS * zoom >= DETAIL_R;
  const seals = [];
  let slots = null;
  for (const a of cast) {
    if (!full && a.kind !== 'reserve') continue;
    if (a.kind === 'build') {
      // (of the items that wait, only the next one is named, and only from close: 「3 番目：…」 stood between the
      // reserve's figures and their counts and read as theirs — the third critique round; the queue is the village
      // panel's to list)
      if (a.queued && (!close || a.order > 1)) continue;
      const at = workerSpot(tiles, a, zoom);
      if (!at) continue;
      const text = a.queued ? queuedText(a) : buildText(a, bell);
      if (!text) continue;
      // the one being built: above the ring that floats over its scaffold (map/plates.mjs: the ring is 13 screen px
      // across its metal). One that waits: a smaller line under its staked plot, so the two do not stand on each other
      const ring = { x: at.scaffold.x, y: at.scaffold.y - at.scaffold.rise * rowScale(g, at.tile.x, at.tile.y) };
      if (a.queued) out.push({ id: a.id, x: at.scaffold.x, y: at.scaffold.y + RADIUS * 0.12 * at.scaffold.scale, text, anchor: { x: at.tile.x, y: at.tile.y }, gap: 2, place: 'below', size: 10.5, yields: true });
      else out.push({ id: a.id, x: ring.x, y: ring.y, text, anchor: { x: at.tile.x, y: at.tile.y }, gap: 17, place: 'above' });
    } else if (a.kind === 'workshop') {
      if (a.state === 'full' && !close) continue;
      const u = villageTile(tiles, a.place);
      if (!u || !u.hero) continue;
      // under the forge's foot, which is a point of the village's own upright picture
      const f = forgeAt(u), p = stood(f.cx, f.cy, f.foot.x, f.foot.y + f.U * 0.1);
      // (held back: the tag's edge is the colour of the sign over the forge's roof)
      out.push({ id: a.id, x: p.x, y: p.y, text: workshopText(a), anchor: { x: u.x, y: u.y }, gap: 3, place: 'below', ...(FORGE_WARN[a.state] ? { accent: FORGE_WARN[a.state] } : { yields: true }) });
    } else if (a.kind === 'reserve') {
      // One line for the yard, under the middle of its row of figures: what they are — 「控え」, the page's own word for
      // troops trained and not in a host (a first-time reader of the third round could not tell whether they guarded,
      // waited or were about to leave) — and how many: the whole count from the opening view (「控え 500」; a reserve
      // of one kind is named there too), each kind from close (「控え 槍兵 400・斥候 100」: living/room.mjs
      // reserveSaid). A line a figure did not work: two of them could not both stand under figures a step apart, and
      // the one left out was the one with the word in it
      // (`figures`: the kinds that stand there — fewer than three where the yard has room for fewer (938: reserveSpots)
      // —: from close the line names those, and says the others as one number. Where none stands — a player's
      // character over the gateway: the four tiles round the village's front closed to it, it stands at its last
      // place, the foot of the gate road — the line stands alone at the gateway, and says there what it says from the
      // opening view, from close too: the whole count, or a reserve of one kind by name — no kind named as if it stood
      // there. Unit 5's review: until then such a village's reserve was not on the board at all, where unit 4 had
      // stood it on whatever lay at the left. Alone, it is said from as far out as the figures are drawn: `full`)
      const spots = reserveSpots(tiles, a, zoom, tokens) ?? [], home = spots.length ? null : villageTile(tiles, a.place), lone = home ? gatewayOf(home) : null;
      if (!spots.length && !lone) continue;
      if (!full && !lone) continue;
      const said = reserveSaid(a.units, lone ? {} : { close, figures: spots.length });
      if (!said) continue;
      const what = said.kinds.length ? [...said.kinds.map(k => unitCount(UNIT_ORDER[k.unit], k.n)), ...(said.rest > 0 ? [L`ほか ${fmtNum(said.rest)}`] : [])].join(L`・`) : fmtNum(said.total);
      const x = lone ? lone.x : (spots[0].x + spots[spots.length - 1].x) / 2, y = lone ? lone.y : spots[0].y;
      // (from close it is never left out: the figures of the nearest view have their line)
      out.push({ id: a.id, x, y: y + RADIUS * 0.05, text: L`控え ${what}`, anchor: { x, y }, gap: 2, place: 'below', size: 10.5, ...(close ? {} : { yields: true }) });
    } else if (a.kind === 'march' && a.own) {
      // Who marches and how many, over the column and above the map's own line for it (「ターン 61 に到着 · あなたにだけ
      // 見えます」: map/fmap.mjs) — the two are read as one, 「槍兵 300」 over 「ターン 61 に到着 …」. A first-time reader
      // of the third round asked what it was that arrived; the reviewer, who had set out. For as long as the march
      // is on the road, not for a moment: a caption that played once as the march left lay on the map's own line and
      // said the arrival turn a second time. It yields, but from farther than the others (`reach`: as far as the map
      // lets any label go): by a village the ground round the column is taken, and the line then stands a little
      // away, tied to the column by its thin line; with no place even there it is left out
      const at = marchPoint(a), name = Number.isInteger(a.unit) ? UNIT_ORDER[a.unit] : null;
      if (!at || !name) continue;
      const who = a.troops > 0 ? unitCount(name, a.troops) : UNITS[name] ?? '';
      if (who) out.push({ id: a.id, x: at.x, y: at.y - marcherTop(zoom, !!a.lead) * 1.1, text: who, anchor: { x: at.x, y: at.y }, gap: MARCH_TAG_OVER, place: 'above', yields: true, reach: MARCH_TAG_REACH });
    } else if (a.kind === 'await' && a.own) {
      // Arrived and still sealed: who it is stays said where it was said on the road — over the column's marker at
      // the end of its ribbon, above the map's own line, which now reads 「到着 · 開封を待っています（あなたにだけ見えます）」.
      // (The line went with the march's actor at the turn's change, and the ribbon stood nameless until it opened)
      const at = marchPoint({ hexes: a.hexes, share: 1 }), name = Number.isInteger(a.unit) ? UNIT_ORDER[a.unit] : null;
      if (!at || !name) continue;
      const who = a.troops > 0 ? unitCount(name, a.troops) : UNITS[name] ?? '';
      if (who) out.push({ id: a.id, x: at.x, y: at.y - marcherTop(zoom, !!a.lead) * 1.1, text: who, anchor: { x: at.x, y: at.y }, gap: MARCH_TAG_OVER, place: 'above', yields: true, reach: MARCH_TAG_REACH });
    } else if (a.kind === 'pending') {
      // Open, and waiting for its turn to be decided: under the host, below the ring of its wait. With that place
      // taken — a building's line, a village's plate: the first photographs had it lying on 「農場 · ターン 55 に完成」
      // — beside the host, on the side that is free. It is never left out: it says when the host's fate is decided
      // (the places it is asked are the ones it had before the ring was made wider, 2026-11-22 — under the host by
      // 0.3 of a hex radius, beside it by half of one —, and farther only where the ring itself reaches farther: a
      // first seat a few px lower stood free right under the next village's name plate, where the line read as that
      // village's — seen on the sample world the same day)
      // (and under the host it stands only where that place itself is free — `WAIT_TAG.under` —: the line is shorter
      // than it was, and a shorter plate found room there a hand's breadth away, tied to the host by its thin line,
      // right under the next village's name plate; beside the host it may stand as far off as any line that yields)
      const ring = waitRingOf(a, tokens), text = pendingText(a, bell);
      if (ring && text) {
        const under = Math.max(ring.y + RADIUS * 0.3, ring.cy + ring.ry), beside = Math.max(RADIUS * 0.5, ring.rx + 5 / zoom);
        out.push({ id: a.id, x: ring.x, y: under, text, anchor: { x: ring.x, y: ring.y }, gap: 2, place: 'below', size: 10.5, reach: WAIT_TAG.under,
          alts: [{ x: ring.x + beside, y: ring.y - RADIUS * 0.06, side: 1, reach: WAIT_TAG.beside }, { x: ring.x - beside, y: ring.y - RADIUS * 0.06, side: -1, reach: WAIT_TAG.beside }] });
      }
    } else if (a.kind === 'landed') {
      // Over its opened seal; under it when the place above is taken. Where the seal lies beside something on the
      // tile's middle — a host, the viewer's own march — the line stands beside it too, on the outer side: over the
      // middle of that tile the map says its own line of the viewer's march (「ターン 47 に到着 · あなたにだけ見えます」),
      // which the cast's lines are not placed against, and the first photographs had this one lying on it.
      // Never left out: it is a host on the board
      const s = landedSpot(a, 1 / zoom, cast, tokens), text = landedText(a, bell);
      if (!s || !text) continue;
      const over = { x: s.x, y: s.y - s.r * LANDED.ring, place: 'above', gap: 5 }, under = { x: s.x, y: s.y + s.r * LANDED.ring, place: 'below', gap: 5 };
      const beside = { x: s.x + s.r * LANDED.ring + 6 / zoom, y: s.y, side: 1 }, seats = s.aside ? [beside, over, under] : [over, under];
      out.push({ id: a.id, ...seats[0], alts: seats.slice(1), text, anchor: { x: s.x, y: s.y }, size: 11 });
    } else if (a.kind === 'threat') {
      const u = villageTile(tiles, a.place);
      if (!u) continue;
      // in the colour of an alarm: who stands at the gates and how many (the page's own word for it). Only a nation of
      // the six is named: fi18n.mjs factionName says "#null" of a host of none (until 2026-12-06 the line said it too:
      // the independent review)
      const g = gateOf(u), who = (a.factions ?? []).filter(isNation).map(f => factionName(f));
      const names = who.length > 1 ? L`${who[0]}と${who[1]}` : who[0] ?? '';
      const text = [L`来襲の恐れ`, `${names} ${fmtNum(a.troops)}`.trim()].filter(Boolean).join(' · ');
      // Beside the host that threatens (the largest of them), right of its warning sign: the toothed ring, the sign
      // and the line are read as one thing. Under the gate it hung over the next village's houses, below that
      // village's name plate, and read as a line about that village (the photographs after the third critique round).
      // With no room on that side: on its other side, and then under the gate as before
      // (`stay`: it does not make way while a moment plays at the village — a march setting out is the very time the
      // enemy at the gates matters: living/room.mjs)
      const by = (a.at ?? []).slice().sort((p, q) => (q.troops ?? 0) - (p.troops ?? 0))[0] ?? null;
      const under = { x: g.x, y: g.y + RADIUS * 0.62, place: 'below', gap: 2 };
      if (by) out.push({ id: a.id, x: by.x + RADIUS * THREAT_SIGN.tag, y: by.y - RADIUS * THREAT_SIGN.dy, side: 1, alts: [{ x: by.x - RADIUS * 0.5, y: by.y - RADIUS * THREAT_SIGN.dy, side: -1 }, under], text, anchor: { x: by.x, y: by.y }, accent: THREAT_COLOUR, stay: true });
      else out.push({ id: a.id, ...under, text, anchor: { x: u.x, y: u.y }, accent: THREAT_COLOUR, stay: true });
    } else if (a.kind === 'seal') {
      // (over its own seal: two seals of one place lie side by side, and each has its line)
      const s = sealSpot(a, 1 / zoom, (slots ??= sealSlots(cast)).get(a.id)), p = s ? { x: s.x, y: s.tile.y } : null;
      if (p) seals.push({ a, p, s, d: centre ? Math.hypot(s.tile.x - centre.x, s.tile.y - centre.y) : 0 });
    } else if (a.kind === 'cart' && a.hexes?.length > 1) {
      const p = pointOn(cartRoute(a, tiles), a);
      out.push({ id: a.id, x: p.x, y: p.y - RADIUS * 0.62 * rowScale(g, p.x, p.y), text: cartText(a, { named: close }), anchor: { x: p.x, y: p.y }, gap: 4, place: 'above', yields: true });
    }
  }
  // The seals' lines: of the nearest places first, and of one place's seals the one that arrives first (its turn has
  // come, or comes sooner). The line of a second seal of a place stands over its own seal where there is room for it
  // (the map's tag painter stacks it on the first's), else under the place, as far from there as `SEAL_TAG_REACH`
  // and tied to its own seal by its thin line (`from`: under a place is over the next one, and a line that floats
  // there reads as that one's) — and with no room there either it is left out for as long as that lasts, never laid
  // on the first's: among the plates of a city and its neighbours the two lines lay on each other and only the upper
  // one could be read (seen on the S1 sample world, 2026-11-21). The seal itself lies there all the same.
  // (Known, not mended: for the seconds in which the map has the place's own plate put away, the first line stands
  // under the place too, and the second's thin line then crosses it. Two other ways were tried the same day: the
  // second line left out whenever its own place is taken — it was out for most of the time two seals lay there —,
  // and the second right under the first — the seals themselves lie under the first line, so there was never room)
  const said = new Set();
  for (const { a, p, s } of seals.sort((x, y) => x.d - y.d || x.a.arriveBell - y.a.arriveBell || (String(x.a.id) < String(y.a.id) ? -1 : 1)).slice(0, SEAL_TAGS)) {
    const k = `${a.place.p},${a.place.q},${a.place.tile}`, second = said.has(k);
    said.add(k);
    out.push({ id: a.id, x: p.x, y: p.y - RADIUS * 0.95 * rowScale(g, p.x, p.y), text: sealText(a), anchor: p, gap: 4, place: 'above',
      ...(second ? { alts: [{ x: p.x, y: p.y + RADIUS * SEAL_TAG_UNDER, place: 'below', gap: 4, reach: SEAL_TAG_REACH, from: { x: s.x, y: s.y } }], yields: true } : {}) });
  }
  // The order they are placed in: a threat first, then the lines that are never left out (a building going up, a
  // forge held back, a seal), then the ones that yield (`yields`: a line that has no place near what it names is
  // left out rather than laid over another label — 「来襲の恐れ」 stood on the next village's name plate, and a
  // reserve's count under it read as that village's: the third critique round)
  const rank = t => (t.stay ? 0 : t.yields ? 2 : 1);
  return out.map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([t]) => t);
}
