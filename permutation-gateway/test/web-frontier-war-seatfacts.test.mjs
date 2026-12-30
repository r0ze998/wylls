// What a held seat in the open tab is told before it orders (demo/src/seatfacts.mjs), held against what the world then
// does: the turn a march leaves and arrives, the marches that come to nothing, the pact buttons, the battles. And what it
// is NOT told: anything that belongs to the person playing at the page. Keyless: nothing is signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive, LIVE } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { PERSONA_WAR } from '../screens/personaworld.mjs';
import { kernel } from '../screens/kernel.mjs';
import { createSeatFacts, SEAT_MARCH, tellable } from '../demo/src/seatfacts.mjs';
import { seatView } from '../demo/src/seatview.mjs';
import { startSeatBridge } from '../demo/src/seatbridge.mjs';
import { createPaths } from '../screens/warport-paths.mjs';
import { actionBody, createTabMcp, scanSeat } from '../mcp/tab-mcp.mjs';
import { hostParts } from '../../permutation-server/web/frontier/faddr.mjs';
import { createServer } from 'node:http';

const TURN = 12_000;
async function world({ seed = 1, seat = 1, nation = 0, war = true } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    seed, war, pacts: attachPacts });
  live.seen();
  const step = (ms = TURN) => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null)?.ok);
  const post = body => live.relay('POST', '/gw/f/sample/pact', body).then(r => r.body);
  if (seat !== null) assert.equal((await post({ op: 'hold', nation: seat })).ok, true);
  const F = seat === null ? null : createSeatFacts({ live, K: kernel(), seat });
  const pace = () => live.seatPace(seat);
  const view = () => seatView({ goal: live.goal(), summary: live.summary(), seat, log: live.pactLog(), pace: pace(), facts: F.facts({ pace: pace() }) });
  const turn = () => live.goal().turn - live.goal().posted;
  return { live, step, post, F, view, pace, turn, order: body => post({ op: 'seat', nation: seat, ...body }) };
}

test('the numbers written out for the page are the world\'s own', () => {
  assert.deepEqual({ ...SEAT_MARCH }, { base: PERSONA_WAR.marchBase, perTurn: PERSONA_WAR.marchPerTurn, min: PERSONA_WAR.minTroops, stepAt: LIVE.NPC_AT });
});

test('every march leaves, arrives or fails as it was told before it was sent', { timeout: 300_000 }, async () => {
  let ok = 0, path = 0, i = 0;
  for (const [seed, seat] of [[1, 1], [1, 2], [2, 5]]) {
    const w = await world({ seed, seat }), told = [];
    w.step(seed * 2_500);   // (another moment of the turn in each world: before and after the turn's orders are carried out)
    while (!w.live.goal().result) {
      const v = w.view();
      if (v.match.turn >= v.you.nextMarchTurn) {
        const m = v.marches[(i += 5) % v.marches.length], why = w.F.refuse(m.order);
        assert.equal(m.ok, why === null, 'the list and the check before sending agree');
        // (sent all the same: the world must agree)
        assert.equal((await w.order({ do: 'march', ...m.order })).ok, true);
        told.push({ turn: v.match.turn, m, troops: v.you.marchTroops });
      } else assert.ok(v.marches.every(m => !m.ok && ['Path', 'Full', 'Shielded', 'ArrivalTaken', v.match.turn < 8 ? 'TooEarly' : 'Cooldown'].includes(m.reason)), JSON.stringify(v.marches));
      w.step();
    }
    const posted = w.live.goal().posted, done = w.live.war.personas().log.filter(x => x.nation === seat && x.what === 'seat');
    assert.ok(done.length >= told.length - 1);
    done.forEach((x, k) => {
      const { m, troops } = told[k];
      if (!x.ok) { path++; assert.equal(m.ok, false); assert.equal(m.reason, x.code); return; }
      ok++;
      assert.ok(m.ok, JSON.stringify(m));
      assert.deepEqual([m.departTurn, m.arriveTurn, troops], [x.bell - posted, x.arrive - posted, x.troops], JSON.stringify([told[k], x]));
    });
  }
  assert.ok(ok >= 30 && path >= 3, `${ok} left, ${path} could not`);
});

