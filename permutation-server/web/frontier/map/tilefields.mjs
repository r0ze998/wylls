// tile-fields-biome (2026-12-08, owner Q-VPR608-3 (b), inbox 2211): the land a village works, in its biome's look.
// VISUAL ONLY: which tiles carry a field or a yard is map/landuse.mjs landUse's answer, unchanged; this module only
// chooses how the picture is painted on a tile whose look (map/tilelook.mjs, as the painter reads it) is a biome:
//
//   field    a baked picture of the biome's farming from the tile pipeline (art/fields/field_<biome>_<1|2>, tile-art-3:
//            ash — dark earth and red crops; sand — plots along water channels; snow — stubble under snow; swamp —
//            paddies; mist — pale plots), one of two layouts by the tile's own seed. Until the sprite is here the
//            code-drawn field stands in (the painter counts the miss and paints the province again).
//   yard     the woodcutter's yard, the quarry and the mine are drawn by map/landuse.mjs as ever, once, onto a small
//            canvas, and their stone takes the biome's rock and their trodden ground the biome's earth (`yardPixel`).
//
// Temperate land (and so the viewer's home province, Q-VPR608-1 (b): the painter's look says '' there) is not touched:
// landuse.mjs paints it. A lazy chunk (demo/src/tilelook-start.mjs hangs it on the look as `landuse`); `?tilefields=off`
// leaves it out. Imports only map/tilelook.mjs, which rides in the same chunk.
import { PALETTE } from './tilelook.mjs';

/** The biomes that have field art, and how many layouts each has. */
export const FIELD_BIOMES = Object.freeze(['sand', 'snow', 'ash', 'mist', 'swamp']);
export const FIELD_LAYOUTS = 2;
/** The sprite (art/fields) of a field on `biome` land for the picture's seed, or null where the biome has none. */
export const fieldSprite = (biome, seed) => (FIELD_BIOMES.includes(biome) ? `field_${biome}_${1 + ((seed >>> 0) % FIELD_LAYOUTS)}` : null);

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

const blank = (n) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n, n) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: n, height: n }) : null);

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
      draw(img, u.t);
      return true;
    }
    const cv = yard(u, biome, paint);
    if (!cv) return false;
    g.drawImage(cv, u.t.x - RADIUS, u.t.y - RADIUS, RADIUS * 2, RADIUS * 2);
    return true;
  };
}
