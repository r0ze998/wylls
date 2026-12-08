// path-map-changes (owner r0ze 2026-12-08 07:02, inbox 2026-12-08-0702-r0ze-path-actions-change-map.md): each win path's
// action leaves a lasting, functional change on the map — learning quarters (science), highways and wonders (economy),
// finds (exploration), trade posts (diplomacy) — in the walletless demo world behind liveworld's `mapChanges` option
// (default false in createLive; the page turns it ON by default since pmc-enable, off with ?mapchanges=0)
// (screens/demomapchanges.mjs, liveworld option `mapChanges`). The numbers are proposals (Q-PMC-*); these tests pin the
// rules as built and that the flag OFF changes nothing. Keyless: the keyless viewer, the world's own instructions.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as MCH from '../screens/demomapchanges.mjs';
import * as E from '../screens/demoeconomy.mjs';
import { attachMapChanges } from '../screens/demomapchanges-world.mjs';

const R = MCH.DEMO_MAP_CHANGES;
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function world(nation, mapChanges) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, camps: true, travelers: true, ...(mapChanges === undefined ? {} : { mapChanges: mapChanges ? { attach: attachMapChanges } : false }) });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  return { live, turns: n => { for (let i = 0; i < n; i++) { c.move(12_000); live.clock(); } } };
}

test('science: a Library\'s neighbours are its learning quarter; other buildings in it add science (capped); the Library grows a stage a tech', () => {
  const lib = { item: 5, hex: { q: 0, r: 0 }, standing: true };
  const farm = { item: 0, hex: { q: 1, r: 0 }, standing: true }, mine = { item: 3, hex: { q: 0, r: 1 }, standing: true };
  const far = { item: 0, hex: { q: 3, r: 0 }, standing: true }, building = { item: 1, hex: { q: -1, r: 0 }, standing: false };
  const x = MCH.quarterOf(R, [lib, farm, mine, far, building], { known: 0 });
  assert.equal(x.quarter.length, 6, 'radius 1: the six neighbours');
  assert.equal(x.fed.length, 2, 'the farm and the mine stand in it; the far farm and the unfinished camp do not count');
  assert.equal(x.stage, 1); assert.equal(x.science, 2 * R.quarterScience);
  const y = MCH.quarterOf(R, [lib, farm, mine], { known: 2 });
  assert.equal(y.stage, 3, 'a stage a known tech');
  assert.equal(R.stageScience, 0, 'proposed: the stage is visual only (Q-PMC-2)');
  assert.equal(y.science, 2 * R.quarterScience);
  assert.equal(MCH.quarterOf({ ...R, stageScience: 1 }, [lib, farm, mine], { known: 2 }).science, 2 * R.quarterScience + 2, 'the alternative: +stageScience a stage beyond the first, per Library tile');
  const ring = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([q, r], i) => ({ item: i % 4, hex: { q, r }, standing: true }));
  assert.equal(MCH.quarterOf({ ...R, quarterMax: 4 }, [lib, ...ring]).science, 4, 'at most quarterMax from the quarter');
  assert.deepEqual(MCH.quarterOf(R, [farm, mine]), { libraries: [], quarter: [], fed: [], stage: 0, science: 0 }, 'no Library, no quarter');
});