test('nothing of the person\'s own reaches the seat, and no nation is told of in another way than the rest', { timeout: 120_000 }, async () => {
  const a = await world({ seed: 4, seat: 2 }), b = await world({ seed: 4, seat: 2 });
  for (let i = 0; i < 14; i++) { a.step(); b.step(); }
  assert.deepEqual(a.view(), b.view(), 'the same world');
  // what the person of world b does for themselves
  assert.equal((await b.post({ op: 'vote', to: 3 })).ok, true);
  const say = (path, body) => b.live.relay('POST', path, body).then(r => r.body);
  await say('/gw/f/sample/council', { vote: 4 });
  await say('/gw/f/sample/research', { tech: 0, amount: 1 });
  assert.equal(b.live.goal().pact.exileVote.mine, 3);
  assert.equal(b.live.goal().diplomacy.pledge.vote, 4);
  assert.deepEqual(b.view(), a.view(), 'the seat reads the same');
  const v = b.view(), keys = new Set();
  (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) { keys.add(k); walk(y); } })({ ...v, you: null });
  for (const k of ['mine', 'player', 'viewer', 'leaning', 'opinions', 'opinion', 'pledge', 'pledged', 'stores', 'inbound', 'risk', 'delivered', 'cost', 'loot', 'rulers', 'personas', 'stop']) assert.ok(!keys.has(k), k);
  for (const x of v.castles) assert.ok(Array.isArray(x.standing));
  assert.equal(v.ways.science.known.length, 6);
  assert.ok(v.ways.economy.share.every(Number.isFinite), 'a share for each of the six');
  assert.deepEqual(scanSeat(v), []);
});

test('the pact buttons and offers say what the world will answer; a refused order comes back as news with its reason', { timeout: 120_000 }, async () => {
  const w = await world({ seed: 3, seat: 1 });
  const find = (v, op, to) => v.diplomacy.allowed.find(x => x.op === op && x.to === to);
  let v = w.view();
  assert.deepEqual(find(v, 'ally', 2), { op: 'ally', to: 2, ok: false, reason: 'TooEarly' });
  assert.equal(v.diplomacy.exileVote.open, false);
  await w.order({ do: 'offer', to: 2, kind: 'ally', share_pct: 35 });
  w.step(); w.step();
  v = w.view();
  assert.deepEqual(v.news.filter(x => x.kind === 'order-refused').map(x => [x.order, x.reason]), [['offer', 'TooEarly']]);
  while (w.turn() < 10) w.step();
  v = w.view();
  assert.equal(find(v, 'ally', 2).ok, true);
  assert.equal(v.diplomacy.exileVote.open, true);
  assert.equal(v.diplomacy.allowed.length, 25, 'five choices for each of the other five, the person\'s nation as any other');
  assert.equal((await w.order({ do: 'vote', to: 3 })).ok, true);
  await w.order({ do: 'offer', to: 2, kind: 'ally', share_pct: 35 });
  w.step(); w.step(100);
  v = w.view();
  assert.deepEqual(v.diplomacy.offersFromYou.map(o => [o.to, o.kind, o.expiresTurn > v.match.turn]), [[2, 'ally', true]]);
  assert.equal(find(v, 'ally', 2).reason, 'Pending');
  assert.equal(v.news.filter(x => x.kind === 'order-refused').length, 1, 'the vote and the offer were taken');
  for (const p of v.diplomacy.pacts) assert.ok(p.endTurn <= 60, 'turns of the match, not of the world');
});

test('every army that arrived is told of, with what became of it, and nobody else\'s battle is', { timeout: 200_000 }, async () => {
  const w = await world({ seed: 1, seat: 3 });
  let i = 0;
  while (!w.live.goal().result) {
    const v = w.view(), ready = v.marches.filter(m => m.ok);
    if (ready.length) { const m = ready[(i += 3) % ready.length]; assert.equal((await w.order({ do: 'march', ...m.order })).ok, true); w.F.took(m.order); }
    w.step();
  }
  for (let k = 0; k < 3; k++) w.step();
  const v = w.view(), posted = w.live.goal().posted, done = w.live.war.personas().log.filter(x => x.nation === 3 && x.what === 'seat' && x.ok && x.arrive - posted <= v.match.turn - 3);
  const own = v.news.filter(x => x.kind === 'battle' || x.kind === 'army-arrived');
  assert.ok(done.length >= 8);
  for (const x of done) assert.ok(own.some(n => n.turn === x.arrive - posted && n.at.p === x.dest.p && n.at.q === x.dest.q && n.at.tile === x.dest.tile), JSON.stringify(x));
  for (const n of own) { assert.ok(n.yours.length >= 1 && n.yours.every(y => y.fate)); assert.ok(!('loot' in n) && n.place !== 'stop'); }
  assert.ok(!v.news.some(x => x.kind === 'march-failed'));
});

