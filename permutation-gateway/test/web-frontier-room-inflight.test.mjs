// (room-inflight, D-verify-pr776-2) Orders a person presses at once, before the room's clock has answered the first, were not
// counted against each other: the asker's world had not seen the earlier ones yet (they were in flight), so every pre-check
// passed, the clock listed them all, and the turn step refused the over-budget ones where nobody heard it — 8 Trains with
// stores for 1: 8 sent, 1 landed, 7 silent. A solo page refuses 7 at once, with words. The agreed rule (owner Q-ROC-1 a /
// Q-RQS-1 a: a person's own orders count) now also covers the orders in flight:
//   1. the asker's pre-check counts its own orders still in flight (matchsync askOrder / inflightOrders → pactworld check
//      `more`): 1 sent, 7 refused at once, nothing sent for them;
//   2. the clock judges each person's order with the same read-only check before it lists it (matchsync clockCheck): an
//      order whose budget this turn's listed orders already spent is not listed, and the nack carries the solo code;
//   3. a queued order the turn step still refuses (something changed between the list and the step) is told by every
//      browser's own world (personaworld refusals → the room's panel + a notice): never silent.
// The room below is two real worlds (the clock's, a guest's) over an in-memory link that answers after a delay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { ORDER_CAP } from '../screens/personaworld.mjs';
import { beginMatch, applyOrder, refusalOf, worldDigest, inflightOrders, askOrder, clockCheck } from '../demo/src/matchsync.mjs';
import { onlineCopy } from '../demo/src/matchroom.mjs';

