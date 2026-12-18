// Buildings at work (buildings-on-tiles; owner r0ze 2026-12-14 19:28 「農場とか作ってもタイルに表示されないので、表示される
// ようにして動いている様子が欲しい。」, inbox 2026-12-14-1931-r0ze-buildings-on-tiles.md). Each of the viewer's own built
// buildings shows on its tile that it is WORKING: a Farm's crop rows ripple in the wind and its hands hoe along them, a
// Lumber camp's woodcutter swings an axe and chips fly, a Quarry's mason strikes with a pick in a puff of dust, a Mine's
// cart rolls out of the entrance and back, a Mint's smith hammers at an anvil in a forge's glow, a Library's scholars walk
// with their books; a building under way has its builder hammering. More hands at tier 2 and 3.
//
// VISUAL ONLY, DEMO ONLY: nothing here reads or writes a rule, a number, a save or the world. It reads the board record's
// own plots (where each building stands, its kind and its copies' finish times), the record's village tile (a building on
// the village's own tile is its annex: its hands work at the village's front-left), the chain clock (which copies are
// finished), the tiles in view, where the hosts were drawn and the selected tile.
//
// How — the per-tile animation of OpenTTD's animated industry tiles (newgrf_animation_base.h: a frame counter per tile
// advanced by one global tick, only tiles in the viewport animate, a speed per tile type) drawn as Freeciv/Unciv draw a
// tile improvement (an overlay layer of the improved tile, in the draw order terrain → improvement → units), in this
// map's own village-life manner (map/villagelife.mjs: the same villager figure and cart, every mark a pure function of
// the effects clock and the tile's hash — no agent state, nothing kept for a tile out of view):
//   - two painters on the effects engine: 'ground' (the Farm's crop rows: under the building's picture, as farmland under
//     a farmhouse) and 'over' (the hands, carts, chips, dust, sparks, glows: over the buildings, under the hosts and labels);
//   - only tiles in view and in sight (map/villagelife.mjs `visible`), and only from BLDWORK_MIN_R screen px of hex radius
//     (a phone's and a desktop's normal zoom have it; the regional view does not: there the buildings' pictures alone);
//   - kept clear: a ring round each host's figure (where the map drew it last frame) and the selected tile;
//   - full motion: everything; REDUCED MOTION (fx/motion.mjs, the system's prefers-reduced-motion or the player's Effects
//     setting): a still picture — the hands standing at their work, the crops still, no chips / dust / sparks, no frame
//     asked; Effects off, a hidden page or the far view: nothing;
//   - light on phones: a narrow screen (< 700 px) gets one hand a building and a slower frame (BLDWORK_FRAME_MS.phone);
//   - a budget: at most MAX_WORKERS figures a frame, and the painter times itself (map/tileweather.mjs's machinery): over
//     BUDGET_MS a frame the share halves, down to none for a while, and comes back after a long quiet run.
//
//   bldWorkSpots(plots, now, village) → [{p, q, tile, kind, tier, home}] what each plot of the record shows (pure)
//   workOf(kind, tier, phone)         → {crew, act, crops, cart, carrier, glow} what works there (pure)
//   paintBuildingWork(ctx, st, layer) → marks drawn (st: fx.onPaint's state + spots, selected, tokens, density)
//   installBuildingWork(fx, opts)     → put both painters on an engine; returns {off(), stats(), enable(on)}
import { RADIUS, FLATTEN } from '../../map.mjs';
import { figure, cart, walkerAt, tileHash, CLOTHES } from './villagelife.mjs';
import { BUILDING_KINDS } from './tilebuild.mjs';

