// path-effects / EXPLORATION (owner r0ze 2026-12-07 23:41 「それぞれさらに演出などほしいね」「タイルのデザインも含めて」,
// inbox 2026-12-07-2342 / 2345): more presentation for the walletless demo's exploration win path. VISUAL ONLY: nothing
// here writes to the world, the page's state or the save; it reads the world's exploration log, the goal record and the
// map's survey, and plays effects on the page's own effects engine (permutation-server/web/frontier/fx), which already
// obeys the player's "Effects: full / reduced / off" and the system's prefers-reduced-motion (fx/motion.mjs):
//   full     everything below
//   reduced  no travel, particles or shake; rings and rims fade in and out over 200 ms (fx REDUCED_FADE)
//   off      only the information effects (banner, tag) — the words of what happened, plainly
// Sound: none of its own (the fx engine's synthesised sounds stay behind the page's mute, muted by default).
//
// What it adds (design + research: docs/frontier/WYL16-PATH-EXPLORATION.md):
//   1. the fog lifting   when land comes out of the chart (the bus's `reveal`, map/survey.mjs reveals), the edge of the
//                        new sight sheds parchment mist outward (the clouds part), then
//   2. explored tiles    every newly revealed tile catches a wave of light that crosses the new patch, keeps a warm survey
//                        rim, and settles to the plain map within ~3.5 s ("shimmer, then settle")
//   3. the marker tile   the unexplored marker is a STANDARD: the same cairn, pole and pennant (goalmarker.mjs mirrors
//                        them) plus a compass-star emblem, a finial, a dashed sky-blue survey ring on the ground of its
//                        tile ("not yet explored") and, while held, the hold drawn as an arc round the ring
//                        (markerStandardSvg — goalhud.mjs markerSvg draws it)
//   4. holding counter   each turn the player holds it: a small ring pulse at the marker; at half the hold and in the
//                        last turns a stronger pulse and a tag
//   5. won / lost        planted (raised: sparks in the holder's colour, ripple, a short shake for the player's own),
//                        lost (a jolt, grey shards, red ring), contested (sparks), founded (a banner, light, coins)
// Cheap by design: effects are a handful of fx entries with closed-form motion; the particle pool is the engine's own;
// the per-frame draw allocates nothing (precomputed corners, quantised colour strings).
import { fx as pageFx } from '../../../permutation-server/web/frontier/fx/engine.mjs';
import { on as busOn } from '../../../permutation-server/web/frontier/fx/bus.mjs';
import { motion as fxMotion } from '../../../permutation-server/web/frontier/fx/motion.mjs';
import { hexPoints, project, RADIUS } from '../../../permutation-server/web/map.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { keyHex, hexKey, L3 } from '../../../permutation-server/web/frontier/map/survey.mjs';
import { NATION_FILL, NATION_DARK } from '../../../permutation-server/web/frontier/palette.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { lang } from '../../../permutation-server/web/lang.mjs';
import { mapShows } from './loadcover.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const isNation = n => Number.isInteger(n) && n >= 0 && n < 6;
const nationName = n => (isNation(n) ? CIV_NAMES[KEYS[n]] : '—');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The tuning, in one place (seconds, tiles; presentation only). */
export const EXPLORE_FX = Object.freeze({
  sky: '#7fc4e8',          // the colour of an exploration everywhere (map/actions.mjs ACTION_COLOURS.explore)
  rim: '#f0d48a',          // the survey rim of a newly explored tile (fx TONE.brassHi)
  sheen: '#fff6dc',        // the wave of light across the new patch
  settle: 3.5,             // how long a newly explored tile keeps its rim
  wave: 0.55,              // how long the wave takes to cross the new patch
  mistMax: 10,             // at most this many edge tiles shed mist per reveal
  tilesMax: 120,           // at most this many tiles shimmer per reveal (a long march's first look)
  finalTurns: 5,           // "N turns left" from here
});
/** A banner of ours waits this long (s): the turn's own banner (fx/stage.mjs, 1.6 s at the bell) is read first. */
const BANNER_AFTER_TOLL = 1.7;

