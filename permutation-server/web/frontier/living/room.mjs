// The living map makes room (workstream 07, living/): what stands aside while a moment plays, and how the numbers of
// a moment stand beside each other.
//
// The third critique round's own photographs showed it: at the distance the page opens at, the numbers of a turn's
// making lay on the village's name plate and on the tags of the cast, and the caption of a building's completion lay
// on a cart's tag. A moment has the place it plays on to itself: the map already puts that tile's own label pile
// away while an effect plays there (fx/engine.mjs `hush` → map.hideLabelsAt), and the cast's tags near it now make
// way with it. The numbers of a turn stand in a small block where the plate was, side by side, never on each other.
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
    const ax = t.anchor?.x ?? t.x, ay = t.anchor?.y ?? t.y;
    return !hushed.some(h => Math.hypot(ax - h.x, ay - h.y) < reach);
  });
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
 * `rise`: px the block climbs while it stands; `chip`: px a plate is high. Null for no numbers.
 * The map's own words are kept out of this room while the block stands (the frame's label pass is told of it).
 */
export function blockRoom(n, { pitch = 0, row = 0, base = 0, rise = 0, chip = 27 } = {}) {
  const slots = blockSlots(n);
  if (!slots.length || !(pitch > 0)) return null;
  const cols = Math.max(...slots.map(s => Math.abs(s.col))) * 2 + 1, rows = slots[0].rows;
  const w = cols * pitch, top = base + (rows - 1) * row + rise + chip / 2, foot = base - chip / 2;
  return { x: -w / 2, y: -top, w, h: top - foot };
}
