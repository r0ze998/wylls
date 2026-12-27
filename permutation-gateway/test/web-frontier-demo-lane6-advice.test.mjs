// What the demo's next-step button may recommend (lane 6, playtest problem 2 of 2026-12-26: on 68 % of the turns it led to
// an order that could not be given). The world itself says what can be ordered now and, for the rest, in how many turns and
// why (demo/src/demoadvice.mjs, liveworld.mjs `advice`). Here: what it calls possible is accepted and what it calls
// impossible is refused, over whole matches; and the turns it promises come true when nothing else is ordered.
// Keyless: the keyless viewer, no server, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { adviceOf } from '../demo/src/demoadvice.mjs';
import * as R from '../screens/rules.mjs';

let seq = 0;
const step = async (port, orders = []) => { const T = port.state().match.turn; return port.submit({ requestId: `lane6-advice-${String(++seq).padStart(6, '0')}`, turn: T, orders, commit: true }); };

test('over whole matches: what is called possible is accepted, what is called impossible is refused', async () => {
  let asked = 0, marched = 0;
  for (const [seed, nation] of [[1, 0], [2, 3], [5, 5]]) {
    const { live, port } = await createHeadlessMatch({ seed, nation });
    for (let k = 0; k < 74 && !live.goal().result; k++) {
      const a = live.advice(adviceOf), me = live.summary().me, home = { p: me.village[0], q: me.village[1] };
      assert.equal(a.turn, live.summary().turn);
      // a different kind of order each turn, so that stores, slots and hosts are sometimes there and sometimes not
      if (k % 5 === 0) for (const x of a.builds) {
        const r = live.order('Build', { item: x.item, dry: true }, home);
        assert.equal(r.ok === true, x.ok, `turn ${k}, item ${x.item}: ${JSON.stringify(x)} but ${JSON.stringify(r)}`); asked++;
      }
      const m = a.march;
      if (m.ok) {
        const c = live.goal().castles.filter(x => x.nation !== nation)[k % 5], r = live.testPlay.march(m.host, { p: c.p, q: c.q, tile: c.tile });
        assert.ok(r.ok || r.code === 'Path', `turn ${k}: a host said to be ready was refused: ${JSON.stringify(r)}`); if (r.ok) marched++;
      } else for (const h of me.hosts.filter(x => x.unit < 6)) {
        const c = live.goal().castles.find(x => x.nation !== nation), r = live.testPlay.march(h.id, { p: c.p, q: c.q, tile: c.tile });
        assert.equal(r.ok, false, `turn ${k}: no host was said to be ready, and one marched`);
      }
      // (one order a turn: two that are possible each alone may not be possible together)
      const b = a.builds.find(x => x.ok && x.item === k % 6);
      const orders = a.muster.ok ? [{ kind: 'muster', unit: a.muster.unit, troops: a.muster.n, tile: me.tile }] : a.train.ok && k % 3 === 0 ? [{ kind: 'train', unit: 0, n: a.train.n }] : b ? [{ kind: 'build', item: b.item }] : [];
      const r = await step(port, orders);
      assert.deepEqual(r.refused, [], `turn ${k}: ${JSON.stringify(r.refused)} of ${JSON.stringify(orders)}`);
      asked += orders.length;
    }
  }
  assert.ok(asked > 200 && marched > 15, `${asked} orders asked, ${marched} marches`);
});

test('the turns it promises come true when nothing else is ordered, and the reason is the one that holds until then', async () => {
  for (const [seed, nation] of [[1, 1], [3, 4]]) {
    const { live, port } = await createHeadlessMatch({ seed, nation });
    // spend: the first building (up within the turn), then as many as there are slots, and troops
    const a0 = live.advice(adviceOf);
    assert.ok(a0.builds.some(x => x.ok) && a0.train.ok);
    await step(port, [{ kind: 'build', item: 1 }]);
    await step(port, [{ kind: 'build', item: 2 }, { kind: 'build', item: 0 }, { kind: 'train', unit: 0, n: 100 }]);
    const a = live.advice(adviceOf);
    assert.equal(a.queue.free, false);
    const promised = a.builds.filter(x => !x.ok && x.turns !== null);
    assert.ok(promised.length >= 5 && promised.some(x => x.why === 'queue') && promised.every(x => x.turns >= 1), JSON.stringify(a.builds));
    const t0 = a.turn;
    for (let k = 0; k < 40; k++) {
      const now = live.advice(adviceOf);
      for (const p of promised) {
        // (a promise names the turn from whose first second on it can be ordered: what is ready in the middle of a turn can
        //  be ordered in the rest of that turn already, never later than promised)
        const x = now.builds.find(y => y.item === p.item), due = t0 + p.turns;
        if (now.turn < due - 1) { assert.equal(x.ok, false, `item ${p.item} on turn ${now.turn}, promised for ${due}`); assert.equal(now.turn + x.turns, due, 'the promise does not move'); }
        else if (now.turn >= due) assert.equal(x.ok, true, `item ${p.item} was promised for turn ${due}, and on ${now.turn} it is refused: ${JSON.stringify(x)}`);
      }
      await step(port);
    }
  }
});

