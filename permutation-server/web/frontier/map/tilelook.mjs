// tile-art (2026-12-08, owner inbox 1608 / 1814 "more tile variety"): the LOOKS of the ground. VISUAL ONLY.
//
// The rules know six kinds of land (grassland, plains, forest, hills, mountain, water) and nothing here changes
// which kind a tile is, what it costs, yields or lets pass. This module only chooses which PICTURE of its kind a
// tile wears, from the tile's world coordinates alone (no state, no clock, no Math.random: the same world looks the
// same on every screen and after every reload):
//
//   variant   six pictures of a kind instead of three: half the temperate tiles wear one of the new grounds
//             (art/looks/<kind>_<4..6>: a flower meadow, stony turf, a pond; tall straw, dry ground, poppies; a broad
//             down, a ridge, knolls; lily pads, a swell, a shoal), the other half the first art's own three.
//   biome     a climate, read from three slow noises over the map: temperate (the first art), sand, snow, ash, mist, swamp.
//             In a biome every kind keeps its own sign (grassland: tufts and bushes; plains: open and flat — dunes,
//             a snowfield, basalt plates, old slabs, a mire; hills: mounds with their stone; water: water) in the biome's
//             colours: baked grounds from the tile pipeline (art/looks/<biome>_<kind>_<1..3>,
//             docs/frontier/art/tiles2), and for everything else that stands on such a tile — the trees and the
//             mountains map/relief.mjs draws, river tiles, a site's clearing — the first art recoloured here, once
//             per sprite, into the biome's palette (`tint`).
//
// A lazy chunk: nothing the page loads first imports this file (the walletless demo's first-load budget). The page
// hands the map's painter one object (`createTileLook()` → map/sprites.mjs `setTileLook`); until then, and with
// `?tileart=off`, the map is drawn as before. Imports nothing: it shares no module with the page, so the bundler has
// nothing to split out of the first-load script.

/** The shared per-tile hash (inbox 2026-12-08-1850-tile-art-shared-seed): 32 bits from a tile's world coordinates and a salt. */
export function tileHash(q, r, salt = 0) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
/** The salts this module uses (tile-props keeps to 100 and above). */
export const SALT = Object.freeze({ variant: 1, heat: 2, strange: 3, heat2: 4, strange2: 5, wet: 6, wet2: 7 });

export const BIOMES = Object.freeze(['sand', 'snow', 'ash', 'mist', 'swamp']);
/** The kinds of ground the pipeline baked in every look (a wood stands on grassland's ground, a mountain on the hills': map/sprites.mjs RELIEF_GROUND). */
export const LOOK_GROUNDS = Object.freeze(['grassland', 'plains', 'hills', 'water']);
/** How many pictures of a kind a temperate tile chooses from, and a biome tile (the least any kind has; see PICTURES). */
export const VARIANTS = 6, BIOME_VARIANTS = 3;
/**
 * The new pictures each kind of ground has (expansion 2026-12-08 20:10: the most common kinds have more, so a region
 * repeats less): `temperate` are numbered from 4 (the first art keeps 1..3), `biome` from 1 in every biome, and
 * `coast` — a beach, worn by temperate grassland and plains that touch water — from 1.
 */
