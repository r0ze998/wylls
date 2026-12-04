// The living map's memory budget for the map's kept pictures (workstream 07, living/).
//
// The map keeps the still parts of its picture as bitmaps the size of its ground canvas (map/fmap.mjs: the two still
// layers, the dressing, the apron of a travelling picture), so that a frame in which only a figure moves, or the
// camera travels, copies them instead of painting the land again. Each is kept only up to a fixed number of pixels
// (11 and 12 million): enough for a window of 1440 × 900 at two device pixels a pixel, not for a larger one. Past the
// cap nothing is kept and every frame paints the whole land: measured on 2026-11-18 (the living map's audit of that
// day, workstream 07) a drag over a crowded province at 2056 × 1200 took 33 ms a frame where the same drag at
// 1440 × 900 took 9.
//
// The caps are there for machines with little memory. This says what a machine with more may keep.
const MP = 1_000_000;

/** The map's own caps (map/fmap.mjs STILL_MAX_PIXELS, APRON.pixels): what `cacheBudget` answers for a machine it knows nothing good of. */
export const DEFAULT_BUDGET = Object.freeze({ still: null, apron: null });

/**
 * The caps for a machine: `{still, apron}` in pixels, or nulls for the map's own defaults.
 *   memoryGb   navigator.deviceMemory (Chrome: 0.25 … 8, never more; undefined elsewhere)
 *   cores      navigator.hardwareConcurrency
 *   touch      a phone or a tablet (coarse pointer): the defaults, whatever it says of its memory
 * A still layer of n pixels is 4 n bytes; three or four are kept at a time. With 8 GB (the most a browser says) the
 * layers may be 32 million pixels each (128 MB), which holds a ground canvas for a window of about 2400 × 1350 at two
 * device pixels a pixel; with 4 GB, 20 million. A browser that does not say gets the larger caps only with eight
 * cores or more.
 */
export function cacheBudget({ memoryGb = undefined, cores = undefined, touch = false } = {}) {
  if (touch) return DEFAULT_BUDGET;
  const gb = Number.isFinite(memoryGb) ? memoryGb : Number.isFinite(cores) && cores >= 8 ? 8 : 0;
  // (the apron is the ground canvas and a margin of 256 device px on every side: its cap holds a canvas of the still cap with that margin)
  if (gb >= 8) return { still: 32 * MP, apron: 40 * MP };
  if (gb >= 4) return { still: 20 * MP, apron: 26 * MP };
  return DEFAULT_BUDGET;
}

/** What this browser says of its machine, for `cacheBudget`. */
export function machineNow(nav = globalThis.navigator, win = globalThis) {
  let touch = false;
  try { touch = !!win.matchMedia?.('(pointer: coarse)')?.matches; } catch { /* a browser that cannot be asked: not taken for a phone */ }
  return { memoryGb: nav?.deviceMemory, cores: nav?.hardwareConcurrency, touch };
}
