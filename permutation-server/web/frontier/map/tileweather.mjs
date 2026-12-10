// Weather over the land (tile-weather; r0ze 2026-12-08 19:59 「演出。増やしていこう」, the Realms finding "motion from weather
// (rain) and particles"): at the near view the sky does something over each kind of land — snow falls on the snow land,
// ash and embers drift over the volcanic land, showers of rain come and go over the temperate land, gusts of sand cross
// the desert, banks of mist roll over the mist land and the swamp.
//
// VISUAL ONLY. Nothing here reads or writes a rule, a number or the world. It reads where a tile is, tile-art's look of
// it (`t.lk.b`, the biome), whether something stands on it (a village, a camp, a path building), the effects clock and
// the turn's NUMBER (to pick where the weather is now — nothing of a turn's content). Weather changes no rule: it never
// slows a march, never hides a host, is never the only sign of anything. It has no sound.
//
// How (the same engine and manners as map/tilefx.mjs and fx/idle.mjs):
//   - one painter on fx.onPaint('over'): over the land and its props, UNDER the hosts, their flags, the markers, the
//     selected tile's upper ring and every label (map/sprites.mjs draws those after this pass) — weather cannot cover them;
//   - where it is: ONE slow field over the whole world (value noise on a grid of FIELD_CELL tiles, hashed with the shared
//     tileHash, salts 700..799) that drifts east by FIELD_DRIFT cells a turn. A tile's biome says what the field means
//     there: rain only where the field is high (showers come, pass and go), snow / ash / mist always a little and more
//     under a front, sand in gusts. The same turn and the same tile give the same weather on every device and replay;
//   - what it draws: marks whose places are functions of the effects clock and the tile's hash (no particle pool, no
//     update step, nothing kept for a tile out of view) — each a small rectangle (fillRect: a flake, a streak of rain
//     leaning under one shear, a streak of sand), no gradient, no path — plus, under the strongest weather, a thin veil
//     on the tile's own hex, the ring where a raindrop lands, and one soft bank a mist tile (pre-rendered stamps);
//   - only tiles in view and in sight (not cloud, not unopened / distant, surveyed at L3; Q-TFX-1 (a)). A tile with a
//     village, a camp or a path building on it, the viewer's larger own village, the tiles the village's BUILDINGS
//     stand on (the board's plots, owner Q-VPR634-1 (b)) and the SELECTED tile get no weather at
//     all, and every mark is drawn only while the tile UNDER it is land in sight without any of those (a flake that
//     would cross a village, the selected tile or land out of sight is simply not drawn there);
//   - alpha caps: a veil never above VEIL_ALPHA, a bank never above BANK_ALPHA (the land stays readable under them);
//   - full motion: everything; reduced motion: the still mist banks only (nothing travels, no frame asked); effects off,
//     a hidden page or the far view (hex under TILEWEATHER_MIN_R screen px): nothing;
//   - frames: its own timer asks one about every TILEWEATHER_FRAME_MS only while weather is on screen and nothing else
//     painted the map in that time (idle life and tile-fx ask at the same pace: no frame is added while they do);
//   - a budget: at most MAX_MARKS marks and MAX_FACES veils + banks a frame (with more tiles in view the marks are
//     kept where the weather is strongest: the heart of a front stays a shower, its thin edge goes first), the tiles
//     under weather are found once and kept between frames (nothing hashed while the turn stands), and the painter
//     times itself: when its mean passes BUDGET_MS a frame the weather halves (down to an eighth, then none for a
//     while), and comes back only after a long quiet run (map/tilefx.mjs's machinery, with a third of its budget).
//
//   weatherField(q, r, turn)        → 0..1, the field at a tile on a turn (pure)
//   weatherAt(biome, q, r, turn)    → {kind, i} | null: what the sky does over that tile (i in 0..1) (pure)
//   paintTileWeather(ctx, st)       → how many tiles it drew on (st as fx.onPaint gives it + st.turn, st.selected, st.plots, st.density)
//   installTileWeather(fx, opts)    → put the painter on an engine; returns {off(), stats(), enable(on), at(t), force(turn)}
import { RADIUS, FLATTEN } from '../../map.mjs';

