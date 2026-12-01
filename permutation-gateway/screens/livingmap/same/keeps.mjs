// Living map (workstream 07): the keeps' book (map/keeps.mjs KeepBoard) as it stands in the tree, beside the SAME
// module at a main-line commit (./setup.mjs): its painters asked the same — every call on a canvas that keeps them,
// the kept picture of a fortress with every call that was made on it.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/same/keeps.mjs [<commit>]
// The board in the states a player sees — at rest, with a reach lit, while a keep is being taken (five moments of it),
// with motion reduced —, at four zooms and two pixel ratios, by each of its painters (ground, top, lightTop, far at
// the province and the world view, over). The records are the main line's own of its test of the keeps' board
// (web-frontier-keep-board.test.mjs). Stand-ins: a spare canvas keeps its calls; the clock stands.
import assert from 'node:assert/strict';
import { BASE, here, there, stillClock } from './setup.mjs';

stillClock();
const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null
  : Array.isArray(v) ? v.map(plain) : v instanceof Spare ? { spare: [v.width, v.height], calls: v.calls } : v?.gradient ? `gradient#${v.gradient}` : typeof v === 'function' ? 'fn' : typeof v);
function context(calls, canvas) {
  const stack = [];
  let look = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)',
    shadowOffsetX: 0, shadowOffsetY: 0, globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true, lineDashOffset: 0, miterLimit: 10 };
  let grads = 0;
  const gradient = kind => (...a) => { const id = ++grads; calls.push([kind, id, ...a.map(plain)]); return { gradient: id, addColorStop(at, colour) { calls.push(['addColorStop', id, plain(at), colour]); } }; };
  const own = { canvas, createRadialGradient: gradient('createRadialGradient'), createLinearGradient: gradient('createLinearGradient'), createConicGradient: gradient('createConicGradient'), createPattern: () => null,
    measureText: text => ({ width: String(text).length * 7 }), getLineDash: () => [], getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    save() { stack.push({ ...look }); calls.push(['save']); }, restore() { if (stack.length) look = stack.pop(); calls.push(['restore']); } };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => { calls.push([k, ...a.map(plain)]); } : undefined),
    set: (_, k, v) => { calls.push([`=${String(k)}`, plain(v)]); if (Object.hasOwn(look, k)) look[k] = v; return true; },
  });
}
class Spare { constructor(w, h) { this.width = w; this.height = h; this.calls = []; this.ctx = context(this.calls, this); } getContext() { return this.ctx; } }
globalThis.OffscreenCanvas = Spare;

const { applyControl, mergeKeepEvents } = await here('fconquest.mjs');
const mine = await here('map/keeps.mjs'), base = await there('map/keeps.mjs');
assert.notEqual(String(mine.KeepBoard.prototype.top), String(base.KeepBoard.prototype.top), 'the module at the commit is another text');
assert.equal('lookOf' in base.KeepBoard.prototype, false, 'the book at the commit asks no look');

