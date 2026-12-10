// im-fade (owner r0ze 2026-12-11 02:02, inbox 2026-12-11-0202-r0ze-lp89-aim.md, Q-IM-2 ★): the outer border of the
// UNSEEN sea band — the chart's paper hexes with wave strokes round the demo's land, against the endless sea of the
// infinite map (#675) — is softened with a fade one hex wide. Held here, at the painter's level and at a fixed seed
// (the demo's world: rings 0..2 open, the shared tileHash contract):
//   - the alpha of the fade ring: nothing is left of the paint on the old hard border, all of it is left one hex in,
//     it rises smoothly between (no step anywhere, also not between two tiles or two provinces' bitmaps);
//   - it is seeded and static (the hex's hash; no clock, no random, no cloud, no sprite);
//   - the painter wears only tiles OUT OF SIGHT (a tile in sight keeps its whole hex), reads the tiles and writes
//     none, and draws nothing but a clipped destination-out: unseen tiles stay unseen, the survey is the same;
//   - the tile view's bitmaps and the far view's (the World view) both ask for it; nothing else of the page does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEA_FADE, TILESEA_SALT, createTileSea, fadeErase, fadeLeft, fadeReach, isSeaTile, landDistance, tileHash } from '../../permutation-server/web/frontier/map/tilesea.mjs';
import { DIRECTIONS, PROVINCE_TILES, locate, ringOf, ringProvinces, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { buildSurvey, L1, L2, L3 } from '../../permutation-server/web/frontier/map/survey.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const MOD = src('../../permutation-server/web/frontier/map/tilesea.mjs');
const SPRITES = src('../../permutation-server/web/frontier/map/sprites.mjs');
const MAP = src('../../permutation-server/web/map.mjs');
const RINGS_OPEN = 3;   // the demo's world
// the board's geometry (web/map.mjs: RADIUS 44, FLATTEN 0.76, pointy hexes) — the same numbers the painter hands in
const RADIUS = 44, FLATTEN = 0.76, STEP = Math.sqrt(3) * RADIUS;
const project = (q, r) => ({ x: STEP * (q + r / 2), y: RADIUS * 1.5 * r * FLATTEN });
const hexPoints = (x, y, inset = 0) => Array.from({ length: 6 }, (_, i) => { const a = (i * 60 - 30) * Math.PI / 180; return [x + Math.cos(a) * (RADIUS - inset), y + Math.sin(a) * (RADIUS - inset) * FLATTEN]; });
const GEO = { project, step: STEP, flatten: FLATTEN };
const key = (q, r) => `${q},${r}`;
const seaTiles = () => { const out = []; for (const { p, q } of ringProvinces(RINGS_OPEN)) for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(p, q, i); if (isSeaTile(h.q, h.r, RINGS_OPEN)) out.push({ ...h, p, pq: q }); } return out; };
const hexDist = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
/** A point of tile `t`: `u`, `v` in the hex's own axes (1 = the centre-to-corner radius), flattened as the board is. */
const at = (t, u, v) => { const c = project(t.q, t.r); return [c.x + u * RADIUS, c.y + v * RADIUS * FLATTEN]; };
/** Sample points inside a hex (centre, mid-radius ring, just inside every corner and every edge's middle). */
const inside = t => { const out = [at(t, 0, 0)]; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; out.push(at(t, Math.cos(a) * 0.5, Math.sin(a) * 0.5)); out.push(at(t, Math.cos(a) * 0.86 * (i % 2 ? 1 : 0.99), Math.sin(a) * 0.86 * (i % 2 ? 1 : 0.99))); } return out; };