test('news of the person\'s own is left out of what the seat reads', () => {
  const at = { p: 0, q: 1, tile: 7 }, won = { turn: 9, kind: 'battle', at, place: 'camp', yours: [], loot: { wood: 30 } };
  assert.deepEqual(tellable(won, 2), { turn: 9, kind: 'battle', at, place: 'camp', yours: [] });
  assert.deepEqual(tellable({ turn: 9, kind: 'army-arrived', at, place: 'stop', yours: [] }, 2), { turn: 9, kind: 'army-arrived', at, yours: [] });
  const taken = { turn: 9, kind: 'caravan-taken', a: 2, b: 0, at, goods: { iron: 5 }, loot: { iron: 2 } };
  assert.deepEqual(tellable(taken, 2), { turn: 9, kind: 'caravan-taken', a: 2, b: 0, at, goods: { iron: 5 } });
  assert.equal(tellable(taken, 3), null, 'another nation\'s caravan');
  assert.equal(tellable({ turn: 9, kind: 'something-new' }, 2), null, 'only the listed kinds');
});

/** The page's own side of the seat (seatbridge.mjs) on a real world, with a stand-in document. */
async function page(w, run) {
  const el = () => ({ style: {}, classList: { contains: () => false, toggle() {} }, setAttribute() {}, addEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ width: 0 }) });
  const btn = el(), box = { ...el(), querySelector: () => btn }, doc = { createElement: () => box, body: { appendChild() {} }, getElementById: () => null, defaultView: null };
  const had = globalThis.fetch;
  const t = startSeatBridge(doc, { world: () => w.live, search: '?bridge=41881', load: async ({ live, seat, marches }) => createSeatFacts({ live, K: kernel(), seat, marches }) });
  globalThis.fetch = async (path, init) => { const r = await w.live.relay('POST', path, JSON.parse(init.body)); return { json: async () => r.body }; };
  try { await run(t); } finally { t.stop(); globalThis.fetch = had; }
}

test('a march that comes to nothing is refused before it is sent and does not use up the turn to march', { timeout: 120_000 }, async () => {
  let seen = false;
  for (const seat of [2, 3, 4, 5]) {
    const w = await world({ seed: 1, seat: null });
    while (w.turn() < 8) w.step();
    await page(w, async t => {
      assert.equal((await t.claim(seat)).ok, true);
      const far = (await t.snapshot()).marches.find(m => m.reason === 'Path');
      const bad = await t.act({ do: 'march', p: 99, q: 99, tile: 3 });
      assert.deepEqual([bad.ok, bad.code], [false, 'BadData']);
      if (!far) return;
      seen = true;
      const r = await t.act({ do: 'march', p: far.order.p, q: far.order.q, tile: far.order.tile });
      assert.deepEqual([r.ok, r.code], [false, 'Path']);
      assert.equal(w.live.seatPace(seat).nextMarchTurn, 8, 'the turn to march is not used up');
      const near = (await t.snapshot()).marches.find(m => m.ok);
      assert.equal((await t.act({ do: 'march', p: near.order.p, q: near.order.q, tile: near.order.tile })).ok, true);
      w.step(); w.step(100);
      const way = (await t.snapshot()).you.onTheWay;
      assert.ok(way.some(x => x.dest?.p === near.order.p && x.dest.q === near.order.q && x.arriveTurn === near.arriveTurn), JSON.stringify([way, near]));
    });
  }
  assert.ok(seen, 'one of the four villages has a castle out of reach');
});

