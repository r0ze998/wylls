// The ring of a wait, in two halves (workstream 07, living/).
//
// The ring under the viewer's own host that has arrived and waits for its turn to be decided lies on the ground
// round the host's feet. Painted with the ground it was behind the figures that stand in it: two soldiers hid most
// of it (the independent review of 2026-11-21, its fifth point). A ring round something that stands is seen as one
// when its far half passes behind the thing and its near half in front of it; so the ring is painted in two halves —
// the far one with the ground, the near one after the figures (living/paint.mjs) — and this says which arcs of it lie
// in which half. No page state is read here.

const TAU = Math.PI * 2, EPS = 1e-6;

/**
 * The ring of the viewer's own wait: how far it reaches (of the height of the host's figure — the page's own ring
 * round the base of an own host's miniature is 0.34 of it, people/minis.mjs, and a wait's ring is not that ring),
 * and its lines in screen px — the viewer's gold on a dark keyline (palette.mjs YOURS_MARK), and the dashed track
 * of what is still to come.
 * (No ivory core, which the viewer's mark has where it is wide: in a line this narrow the core left a hair of gold
 * on either side of it, and the ring read as cream — the colour it was mended away from. Seen on the sample world
 * and measured on a canvas, 2026-11-22.)
 */
export const WAIT_RING = Object.freeze({ reach: 0.74, key: 5.6, gold: 3.4, track: 2.2, dash: 4 });
/** How far the far half's lines run on into the near half, radians: the near half is painted over that, and no seam shows where the two meet. */
export const RING_LAP = 0.07;

/**
 * What is left of the rectangle `area` when the rectangles `boxes` are taken out of it: `[{x, y, w, h}]`, pieces that
 * do not lie on each other and together are exactly `area` less every box (boxes may lie on each other and reach
 * outside it). The near half of a ring is painted on the canvas the map's words are on, after them: it is painted
 * only into these pieces — `boxes` the words' plates —, so that a ring that lies on the ground passes under a name
 * plate and not over it.
 */
export function clearOf(area, boxes = []) {
  let pieces = area && area.w > 0 && area.h > 0 ? [{ x: area.x, y: area.y, w: area.w, h: area.h }] : [];
  for (const b of boxes ?? []) {
    if (!(b?.w > 0) || !(b.h > 0)) continue;
    const next = [];
    for (const p of pieces) {
      const x0 = Math.max(p.x, b.x), y0 = Math.max(p.y, b.y), x1 = Math.min(p.x + p.w, b.x + b.w), y1 = Math.min(p.y + p.h, b.y + b.h);
      if (x0 >= x1 || y0 >= y1) { next.push(p); continue; }               // the box does not reach this piece
      if (y0 > p.y) next.push({ x: p.x, y: p.y, w: p.w, h: y0 - p.y });                       // above the box
      if (y1 < p.y + p.h) next.push({ x: p.x, y: y1, w: p.w, h: p.y + p.h - y1 });           // below it
      if (x0 > p.x) next.push({ x: p.x, y: y0, w: x0 - p.x, h: y1 - y0 });                    // left of it
      if (x1 < p.x + p.w) next.push({ x: x1, y: y0, w: p.x + p.w - x1, h: y1 - y0 });        // right of it
    }
    pieces = next;
  }
  return pieces;
}

/**
 * The arcs of a ring that fills clockwise from its top by `share` (0..1), by the half they lie in:
 * `{back: {done, track}, front: {done, track}, head}` — each a list of `[from, to]` in the canvas's own angles (0
 * the right-hand point, π/2 the point nearest the viewer, π the left-hand point, −π/2 the top, where it begins).
 * `back`: the far half (the quarter from the top to the right, and the quarter from the left back to the top);
 * `front`: the near half (from the right round the near point to the left). `done`: what is filled; `track`: what
 * is still to come. `head`: `{at, half}` — the angle the filling has reached and the half that point lies in — or
 * null for a ring that is empty or whole.
 */
export function ringHalves(share) {
  const s = Math.max(0, Math.min(1, Number(share) || 0)), end = -Math.PI / 2 + TAU * s;
  const part = (a0, a1) => {
    const cut = Math.max(a0, Math.min(a1, end));
    return { done: cut > a0 + EPS ? [a0, cut] : null, track: cut < a1 - EPS ? [cut, a1] : null };
  };
  const right = part(-Math.PI / 2, 0), near = part(0, Math.PI), left = part(Math.PI, 1.5 * Math.PI);
  return {
    back: { done: [right.done, left.done].filter(Boolean), track: [right.track, left.track].filter(Boolean) },
    front: { done: [near.done].filter(Boolean), track: [near.track].filter(Boolean) },
    head: s > EPS && s < 1 - EPS ? { at: end, half: end > EPS && end < Math.PI - EPS ? 'front' : 'back' } : null,
  };
}