/** The words (EN / JA): tags and banners only; the card's own lines stay in goalhud.mjs TEXT. */
export const EXPLORE_TEXT = {
  en: {
    plantedYou: 'Marker planted', plantedYouSub: hold => `Hold it for ${hold} turns`,
    planted: who => `${who} planted the marker`,
    lostYou: 'Marker lost', lostYouSub: (by, held) => (by ? `${by} drove you off after ${held} turns` : `Your hold ended after ${held} turns`),
    lost: who => `${who} lost the marker`,
    contest: 'The marker is contested',
    half: (held, hold) => `Halfway: ${held} / ${hold}`,
    final: left => (left === 1 ? 'One turn left' : `${left} turns left`),
    foundedYou: 'Unexplored land founded', foundedYouSub: 'Win path: Exploration',
    founded: who => `${who} founded the unexplored land`,
    marker: 'Unexplored marker',
  },
  ja: {
    plantedYou: '未踏の印を立てた', plantedYouSub: hold => `${hold}ターン守り切れば勝利`,
    planted: who => `${who}が未踏の印を立てた`,
    lostYou: '未踏の印を失った', lostYouSub: (by, held) => (by ? `${by}に${held}ターンで追い払われた` : `${held}ターンで守りが途切れた`),
    lost: who => `${who}が未踏の印を失った`,
    contest: '未踏の印で争いが起きている',
    half: (held, hold) => `折り返し：${held} / ${hold}`,
    final: left => `あと${left}ターン`,
    foundedYou: '未踏の地を開いた', foundedYouSub: '勝った道：探検',
    founded: who => `${who}が未踏の地を開いた`,
    marker: '未踏の印',
  },
};
const T = () => EXPLORE_TEXT[lang() === 'en' ? 'en' : 'ja'];

// ------------------------------------------------------------------ 3. the marker tile: the standard
/**
 * The unexplored marker as a standard (SVG, 40 × 40; its foot — the ring round the cairn's base — at the box's bottom
 * centre, as the old 24 × 26 mark's): the survey ring on the ground of its tile (dashed sky blue: not explored yet), while held the hold
 * as an arc round it in the holder's colour, the same cairn / pole / pennant paths as before (goalmarker.mjs and the
 * recs1m3 test pin them), a finial and a compass-star emblem on the pennant. `holder` null: grey pennant, no arc.
 * Pure (a string; the tests read it).
 */
export function markerStandardSvg(holder, held = 0, hold = 0) {
  const own = isNation(holder);
  const fill = own ? NATION_FILL[holder] : '#d8d2c0', dark = own ? NATION_DARK[holder] : '#5a5446';
  const k = own && hold > 0 ? Math.max(0, Math.min(1, held / hold)) : 0;
  // the ring: an ellipse rx 18 ry 5.5 round (20, 34) lying on the tile; the arc starts at its front (the bottom) and runs
  // clockwise as seen from above (sampled: a flat ring, not a rotated one)
  let arc = '';
  if (k > 0) {
    const n = Math.max(2, Math.ceil(48 * k)), pts = [];
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (i / n) * k * 2 * Math.PI; pts.push(`${(20 + 18 * Math.cos(a)).toFixed(1)} ${(34 + 5.5 * Math.sin(a)).toFixed(1)}`); }
    arc = `<path d="M${pts.join('L')}" fill="none" stroke="${fill}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" data-dg-hold="${Math.round(k * 100)}"/><path d="M${pts.join('L')}" fill="none" stroke="${dark}" stroke-width=".6" stroke-opacity=".7" stroke-linejoin="round"/>`;
  }
  // (the 24 × 26 mark sits at x 8..32, y 12..38: its foot inside the ring)
  return `<svg class="dg-standard" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">`
    + `<ellipse cx="20" cy="34" rx="18" ry="5.5" fill="rgba(127,196,232,.16)" stroke="${EXPLORE_FX.sky}" stroke-width="1.4" stroke-dasharray="3 2.4"/>${arc}`
    + `<g transform="translate(8 10)"><path d="M4 24h16l-2-5H6zM7 19h10l-1.5-4h-7zM9 15h6l-1-3h-4z" fill="#b9ae93" stroke="#4a4232" stroke-width="1.1" stroke-linejoin="round"/>`
    + `<path d="M12 12V1.5" stroke="#3a2a10" stroke-width="1.4"/><circle cx="12" cy="1.3" r="1.1" fill="#c9a24a" stroke="#5a4208" stroke-width=".5"/>`
    + `<path d="M12.7 2h8l-2.2 2.6 2.2 2.6h-8z" fill="${fill}" stroke="${dark}" stroke-width="1.1"/>`
    + `<path d="M15.6 3.1l.55 1.05 1.05.55-1.05.55-.55 1.05-.55-1.05-1.05-.55 1.05-.55z" fill="${own ? '#ffd24d' : '#7a7262'}" stroke="${own ? '#5a4208' : 'none'}" stroke-width=".3"/></g></svg>`;
}