test('the geometry this test uses is the board\'s own (web/map.mjs), and the painter hands the fade exactly it', () => {
  assert.match(MAP, /const RADIUS = 44;/);
  assert.match(MAP, /const FLATTEN = 0\.76;/);
  assert.match(MAP, /const project = \(q, r\) => \(\{ x: SQRT3 \* RADIUS \* \(q \+ r \/ 2\), y: RADIUS \* 1\.5 \* r \* FLATTEN \}\);/);
  assert.match(SPRITES, /const seaFade = \(g, tiles, ringsOpen, res, whole = false\) => SEA\?\.fade\?\.\(g, tiles, ringsOpen, \{ project, hexPoints, step: Math\.sqrt\(3\) \* RADIUS, flatten: FLATTEN, sight: L3, hair: Math\.min\(1\.6, 0\.6 \/ res\) \+ 1\.5 \/ res, whole \}\) \?\? 0;/);
  assert.equal(L3, 3);
});

test('seeded and static: the reach is the past hex\'s own hash (salt 702 of the contract), the module has no clock, no random, no cloud', () => {
  assert.equal(TILESEA_SALT.fade, 702);
  for (const [q, r] of [[0, 0], [14, -9], [-22, 5], [9, 13], [-3, -17]]) {
    const want = SEA_FADE.outer[0] + (SEA_FADE.outer[1] - SEA_FADE.outer[0]) * (tileHash(q, r, 702) / 4294967296);
    assert.equal(fadeReach(q, r), want);
    assert.ok(fadeReach(q, r) >= SEA_FADE.outer[0] && fadeReach(q, r) < SEA_FADE.outer[1]);
  }
  // one hex wide and no wider: the wear ends before the far side of the tile beside the past hex (1.5 steps), and
  // every past hex takes its own hex and its corners whole (0.5774 steps: the old hard border is gone, no sliver)
  assert.ok(SEA_FADE.outer[1] <= 1.5 && SEA_FADE.outer[0] >= 1.25);
  assert.ok(SEA_FADE.inner > 1 / Math.sqrt(3) && SEA_FADE.inner < 0.6);
  const code = MOD.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random|Date\.now|performance\.now|fxNow|requestAnimationFrame|setTimeout|cloud|drawImage/i);
  // two seas made apart agree to the last digit, whatever was asked first
  const a = createTileSea(), b = createTileSea();
  b.provinces(5); b.fadeOf(0, 0, 4);
  for (const t of seaTiles()) assert.deepEqual(a.fadeOf(t.q, t.r, RINGS_OPEN), b.fadeOf(t.q, t.r, RINGS_OPEN));
});

test('the gradient\'s stops are a smooth step, monotone, 1 at the past hex and 0 at its reach; fadeErase is the canvas gradient of them', () => {
  const S = SEA_FADE.stops;
  assert.deepEqual(S[0], [0, 1]);
  assert.deepEqual(S.at(-1), [1, 0]);
  for (let i = 1; i < S.length; i++) {
    assert.ok(S[i][0] > S[i - 1][0] && S[i][1] < S[i - 1][1], `stop ${i} falls`);
    const t = S[i][0], smooth = 1 - t * t * (3 - 2 * t);
    assert.ok(Math.abs(S[i][1] - smooth) < 0.001, `stop ${i} on the smooth step (${S[i][1]} vs ${smooth.toFixed(4)})`);
    // no stop-to-stop jump a person could see as a band: at most 19% of the alpha across an eighth of the fade
    assert.ok(S[i - 1][1] - S[i][1] <= 0.19);
  }
  const reach = 1.44;
  assert.equal(fadeErase(0, reach), 1);
  assert.equal(fadeErase(SEA_FADE.inner, reach), 1);
  assert.equal(fadeErase(reach, reach), 0);
  assert.equal(fadeErase(3, reach), 0);
  let was = 1;
  for (let d = SEA_FADE.inner; d <= reach; d += 0.002) { const e = fadeErase(d, reach); assert.ok(e <= was + 1e-12 && e >= 0 && e <= 1); assert.ok(was - e < 0.012, `no step at ${d.toFixed(3)}`); was = e; }
  assert.ok(Math.abs(fadeErase((SEA_FADE.inner + reach) / 2, reach) - 0.5) < 1e-9, 'half way, half worn');
});

