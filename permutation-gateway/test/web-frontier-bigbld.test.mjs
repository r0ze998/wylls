// multitile-bld (owner r0ze 2026-12-09 10:06–10:08 「マス目を何個か使う建物も欲しいかも」 → 見た目だけ): the win paths'
// headline buildings (the complete great work, the council's hall, the observatory) drawn as ONE sprite over 2–3 hexes —
// web/frontier/map/bigbld.mjs (the planner), map/sprites.mjs setBigBuildings (the painter's hook), demo/src/bigbld-hud.mjs
// (the walletless demo's starter, ON BY DEFAULT there — owner r0ze 2026-12-09 11:01 Q-MTB-5 (b) —, ?bigbld=off), art/bigbld/<size>/<sprite>.webp (Blender, bigbld3d.py).
// Held here: every sprite at three sizes with the cell's size; the plan covers only free hexes (else the one-hex art), is
// deterministic, never overlaps two buildings, fades under a host or the selection; the switch is on by default in the
// demo, off with ?bigbld=off and with ?tiles=off, and no other page (local world, devnet) hands the painter anything; the painter draws the big sprite after the props and BEFORE the hosts (units are never under it) and
// a covered hex draws nothing of its own; the planner reads no world, rule or record (no import at all).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { BIG_ART, BIG_CELLS, BIG_SHAPES, BIG_FADE, BIG_DRIFT, planBig, createBigBuildings, recordFront, keptStill, matMul, matInv } from '../../permutation-server/web/frontier/map/bigbld.mjs';
import { PATH_ART, setPathLayer } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
import { PROVINCE_TILES } from '../../permutation-server/web/frontier/fgeo.mjs';
import { bigBldOn, startBigBuildings } from '../demo/src/bigbld-hud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const art = new URL('../../permutation-server/web/frontier/art/bigbld/', import.meta.url);
// a WebP's canvas size (VP8X, VP8L or VP8 chunk)
function webpSize(b) {
  const kind = b.subarray(12, 16).toString();
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
}
// a little board of hexes: axial (q, r) with the painter's projection (x = √3·44·(q + r/2), y = 66·0.76·r)
function board(n = 4, extra = {}) {
  const tiles = [];
  for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) if (Math.abs(q + r) <= n) tiles.push({ q, r, x: Math.sqrt(3) * 44 * (q + r / 2), y: 66 * 0.76 * r, p: 0, pq: 0, idx: tiles.length, ...(extra[`${q},${r}`] ?? {}) });
  const by = new Map(tiles.map(t => [`${t.q},${t.r}`, t]));
  return { tiles, at: (q, r) => by.get(`${q},${r}`), get: (q, r) => by.get(`${q},${r}`) };
}
const hexes = e => e.foot.map(u => `${u.q},${u.r}`).sort();

test('BIG_ART: 18 headline ids, each a big path art id, every sprite at @0.5x/@1x/@2x with its cell size', () => {
  assert.equal(Object.keys(BIG_ART).length, 18);
  for (const [id, b] of Object.entries(BIG_ART)) {
    assert.ok(PATH_ART[id]?.big, `${id} is big path art`);
    assert.ok(BIG_SHAPES[b.shape] && BIG_CELLS[b.shape], `${id} shape ${b.shape}`);
    for (const [size, k] of [['@0.5x', 0.5], ['@1x', 1], ['@2x', 2]]) {
      const f = new URL(`${size}/${b.sprite}.webp`, art);
      assert.ok(existsSync(f), `${size}/${b.sprite}.webp`);
      const buf = readFileSync(f);
      assert.equal(buf.subarray(0, 4).toString(), 'RIFF'); assert.equal(buf.subarray(8, 12).toString(), 'WEBP');
      assert.deepEqual(webpSize(buf), { w: BIG_CELLS[b.shape].w * k, h: BIG_CELLS[b.shape].h * k }, `${size}/${b.sprite}`);
    }
  }
  // the work in progress (stages 0–3), the marker, routes and small marks stay one hex
  for (const id of ['work_0_0', 'work_3_2', 'marker_1', 'marker_open', 'council_open', 'route_0', 'peace']) assert.equal(BIG_ART[id], undefined, id);
});

