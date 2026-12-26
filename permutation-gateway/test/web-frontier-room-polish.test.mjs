// (room-polish) Follow-ups from verify-pr780 for the online room (no rule change):
//   N-1  double-count window: between the world's queue write and the in-flight entry's `answered()` (the clock's commit
//        `finally`, the guest's drain), an order was both queued and in flight, so a valid 2nd order pressed 0–1
//        microtasks later was refused "Insufficient". Now the entry leaves at the queue write (applyOrder `onQueued`,
//        matchsync clockApply) — on the clock's page and on a guest's.
//   D-verify-pr780-2  a late answer (commit or nack) to an ask that already said NoReply was dropped; the NoReply words
//        asked for a blind resend. Now matchsync roomAsks keeps timed-out asks and hands their late answer to the page,
//        and the words say the order may still arrive.
//   D-verify-pr780-4  an intent went to every peer; now only to the room's clock (read at each send: hand-over safe).
// Real worlds (createLive + attachPacts), the exact two-order boundary, as verify-pr780's own harness (verify780-window).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { beginMatch, applyOrder, inflightOrders, askOrder, clockCheck, clockApply, roomAsks, worldDigest } from '../demo/src/matchsync.mjs';
import { onlineCopy } from '../demo/src/matchroom.mjs';
import * as FI from '../../permutation-server/web/frontier/fi18n.mjs';
import { inEachLang } from '../../permutation-server/web/lang.mjs';

const TURN = 12;
async function make({ seed = 9, view = 0 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: { matchBells: 75 }, pacts: attachPacts });
  live.seen(); real += 4000; live.clock();
  assert.equal((await beginMatch(live, { view, humans: [0, 2] })).ok, true);
  real += 12_000; live.clock();
  return live;
}
/** The largest Train n of `nation` such that two of them fit this turn — and two of n+1 do not (the exact boundary). */
function boundary(live, nation) {
  const tr = n => ({ op: 'live', nation, do: 'train', unit: 0, n });
  let lo = 0, hi = 50_000;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); live.orderCheck(tr(mid)) ? (hi = mid - 1) : (lo = mid); }
  let a = 0, b = lo;
  while (a < b) { const mid = Math.ceil((a + b) / 2); live.orderCheck(tr(mid), [tr(mid)]) ? (b = mid - 1) : (a = mid); }
  assert.ok(a > 0, 'stores for a Train');
  assert.ok(live.orderCheck(tr(a + 1), [tr(a + 1)]), 'n+1 twice does not fit (exact boundary)');
  return tr(a);
}
const micro = async k => { for (let i = 0; i < k; i++) await null; };
const macro = k => new Promise(r => { let i = 0; const f = () => (++i >= k ? r() : setImmediate(f)); setImmediate(f); });
const GAPS = [...[0, 1, 2, 3, 4, 5, 6, 8, 12].map(k => ['micro', k]), ...[0, 1, 3, 9].map(k => ['macro', k])];
const gap = ([kind, k]) => (kind === 'micro' ? micro(k) : macro(k));

test('N-1 the clock\'s page: 2 valid Trains at the exact boundary, the 2nd pressed 0..12 microtasks (and 0..9 macrotasks) later — both ok, both queued', async () => {
  const bad = [];
  for (const g of GAPS) {
    const live = await make();
    const cmd = boundary(live, 0);
    const inflight = inflightOrders();
    // the clock's own path, as matchplay commit: one at a time (gate), clockApply with this page's in-flight entry
    let gate = Promise.resolve();
    const send = (c, answered) => { const run = gate.then(() => clockApply(live, c, answered)).finally(answered); gate = run.then(() => {}, () => {}); return run; };
    const world = () => Promise.resolve().then(() => live);
    const p1 = askOrder(cmd, { world, inflight, send });
    await gap(g);
    const p2 = askOrder(cmd, { world, inflight, send });
    const [r1, r2] = await Promise.all([p1, p2]);
    if (!r1?.ok || !r2?.ok) bad.push({ gap: g.join(''), r1: r1?.ok || r1?.code, r2: r2?.ok || r2?.code });
    assert.equal(inflight.size(), 0);
  }
  assert.deepEqual(bad, []);
});

