// fix-lp66b — owner answers Q-LP66-1..4 = (a) (r0ze 2026-12-06 07:00, inbox 2026-12-06-0700-r0ze-lp66.md; evidence
// reports/loop-play66.md): buildings on tiles in the walletless demo.
//   Q-LP66-1 (a)  Build pressed with no free tile → the quick button's visible refusal; the card row says "No free tile" /
//                 "Best tile: Grassland +15/h"; "While you wait" stops offering that kind
//   Q-LP66-2 (a)  in a world with plots the demo claim takes the free tile NEAREST to the first village (ties: lowest index)
//   Q-LP66-3 (a)  when the bonus ties, "best" prefers a tile where no other kind gets a bonus; "Best: nearest" when yields tie
//   Q-FLP66B-1 (a) (r0ze 09:59, verify-pr531) that tie-break is the least loss to the other kinds (bonus there minus best elsewhere)
//   Q-LP66-4 (a)  phone portrait: the lens card is one row of chips, and the top notices / goal card count as covering the
//                 map while a tile is picked (the browser check is demo/fix-lp66b-check.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { tileHex, locate, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import { sampleClaimRows } from '../../permutation-server/web/frontier/sampleland.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const { T } = PL;
const V = tileHex(0, 0, 30);
const at = (dq, dr) => { const l = locate(V.q + dq, V.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };
function ctxOf({ tier = 0, plots = [], terrainAt = () => [T.GRASSLAND, 0] } = {}) {
  const village = { p: 0, q: 0, tile: 30, tier };
  return { village, own: [], plots, info: (p, q, tile) => { const h = tileHex(p, q, tile); if (!h) return null; const [terrain, resource] = terrainAt(h); return { terrain, resource, blocked: false }; } };
}

// ------------------------------------------------------------------ Q-LP66-3 (a): the rule
test('Q-LP66-3 (a): "another kind gets a bonus here" (terrain or resource, Q-BLD-5) — every land terrain is some kind\'s', () => {
  assert.equal(PL.plotContested(0, T.GRASSLAND), false, 'grassland: the Farm\'s own');
  assert.equal(PL.plotContested(0, T.PLAINS), false);
  assert.equal(PL.plotContested(1, T.FOREST), false, 'forest: the Lumber camp\'s own');
  assert.equal(PL.plotContested(3, T.MOUNTAIN), false, 'only a Mine stands on a mountain');
  assert.equal(PL.plotContested(2, T.HILLS), true, 'hills: the Mine\'s too');
  assert.equal(PL.plotContested(3, T.HILLS), true, 'hills: the Quarry\'s too');
  assert.equal(PL.plotContested(2, T.FOREST), true, 'forest: the Lumber camp\'s');
  for (const t of [T.GRASSLAND, T.PLAINS, T.FOREST, T.HILLS]) for (const item of [4, 5]) assert.equal(PL.plotContested(item, t), true, 'a Mint/Library: every land tile is another kind\'s');
  assert.equal(PL.plotContested(1, T.FOREST, PL.RESOURCE.IRON), true, 'Iron: the Mine\'s');
});

test('Q-LP66-3 (a): on a bonus tie a tile no other kind gets a bonus on comes first, even when farther (stack still first)', () => {
  // every tile a Forest (+3 for a Lumber camp), the village's own tile with Iron (a Mine's +2): the plain forests come first
  const iron = h => h.q === V.q && h.r === V.r;
  const ctx = ctxOf({ terrainAt: h => [T.FOREST, iron(h) ? PL.RESOURCE.IRON : 0] });
  const o = PL.plotOptions(1, ctx);
  assert.ok(o.every(x => x.bonus === 3));
  assert.deepEqual([o[0].d, o[0].contested], [1, false], 'not the nearer Iron forest');
  assert.deepEqual([o[o.length - 1].d, o[o.length - 1].contested], [0, true]);
  assert.equal(PL.plotBestWhy(o), 'nearest', 'the best and the next: both free forests one away');
  // a Farm on grassland, the village tile with Iron: the same
  const g = PL.plotOptions(0, ctxOf({ terrainAt: h => [T.GRASSLAND, iron(h) ? PL.RESOURCE.IRON : 0] }));
  assert.equal(g[g.length - 1].d, 0);
  // a stack still comes before fresh land (Q-BLD-11): a Lumber camp already on the Iron forest stacks there
  const plots = [];
  PL.plotAdd(plots, 1, PL.plotJudge(1, at(0, 0), ctx), 1);
  const s = PL.plotOptions(1, { ...ctx, plots });
  assert.deepEqual([s[0].d, s[0].stack, s[0].contested], [0, true, false]);
  // the bonus first, as before: a Mine on hills (+2) beats grassland (+0)
  assert.equal(PL.bestPlot(3, ctxOf({ terrainAt: h => [iron(h) ? T.GRASSLAND : T.HILLS, 0] })).terrain, T.HILLS);
});

test('Q-FLP66B-1 (a): the loop-play66 k1 Quarry takes a spare grassland, not the only Forest (least loss to the other kinds)', () => {
  // k1 (Borealis): the village tile the only Forest (the Lumber camp's only +3), grassland around (a Farm's +3 on each)
  const ctx = ctxOf({ terrainAt: h => [h.q === V.q && h.r === V.r ? T.FOREST : T.GRASSLAND, 0] });
  const q = PL.plotOptions(2, ctx);
  assert.ok(q.every(x => x.bonus === 0 && x.contested), 'every tile is another kind\'s bonus land (why Q-LP66-3 (a) alone changed nothing)');
  assert.equal(q[0].terrain, T.GRASSLAND, 'the Quarry goes on grassland');
  assert.equal(q[0].cost, 0, 'a spare grassland costs the Farm 0 (it has more grassland)');
  assert.equal(q[0].d, 1);
  const forest = q.find(x => x.d === 0);
  assert.deepEqual([forest.terrain, forest.cost], [T.FOREST, 3], 'the only Forest costs the Lumber camp 3');
  assert.equal(q[q.length - 1].d, 0, 'the forest comes last');
  assert.equal(PL.plotBestWhy(q), 'nearest', 'among equal-cost grassland the nearest wins: the row still says "Best: nearest"');
  // the same for a Mint and a Library (their adjacency bonus aside, no ground bonus anywhere)
  for (const item of [4, 5]) assert.equal(PL.bestPlot(item, ctx).terrain, T.GRASSLAND);
  // the Lumber camp itself still takes its forest (bonus first)
  assert.equal(PL.bestPlot(1, ctx).terrain, T.FOREST);
});

test('Q-FLP66B-1 (a): the loss is "its bonus there minus its best bonus on any other tile", summed over the other kinds', () => {
  // two forests (one the village's own tile, one at d 1), the rest grassland: a forest costs the Lumber camp 3 - 3 = 0 now
  const two = h => (h.q === V.q && h.r === V.r) || (h.q === V.q + 1 && h.r === V.r);
  const ctx = ctxOf({ terrainAt: h => [two(h) ? T.FOREST : T.GRASSLAND, 0] });
  const q = PL.plotOptions(2, ctx);
  assert.equal(q[0].d, 0, 'every tile costs 0: the nearest (the village\'s forest) again');
  assert.ok(q.every(x => x.cost === 0));
  // one grassland among forests: the grassland costs the Farm 3 (its only +3), a forest 0 → a Quarry takes a forest
  const one = ctxOf({ terrainAt: h => [h.q === V.q + 1 && h.r === V.r ? T.GRASSLAND : T.FOREST, 0] });
  const g = PL.plotOptions(2, one);
  assert.equal(g[0].terrain, T.FOREST);
  assert.deepEqual([g[g.length - 1].terrain, g[g.length - 1].cost], [T.GRASSLAND, 3]);
  // plains under a Farm: grassland +3 there vs plains +2 elsewhere: the lone grassland costs 3 - 2 = 1
  const pl = ctxOf({ terrainAt: h => [h.q === V.q + 1 && h.r === V.r ? T.GRASSLAND : T.PLAINS, 0] });
  const lone = PL.plotOptions(5, pl).find(x => x.terrain === T.GRASSLAND);
  assert.equal(lone.cost, 1);
  // a resource: a lone Iron hill costs the Mine 4 - 2 (plain hills elsewhere) = 2, plus 0 for the Quarry (hills elsewhere)
  const ih = h => h.q === V.q && h.r === V.r;
  const hills = ctxOf({ terrainAt: h => [T.HILLS, ih(h) ? PL.RESOURCE.IRON : 0] });
  const f = PL.plotOptions(0, hills);
  assert.equal(f.find(x => x.d === 0).cost, 2);
  assert.equal(f[f.length - 1].d, 0, 'the Farm keeps off the Iron hill');
  // a stack costs nothing (the tile is already the kind's)
  const plots = [];
  PL.plotAdd(plots, 2, PL.plotJudge(2, at(0, 0), ctx), 1);
  assert.deepEqual([PL.plotOptions(2, { ...ctx, plots })[0].stack, PL.plotOptions(2, { ...ctx, plots })[0].cost], [true, 0]);
});

test('Q-LP66-3 (a) / Q-FLP66B-1 (a): why the best is the best — "nearest" only when it won on distance alone', () => {
  assert.equal(PL.plotBestWhy([{ bonus: 3, stack: false, cost: 0 }, { bonus: 3, stack: false, cost: 2 }]), null, 'won by costing the other kinds less');
  assert.equal(PL.plotBestWhy([{ bonus: 3, stack: true, cost: 0 }, { bonus: 3, stack: false, cost: 0 }]), null, 'won by stacking (the row says "level 2")');
  assert.equal(PL.plotBestWhy([{ bonus: 6 }, { bonus: 3 }]), null, 'more yield: no tie');
  assert.equal(PL.plotBestWhy([{ bonus: 3 }]), null, 'one tile: no tie');
  assert.equal(PL.plotBestWhy([{ bonus: 0, cost: 1 }, { bonus: 0, cost: 1 }]), 'nearest');
  assert.match(src('../../permutation-server/web/frontier/fplots.mjs'), /Number\(b\.stack\) - Number\(a\.stack\) \|\| a\.cost - b\.cost \|\| (?:Number\(a\.land === 'edge'\) - Number\(b\.land === 'edge'\) \|\| )?a\.d - b\.d/, 'the sort: bonus, stack, least loss, nearest');
  assert.match(src('../screens/liveworld.mjs'), /contested: j\.contested, cost: j\.cost,/, 'the world record carries the cost (the page reads its options from it)');
});

// ------------------------------------------------------------------ Q-LP66-3 (a) / Q-LP66-1 (a): the page's words
test('Q-LP66-3 (a) + Q-LP66-1 (a): "Best: nearest" on ties; the card line "Best tile …" / "No free tile" (EN/JA); no "season"/"AI"', async () => {
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  const P = await import('../../permutation-server/web/frontier/hud/plots.mjs');
  const o = (dq, dr, x = {}) => ({ ...at(dq, dr), terrain: T.GRASSLAND, resource: 0, bonus: 3, level: 1, stack: false, contested: false, d: Math.max(Math.abs(dq), Math.abs(dr)), ...x });
  const FS = { sample: { plots: true }, plots: { v: 1, village: { p: 0, q: 0, tile: 30 }, plots: [], options: { 0: [o(0, 0), o(1, 0)], 4: [o(1, 0, { bonus: 0, contested: true }), o(-1, 0, { bonus: 0, contested: true })], 1: [o(1, 0, { terrain: T.FOREST }), o(0, 0, { bonus: 0 })], 5: [] } } };
  setLang('en');
  assert.match(P.plotTileWords(FS, 0, FS.plots.options[0][0]), /\. Best tile: nearest$/);
  assert.match(P.plotTileWords(FS, 1, FS.plots.options[1][0]), /\. Best tile$/, 'more yield than the next: plain "Best tile"');
  assert.equal(P.plotBestLine(FS, 0), 'Best tile (nearest): Grassland +15/h');
  assert.equal(P.plotBestLine(FS, 1), 'Best tile: Forest +13/h');
  assert.equal(P.plotBestLine(FS, 5), 'No free tile');
  assert.equal(P.plotNoTile(FS, 5), true);
  assert.equal(P.plotNoTile(FS, 0), false);
  assert.equal(P.plotNoTile({ sample: {} }, 5), false, 'no plots world: never');
  FS.buildPick = { item: 4, token: 1 };
  assert.match(String(P.plotPickCard(FS)), /<span class="plot-best">Best: nearest<\/span>/);
  FS.buildPick = { item: 1, token: 2 };
  assert.match(String(P.plotPickCard(FS)), /<span class="plot-best">Best<\/span>/);
  for (const s of [P.plotBestLine(FS, 0), P.plotBestLine(FS, 5), P.plotTileWords(FS, 0, FS.plots.options[0][0]), String(P.plotPickCard(FS))]) assert.ok(!/season|\bAI\b|[ぁ-んァ-ン一-龯]/.test(s), s);
  setLang('ja');
  assert.match(P.plotTileWords(FS, 0, FS.plots.options[0][0]), /。いちばん良いマス：いちばん近い$/);
  assert.equal(P.plotBestLine(FS, 0), 'いちばん良いマス（いちばん近い）：草原 +15/時');
  assert.equal(P.plotBestLine(FS, 5), '空いているマスがありません');
  FS.buildPick = { item: 4, token: 3 };
  assert.match(String(P.plotPickCard(FS)), /<span class="plot-best">いちばん良い：いちばん近い<\/span>/);
  setLang('en');
});

// ------------------------------------------------------------------ Q-LP66-1 (a): the press, the card, "While you wait"
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation = 0) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, plots: true });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, c };
}