test('planBig: a complete great work on free land covers its tile and the two behind it; the hexes in front are its cut-out', () => {
  const B = board();
  B.get(0, 0).path = ['work_4_2'];
  const plan = planBig(B.tiles, { at: B.at });
  const e = plan.get(B.get(0, 0));
  assert.equal(e.role, 'anchor'); assert.equal(e.sprite, 'big_work_2'); assert.equal(e.shape, 'tri'); assert.equal(e.fade, false);
  assert.deepEqual(hexes(e), ['0,-1', '0,0', '1,-1']);
  assert.equal(plan.get(B.get(0, -1)).role, 'cover'); assert.equal(plan.get(B.get(0, -1)).of, e);
  assert.equal(plan.size, 3);
  // centroid of the three, depth at the front hex
  assert.ok(Math.abs(e.x - (B.get(0, 0).x + B.get(0, -1).x + B.get(1, -1).x) / 3) < 1e-9);
  assert.equal(e.fy, B.get(0, 0).y);
  for (const u of e.front) assert.ok(!e.foot.includes(u), 'the cut-out never holds a footprint hex');
  assert.ok(e.front.includes(B.get(0, 1)) && e.front.includes(B.get(-1, 1)), 'the two below the front hex are in front');
});

test('planBig: a blocked hex moves the footprint to the next placement; none free = the one-hex art (no entry)', () => {
  const B = board();
  B.get(0, 0).path = ['work_4_0'];
  const blocked = new Set(['0,-1']);
  let plan = planBig(B.tiles, { at: B.at, free: u => !blocked.has(`${u.q},${u.r}`) });
  assert.deepEqual(hexes(plan.get(B.get(0, 0))), ['0,0', '0,1', '1,0'], 'the art tile is the back-left one');
  blocked.add('1,0');
  plan = planBig(B.tiles, { at: B.at, free: u => !blocked.has(`${u.q},${u.r}`) });
  assert.deepEqual(hexes(plan.get(B.get(0, 0))), ['-1,0', '-1,1', '0,0'], 'the art tile is the back-right one');
  blocked.add('-1,1');
  plan = planBig(B.tiles, { at: B.at, free: u => !blocked.has(`${u.q},${u.r}`) });
  assert.equal(plan.size, 0, 'no free footprint: nothing planned, the painter draws the one-hex art');
  // off the edge of what the painter has (no tile there) counts as not free
  const edge = board(1); edge.get(0, -1).path = ['council_3'];
  const pe = planBig(edge.tiles, { at: edge.at });
  assert.deepEqual(hexes(pe.get(edge.get(0, -1))), ['0,-1', '1,-1']);
});

test('planBig: pairs for the council and the observatory; not loaded / not shown = no entry; never two on one hex', () => {
  const B = board();
  B.get(0, 0).path = ['council_1'];
  B.get(1, 0).path = ['library_4'];   // a big art tile is never covered by another building
  const plan = planBig(B.tiles, { at: B.at, free: u => !u.path });
  assert.deepEqual(hexes(plan.get(B.get(0, 0))), ['-1,0', '0,0'], 'its right neighbour holds art: the left placement');
  assert.deepEqual(hexes(plan.get(B.get(1, 0))), ['1,0', '2,0']);
  const seen = new Map();
  for (const [t, v] of plan) { assert.ok(!seen.has(t)); seen.set(t, v); }
  // (fix-649b, verify-pr649 M8: with the default `free` an earlier building may cover a later one's own tile — that one
  //  then stays one hex; it never plans over a hex already covered)
  const D = board(); D.get(0, 0).path = ['council_1']; D.get(1, 0).path = ['library_4'];
  const pd = planBig(D.tiles, { at: D.at });
  assert.deepEqual(hexes(pd.get(D.get(0, 0))), ['0,0', '1,0']);
  assert.equal(pd.get(D.get(1, 0)).role, 'cover', 'the observatory tile is under the hall: no second building on it');
  assert.equal([...pd.values()].filter(v => v.role === 'anchor').length, 1);
  assert.equal(planBig(B.tiles, { at: B.at, ready: () => false }).size, 0, 'a sprite still on its way: the one-hex art');
  assert.equal(planBig(B.tiles, { at: B.at, shown: () => false }).size, 0, 'the art tile not in the tile view / not surveyed');
  assert.equal(planBig([], { at: B.at }).size, 0); assert.equal(planBig(B.tiles, {}).size, 0);
});