test('a joint attack\'s arrival is a turn of the match', { timeout: 120_000 }, async () => {
  const w = await world({ seed: 1, seat: null });
  while (w.turn() < 10) w.step();
  await page(w, async t => {
    await t.claim(1);
    // the person allies with the seat: one offers, the other accepts
    assert.equal((await w.post({ op: 'offer', to: 1, kind: 'ally', share_pct: 20 })).ok, true);
    const o = (await t.snapshot()).diplomacy.offersToYou[0];
    assert.deepEqual([o.from, o.kind, o.ok], [0, 'ally', true]);
    await t.act({ do: 'accept', offer: o.id });
    w.step(); w.step(100);
    const v = await t.snapshot();
    assert.ok(v.diplomacy.pacts.some(p => p.a === 0 && p.b === 1 && p.endTurn > v.match.turn && p.endTurn <= 60));
    assert.equal(v.diplomacy.allowed.find(x => x.op === 'joint' && x.to === 0).ok, true);
    assert.equal(v.diplomacy.allowed.find(x => x.op === 'extend' && x.to === 0).reason, 'NotDue');
    await t.act({ do: 'joint', to: 0, castle: 4, arriveTurn: v.match.turn + 6 });
    w.step(); w.step(100);
    const j = w.live.goal().pact.offers.find(x => x.from === 1 && x.kind === 'joint');
    assert.equal(j?.arrive - w.live.goal().posted, v.match.turn + 6);
  });
});

test('an army that was thrown back and came home is not the one that marches next: a new one goes, and it needs room', { timeout: 200_000 }, async () => {
  let seen = 0;
  for (const seat of [1, 2, 3]) {
    const w = await world({ seed: 1, seat }), own = () => w.live.summary().neighbours.find(x => x.nation === seat);
    let i = 0;
    while (!w.live.goal().result && !seen) {
      const v = w.view(), ready = v.marches.filter(m => m.ok), me = own();
      // (every army of the seat's at home has marched before: whatever stands there came back)
      const back = me.hosts.find(h => h.state === 1 && h.tile === me.tile && h.province[0] === me.village[0] && h.province[1] === me.village[1] && hostParts(h.id).seq > 1000 && v.news.some(n => (n.yours ?? []).some(y => y.host === h.id && y.fate === 'goes-home')));
      if (back) {
        seen++;
        const [p, q] = me.village, none = new Proxy(w.live, { get: (t, k) => (k === 'province' ? (a, b) => { const pv = t.province(a, b); return a === p && b === q ? { ...pv, entries: pv.entries.map(e => (e.state === 0 ? { ...e, state: 1, faction: 7 } : e)) } : pv; } : t[k]) });
        const G = createSeatFacts({ live: none, K: kernel(), seat });
        const list = G.facts({ pace: null }).marches.filter(m => m.reason !== 'Path');
        assert.ok(list.length && list.every(m => m.reason === 'Full'), JSON.stringify(list));
        assert.equal(G.refuse(list[0].order), 'Full');
      }
      if (ready.length) { const m = ready[(i += 3) % ready.length]; await w.order({ do: 'march', ...m.order }); w.F.took({ do: 'march', ...m.order }); }
      w.step();
    }
  }
  assert.ok(seen, 'an army came home in one of the three matches');
});

/** The seat allied with the person's nation, and the person's offer of a joint attack on `castle` waiting for its answer. */
async function jointOffered(w, t, seat, castle) {
  assert.equal((await w.post({ op: 'offer', to: seat, kind: 'ally', share_pct: 20 })).ok, true);
  await t.act({ do: 'accept', offer: (await t.snapshot()).diplomacy.offersToYou[0].id });
  w.step();
  assert.equal((await w.post({ op: 'joint', to: seat, castle, arrive: w.live.goal().turn + 6 })).ok, true);
  return (await t.snapshot()).diplomacy.offersToYou.find(o => o.kind === 'joint');
}

