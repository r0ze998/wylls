// tile-edges (owner 12-08 「タイル系注力して」): where kinds of land meet, map/tileedges.mjs paints a ragged bleed of
// the stronger land's own texture, undergrowth beside woods, foothills and scree, reeds on the shore — visual only,
// baked into a province's ground bitmap, fetched as its own chunk (not in the walletless demo's first-load script).
// Held here: the shared per-tile seed contract (tileHash, tile-art's formula); the rank order (the stronger kind
// bleeds into the weaker, never back; one rank: exactly one side); nothing on a site's tile, nor across a road or a
// river; the shore's dressing only on the land's side; deterministic pictures; context tolerance; and in
// map/sprites.mjs: a dynamic import only, ?edges=off, the bitmap key carries the chunk, the grid as before by default.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { project } from '../../permutation-server/web/map.mjs';
import { tileHash, stream, RANK, SALT, inLoops, paintBleed, paintFringe, paintShoreDress, paintEdges, edgeStats } from '../../permutation-server/web/frontier/map/tileedges.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SPRITES = '../../permutation-server/web/frontier/map/sprites.mjs';

/** A context that records every call (clip, drawImage, fill ...). */
function recorder() {
  const calls = [];
  const grad = { addColorStop() {} };
  return new Proxy({ calls, globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => grad;
      return (...a) => { calls.push([k, ...a]); };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
const tile = (q, r, name, extra = {}) => { const c = project(q, r); return { q, r, name, x: c.x, y: c.y, ...extra }; };
function world(list) {
  const by = new Map(list.map(t => [`${t.q},${t.r}`, t]));
  const img = new Map();
  return {
    by,
    opts: {
      nameAt: (q, r) => by.get(`${q},${r}`)?.name ?? null,
      tileAt: (q, r) => by.get(`${q},${r}`) ?? null,
      imageAt: (q, r) => { const t = by.get(`${q},${r}`); if (!t) return null; const k = `${t.name}_${t.v ?? 1}`; return img.get(k) ?? img.set(k, { k }).get(k); },
      drawAt: function (im, x, y) { this.g.drawImage(im, x, y); },
    },
  };
}
const draws = g => g.calls.filter(c => c[0] === 'drawImage');

test('the shared seed: tile-art\'s tileHash formula, deterministic, salts 200+ are this file\'s', () => {
  // the contract (inbox 2026-12-08-1850-tile-art-shared-seed.md), recomputed here
  const ref = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  for (const [q, r, s] of [[0, 0, 1], [-4, 16, 200], [123, -77, 204], [5, 5, 100]]) assert.equal(tileHash(q, r, s), ref(q, r, s));
  assert.ok(Object.values(SALT).every(s => s >= 200 && s < 220), 'tile-edges salts 200..219 (tile-props 100..199, tile-art 1..5)');
  const a = stream(42), b = stream(42);
  for (let i = 0; i < 5; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
});

test('bleed: the stronger kind reaches into the weaker only, one side for one rank, never onto a site, a road or a river edge', () => {
  assert.ok(RANK.hills > RANK.plains && RANK.plains > RANK.grassland && RANK.mountain > RANK.hills);
  const plains = tile(0, 0, 'plains'), hills = tile(0, 1, 'hills');
  const w = world([plains, hills]);
  const g = recorder(); w.opts.g = g;
  assert.equal(paintBleed(g, [plains, hills], { ...w.opts, drawAt: w.opts.drawAt.bind(w.opts) }), 1, 'one edge bled');
  // hills' texture laid over the plains tile, twice (the two feathered steps), never plains over hills: its middle on
  // the middle of the shared edge (its inner texture, not its shaded rim), half way between the two tiles' middles
  const d = draws(g);
  assert.equal(d.length, 2);
  const mx = (plains.x + hills.x) / 2, my = (plains.y + hills.y) / 2;
  assert.ok(d.every(c => c[1].k === 'hills_1' && Math.abs(c[2] - mx) < 1e-6 && Math.abs(c[3] - my) < 1e-6), JSON.stringify(d.map(c => c.slice(2))));
  assert.ok(g.calls.filter(c => c[0] === 'clip').length === 2);
  // one rank, two grounds (two variants): exactly one of the two sides
  const a = tile(3, 3, 'grassland', { v: 1 }), b = tile(3, 4, 'grassland', { v: 2 }), w2 = world([a, b]), g2 = recorder(); w2.opts.g = g2;
  assert.equal(paintBleed(g2, [a, b], { ...w2.opts, drawAt: w2.opts.drawAt.bind(w2.opts) }), 1);
  // the same ground: nothing
  const c = tile(6, 6, 'grassland'), e = tile(6, 7, 'grassland'), w3 = world([c, e]), g3 = recorder(); w3.opts.g = g3;
  assert.equal(paintBleed(g3, [c, e], { ...w3.opts, drawAt: w3.opts.drawAt.bind(w3.opts) }), 0);
  // a site's tile receives nothing; a site's tile does not reach out either
  for (const [x, y] of [[{ site: 0 }, {}], [{}, { site: 0 }]]) {
    const p = tile(0, 0, 'plains', x), h = tile(0, 1, 'hills', y), ww = world([p, h]), gg = recorder(); ww.opts.g = gg;
    assert.equal(paintBleed(gg, [p, h], { ...ww.opts, drawAt: ww.opts.drawAt.bind(ww.opts) }), 0);
  }
  // a road running across that edge (both tiles carry it) and a river crossing it: left alone
  const pr = tile(0, 0, 'plains', { road: true }), hr = tile(0, 1, 'hills', { road: true }), wr = world([pr, hr]), gr = recorder(); wr.opts.g = gr;
  assert.equal(paintBleed(gr, [pr, hr], { ...wr.opts, drawAt: wr.opts.drawAt.bind(wr.opts) }), 0);
  const pv = tile(0, 0, 'plains', { river: 1 << 3 }), wv = world([pv, hills]), gv = recorder(); wv.opts.g = gv;   // edge 3 = (0, +1)
  assert.equal(paintBleed(gv, [pv, hills], { ...wv.opts, drawAt: wv.opts.drawAt.bind(wv.opts) }), 0);
  // water and unknown hexes: not land, no bleed
  const wl = tile(0, 1, 'water'), ww2 = world([plains, wl]), gw = recorder(); ww2.opts.g = gw;
  assert.equal(paintBleed(gw, [plains, wl], { ...ww2.opts, drawAt: ww2.opts.drawAt.bind(ww2.opts) }), 0);
});

test('fringe: undergrowth beside a wood and mounds/stones beside hills, on the receiving tile only, the same picture every time', () => {
  const grass = tile(0, 0, 'grassland'), wood = tile(1, 0, 'forest'), hill = tile(0, 1, 'hills');
  const w = world([grass, wood, hill]);
  const run = () => { const g = recorder(); const n = paintFringe(g, [grass, wood, hill], w.opts); return { n, calls: JSON.stringify(g.calls) }; };
  const a = run(), b = run();
  assert.ok(a.n >= 5, `pieces laid (${a.n})`);
  assert.equal(a.calls, b.calls, 'deterministic');
  // a road tile carries no fringe; a site's tile none either
  const g2 = recorder();
  assert.equal(paintFringe(g2, [tile(0, 0, 'grassland', { road: true }), wood], world([tile(0, 0, 'grassland', { road: true }), wood]).opts), 0);
  assert.equal(paintFringe(recorder(), [tile(0, 0, 'grassland', { site: 2 }), wood], world([tile(0, 0, 'grassland', { site: 2 }), wood]).opts), 0);
  // the wood itself receives nothing from the grass (only the stronger spills)
  assert.equal(paintFringe(recorder(), [wood], w.opts), 0);
});

test('shore: reeds and pebbles on the land\'s side of the coast only, out of a tile\'s middle', () => {
  assert.equal(inLoops([[[0, 0], [10, 0], [10, 10], [0, 10]]], 5, 5), true);
  assert.equal(inLoops([[[0, 0], [10, 0], [10, 10], [0, 10]]], 15, 5), false);
  // a lake hex at (0, 0), land all round: its coast is a loop round its middle
  const lake = tile(0, 0, 'water'), lc = project(0, 0);
  const loop = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * Math.PI * 2; return [lc.x + Math.cos(a) * 30, lc.y + Math.sin(a) * 18]; });
  const ring = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]].map(([q, r]) => tile(q, r, 'grassland'));
  const g = recorder();
  const n = paintShoreDress(g, [lake, ...ring], [loop], {});
  assert.ok(n > 3, `pieces on the shore (${n})`);
  // every reed's foot (the moveTo its blade's curve starts from) lies on the land: outside the loop
  const feet = g.calls.filter((c, i) => c[0] === 'moveTo' && g.calls[i + 1]?.[0] === 'quadraticCurveTo');
  assert.ok(feet.length > 0, 'reeds laid');
  assert.deepEqual(feet.filter(([, x, y]) => inLoops([loop], x, y)), [], 'no reed stands in the water');
  // the lake's own corners outside its coast are land to the eye (groundblend gives them to the land): reeds may stand
  // there too; a picture with no tile under the coast, or a lake under cloud, has none
  assert.ok(paintShoreDress(recorder(), [lake], [loop], {}) > 0);
  assert.equal(paintShoreDress(recorder(), [], [loop], {}), 0);
  assert.equal(paintShoreDress(recorder(), [{ ...lake, cloud: true }], [loop], {}), 0);
});