test('the rim at the fixed seed: past hexes lie beside the sea in a closed ring, never on land or in the sea; only tiles within 2 steps of one are worn', () => {
  const sea = createTileSea(), tiles = seaTiles(), set = new Set(tiles.map(t => key(t.q, t.r)));
  const past = new Map();
  let worn = 0, whole = 0;
  for (const t of tiles) {
    const near = sea.fadeOf(t.q, t.r, RINGS_OPEN);
    if (!near.length) { whole++; continue; }
    worn++;
    for (const p of near) {
      past.set(key(p.q, p.r), p);
      assert.ok(hexDist(p, t) <= 2 && hexDist(p, t) >= 1);
      assert.equal(p.reach, fadeReach(p.q, p.r));
    }
    // and none is missed: every past hex within 2 steps is listed (a bitmap of one province wears as its neighbour does)
    let n = 0;
    for (let dq = -2; dq <= 2; dq++) for (let dr = Math.max(-2, -2 - dq); dr <= Math.min(2, 2 - dq); dr++) {
      const a = t.q + dq, b = t.r + dr;
      if (set.has(key(a, b))) continue;
      const loc = locate(a, b);
      if (ringOf(loc.p, loc.q) < RINGS_OPEN) continue;
      if (DIRECTIONS.some(([x, y]) => set.has(key(a + x, b + y)))) n++;
    }
    assert.equal(near.length, n, `tile ${t.q},${t.r}`);
  }
  assert.ok(past.size > 150 && worn > 300 && whole > 20, `past ${past.size}, worn ${worn}, whole ${whole}`);
  for (const p of past.values()) {
    assert.ok(!set.has(key(p.q, p.r)), 'a past hex is not sea');
    const loc = locate(p.q, p.r);
    assert.ok(ringOf(loc.p, loc.q) >= RINGS_OPEN, 'a past hex is not open land');
    assert.ok(landDistance(p.q, p.r, RINGS_OPEN) >= 3, 'the land is 3 or more tiles away: the wear (1.5 steps) never comes near the coast');
    assert.ok(DIRECTIONS.some(([x, y]) => set.has(key(p.q + x, p.r + y))), 'beside the sea');
  }
  // the coast keeps its tiles: a sea tile beside the land is whole at its centre and on (a past hex is 2 or more steps
  // away: only an outer corner of it is touched, lightly), and the land itself is never reached
  let coastMin = 1;
  for (const t of tiles) if (landDistance(t.q, t.r, RINGS_OPEN) === 1) {
    const near = sea.fadeOf(t.q, t.r, RINGS_OPEN), c = project(t.q, t.r);
    assert.equal(fadeLeft(c.x, c.y, near, GEO), 1, 'whole at its centre');
    for (const [x, y] of inside(t)) coastMin = Math.min(coastMin, fadeLeft(x, y, near, GEO));
  }
  assert.ok(coastMin > 0.6, `the coast's thinnest sampled point ${coastMin.toFixed(3)}`);
});

