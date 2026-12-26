// AI General arena, F-D2 (verify-703-delta; r0ze 2026-12-18 Q-R703-3 (a) → fix-703-fd): the relay counts an action
// toward a General's caps (the 20 s staleness window, 40 actions a UTC day across all worlds, the "flagged for
// timeouts" share) only AFTER it has verified the body is that General's own signed order — and keeps the day's count
// only when the route accepted it. Another process cannot spend, time out or flag another General's budget.
// Key-free: fixed signed vectors (test/fixtures/arena-orders.mjs) are only VERIFIED. The real relay server with a
// stand-in act route on a loopback port the OS assigns (port 0; was fixed 41829 in the brief's range 41825–41829,
// which is inside Linux's ephemeral range); temp dirs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { orderOwnerOf, walletKeyOf } from '../src/frontier/arena/order-owner.mjs';
import { ARENA_FAIRPLAY, createFairPlayGate } from '../src/frontier/arena/fairplay.mjs';
import { capsFor, createRelayArenaGate } from '../src/frontier/arena/relay-caps.mjs';
import { createActLedger } from '../src/frontier/arena/act-ledger.mjs';
import { readCounts } from '../src/frontier/arena/event-log.mjs';
import { serveLocalPlayRelay } from '../src/frontier/local-play-relay-server.mjs';
import { LocalActError } from '../src/frontier/local-play-act.mjs';
import { FORGED_AS_GENERAL, GENERAL, GENERAL_ORDERS, GENERAL_V0, RIVAL, RIVAL_OWN, submitBody, UNSIGNED_AS_GENERAL } from './fixtures/arena-orders.mjs';

