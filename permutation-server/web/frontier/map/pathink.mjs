// How the win paths' variation buildings (tile-paths, map/pathtiles-variety.mjs: v_* art) are drawn where it matters
// who sees them (fix-0730-tiles; owner 2026-12-09 07:30, Q-LPT-1 (b)):
//   inkSprite(img)            on land the viewer has not surveyed (the chart): the building in the chart's own sepia
//                             ink — a faint line round it and its main edges, no colour, no cast shadow — so the chart
//                             still says "not surveyed" and a red tent there no longer reads as an Aster army.
//   bannerSprite(img, n)      on surveyed land: a conquest look's red banners, tents and roofs in the colour of nation
//                             `n` (the castle's holder, `n` from the variety list) instead of the render's red.
// VISUAL ONLY and pure: the pixels come from the sprite alone; nothing reads a rule, the clock or the viewer. Made once
// per sprite (and nation) and kept. Without a canvas (tests, an old browser) the sprite is drawn as it is.
import { NATION_FILL } from '../palette.mjs';

const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** The ink's colour and alphas: the chart's ink (map/chart.mjs CHART.ink '#7a6a46', the same hex — chart.mjs is not
 *  imported here: it brings the survey's whole import tree), the outline, the main edges inside, the faint wash. */
export const PATH_INK = Object.freeze({ rgb: Object.freeze(hexRgb('#7a6a46')), line: 0.5, inner: 0.26, wash: 0.05, solid: 216, edge: 44 });

/**
 * The ink drawing of a sprite's RGBA pixels (`px`, w × h): only the solid parts (alpha ≥ PATH_INK.solid — the
 * render's cast shadow is softer and is left out), its outline at `line`, edges inside (a step of light) at `inner`,
 * the rest a faint wash. Returns a new Uint8ClampedArray. Pure; exported for the tests.
 */
export function inkPixels(px, w, h, ink = PATH_INK) {
  const out = new Uint8ClampedArray(w * h * 4), [r, g, b] = ink.rgb;
  const solid = i => px[i * 4 + 3] >= ink.solid;
  const lum = i => 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!solid(i)) continue;
    const rim = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !solid(i - 1) || !solid(i + 1) || !solid(i - w) || !solid(i + w);
    const l = lum(i), step = rim ? 0 : Math.max(Math.abs(l - lum(i + 1)), Math.abs(l - lum(i + w)));
    const a = rim ? ink.line : step >= ink.edge ? ink.inner : ink.wash;
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = Math.round(a * 255);
  }
  return out;
}

/** Is (r, g, b) the render's banner red (a strong red, not the brown of wood or the gold of trim)? */
export function bannerRed(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === r && mx >= 64 && (mx - mn) / mx >= 0.5 && g - b < (mx - mn) * 0.3 && b - g < (mx - mn) * 0.3;
}
/**
 * A sprite's RGBA pixels with its banner red turned into nation `n`'s colour (palette.mjs NATION_FILL), keeping the
 * render's light and shade. Returns a new Uint8ClampedArray. Pure; exported for the tests.
 */
export function bannerPixels(px, n) {
  const out = new Uint8ClampedArray(px), c = hexRgb(NATION_FILL[n] ?? NATION_FILL[0]);
  for (let i = 0; i < out.length; i += 4) {
    if (!out[i + 3] || !bannerRed(out[i], out[i + 1], out[i + 2])) continue;
    const k = Math.min(1.25, out[i] / 204);   // (the render's lit banner red is about 204)
    out[i] = c[0] * k; out[i + 1] = c[1] * k; out[i + 2] = c[2] * k;
  }
  return out;
}

const spare = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
const made = new WeakMap();
function remade(img, key, fn) {
  if (!img || typeof img !== 'object') return img;
  let m = made.get(img);
  if (!m) { m = new Map(); made.set(img, m); }
  if (m.has(key)) return m.get(key);
  let res = img;
  try {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const cv = w > 0 && h > 0 ? spare(w, h) : null, g = cv?.getContext?.('2d');
    if (g?.getImageData && g.putImageData) {
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, w, h);
      d.data.set(fn(d.data, w, h));
      g.putImageData(d, 0, 0);
      res = cv;
    }
  } catch { res = img; }
  m.set(key, res);
  return res;
}
/** The sprite in the chart's ink (made once per sprite). */
export const inkSprite = img => remade(img, 'ink', (px, w, h) => inkPixels(px, w, h));
/** The sprite with its banners in nation `n`'s colour (made once per sprite and nation); `n` not a nation: the sprite. */
export const bannerSprite = (img, n) => (Number.isInteger(n) && n >= 0 && n < NATION_FILL.length ? remade(img, `n${n}`, px => bannerPixels(px, n)) : img);
/** Variation art (tile-paths' v_* ids) — what the ink and the banners apply to. Conquest looks carry banners. */
export const isVariety = id => typeof id === 'string' && id.startsWith('v_');
export const hasBanners = id => typeof id === 'string' && id.startsWith('v_war_');