test('planBig: a host or the selection on any footprint hex fades the building (units and the ring are drawn over it)', () => {
  const B = board();
  B.get(0, 0).path = ['work_4_5'];
  assert.equal(planBig(B.tiles, { at: B.at, busy: u => u.q === 1 && u.r === -1 }).get(B.get(0, 0)).fade, true);
  assert.equal(planBig(B.tiles, { at: B.at, busy: u => u.q === 0 && u.r === 0 }).get(B.get(0, 0)).fade, true);
  assert.equal(planBig(B.tiles, { at: B.at, busy: u => u.q === 3 && u.r === 0 }).get(B.get(0, 0)).fade, false);
  assert.ok(BIG_FADE > 0 && BIG_FADE < 1);
});

test('planBig is deterministic: the same plan whatever order the tiles come in', () => {
  const B = board(5);
  B.get(0, 0).path = ['work_4_1']; B.get(1, -1).path = ['council_2']; B.get(-2, 2).path = ['library_0']; B.get(2, 1).path = ['work_4_3'];
  // (fix-649b, verify-pr649 M6: two halls want the same hex (1,-4) — the one further left in the row wins it, whatever the order)
  B.get(0, -4).path = ['council_0']; B.get(2, -4).path = ['council_4']; B.get(3, -4).camp = true;
  const key = plan => [...plan].map(([t, v]) => `${t.q},${t.r}:${v.role}:${v.role === 'anchor' ? v.sprite : v.of.sprite}`).sort().join('|');
  const free = u => !u.path && !u.camp;
  const want = key(planBig(B.tiles, { at: B.at, free }));
  let seed = 7;
  for (let k = 0; k < 20; k++) {
    const shuffled = B.tiles.slice().sort(() => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 1) - 0.5);
    assert.equal(key(planBig(shuffled, { at: B.at, free })), want);
  }
  const plan = planBig(B.tiles.slice().reverse(), { at: B.at, free });
  assert.deepEqual(hexes(plan.get(B.get(0, -4))), ['0,-4', '1,-4'], 'left in the row first: it takes its right neighbour');
  assert.equal(plan.get(B.get(2, -4)), undefined, 'the other has neither neighbour free: the one-hex art');
  // back rows before front rows: a great work in front loses the hex a hall behind it takes
  const C = board(4);
  C.get(0, 0).path = ['council_5']; C.get(-1, 0).camp = true;   // the hall's left is blocked: it needs (1,0)
  C.get(1, 1).path = ['work_4_2'];   // its first placement wants (1,0) and (2,0) behind it
  for (const tiles of [C.tiles, C.tiles.slice().reverse()]) {
    const pl = planBig(tiles, { at: C.at, free });
    assert.deepEqual(hexes(pl.get(C.get(0, 0))), ['0,0', '1,0'], 'the back row is planned first');
    assert.deepEqual(hexes(pl.get(C.get(1, 1))), ['1,1', '1,2', '2,1'], 'the front one moves to its next placement');
  }
});

