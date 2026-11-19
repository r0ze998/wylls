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
import { pathAt, smoothPath } from '../fx/draw.mjs';
import { span } from '../hud/hud.mjs';
import { YOURS } from '../map/chart.mjs';
import { marcherTop } from '../map/marcher.mjs';
import { placePoint } from '../map/opening.mjs';
import { scaffoldAt, villageName, villagePlace } from '../map/plates.mjs';
import { S1_WORDS } from '../map/s1marks.mjs';
import { loadOf, paintCartArt } from '../map/structures.mjs';
import { rowScale, standing } from '../map/tilt.mjs';
import { activityText } from '../people/activity.mjs';
import { PEOPLE_MIN_R, PEOPLE_FULL_R, zoomBoost } from '../people/crowds.mjs';
import { MINI_KINDS, paintMini } from '../people/minis.mjs';
import { characterBody } from '../people/onboard.mjs';
import { pointOn, routePoints } from './carts.mjs';
import { FORGE_WARN, forgeAt, paintForge, warnSign } from './forge.mjs';
import { gateOf } from './moments.mjs';
import { reserveSaid } from './room.mjs';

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
 * Where the reserve of the viewer's own village stands: one figure a kind of troops it holds, in a row to the left
 * of the gate road in front of the palisade — `[{unit, n, x, y, h, faction}]`, or null where the village is not
 * drawn. `tokens`: the map's own host tokens (a host of the village's that already stands there sends the row a
 * step nearer the viewer).
 */
export function reserveSpots(tiles, actor, zoom, tokens = []) {
  const u = villageTile(tiles, actor.place);
  if (!u) return null;
  const pl = villagePlace(u), g = gateOf(u), size = RADIUS * 0.66 * zoomBoost(RADIUS * zoom);
  const x0 = g.x - RADIUS * 0.44 * pl.scale;
  let y = g.y + RADIUS * 0.3 * pl.scale;
  if ((tokens ?? []).some(t => t.onVillage && Math.hypot(t.x - x0, t.y - y) < RADIUS * 0.5)) y += RADIUS * 0.4;
  const faction = actor.faction !== null && actor.faction !== undefined ? actor.faction : u.owner;
  return actor.units.slice().sort((a, b) => b.n - a.n || a.unit - b.unit).slice(0, RESERVE.kinds).map((k, i) => ({ unit: k.unit, n: k.n, x: x0 - i * RADIUS * 0.42, y, h: size * RESERVE.height, faction }));
}

/**
 * The figures of the cast, in the map's world space: `paintStanding(ctx, st, cast, {standAt, drawn})`.
 * `st` is the effects engine's painter state (`{t, zoom, tiles, mode, view, size}`); `standAt(x, y)` what the tilt asks
 * of a figure there (map.standAt), `drawn` an array that takes `{id, part, x, y}` of each figure drawn.
 * Returns how many figures were drawn.
 */
