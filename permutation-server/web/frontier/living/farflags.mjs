// The hosts of the cast as flags from afar (workstream 07, living/): WHICH hosts make a flag, in what order the flags
// of one tile sit, and where a tile's row of flags hangs. No canvas and no page here: the painter is living/afar.mjs
// (paintFarFlags), and it has no rule of its own about any of these. This part reads no other part of the page —
// where a place is on the board is asked of the function it is handed —, so the test that holds these rules is one
// the CI runs (a test that loads the painter is not among those).
//
// What a flag from afar is made of is the cast alone (living/actors.mjs): a host that is not in the cast — one the
// viewer does not see — has no part in any flag, in no count and in no order.

/**
 * A host's flag from afar, screen px: the map's own flag of the tile view where its figures are too small to stand
 * (map/sprites.mjs `flags` — a test reads the two together): `w` × `h`, `gap` between two flags of one tile, its top
 * `drop` under the tile's middle (`home`: under a village's own picture, for a tile that is a village of the
 * viewer's own), a dark back `back` wider all round with `foot` more below for the stamina's bar (`bar` high), the
 * figures `font` high; the gold rim of the viewer's own `rim` wide. `pennon`: how tall the world chart's pennon is.
 */
export const FLAG = Object.freeze({ w: 44, h: 15, gap: 3, drop: 4, home: 12, back: 1.5, foot: 7, bar: 3, font: 12, rim: 1.6, pennon: 12 });
/**
 * Where a tile's row of flags hangs that would lie on another: the rows it is tried in, from its own (0) — one lower,
 * one higher, two lower, … (a row: the flag with its bar, and two px). Three rows away is as far as a flag is still
 * read with its tile; in a crowd that leaves it no room in any of them it stays in its own row and lies on its
 * neighbour, as the map's own flags of the tile view do (they are never moved).
 */
export const FLAG_ROWS = Object.freeze([0, 1, -1, 2, -2, 3, -3]);
/** The place in the order of a flag of the viewer's own that has no place in a roster (forming, arrived): after every host that has one. */
const AFTER = 1e9;
/** The tiles of a Province (fgeo.mjs PROVINCE_TILES — a test holds the two together: this part reads no other). */
export const TILES = 61;

/**
 * The hosts of the cast as the far views tell them: one flag for the hosts of one nation that stand on one tile —
 * the viewer's own apart from the other hosts of its nation, and those that do not stand yet apart from those that
 * do —, `[{id, tile ("p,q,tile"), x, y (the tile's middle, world px), at: {p, q, tile}, faction, own, n (hosts),
 * troops, stamina (the weakest's; null where no record says it), ready (one of them can be given an order this turn),
 * home (the viewer's own, on its own village), state (null: they stand | 'forming' | 'sealed': arrived, the seal not
 * yet open | 'waiting': arrived and open, the turn not yet decided), i (its place among the flags of its tile),
 * hosts: [the actors' ids]}]`, in a stable order.
 * `pointOf({p, q, tile})`: the world point of a tile's middle (map/opening.mjs placePoint), or nothing.
 * The flags of one tile sit in the order the map's own flags of the tile view sit: by the first of their hosts in
 * the roster's order (`order` of a host: living/facts.mjs); the viewer's own that the cast holds with no place in a
 * roster — arrived, or forming — after them. (The map's own flags tell a host of the viewer's that has arrived after
 * the roster's hosts of its tile: seen on the sample world, 2026-11-24 — ⚔200 | ⚔600 near, where the far flags had
 * the viewer's own first. Of one that forms the cast does not carry the place its roster gives it: it sits last.)
 * A host of another player that stands on a village of its own nation has no flag: the map's own flags leave it to
 * that village's plate, and from afar the village is its mark. A host with nothing to count (no troops said, and
 * standing) has none either, as near.
 */
