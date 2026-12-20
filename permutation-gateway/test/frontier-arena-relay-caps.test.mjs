// AI General arena, round c (owner answers Q-V703-1/2/6, 2026-12-11 03:26): the fair-play caps INSIDE the General's
// relay (local-play-relay-server.mjs `--arena-caps`, arena/relay-caps.mjs) — a General that calls its relay port
// directly meets the same 20 s staleness window and daily allowance; the daily count is summed per General across all
// worlds of the register (arena/act-ledger.mjs); the event log keeps per-type counts and caps its lines
// (arena/event-log.mjs). The real relay server with a stand-in act object, on a loopback port the OS assigns (port 0), not a fixed 41530/41531; temp dirs; no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createActLedger, genesisOf, ledgerFileOf, LedgerTampered, readChain } from '../src/frontier/arena/act-ledger.mjs';
import { createEventLog, readCounts, EVENT_LOG_MAX_LINES } from '../src/frontier/arena/event-log.mjs';
import { ARENA_CAPS_SCHEMA, arenaCaps, capsFor, createRelayArenaGate, readArenaCaps } from '../src/frontier/arena/relay-caps.mjs';
import { ARENA_FAIRPLAY, fairPlaySummaryFromCounts } from '../src/frontier/arena/fairplay.mjs';
import { startArenaWorld } from '../src/frontier/arena/arena-world.mjs';
import { GENERAL_REGISTER_SCHEMA } from '../src/frontier/arena/generals.mjs';
import { parseArgs, serveLocalPlayRelay } from '../src/frontier/local-play-relay-server.mjs';
import { GENERAL, GENERAL_ORDERS, submitBody } from './fixtures/arena-orders.mjs';

