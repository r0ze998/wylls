// Ambient tile effects (tile-fx; r0ze 2026-12-08 19:59 「てかタイル、上のデザイン、演出。増やしていこう」): the land itself
// moves a little at the near view — lava that glows and throws embers, mist that drifts over the crystal land and the
// swamp, crystals that glint, rings that open on the ponds, birds over the woods, smoke from camps, and the win
// paths' buildings lit (an observatory's lamp, a lighthouse's beam, a market's flags, a council's torches).
//
// VISUAL ONLY. Nothing here reads or writes a rule, a number or the world: it reads what the map's model already put on
// a tile (terrain `name`, `camp`, the path art `path`, tile-props' `tp`, tile-art's look `lk`) and the effects clock.
// It is never the only sign of anything.
//
// The same machinery as idle life (fx/idle.mjs), on the same engine:
//   - two painters on fx.onPaint: 'ground' (on the land, under what stands on it: lava glow, pond ripples, fire light) and
//     'over' (over the props, under the hosts: embers, smoke, mist, glints, beams, flags, birds, snow);
//   - stateless: every mark is a function of the effects clock and the tile's own coordinates (tileHash, the tile-art
//     contract; this file's salts 400..499) — no particle pool, no update loop, nothing to do for a tile out of view;
//   - only tiles in view and in sight (not cloud, not unopened / distant fog, surveyed at L3) — the rest costs a test;
//   - full motion: everything; reduced motion: the static glows only (no travel, no flicker, no frame asked);
//     effects off: nothing at all; a hidden page or a far view (hex under TILEFX_MIN_R screen px): nothing;
//   - frames: none of its own when idle life is asking already (fx/idle.mjs asks one about every IDLE_FRAME_MS while it
//     shows); its own timer asks at the same pace only while something of this file is on screen and nothing painted;
//   - a frame budget: both painters time themselves; when their mean passes BUDGET_MS the share of tiles that carry an
//     effect halves (down to an eighth, then none for PAUSE_FRAMES frames), and doubles back only after RECOVER_FRAMES
//     frames under 40 % of it (no blinking between shares);
//   - soft shapes are pre-rendered once into small sprites (a radial glow, a puff, a mist bank) and stamped with
//     drawImage: no gradient is made per frame (MDN "Optimizing canvas": pre-render similar primitives).
//
//   tileFxKinds(t, biome)       → the effect kinds of one tile ([] for most): pure, for tests and the probe
//   paintTileFxGround(ctx, st)  → how many tiles it drew on (st as fx.onPaint gives it, + st.biomeAt optional)
//   paintTileFxOver(ctx, st)    → the same, over the props
//   installTileFx(fx, opts)     → put both painters on an engine; returns {off(), stats(), kinds(t), enable(on)}
//   setTileFxBiome(fn)          fn(q, r) → tile-art's biome ('temperate' | 'sand' | 'snow' | 'ash' | 'mist' | 'swamp');
//                               without it a tile's own look (`t.lk.b`, tile-art #608) is read, else terrain only
import { RADIUS, FLATTEN } from '../../map.mjs';

const R = RADIUS, TAU = Math.PI * 2;
/** Effects are drawn from this many screen px of hex radius: a little under idle life's (fx/idle.mjs IDLE_MIN_R 34, about
 *  zoom 0.8), so a phone's normal zoom (0.75 → 33 px) has them too; the far view (a bitmap) never does. */
export const TILEFX_MIN_R = 30;
/** The longest the land stands still while these effects show, ms (fx/idle.mjs IDLE_FRAME_MS). */
export const TILEFX_FRAME_MS = 160;
/** Both painters together, mean ms a frame, before the share of effect tiles is halved (brief: ≤ 1.5 ms at 1440×900). */
export const BUDGET_MS = 1.5;
/** This file's salts in the shared tileHash contract (inbox 2026-12-08-1850: tile-art 1..7, props 100..199, edges 200..219, paths 300..399). */
export const TILEFX_SALT = Object.freeze({ phase: 400, spot: 401, spot2: 402, birds: 403, density: 404, wisp: 405, glint: 406, ripple: 407 });

/** Shared per-tile hash (tile-art's contract, own copy): 32-bit, world tile coords + salt. */
export function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
const unit = (q, r, salt) => tileHash(q, r, salt) / 4294967296;
const frac = x => x - Math.floor(x);

/** What a biome of tile-art's adds (map/tilelook.mjs biomeAt). Temperate land has none of its own. */
export const BIOME_FX = Object.freeze({ ash: 'lava', mist: 'mist', swamp: 'swamp', snow: 'snow', sand: 'dust' });
/** tile-props' sprites (map/tileprops.mjs TILE_PROPS ids, #609) that carry an effect where they stand. */
export const PROP_FX = Object.freeze({ campfire: 'fire', camp: 'fire', beastden: 'fire', vent: 'vent', crystal_blue: 'glint', crystal_violet: 'glint', crystal_amber: 'glint', glowshrooms: 'spore', fountain: 'spray', obsidian: 'glint',
  // (tiles-all: tile-art-3 #621's props that carry a light — its note: embertree, moonpool, icecave, sunkenshrine)
  crystal_silver: 'glint', embertree: 'smoulder', moonpool: 'glint', icecave: 'lamp', sunkenshrine: 'lamp', basalt: 'smoulder' });