test('the switch: ON by default in the demo; ?bigbld=off|0 and ?tiles=off|0 turn it off; off = the painter gets nothing', () => {
  assert.equal(bigBldOn(''), true);
  assert.equal(bigBldOn('?lang=en'), true);
  assert.equal(bigBldOn('?bigbld=on'), true);
  assert.equal(bigBldOn('?bigbld=1'), true);
  assert.equal(bigBldOn('?bigbld=off'), false);
  assert.equal(bigBldOn('?lang=en&bigbld=0'), false);
  assert.equal(bigBldOn('?tiles=off'), false, '?tiles=off overrides everything');
  assert.equal(bigBldOn('?tiles=0'), false);
  assert.equal(bigBldOn('?bigbld=on&tiles=off'), false, '?tiles=off wins over ?bigbld=on');
  assert.equal(bigBldOn('?tileart=off&tileprops=off'), true, 'another tile switch does not turn it off');
  // the starter: by default the painter gets the planner (and null again on stop); switched off it gets nothing
  const had = Object.getOwnPropertyDescriptor(globalThis, 'location'), hadBig = Object.getOwnPropertyDescriptor(globalThis, '__wyllsBigBld');
  const at = (search) => Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true, writable: true });
  try {
    for (const [search, want] of [['', true], ['?lang=en', true], ['?bigbld=off', false], ['?bigbld=0', false], ['?tiles=off', false], ['?bigbld=on&tiles=off', false]]) {
      at(search);
      const got = [];
      const stop = startBigBuildings({ set: (b) => { got.push(b); } });
      // (fix-649b F-5: no __wyllsBigBld on an ordinary page; only ?bigbldcheck=1 sets it — the next test)
      if (want) { assert.equal(got.length, 1, search); assert.equal(got[0].plan.length, 2); assert.equal(got[0].fade, BIG_FADE); assert.equal(globalThis.__wyllsBigBld, undefined, `${search}: no page hook`); }
      else { assert.equal(got.length, 0, `${search}: nothing handed over`); assert.notEqual(globalThis.__wyllsBigBld?.on, true); }
      stop();
      if (want) assert.deepEqual(got.slice(1), [null], `${search}: stop takes it back`);
      delete globalThis.__wyllsBigBld;
    }
  } finally {
    if (had) Object.defineProperty(globalThis, 'location', had); else delete globalThis.location;
    if (hadBig) Object.defineProperty(globalThis, '__wyllsBigBld', hadBig); else delete globalThis.__wyllsBigBld;
  }
  const h = createBigBuildings();
  assert.ok(Object.isFrozen(h)); assert.equal(h.plan, planBig); assert.equal(h.fade, BIG_FADE);
});

