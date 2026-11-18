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
import { FLATTEN, RADIUS } from '../../map.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { BUILDINGS } from '../fi18n.mjs';
import { buildItemOf } from '../fland.mjs';
import { span } from '../hud/hud.mjs';
import { placePoint } from '../map/opening.mjs';
import { scaffoldAt, villagePlace } from '../map/plates.mjs';
import { rowScale, standing } from '../map/tilt.mjs';
import { activityText } from '../people/activity.mjs';
import { PEOPLE_MIN_R, PEOPLE_FULL_R, zoomBoost } from '../people/crowds.mjs';
import { paintMini } from '../people/minis.mjs';

/** A worker stands this far to the right of its scaffold and this far in front of it (shares of the scaffold's size), and is this tall (shares of a host's token). */
export const WORKER = Object.freeze({ dx: 0.6, dy: 0.14, height: 0.62, beat: 1.15 });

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
  return { x: sc.x + s * WORKER.dx, y: sc.y + s * WORKER.dy, h: size * WORKER.height, scaffold: sc, tile: u, faction: actor.own && actor.faction !== null && actor.faction !== undefined ? actor.faction : u.owner };
}

/**
 * The figures of the cast, in the map's world space: `paintStanding(ctx, st, cast, {standAt, drawn})`.
 * `st` is the effects engine's painter state (`{t, zoom, tiles, mode, view, size}`); `standAt(x, y)` what the tilt asks
 * of a figure there (map.standAt), `drawn` an array that takes `{id, part, x, y}` of each figure drawn.
 * Returns how many figures were drawn.
 */
export function paintStanding(ctx, st, cast, { standAt = () => null, drawn = null } = {}) {
  if (RADIUS * st.zoom < PEOPLE_MIN_R) return 0;
  const still = st.mode !== 'full';
  let n = 0;
  for (const a of cast) {
    if (a.kind !== 'build' || !a.worker) continue;
    const at = workerSpot(st.tiles, a, st.zoom);
    if (!at || !inView(st, at.x, at.y, RADIUS * 2)) continue;
    if (!(at.faction >= 0 && at.faction < 6)) continue;
    // the worker's own unhurried beat: a step in place, turned to the work
    const step = still ? 0 : st.t * WORKER.beat + hash01(a.id);
    const ok = standing(ctx, standAt(at.x, at.y), at.x, at.y, () => paintMini(ctx, at.x, at.y, at.h, 'settler', { faction: at.faction, face: -1, walking: !still, step, shade: 0.75 }));
    if (ok === false) continue;   // its sheet is on the way: the map draws again when it is here
    drawn?.push({ id: a.id, part: 'worker', x: at.x, y: at.y });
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
  return n;
}

/** The name of what a build actor is building, in the page's language ('' for what has no name of its own here). */
export const buildName = a => BUILDINGS[buildItemOf(a.item)?.resource] ?? '';
/** A seal's line: the page's own sentence for a host on the road whose destination is sealed (people/activity.mjs). */
export const sealText = a => activityText({ kind: 'depart', faction: a.faction ?? 6, until: a.arriveBell, host: a.evidence?.host ?? null, n: a.troops }, null);
/** At most this many seals are told in words in one picture (the nearest to its middle): the rest keep their mark. */
export const SEAL_TAGS = 3;

/**
 * The tags of the cast at `zoom`: `[{id, x, y, text, anchor, gap, place}]`, world px. `g` is the armed label canvas (the
 * row's scale under the tilt is asked of it); `centre` the world point in the middle of the picture.
 *   build     the building's name and the time left, over the scaffold's ring (a queued item has its ring only)
 *   reserve   「控え N」 under the viewer's own village: the troops trained and not in a host
 *   seal      where another nation's host left: its size and arrival turn, and that its destination is sealed
 */
export function tagsOf(cast, { tiles = [], zoom = 1, g = null, centre = null } = {}) {
  const out = [];
  if (RADIUS * zoom < PEOPLE_FULL_R) return out;
  const seals = [];
  for (const a of cast) {
    if (a.kind === 'build' && !a.queued) {
      const at = workerSpot(tiles, a, zoom);
      if (!at) continue;
      const name = buildName(a), left = span(a.left);
      // above the ring that floats over the scaffold (map/plates.mjs: the ring is 13 screen px across its metal)
      const ring = { x: at.scaffold.x, y: at.scaffold.y - at.scaffold.rise * rowScale(g, at.tile.x, at.tile.y) };
      out.push({ id: a.id, x: ring.x, y: ring.y, text: name ? `${name} ${left}` : left, anchor: { x: at.tile.x, y: at.tile.y }, gap: 17, place: 'above' });
    } else if (a.kind === 'reserve') {
      const u = villageTile(tiles, a.place);
      if (!u) continue;
      const pl = villagePlace(u);
      // left of the gate road, under the palisade (the hosts stand to the right of it first: map/plates.mjs HERO.hosts)
      out.push({ id: a.id, x: u.x + pl.x - RADIUS * 0.62 * pl.scale, y: u.y + pl.y + RADIUS * 0.5 * pl.scale, text: L`控え ${fmtNum(a.total)}`, anchor: { x: u.x, y: u.y }, gap: 2, place: 'below' });
    } else if (a.kind === 'seal') {
      const p = placePoint(a.place);
      if (p) seals.push({ a, p, d: centre ? Math.hypot(p.x - centre.x, p.y - centre.y) : 0 });
    }
  }
  for (const { a, p } of seals.sort((x, y) => x.d - y.d).slice(0, SEAL_TAGS)) {
    out.push({ id: a.id, x: p.x, y: p.y - RADIUS * 0.95 * rowScale(g, p.x, p.y), text: sealText(a), anchor: p, gap: 4, place: 'above' });
  }
  return out;
}