const R = RADIUS, TAU = Math.PI * 2;
/** Weather is drawn from this many screen px of hex radius (map/tilefx.mjs TILEFX_MIN_R: a phone's normal zoom has it). */
export const TILEWEATHER_MIN_R = 30;
/** The longest the sky stands still while weather shows, ms (fx/idle.mjs IDLE_FRAME_MS). */
export const TILEWEATHER_FRAME_MS = 160;
/** The painter's mean ms a frame before the weather is halved (brief: ≤ 0.5 ms a frame, auto-thin). */
export const BUDGET_MS = 0.5;
/** The most marks (streaks, flakes, embers, rings) of one frame; more tiles in view share them, the strongest weather first. */
export const MAX_MARKS = 700;
/** The most faces (a veil on a hex, a mist bank) of one frame at 1 device px a world px: each costs by its area (about 10 µs in a software renderer); divided by the screen's density (up to 3). */
export const MAX_FACES = 24;
/** A tile gets its veil from this strength of weather on. */
export const VEIL_FROM = 0.6;
/** The alpha caps of what lies on a tile's whole face. */
export const VEIL_ALPHA = 0.14, BANK_ALPHA = 0.3;
/** The field's grid, in tiles, and how far it drifts east a turn, in cells (a shower crosses a place in about 8 turns). */
export const FIELD_CELL = 5, FIELD_DRIFT = 0.12;
/** This file's salts in the shared tileHash contract (tile-art 1..7, props 100..199, edges 200..219, paths 300..399, tile-fx 400..499, water 600..699). */
export const TILEWEATHER_SALT = Object.freeze({ field: 700, seed: 701, round: 702, share: 703 });

/** Shared per-tile hash (tile-art's contract, own copy): 32-bit, world tile coords + salt. */
export function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
const unit = (q, r, salt) => tileHash(q, r, salt) / 4294967296;
const frac = x => x - Math.floor(x);
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const ramp = (v, lo, hi) => clamp01((v - lo) / (hi - lo));
const smooth = k => k * k * (3 - 2 * k);

/** What the sky does over each of tile-art's biomes (map/tilelook.mjs biomeAt). */
export const WEATHER_OF = Object.freeze({ temperate: 'rain', snow: 'snow', ash: 'ash', sand: 'sand', mist: 'mist', swamp: 'mist' });
/** How the field reads there: `base` always, the rest between `lo` and `hi` of the field. Rain and sand have no base: they come and go. */
export const WEATHER_CURVE = Object.freeze({
  rain: Object.freeze({ base: 0, lo: 0.58, hi: 0.74 }),
  snow: Object.freeze({ base: 0.3, lo: 0.4, hi: 0.75 }),
  ash: Object.freeze({ base: 0.3, lo: 0.4, hi: 0.75 }),
  sand: Object.freeze({ base: 0, lo: 0.46, hi: 0.66 }),
  mist: Object.freeze({ base: 0.45, lo: 0.35, hi: 0.7 }),
});

/** The weather field at tile (q, r) on `turn` (a number; fractions are the time between two turns): 0..1. Pure. */
export function weatherField(q, r, turn = 0) {
  const t = Number.isFinite(turn) ? turn : 0;
  // (axial → a square-ish grid, so a front is round on the map and not a rhombus; then the drift east)
  const u = (q + r / 2) / FIELD_CELL - t * FIELD_DRIFT, v = (r * 0.866) / FIELD_CELL;
  const iu = Math.floor(u), iv = Math.floor(v), fu = smooth(u - iu), fv = smooth(v - iv);
  const a = unit(iu, iv, TILEWEATHER_SALT.field), b = unit(iu + 1, iv, TILEWEATHER_SALT.field), c = unit(iu, iv + 1, TILEWEATHER_SALT.field), d = unit(iu + 1, iv + 1, TILEWEATHER_SALT.field);
  return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
}

/** What the sky does over a tile of `biome` at (q, r) on `turn`: {kind, i} with i in (0, 1], or null (clear sky). Pure. */
export function weatherAt(biome, q, r, turn = 0) {
  const kind = WEATHER_OF[biome];
  if (!kind) return null;
  const c = WEATHER_CURVE[kind], i = c.base + (1 - c.base) * ramp(weatherField(q, r, turn), c.lo, c.hi);
  return i >= 0.05 ? { kind, i } : null;
}

const visible = t => !t.cloud && t.fog !== 'unopened' && t.fog !== 'distant' && (t.lv === undefined || t.lv >= 3);
const inView = (st, x, y, pad) => Math.abs(x - st.view.x) < st.size.width / 2 / st.zoom + pad && Math.abs(y - st.view.y) < st.size.height / 2 / st.zoom + pad;
const biomeOf = (t, st) => { try { return st?.biomeAt ? st.biomeAt(t.q, t.r) : t.lk?.b || 'temperate'; } catch { return 'temperate'; } };
/** Something stands here that weather must leave alone: a village, a camp, a path building, the viewer's large own village. */
const built = t => (t.site !== undefined && !!t.state) || !!t.camp || !!t.hero || (t.path?.length ?? 0) > 0;
/**
 * The tiles the village's buildings stand on (owner Q-VPR634-1 (b), 2026-12-09: no weather on them, as on the village's
 * own tile). The tile model does not carry them: the page hands the board record's plots (`st.plots`, [{p, q, tile}] —
 * map/sprites.mjs draws a building or its scaffold on each), read here as one string of "p,q,tile" keys.
 */