/** The win paths' art (map/pathtiles.mjs PATH_ART; tile-paths' v_* variety) → effect, by id prefix (first match). */
export const PATH_FX = Object.freeze([
  ['library_', 'lamp'], ['v_sci_observatory', 'beacon'], ['v_sci_lab', 'lamp'], ['v_sci_crystal', 'glint'],
  ['work_4_', 'flags'], ['v_eco_market', 'flags'], ['v_eco_caravanserai', 'fire'], ['v_eco_mine', 'lamp'],
  ['marker_', 'beam'], ['v_exp_lighthouse', 'beam'], ['v_exp_outpost', 'fire'], ['v_exp_landmark', 'glint'],
  ['council_', 'torch'], ['v_dip_council', 'torch'], ['v_dip_embassy', 'flags'], ['v_dip_monument', 'glint'],
  ['v_war_siege', 'fire'], ['v_war_scorch', 'smoulder'], ['v_war_fort', 'torch'], ['v_war_tower', 'torch'],
]);
/** Which pass each kind is drawn in (a kind may have a part in both). */
const GROUND_KINDS = new Set(['fish', 'shimmer', 'lava', 'ripple', 'fire', 'vent', 'smoulder', 'lamp', 'beacon', 'torch', 'spore']);
const OVER_KINDS = new Set(['blink', 'lava', 'mist', 'swamp', 'snow', 'dust', 'fire', 'vent', 'smoulder', 'glint', 'spray', 'spore', 'lamp', 'beacon', 'beam', 'flags', 'torch', 'birds', 'wisp', 'crater']);
/** Kinds drawn in reduced motion: still glows only. */
const STILL_KINDS = new Set(['blink', 'lava', 'fire', 'vent', 'smoulder', 'lamp', 'beacon', 'torch', 'spore', 'crater']);

const pathFxOf = id => { for (const [pre, k] of PATH_FX) if (id.startsWith(pre)) return k; return null; };
const visible = t => !t.cloud && t.fog !== 'unopened' && t.fog !== 'distant' && (t.lv === undefined || t.lv >= 3);
const inView = (st, x, y, pad) => Math.abs(x - st.view.x) < st.size.width / 2 / st.zoom + pad && Math.abs(y - st.view.y) < st.size.height / 2 / st.zoom + pad;

let biomeFn = null;
/** tile-art's biomeAt (or null): the biome effects follow it. */
export function setTileFxBiome(fn) { biomeFn = typeof fn === 'function' ? fn : null; }
let waterFn = null;
/** tile-water's anchors of a water tile (map/tilewater.mjs waterFxFor: fish, glints, a buoy's lamp), or null: none. */
export function setTileFxWater(fn) { waterFn = typeof fn === 'function' ? fn : null; }
const biomeOf = (t, st) => { const f = st?.biomeAt ?? biomeFn; try { return f ? f(t.q, t.r) : t.lk?.b || 'temperate'; } catch { return 'temperate'; } };

/**
 * The effect kinds of one tile, as anchors `{k, x, y}` (x, y in hex radii from the tile's centre). Pure. A village's
 * tile has none (the village painter and idle life's chimney smoke own it).
 */
export function tileFxKinds(t, biome = 'temperate') {
  const out = [];
  if (!t || t.cloud || (t.site !== undefined && t.state)) return out;
  // (fix-631: a tile of the demo's open sea outside its effect share lies still — map/tilesea.mjs SEA_FX_SHARE)
  if (t.fxStill) return out;
  const b = BIOME_FX[biome];
  if (b && t.name !== 'water') out.push({ k: b, x: 0, y: 0 });
  if (biome === 'ash' && t.name === 'mountain') out.push({ k: 'crater', x: 0, y: -0.55 });
  if (t.name === 'water' && unit(t.q, t.r, TILEFX_SALT.ripple) < 0.6) out.push({ k: 'ripple', x: 0, y: 0 });
  if (t.name === 'water' && waterFn) for (const a of waterFn(t, biome)) out.push(a);
  if (t.name === 'forest' && !b && unit(t.q, t.r, TILEFX_SALT.birds) < 0.1) out.push({ k: 'birds', x: 0, y: -0.4 });
  if (t.name === 'mountain' && biome !== 'ash' && unit(t.q, t.r, TILEFX_SALT.wisp) < 0.35) out.push({ k: 'wisp', x: 0.1, y: -0.6 });
  if (t.camp) out.push({ k: 'fire', x: 0, y: 0.05 });
  for (const it of [...(t.tp?.tall ?? []), ...(t.tp?.flat ?? [])]) { const k = PROP_FX[it?.id]; if (k) out.push({ k, x: it.x ?? 0, y: (it.y ?? 0) - (k === 'glint' ? 0.35 : 0) }); }
  for (const id of t.path ?? []) { const k = pathFxOf(String(id)); if (k) out.push({ k, x: 0, y: k === 'beam' || k === 'beacon' ? -0.75 : -0.15 }); }
  return out;
}