test('the painter: covered hexes draw nothing; the big sprite after the props and heroes, before the hosts; demo-only hook', () => {
  const s = src('../../permutation-server/web/frontier/map/sprites.mjs');
  assert.match(s, /export function setBigBuildings\(big\) \{\n  BIG = big \?\? null;\n/);
  assert.match(s, /\n      if \(bigAt\?\.has\(t\)\) return;\n/, 'a covered hex returns before any prop of its own');
  // (fix-lp85-fogclip: the chart's props first, then the seen land's inside the seen-land clip)
  const props = s.indexOf("if (has('props')) for (const t of tiles) if (!fence || !seenT(t)) propsOf(t);"), big = s.indexOf('if (bigAt?.size) for (const e of'), hosts = s.indexOf('// pass 2b: hosts on their tiles');
  assert.ok(props > 0 && big > props && hosts > big, 'props → big sprites → hosts (units are never under a building)');
  assert.match(s, /if \(BIG && !far && has\('props'\)\)/, 'not in the far bitmaps');
  // the hook is set by the walletless demo alone (no other page imports the setter)
  const app = src('../demo/src/page-app.mjs');
  // (default on: the demo's page asks the lazy chunk for the starter with no address test of its own — bigbld-hud.mjs reads the switch)
  assert.match(app, /^if \(globalThis\.document\) pathFxChunk\(\)\.then\(\(\{ startBigBuildings \}\) => startBigBuildings\(\{ set: setBigBuildings, FS: fstate\.FS \}\)/m);
  assert.match(src('../demo/src/bigbld-hud.mjs'), /^export const bigBldOn = \(search = globalThis\.location\?\.search \?\? ''\) => !tileSwitchOff\('bigbld', search\);$/m);
  assert.match(src('../demo/src/bigbld-hud.mjs'), /\n  if \(!bigBldOn\(\) \|\| typeof set !== 'function'\) \{\n/);
  // local worlds and devnet draw as on main: the page's own code (web/, every .mjs/.js/.html) never calls the setter and
  // never loads the planner — BIG stays null there, whatever the address says; only the demo's sources name them
  const web = new URL('../../permutation-server/web/', import.meta.url);
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? (d.name === 'art' || d.name === 'vendor' || d.name === 'node_modules' ? [] : walk(new URL(`${d.name}/`, dir))) : /\.(mjs|js|html)$/.test(d.name) ? [new URL(d.name, dir)] : []);
  const files = walk(web);
  assert.ok(files.length > 100, `${files.length} page files read`);
  for (const f of files) {
    const rel = f.pathname.slice(web.pathname.length), t = readFileSync(f, 'utf8');
    if (rel === 'frontier/map/sprites.mjs') { assert.equal(t.split('setBigBuildings').length - 1, 1, 'sprites.mjs only declares the setter'); assert.doesNotMatch(t, /bigbld(-hud)?\.mjs['"`]/); continue; }
    if (rel === 'frontier/map/bigbld.mjs') continue;
    assert.doesNotMatch(t, /setBigBuildings|bigbld(-hud)?\.mjs['"`]/, rel);   // (no call of the setter, no import of the planner or the starter; a comment may name the file)
  }
  assert.match(s, /\nlet BIG = null;\n/, 'null until the demo hands the planner over');
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /export \{ startBigBuildings \} from '\.\/bigbld-hud\.mjs';/, 'in the lazy chunk, not the first-load script');
});

test('the planner is pure: map/bigbld.mjs imports nothing (no world, rule, record or kernel)', () => {
  const b = src('../../permutation-server/web/frontier/map/bigbld.mjs');
  assert.doesNotMatch(b, /^\s*import\b/m);
  assert.doesNotMatch(b, /\bimport\(/);
});

// ------------------------------------------------------------------ fix-649b (verify-pr649 F-1, F-2, F-3, F-5)
test('recordFront: what a painter draws, relative to the sprite frame — a pan does not change it, a moved prop or another picture does', () => {
  const tree = { name: 'tree' }, rock = { name: 'rock' };
  const props = (pic, dx = 0) => (g) => { g.save(); g.transform(1, 0, 0.1, 1.1, -0.1 * 50, 50 * (1 - 1.1)); g.globalAlpha *= 0.5; g.drawImage(pic, 10 + dx, 20, 30, 40); g.restore(); g.fillStyle = 'rgba(1,2,3,0.4)'; g.beginPath(); g.ellipse(5, 6, 7, 8, 0, 0, 6.28); g.fill(); };
  const at = (e, f, z = 2) => { const base = { a: z, b: 0, c: 0, d: z, e, f }; return { base, frame: matMul(base, { a: 1, b: 0, c: 0.05, d: 1.1, e: -0.05 * 40, f: 40 * (1 - 1.1) }), x: 30, y: 40, z, h: 168 }; };
  const a = recordFront(props(tree), at(0, 0));
  assert.ok(a.sig.includes('drawImage') && a.sig.includes('ellipse') && a.sig.includes('globalAlpha=|0.5'), a.sig);
  assert.equal(a.rel.length, 6 * 4, 'a transform for each drawing call (drawImage, beginPath, ellipse, fill)');
  assert.ok(keptStill(a, recordFront(props(tree), at(123.25, -77.5)), 1e-9), 'the same picture panned: the same record');
  assert.ok(!keptStill(a, recordFront(props(rock), at(0, 0))), 'another picture');
  assert.ok(!keptStill(a, recordFront(props(tree, 1), at(0, 0))), 'a prop one world px over (2 device px)');
  assert.ok(!keptStill(a, recordFront(props(tree), at(0, 0, 3))), 'another zoom');
  // drift: the frame sheared a little more (the tilt as the view pans) moves the props against it by a fraction of a px
  const sheared = (c) => ({ ...at(0, 0), frame: matMul({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }, { a: 1, b: 0, c, d: 1.1, e: -c * 40, f: 40 * (1 - 1.1) }) });
  const near = recordFront(props(tree), sheared(0.0505)), far = recordFront(props(tree), sheared(0.06));
  assert.ok(keptStill(a, near) && !keptStill(a, near, 0), `a drift under ${BIG_DRIFT} px is kept while moving, not when still`);
  assert.ok(!keptStill(a, far), 'a larger drift is composed again');
  // the state a painter reads back is kept (save/restore), and a gradient is written down by what made it
  const seen = [];
  recordFront((g) => { g.globalAlpha = 0.25; g.save(); g.globalAlpha *= 0.5; seen.push(g.globalAlpha); g.restore(); seen.push(g.globalAlpha); seen.push(typeof g.transform, g.imageSmoothingEnabled); }, {});
  assert.deepEqual(seen, [0.125, 0.25, 'function', true]);
  // where a restore falls changes what is drawn (the second picture at full or half strength)
  const pic = { name: 'p' };
  assert.notEqual(recordFront((g) => { g.save(); g.globalAlpha = 0.5; g.drawImage(pic, 0, 0); g.restore(); g.drawImage(pic, 9, 0); }, {}).sig,
    recordFront((g) => { g.save(); g.globalAlpha = 0.5; g.drawImage(pic, 0, 0); g.drawImage(pic, 9, 0); g.restore(); }, {}).sig);
  const grad = (stop) => recordFront((g) => { const gr = g.createLinearGradient(0, 0, 0, 10); gr.addColorStop(0, '#fff'); gr.addColorStop(1, stop); g.fillStyle = gr; g.fill(); }, {}).sig;
  assert.notEqual(grad('#000'), grad('#111'));
  // the matrices: A·A⁻¹ = I
  const M = { a: 2, b: 0.3, c: -0.4, d: 1.5, e: 7, f: -3 }, I = matMul(M, matInv(M));
  for (const [k, v] of Object.entries({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })) assert.ok(Math.abs(I[k] - v) < 1e-12, k);
  assert.equal(keptStill(null, a), false); assert.equal(keptStill(a, { ...a, rel: a.rel.slice(1) }), false);
});

// the real painter (map/sprites.mjs SpriteArt.paint) on a canvas that writes down what is drawn
class Scratch {
  constructor(w, h) { this.width = w; this.height = h; this.log = []; Scratch.made.push(this); }
  getContext() {
    const c = this, grad = { addColorStop() {} };
    return (c.ctx ??= new Proxy({ canvas: c, createLinearGradient: () => grad, createRadialGradient: () => grad, getTransform: () => null, measureText: () => ({ width: 10 }) }, {
      get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage') c.log.push(a[0]?.name ?? (a[0] instanceof Scratch ? 'kept' : '?')); }),
      set: (o, k, v) => { if (k === 'globalCompositeOperation') c.log.push(v); return true; },
    }));
  }
}
Scratch.made = [];
async function bigPainter() {
  const { SpriteArt, setBigBuildings } = await import('../../permutation-server/web/frontier/map/sprites.mjs');
  const NAMES = ['Grassland', 'Forest', 'Mountain', 'Hills', 'Plains', 'Water'];
  const entry = { p: 2, q: 0, terrain: Array(PROVINCE_TILES).fill(0), sites: [], names: NAMES, rec: null, fog: 'clear', prov: null };
  let loads = 0, ticks = 0, last = null;
  const art = new SpriteArt({ onLoad: () => { loads++; }, onTick: () => { ticks++; } });
  const pics = new Map();
  art.image = (set, size, name) => { const k = `${set}/${name}`; if (!pics.has(k)) pics.set(k, { set, name }); return pics.get(k); };
  const view = { a: 1, d: 1, e: 0, f: 0, tilt: 0 };
  const paint = () => {
    const drawn = [];
    const g = new Proxy({ getTransform: () => ({ a: view.a, b: 0, c: 0, d: view.d, e: view.e, f: view.f }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }) }, {
      get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'drawImage') drawn.push(a[0] instanceof Scratch ? 'kept' : `${a[0]?.set}/${a[0]?.name}`); }), set: () => true,
    });
    // (`tilt`: a board seen at an angle — what stands is sheared by where it is on the screen, as map/tilt.mjs standAt)
    const up = view.tilt ? (x, y) => ({ sh: -((x * view.a + view.e) - 400) * view.tilt, vs: 1.1 }) : null;
    art.paint(g, [entry], { zoom: view.a, sea: true, part: 'props', up });
    return drawn;
  };
  const hook = (on = true) => setBigBuildings(on ? { ...createBigBuildings(), plan: (tiles, o) => (last = planBig(tiles, o)) } : null);
  const anchor = () => [...(last ?? new Map()).values()].find(e => e.role === 'anchor') ?? null;
  return { art, paint, hook, anchor, view, loads: () => loads, ticks: () => ticks, setBigBuildings };
}
const withScratch = async (fn) => {
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Scratch;
  try { await fn(); } finally { setPathLayer('bigbld-test', []); (await import('../../permutation-server/web/frontier/map/sprites.mjs')).setBigBuildings(null); if (had === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = had; }
};
// a tile of province (2, 0) whose ring of six and the ring beyond are all in the province
const inner = (art) => {
  const T = art.modelNow.tiles, by = new Map(T.map(t => [`${t.q},${t.r}`, t]));
  return T.find(t => [[-2, 0], [-1, 0], [1, 0], [2, 0], [3, 0], [0, -1], [1, -1], [0, 1], [-1, 1], [2, -1], [2, 1], [1, 1], [-1, -1], [0, 2]].every(([a, b]) => by.get(`${t.q + a},${t.r + b}`))) ?? null;
};

test('the painter (F-2: M10, M11): a hex in the ring of the viewer\'s own village or not surveyed is never covered — the next placement or the one-hex art', async () => withScratch(async () => {
  const P = await bigPainter();
  P.paint();
  const t = inner(P.art), at = (dq, dr) => P.art.modelNow.byHex.get(`${t.q + dq},${t.r + dr}`);
  setPathLayer('bigbld-test', [{ p: t.p, q: t.pq, tile: t.idx, id: 'council_1' }]);
  P.hook();
  P.paint();
  const key = e => e.foot.map(u => `${u.q - t.q},${u.r - t.r}`).sort();
  assert.deepEqual(key(P.anchor()), ['0,0', '1,0'], 'free land: the hall takes its right neighbour');
  // the right neighbour next to the viewer's own village (the model's hero) → the left placement (M10)
  at(2, 0).hero = true;
  P.paint();
  assert.deepEqual(key(P.anchor()), ['-1,0', '0,0'], 'right neighbour in the village\'s ring: the left neighbour');
  at(2, 0).hero = false;
  // the right neighbour surveyed but out of sight is still land: covered; not surveyed (below L2) → not covered (M11)
  at(1, 0).lv = 1;
  P.paint();
  assert.deepEqual(key(P.anchor()), ['-1,0', '0,0'], 'right neighbour not surveyed: the left neighbour');
  at(-1, 0).lv = 1;
  P.paint();
  assert.equal(P.anchor(), null, 'neither neighbour surveyed: the one-hex art');
  assert.ok(P.paint().includes('paths/council_1'), 'and the one-hex art is what is drawn');
}));

test('the painter (F-1): the cut-out is composed once and kept — again only when the zoom or what the front tiles draw changes', async () => withScratch(async () => {
  const P = await bigPainter();
  P.paint();
  const t = inner(P.art);
  setPathLayer('bigbld-test', [{ p: t.p, q: t.pq, tile: t.idx, id: 'library_2' }]);
  P.hook();
  P.paint();   // (the layer re-reads the model)
  assert.ok(P.anchor(), 'planned');
  // a camp on a tile in front of the observatory: something to cut out
  P.art.modelNow.byHex.get(`${t.q},${t.r + 1}`).camp = true;
  const kept = [...P.art.bigCache.values()][0]?.cv;
  assert.ok(kept instanceof Scratch, 'the kept picture');
  kept.log.length = 0;
  const made0 = P.art.bigMade ?? 0;
  const d1 = P.paint();
  assert.equal((P.art.bigMade ?? 0) - made0, 1, 'composed once for the new front');
  assert.ok(d1.includes('kept') && !d1.includes('bigbld/big_library_2'), 'the kept picture is drawn, not the sprite');
  assert.deepEqual(kept.log.slice(0, 3), ['source-over', 'big_library_2', 'destination-out'], 'the sprite, then the front props cut out of it');
  assert.ok(kept.log.includes('barbarian_1'), 'the camp in front is cut out');
  for (let k = 0; k < 5; k++) { P.view.e += 37.5; P.view.f -= 11; P.paint(); }
  assert.equal((P.art.bigMade ?? 0) - made0, 1, 'five panned frames: nothing composed again');
  P.view.a = P.view.d = 1.5; P.paint();
  assert.equal((P.art.bigMade ?? 0) - made0, 2, 'another zoom: composed again');
  P.art.modelNow.byHex.get(`${t.q},${t.r + 1}`).camp = false; P.paint();
  assert.equal((P.art.bigMade ?? 0) - made0, 3, 'what stands in front changed: composed again');
  P.paint();
  assert.equal((P.art.bigMade ?? 0) - made0, 3);
}));

test('the painter (F-1) on a tilted board: kept while a pan drifts the front by under a pixel, exact again when the view rests', async () => withScratch(async () => {
  const P = await bigPainter();
  P.view.tilt = 5.4e-4;   // (map/tilt.mjs at 26°, perspective 900: sin / (P·cos) per screen px)
  P.view.a = P.view.d = 2;
  P.paint();
  const t = inner(P.art);
  setPathLayer('bigbld-test', [{ p: t.p, q: t.pq, tile: t.idx, id: 'library_2' }]);
  P.hook();
  P.paint();
  P.art.modelNow.byHex.get(`${t.q},${t.r + 1}`).camp = true;
  P.paint(); P.paint();   // (composed for the camp; the view rests: exact)
  await new Promise(r => setTimeout(r, 0));
  const made0 = P.art.bigMade, ticks0 = P.ticks();
  P.view.e += 1; P.paint();
  assert.equal(P.art.bigMade, made0, 'a pan of 1 px: the kept picture');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(P.ticks(), ticks0 + 1, 'kept with drift: one more frame is asked for');
  P.paint();
  assert.equal(P.art.bigMade, made0 + 1, 'the view rests: composed again, exact');
  P.paint(); P.paint();
  assert.equal(P.art.bigMade, made0 + 1, 'and kept while it rests');
  P.view.e += 400; P.paint();
  assert.equal(P.art.bigMade, made0 + 2, 'a long pan: composed again at once');
}));

test('the painter (F-3): handing the hook over re-reads no model and repaints only where a big sprite is or may be', async () => withScratch(async () => {
  const P = await bigPainter();
  P.paint();
  const sig = P.art.modelSig, l0 = P.loads();
  P.hook();
  assert.equal(P.art.modelSig, sig, 'the model is kept');
  assert.equal(P.loads(), l0, 'no headline building on this map: no repaint');
  P.paint();
  assert.equal(P.art.bigDrawn, false);
  P.hook(false);
  assert.equal(P.loads(), l0, 'taken back with nothing drawn big: no repaint');
  const t = inner(P.art);
  setPathLayer('bigbld-test', [{ p: t.p, q: t.pq, tile: t.idx, id: 'council_3' }]);
  P.paint();
  // (its art on land not surveyed — the chart: it is never drawn big there, so no repaint either)
  P.art.lastModel.byHex.get(`${t.q},${t.r}`).lv = 1;
  P.hook();
  assert.equal(P.loads(), l0, 'a headline building only on the chart: no repaint');
  P.hook(false);
  P.art.lastModel.byHex.get(`${t.q},${t.r}`).lv = 3;
  P.hook();
  assert.equal(P.loads(), l0 + 1, 'a headline building on surveyed land: one repaint');
  P.paint();
  assert.equal(P.art.bigDrawn, true);
  P.hook(false);
  assert.equal(P.loads(), l0 + 2, 'taken back after one was drawn big: one repaint');
}));

test('F-5: __wyllsBigBld exists only with ?bigbldcheck=1', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'location'), hadBig = Object.getOwnPropertyDescriptor(globalThis, '__wyllsBigBld');
  const at = (search) => Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true, writable: true });
  try {
    for (const [search, want] of [['', undefined], ['?lang=ja', undefined], ['?bigbldcheck=1', true], ['?bigbld=off&bigbldcheck=1', false], ['?bigbld=off', undefined]]) {
      delete globalThis.__wyllsBigBld;
      at(search);
      const stop = startBigBuildings({ set: () => {} });
      assert.equal(globalThis.__wyllsBigBld?.on, want, search);
      if (want !== undefined) assert.equal(typeof globalThis.__wyllsBigBld.stage, 'function', `${search}: staging`);
      stop();
      if (want === undefined) assert.equal(globalThis.__wyllsBigBld, undefined, `${search}: none after stop either`);
    }
  } finally {
    if (had) Object.defineProperty(globalThis, 'location', had); else delete globalThis.location;
    if (hadBig) Object.defineProperty(globalThis, '__wyllsBigBld', hadBig); else delete globalThis.__wyllsBigBld;
  }
});