export const PICTURES = Object.freeze({
  temperate: Object.freeze({ grassland: 5, plains: 5, hills: 5, water: 3 }),
  biome: Object.freeze({ grassland: 5, plains: 5, hills: 3, water: 3 }),
  coast: Object.freeze({ grassland: 3, plains: 3, hills: 3, water: 3, forest: 2, mountain: 2 }),
  // (tiles-all: tile-art-3 #621's coast grounds — `<biome>_coast_<grassland|plains>_1`; the mist's were made jade, so the
  //  grey-teal mist (owner 22:11) keeps its own pictures on the shore)
  // (tile-variety-6: two more beaches per biome and the biome's own coast hills — docs/frontier/art/tilevariety6/_src/coast6.py)
  biomeCoast: Object.freeze({ grassland: 3, plains: 3, hills: 2 }),
});
/** The name of a tile's own sprite in art/looks for its look `lk` (createTileLook().of) and its kind of ground, or null. */
export function spriteOf(lk, name, kind = name) {
  if (!lk?.own || !LOOK_GROUNDS.includes(name)) return null;
  if (lk.b) return lk.coast && lk.b !== 'mist' && PICTURES.biomeCoast[name] ? `${lk.b}_coast_${name}_${1 + lk.n % PICTURES.biomeCoast[name]}` : `${lk.b}_${name}_${1 + lk.n % PICTURES.biome[name]}`;
  // (a coast under a wood or a mountain: its own ground picture — `kind` is the tile's land, `name` the ground under it)
  if (lk.coast && (kind === 'forest' || kind === 'mountain') && PICTURES.coast[kind]) return `coast_${kind}_${1 + lk.n % PICTURES.coast[kind]}`;
  if (lk.coast && PICTURES.coast[name]) return `coast_${name}_${1 + lk.n % PICTURES.coast[name]}`;
  return `${name}_${4 + lk.n % PICTURES.temperate[name]}`;
}
/**
 * The climate: a region is about CLIMATE_SPAN tiles across (a province is 9), with half that as a second, weaker
 * octave so its edge wanders. Three slow noises: where the first (heat) runs high the land is sand, low snow; else
 * where the second runs high ash, low mist; else where the third (wet) runs high swamp; else temperate. The
 * thresholds leave about a third of the world temperate (measured over 160,000 tiles by the module's test): regions
 * differ at a glance at the map's ordinary zoom (owner 2026-12-08 18:30).
 */
export const CLIMATE_SPAN = 9;
export const CLIMATE = Object.freeze({ sand: 0.66, snow: 0.34, ash: 0.645, mist: 0.355, swamp: 0.6 });

