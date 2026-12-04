// The living map makes room (workstream 07, living/): what stands aside while a moment plays, and how the numbers of
// a moment stand beside each other.
//
// The third critique round's own photographs showed it: at the distance the page opens at, the numbers of a turn's
// making lay on the village's name plate and on the tags of the cast, and the caption of a building's completion lay
// on a cart's tag. A moment has the place it plays on to itself: the map already puts that tile's own label pile
// away while an effect plays there (fx/engine.mjs `hush` → map.hideLabelsAt), and the cast's tags near it now make
// way with it. The numbers of a turn stand in a small block where the plate was, side by side, never on each other.
// And two things that are about where a tag stands at any time: what the one line of a reserve's yard names, and the
// places a tag may take (beside what it names, above it or below it).
// Pure: it imports nothing.

/** While something plays on a tile, the cast's tags this near its middle make way too (hex radii: the tile and the ring of tiles round it). */
export const HUSH_REACH = 2.5;

/**
 * The tags that stand while the label piles of the tiles at `hushed` (`[{x, y}]`: their middles, world px) are put
 * away: those whose own place (its `anchor`, else the tag's own point) is `reach` world px or more from each of them.
 */
export function tagsClearOf(tags, hushed, reach) {
  if (!hushed?.length || !(reach > 0)) return tags ?? [];
  return (tags ?? []).filter(t => {
    // (`stay`: a tag that stands whatever plays — a threat at the gates is not put away for a moment's caption)
    if (t.stay) return true;
    const ax = t.anchor?.x ?? t.x, ay = t.anchor?.y ?? t.y;
    return !hushed.some(h => Math.hypot(ax - h.x, ay - h.y) < reach);
  });
}

/**
 * What the one line under a reserve's row of figures names: `{kinds: [{unit, n}], rest, total}`, or null for an empty
 * reserve. `units`: `[{unit, n}]`, the troops the village holds that are in no host; `figures`: how many kinds stand
 * there as figures (the largest first). From close, each kind that stands there and, as `rest`, the troops of the kinds
 * that do not; from the opening view a reserve of one kind is named, and one of several kinds is said as its whole
 * count (`kinds` empty: 「控え 500」).
 * One line for the yard, not one a figure: two lines side by side under two figures a step apart could not both
 * stand where they belonged, and the one that was left out was the one that said what the figures were.
 */
export function reserveSaid(units, { close = false, figures = 3 } = {}) {
  const held = (units ?? []).filter(k => k && k.n > 0).sort((a, b) => b.n - a.n || a.unit - b.unit);
  const total = held.reduce((n, k) => n + k.n, 0);
  if (!total) return null;
  const named = close || held.length === 1 ? held.slice(0, Math.max(1, figures)) : [];
  return { kinds: named.map(k => ({ unit: k.unit, n: k.n })), rest: named.length ? total - named.reduce((n, k) => n + k.n, 0) : 0, total };
}

/**
 * Where a tag's plate is asked to stand at one of the places it may take. `c`: `{x, y, place?, gap?, side?}` in world
 * px; `plate`: `{tw, th}`, the plate's size in world px; `k`: world px to a screen px. Returns `{x, y, place, gap}`
 * for the map's tag painter (it centres a plate on x and hangs it `gap` screen px above or below y), `from` (the
 * point the tag belongs to there) and `box` (the plate's rectangle there).
 * `side` 1: the plate's left edge is at (x, y) and its middle at that height — it stands beside what it names, as
 * a caption stands beside a sign; −1: its right edge.
 */
export function seatOf(c, plate, { place = 'above', gap = 8, k = 1 } = {}) {
  const from = { x: c.x, y: c.y };
  if (c.side) {
    const x = c.x + (c.side > 0 ? 1 : -1) * plate.tw / 2;
    return { x, y: c.y + plate.th / 2, place: 'above', gap: 0, from, box: { x: x - plate.tw / 2, y: c.y - plate.th / 2, w: plate.tw, h: plate.th } };
  }
  const p = c.place ?? place, gp = c.gap ?? gap;
  return { x: c.x, y: c.y, place: p, gap: gp, from, box: { x: c.x - plate.tw / 2, y: p === 'below' ? c.y + gp * k : c.y - gp * k - plate.th, w: plate.tw, h: plate.th } };
}

/** At most this many numbers stand in one row of the block. */
export const BLOCK_ROW = 3;
/**
 * Where each of `n` numbers stands in the block: `[{col, row, rows}]`, `col` in chip widths from the block's middle
 * (−0.5 and 0.5 for a row of two), `row` 0 for the top row. Up to three in one row; four in two rows of two; five
 * and six in rows of three. They are read in the order they are given: the top row first, from the left.
 */
export function blockSlots(n) {
  const count = Math.max(0, Math.floor(Number(n) || 0));
  if (!count) return [];
  const rows = Math.ceil(count / BLOCK_ROW), perRow = Math.ceil(count / rows);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, count - row * perRow);
    return { col: (i % perRow) - (inRow - 1) / 2, row, rows };
  });
}

/** How wide a number's chip is before the page has laid it out (screen px): its picture, its words (`+12`), its edges. */
export const chipWidth = text => 46 + 8.6 * [...String(text ?? '')].length;

/**
 * The room the block of `n` numbers takes on screen, in px about the point its village's middle is seen at:
 * `{x, y, w, h}` (y grows downward: the block stands above that point, so y is negative). `pitch`: px between two
 * plates of a row; `row`: px between two rows; `base`: px above the point at which the lowest row's middle stands;
 * `rise`: px the block climbs while it stands; `chip`: px a plate is high; `head`: px of room over the top row for
 * the block's heading (the turn it speaks of). Null for no numbers.
 * The map's own words are kept out of this room while the block stands (the frame's label pass is told of it).
 */
export function blockRoom(n, { pitch = 0, row = 0, base = 0, rise = 0, chip = 27, head = 0 } = {}) {
  const slots = blockSlots(n);
  if (!slots.length || !(pitch > 0)) return null;
  const cols = Math.max(...slots.map(s => Math.abs(s.col))) * 2 + 1, rows = slots[0].rows;
  const w = cols * pitch, top = base + (rows - 1) * row + rise + chip / 2 + Math.max(0, head), foot = base - chip / 2;
  return { x: -w / 2, y: -top, w, h: top - foot };
}
