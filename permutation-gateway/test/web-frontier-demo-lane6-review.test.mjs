// WHAT THE OWN REVIEW OF LANE 6 FOUND (2026-12-26): places where the new advice, the next-step button and the castle warning
// said something that was not so. Keyless: the keyless viewer, no server, no browser.
//   - a refused order counted as following the suggestion; an attack on the village stood back like an idle hint;
//   - the guide's prompt went away though the button passed nothing over, or was not on the screen itself;
//   - an arrived host "arrives in 1 turn", a rested host "resting" while all four march records are in use, a scout's march
//     told as the host's; a village out of orders for a moment told that it cannot build before the war ends;
//   - a host that comes under a pact announced as an enemy; a host ordered away still counted as the castle's guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { adviceOf } from '../demo/src/demoadvice.mjs';
import * as R from '../screens/rules.mjs';
import * as N from '../demo/src/nextbtn.mjs';
import { startCan, startRow, TEXT } from '../demo/src/goalhud.mjs';

let seq = 0;
const step = async (port, orders = []) => port.submit({ requestId: `lane6-review-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders, commit: true });
const village = () => ({ ...R.foundHolding(0, 0), plots: undefined, reserve: [0, 0, 0, 0, 0, 0, 0, 0], tile: 0 });
const h = o => ({ id: '1', unit: 0, troops: 200, forming: false, busy: false, stamina: 120, readyBell: 0, fromBell: 0, open: true, ...o });
const of = (hosts, marches = [], o = {}) => adviceOf({ R, village: village(), faction: 0, now: 6_000, bell: 10, startOf: b => b * 600, left: 60, order: () => ({ ok: false, code: 'Insufficient' }), hosts, marches, depart: 54, ...o });
const short = m => [m.ok, m.host, m.turns, m.why];

test('a march: until it arrives; then until its arrival is counted; never a scout\'s', () => {
  const m = (o = {}) => ({ host: '1', unit: 0, arriveBell: 12, settles: 14, ...o });
  assert.deepEqual(short(of([h({})], [m()]).march), [false, '1', 2, 'road']);
  assert.deepEqual(short(of([h({})], [m({ arriveBell: 10, settles: 12 })]).march), [false, '1', 2, 'result'], 'it has arrived');
  assert.deepEqual(short(of([], [m({ arriveBell: 9, settles: 11 })]).march), [false, '1', 1, 'result']);
  assert.deepEqual(short(of([h({ stamina: 44 })], [m({ host: '6', unit: 6 })]).march), [false, '1', 10, 'stamina'], 'a scout two turns away is no host to march with');
  assert.deepEqual(short(of([], [m({ host: '7', unit: 7 })]).march), [false, null, null, 'none']);
});

test('every march record in use: a rested host waits for the first to be free, not for one turn on every turn', () => {
  const four = [18, 20, 21, 22].map((a, i) => ({ host: String(i + 2), unit: 0, arriveBell: a, settles: a + 2 }));
  const a = of([h({})], four, { free: false });
  assert.deepEqual(a.hosts['1'], { ok: false, turns: 10, why: 'slots' });
  assert.deepEqual(short(a.march), [false, '2', 8, 'road']);
  assert.deepEqual(of([h({ open: false })]).hosts['1'], { ok: false, turns: 1, why: 'result' }, 'its province is still settling the last turn');
});

test('in the world: after a march the turns it says run down to the turn the host can be ordered again', async () => {
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 });
  await step(port, [{ kind: 'train', unit: 0, n: 300 }]);
  for (let k = 0; k < 12 && !live.advice(adviceOf).march.ok; k++) { const a = live.advice(adviceOf), me = live.summary().me; await step(port, a.muster.ok ? [{ kind: 'muster', unit: 0, troops: a.muster.n, tile: me.tile }] : []); }
  const id = live.advice(adviceOf).march.host, c = live.goal().castles.find(x => x.nation === 0);
  assert.equal(live.testPlay.march(id, { p: c.p, q: c.q, tile: c.tile }).ok, true);
  const said = [];
  for (let k = 0; k < 20; k++) {
    const x = live.advice(adviceOf).hosts[id]; said.push(x);
    if (!x || !['road', 'result'].includes(x.why)) break;
    await step(port);
  }
  const away = said.filter(x => ['road', 'result'].includes(x?.why)), text = JSON.stringify(said);
  assert.ok(away.length >= 3 && away.some(x => x.why === 'result'), text);
  for (const why of ['road', 'result']) { const xs = away.filter(x => x.why === why).map(x => x.turns); assert.deepEqual(xs, xs.map((_, i) => xs.length - i), `${why}: ${text}`); }
});

test('out of orders for the moment: said so, with the turn it ends — never "not possible before the war ends"', async () => {
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 });
  await step(port);
  const me = live.summary().me, home = { p: me.village[0], q: me.village[1] };
  for (let k = 0; k < 500 && live.order('Harvest', {}, home).ok; k++);
  assert.equal(live.order('Harvest', { dry: true }, home).code, 'Bucket');
  const a = live.advice(adviceOf), library = startCan(a, 'science');
  assert.ok(!library.ok && library.turns >= 1 && !a.train.ok && a.train.turns >= 1, JSON.stringify([library, a.train]));
  assert.ok(a.builds.filter(x => x.turns !== null).length >= 5 && a.builds.some(x => x.why === 'orders'), JSON.stringify(a.builds));
  const part = { started: true, known: 0, techs: [{ pledged: 0 }], share: 0, onRoad: 0 };
  const row = (l, can) => startRow('science', part, TEXT[l], false, true, can);
  assert.match(row('en', { ok: false, turns: 1, why: 'orders', res: null }), /in 1 turn: too many orders at once</);
  assert.match(row('ja', { ok: false, turns: 1, why: 'orders', res: null }), /あと1ターン：一度に出せる命令を使い切りました</);
  // (no tile for it now: nothing is promised, and nothing is denied for the whole war)
  assert.match(row('en', { ok: false, turns: null, why: 'rule', res: null }), />not possible now</);
  assert.match(row('ja', { ok: false, turns: null, why: 'rule', res: null }), />いまは建てられません</);
  assert.match(row('en', { ok: false, turns: null, why: 'stores', res: 5 }), />not possible before the war ends</);
  const turns = library.turns;
  for (let k = 0; k < turns; k++) await step(port);
  assert.equal(live.order('Harvest', { dry: true }, home).ok, true, 'the turn it promised');
});

test('the new reasons fit the button in both languages', () => {
  for (const [l, max] of [['en', 38], ['ja', 20]]) for (const [what, why, k] of [['march', 'result', 12], ['march', 'slots', 12], ['march', 'orders', 9], ['build', 'orders', 9], ['train', 'orders', 9]]) {
    const s = N.NEXT_TEXT[l].wait(what, k, N.NEXT_TEXT[l].why[why]());
    assert.ok(s.length <= max && !/undefined/.test(s), `${s.length}: ${s}`);
  }
});

test('only an order the world took follows a suggestion', () => {
  assert.equal(N.takenOrders([{ name: 'ResearchPledge', ok: false, code: 'Bucket' }, { name: 'Build', ok: true }, { name: 'PlotChoose', ok: true }, { name: 'Train', ok: false }]), 1);
  assert.equal(N.takenOrders(undefined), 0);
  const src = readFileSync(new URL('../demo/src/nextbtn.mjs', import.meta.url), 'utf8');
  assert.match(src, /ordersNow = takenOrders\(live\?\.orders\)/);
});

test('an attack on the village stands first as long as it lasts, and the next one anew', () => {
  const G = { posted: 95, turn: 100, player: 2, castles: [], war: { T: 5, rules: {} } };
  const items = bell => [{ kind: 'incoming', short: 'Attack', p: 0, q: 0, bell }];
  const first = (t, bell, mem) => N.standDown(N.nextSteps({ ...G, turn: t }, { joined: true, items: items(bell), paths: [], guess: null, secsLeft: 7, name: String }), mem, t)[0];
  const mem = {};
  assert.deepEqual([100, 101, 102, 103, 104, 105].map(t => first(t, 106, mem).sub), Array(6).fill('incoming'));
  assert.notEqual(first(106, 106, {}).id, first(106, 109, {}).id);
});

test('the guide\'s prompt goes only when the button passes its step over, and is on the screen to say so', () => {
  const G = { posted: 95, turn: 100, player: 2, castles: [], war: { T: 5, rules: {} } }, guide = { act: 'ob-go', data: {}, short: 'Open the build list' };
  const a = ok => ({ builds: [{ item: 0, ok, turns: ok ? 0 : 5, why: ok ? null : 'queue' }], queue: { free: ok }, train: { ok: false, turns: null }, muster: { ok: false }, march: { ok: false, turns: null }, hosts: {} });
  const page = o => ({ joined: true, guide, guideKind: 'build', advice: a(false), ...o });
  assert.equal(N.guideStoodDown(G, page()), true);
  assert.deepEqual([N.guideStoodDown({ ...G, posted: null }, page()), N.guideStoodDown({ ...G, result: { state: 'won' } }, page()), N.guideStoodDown(G, page({ advice: a(true) })), N.guideStoodDown(G, page({ advice: null })), N.guideStoodDown(G, page({ guide: null })), N.guideStoodDown(null, page())], Array(6).fill(false));
  const src = readFileSync(new URL('../demo/src/nextbtn.mjs', import.meta.url), 'utf8');
  assert.match(src, /body:has\(#war-next\[data-nb-guide="passed"\]:not\(\[hidden\]\):not\(\.nb-compact\)\)/);
});

test('a host that comes under a pact is not announced as an enemy', async () => {
  let came = 0;
  for (const [seed, nation] of [[1, 0], [1, 3], [2, 1], [4, 2], [6, 5], [9, 4], [3, 0], [5, 1]]) {
    const { live, port } = await createHeadlessMatch({ seed, nation }), warned = new Map();
    for (let k = 0; k < 60 && !live.goal().result; k++) {
      const g = live.goal();
      for (const x of g.inbound ?? []) {
        warned.set(x.nation, x.arrive);
        assert.ok(!g.pact.pacts.some(p => [p.a, p.b].includes(nation) && [p.a, p.b].includes(x.nation) && x.arrive < p.end), `seed ${seed}, turn ${g.turn}: ${JSON.stringify(x)} is a partner's`);
        for (const kind of ['truce', 'ally']) await live.relay('POST', '/gw/f/sample/pact', { op: 'offer', to: x.nation, kind, ...(kind === 'ally' ? { share_pct: 50 } : {}) });
      }
      for (const p of g.pact.pacts) { const n = p.a === nation ? p.b : p.b === nation ? p.a : null; if (n !== null && warned.get(n) >= g.turn && warned.get(n) < p.end) { came++; warned.delete(n); } }
      await step(port);
    }
  }
  assert.ok(came > 0, 'no pact was made with a nation on its way');
});

