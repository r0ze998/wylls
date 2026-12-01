// Living map (workstream 07): the map's kept canvases (map/fmap.mjs FrontierMap stamped, paintLayered, groundApron)
// as they stand in the tree, beside the SAME module at a main-line commit (./setup.mjs). The tree lets a page give a
// map larger caps (`stillMax`, `apronMax`: unset on the main line) and hands the tile painter `kept: true` for a
// ground it keeps; with no cap set, each of the three is asked the same of both — a canvas well under its cap, one
// exactly at it, one a row over it, one far over — and what it gives back, every call on the canvas and on the
// canvases it keeps, and what it leaves on the map are compared.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/same/keptcanvases.mjs [<commit>]
// The three are called on a stand-in for the map (they read a few of its own fields); the tile painter is a stand-in
// that says what it was asked. NOT run here, nor by any tool of this folder: the map's `paintScene` (which `draw()`
// calls). Two of the changed lines stand in it and are only read: the apron's own painter, which hands the tile
// painter `kept: true` as `paintLayered` does (what the tile painter does with it is compared by ./sprites.mjs), and
// the line that calls `afar`, a hook nothing sets on the main line. (A rewrite that calls the hook unset is caught
// by the main line's own tests — the map throws from afar —; one that only resets the transform there, by nothing.)
import assert from 'node:assert/strict';
import { BASE, here, there, stillClock } from './setup.mjs';

stillClock();
const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null
  : Array.isArray(v) ? v.map(plain) : v instanceof Spare ? { spare: [v.width, v.height], calls: v.calls } : v?.gradient ? `gradient#${v.gradient}` : typeof v === 'function' ? 'fn' : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : typeof v);
function context(calls, canvas) {
  const stack = [];
  let look = { globalAlpha: 1, lineWidth: 1, fillStyle: '#000', strokeStyle: '#000', globalCompositeOperation: 'source-over', imageSmoothingEnabled: true };
  const own = { canvas, save() { stack.push({ ...look }); calls.push(['save']); }, restore() { if (stack.length) look = stack.pop(); calls.push(['restore']); } };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => { calls.push([k, ...a.map(plain)]); } : undefined),
    set: (_, k, v) => { calls.push([`=${String(k)}`, plain(v)]); if (Object.hasOwn(look, k)) look[k] = v; return true; },
  });
}
class Spare { constructor(w, h) { this.width = w; this.height = h; this.calls = []; this.ctx = context(this.calls, this); } getContext(kind, o) { this.calls.push(['getContext', kind, plain(o)]); return this.ctx; } }
globalThis.OffscreenCanvas = Spare;

const mine = await here('map/fmap.mjs'), base = await there('map/fmap.mjs');
for (const name of ['stamped', 'paintLayered', 'groundApron']) assert.equal(typeof base.FrontierMap.prototype[name], 'function', name);
assert.notEqual(String(mine.FrontierMap.prototype.paintLayered), String(base.FrontierMap.prototype.paintLayered), 'the module at the commit is another text');
assert.equal(String(base.FrontierMap.prototype.groundApron).includes('apronMax'), false, 'the map at the commit takes no cap from outside');
assert.deepEqual([mine.STILL_MAX_PIXELS, plain(mine.APRON)], [base.STILL_MAX_PIXELS, plain(base.APRON)], 'the caps themselves');
const STILL = mine.STILL_MAX_PIXELS, APRON = mine.APRON;
let asked = 0, calls = 0;
const same = (what, a, b) => { assert.deepEqual(a, b, what); asked++; calls += JSON.stringify(a).split('],[').length; };