const plotSig = list => (Array.isArray(list) && list.length ? list.map(x => `${x?.p},${x?.q},${x?.tile}`).join(';') : '');
const keyOf = (q, r) => (q + 32768) * 65536 + (r + 32768);
/** The key of the tile under a world point (the inverse of map.mjs `project`, rounded as cube coordinates are). */
const SQRT3 = Math.sqrt(3);
function keyUnder(x, y) {
  const rf = y / (R * 1.5 * FLATTEN), qf = x / (SQRT3 * R) - rf / 2, sf = -qf - rf;
  let q = Math.round(qf), r = Math.round(rf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(Math.round(sf) - sf);
  if (dq > dr && dq > ds) q = -r - Math.round(sf); else if (dr > ds) r = -q - Math.round(sf);
  return keyOf(q, r);
}
const hexPath = (ctx, x, y) => { for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3, px = x + Math.cos(a) * R, py = y + Math.sin(a) * R * FLATTEN; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); };

// ------------------------------------------------------------------ the sprites (made once, stamped with drawImage)
// What a canvas does cheaply decides the shapes (measured on a bare canvas in headless Chromium, software GL, in
// evidence/tile-weather/micro: frame time against the number of calls a frame):
//   - a small fillRect — a flake, a leaning streak under a shear — costs under 0.1 µs of script and nothing measurable to
//     rasterise (8,000 a frame within one 120 Hz frame): the falling marks are those, one call each;
//   - a stamp the size of a tile (a veil, a bank, a window of a scrolling weather texture) costs by its AREA, about
//     2 ns a pixel = 6–13 µs each: only a few a frame (MAX_FACES), and no scrolling textures;
//   - ONE path holding all the marks of a frame (fewer calls) was the slowest of all on the spectator's page: a path
//     that spans the screen is rasterised as a screen-sized mask.
const SPRITE_PX = 64, HEX_W = 96;
/** (fix-lp85, LP85-5) A streak of blown sand: a light tint of the sand land, never near-white, at most this alpha. */
const SAND_STREAK = 'rgb(240,214,158)', SAND_ALPHA = 0.5;
const VEIL = Object.freeze({ rain: 'rgb(52,72,104)', snow: 'rgb(255,255,255)', ash: 'rgb(60,50,48)', sand: 'rgb(226,196,130)' });
let sprites = null;
function makeSprites() {
  if (sprites !== null) return sprites;
  sprites = false;
  try {
    const canvas = (w, h, wk) => { const c = globalThis.OffscreenCanvas ? new globalThis.OffscreenCanvas(w, h) : globalThis.document?.createElement?.('canvas') ?? null; if (!c) return [null, null]; c.width = w; c.height = h; c.wk = wk; return [c, c.getContext?.('2d') ?? null]; };
    const out = {};
    // a mist bank: a soft round body (the mist land's own light grey-teal, tiles-all owner 22:11 — never a nation's colour)
    { const [c, g] = canvas(SPRITE_PX, SPRITE_PX, 'bank'); if (!g?.createRadialGradient) return sprites;
      const h = SPRITE_PX / 2, gr = g.createRadialGradient(h, h, 0, h, h, h);
      gr.addColorStop(0, 'rgba(232,244,240,1)'); gr.addColorStop(0.5, 'rgba(214,232,228,0.6)'); gr.addColorStop(1, 'rgba(200,222,218,0)');
      g.fillStyle = gr; g.fillRect(0, 0, SPRITE_PX, SPRITE_PX); out.bank = c; }
    // a veil: the tile's own hex in the kind's tint (stamped at the veil's alpha)
    const hh = Math.round(HEX_W * 2 / SQRT3 * FLATTEN);
    for (const [kind, col] of Object.entries(VEIL)) {
      const [c, g] = canvas(HEX_W, hh, `veil-${kind}`); if (!g?.beginPath) return sprites;
      g.fillStyle = col; g.beginPath();
      for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3, x = HEX_W / 2 + Math.cos(a) * HEX_W / SQRT3, y = hh / 2 + Math.sin(a) * hh / 2; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.closePath(); g.fill(); out[`veil-${kind}`] = c;
    }
    // the ring a raindrop leaves
    { const [c, g] = canvas(32, 24, 'ring'); if (!g?.ellipse) return sprites; g.strokeStyle = 'rgb(226,240,252)'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(16, 12, 13, 9, 0, 0, TAU); g.stroke(); out.ring = c; }
    sprites = out;
  } catch { sprites = false; }
  return sprites;
}

/** Per-frame figures (the probe and the tests read them). `kinds`: tiles drawn on in the last frame, by kind. */
const stat = { density: 1, ms: 0, tiles: 0, marks: 0, faces: 0, banks: 0, finds: 0, kept: 0, selected: false, frames: 0, slow: 0, mode: null, kinds: {}, pausedAt: 0, turn: 0 };
const DENSITY_MIN = 0.125, PAUSE_FRAMES = 600, RECOVER_FRAMES = 300;
/** What a tile of each kind asks for at full weather: marks (streaks / flakes / embers). */
/** The marks a tile asks for at full weather. */
const MARKS = Object.freeze({ rain: 10, snow: 10, ash: 8, sand: 5, mist: 0 }), MARKED = Object.freeze(['rain', 'snow', 'ash', 'sand']);