test('a host ordered away does not count as the castle\'s guard', async () => {
  let seen = 0;
  for (const [seed, nation] of [[1, 0], [1, 3], [2, 1], [4, 2], [6, 5], [9, 4], [3, 0], [5, 1]]) {
    const { live, port } = await createHeadlessMatch({ seed, nation }), own = () => live.goal().castles.find(c => c.nation === nation);
    await step(port, [{ kind: 'train', unit: 0, n: 100 }]);
    let there = false;
    for (let k = 0; k < 70 && !live.goal().result && own().holder === nation; k++) {
      const a = live.advice(adviceOf), me = live.summary().me, c = own(), x = (live.goal().inbound ?? []).find(y => y.castle.nation === nation);
      const host = me.hosts.find(y => y.unit === 0);
      if (there && x && a.march.ok) {
        assert.equal(live.testPlay.march(a.march.host, { p: me.village[0], q: me.village[1], tile: me.tile }).ok, true);
        const y = live.goal().inbound.find(z => z.host === x.host);
        assert.equal(y.guard, x.guard - host.troops, `seed ${seed}: ${JSON.stringify([x, y, host])}`);
        seen++; break;
      }
      if (!there && a.march.ok) there = live.testPlay.march(a.march.host, { p: c.p, q: c.q, tile: c.tile }).ok;
      await step(port, a.muster.ok && !host ? [{ kind: 'muster', unit: 0, troops: a.muster.n, tile: me.tile }] : []);
    }
  }
  assert.ok(seen > 0, 'no host stood on a castle about to be attacked');
});