test('N-1 control (main\'s clock path): answered only in the commit\'s finally — the valid 2nd order at 0–1 microtasks is refused Insufficient', async () => {
  const bad = [];
  for (const k of [0, 1, 2, 6]) {
    const live = await make();
    const cmd = boundary(live, 0);
    const inflight = inflightOrders();
    let gate = Promise.resolve();
    const send = (c, answered) => { const run = gate.then(async () => { let r; try { r = clockCheck(live, c) ?? await applyOrder(live, c); } finally { answered(); } return r; }); gate = run.then(() => {}, () => {}); return run; };
    const world = () => Promise.resolve().then(() => live);
    const p1 = askOrder(cmd, { world, inflight, send });
    await micro(k);
    const p2 = askOrder(cmd, { world, inflight, send });
    const [r1, r2] = await Promise.all([p1, p2]);
    if (!r1?.ok || !r2?.ok) bad.push({ k, r2: r2?.code });
  }
  assert.ok(bad.length >= 1 && bad.every(x => x.r2 === 'Insufficient'), JSON.stringify(bad));
});

test('N-1 a guest\'s page: the clock lists, the commit is queued on the guest\'s world — the 2nd valid Train is never refused for the 1st', async () => {
  const bad = [];
  for (const g of GAPS) {
    const C = await make({ view: 0 }), G = await make({ view: 2 });
    const cmd = boundary(G, 2);
    assert.deepEqual(boundary(C, 2), cmd, 'twin worlds');
    const inflight = inflightOrders();
    let gate = Promise.resolve();
    // the link: the clock checks and lists on its world, then the commit is applied on the guest's (drain → applyOrder
    // onQueued = the ask's `queued`), then the answer comes back (asks.answer → answered again, a no-op)
    const send = (c, answered) => {
      const run = gate.then(async () => {
        await null;
        const r = await clockApply(C, c);
        if (!r?.ok) { answered(); return r; }
        await null;
        const q = await applyOrder(G, c, { onQueued: answered });
        answered();
        return q;
      });
      gate = run.then(() => {}, () => {});
      return run;
    };
    const world = () => Promise.resolve().then(() => G);
    const p1 = askOrder(cmd, { world, inflight, send });
    await gap(g);
    const p2 = askOrder(cmd, { world, inflight, send });
    const [r1, r2] = await Promise.all([p1, p2]);
    if (!r1?.ok || !r2?.ok) bad.push({ gap: g.join(''), r1: r1?.ok || r1?.code, r2: r2?.ok || r2?.code });
    assert.equal(worldDigest(G.goal(), G.testPlay.seats()), worldDigest(C.goal(), C.testPlay.seats()), 'desync');
  }
  assert.deepEqual(bad, []);
});

test('N-1 applyOrder: onQueued is called in the same step as the queue write (before any wait), once; a refused order calls it too', async () => {
  const live = await make();
  const cmd = boundary(live, 0);
  let calls = 0, seenQueued = null;
  const p = applyOrder(live, cmd, { onQueued: () => { calls++; seenQueued = live.orderCheck(cmd, [cmd]); } });
  // no await yet: the queue already has it (a 2nd and 3rd of the same do not fit), and onQueued has run
  assert.equal(calls, 1);
  assert.ok(seenQueued, 'at onQueued the world already counts the order (2 more would not fit)');
  assert.equal(live.orderCheck(cmd), null, 'one more still fits: the boundary is 2');
  assert.equal((await p).ok, true);
  assert.equal(calls, 1);
  // one the queue itself refuses (a unit that does not exist): onQueued once all the same
  let n = 0;
  const no = await applyOrder(live, { ...cmd, unit: 99 }, { onQueued: () => { n++; } });
  assert.equal(no.ok, false);
  assert.equal(n, 1);
  // a 3rd at the boundary after 2 queued: clockApply's own check refuses before the queue — answered once
  assert.equal((await applyOrder(live, cmd)).ok, true);
  let m = 0;
  const r = await clockApply(live, cmd, () => { m++; });
  assert.equal(r.ok, false);
  assert.equal(m, 1);
});