const T0 = Date.UTC(2026, 11, 11, 5);
// (F-D2, fix-703-fd: a submit is counted only as the relay wallet's own signed order — fixed vectors, verified only)
let nextOrder = 0;
const own = () => submitBody(GENERAL_ORDERS[nextOrder++ % GENERAL_ORDERS.length]);
/** One submit of the General's own order; a pass is settled as accepted by the route → the refusal or null. */
const submit = gate => { const r = gate.before('/f/local-play/act/submit', own()); if (r?.ticket) { gate.settle(r.ticket, true); return null; } return r; };
const tmpdir = t => { const d = mkdtempSync(path.join(os.tmpdir(), 'wylls-arena-caps-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('Q-V703-2 (c): the daily allowance is one count per General across worlds (one ledger beside the register), per UTC day', t => {
  const d = tmpdir(t), reg = path.join(d, 'generals.json');
  assert.equal(ledgerFileOf(reg), `${reg}.acts.d`);
  const worldA = createActLedger(ledgerFileOf(reg)), worldB = createActLedger(ledgerFileOf(reg));
  const day = Math.floor(T0 / 86_400_000);
  for (let i = 0; i < 3; i++) assert.equal(worldA.reserve('G-1', day, 5).ok, true);
  for (let i = 0; i < 2; i++) assert.equal(worldB.reserve('G-1', day, 5).ok, true);
  assert.deepEqual(worldA.reserve('G-1', day, 5), { ok: false, used: 5 }, 'the second world\'s actions count against the first\'s');
  assert.equal(worldB.reserve('G-2', day, 5).ok, true, 'another General has its own count');
  assert.equal(worldA.reserve('G-1', day + 1, 5).ok, true, 'a new UTC day');
  worldA.refund('G-1', day); assert.equal(worldB.used('G-1', day), 4, 'a refund gives one back');
  assert.equal(worldB.used('person:KEY', day), 0);
  // a fresh lock makes the writer wait and then refuse
  mkdirSync(path.join(ledgerFileOf(reg), 'G-1.lock'));
  assert.throws(() => createActLedger(ledgerFileOf(reg), { now: () => Date.now() }).reserve('G-1', day, 5), e => e.code === 'ArenaLedgerBusy');
});

test('F-D3: the ledger is append-only with a running hash — deleted, cut, corrupted, edited or reordered → ArenaLedgerTampered (fail closed), never a fresh count', t => {
  const day = Math.floor(T0 / 86_400_000);
  const setup = () => {
    const d = tmpdir(t), dir = path.join(d, 'g.json.acts.d'), L = createActLedger(dir);
    for (let i = 0; i < 4; i++) L.reserve('G-1', day, 40);
    L.reserve('G-2', day, 40);
    return { dir, file: path.join(dir, 'G-1.log'), anchor: L.head('G-1') };
  };
  const tampered = (dir, anchor, mutate) => {
    const L = createActLedger(dir, { anchors: { 'G-1': anchor } });
    mutate();
    assert.throws(() => L.reserve('G-1', day, 40), e => e.code === 'ArenaLedgerTampered' && e instanceof LedgerTampered, 'G-1 fails closed');
    assert.equal(createActLedger(dir).reserve('G-2', day, 40).ok, true, 'another key is not affected');
  };
  { const { dir, file, anchor } = setup(); tampered(dir, anchor, () => rmSync(file)); }                                         // deleted
  { const { dir, file, anchor } = setup(); tampered(dir, anchor, () => writeFileSync(file, readFileSync(file, 'utf8').split('\n').slice(0, 2).join('\n') + '\n')); }   // truncated
  { const { dir, file, anchor } = setup(); tampered(dir, anchor, () => writeFileSync(file, '{not json\n')); }                   // corrupted
  { const { dir, file, anchor } = setup(); tampered(dir, anchor, () => writeFileSync(file, readFileSync(file, 'utf8').replace('"d":1', '"d":-1'))); }   // edited
  { const { dir, file, anchor } = setup(); tampered(dir, anchor, () => { const l = readFileSync(file, 'utf8').trim().split('\n'); [l[0], l[1]] = [l[1], l[0]]; writeFileSync(file, l.join('\n') + '\n'); }); }   // reordered
  // a ledger rewritten whole with a valid new chain of fewer counts: caught by the anchor (shorter than its head)
  { const { dir, file, anchor } = setup(); tampered(dir, anchor, () => { rmSync(file); createActLedger(dir).reserve('G-1', day, 40); }); }
  // without an anchor, a deleted file DURING the run is still caught by the head this process last wrote
  { const { dir, file } = setup(); const L = createActLedger(dir); L.reserve('G-1', day, 40); rmSync(file); assert.throws(() => L.reserve('G-1', day, 40), e => e.code === 'ArenaLedgerTampered'); }
  // an honest log reads back exactly
  const { dir } = setup();
  assert.equal(readChain(dir, 'G-1').lines.length, 4);
  assert.equal(createActLedger(dir).used('G-1', day), 4);
});

test('F-D3: the relay with a tampered ledger answers 503 ArenaLedgerTampered for that General only, with words for the operator; the launcher passes a broken chain on as {tampered}', t => {
  const d = tmpdir(t), reg = path.join(d, 'generals.json');
  const day = Math.floor(T0 / 86_400_000), L = createActLedger(ledgerFileOf(reg));
  L.reserve('G-A', day, 40);
  writeFileSync(path.join(ledgerFileOf(reg), 'G-A.log'), '{"edited":true}\n');
  const arena = startArenaWorld({ dir: d, lineup: [{ id: 'G-A', playKey: 'KA', creator: 'a' }, { id: 'G-B', playKey: 'KB', creator: 'b' }], register: reg, now: () => T0 });
  const capsA = readArenaCaps(arena.capsFileFor('KA')), capsB = readArenaCaps(arena.capsFileFor('KB'));
  assert.match(capsA.ledgerAnchor.tampered, /G-A was changed outside the arena/);
  assert.deepEqual(capsB.ledgerAnchor, { n: 0, h: genesisOf('G-B') });
  const gA = createRelayArenaGate(capsA, { now: () => T0, wallet: GENERAL }), gB = createRelayArenaGate(capsB, { now: () => T0, wallet: GENERAL });
  gA.before('/f/local-play/act/context');
  const stop = submit(gA);
  assert.deepEqual([stop.status, stop.error], [503, 'ArenaLedgerTampered']);
  assert.match(stop.detail, /refused until the operator restores the ledger/);
  assert.equal(readCounts(d, 'G-A').byType['ledger-tampered'], 1);
  gB.before('/f/local-play/act/context'); assert.equal(submit(gB), null, 'the other General plays on');
  assert.throws(() => arenaCaps({ ...capsB, ledgerAnchor: { n: 1, h: 'x' } }), /ledgerAnchor/);
});

test('Q-F703T-1 (a): starting a world records each lineup General\'s last world start on the register; a missing register is left alone', t => {
  const d = tmpdir(t), reg = path.join(d, 'generals.json'), world = path.join(d, 'world');
  mkdirSync(world);
  const id = 'G-ABC';
  writeFileSync(reg, JSON.stringify({ schema: GENERAL_REGISTER_SCHEMA, test_only: true, generals: { [id]: { id, creator: 'kai', playKey: 'KEY1', status: 'admitted', admittedAt: 1 } }, submissions: {} }));
  startArenaWorld({ dir: world, lineup: [{ id, playKey: 'KEY1', creator: 'kai' }, { id: 'G-MISSING', playKey: 'NO', creator: 'x' }], register: reg, now: () => T0 });
  const saved = JSON.parse(readFileSync(reg, 'utf8'));
  assert.equal(saved.generals[id].lastWorldStartedAt, T0);
  assert.equal(saved.generals[id].admittedAt, 1, 'the rest of the record is kept');
  // an earlier start does not move the mark backward
  const world2 = path.join(d, 'world-2');
  mkdirSync(world2);
  startArenaWorld({ dir: world2, lineup: [{ id, playKey: 'KEY1', creator: 'kai' }], register: reg, now: () => T0 - 1 });
  assert.equal(JSON.parse(readFileSync(reg, 'utf8')).generals[id].lastWorldStartedAt, T0);
  // the relay tests' path: no register file yet, the world still starts
  const bare = path.join(d, 'bare');
  mkdirSync(bare);
  assert.doesNotThrow(() => startArenaWorld({ dir: bare, lineup: [{ id: 'G-A', playKey: 'KA', creator: 'a' }], register: path.join(d, 'nope.json'), now: () => T0 }));
});

test('Q-V703-6 (a): the event log counts every event by type and stops writing lines at the cap (per General)', t => {
  const d = tmpdir(t);
  assert.equal(EVENT_LOG_MAX_LINES, 10_000);
  const log = createEventLog({ dir: d, id: 'G-1', maxLines: 3 });
  for (let i = 0; i < 5; i++) log.write({ type: 'act', general: 'G-1' });
  log.write({ type: 'timeout', general: 'G-1' });
  createEventLog({ dir: d, id: 'G-2', maxLines: 3 }).write({ type: 'act', general: 'G-2' });
  const c = readCounts(d, 'G-1');
  assert.deepEqual([c.lines, c.byType, c.truncated], [3, { act: 5, timeout: 1 }, true]);
  assert.equal(readFileSync(path.join(d, 'arena-events.jsonl'), 'utf8').trim().split('\n').length, 4, '3 of G-1 + 1 of G-2');
  // restart-safe: a new writer goes on from the saved counts
  createEventLog({ dir: d, id: 'G-1', maxLines: 3 }).write({ type: 'act' });
  assert.equal(readCounts(d, 'G-1').byType.act, 6);
  assert.deepEqual(fairPlaySummaryFromCounts(readCounts(d, 'G-1').byType), { acts: 6, timeouts: 1, noContext: 0, capped: 0, timeoutShare: 0.143, flagged: false });
  assert.throws(() => createEventLog({ dir: d, id: '../x' }), /bad id/);
});

test('Q-V703-1 (b): the caps file and the relay gate — staleness window, daily allowance from the ledger, the person without a window', t => {
  const d = tmpdir(t), reg = path.join(d, 'generals.json');
  let now = T0;
  const arena = startArenaWorld({ dir: d, lineup: [{ id: 'G-ABC', playKey: 'KEY1', creator: 'kai' }], register: reg, now: () => now, limits: { ...ARENA_FAIRPLAY, actsPerDay: 2 } });
  const caps = readArenaCaps(arena.capsFileFor('KEY1'));
  assert.deepEqual([caps.schema, caps.id, caps.ledgerKey, caps.ledger, caps.person], [ARENA_CAPS_SCHEMA, 'G-ABC', 'G-ABC', `${reg}.acts.d`, false]);
  const person = readArenaCaps(arena.personCapsFile('PERSONKEY'));
  assert.deepEqual([person.id, person.ledgerKey, person.person, person.limits.actionTimeoutMs], ['person', 'person:PERSONKEY', true, Number.MAX_SAFE_INTEGER]);
  assert.throws(() => arenaCaps({ ...caps, ledger: 'relative.json' }), /absolute/);
  assert.throws(() => arenaCaps({ ...caps, schema: 'x' }), /schema/);
  const gate = createRelayArenaGate(caps, { now: () => now, wallet: GENERAL });
  assert.equal(submit(gate).status, 409, 'relay paths (no /gw) are gated');
  gate.before('/f/local-play/act/context'); now += ARENA_FAIRPLAY.actionTimeoutMs + 1;
  assert.equal(submit(gate).status, 408);
  gate.before('/f/local-play/act/context'); assert.equal(submit(gate), null);
  // a second world of the same General the same day shares the count (2 a day here)
  const d2 = tmpdir(t);
  const caps2 = readArenaCaps(startArenaWorld({ dir: d2, lineup: [{ id: 'G-ABC', playKey: 'KEY1', creator: 'kai' }], register: reg, now: () => now, limits: { ...ARENA_FAIRPLAY, actsPerDay: 2 } }).capsFileFor('KEY1'));
  const gate2 = createRelayArenaGate(caps2, { now: () => now, wallet: GENERAL });
  gate2.before('/f/local-play/act/context'); assert.equal(submit(gate2), null);
  gate2.before('/f/local-play/act/context'); assert.equal(submit(gate2).status, 429, 'the third action of the day, across two worlds');
  assert.deepEqual(readCounts(d, 'G-ABC').byType, { 'no-context': 1, context: 2, timeout: 1, act: 1 });
  // the person: no window, the same daily allowance
  const pg = createRelayArenaGate(person, { now: () => now, wallet: GENERAL });
  pg.before('/f/local-play/act/context'); now += 3_600_000;
  assert.equal(submit(pg), null, 'a page may wait for its owner');
});

test('the relay server: --arena-caps parses (absolute only); with a gate, a refused submit never reaches the act route; a passed one does', async t => {
  const d = tmpdir(t);
  const base = ['--local-play', '--rpc', 'http://127.0.0.1:41531', '--program', 'P', '--season', 'S', '--wallet', 'W', '--ruleset-hash', 'ab'.repeat(32), '--prepare-bin', '/x/d', '--cu-limit', '1', '--loaded-limit', '1', '--listen-port', '41530'];
  const capsFile = path.join(d, 'caps.json');
  writeFileSync(capsFile, JSON.stringify(capsFor({ id: 'G-X', ledgerKey: 'G-X', limits: { ...ARENA_FAIRPLAY, actsPerDay: 1 }, ledger: path.join(d, 'g.json.acts.d'), dir: d })));
  assert.equal(parseArgs([...base, '--arena-caps', capsFile]).arenaCaps, capsFile);
  assert.equal(parseArgs(base).arenaCaps, undefined, 'without it the parse is as before');
  assert.throws(() => parseArgs([...base, '--arena-caps', 'caps.json']), /absolute/);
  const seen = [];
  const act = { context: async () => { seen.push('context'); return { ok: 1 }; }, submit: async () => { seen.push('submit'); return { status: 'submitted' }; }, status: async () => ({}), close() {}, closed: () => false };
  const relay = { info: () => ({ localPlay: true }), prepare: async () => ({}), submit: async () => ({}), status: async () => ({}), close() {}, closed: () => false };
  const s = await serveLocalPlayRelay(relay, 0, { act, arena: createRelayArenaGate(readArenaCaps(capsFile), { wallet: GENERAL }) });
  t.after(() => s.close());
  const post = (route, body = {}) => fetch(`http://127.0.0.1:${s.port}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const r1 = await post('/f/local-play/act/submit', own());
  assert.deepEqual([r1.status, (await r1.json()).code], [409, 'ArenaNoContext']);
  assert.equal((await post('/f/local-play/act/context')).status, 200);
  assert.equal((await post('/f/local-play/act/submit', own())).status, 200);
  await post('/f/local-play/act/context');
  const r4 = await post('/f/local-play/act/submit', own());
  assert.deepEqual([r4.status, (await r4.json()).code], [429, 'ArenaDailyCap']);
  assert.deepEqual(seen, ['context', 'submit', 'context'], 'refused submits never reached the act route');
  assert.equal((await fetch(`http://127.0.0.1:${s.port}/f/local-play/info`)).status, 200, 'reads are not gated');
});

test('verify-703-delta: a ledger that cannot be written refuses the action (503, nothing sent) and the relay keeps serving', async t => {
  const d = tmpdir(t), ledger = path.join(d, 'g.json.acts.d');
  writeFileSync(ledger, 'x');   // (the ledger directory is a file: every write of the count fails — not tampering, a fault)
  const gate = createRelayArenaGate(capsFor({ id: 'G-F', ledgerKey: 'G-F', ledger, dir: d }), { wallet: GENERAL });
  assert.equal(gate.before('/f/local-play/act/context'), null);
  const stop = submit(gate);
  assert.deepEqual([stop.status, stop.error], [503, 'ArenaLedgerUnavailable']);
  assert.equal(readCounts(d, 'G-F').byType['ledger-fault'], 1);
  const seen = [];
  const act = { context: async () => ({}), submit: async () => { seen.push('submit'); return {}; }, status: async () => ({}), close() {}, closed: () => false };
  const relay = { info: () => ({ localPlay: true }), prepare: async () => ({}), submit: async () => ({}), status: async () => ({}), close() {}, closed: () => false };
  const s = await serveLocalPlayRelay(relay, 0, { act, arena: gate });
  t.after(() => s.close());
  const post = (route, body = {}) => fetch(`http://127.0.0.1:${s.port}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify(body) });
  await post('/f/local-play/act/context');
  const r = await post('/f/local-play/act/submit', own());
  assert.deepEqual([r.status, (await r.json()).code], [503, 'ArenaLedgerUnavailable']);
  assert.equal((await post('/f/local-play/act/context')).status, 200, 'the relay is still up');
  assert.deepEqual(seen, [], 'the refused submit never reached the act route');
});
