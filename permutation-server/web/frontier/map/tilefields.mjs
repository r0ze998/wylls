// tile-fields-biome (2026-12-08, owner Q-VPR608-3 (b), inbox 2211): the land a village works, in its biome's look.
// VISUAL ONLY: which tiles carry a field or a yard is map/landuse.mjs landUse's answer, unchanged; this module only
// chooses how the picture is painted on a tile whose look (map/tilelook.mjs, as the painter reads it) is a biome:
//
//   field    a baked picture of the biome's farming from the tile pipeline (art/fields/field_<biome>_<1|2>, tile-art-3:
//            ash — dark earth and red crops in the art, drawn as cold grey earth and blue-violet crops (below);
//            sand — plots along water channels; snow — stubble under snow; swamp — paddies; mist — pale plots), one of two layouts by the tile's own seed. Until the sprite is here the
//            code-drawn field stands in (the painter counts the miss and paints the province again).
//   yard     the woodcutter's yard, the quarry and the mine are drawn by map/landuse.mjs as ever, once, onto a small
//            canvas, and their stone takes the biome's rock and their trodden ground the biome's earth (`yardPixel`).
//
// Temperate land (and so the viewer's home province, Q-VPR608-1 (b): the painter's look says '' there) is not touched:
// landuse.mjs paints it. A lazy chunk (demo/src/tilelook-start.mjs hangs it on the look as `landuse`); `?tilefields=off`
// leaves it out. Imports only map/tilelook.mjs, which rides in the same chunk.
//
// fix-625 (2026-12-09, tiles-all round 2 on the fields): the field art came from tile-art-3 before the owner's 22:11
// answers, so two biomes' sprites are regraded once when they arrive (`fieldPixel`, `gradeField`), as the ground is:
//   mist     the art is jade with white flowers (the jade the owner did not take: Q-VPR608-2 (b)). Every pixel goes to
//            the ground's grey-teal hue, its lightness into the band where grey-teal keeps dE76 >= 15 from every
//            nation colour for normal, protanope and deuteranope eyes (white would be Ember's, dark grey Ember's land).
//   ash      the fire colours (the red crops, the embers) lose 30 % of their brightness, as the ground's lava does.
//
// fix-0732-small (2026-12-09, owner Q-VTD-1 (b): "the ash fields under the same rule — drop the red or shift its hue"):
// the dimmed red was still Aster's own (dE 0.3 from #81242c), and under protanope / deuteranope eyes the dark olive
// earth was too (6-7 of 10 pixels under dE 15). So the ash field is regraded whole, as the mist field is:
//   ash      the fire colours first lose their 30 % (LAVA_DIM, kept), then go to a deep indigo (ASH_FIELD.fire: cold
//            embers, ash-bloom crops); everything else goes to a dark cold grey (ASH_FIELD.earth). Both bands keep
//            dE76 >= 15 from every nation colour for the three kinds of eyes — measured, this blue-violet is the only hue
//            that does so at a crop's middle lightness without being brighter than the dimmed red (green is the other,
//            brighter, and it is the temperate field's colour).
import { PALETTE, LAVA_DIM } from './tilelook.mjs';

/** The biomes that have field art, and how many layouts each has. */
export const FIELD_BIOMES = Object.freeze(['sand', 'snow', 'ash', 'mist', 'swamp']);
export const FIELD_LAYOUTS = 2;
/** The sprite (art/fields) of a field on `biome` land for the picture's seed, or null where the biome has none. */
export const fieldSprite = (biome, seed) => (FIELD_BIOMES.includes(biome) ? `field_${biome}_${1 + ((seed >>> 0) % FIELD_LAYOUTS)}` : null);

/** The mist fields' grade: hue (the ground's, tilelook.mjs gradePixel), and lightness / saturation from dark to light. */
export const MIST_FIELD = Object.freeze({ hue: 172, dark: 0.52, light: 0.72, satDark: 0.24, satLight: 0.10, from: 0.2, to: 0.95 });
/**
 * The ash fields' grade (Q-VTD-1 (b)): `fire` for the fire colours (the art's reds, oranges and crimsons), `earth` for
 * the rest — hue, saturation, and lightness from the art's dark (`from`) to its light (`to`).
 */