test('a host: forming, on the road, resting and short of stamina are told apart, with the turn it can march on', () => {
  const village = { ...R.foundHolding(0, 0), plots: undefined, reserve: [0, 0, 0, 0, 0, 0, 0, 0], tile: 0 };
  const h = o => ({ id: '1', unit: 0, troops: 200, forming: false, busy: false, stamina: 120, readyBell: 0, fromBell: 0, ...o });
  const of = (hosts, marches = [], left = 60) => adviceOf({ R, village, faction: 0, now: 6_000, bell: 10, startOf: b => b * 600, left, order: () => ({ ok: false, code: 'Insufficient' }), hosts, marches, depart: 54 });
  assert.deepEqual(of([]).march, { ok: false, host: null, turns: null, why: 'none', hosts: 0 });
  assert.deepEqual(of([h({})]).march, { ok: true, host: '1', turns: 0, why: null, hosts: 1 });
  assert.deepEqual(of([h({ forming: true, fromBell: 11 })]).march, { ok: false, host: '1', turns: 1, why: 'forming', hosts: 1 });
  assert.deepEqual(of([h({ stamina: 50 })]).march, { ok: false, host: '1', turns: 4, why: 'stamina', hosts: 1 });
  assert.deepEqual(of([h({ readyBell: 13, stamina: 53 })]).march, { ok: false, host: '1', turns: 3, why: 'resting', hosts: 1 });
  assert.deepEqual(of([h({ readyBell: 13, stamina: 48 })]).march, { ok: false, host: '1', turns: 6, why: 'stamina', hosts: 1 }, 'resting and short of stamina: the later of the two');
  assert.deepEqual(of([h({})], [{ host: '1', arriveBell: 15 }]).march, { ok: false, host: '1', turns: 5, why: 'road', hosts: 1 });
  assert.deepEqual(of([], [{ host: '9', arriveBell: 12 }]).march, { ok: false, host: '9', turns: 2, why: 'road', hosts: 0 }, 'a host that left with all its troops is on the road');
  // the strongest of two that can go; the soonest of two that cannot; nothing is promised past the end; scouts do not count
  assert.equal(of([h({}), h({ id: '2', troops: 900 })]).march.host, '2');
  assert.equal(of([h({ stamina: 20 }), h({ id: '2', stamina: 53 })]).march.host, '2');
  assert.deepEqual([of([h({ stamina: 20 })], [], 10).march.turns, of([h({ unit: 6 })]).march.why], [null, 'none']);
});

// (the built page on a phone, 2026-12-26: for the first second or two of every turn "Order not sent" gave way to the guide's step and
//  came back; the page's own check pressed in that moment, the building list opened and the unsent march was dropped)
test('within a turn nothing that can be ordered comes and goes: for the first minute of each the province still settles the last one', async () => {
  const { live, step: wait } = await createHeadlessMatch({ seed: 1, nation: 0 }), me = live.summary().me, home = { p: me.village[0], q: me.village[1] };
  assert.ok(live.order('Train', { unit: 0, n: 400 }, null).ok && live.order('Muster', { unit: 0, troops: 300, tile: me.tile }, home).ok);
  wait(12_000); wait(12_000);
  const seen = new Set();
  let shut = 0;
  // three turns of 12 s, looked at every 0.4 s (20 s of the world)
  for (let k = 0; k < 90; k++) {
    const a = live.advice(adviceOf);
    seen.add(JSON.stringify([a.march, a.muster, Object.values(a.hosts)]));
    if (live.order('Muster', { unit: 0, troops: 100, tile: me.tile, dry: true }, home).code === 'NotResident') shut++;
    wait(400);
  }
  assert.ok(shut >= 6 && shut < 20, `the first minute of every turn was met: ${shut} of 90 looks`);
  assert.deepEqual([...seen].map(x => JSON.parse(x).map(y => y.ok ?? y[0].ok)), [[true, true, true]]);
});

test('the page has the advice from its one late chunk: no part of the first load, and asked for once more after a failed fetch', async () => {
  const src = f => readFileSync(new URL(f, import.meta.url), 'utf8'), dir = '../demo/src/';
  assert.match(src(`${dir}pathfx-lazy.mjs`), /^export \{ adviceOf \} from '\.\/demoadvice\.mjs';$/m);
  assert.equal((await import('../demo/src/pathfx-lazy.mjs')).adviceOf, adviceOf);
  for (const f of readdirSync(new URL(dir, import.meta.url)).filter(f => f.endsWith('.mjs') && f !== 'pathfx-lazy.mjs')) assert.doesNotMatch(src(dir + f), /(?:from |import\()'[^']*demoadvice\.mjs'/, f);
  assert.doesNotMatch(src('../screens/liveworld.mjs'), /(?:from |import\()'[^']*demoadvice\.mjs'/, 'the world\'s bundle, which every visitor waits for');
  // the card and the button take it from the shared loader, and stand as they did before there was advice when it cannot be had
  assert.match(src(`${dir}goalhud.mjs`), /advice = live\?\.advice && pathMods\?\.adviceOf \? live\.advice\(pathMods\.adviceOf\) : null;/);
  assert.match(src(`${dir}nextbtn.mjs`), /pathFxChunk\(\)\.then\(x => \{ adviceOf = x\.adviceOf; \}, \(\) => \{/);
  assert.match(src(`${dir}nextbtn.mjs`), /adviceNow = live\?\.advice && adviceOf \? live\.advice\(adviceOf\) : null;/);
});