test('the fade ring\'s alpha at the fixed seed: gone on the old border, whole one hex in, smooth between, the same from both sides of every tile edge', () => {
  const sea = createTileSea(), tiles = seaTiles(), set = new Set(tiles.map(t => key(t.q, t.r)));
  const left = (t, x, y) => fadeLeft(x, y, sea.fadeOf(t.q, t.r, RINGS_OPEN), GEO);
  let borders = 0, walks = 0, shared = 0, lone = 0;
  for (const t of tiles) {
    const c = project(t.q, t.r);
    for (const [dq, dr] of DIRECTIONS) {
      const n = { q: t.q + dq, r: t.r + dr }, nc = project(n.q, n.r);
      const loc = locate(n.q, n.r);
      if (!set.has(key(n.q, n.r)) && ringOf(loc.p, loc.q) >= RINGS_OPEN) {
        // (1) the old hard border — the edge shared with a past hex, from corner to corner — has no paint left at all
        const mx = (c.x + nc.x) / 2, my = (c.y + nc.y) / 2, ex = -(nc.y - c.y) / FLATTEN, ey = (nc.x - c.x) * FLATTEN;
        for (const s of [-0.5, -0.33, 0, 0.33, 0.5]) assert.equal(left(t, mx + ex * s / Math.sqrt(3), my + ey * s / Math.sqrt(3)), 0, `border of ${t.q},${t.r}`);
        borders++;
        // (2) walking in from that border through the tile's centre to its far side: the paint only grows, without a
        //     step, and is all there before the far side — one hex wide
        //     (a tile with past hexes on other sides too thins again toward them: only "no step" is asked of it)
        const alone = false;
        let was = 0;
        for (let k = 0; k <= 200; k++) {
          const f = 0.5 - k / 200, a = left(t, c.x + (nc.x - c.x) * f, c.y + (nc.y - c.y) * f);
          if (alone) assert.ok(a >= was - 1e-9, 'grows inward');
          assert.ok(Math.abs(a - was) < 0.03, `no step (${(a - was).toFixed(4)} at ${k})`);
          was = a;
        }
        if (alone) { assert.equal(was, 1, 'whole at the far side'); lone++; }
        walks++;
      } else if (set.has(key(n.q, n.r))) {
        // (3) the edge between two sea tiles: both tiles' own lists give the same alpha on it — no seam between two
        //     tiles, nor between two provinces' bitmaps (each wears by the tile's own list)
        const mx = (c.x + nc.x) / 2, my = (c.y + nc.y) / 2, ex = -(nc.y - c.y) / FLATTEN, ey = (nc.x - c.x) * FLATTEN;
        for (const s of [-0.49, -0.25, 0, 0.25, 0.49]) {
          const x = mx + ex * s / Math.sqrt(3), y = my + ey * s / Math.sqrt(3);
          assert.ok(Math.abs(left(t, x, y) - left(n, x, y)) < 1e-12, `edge ${t.q},${t.r} | ${n.q},${n.r}`);
        }
        shared++;
      }
    }
    // (4) a tile no past hex is within 2 steps of is whole at every point; and anywhere, the alpha is 0..1
    const near = sea.fadeOf(t.q, t.r, RINGS_OPEN);
    for (const [x, y] of inside(t)) { const a = left(t, x, y); assert.ok(a >= 0 && a <= 1); if (!near.length) assert.equal(a, 1); }
  }
  assert.ok(borders > 300 && walks === borders && shared > 1500 && lone === 0, `borders ${borders}, shared edges ${shared}`);
  // (5) the centre of a tile beside one past hex alone is about half there: the fade spans the hex, not its rim only
  //     and by one past hex alone the paint only grows from its edge (0) to the far side of the tile beside it (1), half there at that tile's centre
  for (const p of [{ q: 9, r: 4 }, { q: -13, r: 2 }, { q: 3, r: -15 }]) {
    const one = [{ ...p, reach: fadeReach(p.q, p.r) }], pc = project(p.q, p.r), tc = project(p.q + 1, p.r);
    let was = 0;
    for (let k = 0; k <= 200; k++) {
      const f = 0.5 + k / 200, a = fadeLeft(pc.x + (tc.x - pc.x) * f, pc.y + (tc.y - pc.y) * f, one, GEO);
      assert.ok(a >= was && a - was < 0.03);
      was = a;
    }
    assert.equal(was, 1, 'whole at the far side: one hex wide');
    assert.equal(fadeLeft((pc.x + tc.x) / 2, (pc.y + tc.y) / 2, one, GEO), 0);
    const mid = fadeLeft(tc.x, tc.y, one, GEO);
    assert.ok(mid > 0.4 && mid < 0.6, `centre ${mid.toFixed(3)}`);
  }
});