// ------------------------------------------------------------------ the sprites (made once, stamped with drawImage)
const SPRITE_PX = 64;
let sprites = null;
function makeSprites() {
  if (sprites !== null) return sprites;
  sprites = false;
  const doc = globalThis.document;
  const canvas = () => { try { return globalThis.OffscreenCanvas ? new globalThis.OffscreenCanvas(SPRITE_PX, SPRITE_PX) : doc?.createElement?.('canvas') ?? null; } catch { return null; } };
  const radial = stops => {
    const c = canvas(); if (!c) return null;
    c.width = SPRITE_PX; c.height = SPRITE_PX;
    const g = c.getContext?.('2d'); if (!g?.createRadialGradient) return null;
    const h = SPRITE_PX / 2, gr = g.createRadialGradient(h, h, 0, h, h, h);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr; g.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
    // (perf-tiles: handed on as an ImageBitmap where the canvas can give one up — the same pixels, a cheaper source to stamp)
    try { return typeof c.transferToImageBitmap === 'function' ? c.transferToImageBitmap() : c; } catch { return c; }
  };
  const s = {
    // (tiles-all, owner 22:11: lava 30 % less bright — the glow's alphas × 0.7, as the ground's baked lava: tilelook LAVA_DIM)
    lava: radial([[0, 'rgba(255,170,60,0.665)'], [0.35, 'rgba(255,96,24,0.385)'], [1, 'rgba(200,40,10,0)']]),
    fire: radial([[0, 'rgba(255,236,170,1)'], [0.25, 'rgba(255,170,60,0.8)'], [0.6, 'rgba(240,90,20,0.3)'], [1, 'rgba(200,50,10,0)']]),
    lamp: radial([[0, 'rgba(255,250,220,1)'], [0.3, 'rgba(255,226,140,0.6)'], [1, 'rgba(255,200,90,0)']]),
    cool: radial([[0, 'rgba(235,250,255,1)'], [0.3, 'rgba(150,220,255,0.6)'], [1, 'rgba(120,170,255,0)']]),
    spore: radial([[0, 'rgba(220,255,170,1)'], [0.35, 'rgba(140,240,140,0.5)'], [1, 'rgba(80,200,120,0)']]),
    puff: radial([[0, 'rgba(236,232,224,0.9)'], [0.6, 'rgba(214,208,198,0.55)'], [1, 'rgba(200,194,184,0)']]),
    dark: radial([[0, 'rgba(70,64,60,0.85)'], [0.6, 'rgba(60,56,52,0.45)'], [1, 'rgba(50,46,44,0)']]),
    // (tiles-all, owner 22:11: the mist land is grey-teal, not purple — its banks too)
    mist: radial([[0, 'rgba(226,240,236,0.85)'], [0.55, 'rgba(206,226,222,0.45)'], [1, 'rgba(196,218,214,0)']]),
    marsh: radial([[0, 'rgba(214,232,212,0.8)'], [0.55, 'rgba(196,220,196,0.4)'], [1, 'rgba(186,212,188,0)']]),
  };
  if (Object.values(s).every(Boolean)) sprites = s;
  return sprites;
}
/** A soft round stamp of `name` at (x, y), radius r (world px), with alpha a; `sy` flattens it. Falls back to an arc. */
function stamp(ctx, name, x, y, r, a, sy = 1) {
  if (!(a > 0.01) || !(r > 0)) return;
  const sp = sprites?.[name];
  ctx.globalAlpha = Math.min(1, a);
  if (sp) ctx.drawImage(sp, x - r, y - r * sy, r * 2, r * 2 * sy);
  else { ctx.fillStyle = 'rgba(255,200,120,0.4)'; ctx.beginPath(); ctx.ellipse?.(x, y, r * 0.6, r * 0.6 * sy, 0, 0, TAU); ctx.fill(); }
}

// ------------------------------------------------------------------ the painters
const kindsCache = new WeakMap();
function kindsOf(t, st) {
  const b = biomeOf(t, st), c = kindsCache.get(t);
  if (c && c.b === b && c.tp === t.tp && c.path === t.path && c.wk === t.wk && c.wf === waterFn) return c.list;
  const list = tileFxKinds(t, b);
  kindsCache.set(t, { b, tp: t.tp, path: t.path, wk: t.wk, wf: waterFn, list });
  return list;
}

/** Per-frame figures (the probe and the tests read them): density share, mean ms, tiles drawn. */
const stat = { density: 1, ms: 0, tiles: 0, frames: 0, slow: 0, mode: null, kinds: {}, pausedAt: 0 };
const DENSITY_MIN = 0.125, PAUSE_FRAMES = 600, RECOVER_FRAMES = 300;