test('read-only: the clockApply / onQueued path leaves the world exactly as plain applyOrder does (twin worlds, 10 turns)', async () => {
  let ra = 1_000_000, rb = 1_000_000;
  const mk = async wall => { const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed: 17, war: { matchBells: 75 }, pacts: attachPacts }); return live; };
  const a = await mk(() => ra), b = await mk(() => rb);
  const step = ms => { ra += ms; rb += ms; a.clock(); b.clock(); };
  a.seen(); b.seen(); step(4000);
  for (const w of [a, b]) assert.equal((await beginMatch(w, { view: 0, humans: [0, 2] })).ok, true);
  step(12_000);
  const orders = nat => [{ op: 'live', nation: nat, do: 'train', unit: 0, n: 40 }, { op: 'for', nation: nat, do: 'say', phrase: 1 }, { op: 'live', nation: nat, do: 'harvest' }, { op: 'live', nation: nat, do: 'train', unit: 0, n: 40_000 }];
  for (let turn = 0; turn < 10; turn++) {
    for (const nat of [0, 2]) for (const o of orders(nat)) {
      const inflight = inflightOrders();
      const done = inflight.add(o);
      for (let k = 0; k < 5; k++) a.orderCheck(o, inflight.list());
      const x = await clockApply(a, o, done);
      // what the plain path does: the clock's check refuses it (nothing written), else the queue
      const y = clockCheck(b, o) ?? await applyOrder(b, o);
      assert.deepEqual(x, y, JSON.stringify(o));
      assert.equal(inflight.size(), 0);
    }
    assert.equal(JSON.stringify([a.goal(), a.pact(), a.testPlay.seats(), a.summary()]), JSON.stringify([b.goal(), b.pact(), b.testPlay.seats(), b.summary()]), `turn ${turn}`);
    step(TURN * 1000);
  }
});

/** A fake timer: `fire()` runs every pending one. */
function timers() {
  const t = new Map();
  let k = 0;
  return { setTimer: (f) => { t.set(++k, f); return k; }, clearTimer: id => { t.delete(id); }, fire() { const fs = [...t.values()]; t.clear(); for (const f of fs) f(); }, size: () => t.size };
}

test('D-verify-pr780-2 roomAsks: an answer before the wait is the ask\'s; after NoReply a late commit / nack is handed to onLate once, never dropped', async () => {
  const T = timers(), late = [];
  const asks = roomAsks({ wait: 6_000, ...T, onLate: (id, r) => late.push([id, r]) });
  let a1 = 0, a2 = 0, a3 = 0;
  // 1: answered in time — the ask has it, onLate never
  const p1 = asks.open('p:1', () => { a1++; });
  assert.equal(asks.answer('p:1', { ok: true }), 'open');
  assert.deepEqual(await p1, { ok: true });
  assert.equal(a1, 1);
  T.fire();
  assert.equal(asks.answer('p:1', { ok: true }), null, 'answered once');
  // 2: the clock's commit lands after NoReply → onLate(ok)
  const p2 = asks.open('p:2', () => { a2++; });
  const p3 = asks.open('p:3', () => { a3++; });
  T.fire();
  assert.deepEqual(await p2, { ok: false, code: 'NoReply' });
  assert.deepEqual(await p3, { ok: false, code: 'NoReply' });
  assert.equal(a2, 1, 'NoReply takes it off the in-flight count');
  assert.equal(asks.mine('p:2'), true, 'kept after NoReply');
  asks.queued('p:2');
  assert.equal(a2, 1, 'answered once');
  assert.equal(asks.answer('p:2', { ok: true }), 'late');
  // 3: a nack after NoReply → onLate(refusal)
  assert.equal(asks.answer('p:3', { ok: false, code: 'Insufficient' }), 'late');
  assert.deepEqual(late, [['p:2', { ok: true }], ['p:3', { ok: false, code: 'Insufficient' }]]);
  // said once: a repeat is not this page's any more
  assert.equal(asks.answer('p:2', { ok: true }), null);
  assert.equal(asks.mine('p:3'), false);
  assert.equal(late.length, 2);
  // another page's id is never this page's
  assert.equal(asks.answer('q:1', { ok: true }), null);
  assert.equal(asks.mine('q:1'), false);
  // queued before the answer: answered at the queue write, once
  let a4 = 0;
  const p4 = asks.open('p:4', () => { a4++; });
  asks.queued('p:4');
  assert.equal(a4, 1);
  asks.answer('p:4', { ok: true });
  assert.deepEqual(await p4, { ok: true });
  assert.equal(a4, 1);
  assert.equal(T.size(), 0, 'its timer cleared');
});

