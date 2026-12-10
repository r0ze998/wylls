// AI General arena, round c (owner answers Q-V703-1/2/6, 2026-12-11 03:26): the fair-play caps INSIDE the General's
// relay (local-play-relay-server.mjs `--arena-caps`, arena/relay-caps.mjs) — a General that calls its relay port
// directly meets the same 20 s staleness window and daily allowance; the daily count is summed per General across all
// worlds of the register (arena/act-ledger.mjs); the event log keeps per-type counts and caps its lines
// (arena/event-log.mjs). The real relay server with a stand-in act object, on loopback 41530–41531 only; temp dirs; no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createActLedger, ledgerFileOf, LEDGER_SCHEMA } from '../src/frontier/arena/act-ledger.mjs';
import { createEventLog, readCounts, EVENT_LOG_MAX_LINES } from '../src/frontier/arena/event-log.mjs';
import { ARENA_CAPS_SCHEMA, arenaCaps, capsFor, createRelayArenaGate, readArenaCaps } from '../src/frontier/arena/relay-caps.mjs';
import { ARENA_FAIRPLAY, fairPlaySummaryFromCounts } from '../src/frontier/arena/fairplay.mjs';
import { startArenaWorld } from '../src/frontier/arena/arena-world.mjs';
import { parseArgs, serveLocalPlayRelay } from '../src/frontier/local-play-relay-server.mjs';