// The tiles under weather are found once and kept while the map's model (its tiles array), the field's turn (in steps of
// a sixteenth), the selected tile and the biome reader stay, and for four seconds at most (tile-art's looks arrive on the
// tiles a little after the first paint). The map makes a new model often while the view moves (measured on the
// spectator's page: on about half of the frames of a pan, ~1,000 tiles each), so the weather of a PLACE is kept apart,
// by its coordinates, for as long as the turn's step stands: a new model is walked again, but nothing is hashed again.
const TURN_STEP = 16, MEMO_SECS = 4, NEIGHBOURS = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]);
let memo = { tiles: null, tq: NaN, sel: '', pk: '', plots: null, biomeAt: null, at: NaN, list: [], open: new Set(), shut: new Set(), selected: false };
let places = { tq: NaN, at: new Map() };
function under(st, tq, sel) {
  const tiles = st.tiles ?? [], T = st.t ?? 0, sk = sel ? `${sel.p},${sel.q},${sel.idx}` : '', pk = plotSig(st.plots);
  if (memo.tiles === tiles && memo.tq === tq && memo.sel === sk && memo.pk === pk && memo.biomeAt === (st.biomeAt ?? null) && T >= memo.at && T - memo.at < MEMO_SECS) return memo;
  if (places.tq !== tq || places.at.size > 20000) places = { tq, at: new Map() };
  const list = [], open = new Set(), shut = new Set(), at = places.at, plots = pk ? new Set(pk.split(';')) : null;
  let selected = false;
  for (const t of tiles) {
    if (!visible(t)) continue;
    const key = keyOf(t.q, t.r), mine = !!sel && t.idx === sel.idx && t.p === sel.p && t.pq === sel.q;
    if (mine || built(t) || (plots !== null && plots.has(`${t.p},${t.pq},${t.idx}`))) { shut.add(key); if (mine) selected = true; continue; }
    open.add(key);
    const b = biomeOf(t, st);
    let w = at.get(key);
    if (!w || w.b !== b) { const x = weatherAt(b, t.q, t.r, tq); w = { b, kind: x?.kind ?? null, i: x?.i ?? 0 }; at.set(key, w); }
    // (the fourth: are the tile's surroundings all open land — asked for only when the tile draws marks, see `clear`)
    if (w.kind) list.push(t, w.kind, w.i, undefined);
  }
  memo = { tiles, tq, sel: sk, pk, plots, biomeAt: st.biomeAt ?? null, at: T, list, open, shut, selected };
  stat.finds++;
  return memo;
}
/**
 * Are the six neighbours of the kept list's tile at `j`, and the tile straight behind them, all open land? Then none of
 * its marks can reach anything kept clear or out of sight (a mark stays over the tile and its neighbours; the top of a
 * raindrop's fall just dips into the tile two rows up), and they need no test of their own. Found once a tile.
 */
function clear(m, j) {
  if (m.list[j + 3] === undefined) { const t = m.list[j], open = m.open; m.list[j + 3] = open.has(keyOf(t.q + 1, t.r - 2)) && NEIGHBOURS.every(([dq, dr]) => open.has(keyOf(t.q + dq, t.r + dr))); }
  return m.list[j + 3];
}

/**
 * The weather of this frame, over the props and under the hosts. `st`: fx.onPaint's state + `turn` (number, default 0),
 * `selected` ({p, q, idx} | null: the selected tile), `plots` ([{p, q, tile}] | null: the tiles of the village's buildings), `density` (the budget's share, default 1), `biomeAt` (optional).
 * Returns how many tiles it drew on.
 */
