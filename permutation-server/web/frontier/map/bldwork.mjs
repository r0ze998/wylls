// Buildings at work (buildings-on-tiles; owner r0ze 2026-12-14 19:28 「農場とか作ってもタイルに表示されないので、表示される
// ようにして動いている様子が欲しい。」, inbox 2026-12-14-1931-r0ze-buildings-on-tiles.md). Each of the viewer's own built
// buildings shows on its tile that it is WORKING: a Farm's crop rows ripple in the wind and its hands hoe along them, a
// Lumber camp's woodcutter swings an axe and chips fly, a Quarry's mason strikes with a pick in a puff of dust, a Mine's
// cart rolls out of the entrance and back, a Mint's smith hammers at an anvil in a forge's glow, a Library's scholars walk
// with their books; a building under way has its builder hammering. More hands at tier 2 and 3.
// (bldwork-live-anim, 2026-12-24) …and the buildings themselves: the tier-3 Farm's windmill turns its sails, smoke rises
// from the Mint's forge chimney with embers in it, a thin wisp from the Farm's barn hearth and the Lumber camp's fire, the
// Quarry's hoist lifts a block (tier 2+) in the dust of the pick, a lantern burns in the Mine's mouth and its cart jolts on
// the rail, the Library's windows and its reading lamp shimmer (tier 2+), a plot's hammering throws dust and a spark.
//
// VISUAL ONLY (the walletless demo and the live Frontier page, app.mjs): nothing here reads or writes a rule, a number, a save or the world. It reads the board record's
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
//     asked — the sails at rest, the forge's smoke three still puffs, the lamps steady, no wisp / ember / spark;
//     Effects off, a hidden page or the far view: nothing;
//   - two arts: over the CODE art (map/tilebuild.mjs — the demo's ?bld2=off, any page with plots and no art of its own) the marks stand on that
//     picture's own points (CODE_AT) and the still picture leaves its sails and its smoke to this painter (tilebuild
//     setLiveCues: one windmill, one plume); over a page's art (map/buildings2.mjs sprites, which turn their own sails,
//     smoke their own chimneys and light their own lamps) only what that art does not do is added (`st.art: 'page'`);
//   - no particle kept anywhere: every puff, ember and spark is a function of the clock T and the tile's hash;
//   - light on phones: a narrow screen (< 700 px) gets one hand a building and a slower frame (BLDWORK_FRAME_MS.phone),
//     fewer puffs and embers, no halo round the camp's fire or the Library's lamp, no window lights, no second dust puff;
//   - a budget: at most MAX_WORKERS figures a frame, and the painter times itself (map/tileweather.mjs's machinery): over
//     BUDGET_MS a frame the share halves, down to none for a while, and comes back after a long quiet run.
//
//   bldWorkSpots(plots, now, village) → [{p, q, tile, kind, tier, home}] what each plot of the record shows (pure)
//   landWorkSpots(work, lands, built, now) → the same spots for a world whose record has NO plots (every chain world:
//                                        Build names an item, not a place): on the worked land the map draws for them (pure)
//   workOf(kind, tier, phone)         → {crew, act, crops, cart, carrier, glow, sails, smoke, embers, fire, hoist,
//                                        lantern, lamp, sparks} what works there (pure)
//   sailAngle(T, seed, still)         → the first sail's angle (pure; SAIL_REST when still)
//   paintBuildingWork(ctx, st, layer) → marks drawn (st: fx.onPaint's state + spots, selected, tokens, density)
//   installBuildingWork(fx, opts)     → put both painters on an engine; returns {off(), stats(), enable(on)}
import { RADIUS, FLATTEN } from '../../map.mjs';
import { figure, cart, walkerAt, tileHash, CLOTHES } from './villagelife.mjs';
import { BUILDING_KINDS, buildingArtNow, paintFarmSails, setLiveCues } from './tilebuild.mjs';
import { VILLAGE_PALETTE } from './village.mjs';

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
/** The windmill's sails: their rest angle (the still picture's, map/tilebuild.mjs) and their turn (rad/s, ± by the tile). */
export const SAIL_REST = Math.PI / 4, SAIL_SPEED = 0.9;
/** The first sail's angle at effects time T for a tile's `seed` (0..1). Pure; still = the rest angle. */
export const sailAngle = (T, seed = 0, still = false) => (still ? SAIL_REST : SAIL_REST + ((Number(T) || 0) * SAIL_SPEED * (0.85 + 0.3 * seed) + seed * TAU) % TAU);
/** Points of the CODE art (map/tilebuild.mjs; [gx, gy, z] of its village kit, scale 1.2 × the hex) the marks stand on. */
export const CODE_AT = Object.freeze({
  farmHearth: Object.freeze([-0.245, -0.155, 0.2]),      // the barn's roof, by its ridge
  mintChimney: Object.freeze([-0.073, -0.107, 0.357]),   // the furnace chimney's mouth
  mintStill: Object.freeze([0.1, -0.2, 0.42]),           // the still picture's three puffs (reduced motion)
  quarryHoist: Object.freeze([-0.24, -0.08, 0.42]),      // the tripod's top; its rope hangs straight down
  libraryWindows: Object.freeze([Object.freeze([-0.175, -0.035, 0.1]), Object.freeze([-0.125, 0.015, 0.1]), Object.freeze([-0.075, 0.065, 0.1])]),
  mineMouth: Object.freeze([-0.166, -0.02]),             // (fractions of R from the tile's centre: the adit)
});
/** The barn's roof in the sprites of art/buildings2 (cell px of look `a`, by tier; look `b` is its mirror: x → 88 − x). */
export const SPRITE_FARM_HEARTH = Object.freeze([Object.freeze([33, 38]), Object.freeze([47, 41]), Object.freeze([47, 39])]);
/** Where a tile's hands stand (fractions of R from the tile's centre): its front, below the building's picture. */
export const FRONT = Object.freeze({ x: 0, y: 0.36 });
/** Where the hands of a building on the village's own tile (its annex) stand: the village's front-left, clear of its gate. */
export const HOME_FRONT = Object.freeze({ x: -0.66, y: 0.5 });
/** Where they stand when a village stands just in front (below) of the tile — the viewer's village is drawn larger than its
 *  tile (map/plates.mjs HERO) and its houses cover that front: beside the building, on the side away from the village. */