test('two armies of the seat\'s never go to one province for one turn: the joint attack\'s army counts, before and after it left', { timeout: 200_000 }, async () => {
  for (const first of ['accept', 'march']) {
    const w = await world({ seed: 1, seat: null });
    while (w.turn() < 10) w.step();
    await page(w, async t => {
      await t.claim(1);
      const castle = 4, o = await jointOffered(w, t, 1, castle), there = (await t.snapshot()).marches.find(m => m.nation === castle), march = { do: 'march', p: there.order.p, q: there.order.q, tile: there.order.tile };
      assert.equal(there.ok, true, JSON.stringify(there));
      const accept = { do: 'accept', offer: o.id };
      assert.equal((await t.act(first === 'accept' ? accept : march)).ok, true);
      if (first === 'accept') assert.equal((await t.snapshot()).marches.find(m => m.nation === castle).reason, 'ArrivalTaken');
      const second = await t.act(first === 'accept' ? march : accept);
      assert.deepEqual([second.ok, second.code], [false, 'ArrivalTaken']);
      w.step(); w.step(100);
      const way = (await t.snapshot()).you.onTheWay;
      assert.deepEqual(way.map(x => [x.dest?.p, x.dest?.q, x.dest?.tile]), [[march.p, march.q, march.tile]]);
      assert.equal(way[0].arriveTurn, there.arriveTurn);
      // (a turn later the other one can go: it arrives a turn later)
      assert.equal((await t.act(first === 'accept' ? march : accept)).ok, true);
      for (let k = 0; k < 12; k++) w.step();
      const own = (await t.snapshot()).news.filter(n => n.yours);
      assert.equal(own.length, 2, JSON.stringify(own));
      assert.ok(!(await t.snapshot()).news.some(n => n.kind === 'march-failed'));
    });
  }
});

test('after a reload the seat still knows where its armies were sent', { timeout: 120_000 }, async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'), kept = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) } });
  try {
    const w = await world({ seed: 1, seat: null });
    while (w.turn() < 8) w.step();
    let before;
    await page(w, async t => {
      await t.claim(1);
      const m = (await t.snapshot()).marches.filter(x => x.ok).sort((a, b) => b.arriveTurn - a.arriveTurn)[0];
      assert.equal((await t.act({ do: 'march', p: m.order.p, q: m.order.q, tile: m.order.tile })).ok, true);
      w.step(); w.step(100);
      before = await t.snapshot();
      assert.ok(before.you.onTheWay[0].dest);
    });
    await page(w, async t => { await t.claim(1); const v = await t.snapshot(); assert.deepEqual(v.you.onTheWay, before.you.onTheWay); assert.deepEqual(v.news, before.news); });
  } finally { if (had) Object.defineProperty(globalThis, 'sessionStorage', had); else delete globalThis.sessionStorage; }
});

test('science announced: a held seat is told who has, the turns each has held its castle since and the turn it wins at, as the page counts them', { timeout: 120_000 }, async () => {
  // (seed 2: Ember announces and loses its castle, and with it the count; Borealis holds its own for ten turns and wins on turn 75)
  const w = await world({ seed: 2, seat: 2 }), told = { 1: new Set(), 4: new Set() };
  assert.deepEqual(w.view().ways.science, { need: 3, holdTurns: 10, announced: [], known: [...w.live.goal().science.known] });
  while (!w.live.goal().result) {
    const g = w.live.goal(), { announced } = w.view().ways.science;
    assert.deepEqual(announced, g.science.announced.map(x => ({ nation: x.nation, heldTurns: x.held, winTurn: x.winAt === null ? null : x.winAt - g.posted })));
    for (const a of announced) { told[a.nation].add(a.winTurn); assert.equal(a.winTurn === null, g.castles.find(c => c.nation === a.nation).holder !== a.nation); }
    w.step();
  }
  const g = w.live.goal();
  assert.deepEqual([g.result.nations, g.result.paths.map(p => p.path), g.result.bell - g.posted], [[1], ['science'], 75]);
  assert.deepEqual([[...told[1]], [...told[4]]], [[75], [68, null]]);
  assert.deepEqual(scanSeat(w.view()), []);
});