const OVERVIEW = [{ p: 3, q: -1, keepTile: 10, keepTroops: 100 }, { p: 3, q: 0, keepTile: 1, keepTroops: 100 }, { p: 4, q: -2, keepTile: 4, keepTroops: 100 }, { p: 4, q: -1, keepTile: 10, keepTroops: 241 }, { p: 4, q: 0, keepTile: 0, keepTroops: 100 }];
const row = (p, q, control, contender, progress, heartland) => ({ p, q, control, contender, progress, required: 72, heartland });
const CONTROL = {
  82: [row(3, 0, 0, 7, 0, true), row(3, -1, 5, 7, 0, true), row(4, 0, 0, 7, 0, false), row(4, -2, 5, 7, 0, false), row(4, -1, 5, 0, 71, false)],
  83: [row(3, 0, 0, 7, 0, true), row(3, -1, 5, 7, 0, true), row(4, 0, 0, 7, 0, false), row(4, -2, 5, 7, 0, false), row(4, -1, 0, 7, 0, false)],
};
const TAKEN = { seq: '10696', bell: 83, kind: 'keep_taken', p: 4, q: -1, from: 5, to: 0, detail: { troops: 241 } };
const CONTEST = { seq: '1502', bell: 12, kind: 'keep_contest', p: 4, q: -1, from: 5, to: 0, detail: { progress: 1 } };
function recsAt(turn) { const ov = { provinces: OVERVIEW.map(r => ({ ...r })) }; applyControl(new Map([[4, ov]]), { provinces: CONTROL[turn] }); return new Map(ov.provinces.map(r => [`${r.p},${r.q}`, r])); }
const events = (...list) => mergeKeepEvents(null, list);
const REACH = [{ p: 4, q: -1, tile: 10, arriveTurn: 86, holder: 5, defenders: 241, reachable: true, why: null }, { p: 3, q: -1, tile: 10, arriveTurn: null, holder: 5, defenders: 100, reachable: false, why: 'A heartland keep cannot be taken' }];

/** A board in one of the states a player sees: at rest; with a reach lit; while a keep is being taken (at `t` ms into it). */
function boardOf(mod, state) {
  const b = new mod.KeepBoard();
  b.frame(recsAt(82), { events: events(CONTEST), viewer: 0, bell: 82 }, { fx: 0, still: state.still ?? false });
  if (state.reach) b.setReach(REACH);
  if (state.taken !== undefined) b.frame(recsAt(83), { events: events(CONTEST, TAKEN), viewer: 0, bell: 84 }, { fx: 10000, still: state.still ?? false });
  return b;
}
const states = [['at rest', {}], ['at rest, motion reduced', { still: true }], ['a reach lit', { reach: true }], ...[200, 1500, 3200, 6000, 20000].map(t => [`a keep being taken, ${t} ms in`, { taken: t }]), ['a keep taken, motion reduced', { taken: 100, still: true }]];
let asked = 0, calls = 0, fortresses = 0;
for (const [what, state] of states) for (const z of [0.25, 0.6, 1.15, 2.4]) for (const dpr of [1, 2]) for (const [painter, lod] of [['ground', 'tile'], ['top', 'tile'], ['lightTop', 'tile'], ['far', 'province'], ['far', 'world'], ['over', 'tile']]) {
  const got = [mine, base].map(mod => {
    const b = boardOf(mod, state), log = [], g = context(log, { width: 1440, height: 900 });
    const frame = { z, fx: state.taken !== undefined ? 10000 + state.taken : 500, still: state.still ?? false, dpr, lod, seen: null, up: null };
    let back;
    try { back = painter === 'over' ? b.over(g, frame, () => false) : b[painter](g, frame); } catch (e) { back = `threw: ${e?.message}`; }
    return { back: plain(back), log, live: frame.live ?? null };
  });
  const where = `${what}, ${painter} at zoom ${z}, pixel ratio ${dpr}, ${lod}`;
  assert.equal(String(got[1].back).startsWith('threw'), false, `${where}: the painter at the commit runs here (${got[1].back})`);
  assert.deepEqual(got[0].back, got[1].back, `${where}: what it gives back`);
  assert.deepEqual(got[0].log, got[1].log, `${where}: every call on the canvas`);
  assert.equal(got[0].live, got[1].live, `${where}: whether it asks for another frame`);
  asked++; calls += got[0].log.length; fortresses += got[0].log.filter(c => c[0] === 'drawImage').length;
}
assert.ok(fortresses > 0, 'fortresses are drawn from their kept pictures');
console.log(`the keeps' book against ${BASE.slice(0, 9)}: ${asked} pictures asked of both (${states.length} states, 4 zooms, 2 pixel ratios, 6 painters): ${calls} calls compared, the same; ${fortresses} of them a kept picture drawn (a fortress, with every call made on it)`);
