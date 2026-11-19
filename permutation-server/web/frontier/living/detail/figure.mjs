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
//             stands at `FIGURE.share` of that size: one and a half soldiers tall, three houses, two thirds of the
//             tower — still the tallest figure on the board. (The size was the owner's own decision of 2026-10-10,
//             "make it larger", from a figure of 38 px that did not read as the protagonist. This is in between, and
//             only while the living map is on; `?figure=1` shows the size of 2026-10-10 for comparing.)
//   ground    it stood on the grass with a soft pool of shade and a thin gold ring: a cut-out laid on a picture. A
//             piece on a table stands on a base. Here: a low round plinth of the town's own stone under its feet (the
//             stone of the walls, the tower and the well, so it is the town's), the gold of "yours" on its rim, a
//             shadow cast to the lower right as every building's is, and the dark where the feet touch.
//
// What it does not do: move the figure about, give it anything to do, or mark anything a record does not say. Where
// it stands is still people/onboard.mjs's (beside its standard at home, at the head of the host it leads afield).
// Pure drawing; context-tolerant.

/** The figure's size as a share of the one size of 2026-10-10 (people/onboard.mjs CHARACTER_UNIT), and what `?figure=` may ask for. */
export const FIGURE = Object.freeze({ share: 0.72, min: 0.5, max: 1.2 });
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
/**
 * The plinth, in the figure's height unit `u` (the figure stands about 1.07 u tall): its half width, how flat the
 * board is seen there, how thick it is; the cast shadow's half width, its offset and its darkness; the dark at the
 * feet.
 */
export const PLINTH = Object.freeze({
  rx: 0.37, flat: 0.5, thick: 0.05,
  cast: Object.freeze({ rx: 0.56, dx: 0.14, dy: 0.055, alpha: 0.3 }),
  feet: Object.freeze({ rx: 0.2, alpha: 0.42 }),
});
const STONE = Object.freeze({ top: '#efe7d1', lit: '#e3d9bf', mid: '#cbbf9f', shade: '#9f957b', dark: '#716955', line: 'rgba(58,48,32,.62)' });
/** The colour of a shadow on this board: dark and a little violet, not black (as the ground art's own shades are). */
const SHADE = '30,20,44';

/** What `?figure=` asks for, or the living map's own share: a number between FIGURE.min and FIGURE.max. */
export function figureShare(search = '') {
  let k = NaN;
  try { const v = new URLSearchParams(search).get('figure'); k = v === null || v === '' ? NaN : Number(v); } catch { k = NaN; }
  return Number.isFinite(k) ? Math.max(FIGURE.min, Math.min(FIGURE.max, k)) : FIGURE.share;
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
