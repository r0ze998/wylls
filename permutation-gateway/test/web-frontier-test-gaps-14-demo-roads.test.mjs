// test-gaps-14 (#334 fix-loop33-2, loop-play33 BREAK-6; verify-pr334 O1): the march card's nearby destinations are
// ordered by the REAL road. #334's unit test drives nearestFirst with hand-made roads, and the page's wiring is a source pin;
// verify-pr334 checked the order in a browser against the kernel's plan_path. Here, in the walletless demo's own world (the
// page's createLive options) and for a village of every one of its 6 nations, the page's two pieces are called as the
// page calls them: nearestFirst(from, the world's camps, to => planRoute(kernel, {from, to, unit, seeds, blocked})).
// The answer is nearest first by road steps, every camp with no road last; and in every nation the straight-distance order
// is NOT already that order (so a nearestFirst that sorts by the straight distance fails here).
// Keyless: the keyless viewer and testPlay.join; nothing is signed, no key is derived, no request.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { kernel } from '../screens/kernel.mjs';
import { planRoute } from '../../permutation-server/web/frontier/fmarch.mjs';
import { nearestFirst } from '../../permutation-server/web/frontier/hud/firstbattle.mjs';
import { tileHex, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

const K = kernel();

async function village(nation) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(nation).ok, true, `join nation ${nation}`);
  real += 6_000;
  for (let i = 0; i < 2; i++) { real += 12_000; live.clock(); }
  const me = live.summary().me;
  assert.ok(me?.village, `nation ${nation} has a village`);
  const [p, q] = me.village;
  // (the page's own seeds: FS.record.rings, from /h/season)
  const seeds = live.herald('/h/season', new URL('http://x/h/season')).body.rings.map(r => ({ ring: r.d, seed: r.seed }));
  const camps = live.camps().camps.map(c => ({ id: `${c.p},${c.q}:${c.tile}`, p: c.p, q: c.q, tile: c.tile }));
  return { from: { p, q, tile: me.tile }, seeds, camps };
}

test('#334 BREAK-6: nearby destinations by the kernel\'s road from a village of every nation; no road last; not the straight order', async () => {
  for (let nation = 0; nation < 6; nation++) {
    const { from, seeds, camps } = await village(nation);
    assert.ok(camps.length >= 10, `${camps.length} camps`);
    const road = new Map(camps.map(d => [d.id, planRoute(K, { from, to: d, unit: 0, seeds, blocked: [] })]));
    const steps = d => (road.get(d.id).ok ? road.get(d.id).route.dirs.length : Infinity);
    const none = d => road.get(d.id).ok === false && ['NoPath', 'Path'].includes(road.get(d.id).code);
    assert.ok(camps.some(none) && camps.some(d => !none(d)), `nation ${nation}: camps with and without a road`);
    assert.ok(camps.every(d => road.get(d.id).ok || none(d)), `nation ${nation}: every road is known (no spent budget)`);
    // (the whole list, as the page asks: no time bound reached for 18 camps — the bound itself is #334's unit test)
    const got = nearestFirst(from, camps, to => planRoute(K, { from, to, unit: 0, seeds, blocked: [] }), { budget: 1e9 });
    assert.deepEqual(got.map(d => d.id).sort(), camps.map(d => d.id).sort(), 'the same destinations');
    const first = got.findIndex(none);
    assert.ok(first > 0 && got.slice(first).every(none), `nation ${nation}: every camp without a road is last`);
    for (let i = 1; i < first; i++) assert.ok(steps(got[i - 1]) <= steps(got[i]), `nation ${nation}: #${i} ${got[i - 1].id} ${steps(got[i - 1])} ≤ ${got[i].id} ${steps(got[i])} road steps`);
    // the straight distance (what the list was ordered by in effect before) is not the road's order here
    const a = tileHex(from.p, from.q, from.tile), far = d => { const b = tileHex(d.p, d.q, d.tile); return hexDistance(a.q, a.r, b.q, b.r); };
    const straight = [...camps].sort((x, y) => far(x) - far(y));
    const roadSorted = straight.every((d, i) => !i || none(d) || (!none(straight[i - 1]) && steps(straight[i - 1]) <= steps(d)));
    assert.equal(roadSorted, false, `nation ${nation}: the straight order differs from the road's (else this check is empty)`);
  }
});