// ------------------------------------------------------------------ 4/5. what happened at the marker: the moments
/**
 * The moments in the exploration log after entry `from` (the log is append-only: liveworld EXP.log): planted, lost,
 * contest and founded, with `own` for the player's nation (and `against` when a rival's contest or plant is on a marker
 * the player holds). The posting and the expeditions are not moments (an expedition's march is the world's own).
 * Pure. → `[{kind, nation, by?, held?, bell, own, against}]`
 */
export function exploreMoments(log, from, player) {
  const out = [];
  if (!Array.isArray(log)) return out;
  let holder = null;
  for (let i = 0; i < log.length; i++) {
    const y = log[i];
    if (i >= from && (y.kind === 'planted' || y.kind === 'lost' || y.kind === 'founded' || y.kind === 'contest')) {
      out.push({ kind: y.kind, nation: y.nation ?? null, ...(y.by !== undefined ? { by: y.by } : {}), ...(Number.isFinite(y.held) ? { held: y.held } : {}),
        bell: y.bell, own: y.nation === player, against: y.nation !== player && holder === player && player !== null });
    }
    if (y.kind === 'planted') holder = y.nation;
    else if (y.kind === 'lost') holder = null;
  }
  return out;
}

/**
 * The holding counter's beat as the player's count goes from `prev` to `held` (of `hold`): null (no change, or not the
 * player's), 'tick' (one more turn), 'half' (it reached half the hold), 'final' (one of the last `finalTurns`). Pure.
 */
export function holdBeat(prev, held, hold, mine, finalTurns = EXPLORE_FX.finalTurns) {
  if (!mine || !(hold > 0) || !Number.isFinite(held) || !Number.isFinite(prev) || held <= prev || held >= hold) return null;
  const half = Math.ceil(hold / 2);
  if (prev < half && held >= half) return 'half';
  if (hold - held <= finalTurns) return 'final';
  return 'tick';
}

/**
 * What the page plays for a moment (pure: the tests read it; `startExploreFx` hands each entry to fx.play / fx.shake).
 * `m`: an exploreMoments entry, `at`: the marker `{p, q, tile}`, `hold`: the hold. → `[{play, args} | {shake: [px, ms]}]`
 */