export function paintStanding(ctx, st, cast, { standAt = () => null, drawn = null, tokens = [] } = {}) {
  if (RADIUS * st.zoom < PEOPLE_MIN_R) return 0;
  const still = st.mode !== 'full';
  let n = 0;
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
  // here says they drill)
  for (const a of cast) {
    if (a.kind !== 'reserve') continue;
    for (const s of reserveSpots(st.tiles, a, st.zoom, tokens) ?? []) {
      if (!(s.faction >= 0 && s.faction < 6) || !inView(st, s.x, s.y, RADIUS * 2)) continue;
      const ok = standing(ctx, standAt(s.x, s.y), s.x, s.y, () => paintMini(ctx, s.x, s.y, s.h, MINI_KINDS[s.unit] ?? MINI_KINDS[0], { faction: s.faction, face: 1, shade: 0.75 }));
      if (ok !== false) drawn?.push({ id: a.id, part: 'reserve', unit: s.unit, n: s.n, x: s.x, y: s.y });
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
    if (!(at.faction >= 0 && at.faction < 6)) continue;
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
    standing(ctx, standAt(at.x, at.y), at.x, at.y, () => paintCartArt(ctx, at.x, at.y + rock, u, { faction: a.faction ?? 0, own: a.own, load: loadOf(a.cargo), dir: at.dir }));
    const dx = at.x - at.dir * RADIUS * 0.46, dy = at.y + RADIUS * 0.1;
    if (a.faction >= 0 && a.faction < 6) standing(ctx, standAt(dx, dy), dx, dy, () => paintMini(ctx, dx, dy, size * WORKER.height, 'settler', { faction: a.faction, face: at.dir, walking: !still, step: st.t * 1.9 + hash01(a.id), shade: 0.75 }));
    drawn?.push({ id: a.id, part: 'cart', x: at.x, y: at.y, k: a.k, f: a.f });
    n++;
  }
  return n;
}

/**
 * What lies on the ground under the cast's figures, in the map's world space (the effects engine's `ground` pass:
 * under everything that stands): the ring of a host that is forming, which fills through the turn before it stands.
 * `tokens`: the map's own host tokens of this frame (`map.art.tokens`: where the host's figure stands). Returns how
 * many marks were drawn.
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
/** A seal's line: the page's own sentence for a host on the road whose destination is sealed (people/activity.mjs). */
export const sealText = a => activityText({ kind: 'depart', faction: a.faction ?? 6, until: a.arriveBell, host: a.evidence?.host ?? null, n: a.troops }, null);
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
  const box = (x, y, h, w = h * 0.6) => { const k = rowScale(g, x, y); out.push({ ax: x, ay: y, x: x - (w * k) / 2, y: y - h * k, w: w * k, h: h * k }); };
  for (const a of cast) {
    if (a.kind === 'reserve') for (const s of reserveSpots(tiles, a, zoom, tokens) ?? []) box(s.x, s.y, s.h);
    else if (a.kind === 'build' && a.worker) { const at = workerSpot(tiles, a, zoom); if (at) box(at.x, at.y, at.h); }
    else if (a.kind === 'cart' && a.hexes?.length > 1) { const p = pointOn(cartRoute(a, tiles), a); box(p.x, p.y, RADIUS * 0.56, RADIUS * 1.3); }
    // (the warning sign beside a host that threatens: no line is laid over the sign that says "look here")
    else if (a.kind === 'threat') for (const t of a.at ?? []) box(t.x + RADIUS * THREAT_SIGN.dx, t.y + RADIUS * (THREAT_SIGN.r - THREAT_SIGN.dy), RADIUS * THREAT_SIGN.r * 2, RADIUS * THREAT_SIGN.r * 2);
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
 */
export function tagsOf(cast, { tiles = [], zoom = 1, g = null, centre = null, tokens = [], bell = null, standAt = () => null } = {}) {
  const out = [];
  // (a point of a picture that stands upright on (ax, ay) is, on the ground plane, where `standing` puts it: a tag
  // that names something IN a village's picture is hung there)
  const stood = (ax, ay, x, y) => { const m = standAt(ax, ay); return m ? { x: x + m.sh * (y - ay), y: ay + m.vs * (y - ay) } : { x, y }; };
  if (RADIUS * zoom < PEOPLE_FULL_R) return out;
  // (the lines that are not needed to read the board at a glance are said from this close: an item that waits, a
  // workshop at full speed — its fire and its smoke say that much from any distance)
  const close = RADIUS * zoom >= DETAIL_R;
  const seals = [];
  for (const a of cast) {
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
      const spots = reserveSpots(tiles, a, zoom, tokens) ?? [], said = reserveSaid(a.units, { close, figures: RESERVE.kinds });
      if (!spots.length || !said) continue;
      const what = said.kinds.length ? [...said.kinds.map(k => unitCount(UNIT_ORDER[k.unit], k.n)), ...(said.rest > 0 ? [L`ほか ${fmtNum(said.rest)}`] : [])].join(L`・`) : fmtNum(said.total);
      const x = (spots[0].x + spots[spots.length - 1].x) / 2, y = spots[0].y;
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
    } else if (a.kind === 'threat') {
      const u = villageTile(tiles, a.place);
      if (!u) continue;
      // in the colour of an alarm: who stands at the gates and how many (the page's own word for it)
      const g = gateOf(u), who = (a.factions ?? []).map(f => factionName(f)).filter(Boolean);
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
      const p = placePoint(a.place);
      if (p) seals.push({ a, p, d: centre ? Math.hypot(p.x - centre.x, p.y - centre.y) : 0 });
    } else if (a.kind === 'cart' && a.hexes?.length > 1) {
      const p = pointOn(cartRoute(a, tiles), a);
      out.push({ id: a.id, x: p.x, y: p.y - RADIUS * 0.62 * rowScale(g, p.x, p.y), text: cartText(a, { named: close }), anchor: { x: p.x, y: p.y }, gap: 4, place: 'above', yields: true });
    }
  }
  for (const { a, p } of seals.sort((x, y) => x.d - y.d).slice(0, SEAL_TAGS)) {
    out.push({ id: a.id, x: p.x, y: p.y - RADIUS * 0.95 * rowScale(g, p.x, p.y), text: sealText(a), anchor: p, gap: 4, place: 'above' });
  }
  // The order they are placed in: a threat first, then the lines that are never left out (a building going up, a
  // forge held back, a seal), then the ones that yield (`yields`: a line that has no place near what it names is
  // left out rather than laid over another label — 「来襲の恐れ」 stood on the next village's name plate, and a
  // reserve's count under it read as that village's: the third critique round)
  const rank = t => (t.stay ? 0 : t.yields ? 2 : 1);
  return out.map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([t]) => t);
}