// The tiles of this frame that carry an effect, in view and in sight (after the budget's share): found once by the
// first pass of a frame and reused by the other (same tiles array, clock time and view) — a frame visits the model's
// tiles once, not twice (on the spectator's page that loop is most of the cost: ~1,500 tiles, nearly all without effect).
let frame = { tiles: null, t: NaN, x: NaN, y: NaN, zoom: NaN, density: NaN, mode: null, list: [] };
function frameList(st) {
  const tiles = st.tiles ?? [], v = st.view;
  if (frame.tiles === tiles && frame.t === st.t && frame.x === v.x && frame.y === v.y && frame.zoom === st.zoom && frame.density === stat.density && frame.mode === st.mode) return frame.list;
  const list = [];
  if (stat.density > 0) for (const t of tiles) {
    if (t.cloud || !visible(t) || !inView(st, t.x, t.y, R * 1.5)) continue;
    const kinds = kindsOf(t, st);
    if (!kinds.length) continue;
    // (the budget's share: a tile keeps its effects while its own hash is under the density — the same tiles every frame)
    if (stat.density < 1 && unit(t.q, t.r, TILEFX_SALT.density) >= stat.density) continue;
    list.push(t, kinds);
  }
  frame = { tiles, t: st.t, x: v.x, y: v.y, zoom: st.zoom, density: stat.density, mode: st.mode, list };
  return list;
}

function forTiles(st, pass, fn) {
  const kinds = pass === 'ground' ? GROUND_KINDS : OVER_KINDS, still = st.mode !== 'full', list = frameList(st);
  let n = 0;
  for (let i = 0; i < list.length; i += 2) {
    const t = list[i];
    let drew = false;
    for (const a of list[i + 1]) {
      if (!kinds.has(a.k) || (still && !STILL_KINDS.has(a.k))) continue;
      fn(t, a, t.x + a.x * R, t.y + a.y * R * FLATTEN, still);
      stat.kinds[a.k] = (stat.kinds[a.k] ?? 0) + 1;
      drew = true;
    }
    if (drew) n++;
  }
  return n;
}

const flick = (t, f, seed) => 0.82 + 0.1 * Math.sin(t * f + seed) + 0.08 * Math.sin(t * f * 2.7 + seed * 1.7);

/** On the land: lava's glow, ripples on the ponds, fires' and lamps' light on the ground. */
export function paintTileFxGround(ctx, st) {
  makeSprites();
  const T = st.t ?? 0, px = st.px ?? 1;
  ctx.globalCompositeOperation = 'lighter';
  const n = forTiles(st, 'ground', (t, a, x, y, still) => {
    const ph = unit(t.q, t.r, TILEFX_SALT.phase) * TAU;
    switch (a.k) {
      case 'lava': {
        // two cracks that breathe (seconds-long pulse), each at its own spot; still: a steady glow
        for (let i = 0; i < 2; i++) {
          const sx = (unit(t.q, t.r, TILEFX_SALT.spot + i * 2) - 0.5) * R * 1.0, sy = (unit(t.q, t.r, TILEFX_SALT.spot2 + i * 2) - 0.5) * R * 0.7 * FLATTEN;
          const k = still ? 0.6 : 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(T * 1.3 + ph + i * 2.1));
          stamp(ctx, 'lava', x + sx, y + sy, R * 0.62, k * 0.95, FLATTEN);
        }
        break;
      }
      case 'ripple': {
        // a ring that opens on the pond and fades, now and then (the pond is drawn inside the hex: kept near the centre)
        if (still) break;
        const per = 4 + unit(t.q, t.r, TILEFX_SALT.spot) * 3, k = frac(T / per + ph / TAU);
        if (k > 0.45) break;
        const u = k / 0.45, rx = R * (0.06 + 0.3 * u), sx = (unit(t.q, t.r, TILEFX_SALT.spot2) - 0.5) * R * 0.4;
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = 'rgb(240,250,255)'; ctx.lineWidth = Math.max(1.2 * px, R * 0.035);
        for (const [d, o] of [[0, 0.7], [0.12, 0.4]]) {
          // (LPT-1: the second ring trails the first by d·R and has no size yet while the first is that small — a negative
          //  radius makes ellipse() throw, and the engine then drops the rest of this frame's ground effects)
          const rr = rx - d * R;
          if (!(rr > 0)) continue;
          ctx.globalAlpha = o * (1 - u);
          ctx.beginPath(); ctx.ellipse?.(x + sx, y, rr, rr * FLATTEN * 0.6, 0, 0, TAU); ctx.stroke();
        }
        ctx.globalCompositeOperation = 'lighter';
        break;
      }
      case 'fish': {
        // (tile-water) two fish circle under the surface — dark shapes — and now and then one rises: a ring opens
        if (still) break;
        const u = unit(t.q, t.r, TILEFX_SALT.spot), per = 9 + u * 6, k = frac(T / per + ph / TAU), dir = u < 0.5 ? 1 : -1, rr = R * (0.2 + 0.12 * u);
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgb(16,44,56)';
        for (let i = 0; i < 2; i++) {
          const ang = dir * (k * TAU + i * 0.55) + ph, fx = x + Math.cos(ang) * rr, fy = y + Math.sin(ang) * rr * FLATTEN;
          ctx.globalAlpha = 0.34 - i * 0.08;
          ctx.beginPath(); ctx.ellipse?.(fx, fy, R * (0.085 - i * 0.015), R * 0.028, Math.atan2(Math.cos(ang) * FLATTEN * dir, -Math.sin(ang) * dir), 0, TAU); ctx.fill();
        }
        const j = frac(T / (per * 0.5) + u);
        if (j < 0.22) {
          const o = j / 0.22, ang = dir * (k * TAU) + ph;
          ctx.strokeStyle = 'rgb(240,250,255)'; ctx.lineWidth = Math.max(1.2 * px, R * 0.03); ctx.globalAlpha = 0.6 * (1 - o);
          ctx.beginPath(); ctx.ellipse?.(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * FLATTEN, R * (0.04 + 0.16 * o), R * (0.04 + 0.16 * o) * FLATTEN * 0.6, 0, 0, TAU); ctx.stroke();
        }
        ctx.globalCompositeOperation = 'lighter';
        break;
      }
      case 'shimmer': {
        // (tile-water) the sun on open water: short bright dashes that come and go, each at its own spot
        if (still) break;
        const u = unit(t.q, t.r, TILEFX_SALT.spot2);
        ctx.strokeStyle = 'rgb(255,255,255)'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.2 * px, R * 0.028);
        for (let i = 0; i < 4; i++) {
          const h = frac(u * 5.7 + i * 0.31), per = 2.6 + h * 2.4, k = frac(T / per + h * 3.1);
          if (k > 0.4) continue;
          const o = Math.sin((k / 0.4) * Math.PI), gx = x + (h - 0.5) * R * 1.1, gy = y + (frac(h * 7.3) - 0.5) * R * 0.9 * FLATTEN, half = R * (0.05 + 0.05 * frac(h * 3.3));
          ctx.globalAlpha = 0.55 * o;
          ctx.beginPath(); ctx.moveTo(gx - half, gy); ctx.lineTo(gx + half, gy); ctx.stroke();
        }
        break;
      }
      case 'fire': case 'vent': case 'smoulder': {
        const k = still ? 0.8 : flick(T, 9, ph);
        stamp(ctx, 'fire', x, y + R * 0.1, R * (a.k === 'smoulder' ? 0.5 : 0.75), (a.k === 'smoulder' ? 0.35 : 0.5) * k, FLATTEN);
        break;
      }
      case 'lamp': case 'beacon': case 'torch': stamp(ctx, 'lamp', x, y + R * 0.35, R * 0.7, 0.3 * (still ? 1 : flick(T, a.k === 'torch' ? 8 : 2, ph)), FLATTEN); break;
      case 'spore': stamp(ctx, 'spore', x, y, R * 0.5, 0.35 * (still ? 1 : 0.7 + 0.3 * Math.sin(T * 1.6 + ph)), FLATTEN); break;
      default: break;
    }
  });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return n;
}