const smooth = t => t * t * (3 - 2 * t);
// (value noise on a square lattice over the hex plane: x = q + r / 2, y = r · √3 / 2)
function lattice(x, y, salt) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  const v = (i, j) => tileHash(i, j, salt) / 4294967296;
  const a = v(ix, iy), b = v(ix + 1, iy), c = v(ix, iy + 1), d = v(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function field(q, r, s1, s2) {
  const x = (q + r / 2) / CLIMATE_SPAN, y = (r * 0.8660254037844386) / CLIMATE_SPAN;
  return (lattice(x, y, s1) * 2 + lattice(x * 2.03 + 17.3, y * 2.03 - 9.1, s2)) / 3;
}
/** The biome of world tile (q, r): 'temperate' | 'sand' | 'snow' | 'ash' | 'mist' | 'swamp'. A pure function of (q, r). */
export function biomeAt(q, r) {
  const heat = field(q, r, SALT.heat, SALT.heat2);
  if (heat > CLIMATE.sand) return 'sand';
  if (heat < CLIMATE.snow) return 'snow';
  const strange = field(q, r, SALT.strange, SALT.strange2);
  if (strange > CLIMATE.ash) return 'ash';
  if (strange < CLIMATE.mist) return 'mist';
  return field(q, r, SALT.wet, SALT.wet2) > CLIMATE.swamp ? 'swamp' : 'temperate';
}
/** The picture a temperate tile chooses among its kind's six: 0 = the first art's own (its 1..3 by the old picker), else 4..6. */
export function variantAt(q, r) {
  const h = tileHash(q, r, SALT.variant);
  return h & 1 ? 4 + ((h >>> 8) % 3) : 0;
}
/** The picture a biome tile chooses among its kind's three (1..3). */
export const biomeVariantAt = (q, r) => 1 + ((tileHash(q, r, SALT.variant) >>> 8) % BIOME_VARIANTS);

// ------------------------------------------------------------------ the biomes' palettes (dark, middle, light)
const hex = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const ramp3 = (a, b, c) => [hex(a), hex(b), hex(c)];
/**
 * What the first art's colours turn into on a biome's land: its green ground and turf (`ground`), the leaves of its
 * trees (`leaf`), its grey stone (`rock`), its snow caps (`cap`: on ash the fire in the crater, on mist a cold light)
 * and its water. The baked looks (docs/frontier/art/tiles2/_src/tiles2.py P) are painted from the same colours.
 */
export const PALETTE = Object.freeze({
  sand: { ground: ramp3('#b8935a', '#dcc088', '#eed9a6'), leaf: ramp3('#56682e', '#879247', '#bdb468'), rock: ramp3('#7a4a30', '#b9794e', '#e0a878'), cap: hex('#f0dcae'), water: ramp3('#1f7f88', '#2aa3a6', '#7fdcd0') },
  snow: { ground: ramp3('#b9c8d6', '#e2eaf0', '#f8fbfc'), leaf: ramp3('#2c4a44', '#7c9a90', '#eef4f4'), rock: ramp3('#5e6570', '#8f98a4', '#dfe6ec'), cap: hex('#ffffff'), water: ramp3('#4a8fb8', '#72b3d2', '#c0e4f0') },
  // (fix-0730-tiles, owner 2026-12-09 07:30 Q-LPT-3 (b): the ash land's leaves are charred umber / ash-khaki, off the
  //  nation hues — they were Fjordal's orange, round Fjordal's home)
  ash: { ground: ramp3('#2e2b2a', '#4a4541', '#6a625a'), leaf: ramp3('#2c2620', '#5e5444', '#9a8c70'), rock: ramp3('#1c1918', '#3f3835', '#6e625a'), cap: hex('#ff8a2a'), water: ramp3('#16303a', '#24485a', '#4f8a94') },
  // (tiles-all, owner 2026-12-08 22:11 Q-VPR608-2 (b): GREY-TEAL, not purple. The ground ramp keeps dE76 >= 19 from every
  //  nation colour (palette.mjs FILL / DARK / LAND) under normal vision, protanopia and deuteranopia — nearest Ember's land
  //  #58727e; evidence/tile-integrate/mist/ and scripts/mistgrey.py)
  mist: { ground: ramp3('#7ba39e', '#8db0ab', '#9fbcb8'), leaf: ramp3('#3a6862', '#5f948c', '#a6d4cc'), rock: ramp3('#56686a', '#8a9c9e', '#c8d4d4'), cap: hex('#eef8f6'), water: ramp3('#2c5c62', '#43868c', '#8ac4c4') },
  swamp: { ground: ramp3('#3f5028', '#60703a', '#8a964e'), leaf: ramp3('#263f24', '#4a6e34', '#93a64a'), rock: ramp3('#3c4434', '#5e6850', '#8a9478'), cap: hex('#dfe6d0'), water: ramp3('#27402c', '#33503a', '#6c8c5c') },
});
const clamp01 = t => (t < 0 ? 0 : t > 1 ? 1 : t);
function ramp(stops, t, out) {
  const k = clamp01(t) * 2, i = k < 1 ? 0 : 1, f = k - i, a = stops[i], b = stops[i + 1];
  out[0] = a[0] + (b[0] - a[0]) * f; out[1] = a[1] + (b[1] - a[1]) * f; out[2] = a[2] + (b[2] - a[2]) * f;
  return out;
}
/**
 * One pixel of the first art in a biome's palette: `[r, g, b]` (0..255) → written into `out`. `kind`: 'ground' (a
 * tile: its green turns into the biome's ground, its water into the biome's water, its earth stays earth), 'tree'
 * (the leaves turn, the bark stays), 'mountain' (stone, cap and the turf at its foot turn). Pure; exported for tests.
 */
export function tintPixel(r, g, b, biome, kind, out = [0, 0, 0]) {
  const P = PALETTE[biome];
  out[0] = r; out[1] = g; out[2] = b;
  if (!P) return out;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn, lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (sat < 24) {
    // grey: snow where it is light (a mountain's cap), stone otherwise
    if (kind === 'mountain' && lum > 196) { const k = lum / 255; out[0] = P.cap[0] * k; out[1] = P.cap[1] * k; out[2] = P.cap[2] * k; return out; }
    if (kind === 'tree') return out;
    ramp(P.rock, (lum - 40) / 170, out);
    const keep = kind === 'mountain' ? 0.15 : 0.45;
    out[0] += (r - out[0]) * keep; out[1] += (g - out[1]) * keep; out[2] += (b - out[2]) * keep;
    return out;
  }
  // bark, trodden earth, a tile's skirt (red over green by a clear step): left as they are
  if (r > g + 12 && g >= b) { if (kind !== 'mountain') return out; ramp(P.rock, (lum - 40) / 170, out); return out; }
  if (g >= b + 6) return ramp(kind === 'tree' ? P.leaf : P.ground, (lum - 44) / 124, out);
  if (b > g + 6 || (b > r + 18 && g > r + 10)) return kind === 'ground' ? ramp(P.water, (lum - 50) / 120, out) : out;
  return out;
}

/**
 * (tiles-all, owner 2026-12-08 22:11) A look's OWN sprite regraded once, as tint does the first art: `kind` 'mistgrade'
 * turns the mist land's baked purple (ground, stones, crystals) grey-teal (Q-VPR608-2 (b)); 'lavagrade' takes 30 % of
 * the brightness off the ash land's baked lava (bright orange / red pixels). Pure; exported for tests.
 */
export const LAVA_DIM = 0.7;
export function gradePixel(r, g, b, biome, kind, out = [0, 0, 0]) {
  out[0] = r; out[1] = g; out[2] = b;
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.02) return out;
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r / 255 ? ((g - b) / 255 / d) % 6 : mx === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4;
  h = (h * 60 + 360) % 360;
  if (kind === 'lavagrade') {
    if ((h <= 48 || h >= 350) && s > 0.55 && l > 0.4) { out[0] = r * LAVA_DIM; out[1] = g * LAVA_DIM; out[2] = b * LAVA_DIM; }
    return out;
  }
  if (kind !== 'mistgrade' || h < 215 || h > 335 || s < 0.08) return out;
  // purple → grey-teal: hue 172°, the saturation cut, the ground's lightness lifted into the palette's ramp (highlights
  // kept); never darker than 0.56: a darker grey-teal comes within dE 15 of Ember's land colour for colour-blind eyes
  const S = Math.min(s * 0.45, 0.22), L = l < 0.7 ? Math.max(0.56, 0.54 + (l - 0.3) * 0.35) : l, H = 172 / 360;
  const q2 = L < 0.5 ? L * (1 + S) : L + S - L * S, p2 = 2 * L - q2;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p2 + (q2 - p2) * 6 * t : t < 0.5 ? q2 : t < 2 / 3 ? p2 + (q2 - p2) * (2 / 3 - t) * 6 : p2; };
  out[0] = f(H + 1 / 3) * 255; out[1] = f(H) * 255; out[2] = f(H - 1 / 3) * 255;
  return out;
}