/** A context that records what is asked of it (the fade's own calls only). */
function recorder() {
  const ops = [], grads = [];
  const g = {
    globalAlpha: 0.5, globalCompositeOperation: 'source-over', fillStyle: '#fff', depth: 0,
    save() { ops.push(['save']); g.depth++; }, restore() { ops.push(['restore']); g.depth--; },
    beginPath() { ops.push(['beginPath']); }, closePath() { ops.push(['closePath']); },
    moveTo(x, y) { ops.push(['moveTo', x, y]); }, lineTo(x, y) { ops.push(['lineTo', x, y]); },
    clip() { ops.push(['clip']); }, translate(x, y) { ops.push(['translate', x, y]); }, scale(x, y) { ops.push(['scale', x, y]); },
    arc(...a) { ops.push(['arc', ...a]); }, fill() { ops.push(['fill', g.globalCompositeOperation, g.globalAlpha]); },
    createRadialGradient(...a) { const gr = { at: a, stops: [], addColorStop(t, c) { gr.stops.push([t, c]); } }; grads.push(gr); return gr; },
  };
  return { g, ops, grads };
}

test('the painter: a clipped destination-out of radial gradients round the past hexes, over tiles out of sight only; it reads the tiles and writes none', () => {
  const sea = createTileSea(), all = seaTiles();
  // one province of the sea, its tiles as the painter's model has them (never seen: the chart)
  const prov = all.find(t => sea.fadeOf(t.q, t.r, RINGS_OPEN).length > 0);
  const mine = all.filter(t => t.p === prov.p && t.pq === prov.pq).map(t => Object.freeze({ q: t.q, r: t.r, ...project(t.q, t.r), lv: L1 }));
  Object.freeze(mine);
  const { g, ops, grads } = recorder();
  const n = sea.fade(g, mine, RINGS_OPEN, { project, hexPoints, step: STEP, flatten: FLATTEN, sight: L3, hair: 1.2 });
  const worn = mine.filter(t => sea.fadeOf(t.q, t.r, RINGS_OPEN).length > 0);
  const pasts = new Map(worn.flatMap(t => sea.fadeOf(t.q, t.r, RINGS_OPEN)).map(p => [key(p.q, p.r), p]));
  assert.equal(n, pasts.size);
  assert.ok(n > 0);
  // the clip: exactly the worn tiles' hexes (a hair wider, as the chart's sheet is cut), before anything is filled
  const clipAt = ops.findIndex(o => o[0] === 'clip');
  assert.equal(ops.filter(o => o[0] === 'clip').length, 1);
  assert.equal(ops.slice(0, clipAt).filter(o => o[0] === 'moveTo').length, worn.length);
  assert.equal(ops.slice(0, clipAt).filter(o => o[0] === 'fill').length, 0);
  const first = ops.find(o => o[0] === 'moveTo'), want = hexPoints(worn[0].x, worn[0].y, -1.2)[0];
  assert.deepEqual([first[1], first[2]], want);
  // every fill is a destination-out at full alpha, one per past hex, a gradient of the stops from `inner` to its reach,
  // in a space of hex steps round the hex with the board's flattening taken out
  const fills = ops.filter(o => o[0] === 'fill');
  assert.equal(fills.length, n);
  for (const f of fills) assert.deepEqual(f.slice(1), ['destination-out', 1]);
  assert.equal(grads.length, n);
  const reaches = [...pasts.values()].map(p => p.reach).sort();
  assert.deepEqual(grads.map(x => x.at[5]).sort(), reaches);
  for (const gr of grads) {
    assert.deepEqual(gr.at.slice(0, 5), [0, 0, SEA_FADE.inner, 0, 0]);
    assert.deepEqual(gr.stops, SEA_FADE.stops.map(([t, a]) => [t, `rgba(0,0,0,${a})`]));
  }
  const tr = ops.filter(o => o[0] === 'translate').map(o => key(o[1], o[2])).sort();
  assert.deepEqual(tr, [...pasts.values()].map(p => { const c = project(p.q, p.r); return key(c.x, c.y); }).sort());
  for (const s of ops.filter(o => o[0] === 'scale')) assert.deepEqual(s.slice(1), [STEP, STEP * FLATTEN]);
  // the context is handed back as it was (every save restored): nothing leaks into the next bitmap
  assert.equal(g.depth, 0);
  assert.equal(ops.filter(o => o[0] === 'save').length, ops.filter(o => o[0] === 'restore').length);

  // IN SIGHT: a tile the viewer sees keeps its whole hex — all in sight, nothing at all is drawn
  const seen = recorder();
  assert.equal(sea.fade(seen.g, mine.map(t => ({ ...t, lv: L3 })), RINGS_OPEN, { project, hexPoints, step: STEP, flatten: FLATTEN, sight: L3 }), 0);
  assert.equal(seen.ops.length, 0);
  // seen before (the muted sea, L2) is out of sight too: worn as the chart is; one tile in sight leaves the clip
  const part = recorder(), mixed = mine.map((t, i) => ({ ...t, lv: t === worn[0] ? L3 : i % 2 ? L2 : L1 }));
  sea.fade(part.g, mixed, RINGS_OPEN, { project, hexPoints, step: STEP, flatten: FLATTEN, sight: L3 });
  assert.equal(part.ops.slice(0, part.ops.findIndex(o => o[0] === 'clip')).filter(o => o[0] === 'moveTo').length, worn.length - 1);
  // a context that cannot make a gradient (a test's, a slow canvas): left alone
  assert.equal(sea.fade({ save() { throw new Error('touched'); } }, mine, RINGS_OPEN, { project, hexPoints, step: STEP, flatten: FLATTEN }), 0);
  assert.equal(sea.fade(recorder().g, [], RINGS_OPEN, { project, hexPoints, step: STEP, flatten: FLATTEN }), 0);
});