const T0 = Date.UTC(2026, 11, 18, 5), DAY = Math.floor(T0 / 86_400_000);
const CTX = '/f/local-play/act/context', SUB = '/f/local-play/act/submit';
const tmpdir = t => { const d = mkdtempSync(path.join(os.tmpdir(), 'wylls-arena-owner-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const flip = (b64, at) => { const b = Buffer.from(b64, 'base64'); b[at] ^= 1; return b.toString('base64'); };
const FORGED = {
  'no body': null,
  'empty body': {},
  'no transaction': { schema: 'x' },
  'garbage text': submitBody('not a transaction'),
  'garbage bytes': submitBody(Buffer.from('garbage garbage garbage garbage garbage').toString('base64')),
  'unsigned (zero signature)': submitBody(UNSIGNED_AS_GENERAL),
  'forged (General named, rival signed)': submitBody(FORGED_AS_GENERAL),
  "the rival's own order": submitBody(RIVAL_OWN),
  'a flipped signature byte': submitBody(flip(GENERAL_ORDERS[0], 5)),
  'a flipped message byte': submitBody(flip(GENERAL_ORDERS[0], 1 + 64 + 40)),
  'non-canonical base64': submitBody(GENERAL_ORDERS[0].replace(/=$/, '')),
  'a number': { transaction_b64: 12 },
};

test('order-owner: only the pinned wallet\'s own signed order is its own (legacy and v0); forged / unsigned / garbage / another wallet\'s are not', () => {
  for (const tx of GENERAL_ORDERS) assert.equal(orderOwnerOf(submitBody(tx), GENERAL).ok, true);
  assert.equal(orderOwnerOf(submitBody(GENERAL_V0), GENERAL).ok, true, 'a versioned message');
  assert.equal(orderOwnerOf(submitBody(GENERAL_ORDERS[0]), walletKeyOf(GENERAL)).ok, true, 'a prepared key');
  assert.match(orderOwnerOf(submitBody(GENERAL_ORDERS[0]), GENERAL).digest, /^[0-9a-f]{64}$/);
  assert.notEqual(orderOwnerOf(submitBody(GENERAL_ORDERS[0]), GENERAL).digest, orderOwnerOf(submitBody(GENERAL_ORDERS[1]), GENERAL).digest);
  for (const [name, body] of Object.entries(FORGED)) assert.equal(orderOwnerOf(body, GENERAL).ok, false, name);
  assert.equal(orderOwnerOf(submitBody(RIVAL_OWN), GENERAL).why, 'other-signer');
  assert.equal(orderOwnerOf(submitBody(FORGED_AS_GENERAL), GENERAL).why, 'bad-signature');
  assert.equal(orderOwnerOf(submitBody(UNSIGNED_AS_GENERAL), GENERAL).why, 'bad-signature');
  assert.equal(orderOwnerOf(submitBody(RIVAL_OWN), RIVAL).ok, true, 'the rival\'s order is the rival\'s');
  assert.equal(orderOwnerOf(submitBody(GENERAL_ORDERS[0]), RIVAL).ok, false, '…and the General\'s is not the rival\'s');
  assert.equal(orderOwnerOf(submitBody(GENERAL_ORDERS[0]), 'not-a-wallet').why, 'no-wallet');
  assert.equal(orderOwnerOf(submitBody('A'.repeat(1704)), GENERAL).why, 'no-transaction', 'longer than a packet');
});

test('F-D2 gate: 40 forged posts spend nothing, write nothing, and neither close the General\'s window nor time it out', t => {
  const d = tmpdir(t), ledger = path.join(d, 'g.json.acts.d');
  let now = T0;
  const gate = createRelayArenaGate(capsFor({ id: 'G-A', ledgerKey: 'G-A', limits: { ...ARENA_FAIRPLAY, actsPerDay: 2 }, ledger, dir: d }), { now: () => now, wallet: GENERAL });
  assert.equal(gate.before(CTX), null);
  for (let i = 0; i < 40; i++) for (const [name, body] of Object.entries(FORGED)) {
    const stop = gate.before(SUB, body);
    assert.deepEqual([stop?.status, stop?.error], [403, 'ArenaOrderNotOwn'], name);
  }
  // past the window: a forged post still is not a timeout of the General's
  now += ARENA_FAIRPLAY.actionTimeoutMs + 5_000;
  assert.equal(gate.before(SUB, FORGED['unsigned (zero signature)']).error, 'ArenaOrderNotOwn');
  assert.equal(createActLedger(ledger).used('G-A', DAY), 0, 'not one count spent');
  assert.deepEqual(readCounts(d, 'G-A').byType, { context: 1 }, 'no act / timeout / no-context / cap event from anyone else');
  // the General's own orders: a fresh context, its own two actions of the day, then the cap — all its own
  assert.equal(gate.before(CTX), null);
  const t1 = gate.before(SUB, submitBody(GENERAL_ORDERS[0]));
  assert.ok(t1?.ticket && !t1.status); gate.settle(t1.ticket, true);
  gate.before(CTX); gate.settle(gate.before(SUB, submitBody(GENERAL_ORDERS[1])).ticket, true);
  gate.before(CTX);
  assert.equal(gate.before(SUB, submitBody(GENERAL_ORDERS[2])).error, 'ArenaDailyCap');
  assert.equal(createActLedger(ledger).used('G-A', DAY), 2);
  assert.deepEqual(readCounts(d, 'G-A').byType, { context: 4, act: 2, cap: 1 });
  assert.equal(gate.stats().notOwn, 40 * Object.keys(FORGED).length + 1);
});

test('F-D2 gate: a REPLAY of the General\'s own landed order (its bytes are public on the node) is never counted or flagged again', t => {
  const d = tmpdir(t), ledger = path.join(d, 'g.json.acts.d');
  let now = T0;
  const gate = createRelayArenaGate(capsFor({ id: 'G-R', ledgerKey: 'G-R', ledger, dir: d }), { now: () => now, wallet: GENERAL });
  gate.before(CTX);
  const tk = gate.before(SUB, submitBody(GENERAL_ORDERS[0])); gate.settle(tk.ticket, true);
  // a rival replays the same bytes: once at once, once after 25 s with an old window opened by itself
  assert.equal(gate.before(SUB, submitBody(GENERAL_ORDERS[0])), null, 'passed to the route, which refuses a used message itself');
  gate.before(CTX); now += 25_000;
  assert.equal(gate.before(SUB, submitBody(GENERAL_ORDERS[0])), null, 'not a timeout of the General');
  // and a stale own order that timed out is not flagged twice by a replay of it — and never passed on either
  // (D-verify-pr703b-1: it was never sent, so passing its bytes on landed a stale order past the window, uncounted)
  const late = gate.before(SUB, submitBody(GENERAL_ORDERS[1]));
  assert.equal(late.error, 'ArenaActionTimeout');
  assert.equal(gate.before(SUB, submitBody(GENERAL_ORDERS[1]))?.error, 'ArenaActionTimeout', 'the same bytes at once: refused again');
  gate.before(CTX);
  assert.equal(gate.before(SUB, submitBody(GENERAL_ORDERS[1]))?.error, 'ArenaActionTimeout', 'even inside a fresh window: a stale order stays stale');
  now += 25_000;
  assert.equal(gate.before(SUB, submitBody(GENERAL_ORDERS[1]))?.error, 'ArenaActionTimeout');
  assert.equal(createActLedger(ledger).used('G-R', DAY), 1);
  const by = readCounts(d, 'G-R').byType;
  assert.deepEqual([by.act, by.timeout], [1, 1]);
});

test('F-D2 gate: a count is RESERVED before the route and GIVEN BACK when the route refuses — the 40 are actions the route accepted', t => {
  const d = tmpdir(t), ledger = path.join(d, 'g.json.acts.d');
  const gate = createRelayArenaGate(capsFor({ id: 'G-B', ledgerKey: 'G-B', limits: { ...ARENA_FAIRPLAY, actsPerDay: 1 }, ledger, dir: d }), { now: () => T0, wallet: GENERAL });
  gate.before(CTX);
  const a = gate.before(SUB, submitBody(GENERAL_ORDERS[0]));
  assert.equal(createActLedger(ledger).used('G-B', DAY), 1, 'reserved while the route runs');
  gate.before(CTX);
  assert.equal(gate.before(SUB, submitBody(GENERAL_ORDERS[1])).error, 'ArenaDailyCap', 'two at once cannot both take the last one');
  gate.settle(a.ticket, false);
  assert.equal(createActLedger(ledger).used('G-B', DAY), 0, 'given back (a −1 line)');
  const b = gate.before(SUB, submitBody(GENERAL_ORDERS[1]));
  assert.ok(b.ticket); gate.settle(b.ticket, true);
  assert.equal(createActLedger(ledger).used('G-B', DAY), 1);
  assert.equal(readCounts(d, 'G-B').byType.act, 1, 'only the accepted one is an act');
  // no wallet pinned: nothing is ever counted (fail closed)
  const blind = createRelayArenaGate(capsFor({ id: 'G-C', ledgerKey: 'G-C', ledger, dir: d }), { now: () => T0 });
  blind.before(CTX);
  assert.equal(blind.before(SUB, submitBody(GENERAL_ORDERS[2])).error, 'ArenaOrderNotOwn');
  // the pure gate (no ledger): the same order of steps
  const pure = createFairPlayGate({ generalId: 'G-P', limits: { ...ARENA_FAIRPLAY, actsPerDay: 1 }, now: () => T0 });
  pure.before('/gw/f/local-play/act/context');
  assert.equal(pure.before('/gw/f/local-play/act/submit').error, 'ArenaOrderNotOwn', 'no order: not counted');
  const p1 = pure.before('/gw/f/local-play/act/submit', { ok: true, digest: 'a'.repeat(64) }); pure.settle(p1.ticket, false);
  const p2 = pure.before('/gw/f/local-play/act/submit', { ok: true, digest: 'b'.repeat(64) });
  assert.ok(p2.ticket, 'the refund gave the day\'s one back');
});

test('F-D2 relay server (41829): forged / unsigned / garbage bodies never reach the act route and spend nothing; the General\'s own order does; a route refusal gives the count back', async t => {
  const d = tmpdir(t), ledger = path.join(d, 'g.json.acts.d');
  const seen = [];
  let refuse = false;
  const act = {
    context: async () => { seen.push('context'); return { ok: 1 }; },
    submit: async body => { seen.push(`submit:${body.transaction_b64.slice(0, 8)}`); if (refuse) throw new LocalActError('LocalActRejected'); return { status: 'submitted' }; },
    status: async () => ({}), close() {}, closed: () => false,
  };
  const relay = { info: () => ({ localPlay: true }), prepare: async () => ({}), submit: async () => ({}), status: async () => ({}), close() {}, closed: () => false };
  const gate = createRelayArenaGate(capsFor({ id: 'G-S', ledgerKey: 'G-S', limits: { ...ARENA_FAIRPLAY, actsPerDay: 2 }, ledger, dir: d }), { wallet: GENERAL });
  const s = await serveLocalPlayRelay(relay, 0, { act, arena: gate });
  t.after(() => s.close());
  const post = (route, body) => fetch(`http://127.0.0.1:${s.port}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: body === undefined ? '{}' : JSON.stringify(body) });
  assert.equal((await post(CTX)).status, 200);
  for (const [name, body] of Object.entries(FORGED)) {
    if (body === null) continue;
    const r = await post(SUB, body);
    assert.deepEqual([r.status, (await r.json()).code], [403, 'ArenaOrderNotOwn'], name);
  }
  assert.deepEqual(seen, ['context'], 'no forged body reached the act route');
  assert.equal(createActLedger(ledger).used('G-S', DAY_NOW()), 0);
  // the General's own: accepted → counted
  const ok = await post(SUB, submitBody(GENERAL_ORDERS[0]));
  assert.equal(ok.status, 200);
  assert.equal(createActLedger(ledger).used('G-S', DAY_NOW()), 1);
  // the route refuses the General's own order → the count is given back, no act logged
  refuse = true; await post(CTX);
  const no = await post(SUB, submitBody(GENERAL_ORDERS[1]));
  assert.notEqual(no.status, 200); assert.equal((await no.json()).code, 'LocalActRejected');
  assert.equal(createActLedger(ledger).used('G-S', DAY_NOW()), 1, 'refused by the route: not one of the 40');
  refuse = false; await post(CTX);
  assert.equal((await post(SUB, submitBody(GENERAL_ORDERS[2]))).status, 200);
  assert.equal(createActLedger(ledger).used('G-S', DAY_NOW()), 2);
  await post(CTX);
  const cap = await post(SUB, submitBody(GENERAL_ORDERS[3]));
  assert.deepEqual([cap.status, (await cap.json()).code], [429, 'ArenaDailyCap']);
  const by = readCounts(d, 'G-S').byType;
  assert.deepEqual([by.act, by.cap, by.timeout ?? 0, by['no-context'] ?? 0], [2, 1, 0, 0]);
  assert.equal((await fetch(`http://127.0.0.1:${s.port}/f/local-play/info`)).status, 200, 'reads are not gated');
});
const DAY_NOW = () => Math.floor(Date.now() / 86_400_000);