export const SIDE_FRONT = Object.freeze({ x: 0.5, y: -0.06 });
/** Each kind's work (the brief's "what working looks like"): its act, and what it adds at tier 2 / 3. */
export const WORK = Object.freeze({
  farm: Object.freeze({ act: 'hoe', crops: true, sails: 3, smoke: 'wisp' }),
  lumber: Object.freeze({ act: 'chop', carrier: 2, fire: true }),
  quarry: Object.freeze({ act: 'pick', cart: 2, hoist: 2 }),
  mine: Object.freeze({ act: 'pick', cart: 1, minFrom: 2, lantern: true }),
  mint: Object.freeze({ act: 'hammer', glow: true, smoke: 'forge', embers: true }),
  library: Object.freeze({ act: 'read', glow: true, lamp: 2 }),
  plot: Object.freeze({ act: 'build', sparks: true }),
});

const frac = x => x - Math.floor(x);
const unit = (q, r, salt) => tileHash(q, r, salt) / 4294967296;
const KU = 1.2 * R, VF = VILLAGE_PALETTE.F;
/** A point of the code art on tile `t`: `z` above its ground point (gx, gy) (map/village.mjs kit P, scale 1.2 × the hex). */
const KP = (t, [gx, gy, z = 0]) => [t.x + gx * KU, t.y + gy * VF * KU - z * KU];
// (map/buildings2.mjs: a cell px → the map; its CELL_LIFT, its look pick tileHash(q, r, 500) % 2 — a 0, b 1)
const CELL_LIFT = 0.24 * Math.sqrt(1 - 0.76 * 0.76) * 44;
const cellPoint = (t, [ax, ay]) => [t.x + ((tileHash(t.q, t.r, 500) & 1 ? 88 - ax : ax) - 44) * R / 44, t.y + (ay - 62 + CELL_LIFT) * R / 44];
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