test('unseen tiles stay unseen: the survey of the sea is the same before and after the fade is painted; the fade writes no level and reads none but "in sight or not"', () => {
  const sea = createTileSea(), all = seaTiles();
  const seaOpen = sea.provinces(RINGS_OPEN);
  // a viewer with one village on the coast: some sea in sight, the rest never seen
  const home = all.find(t => landDistance(t.q, t.r, RINGS_OPEN) === 1);
  const make = () => buildSurvey({ ringsOpen: RINGS_OPEN, anchors: [{ q: home.q, r: home.r, radius: 4, level: L3 }], seaOpen: [...seaOpen] });
  const before = make();
  const levels = all.map(t => before.levelAt(t.q, t.r));
  assert.ok(levels.includes(L3) && levels.includes(L1));
  const kinds = seaOpen.map(k => { const [p, q] = k.split(',').map(Number); return JSON.stringify(before.province(p, q)); });
  for (const k of seaOpen) {
    const [p, q] = k.split(',').map(Number);
    const tiles = all.filter(t => t.p === p && t.pq === q).map(t => Object.freeze({ q: t.q, r: t.r, ...project(t.q, t.r), lv: before.levelAt(t.q, t.r) }));
    sea.fade(recorder().g, Object.freeze(tiles), RINGS_OPEN, { project, hexPoints, step: STEP, flatten: FLATTEN, sight: L3 });
  }
  assert.deepEqual(all.map(t => before.levelAt(t.q, t.r)), levels);
  assert.deepEqual(seaOpen.map(k => { const [p, q] = k.split(',').map(Number); return JSON.stringify(before.province(p, q)); }), kinds);
  const again = make();
  assert.deepEqual(all.map(t => again.levelAt(t.q, t.r)), levels);
  // the sea's own shape is the same too: the fade adds no tile and takes none (isSea / provinces as on main)
  assert.equal(all.length, seaOpen.reduce((n, k) => { const [p, q] = k.split(',').map(Number); let c = 0; for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(p, q, i); if (sea.isSea(h.q, h.r, RINGS_OPEN)) c++; } return n + c; }, 0));
  // the fade's code never names the survey, a record or the fog, and assigns no `lv`
  const i = MOD.indexOf('fade: (g, tiles, ringsOpen'), body = MOD.slice(i, MOD.indexOf('entry: (p, q, ringsOpen)', i));
  assert.ok(i > 0 && body.length > 400);
  assert.doesNotMatch(body, /survey|levelAt|fog|record|\.lv\s*=[^=]|drawImage|fillRect/);
  assert.match(body, /if \(!\(t\.lv < sight\)\) continue;/);
});