const tinted = new WeakMap();
/** (perf-tiles) A finished canvas as an ImageBitmap where the canvas can give one up (else the canvas): map/relief.mjs settled. */
const settledTint = (cv) => { try { return typeof cv?.transferToImageBitmap === 'function' ? cv.transferToImageBitmap() : cv; } catch { return cv; } };
/**
 * A sprite (an image or a canvas) recoloured into a biome's palette: a canvas of the same pixels, made once per
 * sprite, biome and kind. Where no canvas can be made or read (a test without one), the sprite itself.
 */
export function tint(img, biome, kind = 'ground') {
  if (!img || typeof img !== 'object' || !PALETTE[biome]) return img;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) return img;
  let per = tinted.get(img);
  if (!per) tinted.set(img, per = new Map());
  const key = `${biome}/${kind}`;
  if (per.has(key)) return per.get(key);
  let out = img;
  try {
    const canvas = () => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
    // (read on one canvas, kept on another: a canvas that was read from is slow to draw from afterwards, and a wood
    //  draws its trees from these on every frame — measured: 20 ms a frame over a whole world in view)
    const c = canvas()?.getContext?.('2d', { willReadFrequently: true });
    if (c) {
      c.drawImage(img, 0, 0, w, h);
      const im = c.getImageData(0, 0, w, h), d = im.data, px = [0, 0, 0], grading = kind === 'mistgrade' || kind === 'lavagrade';
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        (grading ? gradePixel : tintPixel)(d[i], d[i + 1], d[i + 2], biome, kind, px);
        d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2];
      }
      // (the pixels go back onto the canvas they were read from, and that canvas is drawn onto a fresh one, never read.
      //  Measured 2026-12-08 on the spectator's whole-world view: what costs is the NUMBER of different small canvases a
      //  frame draws from in turn — plain copies of the first art's pieces cost the same as recoloured ones, and one
      //  large shared sheet cost more — not how a piece was made)
      // (tiles-all, verify-pr608: a tree's or a mountain's recolour is kept at half its size a side — drawn scaled into
      //  the same box — so the distinct pictures a frame draws from hold a quarter of the pixels)
      c.putImageData(im, 0, 0);
      const half = kind !== 'ground' && !grading && w >= 16 && h >= 16;
      const W = half ? Math.ceil(w / 2) : w, H = half ? Math.ceil(h / 2) : h;
      const cv = !half ? canvas() : typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: W, height: H }) : null;
      const g = cv?.getContext?.('2d');
      if (g) {
        if (half) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c.canvas, 0, 0, W, H); } else g.drawImage(c.canvas, 0, 0);
        // (perf-tiles: handed on as an ImageBitmap — the same pixels; a wood draws its trees from these on every frame)
        out = settledTint(cv);
      }
    }
  } catch { out = img; }
  per.set(key, out);
  return out;
}