export function paintTileWeather(ctx, st) {
  const still = st.mode !== 'full', density = st.density ?? 1;
  stat.kinds = {}; stat.marks = 0; stat.banks = 0; stat.faces = 0; stat.kept = 0; stat.selected = false;
  if (st.mode === 'off' || !(density > 0)) return 0;
  const T = st.t ?? 0, px = st.px ?? 1, turn = Math.round((st.turn ?? 0) * TURN_STEP) / TURN_STEP, sel = st.selected ?? null;
  // 1. the tiles under weather now: in sight, nothing built on them, not the selected one (kept, see `under`) — and in view
  const found = under(st, turn, sel), { list: all, open, shut, selected } = found;
  const by = { rain: [], snow: [], ash: [], sand: [], mist: [] };
  stat.kept = shut.size; stat.selected = selected;
  let n = 0, want = 0;
  for (let j = 0; j < all.length; j += 4) {
    const t = all[j], kind = all[j + 1];
    if ((still && kind !== 'mist') || !inView(st, t.x, t.y, R * 1.5)) continue;
    // (sand comes in gusts: bands that sweep east over the dunes, a few seconds each)
    const i = kind === 'sand' ? all[j + 2] * clamp01((Math.sin(T * 0.9 - t.x / (R * 6) + t.y / (R * 11)) + 0.25) / 1.25) : all[j + 2];
    if (i < 0.05) continue;
    by[kind].push(t, i, j); n++; want += MARKS[kind] * i;
    stat.kinds[kind] = (stat.kinds[kind] ?? 0) + 1;
  }
  if (!n) return 0;
  const sp = makeSprites() || null, RAIN_LEAN = 0.3;
  ctx.globalCompositeOperation = 'source-over';
  // a mark is drawn only over land in sight with nothing built on it and not selected (`open`): what falls from above a
  // tile passes in front of the tiles behind it, and must not cross a village, the selected tile or land out of sight
  let free = false;
  const over = (x, y) => free || open.has(keyUnder(x, y));

  // 2. the faces — a veil on the tile's own hex under the strongest weather, a bank on a mist tile — cost by their area:
  //    MAX_FACES a frame, shared between the kinds by how many tiles ask, each kind's tiles picked by their hash
  let asks = by.mist.length / 3;
  if (!still) for (const kind of MARKED) { const list = by[kind]; for (let j = 0; j < list.length; j += 3) if (list[j + 1] >= VEIL_FROM) asks++; }
  // (a face's cost is its area in DEVICE pixels: on a dense screen — a phone at 3 px a CSS px — the same face is several
  //  times the pixels, so fewer of them a frame; `st.dpr` for tests, else the window's)
  const dense = Math.min(3, Math.max(1, (st.dpr ?? globalThis.devicePixelRatio ?? 1) * (st.zoom ?? 1)));
  const faceShare = Math.min(1, MAX_FACES / dense / Math.max(1, asks)) * density;
  const faced = t => faceShare >= 1 || unit(t.q, t.r, TILEWEATHER_SALT.share) < faceShare;
  let faces = 0;
  if (!still) for (const kind of MARKED) {
    const list = by[kind], img = sp?.[`veil-${kind}`] ?? null, w = SQRT3 * R, h = 2 * R * FLATTEN;
    for (let j = 0; j < list.length; j += 3) {
      const t = list[j], i = list[j + 1];
      if (i < VEIL_FROM || !faced(t)) continue;
      ctx.globalAlpha = Math.min(VEIL_ALPHA, (0.6 + 0.4 * ramp(i, VEIL_FROM, 1)) * (kind === 'snow' ? 0.7 : 1) * VEIL_ALPHA); faces++;
      if (img) ctx.drawImage(img, t.x - w / 2, t.y - h / 2, w, h);
      else { ctx.fillStyle = VEIL[kind]; ctx.beginPath(); hexPath(ctx, t.x, t.y); ctx.fill(); }
    }
  }

  // 3. mist banks: one soft bank a tile, rolling as a slow wave over the land (still under reduced motion)
  if (by.mist.length) {
    const list = by.mist, img = sp?.bank ?? null;
    for (let j = 0; j < list.length; j += 3) {
      const t = list[j], i = list[j + 1];
      if (!faced(t)) continue;
      const wave = still ? 0.7 : 0.5 + 0.5 * Math.sin(T * 0.22 - t.x / (R * 5) + t.y / (R * 8) + unit(t.q, t.r, TILEWEATHER_SALT.seed) * 1.5);
      const a = Math.min(BANK_ALPHA, BANK_ALPHA * i * (0.35 + 0.65 * wave));
      if (a < 0.02) continue;
      // (beside a tile that is kept clear the bank stays inside its own hex)
      let near = false;
      if (shut.size) for (const [dq, dr] of NEIGHBOURS) if (shut.has(keyOf(t.q + dq, t.r + dr))) { near = true; break; }
      const r = R * (near ? 0.86 : 1.1), dx = still || near ? 0 : Math.sin(T * 0.13 + unit(t.q, t.r, TILEWEATHER_SALT.round) * TAU) * R * 0.18;
      ctx.globalAlpha = a; stat.banks++; faces++;
      if (img) ctx.drawImage(img, t.x + dx - r, t.y - r * 0.6, r * 2, r * 1.2);
      else { ctx.fillStyle = 'rgb(220,236,232)'; ctx.globalAlpha = a * 0.5; ctx.beginPath(); hexPath(ctx, t.x, t.y); ctx.fill(); }
    }
  }
  stat.faces = faces;
  if (still) { ctx.globalAlpha = 1; return n; }

  // the marks of a frame are capped (MAX_MARKS). With more tiles in view than the cap feeds, the weather is kept where
  // it is strongest — the heart of a front stays a real shower and its thin edges go first — instead of a few stray
  // marks on every tile: each tile's part is its strength to a power that grows with the excess, then all are scaled to
  // the cap; the budget's share on top
  let sharp = 1, scale = density;
  if (want > MAX_MARKS) {
    sharp = Math.min(6, want / MAX_MARKS);
    let sum = 0;
    for (const kind of MARKED) { const list = by[kind]; for (let j = 0; j < list.length; j += 3) sum += MARKS[kind] * list[j + 1] ** sharp; }
    scale = Math.min(1, MAX_MARKS / Math.max(1, sum)) * density;
  }
  const count = (t, kind, i) => Math.floor(MARKS[kind] * (sharp === 1 ? i : i ** sharp) * scale + unit(t.q, t.r, TILEWEATHER_SALT.round));
  let marks = 0;

  // 4. rain: slanted streaks — upright thin rectangles under one shear, so each is a plain fillRect — and the rings where drops land
  if (by.rain.length) {
    const list = by.rain, H = R * 1.1, L = R * 0.42, wd = Math.max(1.3 * px, R * 0.034);
    let rings = null;
    ctx.save?.(); ctx.transform?.(1, 0, RAIN_LEAN, 1, 0, 0);
    ctx.globalAlpha = 0.7; ctx.fillStyle = 'rgb(214,232,248)';
    for (let j = 0; j < list.length; j += 3) {
      const t = list[j], m = count(t, 'rain', list[j + 1]), u0 = unit(t.q, t.r, TILEWEATHER_SALT.seed);
      if (!m) continue;
      free = clear(found, list[j + 2]);
      for (let k = 0; k < m; k++) {
        const h = frac(u0 * 7.31 + k * 0.618), per = 0.5 + 0.25 * frac(h * 9.1), f = frac(T / per + h * 5.3), up = 1 - f;
        const gx = t.x + (h - 0.5) * R * 1.5, gy = t.y + (frac(h * 3.7) - 0.5) * R * 0.9 * FLATTEN;
        if (f > 0.8 && k % 3 === 0 && over(gx - R * 0.12, gy) && over(gx + R * 0.12, gy)) (rings ??= []).push(gx, gy, (f - 0.8) / 0.2);
        // the drop's foot (x, y) and its tail up the wind (x − L·lean, y − L): both over open land, or it is not drawn
        const x = gx - up * H * RAIN_LEAN, y = gy - up * H;
        if (!over(x, y) || !over(x - L * RAIN_LEAN, y - L)) continue;
        // (under the shear x' = x + lean·y a rectangle that stands upright leans as the rain does)
        ctx.fillRect(x - RAIN_LEAN * y - wd / 2, y - L, wd, L); marks++;
      }
    }
    ctx.restore?.();
    if (rings) {
      const img = sp?.ring ?? null;
      for (let j = 0; j < rings.length; j += 3) {
        const g = rings[j + 2], rr = R * (0.04 + 0.08 * g);
        ctx.globalAlpha = 0.6 * (1 - g * 0.6);
        if (img) ctx.drawImage(img, rings[j] - rr, rings[j + 1] - rr * 0.7, rr * 2, rr * 1.4);
        else { ctx.fillStyle = 'rgb(226,240,252)'; ctx.fillRect(rings[j] - rr, rings[j + 1], rr * 2, Math.max(1.2 * px, R * 0.02)); }
        marks++;
      }
    }
  }

  // 5. snow: flakes that fall and sway, leaning with the wind when a front passes. White on the snow land's white ground
  //    would not show: each flake has a small blue-grey underside drawn first (it reads on snow; the white reads on wood and rock)
  if (by.snow.length) {
    const list = by.snow, H = R * 1.1, at = [];
    for (let j = 0; j < list.length; j += 3) {
      const t = list[j], i = list[j + 1], m = count(t, 'snow', i), u0 = unit(t.q, t.r, TILEWEATHER_SALT.seed);
      if (!m) continue;
      free = clear(found, list[j + 2]);
      for (let k = 0; k < m; k++) {
        const h = frac(u0 * 5.1 + k * 0.381), per = 3.2 + 2 * frac(h * 6.7), f = frac(T / per + h * 7.7), up = 1 - f;
        const gx = t.x + (h - 0.5) * R * 1.5, gy = t.y + (frac(h * 3.7) - 0.5) * R * 0.9 * FLATTEN;
        const x = gx - up * H * (0.1 + 0.5 * i) + Math.sin(T * 1.1 + k * 2.3 + u0 * 9) * R * 0.07, y = gy - up * H;
        if (!over(x, y)) continue;
        at.push(x, y, Math.max(2.4 * px, R * (0.055 + 0.04 * frac(h * 4.3))));
      }
    }
    ctx.globalAlpha = 0.5; ctx.fillStyle = 'rgb(112,134,168)';
    for (let j = 0; j < at.length; j += 3) { const s = at[j + 2]; ctx.fillRect(at[j] - s / 2 + s * 0.3, at[j + 1] - s / 2 + s * 0.45, s, s); }
    ctx.globalAlpha = 0.95; ctx.fillStyle = 'rgb(255,255,255)';
    for (let j = 0; j < at.length; j += 3) { const s = at[j + 2]; ctx.fillRect(at[j] - s / 2, at[j + 1] - s / 2, s, s); marks++; }
  }

  // 6. ash: pale grey flakes that sink and drift east, and a few embers the wind carries up
  if (by.ash.length) {
    const list = by.ash, H = R * 1.1;
    let embers = null;
    ctx.globalAlpha = 0.8; ctx.fillStyle = 'rgb(204,198,190)';
    for (let j = 0; j < list.length; j += 3) {
      const t = list[j], m = count(t, 'ash', list[j + 1]), u0 = unit(t.q, t.r, TILEWEATHER_SALT.seed);
      if (!m) continue;
      free = clear(found, list[j + 2]);
      for (let k = 0; k < m; k++) {
        const h = frac(u0 * 6.3 + k * 0.447), gx = t.x + (h - 0.5) * R * 1.3, gy = t.y + (frac(h * 3.7) - 0.5) * R * 0.9 * FLATTEN;
        if (k % 4 === 3) {
          // an ember: rises on the wind, quick, and goes out
          const f = frac(T / (1.6 + frac(h * 8.3)) + h * 3.9), ex = gx + f * R * 0.7 + Math.sin(T * 3 + k) * R * 0.04, ey = gy - f * H * 0.9;
          if (over(ex, ey)) (embers ??= []).push(ex, ey, Math.max(2.4 * px, R * 0.06) * (1 - 0.5 * f));
          continue;
        }
        const f = frac(T / (4 + 2 * frac(h * 6.7)) + h * 7.7), up = 1 - f;
        const x = gx - up * R * 0.8 + Math.sin(T * 0.8 + k * 1.9 + u0 * 7) * R * 0.09, y = gy - up * H, s = Math.max(2.2 * px, R * (0.045 + 0.035 * frac(h * 4.3)));
        if (!over(x, y)) continue;
        ctx.fillRect(x - s / 2, y - s / 2, s, s); marks++;
      }
    }
    if (embers) {
      ctx.globalAlpha = 0.95; ctx.fillStyle = 'rgb(255,150,60)';
      for (let j = 0; j < embers.length; j += 3) { const s = embers[j + 2]; ctx.fillRect(embers[j] - s / 2, embers[j + 1] - s / 2, s, s); marks++; }
    }
  }

  // 7. sand: long streaks of blown sand that rush east low over the dunes while a gust passes
  // (fix-lp85, loop-play85 LP85-5: near-white at 0.75, popping on and off whole, they read as white glitch dashes on the
  //  tan sand. Now a light sand tint, at most SAND_ALPHA, each streak fading in and out along its run and with the gust)
  if (by.sand.length) {
    const list = by.sand, w = R * 0.6, th = Math.max(1.5 * px, R * 0.04);
    ctx.fillStyle = SAND_STREAK;
    for (let j = 0; j < list.length; j += 3) {
      const t = list[j], m = count(t, 'sand', list[j + 1]), u0 = unit(t.q, t.r, TILEWEATHER_SALT.seed);
      if (!m) continue;
      free = clear(found, list[j + 2]);
      for (let k = 0; k < m; k++) {
        const h = frac(u0 * 9.7 + k * 0.41), f = frac(T / (0.9 + 0.4 * frac(h * 5.9)) + h * 3.1);
        const x = t.x + (f - 0.5) * R * 1.7, y = t.y + (frac(h * 5.7) - 0.5) * R * 0.9 * FLATTEN + Math.sin(f * TAU) * R * 0.03, len = w * (0.6 + 0.6 * frac(h * 2.9));
        if (!over(x - len / 2, y) || !over(x + len / 2, y)) continue;
        ctx.globalAlpha = SAND_ALPHA * Math.sin(f * Math.PI) * Math.min(1, 0.4 + list[j + 1]);
        ctx.fillRect(x - len / 2, y - th / 2, len, th); marks++;
      }
    }
  }
  ctx.globalAlpha = 1;
  stat.marks = marks;
  return n;
}