/** Over the props: embers, smoke, mist banks, glints, beams, flags, birds, snow, dust. */
export function paintTileFxOver(ctx, st) {
  makeSprites();
  const T = st.t ?? 0, px = st.px ?? 1;
  const n = forTiles(st, 'over', (t, a, x, y, still) => {
    const ph = unit(t.q, t.r, TILEFX_SALT.phase) * TAU, u0 = unit(t.q, t.r, TILEFX_SALT.spot);
    ctx.globalCompositeOperation = 'source-over';
    switch (a.k) {
      case 'blink': {
        // (tile-water) a buoy's lamp: a slow beat (reduced motion: a steady low light)
        const k = still ? 0.45 : 0.25 + 0.75 * Math.max(0, Math.sin(T * 1.4 + ph)) ** 3;
        ctx.globalCompositeOperation = 'lighter';
        stamp(ctx, 'lamp', x, y, R * 0.34, 0.8 * k);
        break;
      }
      case 'lava': case 'vent': {
        // embers rise from the cracks, sway, cool from yellow to red and go out (reduced motion: the ground's glow alone)
        if (still) break;
        const many = a.k === 'vent' ? 10 : 5;
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < many; i++) {
          const h = frac(u0 * 7.31 + i * 0.618), per = 2.2 + h * 1.6, k = frac(T / per + h);
          const sx = a.k === 'vent' ? (h - 0.5) * R * 0.3 : (h - 0.5) * R * 1.1, rise = k * R * (a.k === 'vent' ? 1.3 : 0.9);
          const ex = x + sx + Math.sin(T * 2 + i * 1.7 + ph) * R * 0.06 * k, ey = y + (frac(h * 3.7) - 0.5) * R * 0.5 * FLATTEN - rise;
          const o = Math.sin(k * Math.PI), s = Math.max(2.5 * px, R * 0.075) * (1 - 0.45 * k);
          ctx.globalAlpha = o; ctx.fillStyle = k < 0.4 ? 'rgb(255,230,140)' : k < 0.7 ? 'rgb(255,150,60)' : 'rgb(230,70,30)';
          ctx.fillRect(ex - s / 2, ey - s / 2, s, s);
        }
        if (a.k === 'vent') smoke(ctx, T, x, y - R * 0.3, ph, 4, 0.75, 'dark');
        break;
      }
      case 'crater': {
        ctx.globalCompositeOperation = 'lighter';
        stamp(ctx, 'lava', x, y, R * 0.45, still ? 0.55 : 0.4 + 0.25 * Math.sin(T * 1.1 + ph), FLATTEN);
        ctx.globalCompositeOperation = 'source-over';
        if (!still) smoke(ctx, T, x, y - R * 0.1, ph, 5, 1.1, 'dark');
        break;
      }
      case 'mist': case 'swamp': {
        // two low banks that drift across the tile and wrap, so the land shows through between them
        const name = a.k === 'mist' ? 'mist' : 'marsh';
        for (let i = 0; i < 3; i++) {
          const h = frac(u0 * 3.3 + i * 0.37), k = frac(T * (0.03 + 0.02 * h) + h);
          const mx = x + (k - 0.5) * R * 1.7, my = y + (h - 0.5) * R * 0.9 * FLATTEN + R * 0.1, o = Math.sin(k * Math.PI);
          stamp(ctx, name, mx, my, R * (0.85 + 0.3 * h), (a.k === 'mist' ? 0.62 : 0.5) * o, 0.45);
        }
        if (a.k === 'swamp') fireflies(ctx, T, x, y, u0, px);
        else glints(ctx, T, x, y, u0, px, 2, 0.6);
        break;
      }
      case 'snow': {
        ctx.fillStyle = 'rgb(255,255,255)';
        for (let i = 0; i < 8; i++) {
          const h = frac(u0 * 5.1 + i * 0.381), k = frac(T * (0.12 + 0.05 * h) + h);
          const fx = x + (h - 0.5) * R * 1.5 + Math.sin(T * 1.2 + i * 2.3) * R * 0.08, fy = y - R * 0.7 + k * R * 1.2 * FLATTEN;
          const s = Math.max(2.5 * px, R * 0.06);
          ctx.globalAlpha = 0.9 * Math.sin(k * Math.PI);
          ctx.fillRect(fx - s / 2, fy - s / 2, s, s);
        }
        break;
      }
      case 'dust': {
        // wind streaks of sand, low over the dunes
        ctx.strokeStyle = 'rgb(255,240,200)'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.5 * px, R * 0.04);
        for (let i = 0; i < 3; i++) {
          const h = frac(u0 * 9.7 + i * 0.41), k = frac(T * (0.18 + 0.08 * h) + h);
          const sx = x + (k - 0.5) * R * 1.6, sy = y + (h - 0.5) * R * 0.8 * FLATTEN, w = R * 0.3;
          ctx.globalAlpha = 0.75 * Math.sin(k * Math.PI);
          ctx.beginPath(); ctx.moveTo(sx - w, sy); ctx.quadraticCurveTo(sx, sy - R * 0.04, sx + w, sy); ctx.stroke();
        }
        break;
      }
      case 'fire': case 'smoulder': {
        if (!still && a.k === 'fire') { ctx.globalCompositeOperation = 'lighter'; stamp(ctx, 'fire', x, y - R * 0.05, R * 0.28, 0.75 * flick(T, 11, ph)); ctx.globalCompositeOperation = 'source-over'; }
        if (!still) smoke(ctx, T, x, y - R * 0.15, ph, a.k === 'fire' ? 4 : 3, a.k === 'fire' ? 0.75 : 0.55, a.k === 'fire' ? 'puff' : 'dark');
        break;
      }
      case 'glint': glints(ctx, T, x, y, u0, px, 3, 1); break;
      case 'spray': {
        ctx.fillStyle = 'rgb(220,244,255)';
        for (let i = 0; i < 5; i++) { const h = frac(u0 * 2.9 + i * 0.29), k = frac(T * 0.8 + h); const s = Math.max(1.3 * px, R * 0.03); ctx.globalAlpha = 0.8 * (1 - k); ctx.fillRect(x + (h - 0.5) * R * 0.4 * k * 2, y - R * 0.35 - Math.sin(k * Math.PI) * R * 0.3, s, s); }
        break;
      }
      case 'spore': {
        if (still) break;
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) { const h = frac(u0 * 4.4 + i * 0.41), k = frac(T * 0.15 + h); stamp(ctx, 'spore', x + (h - 0.5) * R * 0.7, y - k * R * 0.6, R * 0.07, 0.8 * Math.sin(k * Math.PI)); }
        break;
      }
      case 'lamp': case 'torch': {
        ctx.globalCompositeOperation = 'lighter';
        const k = still ? 0.9 : flick(T, a.k === 'torch' ? 10 : 1.5, ph);
        stamp(ctx, a.k === 'torch' ? 'fire' : 'lamp', x + (a.k === 'torch' ? R * 0.28 : 0), y - R * 0.2, R * 0.22, 0.85 * k);
        if (a.k === 'torch') stamp(ctx, 'fire', x - R * 0.28, y - R * 0.2, R * 0.22, 0.85 * (still ? 0.9 : flick(T, 10, ph + 2)));
        break;
      }
      case 'beacon': {
        // an observatory's lamp: a cool light that swells and a thin ray that sweeps the sky
        ctx.globalCompositeOperation = 'lighter';
        stamp(ctx, 'cool', x, y, R * 0.3, still ? 0.8 : 0.6 + 0.3 * Math.sin(T * 1.4 + ph));
        if (!still) beam(ctx, x, y, T * 0.5 + ph, R * 2.2, R * 0.1, 'rgba(170,220,255,', 0.32);
        break;
      }
      case 'beam': {
        // a lighthouse: the lamp and its beam turning (both sides), flattened as the map is
        ctx.globalCompositeOperation = 'lighter';
        stamp(ctx, 'lamp', x, y, R * 0.3, 0.9);
        if (!still) { const ang = T * 0.8 + ph; beam(ctx, x, y, ang, R * 2.6, R * 0.32, 'rgba(255,240,190,', 0.4); beam(ctx, x, y, ang + Math.PI, R * 2.6, R * 0.32, 'rgba(255,240,190,', 0.4); }
        break;
      }
      case 'flags': {
        // pennants on two poles, waving
        const cols = ['rgb(232,64,52)', 'rgb(250,196,48)'];
        ctx.lineWidth = Math.max(1 * px, R * 0.03);
        for (let i = 0; i < 2; i++) {
          const fx = x + (i ? 0.38 : -0.38) * R, top = y - R * 0.72, len = R * 0.32;
          ctx.globalAlpha = 1; ctx.strokeStyle = 'rgb(70,52,40)';
          ctx.beginPath(); ctx.moveTo(fx, top + R * 0.42); ctx.lineTo(fx, top); ctx.stroke();
          ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.moveTo(fx, top);
          for (let s = 1; s <= 4; s++) { const k = s / 4; ctx.lineTo(fx + k * len, top + R * 0.06 * k + Math.sin(T * 5 + ph + i + k * 3) * R * 0.05 * k); }
          for (let s = 4; s >= 0; s--) { const k = s / 4; ctx.lineTo(fx + k * len, top + R * 0.16 - R * 0.04 * k + Math.sin(T * 5 + ph + i + k * 3) * R * 0.05 * k); }
          ctx.closePath(); ctx.fill();
        }
        break;
      }
      case 'birds': {
        // three birds wheeling over the wood
        ctx.strokeStyle = 'rgb(40,44,48)'; ctx.lineWidth = Math.max(1 * px, R * 0.022); ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const ang = T * 0.35 + ph + i * 0.5, bx = x + Math.cos(ang) * R * 0.55, by = y + Math.sin(ang) * R * 0.25 - R * 0.15 - i * R * 0.04;
          const w = R * 0.08, flap = Math.sin(T * 7 + i * 1.9) * R * 0.04;
          ctx.globalAlpha = 0.8;
          ctx.beginPath(); ctx.moveTo(bx - w, by - flap); ctx.quadraticCurveTo(bx - w * 0.4, by - R * 0.03, bx, by); ctx.quadraticCurveTo(bx + w * 0.4, by - R * 0.03, bx + w, by - flap); ctx.stroke();
        }
        break;
      }
      case 'wisp': {
        const k = frac(T * 0.03 + u0);
        stamp(ctx, 'mist', x + (k - 0.5) * R * 0.9, y, R * 0.45, 0.4 * Math.sin(k * Math.PI), 0.4);
        break;
      }
      default: break;
    }
  });
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return n;
}

