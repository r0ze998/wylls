// The living map's detail for the player's figure (workstream 07, living/detail/): how the character stands on the
// board so that it belongs there.
//
// The owner's word (2026-11-19): the player, too, placed so that it does not feel out of place. What made it feel so,
// measured on the board and read against how others do it (the record: workstreams/07-player-experience/living-map/
// DETAIL.ja.md):
//
//   size      the figure stood as tall as the town's tower, four houses high. No game read for this draws a figure
//             taller than its town; a leader is marked by its base or its banner, not by its size (Battle for Wesnoth:
//             the same size, a crown and a leader's ellipse; 0 A.D.: the same scale, a star on the ground). Here it
//             stands at `FIGURE.share` of that size: under one and a half soldiers tall, about as tall as the town's
//             hall, well under its tower — still the tallest figure on the board. (The size was the owner's own
//             decision of 2026-10-10, "make it larger", from a figure of 38 px that did not read as the protagonist.
//             This is in between, and only while the living map is on; `?figure=1` shows the size of 2026-10-10 for
//             comparing. 0.72 was drawn first: the independent check of its photographs still read "a statue outside
//             a model village", and the smaller of the sizes laid beside it best. Then 0.62: the second check still
//             read it as towering — over twice a house, a soldier and a half and more. Now 0.55: a third taller than a
//             soldier, measured against the soldiers it stands with rather than against the houses, which every
//             piece on this board is as tall as.)
//   ground    it stood on the grass with a soft pool of shade and a thin gold ring: a cut-out laid on a picture. A
//             piece on a table stands on a base, and the soldiers' miniatures have theirs: a dark disc, and a gold
//             ring about it where the host is the viewer's own. The character stands on a base of the same kind — a
//             low round plinth of dark stone, the gold of "yours" on its rim, a shadow cast to the lower right as
//             every building's is, and the dark where the feet touch — so that it is a piece of the same set. (A
//             plinth of the town's pale stone was drawn first: the brightest patch on the board was the base of its
//             player, and no other piece stood on anything like it.) It is as round as the board's own rings are
//             (FLATTEN: a flatter one read as seen from a lower angle than the piece beside it).
//   edge      the soldiers' miniatures have a dark edge; the character's sheet is a soft render with none, and beside
//             them it read as a cut-out of another kind. `figureEdge` lays a dark edge about its silhouette, as
//             heavy as the soldiers'.
//   place     before the town at a front corner, on bare ground: clear of the hosts before the gate, and below the
//             town's own fields (the sheaves that stand on those are drawn over what stands before them: a figure
//             whose head reached them wore them as horns).
//
// What it does not do: move the figure about, give it anything to do, or mark anything a record does not say. Where
// it stands is still people/onboard.mjs's (beside its standard at home, at the head of the host it leads afield).
// Pure drawing and arithmetic; context-tolerant; it imports nothing.

/** The figure's size as a share of the one size of 2026-10-10 (people/onboard.mjs CHARACTER_UNIT), and what `?figure=` may ask for. */
export const FIGURE = Object.freeze({ share: 0.55, min: 0.4, max: 1.2 });
/**
 * Where the viewer's own character stands at home, in order of preference, by the numbers of people/onboard.mjs
 * `characterSpots` (0 right of the standard's pole, 1 left beyond the scaffold, 2 before the town outside the
 * right-hand host, 3 outside the left-hand host; the gate road's foot is always last):
 *   2  before the town at its right-hand corner, level with the hosts before the gate: under its standard, the forge
 *      behind it in sight, where a commander stands with the troops
 *   3  the same on the left
 *   0  beside the pole (beyond the forge, when the village has one: far out on the next tile's meadow)
 *   1  beyond the scaffold: the living map stakes the plots of the buildings that wait there, and a figure on
 *      them stood among the plots' marks
 */
export const FIGURE_PLACES = Object.freeze([2, 3, 0, 1]);
/** How far below a field's middle its sheaves reach (hex radii of a village drawn at scale 1: map/villagework.mjs paintSheaves), and the room kept between them and the figure's head. */
export const SHEAF = Object.freeze({ below: 0.093, room: 0.06 });
/**
 * The places asked for before any of the usual ones: before the town at its right-hand corner, then at its left-hand
 * one, each level with the hosts before the gate and outside them (the usual places 2 and 3) — and as far down the
 * board as it takes for the figure's head to stand below the sheaves of a field of the town's own behind it.
 *   spots   people/onboard.mjs characterSpots(own, tier, unit): `[[x, y], …]` in hex radii from the tile's centre
 *   fields  the town's own fields there: `[[x, y, half width], …]` in the same measure (map/villagework.mjs
 *           fieldSpots, at the scale and place the town is drawn)
 *   body    people/onboard.mjs characterBody(share): `{up, half}`
 *   scale   the scale the town is drawn at (map/plates.mjs HERO.scale)
 * Returns `[[x, y], [x, y]]`, or `[]` where the usual places are not given.
 */