test('D-verify-pr780-2 roomAsks keeps the newest timed-out asks only (64)', async () => {
  const T = timers(), late = [];
  const asks = roomAsks({ wait: 6_000, keep: 64, ...T, onLate: id => late.push(id) });
  const ps = [];
  for (let i = 1; i <= 70; i++) ps.push(asks.open(`p:${i}`));
  T.fire();
  await Promise.all(ps);
  assert.deepEqual(asks.size(), { open: 0, late: 64 });
  assert.equal(asks.answer('p:1', { ok: true }), null);
  assert.equal(asks.answer('p:70', { ok: true }), 'late');
});

test('D-verify-pr780-2 words: NoReply does not ask for the order again (EN + JA, room and page the same); a late answer is said in words', () => {
  for (const l of ['en', 'ja']) {
    const c = onlineCopy(l);
    assert.doesNotMatch(c.said.NoReply, /Send it again|もう一度送ってください/, l);
    assert.match(c.said.NoReply, l === 'en' ? /may still arrive/ : /届くかもしれません/);
    assert.match(c.said.NoReply, l === 'en' ? /Your orders/ : /「あなたの命令」/, 'it names where the late answer is said');
    assert.ok(c.lateOk.length > 12);
    assert.ok(c.lateNo('X').endsWith('X'));
    for (const s of [c.said.NoReply, c.lateOk, c.lateNo('X')]) assert.doesNotMatch(s, /wallet|connect|sign.?up|log.?in|account|ウォレット|接続|登録|ログイン/i);
  }
  assert.equal(onlineCopy('en').orders, 'Your orders');
  assert.equal(onlineCopy('ja').orders, 'あなたの命令');
  // a hand-bar order's NoReply (the page's failure words) is the room's, not "Unknown error (NoReply)"
  const page = inEachLang(() => FI.failureText({ code: 'NoReply' }));
  assert.equal(page.ja, onlineCopy('ja').said.NoReply);
  assert.equal(page.en, onlineCopy('en').said.NoReply);
});

test('wiring: the clock lists through clockApply, a guest queues with onQueued, late answers are said, intents go to the clock only', async () => {
  const play = await readFile(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8');
  assert.match(play, /r = await clockApply\(live, c, answered\);/);
  assert.match(play, /r = await applyOrder\(live, m\.cmd, \{ onQueued: rid \? \(\) => asks\.queued\(rid\) : null \}\)/);
  assert.match(play, /if \(rid\) asks\.answer\(rid, r\);/);
  assert.match(play, /const asks = roomAsks\(\{ wait: 6_000, onLate: \(id, r\) => \{/);
  assert.match(play, /toast\(`room-late:\$\{room\}:\$\{id\}`, \(\) => saidText\(said\)\)/);
  assert.match(play, /if \(x\.late === 'ok'\) return L\(\)\.lateOk;\n\s+if \(x\.late === 'no'\) return L\(\)\.lateNo\(saidText\(\{ \.\.\.x, late: undefined \}\)\);/);
  // D-verify-pr780-4: every intent names the clock (read at the send), never the whole room
  const intents = [...play.matchAll(/net\.send\(\{ t: 'intent'[^\n]*/g)].map(m => m[0]);
  assert.deepEqual(intents, ["net.send({ t: 'intent', peer, rid: id, cmd }, { to: [hostId] });"]);
});