function smoke(ctx, T, x, y, ph, puffs, rise, name) {
  for (let i = 0; i < puffs; i++) {
    const k = frac(T * 0.22 + i / puffs + ph / TAU);
    const r = R * (0.08 + 0.2 * k), o = Math.sin(Math.min(1, k * 6) * Math.PI / 2) * (1 - k) * 0.85;
    stamp(ctx, name, x + k * k * R * 0.4 + Math.sin(T * 0.7 + i * 2.3) * R * 0.04 * k, y - k * R * rise, r, o);
  }
}
function glints(ctx, T, x, y, u0, px, many, scale) {
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgb(255,255,255)'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.5 * px, R * 0.035);
  for (let i = 0; i < many; i++) {
    const h = frac(u0 * 6.1 + i * 0.37), per = 2.4 + h * 2.2, k = frac(T / per + h);
    if (k > 0.3) continue;   // a glint shows for a third of its beat
    const o = Math.sin((k / 0.3) * Math.PI), s = R * (0.1 + 0.08 * h) * o * scale;
    const gx = x + (h - 0.5) * R * 0.6 * scale, gy = y + (frac(h * 5.3) - 0.5) * R * 0.5 * scale * FLATTEN;
    stamp(ctx, 'cool', gx, gy, s * 1.6, 0.7 * o);
    ctx.globalAlpha = o;
    ctx.beginPath(); ctx.moveTo(gx - s, gy); ctx.lineTo(gx + s, gy); ctx.moveTo(gx, gy - s); ctx.lineTo(gx, gy + s); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}
function fireflies(ctx, T, x, y, u0, px) {
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const h = frac(u0 * 8.3 + i * 0.29), blink = Math.max(0, Math.sin(T * (1.2 + h) + h * 9));
    if (blink < 0.05) continue;
    stamp(ctx, 'spore', x + (h - 0.5) * R * 1.2 + Math.sin(T * 0.6 + i) * R * 0.1, y + (frac(h * 4.1) - 0.5) * R * 0.6 * FLATTEN - R * 0.2, Math.max(5 * px, R * 0.15), blink);
  }
  ctx.globalCompositeOperation = 'source-over';
}
function beam(ctx, x, y, ang, len, half, rgb, a) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const ex = x + c * len, ey = y + s * len * FLATTEN, nx = -s * half, ny = c * half * FLATTEN;
  const g = ctx.createLinearGradient?.(x, y, ex, ey);
  if (g?.addColorStop) { g.addColorStop(0, `${rgb}${a})`); g.addColorStop(1, `${rgb}0)`); ctx.fillStyle = g; } else ctx.fillStyle = `${rgb}${a * 0.5})`;
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex + nx, ey + ny); ctx.lineTo(ex - nx, ey - ny); ctx.closePath(); ctx.fill();
}