export function momentPlan(m, at, hold, t = T()) {
  if (!m || !at) return [];
  const pos = { p: at.p, q: at.q, tile: at.tile };
  const seed = `explore|${m.kind}|${m.bell}|${m.nation}`;
  const col = isNation(m.nation) ? NATION_FILL[m.nation] : '#d8d2c0';
  const out = [];
  if (m.kind === 'planted') {
    out.push({ play: 'ripple', args: { ...pos, color: col, radius: m.own ? 2.8 : 2, seed } });
    out.push({ play: 'burst', args: { ...pos, kind: 'spark', n: m.own ? 14 : 7, height: 0.5, power: 0.9, up: 1.1, colors: [col, '#fff6dc'], seed: `${seed}|s` } });
    if (m.own) {
      out.push({ play: 'dust', args: { ...pos, ring: true, seed: `${seed}|d` } });
      out.push({ shake: [3, 160, { seed }] });
      out.push({ play: 'banner', args: { title: t.plantedYou, sub: t.plantedYouSub(hold), tone: 'win', dur: 2.6, seed, delay: BANNER_AFTER_TOLL } });
    } else out.push({ play: 'tag', args: { ...pos, text: t.planted(nationName(m.nation)), tone: m.against ? 'ember' : 'brass', lift: 1.6, dur: 2.6, seed } });
  } else if (m.kind === 'lost') {
    out.push({ play: 'ripple', args: { ...pos, color: m.own ? '#e2553d' : col, radius: 2.2, seed } });
    out.push({ play: 'burst', args: { ...pos, kind: 'shard', n: m.own ? 12 : 6, height: 0.5, power: 0.8, colors: ['#9a9a92', col], seed: `${seed}|s` } });
    if (m.own) {
      out.push({ play: 'burst', args: { ...pos, kind: 'smoke', n: 6, power: 0.5, seed: `${seed}|m` } });
      out.push({ shake: [6, 220, { seed }] });
      out.push({ play: 'banner', args: { title: t.lostYou, sub: t.lostYouSub(isNation(m.by) ? nationName(m.by) : '', m.held ?? 0), tone: 'loss', dur: 2.6, seed, delay: BANNER_AFTER_TOLL } });
    } else out.push({ play: 'tag', args: { ...pos, text: t.lost(nationName(m.nation)), tone: 'brass', lift: 1.6, dur: 2.4, seed } });
  } else if (m.kind === 'contest') {
    out.push({ play: 'spark', args: { ...pos, color: '#e2553d', power: 0.7, seed } });
    if (m.against) out.push({ play: 'tag', args: { ...pos, text: t.contest, tone: 'ember', lift: 1.6, dur: 2.2, seed } });
  } else if (m.kind === 'founded') {
    out.push({ play: 'ripple', args: { ...pos, color: col, radius: 3.6, seed } });
    out.push({ play: 'ripple', args: { ...pos, color: '#fff6dc', radius: 2.4, delay: 0.25, seed: `${seed}|2` } });
    out.push({ play: 'burst', args: { ...pos, kind: m.own ? 'coin' : 'spark', n: m.own ? 18 : 8, height: 0.6, power: 1.1, up: 1.3, colors: [col, '#ffd24d'], seed: `${seed}|c` } });
    if (m.own) { out.push({ shake: [5, 200, { seed }] }); out.push({ play: 'banner', args: { title: t.foundedYou, sub: t.foundedYouSub, tone: 'win', dur: 3.2, seed, delay: BANNER_AFTER_TOLL } }); }
    else out.push({ play: 'tag', args: { ...pos, text: t.founded(nationName(m.nation)), tone: 'ember', lift: 1.6, dur: 3, seed } });
  }
  return out;
}

/** The holding counter's plan for a beat (as momentPlan). */
export function beatPlan(beat, at, held, hold, holder, t = T()) {
  if (!beat || !at) return [];
  const pos = { p: at.p, q: at.q, tile: at.tile }, seed = `explore|hold|${held}`;
  const col = isNation(holder) ? NATION_FILL[holder] : EXPLORE_FX.sky;
  if (beat === 'tick') return [{ play: 'ripple', args: { ...pos, color: col, radius: 1.3, seed } }];
  const out = [{ play: 'ripple', args: { ...pos, color: col, radius: 2.2, seed } }, { play: 'burst', args: { ...pos, kind: 'spark', n: 6, height: 0.6, power: 0.5, colors: [col, '#ffd24d'], seed: `${seed}|s` } }];
  const words = beat === 'half' ? t.half(held, hold) : t.final(hold - held);
  // (halfway and the first of the last turns are told as a brass banner — the marker is often off screen, where a tag is
  //  not seen; the other last turns as a tag on the marker)
  if (beat === 'half' || hold - held === EXPLORE_FX.finalTurns) out.push({ play: 'banner', args: { title: words, sub: t.marker, tone: 'brass', dur: 2.2, delay: BANNER_AFTER_TOLL, seed } });
  else out.push({ play: 'tag', args: { ...pos, text: words, tone: 'gold', lift: 1.6, dur: 2.2, seed } });
  return out;
}

// ------------------------------------------------------------------ 1/2. the fog lifting and the explored tiles
const NEIGH = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
/**
 * The edge of a reveal: the fresh tiles (`[{q, r}]`) beside a tile that is still out of sight (`levelOf(key)` < L3),
 * each with the unit step toward the fog (`dq, dr`: the mean of its fogged neighbours). At most `max`, spread over the
 * list. Pure.
 */