test('Q-LP66-1 (a): a village with no free tile for the Library — the world refuses the best-tile ask with NoPlot (the quick button\'s refusal)', async () => {
  const { live } = await joined(4);
  assert.ok(live.plots().options[5].length > 0);
  const f = live.testPlay.plotsFill(5);
  assert.equal(f.ok, true);
  assert.equal(f.left, 0, JSON.stringify(f));
  assert.deepEqual(live.plots().options[5], [], 'the record the page reads: no tile for a Library');
  const r = (await live.relay('POST', '/gw/f/sample/plot', { item: 5, best: true })).body;
  assert.deepEqual([r.ok, r.refused], [false, 'NoPlot']);
});

test('Q-LP66-1 (a): the page — a Build press with no tile goes the quick button\'s way; the card row carries the line; the outlook drops the kind (source + pure)', async () => {
  const app = src('../../permutation-server/web/frontier/app.mjs');
  const body = app.slice(app.indexOf('async function startBuildPick('), app.indexOf('/** A quick button (Q-BLD-11'));
  assert.match(body, /if \(!opts\.length \|\| !v\) return buildOnBest\(item\);/, 'no free tile → the best-tile ask, whose refusal is the visible notice');
  assert.doesNotMatch(body, /summary\(\(\) => plotRefusalText\('NoPlot'/, 'not only the hidden live line');
  const ctl = src('../../permutation-server/web/frontier/controller.mjs');
  assert.match(ctl, /if \(!r \|\| r\.ok === false\) return failed\(\{ code: 'PlotRule', retry: false, text: \(\) => plotRefusalText\(r\?\.refused, item(?:, !!FS\.sample\?\.smallStart)?\) \}\);/, 'the refusal is a failed() notice');
  const hold = src('../../permutation-server/web/frontier/screens/holding.mjs');
  assert.match(hold, /plot = FS && c\.kind === 'building' && plotsOn\(FS\) \? \{ line: plotBestLine\(FS, c\.item\), none: plotNoTile\(FS, c\.item\) \}/);
  assert.match(hold, /<span class="br-plot\$\{plot\.none \? ' br-plot-none' : ''\}">\$\{unitKept\(plot\.line\)\}<\/span>/);
  assert.equal((hold.match(/buildRow\(c, whyOf\(c\), m\.have, FS[,)]/g) ?? []).length, 2, 'both lists (shown and the "Other buildings" fold)');
  const { idleUses } = await import('../../permutation-server/web/frontier/hud/outlook.mjs');
  const m = { have: [0, 900, 900, 900, 900, 900], offers: [0, 3, 5].map(item => ({ item, short: [], blocks: [] })) };
  assert.deepEqual(idleUses(m, null, { idle: [{ r: 1 }] }).items, [0, 3, 5]);
  assert.deepEqual(idleUses(m, null, { idle: [{ r: 1 }], noTile: i => i === 5 }).items, [0, 3], 'no tile for the Library: "Build: Library" is not offered');
  const out = src('../../permutation-server/web/frontier/hud/outlook.mjs');
  assert.match(out, /const t = t0\?\.lever && noTile\(t0\.lever\.item\) \? \{ \.\.\.t0, lever: null \} : t0;/, '"Another Farm …" is not said when no tile is free for it');
});

// ------------------------------------------------------------------ Q-LP66-2 (a): the claim takes the nearest free tile
test('Q-LP66-2 (a): with plots the claim row names the free tile nearest the first village (ties: lowest index); without, the lowest index', () => {
  const pr = (p, q, { sites = [], camp = null } = {}) => ({ p, q, siteCount: sites.length, sites, camp: camp === null ? null : { tile: camp, state: 1 }, siteMirror: sites.map(() => ({ state: 0 })) });
  const free = () => Array(61).fill(255);
  const village = { p: 0, q: 0, tile: 30, tier: 0 };
  const vh = tileHex(0, 0, 30);
  const owners = free();
  // (the village's own land — 30 and its 6 neighbours — is free in the read, as in the demo world: building land already)
  const provinces = [{ p: 0, q: 0, province: pr(0, 0, { sites: [30], camp: 1 }), owners }, { p: 1, q: 0, province: pr(1, 0), owners: free() }];
  const old = sampleClaimRows({ provinces, home: { p: 0, q: 0 }, faction: 1 });
  assert.equal(old.find(r => r.p === 0).tile, 0, 'no plots: the first free index, as before');
  const rows = sampleClaimRows({ provinces, home: { p: 0, q: 0 }, faction: 1, near: village });
  const t = rows.find(r => r.p === 0).tile, h = tileHex(0, 0, t);
  assert.equal(hexDistance(vh.q, vh.r, h.q, h.r), 2, `tile ${t}: two from the village — outside its own land (radius 1), within 3: new building land`);
  const ds = [...Array(61).keys()].filter(i => owners[i] === 255 && i !== 1 && i !== 30).map(i => { const g = tileHex(0, 0, i); return [hexDistance(vh.q, vh.r, g.q, g.r), i]; }).filter(([d]) => d > 1).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.equal(t, ds[0][1], 'the nearest outside the village\'s land, ties to the lowest index');
  // a town (tier 1, radius 2): three away
  const t2 = sampleClaimRows({ provinces, home: { p: 0, q: 0 }, faction: 1, near: { ...village, tier: 1 } }).find(r => r.p === 0).tile, h2 = tileHex(0, 0, t2);
  assert.equal(hexDistance(vh.q, vh.r, h2.q, h2.r), 3);
  // a province whose only free tiles are the village's own land: one of those, not "none"
  const tight = owners.map((o, i) => { const g = tileHex(0, 0, i); return hexDistance(vh.q, vh.r, g.q, g.r) <= 1 ? o : 4; });
  const t3 = sampleClaimRows({ provinces: [{ ...provinces[0], owners: tight }], home: { p: 0, q: 0 }, faction: 1, near: village })[0].tile;
  assert.ok(Number.isInteger(t3) && t3 !== 30);
  // the next province: its nearest tile to the village too
  const t1 = rows.find(r => r.p === 1).tile, g1 = tileHex(1, 0, t1);
  const best1 = Math.min(...[...Array(61).keys()].map(i => { const g = tileHex(1, 0, i); return hexDistance(vh.q, vh.r, g.q, g.r); }));
  assert.equal(hexDistance(vh.q, vh.r, g1.q, g1.r), best1);
  // the page passes the first village in a plots world (the claim and its card)
  const ctl = src('../../permutation-server/web/frontier/controller.mjs');
  assert.match(ctl, /sampleClaimRows\(\{ provinces, home: \{ p: h\.p, q: h\.q \}, faction: FS\.citizen\.faction, ownTiles: new Set\(Object\.keys\(mine\)\), near: plotsOn\(FS\) \? FS\.plots\?\.village \?\? null : null \}\)/);
  assert.match(src('../../permutation-server/web/frontier/screens/sampleclaim.mjs'), /near: plotsOn\(FS\) \? FS\.plots\?\.village \?\? null : null/);
});

test('Q-LP66-2 (a): in the demo world the claim of that tile adds building land (an own tile within 3 is in the village\'s options)', async () => {
  const { live } = await joined(2);
  const rec = live.plots(), v = rec.village, vh = tileHex(v.p, v.q, v.tile);
  const pv = live.province(v.p, v.q), owners = live.testPlay.land()[`${v.p},${v.q}`].owners;
  const rows = sampleClaimRows({ provinces: [{ p: v.p, q: v.q, province: pv, owners }], home: { p: v.p, q: v.q }, faction: live.testPlay.kernel().faction ?? 0, near: v });
  const tile = rows[0].tile, h = tileHex(v.p, v.q, tile);
  assert.ok(hexDistance(vh.q, vh.r, h.q, h.r) <= PL.PLOT_CLAIM_REACH, `tile ${tile} within 3`);
  const n0 = new Set(rec.options[5].map(o => `${o.p},${o.q},${o.tile}`)).size;
  const r = (await live.relay('POST', '/gw/f/sample/territory', { p: v.p, q: v.q, tile })).body;
  assert.equal(r.ok, true, JSON.stringify(r));
  const after = live.plots().options[5];
  assert.ok(after.some(o => o.tile === tile && o.p === v.p && o.q === v.q && o.land === 'claim'), 'the claimed tile is building land now');
  assert.equal(after.length, n0 + 1);
});

// ------------------------------------------------------------------ Q-LP66-4 (a): phone portrait
test('Q-LP66-4 (a): the lens card is one row of chips on a phone held upright too; the top notices and the goal card count as covering', () => {
  const css = src('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /@media \(max-height: 500px\), \(max-width: 759px\) \{\n  #hand-pop\[data-pick="build"\] \{ display: flex;/);
  const ins = src('../../permutation-server/web/frontier/hud/insets.mjs');
  assert.match(ins, /const buildPick = shown\(card, view\) && card\?\.dataset\.pick === 'build';/);
  assert.match(ins, /\.\.\.\(buildPick \? \[doc\.getElementById\?\.\('demo-goal'\)\] : \[\]\)/);
});
