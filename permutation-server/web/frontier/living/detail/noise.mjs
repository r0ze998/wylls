// The living map's detail (workstream 07, living/detail/): the numbers every picture of it is made from.
//
// A thing drawn on the board must be the same thing every time the board is drawn: a tuft that jumps when a province's
// bitmap is made again reads as something happening, and nothing is. So nothing here asks the clock or the machine for
// a number: every number comes from where the thing is (a hex's coordinates, a layer's name) through a hash, and a
// stream of numbers from one such hash.
//
//   hash32        three integers to one, well mixed
//   rng           a stream of numbers in [0, 1) from one integer (mulberry32: the map's own relief uses the same)
//   noiseTile     a square of smooth noise that repeats without a seam (value noise of a few octaves on a lattice that
//                 wraps), for the mottle and the grain laid over the ground
//   poisson       points no nearer to each other than `r` and as close as that allows (Bridson's algorithm, 2007: a
//                 grid of cells r/√2 wide, new points tried in the ring r..2r round an active one)
//
// The approach was chosen after reading how others do it (the record: workstreams/07-player-experience/living-map/
// DETAIL.ja.md): a seed per hex and layer as Battle for Wesnoth's terrain builder takes its variants (a hash of the
// location and the rule), Poisson-disc points for what is scattered as Azgaar's Fantasy Map Generator places its
// relief icons and mapgen4 its mesh points, noise blended over the ground as mapgen2 does. No code of theirs is here.
// Pure: it imports nothing.

/**
 * Three integers to one unsigned 32-bit integer. Each is folded in turn and the whole stirred after it (the final
 * stir of MurmurHash3), so the order matters and a hex and its mirror (q, r) / (−q, −r) do not get one number: a
 * hash that multiplies each coordinate and XORs the products gives both the same, and two tiles the same meadow.
 */
export function hash32(a, b = 0, c = 0) {
  let h = 0x9e3779b9;
  for (const v of [a, b, c]) {
    h ^= v | 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** A stream of numbers in [0, 1) that is the same for the same `from` (mulberry32). */
export function rng(from) {
  let a = (from | 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A `size` × `size` square of smooth noise in [0, 1] that repeats without a seam, as a Float32Array (row by row).
 * `cells`: how many lattice cells the coarsest octave has across (the lattice wraps); `octaves`: each octave has
 * twice the cells and half the weight of the one before; `from`: what the stream of numbers starts from.
 */
export function noiseTile(size = 256, { cells = 8, octaves = 3, from = 1 } = {}) {
  const out = new Float32Array(size * size);
  let weight = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o, R = rng(hash32(from, o, n)), lat = new Float32Array(n * n);
    for (let i = 0; i < lat.length; i++) lat[i] = R();
    const step = n / size;
    for (let y = 0; y < size; y++) {
      const fy = y * step, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % n) * n, r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = x * step, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), c0 = x0 % n, c1 = (x0 + 1) % n;
        const top = lat[r0 + c0] + (lat[r0 + c1] - lat[r0 + c0]) * sx, bot = lat[r1 + c0] + (lat[r1 + c1] - lat[r1 + c0]) * sx;
        out[y * size + x] += (top + (bot - top) * sy) * weight;
      }
    }
    total += weight; weight *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/**
 * Points no nearer to each other than `r`, inside the box `[x0, y0, x1, y1]` and where `inside(x, y)` says so, in the
 * order they were found (the same every time for the same `rand`). `tries`: how many places are tried round an active
 * point before it is given up (Bridson's k; mapgen4 uses 6). `first`: where to begin (default: the box's middle).
 */
export function poisson(rand, { box, r, inside = () => true, tries = 8, first = null, max = 4000 } = {}) {
  const [x0, y0, x1, y1] = box, cell = r / Math.SQRT2, cols = Math.max(1, Math.ceil((x1 - x0) / cell)), rows = Math.max(1, Math.ceil((y1 - y0) / cell));
  const grid = new Int32Array(cols * rows).fill(-1), pts = [], active = [];
  const put = (x, y) => { const i = pts.length; pts.push([x, y]); active.push(i); grid[Math.floor((y - y0) / cell) * cols + Math.floor((x - x0) / cell)] = i; };
  const free = (x, y) => {
    if (x < x0 || y < y0 || x >= x1 || y >= y1 || !inside(x, y)) return false;
    const cx = Math.floor((x - x0) / cell), cy = Math.floor((y - y0) / cell);
    for (let j = Math.max(0, cy - 2); j <= Math.min(rows - 1, cy + 2); j++) for (let i = Math.max(0, cx - 2); i <= Math.min(cols - 1, cx + 2); i++) {
      const k = grid[j * cols + i];
      if (k >= 0 && Math.hypot(pts[k][0] - x, pts[k][1] - y) < r) return false;
    }
    return true;
  };
  // (the first point: where it was asked, else the middle, else wherever a few throws find room)
  const start = first ?? [(x0 + x1) / 2, (y0 + y1) / 2];
  if (free(start[0], start[1])) put(start[0], start[1]);
  for (let n = 0; !pts.length && n < 32; n++) { const x = x0 + rand() * (x1 - x0), y = y0 + rand() * (y1 - y0); if (free(x, y)) put(x, y); }
  while (active.length && pts.length < max) {
    const ai = Math.floor(rand() * active.length), [ax, ay] = pts[active[ai]];
    let found = false;
    for (let t = 0; t < tries; t++) {
      const ang = rand() * Math.PI * 2, d = r * (1 + rand());
      const x = ax + Math.cos(ang) * d, y = ay + Math.sin(ang) * d;
      if (free(x, y)) { put(x, y); found = true; break; }
    }
    if (!found) { active[ai] = active[active.length - 1]; active.pop(); }
  }
  return pts;
}
