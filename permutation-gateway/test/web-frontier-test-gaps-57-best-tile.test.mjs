// test-gaps-57 — the best-tile order's least-loss tie rule (#531, owner Q-FLP66B-1 (a)): breaks of fplots.mjs that
// the tests of #531 / #533 left green. Pure rule: fplots.mjs plotOptions / plotLossCost over a hand-made village.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { tileHex, locate, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import { sampleClaimRows } from '../../permutation-server/web/frontier/sampleland.mjs';

const { T } = PL;
const V = tileHex(0, 0, 30);
const at = (dq, dr) => { const l = locate(V.q + dq, V.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };
/** A hamlet at province 0,0 tile 30 (land: its own tile and the six around). `terrainAt(h)` → [terrain, resource]. */
function ctxOf({ tier = 0, plots = [], terrainAt = () => [T.GRASSLAND, 0] } = {}) {
  const village = { p: 0, q: 0, tile: 30, tier };
  return { village, own: [], plots, info: (p, q, tile) => { const h = tileHex(p, q, tile); if (!h) return null; const [terrain, resource] = terrainAt(h); return { terrain, resource, blocked: false }; } };
}
const RING = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
const isAt = (h, [dq, dr]) => h.q === V.q + dq && h.r === V.r + dr;

test('tg57: Q-FLP66B-1 (a): "its best bonus on any other tile" is the kind\'s second best wherever the best tile lies in the land', () => {
  // one grassland (a Farm's +3) among plains (+2): taking the grassland costs the Farm 3 - 2 = 1, a plains tile 0 —
  // whichever of the seven tiles the grassland is (the scan must keep the runner-up when a later tile beats the best)
  for (const spot of RING) {
    const ctx = ctxOf({ terrainAt: h => [isAt(h, spot) ? T.GRASSLAND : T.PLAINS, 0] });
    for (const item of [2, 4, 5]) {
      const o = PL.plotOptions(item, ctx);
      assert.equal(o.length, 7);
      const lone = o.find(x => x.terrain === T.GRASSLAND);
      assert.equal(lone.cost, 1, `item ${item}, grassland at ${spot}: 3 - 2`);
      assert.ok(o.filter(x => x.terrain === T.PLAINS).every(x => x.cost === 0), 'a plains tile costs nothing: the Farm has the grassland and more plains');
      assert.equal(o[o.length - 1].terrain, T.GRASSLAND, 'the lone grassland comes last, even when it is the village\'s own tile');
    }
  }
  // ONE plains and ONE grassland among forest (no bonus for a Farm): the grassland costs the Farm 3 - 2 = 1 and the plains
  // 2 - 3 → 0, whichever of the two the scan meets first
  for (let i = 0; i < RING.length; i++) for (let j = 0; j < RING.length; j++) {
    if (i === j) continue;
    const ctx = ctxOf({ terrainAt: h => [isAt(h, RING[i]) ? T.GRASSLAND : isAt(h, RING[j]) ? T.PLAINS : T.FOREST, 0] });
    const o = PL.plotOptions(5, ctx);
    assert.equal(o.find(x => x.terrain === T.GRASSLAND).cost, 1, `grassland at ${RING[i]}, plains at ${RING[j]}`);
    assert.equal(o.find(x => x.terrain === T.PLAINS).cost, 0);
    assert.ok(o.filter(x => x.terrain === T.FOREST).every(x => x.cost === 0), 'five forests: the Lumber camp loses none');
    assert.equal(o[o.length - 1].terrain, T.GRASSLAND);
  }
  // two grasslands among plains: either costs 3 - 3 = 0 (the other is as good), wherever they lie
  for (let i = 0; i < RING.length; i++) for (let j = i + 1; j < RING.length; j++) {
    const ctx = ctxOf({ terrainAt: h => [isAt(h, RING[i]) || isAt(h, RING[j]) ? T.GRASSLAND : T.PLAINS, 0] });
    const o = PL.plotOptions(5, ctx);
    assert.ok(o.every(x => x.cost === 0), `grassland at ${RING[i]} and ${RING[j]}`);
    assert.equal(o[0].d, 0, 'all equal: the nearest, the village\'s own tile');
  }
});

test('tg57: Q-FLP66B-1 (a): the loss is never below 0 — a tile another kind can better elsewhere is not preferred over a nearer equal one', () => {
  // the village's own tile and most land grassland, ONE plains tile beside it. For a Quarry every tile yields the same.
  // The plains tile costs the Farm max(0, 2 - 3) = 0, a grassland 3 - 3 = 0: all equal → the nearest (the village's tile).
  const ctx = ctxOf({ terrainAt: h => [isAt(h, [1, 0]) ? T.PLAINS : T.GRASSLAND, 0] });
  for (const item of [2, 4, 5]) {
    const o = PL.plotOptions(item, ctx);
    assert.ok(o.every(x => x.cost === 0), `item ${item}: no tile is a loss (a negative "loss" would pull the plains tile to the front)`);
    assert.deepEqual([o[0].d, o[0].terrain], [0, T.GRASSLAND], `item ${item}: the village's own grassland`);
    assert.equal(PL.plotBestWhy(o), 'nearest');
  }
});

test('tg57: Q-FLP66B-1 (a): the loss is summed over the other kinds — a lone Hills tile is the Quarry\'s AND the Mine\'s', () => {
  // one Hills tile (a Quarry's +2 and a Mine's +2) among grassland: it costs a Farm / Mint / Library 2 + 2 = 4
  const ctx = ctxOf({ terrainAt: h => [isAt(h, [0, 0]) ? T.HILLS : T.GRASSLAND, 0] });
  for (const item of [0, 4, 5]) {
    const hill = PL.plotOptions(item, ctx).find(x => x.terrain === T.HILLS);
    assert.equal(hill.cost, 4, `item ${item}`);
  }
  // for the Quarry itself only the Mine loses there (2), and for the Mine only the Quarry (2): "the OTHER kinds"
  assert.equal(PL.plotOptions(2, ctx).find(x => x.terrain === T.HILLS).cost, 2);
  assert.equal(PL.plotOptions(3, ctx).find(x => x.terrain === T.HILLS).cost, 2);
  // with Iron on it: the Mine's 4 and the Quarry's 2 → 6 for the others
  const iron = ctxOf({ terrainAt: h => (isAt(h, [0, 0]) ? [T.HILLS, PL.RESOURCE.IRON] : [T.GRASSLAND, 0]) });
  assert.equal(PL.plotOptions(5, iron).find(x => x.terrain === T.HILLS).cost, 6);
  // two Hills tiles, one with Iron: the Iron one costs the Mine 4 - 2 and the Quarry 2 - 2 → 2; the plain one 0
  const two = ctxOf({ terrainAt: h => (isAt(h, [0, 0]) ? [T.HILLS, PL.RESOURCE.IRON] : isAt(h, [1, 0]) ? [T.HILLS, 0] : [T.GRASSLAND, 0]) });
  const lib = PL.plotOptions(5, two);
  assert.deepEqual(lib.filter(x => x.terrain === T.HILLS).map(x => [x.resource, x.cost]).sort(), [[0, 0], [PL.RESOURCE.IRON, 2]]);
});

test('tg57: Q-FLP66B-1 (a): only a kind that may stand on the tile can lose it — Wheat on a mountain is no Farm\'s loss', () => {
  // only a Mine stands on a mountain. Two mountains, the nearer (the village's tile) with Wheat — a Farm's +3 resource on
  // paper, but no Farm can go there: both cost the others 0 and the Mine takes the nearer one
  // (the rest is forest: a Farm has no bonus tile anywhere, so the Wheat would be its only +3 — were it land a Farm can use)
  const ctx = ctxOf({ terrainAt: h => (isAt(h, [0, 0]) ? [T.MOUNTAIN, PL.RESOURCE.WHEAT] : isAt(h, [1, 0]) ? [T.MOUNTAIN, 0] : [T.FOREST, 0]) });
  const o = PL.plotOptions(PL.MINE, ctx);
  assert.deepEqual(o.slice(0, 2).map(x => [x.terrain, x.bonus, x.cost, x.d]), [[T.MOUNTAIN, 2, 0, 0], [T.MOUNTAIN, 2, 0, 1]]);
  assert.equal(PL.plotBestWhy(o), 'nearest');
  assert.equal(PL.plotOptions(0, ctx).some(x => x.terrain === T.MOUNTAIN), false, 'no Farm on a mountain');
});

test('tg57: Q-FLP66B-1 (a) / Q-BLD-11: a stack costs the other kinds nothing — among equal stacks the nearer comes first, whatever ground it stands on', () => {
  // a Quarry already stands on the village's own tile — the only Forest — and another on a grassland beside it.
  // Both are stacks yielding the same: the nearer (the forest) first. (Its ground is the Quarry's already: no loss is counted)
  const ctx = ctxOf({ terrainAt: h => [isAt(h, [0, 0]) ? T.FOREST : T.GRASSLAND, 0] });
  const plots = [];
  PL.plotAdd(plots, 2, PL.plotJudge(2, at(0, 0), ctx), 1);
  PL.plotAdd(plots, 2, PL.plotJudge(2, at(1, 0), ctx), 1);
  const o = PL.plotOptions(2, { ...ctx, plots });
  assert.deepEqual(o.slice(0, 2).map(x => [x.stack, x.d, x.cost, x.level]), [[true, 0, 0, 2], [true, 1, 0, 2]]);
  assert.ok(o.slice(2).every(x => !x.stack), 'fresh land after the stacks');
  assert.equal(PL.plotBestWhy(o), 'nearest', 'two equal stacks: the best won on distance');
  assert.equal(o[0].contested, false, 'a stack is not "another kind\'s" tile');
});

// ------------------------------------------------------------------ Q-LP66-2 (a): the claim's tile
test('tg57: Q-LP66-2 (a): a province whose only free tiles are the village\'s own land — the claim names the LOWEST free index of them', () => {
  const pr = (p, q, { sites = [], camp = null } = {}) => ({ p, q, siteCount: sites.length, sites, camp: camp === null ? null : { tile: camp, state: 1 }, siteMirror: sites.map(() => ({ state: 0 })) });
  const village = { p: 0, q: 0, tile: 30, tier: 0 }, vh = tileHex(0, 0, 30);
  const dist = i => { const g = tileHex(0, 0, i); return hexDistance(vh.q, vh.r, g.q, g.r); };
  // every tile beyond the village's own land (radius 1 for a hamlet) is another nation's; the land itself is free
  const owners = [...Array(61).keys()].map(i => (dist(i) <= 1 ? 255 : 4));
  const inLand = [...Array(61).keys()].filter(i => dist(i) <= 1 && i !== 30);
  assert.equal(inLand.length, 6);
  const row = sampleClaimRows({ provinces: [{ p: 0, q: 0, province: pr(0, 0, { sites: [30] }), owners }], home: { p: 0, q: 0 }, faction: 1, near: village })[0];
  assert.equal(row.tile, Math.min(...inLand), 'the first of the land\'s free tiles, as the rule without plots takes the first free index');
  // one free tile outside the land, farther than all of them: it is taken first (it adds building land)
  const far = [...Array(61).keys()].find(i => dist(i) === 3);
  const owners2 = owners.map((x, i) => (i === far ? 255 : x));
  assert.equal(sampleClaimRows({ provinces: [{ p: 0, q: 0, province: pr(0, 0, { sites: [30] }), owners: owners2 }], home: { p: 0, q: 0 }, faction: 1, near: village })[0].tile, far);
  // a town's land reaches 2: the same tile at distance 2 is land for a town (taken only as the fallback), not for a hamlet
  const two = [...Array(61).keys()].filter(i => dist(i) === 2);
  const owners3 = [...Array(61).keys()].map(i => (dist(i) <= 2 ? 255 : 4));
  const hamlet = sampleClaimRows({ provinces: [{ p: 0, q: 0, province: pr(0, 0, { sites: [30] }), owners: owners3 }], home: { p: 0, q: 0 }, faction: 1, near: village })[0].tile;
  assert.equal(hamlet, Math.min(...two), 'a hamlet: the nearest outside radius 1, ties to the lowest index');
  const town = sampleClaimRows({ provinces: [{ p: 0, q: 0, province: pr(0, 0, { sites: [30] }), owners: owners3 }], home: { p: 0, q: 0 }, faction: 1, near: { ...village, tier: 1 } })[0].tile;
  assert.equal(town, Math.min(...[...Array(61).keys()].filter(i => dist(i) <= 2 && i !== 30)), 'a town: all of it is its land already — the lowest free index of the land');
});