export function flagsOf(cast, pointOf) {
  const groups = new Map();
  const add = (a, state, order) => {
    const at = a.place;
    // (a tile is one of a Province's TILES: of a number that is none the board gives the Province's middle — map/
    // opening.mjs placePoint —, and a flag there would stand on a tile its host is not on. The cast makes no standing
    // host of such a number; one that forms or has arrived came through with it until 2026-11-24)
    if (!at || ![at.p, at.q, at.tile].every(Number.isInteger) || at.tile < 0 || at.tile >= TILES) return;
    let c = null;
    try { c = pointOf?.(at) ?? null; } catch { c = null; }
    if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
    const tile = `${at.p},${at.q},${at.tile}`, key = `${tile}|${a.faction ?? 'x'}|${a.own ? 1 : 0}|${state ?? ''}`;
    const g = groups.get(key) ?? { id: `flag:${key}`, tile, x: c.x, y: c.y, at: { p: at.p, q: at.q, tile: at.tile }, faction: a.faction ?? null, own: !!a.own, n: 0, troops: 0, stamina: null, ready: false, home: false, state: state ?? null, order, hosts: [] };
    g.n++;
    g.troops += Number(a.troops) > 0 ? Number(a.troops) : 0;
    if (Number.isFinite(a.stamina)) g.stamina = g.stamina === null ? a.stamina : Math.min(g.stamina, a.stamina);
    g.ready ||= !!a.ready; g.home ||= !!a.home; g.order = Math.min(g.order, order);
    g.hosts.push(a.id);
    groups.set(key, g);
  };
  for (const a of cast ?? []) {
    if (a.kind === 'host') { if (a.own || !a.garrison) add(a, a.forming ? 'forming' : null, Number.isInteger(a.order) ? a.order : 0); }
    else if (!a.own) continue;
    else if (a.kind === 'forming') add(a, 'forming', AFTER);
    else if (a.kind === 'await') add(a, 'sealed', AFTER);
    else if (a.kind === 'pending') add(a, 'waiting', AFTER);
  }
  const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const out = [...groups.values()].filter(g => g.troops > 0 || g.state === 'sealed' || g.state === 'waiting')
    .sort((a, b) => text(a.tile, b.tile) || a.order - b.order || (a.own === b.own ? 0 : a.own ? -1 : 1) || (a.faction ?? 9) - (b.faction ?? 9) || text(a.id, b.id));
  const seats = new Map();
  for (const g of out) { g.i = seats.get(g.tile) ?? 0; seats.set(g.tile, g.i + 1); delete g.order; }
  return out;
}

/**
 * Where each tile's row of flags hangs at the middle distance: `{drops: Map tile → {y (its top under the tile's
 * middle, world px), row}, ties: [{tile, x, y (the tile's middle), to (the row's near edge)}]}` for `flags`
 * (`flagsOf`) and `k` world px a screen px.
 * From there two tiles that lie side by side are closer than a flag is wide (seen on the sample world, 2026-11-24:
 * the flag of a host at the gates lay on the flag of the hosts in the village). The flags of ONE tile stay side by
 * side, as the map's own stand — two hosts that met on a tile are read as a pair —, and a tile's row of flags that
 * would lie on a row already placed hangs a row lower, or with no room there a row higher, and so on (FLAG_ROWS):
 * still under its own tile's middle across. A tile with a flag of the viewer's own is placed first, then the others
 * from the top of the picture down. A tile that is a village of the viewer's own hangs its row under the village's
 * picture, whoever stands there with the viewer's own hosts.
 * A row that hangs away from its tile is tied to it: `ties` — a line from the tile's middle to the row's near edge.
 */
export function hangFlags(flags, k) {
  const drops = new Map(), ties = [], placed = [];
  if (!(k > 0)) return { drops, ties };
  const w = FLAG.w * k, h = (FLAG.h + FLAG.foot) * k, pitch = (FLAG.h + FLAG.foot + 2) * k;
  const lies = b => placed.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  const tiles = new Map();
  for (const f of flags ?? []) { const t = tiles.get(f.tile) ?? { tile: f.tile, x: f.x, y: f.y, n: 0, own: false, home: false }; t.n++; t.own ||= !!f.own; t.home ||= !!f.home; tiles.set(f.tile, t); }
  for (const t of [...tiles.values()].sort((a, b) => (a.own === b.own ? 0 : a.own ? -1 : 1) || a.y - b.y || a.x - b.x)) {
    const drop = (t.home ? FLAG.home : FLAG.drop) * k;
    const box = { x: t.x - w / 2 - FLAG.back * k, y: t.y + drop - FLAG.back * k, w: t.n * w + (t.n - 1) * FLAG.gap * k + 2 * FLAG.back * k, h };
    const row = FLAG_ROWS.find(r => !lies({ ...box, y: box.y + r * pitch })) ?? 0;
    drops.set(t.tile, { y: drop + row * pitch, row });
    placed.push({ ...box, y: box.y + row * pitch });
    // (the near edge of a row that hangs lower is its top; of one that hangs higher, its foot)
    if (row !== 0) ties.push({ tile: t.tile, x: t.x, y: t.y, to: row > 0 ? box.y + row * pitch : box.y + row * pitch + h });
  }
  return { drops, ties };
}

/** Troops as the map's own flag says them: 950, 1.2k, 12k; `?` where none is said. */
export const flagTroops = n => (!(n > 0) ? '?' : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
/** The colour of a host's stamina bar, as the map's own flag has it: spent, not enough for a march yet, enough. */
export const staminaColour = s => (s < 40 ? '#e0533d' : s < 74 ? '#e0a83d' : '#5fbf6a');