export function figurePlaces(spots, fields = [], body = { up: 0, half: 0 }, scale = 1) {
  const out = [];
  for (const i of [2, 3]) {
    const s = spots?.[i];
    if (!Array.isArray(s) || !s.every(Number.isFinite)) continue;
    let y = s[1];
    for (const f of fields ?? []) {
      if (!Array.isArray(f) || f.length < 3 || !f.every(Number.isFinite)) continue;
      // (a field whose sheaves stand in the figure's column: its head keeps below them)
      if (Math.abs(f[0] - s[0]) < f[2] + body.half + 0.04 && f[1] < s[1] + 0.2) y = Math.max(y, f[1] + SHEAF.below * scale + SHEAF.room + body.up);
    }
    out.push([s[0], y]);
  }
  return out;
}
/**
 * The plinth, in the figure's height unit `u` (the figure stands about 1.07 u tall): its half width, how round the
 * board's own rings are drawn (people/leader-motion.mjs draws the ring of "yours" 0.76 as high as it is wide), how
 * thick it is; the cast shadow's half width, its offset and its darkness; the dark at the feet.
 */
export const PLINTH = Object.freeze({
  rx: 0.4, flat: 0.76, thick: 0.05,
  cast: Object.freeze({ rx: 0.56, dx: 0.14, dy: 0.06, alpha: 0.3 }),
  feet: Object.freeze({ rx: 0.22, alpha: 0.5 }),
});
/** The plinth's stone: the dark of the soldiers' own bases (people/units.mjs baseDisc, the miniatures' discs), a little light on its top toward the upper left. */
const STONE = Object.freeze({ top: '#5a554b', lit: '#4a463e', mid: '#3d3933', shade: '#302d28', dark: '#24211d', line: 'rgba(16,12,8,.75)' });
/** The colour of a shadow on this board: dark and a little violet, not black (as the ground art's own shades are). */
const SHADE = '30,20,44';

/** What `?figure=` asks for, or the living map's own share: a number between FIGURE.min and FIGURE.max. */
export function figureShare(search = '') {
  let k = NaN;
  try { const v = new URLSearchParams(search).get('figure'); k = v === null || v === '' ? NaN : Number(v); } catch { k = NaN; }
  return Number.isFinite(k) ? Math.max(FIGURE.min, Math.min(FIGURE.max, k)) : FIGURE.share;
}

/** The dark edge about the figure: its width as a share of the figure's cell as drawn on the device, between two bounds (device px); its colour (a dark of the board's shadows, not black). */
export const EDGE = Object.freeze({ share: 0.009, min: 1.2, max: 4, colour: 'rgba(30,20,24,.9)' });
const RING8 = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]);
const spare = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
let edgeCv = null;
/**
 * Lay a dark edge about a figure that is about to be drawn (the `edge` the characters' own painter takes, asked for
 * by the board's two painters of a character: people/onboard.mjs setCharacterEdge, map/marcher.mjs setMarcherEdge —
 * this module does not name that painter: only its users may, web-frontier-leader-demo.test.mjs): frame `sx` of
 * `image`'s row of `cell`-px frames, to be drawn at (x, y) `width` wide in `ctx`'s units, `devicePx` wide on the
 * device. The frame's own silhouette in the edge's colour, laid eight times about the place the figure will stand,
 * the edge's width off it each way; the figure is then drawn over it. No filter, no blur, no reading of pixels.
 * Returns whether an edge was laid (not where no spare canvas can be made: the figure as it was).
 */