const R = RADIUS, TAU = Math.PI * 2;
/** From this hex radius on screen (px) the work shows (map/villagelife.mjs TILELIFE_MIN_R: a phone's normal zoom has it). */
export const BLDWORK_MIN_R = 30;
/** How often a frame is asked while work is on screen (ms): OpenTTD's tick, slower on a phone. */
export const BLDWORK_FRAME_MS = Object.freeze({ desk: 120, phone: 200 });
export const BUDGET_MS = 0.4;
export const MAX_WORKERS = 60;
/** A narrow screen (CSS px): one hand a building, the slower frame. */
export const PHONE_W = 700;
/** Salts of the shared tileHash contract (map/tileprops-scatter.mjs): 900..949 belong to this file. */
export const BLDWORK_SALT = Object.freeze({ phase: 900, cloth: 910, pace: 920, share: 930 });
/** Where a tile's hands stand (fractions of R from the tile's centre): its front, below the building's picture. */
export const FRONT = Object.freeze({ x: 0, y: 0.36 });
/** Where the hands of a building on the village's own tile (its annex) stand: the village's front-left, clear of its gate. */
export const HOME_FRONT = Object.freeze({ x: -0.66, y: 0.5 });
/** Where they stand when a village stands just in front (below) of the tile — the viewer's village is drawn larger than its
 *  tile (map/plates.mjs HERO) and its houses cover that front: beside the building, on the side away from the village. */
export const SIDE_FRONT = Object.freeze({ x: 0.5, y: -0.06 });
/** Each kind's work (the brief's "what working looks like"): its act, and what it adds at tier 2 / 3. */
export const WORK = Object.freeze({
  farm: Object.freeze({ act: 'hoe', crops: true }),
  lumber: Object.freeze({ act: 'chop', carrier: 2 }),
  quarry: Object.freeze({ act: 'pick', cart: 2 }),
  mine: Object.freeze({ act: 'pick', cart: 1, minFrom: 2 }),
  mint: Object.freeze({ act: 'hammer', glow: true }),
  library: Object.freeze({ act: 'read', glow: true }),
  plot: Object.freeze({ act: 'build' }),
});

const frac = x => x - Math.floor(x);
const unit = (q, r, salt) => tileHash(q, r, salt) / 4294967296;
const visible = t => !t.cloud && t.fog !== 'unopened' && t.fog !== 'distant' && (t.lv === undefined || t.lv >= 3);
const inView = (st, x, y, pad) => Math.abs(x - st.view.x) < st.size.width / 2 / st.zoom + pad && Math.abs(y - st.view.y) < st.size.height / 2 / st.zoom + pad;

/**
 * What each plot of the board record shows (pure; reads the record only): a finished building — its kind
 * (map/tilebuild.mjs BUILDING_KINDS[item]) at the tier of its finished copies (1..3) — or a building under way
 * (`kind: 'plot'`, no copy finished yet). `home`: the plot is on the village's own tile (drawn as the village's annex).
 */
export function bldWorkSpots(plots, now, village = null) {
  const out = [];
  if (!Array.isArray(plots)) return out;
  const T = Number(now) || 0;
  for (const x of plots) {
    const kind = BUILDING_KINDS[x?.item];
    const copies = Array.isArray(x?.copies) ? x.copies.map(Number) : [];
    if (!kind || !copies.length) continue;
    const done = copies.filter(d => d <= T).length;
    const home = !!village && x.p === village.p && x.q === village.q && x.tile === village.tile;
    out.push({ p: x.p, q: x.q, tile: x.tile, kind: done > 0 ? kind : 'plot', built: kind, tier: Math.max(1, Math.min(3, done)), home });
  }
  return out;
}

/** What works on a building of `kind` at `tier` (pure). `phone`: one hand. */
export function workOf(kind, tier = 1, phone = false) {
  const w = WORK[kind];
  if (!w) return null;
  const t = Math.max(1, Math.min(3, tier | 0));
  const crew = phone ? 1 : kind === 'farm' ? t : kind === 'library' ? Math.min(2, t) : 1;
  return {
    act: w.act, crew,
    crops: !!w.crops,
    cart: !!w.cart && t >= w.cart && !(phone && kind === 'quarry'),
    carrier: !!w.carrier && t >= w.carrier && !phone,
    pick: kind !== 'mine' || t >= (w.minFrom ?? 1),
    glow: !!w.glow,
  };
}