// ------------------------------------------------------------------ the engine
/** The figures of the last frames: {density, ms (mean ms a frame), tiles, marks, faces (veils + banks), banks, finds (times the tiles under weather were looked for), kept (tiles kept clear in view), selected (the selected tile was one), frames, slow, mode, kinds, turn}. */
export const tileWeatherStats = () => ({ ...stat, kinds: { ...stat.kinds } });

/**
 * Put the weather on an engine (fx/engine.mjs `fx`): its 'over' painter. `turn()` → the turn's number now (the field
 * follows it, eased over a few seconds so a front never jumps); `selected()` → the selected tile {p, q, idx} or null; `plots()` → the board's building plots [{p, q, tile}] or null;
 * `now()` the budget's clock. Returns {off(), stats(), enable(on) (the probe's paired A/B), at(t, turn?) (a model tile's weather
 * now or on a turn), force(turn | null) (the probe: hold the field at a turn)}.
 */
export function installTileWeather(fx, { turn = () => 0, selected = () => null, plots = () => null, now = () => globalThis.performance?.now?.() ?? Date.now(), budget = BUDGET_MS } = {}) {
  if (!fx || typeof fx.onPaint !== 'function') return { off() {}, stats: tileWeatherStats, enable() {}, at: () => null, force() {} };
  Object.assign(stat, { density: 1, ms: 0, tiles: 0, marks: 0, faces: 0, banks: 0, finds: 0, kept: 0, selected: false, frames: 0, slow: 0, mode: null, kinds: {}, pausedAt: 0, turn: 0 });
  const hidden = () => { try { return !!globalThis.document?.hidden; } catch { return false; } };
  const on = st => enabled && st.mode !== 'off' && st.zoom * R >= TILEWEATHER_MIN_R && st.size?.width > 0 && !hidden();
  let timer = null, last = 0, enabled = true, held = null, eased = null, easedAt = 0;
  // the turn the field is read at: the page's turn number, approached over a few seconds of the effects clock
  const turnNow = T => {
    if (held !== null) return held;
    let want = 0;
    try { want = Number(turn()); } catch { want = 0; }
    if (!Number.isFinite(want)) want = 0;
    if (eased === null || Math.abs(want - eased) > 3 || !(T >= easedAt)) eased = want;
    else eased += (want - eased) * Math.min(1, (T - easedAt) / 6);
    easedAt = T;
    return eased;
  };
  const again = st => {
    last = now();
    if (st.mode !== 'full' || timer || !globalThis.setTimeout) return;
    const wake = () => { timer = null; const quiet = now() - last; if (quiet >= TILEWEATHER_FRAME_MS - 8) st.invalidate?.(); else timer = globalThis.setTimeout(wake, TILEWEATHER_FRAME_MS - quiet); };
    timer = globalThis.setTimeout(wake, TILEWEATHER_FRAME_MS);
  };
  const offPaint = fx.onPaint('over', (ctx, st) => {
    // (fix-lp81 LP81-3: the figures say what this frame drew — Effects off reads mode 'off' and nothing, not the last weather
    //  frame's; `frames` counts only frames that painted weather)
    if (!on(st)) { stat.mode = st.mode; stat.tiles = 0; stat.marks = 0; stat.faces = 0; stat.banks = 0; stat.kinds = {}; return 0; }
    const t0 = now();
    let sel = null;
    try { sel = selected(); } catch { sel = null; }
    let plotList = null;
    try { plotList = plots(); } catch { plotList = null; }
    stat.turn = turnNow(st.t ?? 0);
    let n = 0;
    if (stat.density > 0) n = paintTileWeather(ctx, { ...st, turn: stat.turn, selected: sel, plots: plotList, density: stat.density });
    else { stat.kinds = {}; stat.marks = 0; stat.banks = 0; stat.faces = 0; }
    const spent = now() - t0;
    stat.mode = st.mode; stat.frames++; stat.tiles = n;
    // (one frame counts for twice the budget at most: the frame that finds the tiles again — a new turn step, a new model —
    //  or a collector's pause is a spike, not the weather's cost; a cost that stays is what halves it)
    stat.ms = stat.ms * 0.85 + Math.min(spent, budget * 2) * 0.15;
    // the budget (map/tilefx.mjs's): over it the weather halves, at the floor none for PAUSE_FRAMES frames, and a share
    // comes back only after RECOVER_FRAMES frames well under it (no blinking between shares)
    if (stat.ms > budget && stat.density > 0) { stat.density = stat.density > DENSITY_MIN ? stat.density / 2 : 0; stat.slow++; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; }
    else if (!stat.density) { if (stat.frames - stat.pausedAt >= PAUSE_FRAMES) { stat.density = DENSITY_MIN; stat.ms = budget * 0.75; stat.pausedAt = stat.frames; } }
    else if (stat.density < 1 && stat.ms < budget * 0.4 && stat.frames - stat.pausedAt >= RECOVER_FRAMES) { stat.density = Math.min(1, stat.density * 2); stat.pausedAt = stat.frames; }
    if (n) again(st);
    return n;
  });
  return {
    off() { offPaint(); if (timer) globalThis.clearTimeout?.(timer); timer = null; },
    stats: tileWeatherStats,
    enable(b) { enabled = !!b; },
    at: (t, on = stat.turn) => (t && visible(t) && !built(t) && !memo.plots?.has(`${t.p},${t.pq},${t.idx}`) ? weatherAt(biomeOf(t, null), t.q, t.r, on) : null),
    force(v) { held = v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v); },
  };
}