test('context tolerance: no clip / no drawImage → nothing drawn, nothing thrown; paintEdges parts and stats', () => {
  const grass = tile(0, 0, 'grassland'), wood = tile(1, 0, 'forest');
  const w = world([grass, wood]);
  assert.deepEqual(paintEdges({}, [grass, wood], w.opts), { bleed: 0, fringe: 0, shore: 0 });
  assert.deepEqual(paintEdges(null, [grass, wood], w.opts), { bleed: 0, fringe: 0, shore: 0 });
  const before = edgeStats.pictures, g = recorder(); w.opts.g = g;
  const out = paintEdges(g, [grass, wood], { ...w.opts, drawAt: w.opts.drawAt.bind(w.opts) }, 'land');
  assert.ok(out.fringe > 0 && out.shore === 0);
  assert.equal(edgeStats.pictures, before + 1);
  assert.equal(paintEdges(recorder(), [grass, wood], { ...w.opts, loops: [] }, 'shore').fringe, 0);
});

test('map/sprites.mjs: the edges are a dynamic import only, off by ?edges=off / ?country=0, in the bitmap key, the grid unchanged by default', () => {
  const s = src(SPRITES);
  assert.doesNotMatch(s, /^import [^(]*from '\.\/tileedges\.mjs';/m, 'never imported statically (first-load budget)');
  assert.match(s, /import\('\.\/tileedges\.mjs'\)/);
  assert.match(s, /const EDGES_OFF = tileSwitchOff\('edges'\) \|\| !SHORES_DRAWN;/);   // (tiles-all: the one switch list, map/tileswitch.mjs)
  assert.match(s, /\$\{lo \? `~\$\{lo\}` : ''\}\$\{EDGES \? '\+e' : ''\}\|/, 'a bitmap made before the chunk is made again after it');
  assert.match(s, /loadTileEdges\(\(\) => this\.onLoad\(\)\);/, 'its arrival repaints');
  // order: blend, edges (land), swell, shores, edges (shore)
  const c = s.slice(s.indexOf('const country = (list) => {'), s.indexOf('// territory over the ground of one tile'));
  const at = k => c.indexOf(k);
  assert.ok(at('paintBlend(g, list, opts)') < at("EDGES.paintEdges(g, list, { ...opts, ...edgeOpts }, 'land')"));
  assert.ok(at("'land')") < at('paintSwell(g, list, opts)') && at('paintSwell(g, list, opts)') < at('paintShores(g, list, opts)') && at('paintShores(g, list, opts)') < at("'shore')"));
  // the grid as before unless ?edgegrid=soft (Q-TE-1)
  assert.match(s, /const GRID_INK = 'rgba\(24,34,26,0\.2\)';/);
  assert.match(s, /g\.strokeStyle = EDGES && GRID_SOFT \? GRID_INK_SOFT : GRID_INK;/);
  assert.match(s, /const GRID_SOFT = \/\[\?&\]edgegrid=soft\(\?:&\|\$\)\//);
});

// fix-reeds (reports/fix-649b.md F-3): the shore's reeds stand where the coast is, whichever hex first asked for the body
// of water (the order the provinces' grounds are baked in), wherever the coast's loop begins, in whatever order the
// loops come.
test('fix-reeds: the shore\'s dressing is the same whichever province asked for the water first (loop start, loop order)', async () => {
  const { waterBody, waterLoops, forgetShores, SHORE } = await import('../../permutation-server/web/frontier/map/groundblend.mjs');
  const { SHORE_DRESS } = await import('../../permutation-server/web/frontier/map/tileedges.mjs');
  assert.equal(SHORE_DRESS.span, 2 ** SHORE.rounds, 'the walk starts anew at every hex side of groundblend\'s coast');
  assert.equal(SALT.phase, 207, 'a salt of this file\'s own (200..219)');
  // a lake of a dozen hexes with an island's worth of bends, and a pond beside it; land all round
  const wet = new Set(['0,0', '1,0', '2,0', '2,-1', '3,-1', '0,1', '-1,1', '-1,2', '1,1', '3,-2', '4,-2', '0,2', '6,0', '6,1', '7,0']);
  const tiles = [];
  for (let q = -4; q <= 10; q++) for (let r = -6; r <= 6; r++) tiles.push(tile(q, r, wet.has(`${q},${r}`) ? 'water' : 'grassland'));
  const by = new Map(tiles.map(t => [`${t.q},${t.r}`, t])), nameAt = (q, r) => by.get(`${q},${r}`)?.name ?? null;
  const picture = (first, order = l => l) => {
    forgetShores();
    for (const k of first) { const [q, r] = k.split(',').map(Number); waterBody(q, r, nameAt); }
    const g = recorder(), n = paintShoreDress(g, tiles, order(waterLoops(tiles, nameAt)), {});
    return { n, calls: JSON.stringify(g.calls) };
  };
  const a = picture(['0,0', '6,0']);
  assert.ok(a.n > 40, `pieces laid (${a.n})`);
  // every other hex of the lake asking first (another start of the flood fill = another first point of the loop)
  for (const k of ['4,-2', '-1,2', '1,1', '3,-1', '0,2']) assert.deepEqual(picture([k, '6,0']), a, `the lake first asked for at ${k}`);
  assert.deepEqual(picture(['7,0', '-1,2']), a, 'the pond first');
  assert.deepEqual(picture(['0,0', '6,0'], l => [...l].reverse()), a, 'the loops in the other order');
  // a province's picture (some of the tiles) lays exactly its own share of the same pieces, whoever asked first
  const part = tiles.filter(t => t.q <= 1), share = first => { forgetShores(); for (const [q, r] of first) waterBody(q, r, nameAt); const g = recorder(); paintShoreDress(g, part, waterLoops(part, nameAt), {}); return JSON.stringify(g.calls); };
  assert.equal(share([[0, 0]]), share([[4, -2]]));
  forgetShores();
  // the walk's carry no longer runs round the loop from its first point: it starts at each hex side from a seeded phase
  const s = src('../../permutation-server/web/frontier/map/tileedges.mjs');
  assert.match(s, /if \(j % SHORE_DRESS\.span === 0\) carry = \(tileHash\(Math\.round\(ax \* 4\), Math\.round\(ay \* 4\), SALT\.phase\) \/ 4294967296\) \* SHORE_DRESS\.step;/);
  assert.match(s, /\[\.\.\.spots\.values\(\)\]\.sort\(\(a, b\) => a\.y - b\.y \|\| a\.x - b\.x\)/, 'laid from the top down, not in the walk\'s order');
  assert.doesNotMatch(s, /Math\.random|Date\.now/);
});

// fix-foam (reports/verify-reeds.md): the line of foam on the coast was a canvas dash running on from each loop's first
// point, and that point was whichever hex first asked groundblend for the body of water (the order the provinces'
// grounds were baked in, re-rolled on every forgetShores). Now groundblend's loops begin at their own top-left corner,
// and the foam's dash starts anew at every hex side from a phase seeded by where the side begins (FOAM.salt 208).
/** A context that records every call AND every property set, in order (the whole drawing, as a stream). */
function fullRecorder() {
  const calls = [];
  const grad = { addColorStop() {} };
  return new Proxy({ calls }, {
    get(o, k) {
      if (k === 'calls') return calls;
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => grad;
      return (...a) => { calls.push([k, ...a.map(v => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v))]); };
    },
    set(o, k, v) { calls.push(['=', k, v]); return true; },
  });
}
/** A world of a sea running across every province, a lake with bends, a pond and a 1-hex pool; land elsewhere. */
function shoreWorld() {
  const wet = new Set(['0,0', '1,0', '2,0', '2,-1', '3,-1', '0,1', '-1,1', '-1,2', '1,1', '3,-2', '4,-2', '0,2', '6,0', '6,1', '7,0', '9,3']);
  for (let q = -4; q <= 12; q++) for (let r = 5; r <= 6; r++) wet.add(`${q},${r}`);
  for (let q = -4; q <= 12; q += 3) wet.add(`${q},4`);
  const tiles = [];
  const names = ['grassland', 'plains', 'forest', 'hills'];
  for (let q = -4; q <= 12; q++) for (let r = -6; r <= 6; r++) tiles.push(tile(q, r, wet.has(`${q},${r}`) ? 'water' : names[(q * 7 + r * 3 + 99) % 4]));
  const by = new Map(tiles.map(t => [`${t.q},${t.r}`, t]));
  const nameAt = (q, r) => by.get(`${q},${r}`)?.name ?? null;
  // (each water hex its own colour, as tile-water's waters: the body's sheet is a mean of some of its hexes)
  const colourAt = (q, r) => { const n = nameAt(q, r); return !n ? null : n === 'water' ? [20 + ((q * 37 + r * 11 + 400) % 60), 90, 140 + ((q * 5 + r * 23 + 400) % 50)] : [n.length * 20, 100 + n.length * 5, 60]; };
  // four provinces (as map/sprites.mjs bakes one ground bitmap per province), by columns
  const provinces = [[-4, -1], [0, 3], [4, 7], [8, 12]].map(([a, b]) => tiles.filter(t => t.q >= a && t.q <= b));
  return { tiles, nameAt, colourAt, provinces };
}
test('fix-foam: the coast (foam, sand, shallows, body sheet, reeds) bakes byte-identically over 3 cold loads x 6 province bake orders', async () => {
  const GB = '../../permutation-server/web/frontier/map/groundblend.mjs';
  const { provinces, nameAt, colourAt } = shoreWorld();
  const orders = [[0, 1, 2, 3], [3, 2, 1, 0], [2, 0, 3, 1], [1, 3, 0, 2], [3, 0, 1, 2], [2, 3, 0, 1]];
  const want = [null, null];
  let n = 0;
  for (let cold = 0; cold < 3; cold++) {
    // a cold load: a fresh copy of groundblend (its kept bodies of water empty)
    const gb = await import(`${GB}?fix-foam-cold=${cold}`);
    for (const [oi, order] of orders.entries()) {
      gb.forgetShores();
      const got = [];
      for (const p of order) {
        // each province asks for its water in its own tile order, the odd orders from the other end
        const list = oi % 2 ? [...provinces[p]].reverse() : provinces[p];
        gb.waterLoops(list, nameAt);
        const g = fullRecorder();
        // (the tile-water sheet on the even orders, the plain half-alpha water on the odd ones)
        const drew = gb.paintShores(g, provinces[p], { nameAt, colourAt, bodySheet: oi % 2 ? null : 0.35 });
        const dressed = paintShoreDress(g, provinces[p], gb.waterLoops(provinces[p], nameAt), {});
        got[p] = { drew, dressed, calls: JSON.stringify(g.calls) };
      }
      const w = want[oi % 2];
      if (!w) {
        want[oi % 2] = got;
        for (const x of got) assert.ok(x.drew, 'every province has a coast');
        assert.ok(got.some(x => x.calls.includes('"lineTo"')), 'something was drawn');
      } else for (let p = 0; p < 4; p++) assert.equal(got[p].calls, w[p].calls, `cold load ${cold}, order ${order}: province ${p} baked differently`);
      n++;
    }
  }
  assert.equal(n, 18);
});
test('fix-foam: the foam\'s dashes are the same wherever a loop begins; same density as the canvas dash; no setLineDash', async () => {
  const { waterBody, forgetShores, smoothLoop, canonLoop, foamPath, FOAM, SHORE } = await import('../../permutation-server/web/frontier/map/groundblend.mjs');
  const { landShape } = await import('../../permutation-server/web/frontier/map/ownland.mjs');
  assert.equal(FOAM.span, 2 ** SHORE.rounds);
  assert.equal(FOAM.salt, 208);
  assert.equal(SALT.foam, 208, 'tileedges keeps 208 off its own salts');
  assert.deepEqual([...FOAM.dash], [14, 5, 6, 4], 'the dash as before');
  const own = Object.entries(SALT).filter(([k]) => k !== 'foam').map(([, v]) => v).concat([0, 1, 2, 3, 4, 5].map(k => SALT.wood + 7 + k));
  assert.ok(!own.includes(208) && own.every(v => v >= 200 && v <= 219), 'no salt of tileedges.mjs collides with the foam\'s');
  const { nameAt } = shoreWorld();
  forgetShores();
  const lake = waterBody(0, 0, nameAt);
  assert.ok(lake.loops.length >= 1 && lake.loops.every(l => l.length % FOAM.span === 0));
  // the dashes as a set of segments: a loop turned by whole hex corners (another asker's start) dashes the same
  const segs = loops => {
    const g = fullRecorder(); foamPath(g, loops);
    const out = []; let at = null;
    for (const [k, x, y] of g.calls) { if (k === 'lineTo') out.push([at, [x, y]].map(p => p.map(v => v.toFixed(3)).join(',')).join('>')); at = [x, y]; }
    return out.sort();
  };
  const base = segs(lake.loops);
  for (const turn of [1, 3, 5]) {
    const turned = lake.loops.map(l => { const k = (turn * FOAM.span) % l.length; return [...l.slice(k), ...l.slice(0, k)]; });
    assert.deepEqual(segs(turned), base, `turned by ${turn} corners`);
  }
  // the raw corners turned: canonLoop gives the one start, so the smoothed loop is the same point for point
  const raw = landShape([...lake.set].map(k => { const [q, r] = k.split(',').map(Number); return { q, r, d: 1 }; })).loops;
  for (const l of raw) for (const k of [1, 2, l.length - 1]) assert.deepEqual(smoothLoop(canonLoop([...l.slice(k), ...l.slice(0, k)])), smoothLoop(canonLoop(l)));
  // density: the share of the coast under foam is the dash's own (20 of 29), as the canvas dash drew it
  let on = 0, all = 0;
  for (const l of lake.loops) for (let j = 0; j < l.length; j++) { const [a, b] = [l[j], l[(j + 1) % l.length]]; all += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  { const g = fullRecorder(); foamPath(g, lake.loops); let at = null; for (const [k, x, y] of g.calls) { if (k === 'lineTo') on += Math.hypot(x - at[0], y - at[1]); at = [x, y]; } }
  assert.ok(Math.abs(on / all - 20 / 29) < 0.06, `foam share ${(on / all).toFixed(3)} vs 0.690`);
  forgetShores();
  const s = src('../../permutation-server/web/frontier/map/groundblend.mjs');
  assert.match(s, /g\.beginPath\(\); foamPath\(g, all\); g\.strokeStyle = 'rgba\(252,252,244,\.62\)'; g\.lineWidth = SHORE\.foam; g\.stroke\(\);/);
  assert.doesNotMatch(s, /setLineDash/);
  assert.match(s, /if \(j % FOAM\.span === 0\) \{/);
  assert.match(s, /landShape\(list\)\.loops\.map\(canonLoop\)\.sort\(/);
  assert.match(s, /const cols = b\.sample\.map\(k =>/, 'the sheet\'s colour from an even sample of the sorted body, not the flood fill\'s first 16');
  assert.doesNotMatch(s, /^import [^;]*tileedges|import\(['"][^'"]*tileedges/m, 'groundblend keeps its own tileHash (tileedges is the demo\'s chunk)');
  // the same seed as the shared contract
  for (const [q, r, k] of [[0, 0, 208], [-7, 13, 208], [123456, -98765, 204]]) assert.equal((await import('../../permutation-server/web/frontier/map/groundblend.mjs')).tileHash(q, r, k), tileHash(q, r, k));
});