// ---- stamped: a picture that only changes with its key — kept in a canvas of its own under the cap, painted straight over it
{
  const sizes = [[800, 600], [4000, STILL / 4000], [4000, STILL / 4000 + 1], [6000, 4000]];
  for (const [W, H] of sizes) {
    const got = [mine, base].map(mod => {
      const self = { canvas: { ownerDocument: null } }, log = [], ctx = context(log, { width: W, height: H });
      const paint = key => g => { g.picture(key); };
      for (const key of ['a', 'a', 'b']) mod.FrontierMap.prototype.stamped.call(self, ctx, 'dressCv', key, W, H, 2, paint(key));
      return { log, slot: self.dressCv ? { key: self.dressCv.key, cv: plain(self.dressCv.cv) } : self.dressCv ?? null };
    });
    same(`stamped, ${W} x ${H}`, got[0], got[1]);
    assert.equal(got[0].slot === null, W * H > STILL, `stamped, ${W} x ${H}: kept at the cap and under it, not over it`);
  }
}
// ---- paintLayered: the still layers of a resting camera — two canvases kept under the cap, none over it
{
  const sizes = [[800, 600], [4000, STILL / 4000], [4000, STILL / 4000 + 1], [6000, 4000]];
  for (const [W, H] of sizes) for (const marks of [true, false]) {
    const got = [mine, base].map(mod => {
      const painted = [];
      const self = { ground: { width: W, height: H }, canvas: { ownerDocument: null }, stamp: 3, sceneKey: 'scene', dirty: false, between: (g, o) => { g.betweenOfMap(plain(o)); },
        art: { waiting: 0, paint(g, tiles, opts) { painted.push([g === ctx ? 'the canvas' : 'a kept canvas', opts.part, opts.between === null ? 'between: null' : typeof opts.between, 'kept' in opts ? opts.kept : 'kept unsaid']); g.tiles(tiles.length, opts.part); return tiles.length; } } };
      const log = [], ctx = context(log, { width: W, height: H });
      const opts = { zoom: 1.2, seaPass: (g, what) => { g.sea(what); return { pending: false }; }, stand: g => { g.stand(); }, between: g => { g.betweenOfCaller(); }, ...(marks ? { ground: (g, what) => { g.groundMarks(what); } } : {}) };
      const back = [0, 500, 60_000].map(dt => mod.FrontierMap.prototype.paintLayered.call(self, ctx, [1, 2, 3], opts, [1.2, 0, 0, 1.2, 10, 20], 1000 + dt, g => { g.under(); }));
      return { back, log, painted, layers: self.layers ? { key: self.layers.key, at: self.layers.at, ground: plain(self.layers.ground.cv), props: plain(self.layers.props.cv) } : self.layers ?? null, dirty: self.dirty };
    });
    const where = `paintLayered, ${W} x ${H}, ${marks ? 'with' : 'without'} ground marks`;
    // (the one thing the tree says and the commit does not: `kept: true` with the ground it keeps)
    const unsaid = list => list.map(([on, part, between]) => [on, part, between]);
    same(where, { ...got[0], painted: unsaid(got[0].painted) }, { ...got[1], painted: unsaid(got[1].painted) });
    assert.deepEqual(got[1].painted.map(p => p[3]), got[1].painted.map(() => 'kept unsaid'), `${where}: the commit says nothing of kept`);
    assert.deepEqual(got[0].painted.map(p => p[3]), got[0].painted.map(p => (p[1] === 'ground' ? true : 'kept unsaid')), `${where}: the tree says kept: true with the ground it keeps, and with nothing else`);
    assert.deepEqual(got[0].back, W * H > STILL ? [null, null, null] : ['fresh', 'live', 'fresh'], `${where}: kept at the cap and under it, not over it`);
  }
}
// ---- groundApron: the still ground of a travelling camera, kept with a margin that gives way on a large canvas
{
  // (a canvas whose apron of the full margin is exactly the cap, one a column wider, one that needs half the margin, one too large for any)
  const M = APRON.margin, atCap = [4000 - 2 * M, APRON.pixels / 4000 - 2 * M];
  const sizes = [[2628, 1888, M], atCap.concat(M), [atCap[0] + 1, atCap[1], M / 2], [3600, 2600, M / 2], [5000, 3400, null]];
  for (const [W, H, margin] of sizes) for (const away of [false, true]) {
    const got = [mine, base].map(mod => {
      const self = { apron: null, stamp: 3, canvas: { ownerDocument: null } }, log = [], ctx = context(log, { width: W, height: H });
      const dpr = 2, frames = [{ x: 100, y: 50, zoom: 1.2 }, { x: 104, y: 50, zoom: 1.2 }, { x: 104, y: 50, zoom: 1.3 }, { x: 104, y: 50, zoom: 3 }];
      const back = frames.map((view, i) => {
        const px = dpr * view.zoom, seen = { x0: view.x - W / px / 2, y0: view.y - H / px / 2, x1: view.x + W / px / 2, y1: view.y + H / px / 2 };
        return mod.FrontierMap.prototype.groundApron.call(self, ctx, { view, size: { width: W / dpr, height: H / dpr }, dpr, seen, ringsOpen: 3, now: 1000 + i * 16, away, paint: (g, a) => { g.ground(plain(a.view), plain(a.size), plain(a.box)); return { whole: i !== 2 }; } });
      });
      const a = self.apron;
      return { back, log, apron: a ? { box: plain(a.box), px: a.px, stamp: a.stamp, rings: a.rings, W: a.W, H: a.H, dpr: a.dpr, whole: a.whole, at: a.at, cv: plain(a.cv) } : a ?? null, seen: plain(self.apronSeen ?? null) };
    });
    const where = `groundApron, ${W} x ${H}, ${away ? 'flying out' : 'travelling'}`;
    same(where, got[0], got[1]);
    assert.equal(got[0].apron === null, margin === null, `${where}: an apron ${margin === null ? 'is not kept' : 'is kept'}`);
    if (margin !== null) assert.deepEqual(got[0].apron.cv.spare, [W + 2 * margin, H + 2 * margin], `${where}: with a margin of ${margin}`);
  }
}
console.log(`the map's kept canvases (stamped, paintLayered, groundApron) against ${BASE.slice(0, 9)}: ${asked} things asked of both, some ${calls} calls compared, the same — but that the tree's paintLayered hands the tile painter kept: true with the ground it keeps`);