const TURN = 12;
async function make({ seed = 5, bells = 75, view = 2 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: { matchBells: bells }, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.equal((await beginMatch(live, { view, humans: [0, 2] })).ok, true);
  return { live, step };
}
const tick = () => new Promise(res => setTimeout(res, 2));
/**
 * A room: the clock's world (Aster, 0, keeps the clock) and the guest's (Borealis, 2). The guest's orders go over a link that
 * answers after a delay. `clockChecks`: the clock runs matchsync clockCheck before it lists (false: main's clock, for the
 * control). `inflight`: the guest counts its own orders in flight (false: main's guest).
 */
async function room({ seed = 5, clockChecks = true, inflight = true, turns = 0 } = {}) {
  const C = await make({ seed, view: 0 }), G = await make({ seed, view: 2 });
  for (let i = 0; i < turns; i++) { C.step(TURN * 1000); G.step(TURN * 1000); }
  const sent = [], listed = [], nacks = [];
  const pending = inflightOrders();
  const none = { list: () => [], size: () => 0, add: () => () => {} };
  /** The guest's link: the intent reaches the clock after a delay; a listed order is applied on the guest, then answered. */
  async function send(cmd, answered) {
    sent.push(cmd);
    await tick();
    const r = (clockChecks ? clockCheck(C.live, cmd) : null) ?? await applyOrder(C.live, cmd);
    await tick();
    if (!r?.ok) { nacks.push(r); answered(); return refusalOf(r); }
    listed.push(cmd);
    const g = await applyOrder(G.live, cmd);
    answered();
    return g;
  }
  const ask = cmd => askOrder(cmd, { world: async () => G.live, inflight: inflight ? pending : none, send });
  const step = ms => { C.step(ms); G.step(ms); };
  const same = () => assert.equal(worldDigest(G.live.goal(), G.live.testPlay.seats()), worldDigest(C.live.goal(), C.live.testPlay.seats()), 'desync');
  return { C, G, ask, step, sent, listed, nacks, pending, same };
}
const reserve0 = live => live.testPlay.seats().find(x => x.nation === 2).reserve[0];
/** The smallest Train (n) of which this world's Borealis pays exactly one now (trainCost charges per started 100 troops). */
async function oneTrain() {
  for (let n = 100; n <= 3_000; n += 100) {
    const s = await make();
    const a = await applyOrder(s.live, { op: 'live', nation: 2, do: 'train', unit: 0, n }), b = await applyOrder(s.live, { op: 'live', nation: 2, do: 'train', unit: 0, n });
    assert.ok(a.ok && b.ok);
    s.step(TURN * 1000);
    if (reserve0(s.live) === n) return n;
  }
  throw new Error('no Train of which exactly one is paid');
}
const codes = rs => rs.map(r => (r?.ok ? 'ok' : r?.code ?? '?')).join(',');

test('room-inflight: 8 Trains pressed at once with stores for 1 — 1 sent and landed, 7 refused at once with words, nothing sent for them, none silent', async () => {
  const n = await oneTrain();
  const w = await room();
  const train = { op: 'live', nation: 2, do: 'train', unit: 0, n };
  const before = reserve0(w.G.live);
  const out = await Promise.all(Array.from({ length: 8 }, () => w.ask(train)));
  assert.equal(codes(out), 'ok,Insufficient,Insufficient,Insufficient,Insufficient,Insufficient,Insufficient,Insufficient', 'as a solo page answers 8 clicks');
  for (const r of out.slice(1)) assert.match(r.error ?? '', /^Insufficient: /, 'the program\'s own words');
  assert.equal(w.sent.length, 1, 'nothing extra sent: the asker knew');
  assert.equal(w.listed.length, 1);
  assert.equal(w.pending.size(), 0, 'nothing left in flight');
  w.step(TURN * 1000);
  assert.equal(reserve0(w.G.live) - before, n, 'the one landed');
  assert.deepEqual(w.G.live.orderRefusals(2), [], 'no refusal at the step');
  w.same();
});

test('room-inflight control (main\'s behaviour): without the in-flight count and the clock\'s check, 8 are sent, 1 lands and the step refuses 7 — and the world now tells each of them', async () => {
  const n = await oneTrain();
  const w = await room({ clockChecks: false, inflight: false });
  const train = { op: 'live', nation: 2, do: 'train', unit: 0, n };
  const before = reserve0(w.G.live);
  const out = await Promise.all(Array.from({ length: 8 }, () => w.ask(train)));
  assert.equal(codes(out), 'ok,ok,ok,ok,ok,ok,ok,ok');
  assert.equal(w.sent.length, 8);
  w.step(TURN * 1000);
  assert.equal(reserve0(w.G.live) - before, n);
  // the step's refusals are the same on both browsers: the guest's page says them (panel + notice), the clock's too
  const g = w.G.live.orderRefusals(2), c = w.C.live.orderRefusals(2);
  assert.equal(g.length, 7);
  assert.deepEqual(g, c);
  assert.ok(g.every(x => x.code === 'Insufficient' && x.do === 'train' && x.turn === 0));
  assert.equal(new Set(g.map(x => x.i)).size, 7, 'each has its own place (said once)');
  w.same();
});

test('room-inflight: the clock\'s own check — a guest that does not count its orders in flight still hears every refusal at once (the nack\'s solo code)', async () => {
  const n = await oneTrain();
  const w = await room({ inflight: false });
  const out = await Promise.all(Array.from({ length: 8 }, () => w.ask({ op: 'live', nation: 2, do: 'train', unit: 0, n })));
  assert.equal(codes(out), 'ok,Insufficient,Insufficient,Insufficient,Insufficient,Insufficient,Insufficient,Insufficient');
  assert.equal(w.sent.length, 8, 'this guest sent them all');
  assert.equal(w.listed.length, 1, 'the clock listed one');
  assert.deepEqual(w.nacks.map(x => x.code), Array(7).fill('Insufficient'));
  w.step(TURN * 1000);
  assert.deepEqual(w.G.live.orderRefusals(2), []);
  w.same();
});

test('room-inflight: mixed budgets at once — the order cap (12) counts the queue and the orders in flight; stores and cap together', async () => {
  const say = { op: 'for', nation: 2, do: 'say', phrase: 2 };
  // 13 messages at once: 12 go, the 13th is OrderCap with its words; one sent less
  const a = await room({ turns: 1 });
  const out = await Promise.all(Array.from({ length: ORDER_CAP + 1 }, () => a.ask(say)));
  assert.equal(codes(out), [...Array(ORDER_CAP).fill('ok'), 'OrderCap'].join(','));
  assert.deepEqual(out.at(-1).why, { en: out.at(-1).why.en, ja: out.at(-1).why.ja });
  assert.ok(out.at(-1).why.en.includes(String(ORDER_CAP)));
  assert.equal(a.sent.length, ORDER_CAP);
  // 10 queued, then at once: a Train (stores for one), another Train, a message, another message
  const n = await oneTrain();
  const b = await room({ turns: 1 });
  for (let k = 0; k < 10; k++) assert.equal((await b.ask(say)).ok, true);
  const train = { op: 'live', nation: 2, do: 'train', unit: 0, n };
  const mix = await Promise.all([b.ask(train), b.ask(train), b.ask(say), b.ask(say)]);
  // the 1st Train is the 11th order; the 2nd Train's stores are spent; the 1st message is the 12th; the 2nd is over the cap
  assert.equal(codes(mix), 'ok,Insufficient,ok,OrderCap');
  assert.equal(b.sent.length, 12);
  b.step(TURN * 1000);
  assert.deepEqual(b.G.live.orderRefusals(2), []);
  b.same();
});

test('room-inflight: an in-flight order leaves the count the moment its answer is on this world — a later press is judged on the queue alone', async () => {
  const n = await oneTrain();
  const w = await room();
  const train = { op: 'live', nation: 2, do: 'train', unit: 0, n };
  assert.equal((await w.ask(train)).ok, true);
  assert.equal(w.pending.size(), 0);
  // the next press counts the queued Train (room-queue-sum), not a second copy of it
  assert.equal((await w.ask(train)).code, 'Insufficient');
  w.step(TURN * 1000);
  // a new turn: the queue is empty, the stores as they are
  const fresh = w.G.live.orderCheck(train);
  assert.equal((await w.ask(train)).ok, fresh === null);
});

test('room-inflight: the check with orders in flight writes nothing (twin worlds stay identical)', async () => {
  const n = await oneTrain();
  const a = await make(), b = await make();
  const more = [{ op: 'live', nation: 2, do: 'train', unit: 0, n }, { op: 'for', nation: 2, do: 'gift', to: 0, goods: 5 }, { op: 'live', nation: 2, do: 'build', item: 0 }, { op: 'live', nation: 0, do: 'train', unit: 0, n }];
  for (let turn = 0; turn < 6; turn++) {
    for (const o of [{ op: 'live', nation: 2, do: 'train', unit: 0, n: 25 }, { op: 'for', nation: 2, do: 'say', phrase: 1 }]) assert.deepEqual(await applyOrder(a.live, o), await applyOrder(b.live, o));
    for (let k = 0; k < 10; k++) a.live.orderCheck({ op: 'live', nation: 2, do: 'train', unit: 0, n }, more.slice(0, 1 + (k % more.length)));
    assert.equal(JSON.stringify([a.live.goal(), a.live.pact(), a.live.testPlay.seats(), a.live.summary()]), JSON.stringify([b.live.goal(), b.live.pact(), b.live.testPlay.seats(), b.live.summary()]), `turn ${turn}`);
    a.step(TURN * 1000); b.step(TURN * 1000);
  }
});

test('room-inflight wiring: the page asks through askOrder, the clock lists through clockCheck, a step refusal is said once in words', async () => {
  const play = await readFile(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8');
  assert.match(play, /return explain\(await askOrder\(cmd, \{ world: \(\) => demo\.world\(\), inflight, send,/);
  // (room-polish, verify-pr780 N-1) clockCheck then the queue, `answered` at the queue write (matchsync clockApply)
  assert.match(play, /r = await clockApply\(live, c, answered\);\n\s+\} finally \{ O\.thaw\(\); answered\(\); \}/);
  assert.match(play, /const answer = asks\.open\(id, answered\);/);
  assert.match(play, /if \(phase === 'play'\) \{ tellStepRefusals\(live\); paintOrders\(\); \}/);
  assert.match(play, /toast\(`room-step:\$\{room\}:\$\{x\.i\}`, \(\) => L\(\)\.stepNo\(saidText\(said\)\)\)/);
  const btn = await readFile(new URL('../demo/src/onlinebtn.mjs', import.meta.url), 'utf8');
  assert.match(btn, /m\.startRoom\(doc, \{ lang, name, failText, toast, room, host: go === 'host' \}\)/);
  const app = await readFile(new URL('../demo/src/page-app.mjs', import.meta.url), 'utf8');
  assert.match(app, /m\.startOnlineButton\(document, \{ lang: pageLang, name: factionName, failText: failureText, toast: roomNotice \}\)/);
  for (const l of ['en', 'ja']) {
    const s = onlineCopy(l).stepNo('X');
    assert.ok(s.endsWith('X') && s.length > 12, l);
    assert.doesNotMatch(s, /wallet|connect|sign.?up|log.?in|account|ウォレット|接続|登録|ログイン/i);
  }
});