export const ASH_FIELD = Object.freeze({
  fire: Object.freeze({ hue: 245, sat: 0.8, dark: 0.18, light: 0.36, from: 0.08, to: 0.50 }),
  earth: Object.freeze({ hue: 240, sat: 0.2, dark: 0.07, light: 0.29, from: 0.04, to: 0.48 }),
});
const hslOut = (H, S, L, out) => {
  const q2 = L < 0.5 ? L * (1 + S) : L + S - L * S, p2 = 2 * L - q2;
  const f = (x) => { x = (x + 1) % 1; return x < 1 / 6 ? p2 + (q2 - p2) * 6 * x : x < 0.5 ? q2 : x < 2 / 3 ? p2 + (q2 - p2) * (2 / 3 - x) * 6 : p2; };
  out[0] = f(H + 1 / 3) * 255; out[1] = f(H) * 255; out[2] = f(H - 1 / 3) * 255;
  return out;
};
/**
 * One pixel of a field sprite as it is drawn on `biome` land → `out` (rgb). Mist: grey-teal, every pixel (see the
 * head). Ash: fire-coloured pixels × LAVA_DIM, then deep indigo; every other pixel a dark cold grey. The other biomes:
 * as painted. Pure; exported for tests.
 */
export function fieldPixel(r, g, b, biome, out = [0, 0, 0]) {
  out[0] = r; out[1] = g; out[2] = b;
  if (biome !== 'mist' && biome !== 'ash') return out;
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
  if (biome === 'ash') {
    let fire = false;
    if (d >= 0.02) {
      const s = d / (1 - Math.abs(2 * l - 1));
      let h = mx === r / 255 ? ((g - b) / 255 / d) % 6 : mx === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4;
      h = (h * 60 + 360) % 360;
      fire = (h <= 48 || h >= 330) && s > 0.25;
    }
    // (the lava rule first: a fire colour's light × LAVA_DIM; then the band of its family)
    const A = fire ? ASH_FIELD.fire : ASH_FIELD.earth, la = fire ? l * LAVA_DIM : l, ta = Math.min(1, Math.max(0, (la - A.from) / (A.to - A.from)));
    return hslOut(A.hue / 360, A.sat, A.dark + (A.light - A.dark) * ta, out);
  }
  const M = MIST_FIELD, t = Math.min(1, Math.max(0, (l - M.from) / (M.to - M.from)));
  return hslOut(M.hue / 360, M.satDark + (M.satLight - M.satDark) * t, M.dark + (M.light - M.dark) * t, out);
}

const RADIUS = 44;        // ../map.mjs RADIUS: landuse.mjs paints in world units of this hex
const YARD_SCALE = 3;     // canvas pixels a world unit (the map's closest zoom on a 2x screen is about this)
const mix = (a, b, f) => a + (b - a) * f;
/**
 * One pixel `[r, g, b, a]` of a code-drawn yard on a biome's land → `out` (rgb). Stone (grey, or pale and weakly
 * coloured: a quarry's faces and blocks, a mine's spoil) takes the biome's rock at its own lightness; the translucent
 * trodden ground leans to the biome's earth; wood, ink and everything else stay. Pure; exported for tests.
 */
export function yardPixel(r, g, b, a, biome, out = [0, 0, 0]) {
  out[0] = r; out[1] = g; out[2] = b;
  const P = PALETTE[biome];
  if (!P) return out;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn, lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum < 36) return out;                                   // the adit's dark, ink
  if (sat < 28 || (lum > 150 && sat < 70)) {
    const t = Math.min(1, Math.max(0, (lum - 40) / 190)) * 2, i = t < 1 ? 0 : 1, f = t - i, A = P.rock[i], B = P.rock[i + 1];
    for (let k = 0; k < 3; k++) out[k] = mix(mix(A[k], B[k], f), out[k], 0.35);   // (a third of its own light kept: a face still reads on basalt)
    return out;
  }
  if (a < 200 && r > g && g >= b) { const G = P.ground[1]; for (let k = 0; k < 3; k++) out[k] = mix(out[k], G[k], 0.5); }
  return out;
}