const LAND_KIND = Object.freeze({ field: 'farm', timber: 'lumber', quarry: 'quarry', mine: 'mine' });
/**
 * The spots of a world whose record gives its buildings no tile (the chain's: the Holding holds how many, not where).
 * The map already draws them somewhere — a field, a woodcutter's yard, a quarry, a mine on the village's own land
 * (map/landuse.mjs, `lands`: its list), a Mint and a Library inside the village —, so the hands work there: `land` spots on
 * those tiles (as many fields as Farms built), and beside the village, one a side, what is under way in its queue, its
 * Mint, its Library (the first two of these). `built`: map/board.mjs buildingsOf. Reads only; pure.
 */
export function landWorkSpots(work, lands, built, now = 0) {
  if (!work || !Array.isArray(built)) return [];
  const out = [], tier = n => Math.max(1, Math.min(3, n | 0));
  let farms = built[0] | 0;
  for (const u of Array.isArray(lands) ? lands : []) {
    const kind = LAND_KIND[u?.kind], n = built[BUILDING_KINDS.indexOf(kind)] | 0;
    if (!u?.own || !u.t || !kind || !(n > 0) || (kind === 'farm' && farms-- <= 0)) continue;
    // (each field is one Farm's; the other kinds have one picture for all their copies)
    out.push({ p: u.t.p, q: u.t.pq, tile: u.t.idx, kind, built: kind, tier: kind === 'farm' ? 1 : tier(n), home: false, land: true });
  }
  const beside = [], T = Number(now) || 0;
  if ((work.queue ?? []).some(q => Number(q?.kind) === 1 && Number(q.doneAt) > T)) beside.push(['plot', 1]);
  if (built[4] > 0) beside.push(['mint', tier(built[4])]);
  if (built[5] > 0) beside.push(['library', tier(built[5])]);
  beside.slice(0, 2).forEach(([kind, n], i) => out.push({ p: work.p, q: work.q, tile: work.tile, kind, built: kind, tier: n, home: true, land: true, side: i ? -1 : 1 }));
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
    // (bldwork-live-anim) the building's own motion: sails (tier 3 Farm), smoke ('wisp' the barn's hearth, 'forge' the
    // Mint's chimney) and its embers, the camp's fire, the hoist (tier 2+ Quarry), the adit's lantern, the reading lamp
    // and lit windows (tier 2+ Library), the spark of a plot's hammering
    sails: !!w.sails && t >= w.sails,
    smoke: w.smoke ?? null,
    embers: !!w.embers,
    fire: !!w.fire,
    hoist: !!w.hoist && t >= w.hoist,
    lantern: !!w.lantern,
    lamp: !!w.lamp && t >= w.lamp,
    sparks: !!w.sparks,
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
// (bldwork-live-anim: a soft light is made ONCE a colour — a small bitmap of the radial fall-off — and stamped at the
//  light's size and strength; a gradient built anew for every light of every frame was the painter's dearest mark.
//  Without a page — a test's context — the gradient itself is drawn, the same picture.)
const glowBitmaps = new Map();
function glowBitmap(rgb) {
  let cv = glowBitmaps.get(rgb);
  if (cv !== undefined) return cv;
  cv = null;
  try {
    const c = globalThis.document?.createElement?.('canvas'), g = c?.getContext?.('2d');
    if (g?.createRadialGradient) {
      c.width = c.height = 64;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); cv = c;
    }
  } catch { cv = null; }
  glowBitmaps.set(rgb, cv);
  return cv;
}
function glowAt(ctx, x, y, r, a, rgb) {
  const bm = glowBitmap(rgb);
  if (bm && ctx.drawImage) { ctx.globalAlpha = Math.max(0, Math.min(1, a)); ctx.drawImage(bm, x - r, y - r, 2 * r, 2 * r); ctx.globalAlpha = 1; return; }
  if (!ctx.createRadialGradient) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

const SMOKE = 'rgb(236,230,214)';
/** A plume from (x, y): `n` puffs, each a function of the clock alone — it rises `rise`, leans `lean` downwind, swells and
 *  fades (soft at both ends). Nothing is kept: puff i at time T is where the formula says. */
function plume(ctx, x, y, T, seed, n, rise, lean, r0, alpha, rate) {
  ctx.fillStyle = SMOKE;
  for (let i = 0; i < n; i++) {
    const ph = frac(T * rate + i / n + seed), sway = Math.sin((ph * 1.3 + seed + i * 0.31) * TAU) * r0 * 0.8 * ph;
    ctx.globalAlpha = alpha * (1 - ph) * Math.min(1, ph * 5);
    ctx.beginPath(); ctx.arc(x + lean * ph + sway, y - rise * ph, r0 * (0.7 + 1.6 * ph), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
/** Warm sparks rising from (x, y) (a forge's): `n` small squares, each a function of the clock alone; they cool and go out. */
function embers(ctx, x, y, T, seed, n, rise, s) {
  for (let i = 0; i < n; i++) {
    const ph = frac(T * 0.8 + i * 0.37 + seed * 3.1), side = frac(seed * 5.7 + i * 0.63) - 0.5;
    ctx.globalAlpha = (1 - ph) * (0.65 + 0.35 * Math.sin(T * 17 + i * 2.1));
    ctx.fillStyle = ph < 0.4 ? '#ffd27a' : '#ff8a3a';
    ctx.fillRect(x + side * rise * 0.8 * ph + Math.sin(T * 3 + i * 1.7) * s * 0.6 - s / 2, y - rise * ph - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}
/** The still picture's forge smoke (map/tilebuild.mjs mint: three puffs), for reduced motion. */
function stillSmoke(ctx, x, y) {
  for (let i = 0; i < 3; i++) { ctx.fillStyle = `rgba(236,230,214,${0.5 - i * 0.13})`; ctx.beginPath(); ctx.arc(x + i * 0.05 * KU, y - i * 0.07 * KU, (0.035 + i * 0.015) * KU, 0, TAU); ctx.fill(); }
}
/** The camp's fire at (x, y): two logs, a flame that flickers, its light, a thin wisp (still: a steady flame, no wisp;
 *  `lite`, a phone: no halo, a shorter wisp). */
function campfire(ctx, x, y, h, T, seed, still, lite) {
  if (!lite) glowAt(ctx, x, y - h * 0.15, h * 0.7, still ? 0.3 : 0.26 + 0.1 * Math.sin(T * 7.3 + seed * 9), '255,150,60');
  ctx.fillStyle = DARK; ctx.fillRect(x - h * 0.24, y - h * 0.1, h * 0.48, h * 0.12);
  ctx.fillStyle = '#6d4f2b'; ctx.fillRect(x - h * 0.2, y - h * 0.08, h * 0.4, h * 0.07);
  const f = still ? 0.85 : 0.75 + 0.25 * Math.sin(T * 11 + seed * 9), tip = still ? 0 : Math.sin(T * 7 + seed * 5) * h * 0.05;
  for (const [w, k, c] of [[0.13, 1, '#ff8f34'], [0.07, 0.6, '#ffe08a']]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - h * w, y - h * 0.08); ctx.lineTo(x + tip * k, y - h * (0.08 + 0.36 * f * k)); ctx.lineTo(x + h * w, y - h * 0.08); ctx.closePath(); ctx.fill();
  }
  if (!still) plume(ctx, x, y - h * 0.42, T, seed, lite ? 1 : 3, h * 1.7, h * 0.5, h * 0.08, 0.42, 0.28);
}
/** A lamp on a post at (x, y): the Library's reading lamp; its light shimmers (steady when still). */
function lampPost(ctx, x, y, h, T, seed, still, lite) {
  ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(1, h * 0.1); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h * 0.95); ctx.stroke();
  if (!lite) glowAt(ctx, x, y - h, h * 0.75, still ? 0.42 : 0.36 + 0.12 * Math.sin(T * 4.3 + seed * 5) + 0.06 * Math.sin(T * 9.7 + seed * 3), '255,214,130');
  ctx.fillStyle = DARK; ctx.fillRect(x - h * 0.13, y - h * 1.14, h * 0.26, h * 0.3);
  // (a phone: no halo — the lamp's own pane brightens and dims instead)
  ctx.fillStyle = lite && !still && Math.sin(T * 4.3 + seed * 5) < 0 ? '#f3c86a' : '#ffe2a0'; ctx.fillRect(x - h * 0.08, y - h * 1.09, h * 0.16, h * 0.2);
}
/** A spark of iron on timber at (x, y): four short rays for an instant (`k` 0..1 since the blow). */
function spark(ctx, x, y, h, k) {
  ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = Math.max(0.8, h * 0.07);
  const r0 = h * 0.08, r1 = h * (0.2 + 0.25 * k);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); }
  ctx.stroke(); ctx.globalAlpha = 1;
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
const stat = { density: 1, ms: 0, spots: 0, workers: 0, carts: 0, crops: 0, bits: 0, sails: 0, smoke: 0, embers: 0, cues: 0, hidden: 0, frames: 0, slow: 0, mode: null, pausedAt: 0, kinds: {} };
const DENSITY_MIN = 0.25, PAUSE_FRAMES = 600, RECOVER_FRAMES = 300;

/**
 * One layer of the work of this frame. `st`: fx.onPaint's state + `spots` (bldWorkSpots), `selected` ({p, q, idx} |
 * null), `tokens` ([{x, y}] | null: where the hosts were drawn), `density` (the budget's share), `art`
 * ('code', the default: over map/tilebuild.mjs's code art | 'page': over a page's own art, map/buildings2.mjs).
 * `layer`: 'ground' | 'over'.
 */
export function paintBuildingWork(ctx, st, layer = 'over') {
  if (st.mode === 'off') return 0;
  const still = st.mode !== 'full', density = st.density ?? 1, T = st.t ?? 0, px = st.px ?? 1, code = st.art !== 'page';
  const phone = (st.size?.width ?? 1e4) < PHONE_W;
  const spots = Array.isArray(st.spots) ? st.spots : [];
  if (layer === 'over') { stat.spots = 0; stat.workers = 0; stat.carts = 0; stat.bits = 0; stat.sails = 0; stat.smoke = 0; stat.embers = 0; stat.cues = 0; stat.hidden = 0; stat.kinds = {}; }
  else stat.crops = 0;
  if (!spots.length) return 0;
  const byId = new Map(), villageAt = new Set(), wanted = new Set();
  // (only the buildings' own tiles are looked up: a number test a tile, a key made for those few alone)
  for (const x of spots) wanted.add(x.tile);
  for (const t of st.tiles ?? []) {
    if (wanted.has(t.idx) && t.p !== undefined && !t.cloud && t.fog !== 'unopened') byId.set(`${t.p},${t.pq},${t.idx}`, t);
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
  ctx.globalCompositeOperation = 'source-over';
  for (const s of spots) {
    const t = byId.get(`${s.p},${s.q},${s.tile}`);
    if (!t || !inView(st, t.x, t.y, R * 1.5)) continue;
    const w = workOf(s.kind, s.tier, phone);
    if (!w) continue;
    const seed = unit(t.q, t.r, BLDWORK_SALT.phase);
    const quiet = !visible(t) || (sel && t.idx === sel.idx && t.p === sel.p && t.pq === sel.q) || !(density > 0);
    if (layer === 'ground') {
      // (the crops under the farm's picture — not on the village's own tile: the village stands there)
      if (w.crops && !s.home && !s.land && !quiet) { n += crops(ctx, t, s.tier, T, still, behind(t)); stat.crops++; }
      continue;
    }
    // what the code art's still picture leaves to this painter (map/tilebuild.mjs setLiveCues): the windmill's sails and
    // the forge's smoke — parts of the building's own picture, so on EVERY own tile drawn, the selected one and a tile
    // the budget passes over too (a surveyed tile out of sight: the still picture, dimmed as the building is)
    if (code && !s.home && !s.land && (w.sails || w.smoke === 'forge')) {
      const dim = !visible(t), hush = still || dim;
      if (dim) ctx.globalAlpha = 0.55;
      if (w.sails) { paintFarmSails(ctx, t.x, t.y, R, sailAngle(T, seed, hush)); stat.sails++; n++; }
      else {
        const [cx, cy] = KP(t, hush ? CODE_AT.mintStill : CODE_AT.mintChimney);
        if (hush) stillSmoke(ctx, cx, cy);
        else { plume(ctx, cx, cy, T, seed, phone ? 3 : 5, R * 0.62, R * 0.3, R * 0.045, 0.6, 0.22); embers(ctx, cx, cy, T, seed, phone ? 2 : 3, R * 0.4, Math.max(1, 1.4 * px)); stat.embers++; }
        stat.smoke++; n++;
      }
      ctx.globalAlpha = 1;
    }
    if (quiet) continue;
    if (density < 1 && unit(t.q, t.r, BLDWORK_SALT.share) >= density) continue;
    stat.spots++; stat.kinds[s.kind] = (stat.kinds[s.kind] ?? 0) + 1;
    // (`land`: the land-use pictures of map/landuse.mjs have no barn, hoist, chimney or windmill: the hands and carts alone)
    const back = !s.home && behind(t);
    const F0 = s.home ? HOME_FRONT : back ? SIDE_FRONT : FRONT;
    // (beside the building: on the side away from the village in front — the hands keep off its houses and its name)
    const side = back ? ([`${t.q - 1},${t.r + 1}`].some(k => villageAt.has(k)) ? 1 : -1) : s.side ?? 1;
    const bx = t.x + F0.x * side * R, by = t.y + F0.y * R;
    // the forge's / the reading lamp's glow (steady under reduced motion)
    if (w.glow) {
      const a = still ? 0.4 : 0.32 + 0.16 * Math.sin(T * (s.kind === 'mint' ? 6.1 : 2.3) + seed * 9) + (s.kind === 'mint' ? 0.08 * Math.sin(T * 13 + seed) : 0);
      glowAt(ctx, bx - R * 0.2, by - H * 0.5, R * 0.32, a, s.kind === 'mint' ? '255,140,50' : '255,214,130'); n++;
    }
    // ---- the building's own motion (bldwork-live-anim): on the code art's points, or beside the hands
    if (!s.home && !s.land) {
      // the barn's hearth: a thin wisp off its roof (either art; none when still)
      if (w.smoke === 'wisp' && !still) {
        const [cx, cy] = code ? KP(t, CODE_AT.farmHearth) : cellPoint(t, SPRITE_FARM_HEARTH[s.tier - 1] ?? SPRITE_FARM_HEARTH[0]);
        if (clear(cx, cy + R * 0.3)) { plume(ctx, cx, cy, T, seed, phone ? 2 : 3, R * 0.5, R * 0.26, R * 0.028, 0.45, 0.2); stat.smoke++; n++; }
      }
      if (code) {
        // the adit's lantern: a warm light in the mine's mouth that breathes
        if (w.lantern) { glowAt(ctx, t.x + CODE_AT.mineMouth[0] * R, t.y + CODE_AT.mineMouth[1] * R, R * 0.2, still ? 0.5 : 0.42 + 0.14 * Math.sin(T * 3.1 + seed * 7) + 0.05 * Math.sin(T * 11 + seed * 3), '255,190,90'); stat.cues++; n++; }
        // the hoist: a squared block on the tripod's rope, up and down (still: hanging low)
        if (w.hoist) {
          const top = KP(t, CODE_AT.quarryHoist), lift = still ? 0 : 0.5 - 0.5 * Math.cos(T * 0.9 + seed * 6);
          const hy = top[1] + (0.3 - 0.14 * lift) * KU, b = 0.05 * KU;
          ctx.strokeStyle = 'rgba(40,30,18,.85)'; ctx.lineWidth = Math.max(0.5, 0.011 * KU); ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(top[0], hy - b); ctx.stroke();
          ctx.fillStyle = DARK; ctx.fillRect(top[0] - b - 0.6, hy - b - 0.6, 2 * b + 1.2, 1.6 * b + 1.2);
          ctx.fillStyle = '#e9e0c9'; ctx.fillRect(top[0] - b, hy - b, 2 * b, 1.6 * b);
          ctx.fillStyle = '#a59c84'; ctx.fillRect(top[0], hy - b, b, 1.6 * b);
          stat.cues++; n++;
        }
        // the hall's tall windows: each lit window shimmers a little on its own (a phone: the reading lamp alone)
        if (w.lamp && !phone) {
          for (let i = 0; i < CODE_AT.libraryWindows.length; i++) { const [wx, wy] = KP(t, CODE_AT.libraryWindows[i]); glowAt(ctx, wx, wy, R * 0.11, still ? 0.4 : 0.34 + 0.16 * Math.sin(T * (2.9 + i * 0.7) + seed * 9 + i * 2.1), '255,214,130'); }
          stat.cues++; n++;
        }
      }
    }
    // the reading lamp at the end of the scholars' walk (tier 2+; either art)
    if (w.lamp) { const lx = bx + R * 0.26 + H * 0.5; if (clear(lx, by)) { lampPost(ctx, lx, by, H, T, seed, still, phone); stat.cues++; n++; } }
    // the forge's embers, rising out of its glow (none when still)
    if (w.embers && !still) { embers(ctx, bx - R * 0.2, by - H * 0.55, T, seed + 0.4, phone ? 1 : 4, R * 0.34, Math.max(1, 1.3 * px)); stat.embers++; n++; }
    // a cart: out of the entrance (the tile's middle) to the front and back (OpenTTD's mine lift / a quarry's spoil cart)
    if (w.cart && figs < MAX_WORKERS) {
      const A = { x: t.x - R * 0.12, y: t.y + R * 0.08 }, B = { x: t.x + R * 0.46, y: t.y + R * 0.46 };
      const c = still ? { ...B, moving: false, face: 1, step: 0 } : walkerAt(T, A, B, seed, 6 + 3 * unit(t.q, t.r, BLDWORK_SALT.pace), 0.22);
      // (the cart jolts over the rail's joints while it rolls)
      const hop = c.moving ? Math.abs(Math.sin(T * 9 + seed * 5)) * R * 0.022 : 0;
      if (clear(c.x, c.y)) { cart(ctx, c.x, c.y - hop, Math.max(8 * px, R * 0.36), c.face, c.step, c.moving); figs++; stat.carts++; n++; }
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
      // the camp's fire, behind the woodcutter's back
      if (w.fire && k === 0) { const fx = x - face * H * 1.0, fy = y + H * 0.12; if (clear(fx, fy)) { campfire(ctx, fx, fy, H, T, seed, still, phone); stat.cues++; if (!still) stat.smoke++; n++; } }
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
          else if (w.act === 'pick') {
            puff(ctx, sx, sy, H, kk, 'rgb(226,218,200)'); bits(ctx, sx, sy, H, kk, '#cfc8b8', 3, ph);
            // (the Quarry's stone dust: a second, wider puff that drifts off low)
            if (s.kind === 'quarry' && !phone) puff(ctx, sx + face * H * 0.25 * kk, sy + H * 0.2, H * 1.5, kk, 'rgb(232,226,210)');
          }
          else if (w.act === 'hammer') bits(ctx, sx, sy - H * 0.1, H, kk, '#ffc45a', 5, ph);
          else {
            // a plot under way: dust off the timber, chips of it, and a spark where the hammer lands
            puff(ctx, sx, sy + H * 0.2, H, kk, 'rgb(214,198,168)'); bits(ctx, sx, sy, H, kk, '#e2c08a', 3, ph);
            if (w.sparks && kk < 0.45) spark(ctx, sx, sy - H * 0.05, H, kk / 0.45);
          }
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
 * finished); `lands()` → {lands, built} for a world without plots (landWorkSpots) or null; `selected()`, `tokens()` as map/villagelife.mjs. Returns {off(), stats(), enable(on)}.
 */
export function installBuildingWork(fx, { plots = () => null, village = () => null, lands = () => null, now = () => 0, selected = () => null, tokens = () => null, clock = () => globalThis.performance?.now?.() ?? Date.now(), budget = BUDGET_MS } = {}) {
  if (!fx || typeof fx.onPaint !== 'function') return { off() {}, stats: buildingWorkStats, enable() {} };
  Object.assign(stat, { density: 1, ms: 0, spots: 0, workers: 0, carts: 0, crops: 0, bits: 0, sails: 0, smoke: 0, embers: 0, cues: 0, hidden: 0, frames: 0, slow: 0, mode: null, pausedAt: 0, kinds: {} });
  const read = f => { try { return f(); } catch { return null; } };
  const hidden = () => { try { return !!globalThis.document?.hidden; } catch { return false; } };
  let enabled = true, timer = null, last = 0, spots = [], live = false;
  const on = st => enabled && st.mode !== 'off' && st.zoom * R >= BLDWORK_MIN_R && st.size?.width > 0 && !hidden();
  const spotsNow = () => {
    const list = read(plots);
    if (Array.isArray(list)) return bldWorkSpots(list, read(now), read(village));
    const l = read(lands);
    return l ? landWorkSpots(read(village), l.lands, l.built, read(now)) : [];
  };
  // which art the buildings are drawn in now, and — over the code art, while this painter runs — its still picture told
  // to leave the sails and the forge's smoke to it (map/tilebuild.mjs setLiveCues; a change re-paints the still layers)
  const artOf = st => {
    const art = buildingArtNow().paint ? 'page' : 'code', now = art === 'code' && on(st);
    if (now !== live) { live = now; setLiveCues(live); st.invalidate?.(); }
    return art;
  };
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
    const art = artOf(st);
    if (!on(st)) return 0;
    spots = spotsNow();
    return paintBuildingWork(ctx, { ...st, spots, selected: read(selected), density: stat.density, art }, 'ground');
  });
  const offOver = fx.onPaint('over', (ctx, st) => {
    const art = artOf(st);
    if (!on(st)) { stat.mode = st.mode; stat.spots = 0; stat.workers = 0; stat.carts = 0; stat.sails = 0; stat.smoke = 0; return 0; }
    // (the ground pass of this paint read the record; a paint without it — the far view's top canvas — reads it here)
    if (!spots.length) spots = spotsNow();
    const t0 = clock();
    const n = paintBuildingWork(ctx, { ...st, spots, selected: read(selected), tokens: read(tokens), density: stat.density, art }, 'over');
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
    off() { offGround(); offOver(); if (timer) globalThis.clearTimeout?.(timer); timer = null; if (live) { live = false; setLiveCues(false); } },
    stats: buildingWorkStats,
    enable(b) { enabled = !!b; if (!enabled && live) { live = false; setLiveCues(false); } },
  };
}