const T0 = Date.UTC(2026, 11, 11, 5);
const tmpdir = t => { const d = mkdtempSync(path.join(os.tmpdir(), 'wylls-arena-caps-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('Q-V703-2 (c): the daily allowance is one count per General across worlds (one ledger beside the register), per UTC day', t => {
  const d = tmpdir(t), reg = path.join(d, 'generals.json');
  assert.equal(ledgerFileOf(reg), `${reg}.acts.json`);
  const worldA = createActLedger(ledgerFileOf(reg)), worldB = createActLedger(ledgerFileOf(reg));
  const day = Math.floor(T0 / 86_400_000);
  for (let i = 0; i < 3; i++) assert.equal(worldA.spend('G-1', day, 5).ok, true);
  for (let i = 0; i < 2; i++) assert.equal(worldB.spend('G-1', day, 5).ok, true);
  assert.deepEqual(worldA.spend('G-1', day, 5), { ok: false, used: 5 }, 'the second world\'s actions count against the first\'s');
  assert.equal(worldB.spend('G-2', day, 5).ok, true, 'another General has its own count');
  assert.equal(worldA.spend('G-1', day + 1, 5).ok, true, 'a new UTC day');
  worldA.spend('G-1', day + 3, 5);
  const j = JSON.parse(readFileSync(ledgerFileOf(reg), 'utf8'));
  assert.equal(j.schema, LEDGER_SCHEMA);
  assert.deepEqual(Object.keys(j.days).map(Number).sort(), [day + 3], 'old days are dropped');
  // a stale lock left by a crashed relay is taken over; a fresh one makes the writer wait and then refuse
  mkdirSync(`${ledgerFileOf(reg)}.lock`);
  assert.throws(() => createActLedger(ledgerFileOf(reg), { now: () => Date.now() }).spend('G-1', day + 3, 5), e => e.code === 'ArenaLedgerBusy' || /busy/.test(e.message));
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
  assert.deepEqual([caps.schema, caps.id, caps.ledgerKey, caps.ledger, caps.person], [ARENA_CAPS_SCHEMA, 'G-ABC', 'G-ABC', `${reg}.acts.json`, false]);
  const person = readArenaCaps(arena.personCapsFile('PERSONKEY'));
  assert.deepEqual([person.id, person.ledgerKey, person.person, person.limits.actionTimeoutMs], ['person', 'person:PERSONKEY', true, Number.MAX_SAFE_INTEGER]);
  assert.throws(() => arenaCaps({ ...caps, ledger: 'relative.json' }), /absolute/);
  assert.throws(() => arenaCaps({ ...caps, schema: 'x' }), /schema/);
  const gate = createRelayArenaGate(caps, { now: () => now });
  assert.equal(gate.before('/f/local-play/act/submit').status, 409, 'relay paths (no /gw) are gated');
  gate.before('/f/local-play/act/context'); now += ARENA_FAIRPLAY.actionTimeoutMs + 1;
  assert.equal(gate.before('/f/local-play/act/submit').status, 408);
  gate.before('/f/local-play/act/context'); assert.equal(gate.before('/f/local-play/act/submit'), null);
  // a second world of the same General the same day shares the count (2 a day here)
  const d2 = tmpdir(t);
  const caps2 = readArenaCaps(startArenaWorld({ dir: d2, lineup: [{ id: 'G-ABC', playKey: 'KEY1', creator: 'kai' }], register: reg, now: () => now, limits: { ...ARENA_FAIRPLAY, actsPerDay: 2 } }).capsFileFor('KEY1'));
  const gate2 = createRelayArenaGate(caps2, { now: () => now });
  gate2.before('/f/local-play/act/context'); assert.equal(gate2.before('/f/local-play/act/submit'), null);
  gate2.before('/f/local-play/act/context'); assert.equal(gate2.before('/f/local-play/act/submit').status, 429, 'the third action of the day, across two worlds');
  assert.deepEqual(readCounts(d, 'G-ABC').byType, { 'no-context': 1, context: 2, timeout: 1, act: 1 });
  // the person: no window, the same daily allowance
  const pg = createRelayArenaGate(person, { now: () => now });
  pg.before('/f/local-play/act/context'); now += 3_600_000;
  assert.equal(pg.before('/f/local-play/act/submit'), null, 'a page may wait for its owner');
});

test('the relay server: --arena-caps parses (absolute only); with a gate, a refused submit never reaches the act route; a passed one does', async t => {
  const d = tmpdir(t);
  const base = ['--local-play', '--rpc', 'http://127.0.0.1:41531', '--program', 'P', '--season', 'S', '--wallet', 'W', '--ruleset-hash', 'ab'.repeat(32), '--prepare-bin', '/x/d', '--cu-limit', '1', '--loaded-limit', '1', '--listen-port', '41530'];
  const capsFile = path.join(d, 'caps.json');
  writeFileSync(capsFile, JSON.stringify(capsFor({ id: 'G-X', ledgerKey: 'G-X', limits: { ...ARENA_FAIRPLAY, actsPerDay: 1 }, ledger: path.join(d, 'g.json.acts.json'), dir: d })));
  assert.equal(parseArgs([...base, '--arena-caps', capsFile]).arenaCaps, capsFile);
  assert.equal(parseArgs(base).arenaCaps, undefined, 'without it the parse is as before');
  assert.throws(() => parseArgs([...base, '--arena-caps', 'caps.json']), /absolute/);
  const seen = [];
  const act = { context: async () => { seen.push('context'); return { ok: 1 }; }, submit: async () => { seen.push('submit'); return { status: 'submitted' }; }, status: async () => ({}), close() {}, closed: () => false };
  const relay = { info: () => ({ localPlay: true }), prepare: async () => ({}), submit: async () => ({}), status: async () => ({}), close() {}, closed: () => false };
  const s = await serveLocalPlayRelay(relay, 41530, { act, arena: createRelayArenaGate(readArenaCaps(capsFile)) });
  t.after(() => s.close());
  const post = route => fetch(`http://127.0.0.1:41530${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const r1 = await post('/f/local-play/act/submit');
  assert.deepEqual([r1.status, (await r1.json()).code], [409, 'ArenaNoContext']);
  assert.equal((await post('/f/local-play/act/context')).status, 200);
  assert.equal((await post('/f/local-play/act/submit')).status, 200);
  await post('/f/local-play/act/context');
  const r4 = await post('/f/local-play/act/submit');
  assert.deepEqual([r4.status, (await r4.json()).code], [429, 'ArenaDailyCap']);
  assert.deepEqual(seen, ['context', 'submit', 'context'], 'refused submits never reached the act route');
  assert.equal((await fetch('http://127.0.0.1:41530/f/local-play/info')).status, 200, 'reads are not gated');
});

test('verify-703-delta: a ledger that cannot be written refuses the action (503, nothing sent) and the relay keeps serving', async t => {
  const d = tmpdir(t), ledger = path.join(d, 'g.json.acts.json');
  mkdirSync(ledger);   // (the ledger path is a directory: every write of the count fails)
  const gate = createRelayArenaGate(capsFor({ id: 'G-F', ledgerKey: 'G-F', ledger, dir: d }));
  assert.equal(gate.before('/f/local-play/act/context'), null);
  const stop = gate.before('/f/local-play/act/submit');
  assert.deepEqual([stop.status, stop.error], [503, 'ArenaLedgerUnavailable']);
  assert.equal(readCounts(d, 'G-F').byType['ledger-fault'], 1);
  const seen = [];
  const act = { context: async () => ({}), submit: async () => { seen.push('submit'); return {}; }, status: async () => ({}), close() {}, closed: () => false };
  const relay = { info: () => ({ localPlay: true }), prepare: async () => ({}), submit: async () => ({}), status: async () => ({}), close() {}, closed: () => false };
  const s = await serveLocalPlayRelay(relay, 41531, { act, arena: gate });
  t.after(() => s.close());
  const post = route => fetch(`http://127.0.0.1:41531${route}`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: '{}' });
  await post('/f/local-play/act/context');
  const r = await post('/f/local-play/act/submit');
  assert.deepEqual([r.status, (await r.json()).code], [503, 'ArenaLedgerUnavailable']);
  assert.equal((await post('/f/local-play/act/context')).status, 200, 'the relay is still up');
  assert.deepEqual(seen, [], 'the refused submit never reached the act route');
});