const blank2 = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
const blank = (n) => blank2(n, n);

const graded = new WeakMap();
/**
 * A mist or ash field sprite regraded (fieldPixel): a canvas of the same size, made once per sprite. Any other
 * biome's sprite, or where no canvas can be made or read (a test without one): the sprite itself.
 */
export function gradeField(img, biome) {
  if (!img || typeof img !== 'object' || (biome !== 'mist' && biome !== 'ash')) return img;
  if (graded.has(img)) return graded.get(img);
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  let out = img;
  try {
    const c = w && h ? blank2(w, h)?.getContext?.('2d', { willReadFrequently: true }) : null;
    if (c) {
      c.drawImage(img, 0, 0, w, h);
      const im = c.getImageData(0, 0, w, h), d = im.data, px = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        fieldPixel(d[i], d[i + 1], d[i + 2], biome, px);
        d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2];
      }
      // (read on one canvas, kept on another that is never read from: map/tilelook.mjs tint)
      c.putImageData(im, 0, 0);
      const cv = blank2(w, h), g = cv?.getContext?.('2d');
      if (g) { g.drawImage(c.canvas, 0, 0); out = cv; }
    }
  } catch { out = img; }
  graded.set(img, out);
  return out;
}

/**
 * The look's `landuse(g, u, biome, paint, image, draw)` (map/sprites.mjs hands it to landuse.mjs paintLandUse as
 * `own`): paints the picture `u` ({t, kind, seed}) of a biome tile and answers true, or false to leave it to
 * landuse.mjs. `paint` landuse.mjs's own painter of the kind, `image(name)` the painter's sprite of art/fields at the
 * size it draws (null while on its way), `draw(img, t)` its way of laying a tile's sprite.
 */
export function createTileFields() {
  const yards = new Map();   // "kind/seed/biome" → canvas (a village has three yards at most: a handful in a world)
  const yard = (u, biome, paint) => {
    const key = `${u.kind}/${u.seed}/${biome}`;
    if (yards.has(key)) return yards.get(key);
    let out = null;
    try {
      const n = RADIUS * 2 * YARD_SCALE, c = blank(n)?.getContext?.('2d', { willReadFrequently: true });
      if (c && paint) {
        c.setTransform(YARD_SCALE, 0, 0, YARD_SCALE, RADIUS * YARD_SCALE, RADIUS * YARD_SCALE);
        paint(c, 0, 0, u.seed);
        const im = c.getImageData(0, 0, n, n), d = im.data, px = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) {
          if (!d[i + 3]) continue;
          yardPixel(d[i], d[i + 1], d[i + 2], d[i + 3], biome, px);
          d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2];
        }
        // (kept on a canvas that is never read from: map/tilelook.mjs tint)
        c.setTransform(1, 0, 0, 1, 0, 0); c.putImageData(im, 0, 0);
        const cv = blank(n), g = cv?.getContext?.('2d');
        if (g) { g.drawImage(c.canvas, 0, 0); out = cv; }
      }
    } catch { out = null; }
    yards.set(key, out);
    return out;
  };
  return function landuse(g, u, biome, paint, image, draw) {
    if (!PALETTE[biome] || !g?.drawImage) return false;
    if (u.kind === 'field') {
      const name = fieldSprite(biome, u.seed), img = name ? image(name) : null;
      if (!img) return false;
      draw(gradeField(img, biome), u.t);
      return true;
    }
    const cv = yard(u, biome, paint);
    if (!cv) return false;
    g.drawImage(cv, u.t.x - RADIUS, u.t.y - RADIUS, RADIUS * 2, RADIUS * 2);
    return true;
  };
}