// ------------------------------------------------------------------ the engine
/** The figures of the last frames: {density, ms (mean of both painters, ms a frame), tiles, frames, slow, mode, kinds (anchors drawn in the last frame, by kind; both passes)}. */
export const tileFxStats = () => ({ ...stat, kinds: { ...stat.kinds } });

/**
 * Put the tile effects on an engine (fx/engine.mjs `fx`): its 'ground' and 'over' painters. `now()` is the clock the
 * budget reads (performance.now). Returns {off(), stats(), kinds(t) (a model tile's anchors, for the probe), enable(on) (the probe's paired
 * A/B: painters stay registered, draw nothing while disabled)}.
 */
export function installTileFx(fx, { now = () => globalThis.performance?.now?.() ?? Date.now(), budget = BUDGET_MS } = {}) {
  if (!fx || typeof fx.onPaint !== 'function') return { off() {}, stats: tileFxStats, kinds: () => [], enable() {} };
  Object.assign(stat, { density: 1, ms: 0, tiles: 0, frames: 0, slow: 0, mode: null, kinds: {}, pausedAt: 0 });   // (a fresh engine starts at the full share)
  const hidden = () => { try { return !!globalThis.document?.hidden; } catch { return false; } };
  const on = st => enabled && st.mode !== 'off' && st.zoom * R >= TILEFX_MIN_R && st.size?.width > 0 && !hidden();
  let timer = null, last = 0, spent = 0, drawn = 0, enabled = true;
  const again = st => {
    last = now();
    if (st.mode !== 'full' || timer || !globalThis.setTimeout) return;
    const wake = () => { timer = null; const quiet = now() - last; if (quiet >= TILEFX_FRAME_MS - 8) st.invalidate?.(); else timer = globalThis.setTimeout(wake, TILEFX_FRAME_MS - quiet); };
    timer = globalThis.setTimeout(wake, TILEFX_FRAME_MS);
  };
  const timed = fn => { const t0 = now(); const n = fn(); spent += now() - t0; return n; };
  const offs = [
    fx.onPaint('ground', (ctx, st) => { spent = 0; drawn = 0; stat.kinds = {}; if (!on(st)) return 0; drawn = timed(() => paintTileFxGround(ctx, st)); return drawn; }),
    fx.onPaint('over', (ctx, st) => {
      if (!on(st)) return 0;
      const n = timed(() => paintTileFxOver(ctx, st));
      stat.mode = st.mode;
      // the budget: a running mean of both painters' ms a frame; over it the share halves, under half of it it doubles back
      stat.frames++; stat.ms = stat.ms * 0.85 + spent * 0.15; stat.tiles = Math.max(n, drawn);
      // (still over at the smallest share: none at all — the frame's loop is skipped too — and a try again only after
      //  PAUSE_FRAMES frames, so a slow machine does not blink between some and none)
      // (and a share comes back only after RECOVER_FRAMES quiet frames well under the budget: a share that changed stays —
      //  half the tiles blinking on and off every second was worse than fewer tiles)
      if (stat.ms > budget && stat.density > 0) { stat.density = stat.density > DENSITY_MIN ? stat.density / 2 : 0; stat.slow++; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; }
      else if (!stat.density) { if (stat.frames - stat.pausedAt >= PAUSE_FRAMES) { stat.density = DENSITY_MIN; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; } }
      else if (stat.density < 1 && stat.ms < budget * 0.4 && stat.frames - stat.pausedAt >= RECOVER_FRAMES) { stat.density = Math.min(1, stat.density * 2); stat.pausedAt = stat.frames; }
      if (stat.tiles) again(st);
      return n;
    }),
  ];
  return { off() { offs.forEach(f => f()); if (timer) globalThis.clearTimeout?.(timer); timer = null; }, stats: tileFxStats, kinds: t => kindsOf(t, null), enable(b) { enabled = !!b; } };
}
