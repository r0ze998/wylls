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
import { BIG_ART, BIG_CELLS, BIG_SHAPES, BIG_FADE, planBig, createBigBuildings } from '../../permutation-server/web/frontier/map/bigbld.mjs';
import { PATH_ART } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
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
  const key = plan => [...plan].map(([t, v]) => `${t.q},${t.r}:${v.role}:${v.role === 'anchor' ? v.sprite : v.of.sprite}`).sort().join('|');
  const free = u => !u.path;
  const want = key(planBig(B.tiles, { at: B.at, free }));
  let seed = 7;
  for (let k = 0; k < 20; k++) {
    const shuffled = B.tiles.slice().sort(() => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 1) - 0.5);
    assert.equal(key(planBig(shuffled, { at: B.at, free })), want);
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
      if (want) { assert.equal(got.length, 1, search); assert.equal(got[0].plan.length, 2); assert.equal(got[0].fade, BIG_FADE); assert.equal(globalThis.__wyllsBigBld.on, true); }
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
  assert.match(s, /export function setBigBuildings\(big\) \{ BIG = big \?\? null;/);
  assert.match(s, /\n      if \(bigAt\?\.has\(t\)\) return;\n/, 'a covered hex returns before any prop of its own');
  const props = s.indexOf("if (has('props')) { for (const t of tiles) propsOf(t);"), big = s.indexOf('if (bigAt?.size) for (const e of'), hosts = s.indexOf('// pass 2b: hosts on their tiles');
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
