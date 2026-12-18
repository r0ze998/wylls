// Village life (village-life-fx; r0ze 2026-12-08 20:00 「てかタイル、上のデザイン、演出。増やしていこう」, manager-1800 12-10):
// at the near view the villages are lived in — tiny villagers walk between the houses (and, in the viewer's own village,
// out to the tiles its buildings stand on and back), carts go to and fro between the viewer's own villages, a village
// shows more hearth lights and more thin smoke the larger it is, and a market's tile bustles with buyers.
//
// VISUAL ONLY, DEMO ONLY, BEHIND A SWITCH THAT IS OFF BY DEFAULT (`?villagelife=on`, map/tileswitch.mjs villageLifeOn;
// owner Q-VLF-1 decides whether it becomes the demo's default). Nothing here reads or writes a rule, a number or the world:
// it reads where a tile is, whether a village stands on it and its size (`t.tier`), whether it is the viewer's own
// (`t.hero`), the board record's building plots (where the own village's buildings stand, which one is a market), the
// win-path art id of a tile (an economy market), where the hosts were drawn last frame (kept clear), the selected tile
// (kept clear) and the effects clock. A villager or a cart is never the sign of anything: no count, no trade, no route.
// It has no sound.
//
// How (the engine and manners of map/tileweather.mjs and map/tilefx.mjs):
//   - one painter on fx.onPaint('over'): after the land, its props and the villages, UNDER the hosts, their flags, the
//     markers, the selected tile's upper ring and every label (map/sprites.mjs draws those after this pass);
//   - every mark is a pure function of the effects clock and the tile's hash (salts 800..899 of the shared tileHash
//     contract): a walker's two stops, its pace, its pause; a cart's trip; a light's flicker. No agent state, no update
//     step, no pool — nothing is kept for a tile out of view, and the same time gives the same picture on every replay
//     (deck.gl TripsLayer's idea: the position is the time along a fixed path, not a simulated step);
//   - only tiles in view and in sight (not cloud, not unopened / distant, surveyed at L3; owner Q-TFX-1 (a)), and only
//     from TILELIFE_MIN_R screen px of hex radius (a phone's normal zoom has it);
//   - kept clear: a ring around each host's figure (where the map drew it last frame), the selected tile, a camp, any
//     win-path building except a market, and land out of sight or water — a mark whose point is over one of them is
//     simply not drawn there (a walker that would step onto a host's tile vanishes at its edge);
//   - full motion: everything; REDUCED MOTION: a still picture — villagers standing at their first stop, market buyers
//     standing, steady lights, no carts, no smoke, no frame asked; effects off, a hidden page or the far view: nothing;
//   - frames: its own timer asks one about every TILELIFE_FRAME_MS only while life is on screen and nothing else painted
//     the map in that time (idle life, tile-fx and tile-weather ask at the same pace: no frame is added while they do);
//   - a budget: at most MAX_FIGURES figures (villagers, buyers, carts) and MAX_GLOWS lights / puffs a frame, and the
//     painter times itself: when its mean passes BUDGET_MS a frame the share of life halves (down to an eighth, then none
//     for a while), and comes back only after a long quiet run (map/tileweather.mjs's machinery).
//
//   lifeOf(t)                     → {walkers, lights, puffs, market} for a village / market tile (pure; null elsewhere)
//   cartLinks(villages, maxD)     → [[a, b], …] the own villages a cart goes between (pure)
//   walkerAt(T, a, b, seed, per)  → {x, y, moving, face} where a walker is on its trip at time T (pure)
//   paintVillageLife(ctx, st)     → how many figures it drew (st as fx.onPaint gives it + plots, selected, tokens, density)
//   installVillageLife(fx, opts)  → put the painter on an engine; returns {off(), stats(), enable(on)}
import { RADIUS, FLATTEN, project } from '../../map.mjs';

