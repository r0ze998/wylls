// test-gaps-17 (#347 demo-design-balance, Q-LP33-3 "defaults win"): the guide's train and form cards start at troops that
// beat the camp near the first village — in all six nations, on every roll. The PR's own test (web-frontier-demo-guide-
// defaults) checks the rule book's model against the camp nearest a village placed by testPlay.join's first free site;
// verify-pr347 D-1 found the page puts each nation's village elsewhere, and no PR-CI test played the fight itself.
// Here the demo's own world (createLive with the page's options, boot.mjs) plays the guide's flow headless, keyless:
// join → Build farm + lumber → Train the guide's default (capped by the stores, as hand.mjs trainDraft caps the card) →
// Muster it → march on the camp the guide's first-battle rule picks (firstbattle.mjs campChoice) → the camps log says
// who cleared it.
//   1. EVERY first-village site the demo can give a nation (every free site of its wedge's provinces, rings 1-2; the
//      page's own pick is one of them), one roll each: the default is affordable, forms whole, and wins.
//   2. The page's own picks (read in the browser by verify-pr347, scripts/homes.mjs: the default village of each nation),
//      20 rolls each (departing 0..19 turns later: other arrival bells, other clash seeds): every one wins, never with
//      fewer survivors than the rule book's worst roll. The old default 200 loses on the same rolls (the rolls are real).
// Nothing is signed: the world is keyless (W.viewer({keyless: true})), no page, no request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { guideTroops } from '../../permutation-server/web/frontier/hud/guide.mjs';
import { campArrival, maxTrain } from '../../permutation-server/web/frontier/hud/rulebook.mjs';
import { campChoice } from '../../permutation-server/web/frontier/hud/firstbattle.mjs';
import { ringProvinces, wedgeOf } from '../../permutation-server/web/frontier/fgeo.mjs';

const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const TURN = 12;
const CAMPS = { v: 1, kind: 'bandit-camps', lootMilli: { food: 300, ore: 100, gold: 50 } };
const pv = c => ({ province: { p: c.p, q: c.q, camp: { state: 1, tile: c.tile, troops: c.troops }, siteCount: 0, siteMirror: [], sites: [] } });
// verify-pr347 (2026-11-29, the page's default pick in the browser, before and after the merge): p, q, site
const PAGE_HOMES = [[1, 1, 6], [-1, 2, 3], [-2, 2, 11], [-1, -1, 9], [0, -2, 8], [2, -2, 10]];

