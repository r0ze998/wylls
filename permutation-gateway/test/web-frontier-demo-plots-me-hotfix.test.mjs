// hotfix-511 (LIVE BREAK-1, reports/loop-play67.md): a building that lifts a neighbouring Mint/Library carries `also` on its
// queue item (slice 2, Q-BLD-6); the /h/me record encoded that item as a Holding QueueItem and the codec refused the unknown
// field ("no field also") → HTTP 500 on every /h/me until the item was done. The record must stay 200, show the queued
// building, and the lift must still come when it is done. Keyless.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import * as R from '../screens/rules.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';

const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation = 0) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, plots: true });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turns: n => { for (let i = 0; i < n; i++) { c.move(12_000); live.clock(); } } };
}
async function meOf(live) {
  const wallet = (await W.viewer({ keyless: true })).wallet;
  const r = live.herald(`/h/me/${wallet}`, new URL('http://x/'));
  assert.equal(r.status ?? 200, 200, JSON.stringify(r.body).slice(0, 300));
  const h = decode('Holding', Buffer.from(r.body.holdings[0].bytes_b64, 'base64'));
  return { body: r.body, queued: h.queue.filter(q => Number(q.doneAt) > 0).map(q => [Number(q.kind), Number(q.arg)]) };
}

for (const [name, item, res, key] of [['Mint', 4, R.RES.Gold, 'Gold'], ['Library', 5, R.RES.Science, 'Science']]) {
  test(`a building next to a ${name} (it lifts the ${name}): /h/me stays 200 with the building queued; the lift comes when it is done`, async () => {
    const { live, turns } = await joined(0);
    turns(200);
    const K = () => live.testPlay.kernel();
    // a Mine first (the Mint needs nothing beside it to stand; the Library is lifted by any building)
    assert.equal(live.order('Build', { item: 3, tile: live.plots().options[3][0] }, null).ok, true);
    turns(60);
    const spot = live.plots().options[item].find(o => o.parts.adjacency >= 1) ?? live.plots().options[item][0];
    assert.equal(live.order('Build', { item, tile: spot }, null).ok, true);
    turns(80);
    // a building whose tile lifts the Mint/Library: its queue item carries `also`
    const lifter = [0, 1, 2, 3].flatMap(i => live.plots().options[i].filter(o => o.lift?.[key] >= 1).map(o => ({ i, o })))[0];
    assert.ok(lifter, `a tile beside the ${name} that lifts it`);
    const v0 = K().production[res];
    const b = live.order('Build', { item: lifter.i, tile: lifter.o }, null);
    assert.equal(b.ok, true, JSON.stringify(b));
    assert.ok(K().queue.some(q => q && Array.isArray(q.also)), 'the queue item carries the lift (the case that broke /h/me)');
    const m = await meOf(live);
    assert.ok(m.queued.some(([kind, arg]) => kind === R.QK.PRODUCTION && arg === R.BUILDINGS[lifter.i].resource), `the record shows the queued building: ${JSON.stringify(m.queued)}`);
    turns(120);
    assert.ok(K().production[res] - v0 >= lifter.o.lift[key] * 1000, `the ${name} gets its +${lifter.o.lift[key]} once the building is done`);
    await meOf(live);
  });
}