export function figureEdge(ctx, image, sx, cell, x, y, width, devicePx) {
  if (!ctx?.drawImage || !image || !(devicePx > 8) || !(width > 0)) return false;
  const n = Math.max(8, Math.min(1024, Math.ceil(devicePx)));
  edgeCv ??= spare(n, n);
  const g = edgeCv?.getContext?.('2d');
  if (!g) return false;
  if (edgeCv.width !== n || edgeCv.height !== n) { edgeCv.width = n; edgeCv.height = n; }
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, n, n);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(image, sx, 0, cell, cell, 0, 0, n, n);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = EDGE.colour; g.fillRect(0, 0, n, n);
  const d = Math.max(EDGE.min, Math.min(EDGE.max, devicePx * EDGE.share)) * (width / devicePx);
  for (const [ox, oy] of RING8) ctx.drawImage(edgeCv, x + ox * d, y + oy * d, width, width);
  return true;
}

/**
 * What lies under a standing character at (x, y) (its feet), in the figure's unit `u`: the cast shadow, the plinth
 * with the rim of "yours" (gold: the viewer's own; ivory: another player's, shown while that village is selected),
 * the dark at the feet. Returns true (it has drawn the ground: people/onboard.mjs setCharacterGround).
 */
export function figureGround(ctx, x, y, u, { own = true, alpha = 1 } = {}) {
  if (!ctx?.save || !ctx.ellipse) return false;
  const P = PLINTH, rx = u * P.rx, ry = rx * P.flat, th = u * P.thick;
  ctx.save();
  ctx.globalAlpha *= alpha;
  // the shadow it casts, to the lower right, soft at its edge
  const C = P.cast, cx = x + u * C.dx, cy = y + u * C.dy, crx = u * C.rx, cry = crx * P.flat * 0.9;
  const cg = ctx.createRadialGradient?.(0, 0, 0.2, 0, 0, 1);
  ctx.save(); ctx.translate(cx, cy); ctx.scale(crx, cry);
  if (cg?.addColorStop) { cg.addColorStop(0, `rgba(${SHADE},${C.alpha})`); cg.addColorStop(0.6, `rgba(${SHADE},${C.alpha * 0.6})`); cg.addColorStop(1, `rgba(${SHADE},0)`); ctx.fillStyle = cg; } else ctx.fillStyle = `rgba(${SHADE},${C.alpha * 0.5})`;
  ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // the plinth: its side (lit on the left, shaded on the right), then its top
  const side = ctx.createLinearGradient?.(x - rx, 0, x + rx, 0);
  if (side?.addColorStop) { side.addColorStop(0, STONE.mid); side.addColorStop(0.5, STONE.shade); side.addColorStop(1, STONE.dark); }
  ctx.beginPath(); ctx.ellipse(x, y + th, rx, ry, 0, 0, Math.PI); ctx.lineTo(x - rx, y); ctx.ellipse(x, y, rx, ry, 0, Math.PI, 0, true); ctx.closePath();
  ctx.fillStyle = side?.addColorStop ? side : STONE.shade; ctx.fill();
  ctx.strokeStyle = STONE.line; ctx.lineWidth = Math.max(0.5, u * 0.012); ctx.stroke();
  const top = ctx.createRadialGradient?.(x - rx * 0.35, y - ry * 0.4, rx * 0.1, x, y, rx * 1.05);
  if (top?.addColorStop) { top.addColorStop(0, STONE.top); top.addColorStop(0.7, STONE.lit); top.addColorStop(1, STONE.mid); }
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = top?.addColorStop ? top : STONE.lit; ctx.fill();
  ctx.strokeStyle = STONE.line; ctx.lineWidth = Math.max(0.5, u * 0.012); ctx.stroke();
  // the rim that says whose it is: a dark key line under the colour, so it reads on any stone
  const rim = own ? '#e9b93f' : '#f4efe0';
  ctx.beginPath(); ctx.ellipse(x, y, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(40,28,10,.55)'; ctx.lineWidth = Math.max(1, u * 0.05); ctx.stroke();
  ctx.strokeStyle = rim; ctx.lineWidth = Math.max(0.7, u * 0.03); ctx.stroke();
  // where the feet touch
  const Fe = P.feet, fg = ctx.createRadialGradient?.(0, 0, 0, 0, 0, 1);
  ctx.save(); ctx.translate(x + u * 0.02, y + u * 0.012); ctx.scale(u * Fe.rx, u * Fe.rx * P.flat);
  if (fg?.addColorStop) { fg.addColorStop(0, `rgba(${SHADE},${Fe.alpha})`); fg.addColorStop(1, `rgba(${SHADE},0)`); ctx.fillStyle = fg; } else ctx.fillStyle = `rgba(${SHADE},${Fe.alpha * 0.5})`;
  ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.restore();
  return true;
}
