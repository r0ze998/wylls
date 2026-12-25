// (2026-12-26, launch) One player, several clients on one computer: the turn that they take in the player's folder
// (src/player-turn.mjs). What it is for is tested with real bridges (play-bridge-answers A7, A8; play-bridge-march M16).
// KEY-FREE: files in a temporary folder.
//   T1 one at a time, also after a call that failed     T2 what another client wrote is told once
//   T3 a turn left behind is free: its program ended, or it is too old, or nothing was ever written into it
//   T4 a client at work is waited for, then named; nothing is done meanwhile
//   T5 two clients find the same turn left behind: the slower one does not take away what the quicker one has now
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { playerTurn, TURN_OLD_MS, TURN_WAIT_MS } from '../src/player-turn.mjs';

const folder = async fn => { const dir = mkdtempSync(path.join(tmpdir(), 'mcp-turn-')); try { await fn(dir, path.join(dir, 'bridge.turn')); } finally { rmSync(dir, { recursive: true, force: true }); } };
const nap = ms => new Promise(r => setTimeout(r, ms));
/** No program has this process id. */
const NOBODY = 2 ** 30;

test('T1 one at a time, whoever asks; a call that failed gives the turn back; the folder is made when it is not there', () => folder(async (root, _) => {
  const dir = path.join(root, 'new', 'player'), clients = [1, 2, 3].map(() => playerTurn(dir, { everyMs: 1 })), seen = [];
  let inside = 0;
  const call = (c, i) => c.alone(async () => { inside++; seen.push(inside); await nap(3); inside--; if (i % 4 === 3) throw new Error(`call ${i}`); return i; });
  const r = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => call(clients[i % 3], i)));
  assert.deepEqual(seen, Array(12).fill(1));
  assert.deepEqual(r.map(x => x.status === 'fulfilled' ? x.value : x.reason.message), Array.from({ length: 12 }, (_, i) => (i % 4 === 3 ? `call ${i}` : i)));
  assert.deepEqual(readdirSync(dir), [], 'nothing is left in the folder');
}));

test('T2 what another client of the player wrote is told to this one, once; its own writes are not; a first call is told to read everything', () => folder(async dir => {
  const [a, b] = [playerTurn(dir), playerTurn(dir)], told = [];
  const write = (what, f = 'state.json') => writeFileSync(path.join(dir, f), what);
  const go = (c, what = null, f) => c.alone(async ({ changed }) => { told.push(changed); if (what !== null) write(what, f); });
  await go(a, '1'); await go(a, 'its own'); await go(a);
  await go(b); await go(a);                                // (b only looked)
  await go(b, 'an order of b'); await go(a); await go(a);
  for (const f of ['devnet-budget.json', 'devnet-sigs.json', 'devnet-marches.json']) { await go(b, f, f); await go(a); }
  assert.deepEqual(told, [true, false, false, true, false, false, true, false, false, true, false, true, false, true]);
}));

test('T3 a turn that was left behind is free: its program ended, it is older than any call, or nothing was ever written into it', () => folder(async (dir, file) => {
  const free = async had => { writeFileSync(file, had); const t0 = Date.now(); assert.equal(await playerTurn(dir, { everyMs: 1 }).alone(async () => 'done'), 'done', had); assert.ok(Date.now() - t0 < TURN_WAIT_MS / 2); assert.equal(existsSync(file), false); };
  await free(`${NOBODY} ${Date.now()} ended`);
  await free(`${process.pid} ${Date.now() - TURN_OLD_MS - 1} old`);
  await free('');
  await free('not a turn');
  assert.deepEqual(readdirSync(dir), []);
}));

test('T4 a client at work is waited for; when that takes too long the player hears why, and nothing was done', () => folder(async (dir, file) => {
  const had = `${process.pid} ${Date.now()} at work`; writeFileSync(file, had);
  let done = 0;
  await assert.rejects(playerTurn(dir, { waitMs: 30, everyMs: 5 }).alone(async () => { done++; }), e => e.code === 'PlayerBusy' && e.retryable === true && /another client of this player on this computer .* nothing was done here: ask again/.test(e.message));
  assert.deepEqual([done, readFileSync(file, 'utf8')], [0, had], 'its turn is not touched');
  const waiting = playerTurn(dir, { everyMs: 2 }).alone(async () => { done++; });
  await nap(20); assert.equal(done, 0); rmSync(file); await waiting; assert.equal(done, 1);
  assert.ok(TURN_WAIT_MS <= 30_000, 'many clients give a tool call up after 60 seconds');
}));

test('T5 two clients find the same turn left behind: the slower one puts back what the quicker one has taken by then', () => folder(async (dir, file) => {
  writeFileSync(file, `${NOBODY} ${Date.now()} ended`);
  const fresh = `${process.pid} ${Date.now()} the quicker one`;
  // (between this one's look and its move the other one has cleared the old turn and taken its own)
  const slower = playerTurn(dir, { waitMs: 30, everyMs: 5, alive: pid => { if (pid !== NOBODY) return true; writeFileSync(file, fresh); return false; } });
  await assert.rejects(slower.alone(async () => { throw new Error('both at work'); }), { code: 'PlayerBusy' });
  assert.deepEqual([readFileSync(file, 'utf8'), readdirSync(dir)], [fresh, ['bridge.turn']]);
}));