test('economy: tiles a caravan arrived over count passages; at highwayAfter they are highways where a step costs less; caravans with `cum` walk them faster', () => {
  const st = MCH.createMapChanges(R), path = [0, 1, 2, 3, 4, 5, 6].map(q => ({ q, r: 0 }));
  for (let i = 1; i < R.highwayAfter; i++) assert.deepEqual(MCH.countPassage(st, path, 10 + i, 2), []);
  const made = MCH.countPassage(st, path, 20, 2);
  assert.equal(made.length, 5, 'the five tiles between the ends (the village and the site are no road)');
  assert.equal(st.highways.size, 5);
  const cum = MCH.stepCosts(st, path);
  // highwayCost 2/3 (1.5x as fast; pmc-remeasure, owner 2026-12-08 09:30 — 0.5 = 2x before)
  assert.equal(R.highwayCost, 2 / 3);
  const want = [0, 1, 2, 3, 4, 5].map(i => i * R.highwayCost).concat(5 * R.highwayCost + 1);
  assert.equal(cum.length, want.length);
  cum.forEach((x, i) => assert.ok(Math.abs(x - want[i]) < 1e-9, `cum[${i}] ${x} ≈ ${want[i]}`));
  assert.equal(MCH.turnsOnCosts(cum, 3), 2, '4⅓ steps at 3 a turn: 2 turns (a bare road of 6 steps: 2 too)');
  const long = Array.from({ length: 13 }, (_, q) => ({ q, r: 0 }));
  for (let i = 0; i < R.highwayAfter; i++) MCH.countPassage(st, long, 30, 2);
  assert.equal(MCH.turnsOnCosts(MCH.stepCosts(st, long), 3), 3, '12 steps, 11 on highway: 8⅓ → 3 turns instead of 4');
  assert.equal(E.walkTurns({ speed: 3 }, long.length), 4);
  // demoeconomy.mjs indexAt reads `cum` when the caravan carries it, else one tile a step
  const eco = { rules: { speed: 3 } }, c = { path: long, depart: 0, cum: MCH.stepCosts(st, long) };
  assert.equal(E.indexAt(eco, c, 1), 4, '3 steps of budget walk 4 highway tiles (4 × ⅔ = 2⅔; the 5th would be 3⅓)');
  assert.equal(E.indexAt(eco, { path: long, depart: 0 }, 1), 3, 'without cum: as before');
  assert.equal(MCH.addWonder(st, 4, { p: 1, q: 0, tile: 5, hex: { q: 9, r: 9 } }, 50).nation, 4);
  assert.equal(MCH.addWonder(st, 4, { p: 1, q: 0, tile: 5, hex: { q: 9, r: 9 } }, 51), null, 'one wonder a nation');
});

test('exploration: finds go on the marker\'s ring, apart; a lone host excavates a ruin once; a vein is owned after veinHold turns and taken over the same way', () => {
  const marker = { q: 0, r: 0 }, cands = [];
  for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) cands.push({ p: 0, q: 0, tile: (q + 4) * 9 + (r + 4), hex: { q, r } });
  const finds = MCH.placeFinds(R, cands, marker);
  assert.deepEqual(finds.map(f => f.kind), ['ruin', 'ruin', 'vein']);
  for (const f of finds) { const d = Math.max(Math.abs(f.hex.q), Math.abs(f.hex.r), Math.abs(f.hex.q + f.hex.r)); assert.ok(d >= R.findRing[0] && d <= R.findRing[1], `ring ${d}`); }
  assert.equal(MCH.placeFinds(R, [], marker).length, 0);
  const st = MCH.createMapChanges(R);
  assert.equal(MCH.revealFinds(st, finds, 40, 3).length, 3);
  assert.deepEqual(MCH.revealFinds(st, finds, 41, 2), [], 'once');
  const [r1, , v] = st.finds, on = new Map();
  const at = hex => on.get(`${hex.q},${hex.r}`) ?? [];
  on.set(`${r1.hex.q},${r1.hex.r}`, [{ nation: 1, troops: 30 }]);
  assert.equal(MCH.judgeFinds(st, 42, at).excavated.length, 0, 'fewer than findMinTroops');
  on.set(`${r1.hex.q},${r1.hex.r}`, [{ nation: 1, troops: 60 }, { nation: 2, troops: 60 }]);
  assert.equal(MCH.judgeFinds(st, 43, at).excavated.length, 0, 'not alone');
  on.set(`${r1.hex.q},${r1.hex.r}`, [{ nation: 2, troops: 60 }]);
  assert.deepEqual(MCH.judgeFinds(st, 44, at).excavated.map(x => x.nation), [2]);
  on.set(`${r1.hex.q},${r1.hex.r}`, [{ nation: 1, troops: 500 }]);
  assert.equal(MCH.judgeFinds(st, 45, at).excavated.length, 0, 'a ruin is excavated once');
  on.set(`${v.hex.q},${v.hex.r}`, [{ nation: 3, troops: 100 }]);
  for (let b = 46; b < 46 + R.veinHold; b++) assert.equal(MCH.judgeFinds(st, b, at).owned.length, 0);
  assert.deepEqual(MCH.judgeFinds(st, 46 + R.veinHold, at).owned.map(x => [x.nation, x.from]), [[3, null]]);
  on.set(`${v.hex.q},${v.hex.r}`, []);
  MCH.judgeFinds(st, 60, at);
  assert.equal(v.owner, 3, 'the owner keeps the vein when it leaves');
  on.set(`${v.hex.q},${v.hex.r}`, [{ nation: 0, troops: 100 }]);
  for (let b = 61; b <= 61 + R.veinHold; b++) MCH.judgeFinds(st, b, at);
  assert.equal(v.owner, 0, 'taken over after veinHold turns');
  const inc = MCH.incomeOf(st);
  assert.equal(inc[0].gold, Math.round((R.veinGold * 1000) / MCH.TURNS_AN_HOUR));
  assert.equal(inc[3].gold, 0);
});