export function revealEdge(tiles, levelOf, max = EXPLORE_FX.mistMax) {
  const out = [];
  for (const t of tiles) {
    let dq = 0, dr = 0, n = 0;
    for (const [a, b] of NEIGH) if ((levelOf(hexKey(t.q + a, t.r + b)) ?? 0) < L3) { dq += a; dr += b; n++; }
    if (n) out.push({ q: t.q, r: t.r, dq: dq / n, dr: dr / n });
  }
  if (out.length <= max) return out;
  const step = out.length / max;
  return Array.from({ length: max }, (_, i) => out[Math.floor(i * step)]);
}

// quantised colour strings: the per-frame draw builds none
const ALPHA_STEPS = 24;
const ramp = hex => { const n = parseInt(hex.slice(1), 16); return Array.from({ length: ALPHA_STEPS + 1 }, (_, i) => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${(i / ALPHA_STEPS).toFixed(3)})`); };
const RAMPS = new Map();
const rampOf = hex => (RAMPS.get(hex) ?? RAMPS.set(hex, ramp(hex)).get(hex));
const at01 = (r, a) => r[Math.max(0, Math.min(ALPHA_STEPS, Math.round(a * ALPHA_STEPS)))];

/**
 * The "shimmer, then settle" of newly explored tiles (`[{q, r, at}]`, `at` seconds from now: the map's own dissolve start,
 * map/survey.mjs reveals): one ground effect for the whole patch. Full motion: a wave of light crosses the patch in
 * EXPLORE_FX.wave (60 ms rise, long tail per tile), a survey rim that fades over EXPLORE_FX.settle. Reduced: the rim only,
 * faded in and out over 200 ms. Off: nothing (it is decoration). → the fx spec, or null.
 */
export function settleSpec(tiles, mode = 'full') {
  const list = tiles.filter(t => Number.isInteger(t.q) && Number.isInteger(t.r)).slice(0, EXPLORE_FX.tilesMax);
  if (!list.length || mode === 'off') return null;
  const full = mode === 'full';
  // the wave runs along the screen's diagonal (top-left → bottom-right, the map's light), over the patch's extent
  const cells = list.map(t => { const w = project(t.q, t.r); return { x: w.x, y: w.y, at: Math.max(0, t.at ?? 0), corners: hexPoints(w.x, w.y, 1.5).flat() }; });
  let lo = Infinity, hi = -Infinity;
  for (const c of cells) { const d = c.x + c.y; if (d < lo) lo = d; if (d > hi) hi = d; }
  const spanD = Math.max(1, hi - lo);
  for (const c of cells) c.wave = c.at + 0.25 + (full ? ((c.x + c.y - lo) / spanD) * EXPLORE_FX.wave : 0);
  const last = cells.reduce((m, c) => Math.max(m, c.wave), 0);
  const dur = last + (full ? EXPLORE_FX.settle : 0.9);
  const sheen = rampOf(EXPLORE_FX.sheen), rim = rampOf(EXPLORE_FX.rim);
  return { layer: 'ground', dur, name: 'explore-settle', draw(ctx, s) {
    const t = s.t;
    for (const c of cells) {
      const u = t - c.wave;
      if (u < 0) continue;
      let f = 0, r = 0;
      if (full) {
        f = u < 0.06 ? 0.42 * (u / 0.06) : u < 0.7 ? 0.42 * (1 - (u - 0.06) / 0.64) ** 2 : 0;
        r = u < 0.12 ? u / 0.12 : Math.max(0, 1 - (u - 0.12) / (EXPLORE_FX.settle - 0.12)) ** 1.6;
      } else r = u < 0.2 ? u / 0.2 : u < 0.6 ? 1 : Math.max(0, 1 - (u - 0.6) / 0.2);
      if (f < 0.01 && r < 0.01) continue;
      const k = c.corners;
      ctx.beginPath(); ctx.moveTo(k[0], k[1]); for (let i = 2; i < 12; i += 2) ctx.lineTo(k[i], k[i + 1]); ctx.closePath();
      if (f >= 0.01) { ctx.fillStyle = at01(sheen, f); ctx.fill(); }
      if (r >= 0.01) { ctx.strokeStyle = at01(rim, 0.3 * r); ctx.lineWidth = 7 * s.px; ctx.stroke(); ctx.strokeStyle = at01(rim, 0.9 * r); ctx.lineWidth = 2.5 * s.px; ctx.stroke(); }
    }
  } };
}

/** What the page plays for a reveal: the settle (above) and the edge's mist, outward (full motion only: particles). */
export function revealPlan(tiles, levelOf) {
  const out = [];
  if (!tiles.length) return out;
  const seed = `explore|reveal|${tiles.length}|${tiles[0].q},${tiles[0].r}`;
  for (const e of revealEdge(tiles, levelOf)) {
    const w = project(e.q + e.dq * 0.55, e.r + e.dr * 0.55);
    out.push({ play: 'burst', args: { x: w.x, y: w.y, kind: 'mist', n: 3, radius: 0.35, power: 0.9, life: 1.4, size: 0.8, delay: Math.max(0, tiles.find(t => t.q === e.q && t.r === e.r)?.at ?? 0), seed: `${seed}|${e.q},${e.r}` } });
  }
  return out;
}

// ------------------------------------------------------------------ the page
/**
 * (fix-lp74 — owner r0ze 2026-12-07 23:41 path-effects mandate, Q-LP74-5 ★) At the player's own "planted" moment, the
 * marker is brought into view when it is not in sight: loop-play74 BREAK-5, on the phone its standard and count stood
 * under the goal card, a notice or the sheet. The camera pans (zoom kept, 0.7 s) so the marker stands in the middle of the
 * map's free part — under the top bar, the goal card and the notices, above the sheet, the hand bar and the dock
 * (`freeRoom`); where none is left (a phone held sideways with the hand bar up) it stays. Not while a march is being
 * composed (its route frames the picture). `doc`, `view`, `map` are seams for tests. → whether it moved the camera.
 */
export function bringMarker(at, doc = globalThis.document, view = globalThis, map = pageFx.map) {
  try {
    if (!at || !map?.cam || !doc?.querySelectorAll || doc.getElementById('mc-title')) return false;
    // (in sight: its standard's middle shows the map — loadcover.mjs mapShows)
    const r = doc.querySelector('#demo-castles .demo-marker')?.getBoundingClientRect();
    if (r?.width && mapShows(doc, r.left + r.width / 2, r.top + r.height / 2)) return false;
    const room = freeRoom(doc, view);
    if (!room) return false;
    // (the camera moved by the world distance between the marker and what the free middle shows now: exact on a tilted map)
    const h = tileHex(at.p, at.q, at.tile), w = project(h.q, h.r), v = map.cam.view, u = map.unproject(room.x, room.y, { logical: true });
    map.setView({ x: v.x + w.x - u.x, y: v.y + w.y - u.y, zoom: v.zoom }, { ms: 700, kind: 'fly' });
    return true;
  } catch { return false; }
}
/**
 * The middle of the map's free part (client px) `{x, y}` — between what stands across its top (the top bar, the goal card,
 * the notices) and across its foot (a phone's sheet, the hand bar, the dock) —, or null when under 80 px are left.
 */
export function freeRoom(doc, view = globalThis) {
  const H = view.innerHeight, sheet = view.getComputedStyle?.(doc.getElementById('panel') ?? doc.body)?.position === 'absolute';
  const ys = (sel, half) => [...doc.querySelectorAll(sel)].map(e => e.getBoundingClientRect()).filter(r => r.height > 0 && (half ? r.top < H / 2 : r.bottom > H / 2));
  const top = Math.max(0, ...ys('#topbar, #demo-goal, #feed > *', true).map(r => r.bottom));
  const foot = Math.min(H, ...ys(sheet ? 'nav.tabs, #hand, #panel' : 'nav.tabs, #hand', false).map(r => r.top));
  return foot - top >= 80 ? { x: view.innerWidth / 2, y: (top + foot) / 2 + 20 } : null;
}

/** Hand a plan to the engine (fx.play / fx.shake); a failure is decoration and never stops the page. */
export function playPlan(fx, plan) {
  let n = 0;
  for (const x of plan) {
    try {
      if (x.shake) { if (fx.shake(...x.shake)) n++; }
      // (fix-lp74, Q-LP74-4: a banner of the path is marked as one — fx.css, a short landscape screen)
      else if (x.play) n += fx.play(x.play, x.play === 'banner' ? { ...x.args, path: true } : x.args)?.length ?? 0;
    } catch { /* decoration */ }
  }
  return n;
}

/**
 * Start the exploration effects on the demo page (once). Reads: the world (`__wyllsDemo.world()`: its exploration log,
 * once a turn its goal record), the map's survey (the bus's `reveal`). Writes nothing but effects.
 * `world`, `fx`, `on` are seams for tests. → `{stop(), poll()}`
 */
export function startExploreFx({ fx = pageFx, on = busOn, world = () => globalThis.__wyllsDemo?.world?.(), every = 1000, mode = fxMotion } = {}) {
  let seen = null, held = null, holder = null, marker = null, hold = 0, player = null, revealSeen = -Infinity, busy = false;
  const offs = [];
  // (what was played, for the page's own checks — smoke-exploration.mjs reads it; the last 60 entries, nothing else)
  const trace = { log: [], reveals: 0, tiles: 0, ticks: 0 };
  const note = (kind, extra = {}) => { trace.log.push({ kind, ...extra }); if (trace.log.length > 60) trace.log.shift(); };
  try { globalThis.__wyllsExploreFx = trace; } catch { /* frozen global */ }
  async function poll(fresh = false) {
    if (busy) return; busy = true;
    try {
      const live = await world();
      const log = live?.explorationLog?.();
      if (!Array.isArray(log)) return;
      // the goal record once a turn (or when the log grew): the marker, the player, the count
      if (fresh || (marker !== null && log.length !== seen)) {
        const g = live.goal?.();
        const x = g?.exploration;
        if (!x?.marker) return;
        marker = x.marker; hold = x.rules?.holdBells ?? 0; player = g.player ?? null;
        // (after the result nothing more: the result screen speaks)
        const over = !!g.result;
        if (seen === null) seen = log.length;   // a reload tells nothing old
        if (!over) for (const m of exploreMoments(log, seen, player)) {
          note(m.kind, { own: m.own, bell: m.bell, played: playPlan(fx, momentPlan(m, marker, hold)) });
          if (m.kind === 'planted' && m.own) bringMarker(marker);
        }
        seen = log.length;
        const nowHeld = x.holder === player ? x.held : null;
        if (!over && held !== null && nowHeld !== null && holder === player) {
          const beat = holdBeat(held, nowHeld, hold, true);
          if (beat === 'tick') { trace.ticks++; playPlan(fx, beatPlan(beat, marker, nowHeld, hold, player)); }
          else if (beat) note(beat, { held: nowHeld, played: playPlan(fx, beatPlan(beat, marker, nowHeld, hold, player)) });
        }
        held = nowHeld; holder = x.holder ?? null;
      }
    } catch { /* the world is not made yet */ } finally { busy = false; }
  }
  offs.push(on('bell', () => { poll(true); }));
  offs.push(on('reveal', () => {
    try {
      const sv = fx.map?.source?.()?.survey, reveals = sv?.reveals;
      if (!reveals?.size) return;
      const now = fx.clock.now(), tiles = [];
      let newest = revealSeen;
      for (const [k, t0] of reveals) { if (t0 <= revealSeen) continue; const h = keyHex(k); tiles.push({ q: h.q, r: h.r, at: t0 / 1000 - now }); if (t0 > newest) newest = t0; }
      revealSeen = newest;
      if (!tiles.length) return;
      const spec = settleSpec(tiles, mode());
      if (spec) fx.add(spec);
      playPlan(fx, revealPlan(tiles, k => sv.tiles?.get?.(k) ?? 0));
      trace.reveals++; trace.tiles += tiles.length;
    } catch { /* decoration */ }
  }));
  const timer = setInterval(() => poll(false), every);
  poll(true);
  return { poll, stop() { clearInterval(timer); for (const off of offs) { try { off(); } catch { /* gone */ } } } };
}