test('where the technologies win at once — the classic demo\'s rule — nothing is told of an announcement, and the words say so', async () => {
  const w = await world({ seed: 2, seat: 2, war: { science: { holdBells: 0 } } });
  for (let k = 0; k < 5; k++) w.step();
  assert.equal(w.live.goal().science.announced, undefined);
  assert.deepEqual(w.view().ways.science, { need: 3, known: [...w.live.goal().science.known] });
  const { science } = createPaths({ live: w.live, seat: 2, posted: w.live.goal().posted }).paths(w.live.summary());
  assert.deepEqual(Object.keys(science), ['need', 'techs']);
  // (the classic demo itself tells no hold either, and its page offers no seat: only the War page loads the seat's bridge)
  const classic = (await world({ seed: 2, seat: null, war: false })).live.goal().science;
  assert.deepEqual([classic.rules.need, classic.rules.holdBells ?? 0, classic.announced], [3, 0, undefined]);
  const loads = readFileSync(new URL('../demo/src/page-app.mjs', import.meta.url), 'utf8').split('\n').filter(l => l.includes('./seatbridge.mjs'));
  assert.deepEqual(loads.map(l => l.startsWith('if (globalThis.document && WAR_PAGE) import(')), [true]);
  // (one bridge serves every page: what it says of the announcement holds only where the page tells holdTurns)
  const { instructions } = (await createTabMcp({ nation: 1 }).handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).result;
  assert.match(instructions, /learn the technologies, finish the great work/);
  assert.match(instructions, /Where ways\.science has holdTurns, the last technology only announces the win: .*own flag castle.*alliances and truces/);
});

test('without the facts (they could not be loaded) the seat plays on with the short state', async () => {
  const w = await world({ seat: null });
  const v = seatView({ goal: w.live.goal(), summary: w.live.summary(), seat: 1, log: [], pace: w.live.seatPace(1), facts: null });
  assert.equal(v.v, 1);
  assert.equal(v.marches, undefined);
  assert.equal(v.castles.length, 6);
  assert.deepEqual(scanSeat(v), []);
});

test('the bridge carries the fixed diplomacy only, and numbers the news once each', async () => {
  assert.deepEqual(actionBody({ op: 'offer', to: 2, kind: 'ally', share_pct: 35, text: 'hi' }), { do: 'offer', to: 2, kind: 'ally', share_pct: 35 });
  assert.deepEqual(actionBody({ op: 'vote', to: 3 }), { do: 'vote', to: 3 });
  for (const a of [null, [], {}, { op: 'build', item: 5 }, { op: 'train', unit: 0, n: 100 }, { op: 'march', p: 0, q: 0, tile: 0 }, { op: 'toString' }, { op: 'offer', to: 2 }, { op: 'offer', to: 2, kind: 'chat' }, { op: 'say', phrase: 'hello' }, { op: 'accept' }]) assert.equal(actionBody(a), null, JSON.stringify(a));

  const mcp = createTabMcp({ nation: 1 }), srv = createServer(mcp.http);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`, post = (path, body) => fetch(base + path, { method: 'POST', body: JSON.stringify(body) });
  const state = (turn, news) => ({ v: 1, match: { turn, phase: 'open' }, events: [], news });
  let now = state(5, [{ turn: 3, kind: 'battle' }]), over = false;
  const tab = (async () => { while (!over) for (const c of (await (await fetch(base + '/wait')).json()).cmds) { if (c.t === 'refresh') await post('/state', now); await post('/reply', { id: c.id, ok: true, nation: 1 }); } })().catch(() => {});
  const call = async (name, args = {}) => (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result.structuredContent;
  try {
    assert.deepEqual((await call('get_match_state')).news, [{ turn: 3, kind: 'battle', seq: 1 }]);
    // (a reloaded tab tells it all again, in another order)
    now = state(6, [{ turn: 4, kind: 'marker-changed', b: 2 }, { turn: 3, kind: 'battle' }]);
    assert.deepEqual((await call('get_match_state')).news.map(x => [x.seq, x.kind]), [[1, 'battle'], [2, 'marker-changed']]);
    const e = await call('get_match_events', { since: 0, sinceNews: 1 });
    assert.deepEqual([e.news.map(x => x.seq), e.nextSinceNews], [[2], 2]);
    // (a new match in the same tab)
    now = state(1, [{ turn: 1, kind: 'army-arrived' }]);
    assert.deepEqual((await call('get_match_state')).news.map(x => [x.seq, x.kind]), [[1, 'army-arrived']]);
    const no = await call('send_diplomacy', { requestId: 'build-000001', turn: 1, action: { op: 'build', item: 3 } });
    assert.deepEqual([no.ok, no.code], [false, 'BadRequest']);
  } finally { over = true; mcp.handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'get_match_result', arguments: {} } }).catch(() => {}); await tab; srv.closeAllConnections?.(); srv.close(); }
});