const R = RADIUS, TAU = Math.PI * 2, SQRT3 = Math.sqrt(3);
/** Life is drawn from this many screen px of hex radius (map/tilefx.mjs TILEFX_MIN_R). */
export const TILELIFE_MIN_R = 30;
/** The longest the villages stand still while life shows, ms (fx/idle.mjs IDLE_FRAME_MS). */
export const TILELIFE_FRAME_MS = 160;
/** The painter's mean ms a frame before life is thinned (brief: ≤ 0.5 ms a frame, auto-thin). */
export const BUDGET_MS = 0.5;
/** The most figures (a villager, a buyer, a cart) of one frame; more villages in view share them. */
export const MAX_FIGURES = 240;
/** The most lights and smoke puffs of one frame (each a small stamped sprite). */
export const MAX_GLOWS = 160;
/** Carts go between two of the viewer's own villages this many hexes apart at most (owner Q-VLF-2 may change it). */
export const CART_MAX_HEX = 8;
/** Walkers on a village by its tier (hamlet, town, city, stronghold); the viewer's own village one more (owner Q-VLF-2). */
export const WALKERS = Object.freeze([2, 3, 4, 5]);
/** Hearth lights by tier; the viewer's own village one more. Thin smoke wisps by tier (fx/idle.mjs keeps its one plume). */
export const LIGHTS = Object.freeze([1, 2, 3, 4]), PUFFS = Object.freeze([0, 1, 2, 3]);
/** The box kept clear around a host's figure (hex radii from where the map drew it: half-width, above, below). */
export const HOST_CLEAR = Object.freeze({ x: 0.5, up: 0.85, down: 0.4 });
/** A villager's height (hex radii). */
export const FIGURE_H = 0.22;
/** Buyers on a market's tile. */
export const BUYERS = 5;
/** The board's building item that is a market (map/village.mjs: 0 farm, 1 woodcutter, 2 quarry, 3 mine, 4 market, 5 school). */
export const MARKET_ITEM = 4;
/** This file's salts in the shared tileHash contract (tile-art 1..7, props 100..199, edges 200..219, paths 300..399, tile-fx 400..499, water 600..699, weather 700..799). */
export const TILELIFE_SALT = Object.freeze({ walker: 800, stop: 810, pace: 820, plot: 830, light: 840, puff: 850, buyer: 860, cart: 870, share: 880, cloth: 890 });