// ------------------------------------------------------------------ marks
const DARK = 'rgba(34,24,16,0.9)';
/** A tool in a hand: a haft from the figure's shoulder at angle `a` (0 = level, forward), its head a small block. */
function tool(ctx, x, y, h, a, face, head) {
  const sx = x + face * h * 0.18, sy = y - h * 0.66, L = h * 0.62;
  const ex = sx + Math.cos(a) * L * face, ey = sy + Math.sin(a) * L;
  ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(1, h * 0.14); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = Math.max(0.6, h * 0.07); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  if (head) { const s = h * 0.16; ctx.fillStyle = DARK; ctx.fillRect(ex - s * 0.75, ey - s * 0.75, s * 1.5, s * 1.5); ctx.fillStyle = head; ctx.fillRect(ex - s / 2, ey - s / 2, s, s); }
  return [ex, ey];
}
/** A swing: the tool up behind, then down fast to the strike, then back up (`s` 0..1 of one stroke). Returns [angle, struck]. */
function swing(s) {
  if (s < 0.55) { const k = s / 0.55; return [-1.9 + 0.5 * k * k, false]; }     // raised, gathering
  if (s < 0.7) { const k = (s - 0.55) / 0.15; return [-1.4 + 2.0 * k * k, k > 0.85]; }   // the blow
  return [0.6 - 2.5 * (s - 0.7) / 0.3, s < 0.78];                               // back up
}
/** Little bits thrown from a strike at (x, y): chips, dust or sparks, by `k` (0..1 since the strike). */
function bits(ctx, x, y, h, k, colour, n, seed) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (0.15 + 0.7 * frac(seed * 7.3 + i * 0.37)), v = h * (0.5 + 0.4 * frac(seed * 3.1 + i * 0.61));
    const px = x + Math.cos(a) * v * k, py = y + Math.sin(a) * v * k + h * 0.9 * k * k, s = Math.max(0.8, h * 0.09);
    ctx.globalAlpha = 1 - k; ctx.fillStyle = colour; ctx.fillRect(px - s / 2, py - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}
