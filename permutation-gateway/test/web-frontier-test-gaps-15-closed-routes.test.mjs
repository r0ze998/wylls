// test-gaps-15 (#337 fix-loop34, loop-play34 BREAK-1; verify-pr337 ①): "reachable" and the route always agree, and no
// planned route crosses a province that has no Province. fix-loop34's unit test checks one hand-made case (fixed seeds,
// (-2,-2) shut); verify-pr337 sampled 1,185 origin→target pairs on three live maps in a browser. This is that sampling in
// PR CI, on the walletless demo's own world (the page's createLive options, its real ring seeds, the screens kernel):
// for a village of every one of its 6 nations, every province of the world is in turn treated as one the herald answers
// NotFound for (FS.missingProvinces, as the page remembers a 404), and every other province's tile 30 is planned to, as
// the order card plans it (planRoute with map/world.mjs closedPlaceOf(FS)) and as the keep list does (reachableKeeps):
//   - no route enters the missing province;
//   - a target whose route did not cross it keeps a route (nothing valid is lost);
//   - a target whose route crossed it is planned around it, or refused — and the keep list lists it exactly then, with
//     the card's route.
// Non-vacuous: in every nation some routes did cross the removed province and are now planned around it.
// Keyless: the keyless viewer and testPlay.join; nothing is signed, no key is derived, no request.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { kernel } from '../screens/kernel.mjs';
import { planRoute } from '../../permutation-server/web/frontier/fmarch.mjs';
import { reachableKeeps } from '../../permutation-server/web/frontier/fkeepreach.mjs';
import { closedPlaceOf } from '../../permutation-server/web/frontier/map/world.mjs';
import { ringProvinces } from '../../permutation-server/web/frontier/fgeo.mjs';

const K = kernel();
const key = x => `${x.p},${x.q}`;

async function village(nation) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(nation).ok, true, `join nation ${nation}`);
  real += 6_000;
  for (let i = 0; i < 2; i++) { real += 12_000; live.clock(); }
  const me = live.summary().me;
  const [p, q] = me.village;
  const seeds = live.herald('/h/season', new URL('http://x/h/season')).body.rings.map(r => ({ ring: r.d, seed: r.seed }));
  // the provinces the herald answers for (the page's FS.provinces) and those it answers NotFound for, out to ring 4
  const open = new Set(), missing = new Set();
  for (let d = 0; d <= 4; d++) for (const x of ringProvinces(d)) (live.herald(`/h/province/${key(x)}/latest`, new URL(`http://x/h/province/${key(x)}/latest`)) ? open : missing).add(key(x));
  return { from: { p, q, tile: me.tile }, seeds, open, missing };
}

test('#337: with any one province missing, no route crosses it, nothing valid is lost, and the keep list agrees with the card', async () => {
  for (let nation = 0; nation < 6; nation++) {
    const { from, seeds, open, missing } = await village(nation);
    assert.ok(open.size >= 19 && missing.size > 0, `nation ${nation}: ${open.size} provinces, ${missing.size} NotFound around them`);
    const targets = [...open].map(k => { const [p, q] = k.split(',').map(Number); return { p, q, tile: 30 }; });
    const base = new Map(targets.map(t => [key(t), planRoute(K, { from, to: t, unit: 0, seeds })]));
    // as the world is: nothing crosses a NotFound province (with or without the test)
    const whole = closedPlaceOf({ provinces: new Map([...open].map(k => [k, {}])), missingProvinces: missing });
    for (const t of targets) {
      const b = planRoute(K, { from, to: t, unit: 0, seeds, closed: whole });
      assert.equal(b.ok, base.get(key(t)).ok, `nation ${nation} → ${key(t)}: the whole world, the same answer`);
      if (b.ok) assert.ok(b.route.provinces.every(x => open.has(key(x))), `nation ${nation} → ${key(t)}: only open provinces`);
    }
    let around = 0, refused = 0;
    for (const x of open) {
      if (x === key(from)) continue;
      const FS = { provinces: new Map([...open].filter(k => k !== x).map(k => [k, {}])), missingProvinces: new Set([...missing, x]) };
      const closed = closedPlaceOf(FS);
      const keeps = new Map(targets.filter(t => key(t) !== x).map(t => [key(t), { ...t, holder: (nation + 1) % 6, troops: 100 }]));
      const reach = reachableKeeps({ kernel: K, keeps, origins: [{ ...from, unit: 0 }], seeds, faction: nation, closed });
      assert.equal(reach.ok, true);
      assert.deepEqual(reach.undetermined, [], `nation ${nation}, ${x} missing: no route search ran out of budget`);
      const listed = new Map(reach.rows.map(r => [key(r), r]));
      for (const t of keeps.values()) {
        const before = base.get(key(t)), card = planRoute(K, { from, to: t, unit: 0, seeds, closed });
        const crossed = before.ok && before.route.provinces.some(y => key(y) === x);
        const what = `nation ${nation}, ${x} missing → ${key(t)}`;
        if (card.ok) assert.ok(!card.route.provinces.some(y => key(y) === x), `${what}: the route does not enter ${x}`);
        if (before.ok && !crossed) assert.equal(card.ok, true, `${what}: the route that did not cross ${x} is still there`);
        if (crossed) { if (card.ok) around++; else refused++; }
        // the keep list: "reachable" exactly when the card has a route, and the same route
        assert.equal(listed.has(key(t)), card.ok, `${what}: listed reachable = the card can send`);
        if (card.ok) assert.deepEqual(listed.get(key(t)).route.provinces, card.route.provinces, `${what}: the list and the card plan the same route`);
        else assert.ok(reach.unreachable.includes(key(t)), `${what}: unreachable in the list`);
      }
    }
    assert.ok(around > 0, `nation ${nation}: some routes crossed a removed province and were planned around it (${around}; ${refused} refused)`);
  }
});
