// The ring of a wait (workstream 07, living/).
//
// The ring round the viewer's own host that has arrived and waits for its turn to be decided lies on the ground
// round the host's feet, and it is painted with the ground's marks (living/paint.mjs paintGroundMarks), after the
// land — with its shores, roads, grid and the marks of whose territory it is — and before everything else the map
// paints (map/sprites.mjs: `between`). So all of that is over it: the ink of a province's border, where the ring reaches
// one; what stands on the land — on the host's own tile as on the tiles about it: a wood's trees, a mountain, a
// town's houses —; the host's own figure; the troop flag that stands for the host from farther out; the map's own
// words.
// (That flag is wider than the ring and stands from about the ring's middle down. Where hosts are flags — a hex
// radius of 22 to 35 screen px —, how much of the ring's line is under the flag, as the independent review of
// 2026-11-23 reckoned it from the two shapes (its second finding; a reckoning, not a measurement on the page):
// 59 to 62 in a hundred for a host that stands alone on open land; for a host on another nation's village's tile
// 100, 78 and 47 in a hundred at zooms 0.55, 0.65 and 0.78. How a wait is shown from that far is left to the far
// view's own unit.)
// (For one day, 2026-11-22, its near half was painted after the figures, on the canvas of the map's words, so that
// the ring passed in front of the host. The independent review of that change found the half crossing the host's
// own troop flag at the zooms where hosts are flags, missing at the top edge of the picture, and lying over whatever
// stood in front of the host; the owner had it laid on the ground again, 2026-11-23. The host's own figure never
// hid that half — it stands above its feet —: what the half gained by being painted late was to pass in front of
// OTHER figures that stand on the ring, and that is what was given up.)
// This says what the ring is made of and which of its arcs are filled. No page state is read here.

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

/**
 * The arcs of a ring that fills clockwise from its top by `share` (0..1): `{done, track, head}` — `done` what is
 * filled and `track` what is still to come, each `[from, to]` in the canvas's own angles (−π/2 the top, where it
 * begins; 0 the right-hand point; π/2 the point nearest the viewer; π the left-hand point; 3π/2 the top again), or
 * null where there is none of it; `head` the angle the filling has reached, or null for a ring that is empty or
 * whole. What is no share is no filling; more than the whole is the whole.
 */
export function ringArcs(share) {
  const s = Math.max(0, Math.min(1, Number(share) || 0)), top = -Math.PI / 2, end = top + TAU * s;
  return { done: s > EPS ? [top, end] : null, track: s < 1 - EPS ? [end, top + TAU] : null, head: s > EPS && s < 1 - EPS ? end : null };
}