/** How near one of the viewer's own villages a tile is drawn temperate, in tiles (owner 2026-12-09 00:44, Q-VPR613-1 (b)). */
export const HOME_REACH = 2;
/** (perf-tiles) How many tiles' climate one look keeps before it starts again (a few screens of the spectator's view). */
const CLIMATE_KEEP = 200_000;

/**
 * The object the map's painter asks (map/sprites.mjs setTileLook):
 *   of(q, r)                          → `{ b, v, own }`: the tile's biome ('' = temperate), its picture, and whether its
 *                                       plain ground is one of the new sprites (then what lies low on it is in that sprite)
 *   ground(art, size, lk, name, img)  → the sprite to draw for the tile's ground: `name` its kind of ground when the
 *                                       tile is plain land (no river, no site), else null; `img` the first art's sprite
 *   tint(img, biome, kind)            → the recoloured sprite (trees, mountains, props of a river or a site)
 *   near(q, r, homes)                 → whether the tile is within HOME_REACH tiles of one of `homes` (`[{q, r}]`, the
 *                                       viewer's own villages): the painter then asks `of` with `home` (Q-VPR613-1 (b))
 *   ink(rgb, biome, kind)             → one colour `[r, g, b]` in the biome's palette (tiles-all: tile-edges' bushes
 *                                       and reeds are drawn by code in fixed greens; they wear the biome's colours)
 */
export function createTileLook() {
  const NONE = Object.freeze({ b: '', v: 0, n: 0, own: false, coast: false });
  // (perf-tiles: the climate of a tile is a pure function of (q, r) — three noises of two octaves each — and the painter
  //  asks it for every tile in view each time its model is re-read: kept, q → r → biome, up to CLIMATE_KEEP tiles)
  let climate = new Map(), kept = 0;
  const biomeOf = (q, r) => {
    let row = climate.get(q);
    if (!row) { if (kept >= CLIMATE_KEEP) { climate = new Map(); kept = 0; } climate.set(q, (row = new Map())); }
    let b = row.get(r);
    if (b === undefined) { b = biomeAt(q, r); row.set(r, b); kept++; }
    return b;
  };
  return {
    /** `coast`: the tile is land that touches water (the painter knows its neighbours; this module only coordinates). */
    // `home` (tiles-all, owner 22:11 Q-VPR608-1 (b)): the tile is in the viewer's home province — its look is temperate
    // (owner 12-09 00:44 Q-VPR613-1 (b): or within HOME_REACH tiles of one of the viewer's own villages — `near`)
    of(q, r, coast = false, home = false) {
      const biome = home ? 'temperate' : biomeOf(q, r), h = tileHash(q, r, SALT.variant), n = h >>> 8;
      if (biome !== 'temperate') return { b: biome, v: 1 + (n % BIOME_VARIANTS), n, own: true, coast };
      if (coast) return { b: '', v: 0, n, own: true, coast: true };
      return h & 1 ? { b: '', v: 4 + (n % 3), n, own: true, coast: false } : NONE;
    },
    ground(art, size, lk, name, img, kind = name) {
      if (!lk.own) return img;
      const sprite = name ? spriteOf(lk, name, kind) : null;
      if (sprite) {
        const own = art.image('looks', size, sprite);
        // (tiles-all, owner 22:11: the mist's baked purple turns grey-teal, the ash's baked lava loses 30 % of its brightness)
        if (own) return lk.b === 'mist' ? tint(own, 'mist', 'mistgrade') : lk.b === 'ash' ? tint(own, 'ash', 'lavagrade') : own;
      }
      // (a river tile, a site's clearing, or the look's own sprite still on its way: the first art in the biome's colours)
      return lk.b && img ? tint(img, lk.b, 'ground') : img;
    },
    tint,
    near(q, r, homes) { for (const h of homes) if (Math.max(Math.abs(q - h.q), Math.abs(r - h.r), Math.abs(q + r - h.q - h.r)) <= HOME_REACH) return true; return false; },
    ink(rgb, biome, kind = 'tree') { const o = tintPixel(rgb[0], rgb[1], rgb[2], biome, kind); return [Math.round(o[0]), Math.round(o[1]), Math.round(o[2])]; },
  };
}