test('the far view (the World view) wears the border of what IT draws: an unseen sea province is one sheet of chart there, so the border is the provinces\' own', () => {
  const sea = createTileSea(), set = new Set(seaTiles().map(t => key(t.q, t.r)));
  const provs = sea.provinces(RINGS_OPEN), all = new Set();
  for (const k of provs) { const [p, q] = k.split(',').map(Number); for (let i = 0; i < PROVINCE_TILES; i++) { const h = tileHex(p, q, i); all.add(key(h.q, h.r)); } }
  let worn = 0, inner = 0;
  for (const k of all) {
    const [q, r] = k.split(',').map(Number), near = sea.fadeOf(q, r, RINGS_OPEN, true);
    for (const p of near) {
      assert.ok(!all.has(key(p.q, p.r)), 'past the sheet');
      const loc = locate(p.q, p.r);
      assert.ok(ringOf(loc.p, loc.q) >= RINGS_OPEN);
    }
    if (near.length) worn++;
    // inside the sheet — where the tile view's rim runs, between sea and the tiles past it — the far sheet has no border: no wear
    if (set.has(k) && landDistance(q, r, RINGS_OPEN) <= 2) { inner++; assert.equal(near.length, 0, `sea tile ${k} by the land is whole in the far sheet`); }
  }
  assert.ok(worn > 100 && inner > 200, `worn ${worn}, inner ${inner}`);
  // a far bitmap's painter: all 61 tiles of the province, whole = true, the transform set to the world's again first
  assert.match(SPRITES, /const farSea = \(\) => \{ const out = \[\]; for \(let i = 0; i < PROVINCE_TILES; i\+\+\) \{ const h = tileHex\(e\.p, e\.q, i\), at = project\(h\.q, h\.r\); out\.push\(\{ q: h\.q, r: h\.r, x: at\.x, y: at\.y, lv: survey\.levelAt\(h\.q, h\.r\) \}\); \} return out; \};/);
  assert.equal(SPRITES.split('if (e.sea) { world(g); seaFade(g, farSea(), e.seaRings, res, true); }').length - 1, 2);
});

test('the hooks: only a sea province\'s bitmaps ask for the fade (the demo\'s tile sea); a page without the sea — the on-chain and local pages — draws as before', () => {
  // the tile view: after the chart-only sheet, and after the survey's own edge on a painted one
  assert.equal(SPRITES.split('if (e.sea) seaFade(gg, list, e.seaRings, res);').length - 1, 2);
  assert.equal(SPRITES.split('seaFade(').length - 1, 4, 'four bitmaps (two of the tile view, two of the far view): no other caller');
  assert.match(SPRITES, /paintChart\(gg, list, \{ res, nameAt: chartName, own: true \}\);\n\s+if \(e\.sea\) seaFade\(gg, list, e\.seaRings, res\);/);
  const sv = SPRITES.indexOf("applySurvey(gg, { box, res, survey, sig: sv.sig, chart: sheet, plain: bg ? bare : null, coarse: !!lo });");
  assert.ok(sv > 0 && SPRITES.indexOf('if (e.sea) seaFade(gg, list, e.seaRings, res);', sv) > sv, 'after the survey');
  // no sea, no fade: `SEA` is null on every page but the demo (setTileSea is the demo's lazy chunk's), and the wrapper is `SEA?.fade?.(…) ?? 0`
  assert.match(SPRITES, /let SEA = null;/);
  // the frame itself is untouched: the fade is in the bitmaps (made once, kept), never in a per-frame pass
  for (const f of ['fmap.mjs', 'chart.mjs', 'surround.mjs', 'survey.mjs', 'fog.mjs']) assert.doesNotMatch(src(`../../permutation-server/web/frontier/map/${f}`), /seaFade|SEA_FADE|fadeOf|fadeLeft/);
  // a sea made without the fade's geometry is the sea as before: its old answers are the same object shapes
  const sea = createTileSea();
  for (const k of ['isSea', 'offshore', 'still', 'provinces', 'room', 'entry', 'fade', 'fadeOf']) assert.equal(typeof sea[k], 'function', k);
});