/** Shared per-tile hash (tile-art's contract, own copy): 32-bit, world tile coords + salt. */
export function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
const unit = (q, r, salt) => tileHash(q, r, salt) / 4294967296;
const frac = x => x - Math.floor(x);
const keyOf = (q, r) => (q + 32768) * 65536 + (r + 32768);
const hexDist = (a, b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
/** The key of the tile under a world point (the inverse of map.mjs `project`, rounded as cube coordinates are). */
function keyUnder(x, y) {
  const rf = y / (R * 1.5 * FLATTEN), qf = x / (SQRT3 * R) - rf / 2, sf = -qf - rf;
  let q = Math.round(qf), r = Math.round(rf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(Math.round(sf) - sf);
  if (dq > dr && dq > ds) q = -r - Math.round(sf); else if (dr > ds) r = -q - Math.round(sf);
  return keyOf(q, r);
}

const visible = t => !t.cloud && t.fog !== 'unopened' && t.fog !== 'distant' && (t.lv === undefined || t.lv >= 3);
const inView = (st, x, y, pad) => Math.abs(x - st.view.x) < st.size.width / 2 / st.zoom + pad && Math.abs(y - st.view.y) < st.size.height / 2 / st.zoom + pad;
const isVillage = t => t.site !== undefined && t.state === 1 && t.owner < 6;
const marketArt = t => (t.path ?? []).some(id => /^(v_)?eco_market/.test(String(id)));
/** Something stands here that life keeps off: a camp, a win-path building (a market's own tile excepted), a relic. */
const kept = t => !!t.camp || !!t.relic || (!marketArt(t) && (t.path?.length ?? 0) > 0);

/**
 * What lives on tile `t` (pure): `{walkers, lights, puffs, market}` for a village (by its tier; the viewer's own one more
 * walker and light) or a market's tile (path art), `null` elsewhere. `market` here is the path art's market; a market
 * BUILDING of the own village (a board plot) is found by the painter from the plots.
 */
export function lifeOf(t) {
  if (!t) return null;
  if (isVillage(t)) {
    const tier = Math.max(0, Math.min(3, t.tier ?? 0)), own = t.hero ? 1 : 0;
    return { walkers: WALKERS[tier] + own, lights: LIGHTS[tier] + own, puffs: PUFFS[tier], market: false };
  }
  if (marketArt(t)) return { walkers: 0, lights: 1, puffs: 0, market: true };
  return null;
}

/**
 * The pairs of own villages a cart goes between (pure): each village to its nearest other own village within `maxD`
 * hexes, each pair once. `villages`: [{q, r}] (any extra fields kept). Deterministic: ties go to the lower (q, r).
 */
export function cartLinks(villages, maxD = CART_MAX_HEX) {
  const list = [...(villages ?? [])].filter(v => Number.isInteger(v?.q) && Number.isInteger(v?.r)).sort((a, b) => a.q - b.q || a.r - b.r);
  const seen = new Set(), out = [];
  for (const a of list) {
    let best = null, bd = Infinity;
    for (const b of list) { if (b === a) continue; const d = hexDist(a, b); if (d >= 1 && d <= maxD && d < bd) { best = b; bd = d; } }
    if (!best) continue;
    const [x, y] = keyOf(a.q, a.r) < keyOf(best.q, best.r) ? [a, best] : [best, a], k = `${keyOf(x.q, x.r)}:${keyOf(y.q, y.r)}`;
    if (!seen.has(k)) { seen.add(k); out.push([x, y]); }
  }
  return out;
}

/** The hex centres from a to b, both included (cube lerp, rounded): the line a cart follows. */
function hexLine(a, b) {
  const n = hexDist(a, b), out = [];
  for (let i = 0; i <= n; i++) {
    const k = n ? i / n : 0, qf = a.q + (b.q - a.q) * k + 1e-6, rf = a.r + (b.r - a.r) * k + 1e-6, sf = -qf - rf;
    let q = Math.round(qf), r = Math.round(rf);
    const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(Math.round(sf) - sf);
    if (dq > dr && dq > ds) q = -r - Math.round(sf); else if (dr > ds) r = -q - Math.round(sf);
    out.push({ q, r });
  }
  return out;
}

/**
 * Where a walker is at time `T` (pure): it stands at `a`, walks to `b`, stands there, walks back — one trip every `per`
 * seconds, its own phase from `seed` (0..1). `pause`: the share of the trip spent standing at each end.
 * Returns {x, y, moving, face (1 right, −1 left), step (0..1 of the leg, for the stride)}.
 */
export function walkerAt(T, a, b, seed, per, pause = 0.2) {
  const f = frac(T / per + seed), walk = (1 - 2 * pause) / 2;
  let k, moving = true, dir = 1;
  if (f < pause) { k = 0; moving = false; }
  else if (f < pause + walk) k = (f - pause) / walk;
  else if (f < 2 * pause + walk) { k = 1; moving = false; }
  else { k = 1 - (f - 2 * pause - walk) / walk; dir = -1; }
  const e = k * k * (3 - 2 * k) * 0.25 + k * 0.75;   // (a little slower at the start and the end of a leg)
  const dx = (b.x - a.x) * dir;
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, moving, face: dx < 0 ? -1 : 1, step: frac(T * 2.2 + seed * 7) };
}

// ------------------------------------------------------------------ the sprites (made once, stamped with drawImage)
const SPRITE_PX = 32;
let sprites = null;
function makeSprites() {
  if (sprites !== null) return sprites;
  sprites = false;
  try {
    const canvas = (w, h) => { const c = globalThis.OffscreenCanvas ? new globalThis.OffscreenCanvas(w, h) : globalThis.document?.createElement?.('canvas') ?? null; if (!c) return [null, null]; c.width = w; c.height = h; return [c, c.getContext?.('2d') ?? null]; };
    const out = {};
    // a hearth light: a warm soft dot (a lit window / doorway)
    { const [c, g] = canvas(SPRITE_PX, SPRITE_PX); if (!g?.createRadialGradient) return sprites;
      const h = SPRITE_PX / 2, gr = g.createRadialGradient(h, h, 0, h, h, h);
      gr.addColorStop(0, 'rgba(255,236,170,1)'); gr.addColorStop(0.25, 'rgba(255,196,96,0.85)'); gr.addColorStop(1, 'rgba(255,150,40,0)');
      g.fillStyle = gr; g.fillRect(0, 0, SPRITE_PX, SPRITE_PX); out.light = c; }
    // a thin smoke puff
    { const [c, g] = canvas(SPRITE_PX, SPRITE_PX); if (!g?.createRadialGradient) return sprites;
      const h = SPRITE_PX / 2, gr = g.createRadialGradient(h, h, 0, h, h, h);
      gr.addColorStop(0, 'rgba(244,240,232,0.9)'); gr.addColorStop(0.6, 'rgba(226,220,210,0.45)'); gr.addColorStop(1, 'rgba(210,204,194,0)');
      g.fillStyle = gr; g.fillRect(0, 0, SPRITE_PX, SPRITE_PX); out.puff = c; }
    sprites = out;
  } catch { sprites = false; }
  return sprites;
}

/** Clothes: linen, rust, ochre, moss, bark, plum — never a nation's colour (a villager is nobody's banner). */
export const CLOTHES = Object.freeze(['#efe6cf', '#c4573a', '#d9a43c', '#6f8f45', '#8a5a3c', '#8a5a7a', '#e2d2a8']);
const SKIN = '#f0cfa4', DARK = 'rgba(34,24,16,0.9)', SHADOW = 'rgba(20,16,10,0.28)';

/** One villager at (x, y) (its feet): a shadow, a dark outline, legs that stride while it walks, a body, a head; `h` its height. */
// (char-motion, demo only behind its switch, Q-CM-7 (a): a walking villager bobs with its stride, one that stands sways a
//  little; null = as before. `cmT` is this frame's clock, set by paintVillageLife only while the motion is on and full.
//  The motion (people/charmotion.mjs, the same lazy chunk) says whether it is on through setVillageLifeMotion: no import here.
//  `figure` stays exported, as main does, so a caller with the motion off draws the same villager.)
let cmT = null, cmOn = null;
/** (char-motion) `fn() → boolean`: whether the characters' motion is on; null (the default) = villagers as before. */
export function setVillageLifeMotion(fn) { cmOn = typeof fn === 'function' ? fn : null; }
export function figure(ctx, x, y, h, cloth, moving, step, load) {
  if (cmT !== null) { if (moving) y -= Math.abs(Math.sin(step * TAU)) * h * 0.12; else x += Math.sin(cmT * 1.7 + x * 0.37) * h * 0.06; }
  const w = h * 0.42, o = Math.max(0.5, h * 0.09);
  ctx.fillStyle = SHADOW; ctx.fillRect(x - w * 0.8, y - h * 0.06, w * 1.6, h * 0.14);
  // the outline first (reads on pale and dark ground)
  ctx.fillStyle = DARK;
  ctx.fillRect(x - w / 2 - o, y - h - o, w + 2 * o, h + o);
  // legs: apart and together while it walks
  const s = moving ? Math.sin(step * TAU) * w * 0.3 : 0;
  ctx.fillStyle = '#4a3a2a';
  ctx.fillRect(x - w * 0.42 + s, y - h * 0.36, w * 0.34, h * 0.36);
  ctx.fillRect(x + w * 0.08 - s, y - h * 0.36, w * 0.34, h * 0.36);
  ctx.fillStyle = cloth; ctx.fillRect(x - w / 2, y - h * 0.74, w, h * 0.42);
  ctx.fillStyle = SKIN; ctx.fillRect(x - w * 0.36, y - h, w * 0.72, h * 0.26);
  // a bundle on the back on the way home, a basket at a market
  if (load) { ctx.fillStyle = DARK; ctx.fillRect(x - w * 1.05, y - h * 0.86, w * 0.62, h * 0.42); ctx.fillStyle = load; ctx.fillRect(x - w * 0.98, y - h * 0.8, w * 0.48, h * 0.3); }
}

/** A cart at (x, y) facing `face`: a draught ox ahead, the box with its load, two wheels. `s`: the cart's length. */
export function cart(ctx, x0, y, s, face, step, moving) {
  // (facing left: the same picture mirrored about its middle)
  if (face < 0) { ctx.save?.(); ctx.translate?.(2 * x0, 0); ctx.scale?.(-1, 1); }
  // (char-motion: a cart on the move jolts over the ruts — twice the bob, never below the axle line)
  const x = x0, h = s * 0.42, bob = moving ? Math.sin(step * TAU * 2) * s * 0.02 * (cmT !== null ? 2 : 1) : 0;
  ctx.fillStyle = DARK; ctx.fillRect(x - s / 2 - 1, y - h - 1 + bob, s + 2, h * 0.75 + 2);
  ctx.fillStyle = '#8b6338'; ctx.fillRect(x - s / 2, y - h * 0.75 + bob, s * 0.62, h * 0.45);                 // the box
  ctx.fillStyle = '#d9c79a'; ctx.fillRect(x - s / 2 + s * 0.05, y - h + bob, s * 0.5, h * 0.3);                // sacks
  ctx.fillStyle = '#6e5a46'; ctx.fillRect(x + s * 0.14, y - h * 0.62, s * 0.34, h * 0.36);                       // the ox
  ctx.fillRect(x + s * 0.42, y - h * 0.72, s * 0.1, h * 0.2);                                                    // its head
  ctx.fillStyle = '#2e241a';
  ctx.fillRect(x - s * 0.42, y - h * 0.28, s * 0.14, h * 0.28); ctx.fillRect(x - s * 0.06, y - h * 0.28, s * 0.14, h * 0.28);   // wheels
  if (face < 0) ctx.restore?.();
}

/** Per-frame figures (the probe and the tests read them). */
const stat = { density: 1, ms: 0, villages: 0, walkers: 0, buyers: 0, carts: 0, lights: 0, puffs: 0, markets: 0, links: 0, hidden: 0, frames: 0, slow: 0, mode: null, pausedAt: 0 };
const DENSITY_MIN = 0.125, PAUSE_FRAMES = 600, RECOVER_FRAMES = 300;

/**
 * Village life of this frame, over the villages and under the hosts. `st`: fx.onPaint's state + `plots` ([{p, q, tile,
 * item, copies}] | null: the own village's building plots), `selected` ({p, q, idx} | null), `tokens` ([{x, y}] | null:
 * where the hosts were drawn), `density` (the budget's share, default 1). Returns how many figures it drew.
 */
export function paintVillageLife(ctx, st) {
  const still = st.mode !== 'full', density = st.density ?? 1;
  stat.villages = 0; stat.walkers = 0; stat.buyers = 0; stat.carts = 0; stat.lights = 0; stat.puffs = 0; stat.markets = 0; stat.links = 0; stat.hidden = 0;
  if (st.mode === 'off' || !(density > 0)) return 0;
  const T = st.t ?? 0, px = st.px ?? 1, tiles = st.tiles ?? [], sel = st.selected ?? null;
  cmT = !still && cmOn?.() ? T : null;
  // 1. the land a mark may stand on: in sight, not water, not kept, not the selected tile, not under a host
  const byId = new Map(), open = new Set(), lives = [], own = [];
  const blocked = new Set(), wet = new Set(), hostPts = [];
  for (const tok of st.tokens ?? []) {
    if (!Number.isFinite(tok?.x) || !Number.isFinite(tok?.y)) continue;
    if (!inView(st, tok.x, tok.y, R * 3)) continue;
    // (a ring around each host's figure, not its whole tile: the viewer's hosts stand in front of their own village's
    //  houses, map/plates.mjs HERO, and the village keeps its life around them)
    hostPts.push(tok.x, tok.y);
  }
  for (const t of tiles) {
    if (!visible(t)) continue;
    const key = keyOf(t.q, t.r);
    if (t.p !== undefined) byId.set(`${t.p},${t.pq},${t.idx}`, t);
    const mine = !!sel && t.idx === sel.idx && t.p === sel.p && t.pq === sel.q;
    if (t.name === 'water') wet.add(key);
    if (mine || blocked.has(key) || t.name === 'water' || kept(t)) { blocked.add(key); continue; }
    open.add(key);
    if (t.hero && isVillage(t)) own.push(t);
    if (!inView(st, t.x, t.y, R * 2)) continue;
    const life = lifeOf(t);
    if (life) lives.push(t, life);
  }
  // the own village's building plots: where its villagers walk to, and its markets
  const plotTiles = [], markets = [];
  for (const x of Array.isArray(st.plots) ? st.plots : []) {
    const t = byId.get(`${x?.p},${x?.q},${x?.tile}`);
    if (!t || !open.has(keyOf(t.q, t.r))) continue;
    plotTiles.push(t);
    if (x.item === MARKET_ITEM && (x.copies?.length ?? 0) > 0 && inView(st, t.x, t.y, R * 2)) markets.push(t);
  }
  for (let j = 0; j < lives.length; j += 2) if (lives[j + 1].market) markets.push(lives[j]);
  const ok = (x, y) => {
    if (!open.has(keyUnder(x, y))) { stat.hidden++; return false; }
    // (a host's figure stands up from its point: the box is taller above it than below; a mark's feet within it are not drawn)
    for (let i = 0; i < hostPts.length; i += 2) { const dx = x - hostPts[i], dy = y - hostPts[i + 1]; if (Math.abs(dx) < HOST_CLEAR.x * R && dy > -HOST_CLEAR.up * R && dy < HOST_CLEAR.down * R) { stat.hidden++; return false; } }
    return true;
  };
  // the budget's share: a village keeps a walker k only when its hash is under the share (the same ones go first)
  const keep = (t, k, salt) => density >= 1 || unit(t.q + k * 7, t.r, salt) < density;
  // (a villager is about half a house tall: stylised, so it reads at the normal zoom — at 0.15 R it was 4 screen px)
  const H = Math.max(6 * px, FIGURE_H * R);
  let figs = 0, glows = 0;
  const sp = makeSprites() || null;
  ctx.globalCompositeOperation = 'source-over';

  // 2. lights (steady under reduced motion) and thin smoke (full motion only), scaled by the village's size
  for (let j = 0; j < lives.length && glows < MAX_GLOWS; j += 2) {
    const t = lives[j], life = lives[j + 1];
    if (isVillage(t)) stat.villages++;
    const ring = R * (t.hero ? 0.62 : 0.46);
    for (let k = 0; k < life.lights && glows < MAX_GLOWS; k++) {
      if (!keep(t, k, TILELIFE_SALT.share)) continue;
      const a = unit(t.q, t.r, TILELIFE_SALT.light + k) * TAU, x = t.x + Math.cos(a) * ring * 0.85, y = t.y + Math.sin(a) * ring * FLATTEN * 0.7 - R * 0.06;
      if (!ok(x, y)) continue;
      const fl = still ? 0.75 : 0.62 + 0.18 * Math.sin(T * (2.1 + k * 0.37) + a * 5) + 0.08 * Math.sin(T * 7.3 + k);
      const s = Math.max(6 * px, R * 0.28);
      ctx.globalAlpha = Math.min(0.95, fl * 1.15);
      if (sp?.light) ctx.drawImage(sp.light, x - s / 2, y - s / 2, s, s);
      else { ctx.fillStyle = 'rgb(255,200,110)'; ctx.fillRect(x - s / 6, y - s / 6, s / 3, s / 3); }
      glows++; stat.lights++;
    }
    if (still) continue;
    for (let k = 0; k < life.puffs && glows < MAX_GLOWS; k++) {
      if (!keep(t, k, TILELIFE_SALT.share + 1)) continue;
      const a = unit(t.q, t.r, TILELIFE_SALT.puff + k) * TAU, x0 = t.x + Math.cos(a) * ring * 0.7, y0 = t.y + Math.sin(a) * ring * FLATTEN * 0.6 - R * 0.22;
      for (let i = 0; i < 3 && glows < MAX_GLOWS; i++) {
        const f = frac(T * 0.22 + i / 3 + unit(t.q, t.r, TILELIFE_SALT.puff + 9 + k));
        const x = x0 + f * f * R * 0.3, y = y0 - f * R * 0.75, s = R * (0.08 + 0.16 * f);
        if (!ok(x, y + R * 0.2)) continue;
        ctx.globalAlpha = Math.sin(Math.min(1, f * 6) * Math.PI / 2) * (1 - f) * 0.55;
        if (sp?.puff) ctx.drawImage(sp.puff, x - s, y - s, s * 2, s * 2);
        glows++; stat.puffs++;
      }
    }
  }
  ctx.globalAlpha = 1;

  // 3. villagers: between two houses of their village, or (the own village) out to a building's tile and home again
  const plotsNear = t => plotTiles.filter(u => u !== t && hexDist(u, t) <= 2);
  for (let j = 0; j < lives.length && figs < MAX_FIGURES; j += 2) {
    const t = lives[j], life = lives[j + 1];
    if (!life.walkers) continue;
    const ring = R * (t.hero ? 0.55 : 0.42), near = t.hero ? plotsNear(t) : [];
    for (let k = 0; k < life.walkers && figs < MAX_FIGURES; k++) {
      if (!keep(t, k, TILELIFE_SALT.share + 2)) continue;
      const u0 = unit(t.q, t.r, TILELIFE_SALT.walker + k), u1 = unit(t.q, t.r, TILELIFE_SALT.stop + k);
      const a0 = u0 * TAU, a1 = a0 + Math.PI * (0.6 + 0.8 * u1);
      const A = { x: t.x + Math.cos(a0) * ring, y: t.y + Math.sin(a0) * ring * FLATTEN * 0.8 + R * 0.12 };
      let B = { x: t.x + Math.cos(a1) * ring, y: t.y + Math.sin(a1) * ring * FLATTEN * 0.8 + R * 0.12 }, load = null;
      // (every second walker of the own village goes out to one of its buildings' tiles, when one is near)
      if (near.length && k % 2 === 1) { const p = near[Math.floor(unit(t.q, t.r, TILELIFE_SALT.plot + k) * near.length)]; B = { x: p.x + (u1 - 0.5) * R * 0.4, y: p.y + R * 0.18 }; load = '#c8a868'; }
      const len = Math.hypot(B.x - A.x, (B.y - A.y) / FLATTEN) / R, per = 6 + len * 9 + 4 * unit(t.q, t.r, TILELIFE_SALT.pace + k);
      const w = still ? { ...A, moving: false, face: 1, step: 0 } : walkerAt(T, A, B, u1, per, 0.18);
      if (!ok(w.x, w.y)) continue;
      figure(ctx, w.x, w.y, H, CLOTHES[Math.floor(unit(t.q, t.r, TILELIFE_SALT.cloth + k) * CLOTHES.length)], w.moving, w.step, load && w.face * (B.x - A.x) < 0 ? load : null);
      figs++; stat.walkers++;
    }
  }

  // 4. market bustle: buyers milling around the stalls, each stepping between two spots close together, some with a basket
  for (const t of markets) {
    if (figs >= MAX_FIGURES) break;
    stat.markets++;
    for (let k = 0; k < BUYERS && figs < MAX_FIGURES; k++) {
      if (!keep(t, k, TILELIFE_SALT.share + 3)) continue;
      const u0 = unit(t.q, t.r, TILELIFE_SALT.buyer + k), u1 = unit(t.q, t.r, TILELIFE_SALT.buyer + 20 + k);
      const cx = t.x + (u0 - 0.5) * R * 0.9, cy = t.y + (u1 - 0.5) * R * 0.5 * FLATTEN + R * 0.22;
      const A = { x: cx - R * 0.12, y: cy }, B = { x: cx + R * 0.12, y: cy + (u0 - 0.5) * R * 0.1 };
      const w = still ? { ...A, moving: false, face: 1, step: 0 } : walkerAt(T, A, B, u0, 2.5 + 2 * u1, 0.3);
      if (!ok(w.x, w.y)) continue;
      figure(ctx, w.x, w.y, H * 0.95, CLOTHES[(k + Math.floor(u1 * 7)) % CLOTHES.length], w.moving, w.step, k % 2 ? '#b07a3a' : null);
      figs++; stat.buyers++;
    }
  }

  // 5. carts between the viewer's own villages (full motion only): along the straight hex line, a stop at each end
  if (!still && own.length > 1) {
    const links = cartLinks(own);
    stat.links = links.length;
    for (const [a, b] of links) {
      if (figs >= MAX_FIGURES) break;
      if (!keep(a, 0, TILELIFE_SALT.cart)) continue;
      const line = hexLine(a, b);
      // (no cart where the line crosses water or land out of sight: it would drive through a lake; a host or a camp on
      //  the way only hides it while it passes)
      if (line.some(h => { const k = keyOf(h.q, h.r); return wet.has(k) || (!open.has(k) && !blocked.has(k)); })) continue;
      const pts = line.map(h => { const c = project(h.q, h.r); return { x: c.x, y: c.y + R * 0.3 }; });
      const n = pts.length - 1, per = n * 2 * 2.6 + 6, seed = unit(a.q, a.r, TILELIFE_SALT.cart + 1);
      const w = walkerAt(T, { x: 0, y: 0 }, { x: n, y: 0 }, seed, per, 0.12);
      const i = Math.min(n - 1, Math.floor(w.x)), f = w.x - i, P = pts[i], Q = pts[i + 1];
      const x = P.x + (Q.x - P.x) * f, y = P.y + (Q.y - P.y) * f;
      if (!inView(st, x, y, R) || !ok(x, y)) continue;
      cart(ctx, x, y, Math.max(9 * px, R * 0.46), w.face * (Q.x < P.x ? -1 : 1), w.step, w.moving);
      figs++; stat.carts++;
    }
  }
  return figs;
}

// ------------------------------------------------------------------ the engine
/** The figures of the last frames: {density, ms, villages, walkers, buyers, carts, lights, puffs, markets, links, hidden (marks not drawn: kept clear), frames, slow, mode}. */
export const villageLifeStats = () => ({ ...stat });

/**
 * Put village life on an engine (fx/engine.mjs `fx`): its 'over' painter. `plots()` → the own village's building plots
 * or null; `selected()` → the selected tile {p, q, idx} or null; `tokens()` → where the hosts were drawn ([{x, y}], the
 * map's art.tokens of the last frame) or null; `now()` the budget's clock. Returns {off(), stats(), enable(on)}.
 */
export function installVillageLife(fx, { plots = () => null, selected = () => null, tokens = () => null, now = () => globalThis.performance?.now?.() ?? Date.now(), budget = BUDGET_MS } = {}) {
  if (!fx || typeof fx.onPaint !== 'function') return { off() {}, stats: villageLifeStats, enable() {} };
  Object.assign(stat, { density: 1, ms: 0, villages: 0, walkers: 0, buyers: 0, carts: 0, lights: 0, puffs: 0, markets: 0, links: 0, hidden: 0, frames: 0, slow: 0, mode: null, pausedAt: 0 });
  const hidden = () => { try { return !!globalThis.document?.hidden; } catch { return false; } };
  const on = st => enabled && st.mode !== 'off' && st.zoom * R >= TILELIFE_MIN_R && st.size?.width > 0 && !hidden();
  const read = f => { try { return f(); } catch { return null; } };
  let timer = null, last = 0, enabled = true;
  const again = st => {
    last = now();
    if (st.mode !== 'full' || timer || !globalThis.setTimeout) return;
    const wake = () => { timer = null; const quiet = now() - last; if (quiet >= TILELIFE_FRAME_MS - 8) st.invalidate?.(); else timer = globalThis.setTimeout(wake, TILELIFE_FRAME_MS - quiet); };
    timer = globalThis.setTimeout(wake, TILELIFE_FRAME_MS);
  };
  const offPaint = fx.onPaint('over', (ctx, st) => {
    if (!on(st)) { stat.mode = st.mode; stat.villages = 0; stat.walkers = 0; stat.buyers = 0; stat.carts = 0; stat.lights = 0; stat.puffs = 0; stat.markets = 0; return 0; }
    const t0 = now();
    let n = 0;
    if (stat.density > 0) n = paintVillageLife(ctx, { ...st, plots: read(plots), selected: read(selected), tokens: read(tokens), density: stat.density });
    const spent = now() - t0;
    stat.mode = st.mode; stat.frames++;
    stat.ms = stat.ms * 0.85 + Math.min(spent, budget * 2) * 0.15;
    // the budget (map/tileweather.mjs's): over it life halves, at the floor none for PAUSE_FRAMES frames, and a share
    // comes back only after RECOVER_FRAMES frames well under it (no blinking between shares)
    if (stat.ms > budget && stat.density > 0) { stat.density = stat.density > DENSITY_MIN ? stat.density / 2 : 0; stat.slow++; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; }
    else if (!stat.density) { if (stat.frames - stat.pausedAt >= PAUSE_FRAMES) { stat.density = DENSITY_MIN; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; } }
    else if (stat.density < 1 && stat.ms < budget * 0.4 && stat.frames - stat.pausedAt >= RECOVER_FRAMES) { stat.density = Math.min(1, stat.density * 2); stat.pausedAt = stat.frames; }
    if (n || stat.lights) again(st);
    return n;
  });
  return {
    off() { offPaint(); if (timer) globalThis.clearTimeout?.(timer); timer = null; },
    stats: villageLifeStats,
    enable(b) { enabled = !!b; },
  };
}
