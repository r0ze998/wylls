// test-gaps-53 (hotfix #529 / reports/hotfix-511.md): the walletless world's /h/me encodes the village's record with a
// codec that refuses any field it does not know ("no field also" → HTTP 500 for as long as the item was queued). The
// hotfix's own test proves the answer is 200 and the queued building is there; these pin what the record SAYS, and the
// other records the same encoder takes whole from the world's memory (the exploration, the marches out):
//   R1  every queued item of the record is the world's own item — done time, kind, resource, amount — slot by slot,
//       with a building that lifts a Mint queued (the item that carries `also`), then the walls (another kind); reading the record takes nothing from
//       the world's item (the lift still stands on it after the read)
//   R2  an exploration under way and a march out are in the record as the world holds them, and /h/me stays 200 on
//       every turn until both are settled
// Keyless: the world in this process, no page, no server.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import * as R from '../screens/rules.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';

async function joined(nation = 0) {
  let real = 1_000_000;
  const viewer = await W.viewer({ keyless: true });
  const live = createLive({ viewer, keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, plots: true });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000);
  assert.equal(live.testPlay.join(nation).ok, true);
  step(6_000);
  /** GET /h/me: 200, and the village's record decoded. */
  const me = () => {
    const r = live.herald(`/h/me/${viewer.wallet}`, new URL('http://x/'));
    assert.equal(r.status ?? 200, 200, JSON.stringify(r.body).slice(0, 300));
    return decode('Holding', Buffer.from(r.body.holdings[0].bytes_b64, 'base64'));
  };
  return { live, me, turns: n => { for (let i = 0; i < n; i++) step(12_000); } };
}
const item = q => [Number(q.doneAt), Number(q.kind), Number(q.arg), Number(q.delta)];

test('R1 the record\'s queue is the world\'s queue, item by item (a building that lifts a Mint and the walls among them); the read leaves the lift on the world\'s item', async () => {
  const { live, me, turns } = await joined(0);
  turns(200);
  const K = () => live.testPlay.kernel();
  assert.equal(live.order('Build', { item: 3, tile: live.plots().options[3][0] }, null).ok, true);
  turns(60);
  assert.equal(live.order('Build', { item: 4, tile: live.plots().options[4].find(o => o.parts.adjacency >= 1) ?? live.plots().options[4][0] }, null).ok, true);
  turns(80);
  // a Mine beside the Mint: its own +bonus in `delta`, the Mint's +1 gold as `also` (the world's own field)
  const spot = live.plots().options[3].find(o => o.lift?.Gold >= 1);
  assert.ok(spot, 'a tile for a Mine beside the Mint');
  assert.equal(live.order('Build', { item: 3, tile: spot }, null).ok, true);
  const k = K(), mine = k.queue.find(q => q && Array.isArray(q.also));
  assert.ok(mine, 'the queued Mine carries the lift');
  assert.equal(mine.kind, R.QK.PRODUCTION);
  assert.equal(mine.arg, R.BUILDINGS[3].resource);
  assert.ok(mine.delta > 0 && mine.doneAt > 0);
  const h = me();
  assert.equal(h.queue.length, k.queue.length);
  k.queue.forEach((q, i) => assert.deepEqual(item(h.queue[i]), q ? item(q) : [0, 0, 0, 0], `queue slot ${i}`));
  assert.ok(h.queue.some(q => Number(q.doneAt) === mine.doneAt && Number(q.arg) === mine.arg && Number(q.delta) === mine.delta), 'the lifting Mine is in the record, with its own amount');
  // two more reads: the world's item still carries its lift, and the Mint gets it when the Mine is done
  me(); me();
  assert.deepEqual(K().queue.find(q => q && q.doneAt === mine.doneAt)?.also, mine.also, 'a read of the record takes nothing from the world\'s item');
  const gold0 = K().production[R.RES.Gold];
  turns(120);
  assert.equal(K().production[R.RES.Gold] - gold0, spot.lift.Gold * R.MILLI, 'the Mint\'s lift arrives with the Mine');
  // the walls: an item of another kind, in the record with its own kind (not a building's)
  const v = live.summary().me.village, w = live.order('Build', { item: 6 }, { p: v[0], q: v[1] });
  assert.equal(w.ok, true, JSON.stringify(w));
  const k2 = K(), h2 = me(), wall = k2.queue.find(q => q && q.kind === R.QK.WALLS);
  assert.ok(wall, 'the walls are queued');
  k2.queue.forEach((q, i) => assert.deepEqual(item(h2.queue[i]), q ? item(q) : [0, 0, 0, 0], `queue slot ${i} (walls)`));
  assert.ok(h2.queue.some(q => Number(q.kind) === R.QK.WALLS && Number(q.doneAt) === wall.doneAt && Number(q.delta) === wall.delta), 'the walls item keeps its kind');
});

test('R2 an exploration under way and a march out are in the record as the world holds them; /h/me answers 200 every turn until they are settled', async () => {
  const { live, me, turns } = await joined(0);
  turns(400);
  const S = () => live.summary().me, home = () => ({ p: S().village[0], q: S().village[1] });
  // Scouts to explore, Spearmen to march
  const tr = live.order('Train', { unit: R.SCOUT, n: 100 }, null);
  assert.equal(tr.ok, true, JSON.stringify(tr));
  assert.equal(live.order('Train', { unit: 0, n: 100 }, null).ok, true);
  const sc = live.order('Muster', { unit: R.SCOUT, troops: 100, tile: S().tile }, home());
  assert.equal(sc.ok, true, JSON.stringify(sc, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
  turns(3);
  const sp = live.order('Muster', { unit: 0, troops: 100, tile: S().tile }, home());
  assert.equal(sp.ok, true);
  turns(3);
  assert.equal(me().explore.state, 0, 'no exploration yet');
  // one tile next to the village, not yet explored
  let ex = null, tile = null;
  for (let x = 0; x < 61 && !ex?.ok; x++) { ex = live.order('Explore', { host_id: sc.host, n: 1, tiles: [x] }, home()); tile = x; }
  assert.equal(ex.ok, true, 'a tile beside the village to explore');
  const h = me();
  assert.equal(Number(h.explore.state), 1);
  assert.equal(BigInt(h.explore.host), BigInt(sc.host));
  assert.deepEqual([Number(h.explore.p), Number(h.explore.q)], [home().p, home().q]);
  assert.equal(Number(h.explore.tiles[0]), tile);
  assert.equal(S().explore !== null, true);
  // the Spearmen march one tile off
  const dest = [...Array(61).keys()].map(t => ({ ...home(), tile: t })).find(d => d.tile !== S().tile && live.testPlay.march(sp.host, d).ok);
  assert.ok(dest, 'a tile of the province the host can march to');
  const h1 = me(), out = h1.transit.filter(x => Number(x.state) !== 0);
  assert.equal(out.length, 1, 'one march out in the record');
  assert.equal(BigInt(out[0].hostId), BigInt(sp.host));
  assert.equal(Number(out[0].state), R.TS.DEPARTED);
  assert.deepEqual([Number(out[0].originP), Number(out[0].originQ), Number(out[0].originTile)], [home().p, home().q, S().tile]);
  assert.equal(Number(h1.explore.state), 1, 'the exploration still stands beside the march');
  // every turn until both are settled: 200
  for (let i = 0; i < 40; i++) { turns(1); me(); }
});