function puff(ctx, x, y, h, k, colour) {
  ctx.globalAlpha = 0.55 * (1 - k); ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(x + k * h * 0.2, y - k * h * 0.5, h * (0.18 + 0.4 * k), 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}
function glowAt(ctx, x, y, r, a, rgb) {
  if (!ctx.createRadialGradient) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

/** The Farm's crop rows (the 'ground' pass, under the farm's picture): wheat and green strips; a wind ripple runs across them. */
function crops(ctx, t, tier, T, still, behind = false) {
  // (behind a village: the field spreads over the tile's upper part, either side of the barn, where it is not covered)
  const cx = t.x, cy = t.y + R * (behind ? -0.22 : 0.18), rx = R * (behind ? 0.82 : 0.62 + 0.06 * tier), ry = R * (behind ? 0.6 : 0.5) * FLATTEN, n = 5 + tier;
  for (let i = 0; i < n; i++) {
    const yy = cy - ry + (i + 0.5) * (2 * ry / n), e = (yy - cy) / ry, w = rx * Math.sqrt(Math.max(0, 1 - e * e)), hh = (2 * ry / n) * 0.62;
    const segs = 6;
    for (let j = 0; j < segs; j++) {
      const x0 = cx - w + (2 * w * j) / segs, x1 = x0 + (2 * w) / segs;
      // the ripple: a brighter band travelling across (left to right) — the ears bend and catch the light
      const wave = still ? 0.5 : 0.5 + 0.5 * Math.sin(T * 1.7 - (x0 - cx) / R * 4 + i * 0.5);
      const ripe = i % 2 === 0;
      ctx.fillStyle = ripe ? `rgba(${Math.round(214 + 26 * wave)},${Math.round(184 + 30 * wave)},${Math.round(92 + 30 * wave)},0.92)` : `rgba(${Math.round(126 + 24 * wave)},${Math.round(150 + 20 * wave)},${Math.round(70 + 10 * wave)},0.9)`;
      // (the ears lean with the wind: the strip's top shifts a little)
      const lean = still ? 0 : (wave - 0.5) * hh * 0.5;
      ctx.beginPath(); ctx.moveTo(x0, yy + hh / 2); ctx.lineTo(x1, yy + hh / 2); ctx.lineTo(x1 + lean, yy - hh / 2); ctx.lineTo(x0 + lean, yy - hh / 2); ctx.closePath(); ctx.fill();
    }
  }
  return 1;
}

/** Per-frame figures (the probe and the tests read them). */
const stat = { density: 1, ms: 0, spots: 0, workers: 0, carts: 0, crops: 0, bits: 0, hidden: 0, frames: 0, slow: 0, mode: null, pausedAt: 0, kinds: {} };
const DENSITY_MIN = 0.25, PAUSE_FRAMES = 600, RECOVER_FRAMES = 300;

/**
 * One layer of the work of this frame. `st`: fx.onPaint's state + `spots` (bldWorkSpots), `selected` ({p, q, idx} |
 * null), `tokens` ([{x, y}] | null: where the hosts were drawn), `density` (the budget's share). `layer`: 'ground' | 'over'.
 */
export function paintBuildingWork(ctx, st, layer = 'over') {
  if (st.mode === 'off' || !((st.density ?? 1) > 0)) return 0;
  const still = st.mode !== 'full', density = st.density ?? 1, T = st.t ?? 0, px = st.px ?? 1;
  const phone = (st.size?.width ?? 1e4) < PHONE_W;
  const spots = Array.isArray(st.spots) ? st.spots : [];
  if (!spots.length) return 0;
  const byId = new Map(), villageAt = new Set();
  for (const t of st.tiles ?? []) {
    if (t.p !== undefined && visible(t)) byId.set(`${t.p},${t.pq},${t.idx}`, t);
    if (t.site !== undefined && !t.cloud) villageAt.add(`${t.q},${t.r}`);
  }
  // (a village on either tile just below — the rows go down the screen: (q, r+1) and (q-1, r+1) — covers this tile's front)
  const behind = t => villageAt.has(`${t.q},${t.r + 1}`) || villageAt.has(`${t.q - 1},${t.r + 1}`);
  const sel = st.selected ?? null;
  const hostPts = [];
  for (const tok of st.tokens ?? []) if (Number.isFinite(tok?.x) && Number.isFinite(tok?.y)) hostPts.push(tok.x, tok.y);
  const clear = (x, y) => { for (let i = 0; i < hostPts.length; i += 2) { const dx = x - hostPts[i], dy = y - hostPts[i + 1]; if (Math.abs(dx) < 0.5 * R && dy > -0.85 * R && dy < 0.4 * R) { stat.hidden++; return false; } } return true; };
  const H = Math.max(7 * px, 0.25 * R);   // (a little taller than a villager: the hands are the sign of work)
  let n = 0, figs = 0;
  if (layer === 'over') { stat.spots = 0; stat.workers = 0; stat.carts = 0; stat.bits = 0; stat.hidden = 0; stat.kinds = {}; }
  else stat.crops = 0;
  ctx.globalCompositeOperation = 'source-over';
  for (const s of spots) {
    const t = byId.get(`${s.p},${s.q},${s.tile}`);
    if (!t || !inView(st, t.x, t.y, R * 1.5)) continue;
    if (sel && t.idx === sel.idx && t.p === sel.p && t.pq === sel.q) continue;
    const w = workOf(s.kind, s.tier, phone);
    if (!w) continue;
    const seed = unit(t.q, t.r, BLDWORK_SALT.phase);
    if (layer === 'ground') {
      // (the crops under the farm's picture — not on the village's own tile: the village stands there)
      if (w.crops && !s.home) { n += crops(ctx, t, s.tier, T, still, behind(t)); stat.crops++; }
      continue;
    }
    if (density < 1 && unit(t.q, t.r, BLDWORK_SALT.share) >= density) continue;
    stat.spots++; stat.kinds[s.kind] = (stat.kinds[s.kind] ?? 0) + 1;
    const back = !s.home && behind(t);
    const F0 = s.home ? HOME_FRONT : back ? SIDE_FRONT : FRONT;
    // (beside the building: on the side away from the village in front — the hands keep off its houses and its name)
    const side = back ? ([`${t.q - 1},${t.r + 1}`].some(k => villageAt.has(k)) ? 1 : -1) : 1;
    const bx = t.x + F0.x * side * R, by = t.y + F0.y * R;
    // the forge's / the reading lamp's glow (steady under reduced motion)
    if (w.glow) {
      const a = still ? 0.4 : 0.32 + 0.16 * Math.sin(T * (s.kind === 'mint' ? 6.1 : 2.3) + seed * 9) + (s.kind === 'mint' ? 0.08 * Math.sin(T * 13 + seed) : 0);
      glowAt(ctx, bx - R * 0.2, by - H * 0.5, R * 0.32, a, s.kind === 'mint' ? '255,140,50' : '255,214,130'); n++;
    }
    // a cart: out of the entrance (the tile's middle) to the front and back (OpenTTD's mine lift / a quarry's spoil cart)
    if (w.cart && figs < MAX_WORKERS) {
      const A = { x: t.x - R * 0.12, y: t.y + R * 0.08 }, B = { x: t.x + R * 0.46, y: t.y + R * 0.46 };
      const c = still ? { ...B, moving: false, face: 1, step: 0 } : walkerAt(T, A, B, seed, 6 + 3 * unit(t.q, t.r, BLDWORK_SALT.pace), 0.22);
      if (clear(c.x, c.y)) { cart(ctx, c.x, c.y, Math.max(8 * px, R * 0.36), c.face, c.step, c.moving); figs++; stat.carts++; n++; }
    }
    for (let k = 0; k < w.crew && figs < MAX_WORKERS; k++) {
      const cloth = CLOTHES[Math.floor(unit(t.q + k, t.r, BLDWORK_SALT.cloth) * CLOTHES.length)];
      const ph = frac(seed + k * 0.37);
      if (w.act === 'hoe' || w.act === 'read') {
        // walk slowly along a row (a scholar between two doors), stop and work
        const dy = (k - (w.crew - 1) / 2) * R * 0.16, span = R * (w.act === 'hoe' ? 0.34 : 0.26);
        const A = { x: bx - span, y: by + dy }, B = { x: bx + span, y: by + dy * 0.6 };
        const p = still ? { ...A, moving: false, face: 1, step: 0 } : walkerAt(T, A, B, ph, (w.act === 'hoe' ? 9 : 11) + 3 * unit(t.q + k, t.r, BLDWORK_SALT.pace), 0.3);
        if (!clear(p.x, p.y)) continue;
        figure(ctx, p.x, p.y, H, w.act === 'read' ? '#3e5a7a' : cloth, p.moving, p.step, null);
        if (w.act === 'hoe') {
          // at a stop the hoe chops the soil (a short stroke); walking, it rests on the shoulder
          const a = p.moving || still ? -1.1 : -0.3 + 0.9 * Math.max(0, Math.sin(T * 5 + ph * 9));
          tool(ctx, p.x, p.y, H, a, p.face, '#7a7f84');
        } else {
          // a book in hand: a pale page block, opened at a stop
          ctx.fillStyle = DARK; ctx.fillRect(p.x + p.face * H * 0.12 - H * 0.2, p.y - H * 0.66, H * 0.4, H * 0.28);
          ctx.fillStyle = '#f3ead2'; ctx.fillRect(p.x + p.face * H * 0.12 - H * 0.16, p.y - H * 0.62, H * 0.32, H * 0.2);
        }
        figs++; stat.workers++; n++;
        continue;
      }
      // a worker at one spot striking: chop / pick / hammer / build
      const x = bx + (k ? R * 0.3 : 0), y = by, face = (tileHash(t.q, t.r, BLDWORK_SALT.phase + 1) & 1) ? 1 : -1;
      if (!clear(x, y)) continue;
      const per = w.act === 'hammer' ? 0.7 : w.act === 'build' ? 0.8 : 1.1;
      const sp = still ? 0.3 : frac(T / per + ph);
      const [a, struck] = swing(sp);
      // what is worked: a log on its block, a stone, an anvil, a timber frame
      const wx = x + face * H * 0.62, wy = y;
      ctx.fillStyle = DARK;
      if (w.act === 'chop') { ctx.fillRect(wx - H * 0.3, wy - H * 0.26, H * 0.6, H * 0.28); ctx.fillStyle = '#9a6a3e'; ctx.fillRect(wx - H * 0.26, wy - H * 0.22, H * 0.52, H * 0.2); }
      else if (w.act === 'pick') { ctx.fillRect(wx - H * 0.3, wy - H * 0.36, H * 0.6, H * 0.38); ctx.fillStyle = '#b8b2a4'; ctx.fillRect(wx - H * 0.26, wy - H * 0.32, H * 0.52, H * 0.3); }
      else if (w.act === 'hammer') { ctx.fillRect(wx - H * 0.26, wy - H * 0.4, H * 0.52, H * 0.4); ctx.fillStyle = '#4a4e52'; ctx.fillRect(wx - H * 0.22, wy - H * 0.4, H * 0.44, H * 0.14); }
      else { ctx.fillRect(wx - H * 0.04, wy - H * 0.9, H * 0.1, H * 0.9); ctx.fillStyle = '#b48a56'; ctx.fillRect(wx - H * 0.02, wy - H * 0.88, H * 0.06, H * 0.86); }
      figure(ctx, x, y, H, cloth, false, 0, null);
      tool(ctx, x, y, H, a, face, w.act === 'chop' ? '#9aa0a6' : w.act === 'pick' ? '#6c7176' : '#3a3e42');
      if (!still) {
        // the strike's bits for a short while after it: chips, dust, sparks
        const since = frac(sp - 0.69 + 1) * per;
        if (since < 0.35) {
          const kk = since / 0.35, sx = wx, sy = wy - H * 0.3;
          if (w.act === 'chop') bits(ctx, sx, sy, H, kk, '#e2c08a', 4, ph);
          else if (w.act === 'pick') { puff(ctx, sx, sy, H, kk, 'rgb(226,218,200)'); bits(ctx, sx, sy, H, kk, '#cfc8b8', 3, ph); }
          else if (w.act === 'hammer') bits(ctx, sx, sy - H * 0.1, H, kk, '#ffc45a', 5, ph);
          else puff(ctx, sx, sy + H * 0.2, H, kk, 'rgb(214,198,168)');
          stat.bits++;
        }
      }
      void struck;
      figs++; stat.workers++; n++;
    }
    // a carrier taking logs from the camp toward the village and back (tier 2+)
    if (w.carrier && figs < MAX_WORKERS && !still) {
      const A = { x: bx + R * 0.32, y: by + R * 0.06 }, B = { x: bx - R * 0.42, y: by + R * 0.16 };
      const p = walkerAt(T, A, B, frac(seed + 0.5), 8, 0.2);
      if (clear(p.x, p.y)) { figure(ctx, p.x, p.y, H, CLOTHES[4], p.moving, p.step, p.face * (B.x - A.x) > 0 ? '#9a6a3e' : null); figs++; stat.workers++; n++; }
    }
  }
  return n;
}

// ------------------------------------------------------------------ the engine
export const buildingWorkStats = () => ({ ...stat, kinds: { ...stat.kinds } });

/**
 * Put the work on an engine (fx/engine.mjs `fx`): a 'ground' and an 'over' painter. `plots()` → the board record's own
 * plots or null; `village()` → the record's village {p, q, tile} or null; `now()` → the chain clock (which copies are
 * finished); `selected()`, `tokens()` as map/villagelife.mjs. Returns {off(), stats(), enable(on)}.
 */
export function installBuildingWork(fx, { plots = () => null, village = () => null, now = () => 0, selected = () => null, tokens = () => null, clock = () => globalThis.performance?.now?.() ?? Date.now(), budget = BUDGET_MS } = {}) {
  if (!fx || typeof fx.onPaint !== 'function') return { off() {}, stats: buildingWorkStats, enable() {} };
  Object.assign(stat, { density: 1, ms: 0, spots: 0, workers: 0, carts: 0, crops: 0, bits: 0, hidden: 0, frames: 0, slow: 0, mode: null, pausedAt: 0, kinds: {} });
  const read = f => { try { return f(); } catch { return null; } };
  const hidden = () => { try { return !!globalThis.document?.hidden; } catch { return false; } };
  let enabled = true, timer = null, last = 0, spots = [];
  const on = st => enabled && st.mode !== 'off' && st.zoom * R >= BLDWORK_MIN_R && st.size?.width > 0 && !hidden();
  const again = st => {
    last = clock();
    if (st.mode !== 'full' || timer || !globalThis.setTimeout) return;
    const ms = (st.size?.width ?? 1e4) < PHONE_W ? BLDWORK_FRAME_MS.phone : BLDWORK_FRAME_MS.desk;
    // (one frame asked at the pace only when nothing else painted the map meanwhile: idle life, tile-fx and village life
    //  ask at about the same pace — no extra frame while they do)
    const wake = () => { timer = null; const quiet = clock() - last; if (quiet >= ms - 8) st.invalidate?.(); else timer = globalThis.setTimeout(wake, ms - quiet); };
    timer = globalThis.setTimeout(wake, ms);
  };
  const offGround = fx.onPaint('ground', (ctx, st) => {
    if (!on(st)) return 0;
    spots = bldWorkSpots(read(plots), read(now), read(village));
    return paintBuildingWork(ctx, { ...st, spots, selected: read(selected), density: stat.density }, 'ground');
  });
  const offOver = fx.onPaint('over', (ctx, st) => {
    if (!on(st)) { stat.mode = st.mode; stat.spots = 0; stat.workers = 0; stat.carts = 0; return 0; }
    // (the ground pass of this paint read the record; a paint without it — the far view's top canvas — reads it here)
    if (!spots.length) spots = bldWorkSpots(read(plots), read(now), read(village));
    const t0 = clock();
    const n = paintBuildingWork(ctx, { ...st, spots, selected: read(selected), tokens: read(tokens), density: stat.density }, 'over');
    const spent = clock() - t0;
    stat.mode = st.mode; stat.frames++;
    stat.ms = stat.ms * 0.85 + Math.min(spent, budget * 2) * 0.15;
    if (stat.ms > budget && stat.density > 0) { stat.density = stat.density > DENSITY_MIN ? stat.density / 2 : 0; stat.slow++; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; }
    else if (!stat.density) { if (stat.frames - stat.pausedAt >= PAUSE_FRAMES) { stat.density = DENSITY_MIN; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; } }
    else if (stat.density < 1 && stat.ms < budget * 0.4 && stat.frames - stat.pausedAt >= RECOVER_FRAMES) { stat.density = Math.min(1, stat.density * 2); stat.pausedAt = stat.frames; }
    if (n) again(st);
    spots = [];
    return n;
  });
  return {
    off() { offGround(); offOver(); if (timer) globalThis.clearTimeout?.(timer); timer = null; },
    stats: buildingWorkStats,
    enable(b) { enabled = !!b; },
  };
}