test('diplomacy: a truce puts a trade post between the pair (one standing a pair); a new war razes it; it pays both while it stands', () => {
  const st = MCH.createMapChanges(R), at = { p: 1, q: 1, tile: 7, hex: { q: 4, r: 4 } };
  const x = MCH.addPost(st, 4, 1, at, 30, 0);
  assert.deepEqual([x.a, x.b, x.by], [1, 4, 0]);
  assert.equal(MCH.addPost(st, 1, 4, at, 31, 0), null, 'one standing post a pair');
  assert.equal(MCH.addPost(st, 2, 2, at, 31, 0), null);
  const inc = MCH.incomeOf(st), each = Math.round((R.postGold * 1000) / MCH.TURNS_AN_HOUR);
  assert.deepEqual(inc.map(y => y.gold), [0, each, 0, 0, each, 0]);
  assert.deepEqual(MCH.razePosts(st, [{ a: 2, b: 3 }], 40), []);
  assert.equal(MCH.razePosts(st, [{ a: 4, b: 1 }], 41).length, 1);
  assert.deepEqual(MCH.incomeOf(st).map(y => y.gold), [0, 0, 0, 0, 0, 0]);
  assert.equal(MCH.recordOf(st).posts.length, 0, 'the record shows standing posts only');
  assert.ok(MCH.addPost(st, 1, 4, at, 60, 0), 'peace again: a new post');
});

test('the flag: OFF (the default) is the world as before — no record, same game; ON adds the record and the map income', async () => {
  const a = await world(3), b = await world(3, false), c = await world(3, true);
  assert.equal(a.live.mapChanges, null); assert.equal(b.live.mapChanges, null);
  assert.equal(typeof c.live.mapChanges, 'function');
  a.turns(70); b.turns(70); c.turns(70);
  const ga = a.live.goal(), gb = b.live.goal(), gc = c.live.goal();
  assert.equal(ga.mapChanges, undefined);
  const strip = g => JSON.stringify({ ...g, turn: 0 });
  assert.equal(strip(ga), strip(gb), 'mapChanges: false and no option are the same world');
  assert.ok(gc.mapChanges, 'ON: the goal record carries the map changes');
  const rec = c.live.mapChanges();
  assert.ok(Array.isArray(rec.highways) && Array.isArray(rec.quarters) && Array.isArray(rec.finds) && Array.isArray(rec.posts));
  // the AI nations that favour science start with a Library (demowin.mjs NATION_PATHS): a quarter each (unfed: no other building beside it)
  assert.ok(rec.quarters.length >= 2, `quarters ${rec.quarters.length}`);
  assert.equal(rec.rules.holderReach, 3, 'proposed: the marker\'s holder surveys the finds (Q-PMC-6)');
  // the economy AIs' caravans: by turn 70 their roads carry highways
  assert.ok(rec.highways.length > 0 || rec.roads.some(r => r.passes > 0), 'passages counted');
});