/** The guide's flow for `nation` from the village at `at`, departing `delay` turns after the host is ready. */
async function guideFight(viewer, nation, at, { delay = 0, troops = null } = {}) {
  let real = 1_000_000;
  // (boot.mjs world(): the page's options; turn / delay / landMs as build.mjs's defaults)
  const live = createLive({ viewer, keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: TURN, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.testPlay.join(nation, at);
  if (!j?.ok) return null;
  step(TURN * 1500);
  let me = live.summary().me;
  const home = { p: me.village[0], q: me.village[1] };
  const out = { home: `${home.p},${home.q}/${at.site}` };
  for (const item of [0, 1]) { const r = live.order('Build', { item }, home); if (!r.ok) out.build = r.code; }
  step(TURN * 1000);
  me = live.summary().me;
  const h = { p: home.p, q: home.q, tile: me.tile, site: 0 };
  const camps = () => live.camps().camps.filter(c => c.up);
  const FS = () => ({ sample: { camps: CAMPS }, holdings: [h], provinces: new Map(camps().map(c => [`${c.p},${c.q}`, pv(c)])) });
  out.guide = guideTroops(FS(), h);
  out.afford = maxTrain(0, me.stores, 1);
  const n = troops ?? Math.max(100, Math.min(out.guide, out.afford));
  out.n = n;
  const tr = live.order('Train', { unit: 0, n }, null);
  out.train = tr.ok ? n : tr.code;
  let k = 0;
  while (live.summary().me.reserve[0] < n && k++ < 60) step(TURN * 1000);
  let mu = null;
  for (let t = 0; t < 30; t++) { me = live.summary().me; mu = live.order('Muster', { unit: 0, troops: Math.min(n, me.reserve[0]), tile: me.tile }, home); if (mu.ok) break; step(TURN * 1000); }
  out.muster = mu?.ok ? Math.min(n, me.reserve[0]) : mu?.code;
  let host = null;
  for (k = 0; k < 40 && !host; k++) { step(TURN * 1000); host = live.summary().me.hosts.find(x => x.unit === 0 && x.state === 1 && x.readyBell <= live.summary().turn) ?? null; }
  if (!host) return { ...out, result: 'no host' };
  out.host = host.troops;
  for (let d = 0; d < delay; d++) step(TURN * 1000);
  const ch = campChoice(FS(), { unit: 0, troops: host.troops, p: host.province[0], q: host.province[1], tile: host.tile }, {});
  if (!ch) return { ...out, result: 'no camp' };
  const c = ch.camp;
  out.camp = { p: c.p, q: c.q, troops: c.troops };
  out.worst = campArrival({ unit: 0, troops: host.troops, campTroops: c.troops, rough: true }).worst;
  const mr = live.testPlay.march(host.id, { p: c.p, q: c.q, tile: c.tile });
  if (!mr.ok) return { ...out, result: `march ${mr.code}` };
  for (k = 0; k < 60; k++) {
    step(TURN * 1000);
    const cl = live.campsLog().find(x => x.kind === 'cleared' && x.p === c.p && x.q === c.q);
    if (cl) return { ...out, result: cl.winner?.viewer ? 'WIN' : 'cleared by another', survivors: cl.winner?.survivors };
    if (live.summary().turn > (mr.arrive ?? 0) + 2) return { ...out, result: 'LOSS' };
  }
  return { ...out, result: 'no fight' };
}
const say = r => `${r.home} guide ${r.guide} (afford ${r.afford}) train ${r.train} muster ${r.muster} host ${r.host} → camp ${r.camp ? `${r.camp.troops}@${r.camp.p},${r.camp.q}` : '-'}: ${r.result}${r.survivors !== undefined ? ` (${r.survivors} left)` : ''}`;

test('#347 every first-village site of every nation: the guide\'s default is affordable, forms whole and beats the camp it is sent to', async () => {
  const viewer = await W.viewer({ keyless: true });
  let all = 0;
  for (let nation = 0; nation < 6; nation++) {
    let sites = 0;
    for (const ring of [1, 2]) for (const { p, q } of ringProvinces(ring).filter(x => wedgeOf(x.p, x.q) === nation)) {
      for (let site = 0; site < 32; site++) {
        const r = await guideFight(viewer, nation, { p, q, site });
        if (!r) continue;   // not a free site (PlaceHome refused it)
        sites++;
        const what = `${NAMES[nation]} ${say(r)}`;
        assert.equal(r.build, undefined, `${what}: the farm and lumber camp were built`);
        assert.ok(r.guide > 200 && r.guide <= r.afford, `${what}: the guide's default (${r.guide}) is more than the old 200 and affordable at the train step (${r.afford})`);
        assert.equal(r.train, r.guide, `${what}: the train card's default is trained whole`);
        assert.equal(r.muster, r.guide, `${what}: the form card's default is formed whole`);
        assert.equal(r.camp?.p === p && r.camp?.q === q, true, `${what}: the camp is the one in the village's own province`);
        assert.equal(r.result, 'WIN', what);
      }
    }
    assert.ok(sites >= 4, `${NAMES[nation]}: the demo gives several first-village sites (${sites})`);
    all += sites;
  }
  assert.ok(all >= 60, `sites tried: ${all}`);
});

test('#347 the page\'s own first villages, 20 rolls each: the default always wins, never below the worst roll; 200 always loses', async () => {
  const viewer = await W.viewer({ keyless: true });
  for (let nation = 0; nation < 6; nation++) {
    const [p, q, site] = PAGE_HOMES[nation];
    const seen = new Set();
    for (let delay = 0; delay < 20; delay++) {
      const r = await guideFight(viewer, nation, { p, q, site }, { delay });
      assert.ok(r, `${NAMES[nation]}: ${p},${q}/${site} is a free site in the demo's world (the page's own pick)`);
      const what = `${NAMES[nation]} roll ${delay}: ${say(r)}`;
      assert.equal(r.result, 'WIN', what);
      assert.ok(r.worst?.holds && r.survivors >= r.worst.hostLeft, `${what}: at least the rule book's worst roll (${r.worst?.hostLeft} left)`);
      seen.add(r.survivors);
    }
    // (the rolls differ: not one fight replayed 20 times)
    assert.ok(seen.size >= 3, `${NAMES[nation]}: the 20 departures meet different rolls (${[...seen].sort().join(', ')} left)`);
    for (let delay = 0; delay < 4; delay++) {
      const r = await guideFight(viewer, nation, { p, q, site }, { delay, troops: 200 });
      assert.equal(r.result, 'LOSS', `${NAMES[nation]} roll ${delay}, the old default 200: ${say(r)}`);
    }
  }
});
