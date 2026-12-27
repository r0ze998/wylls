// (2026-12-26, launch) One player, several clients on one computer: the turn that they take in the player's folder
// (src/player-turn.mjs). What it is for is tested with real bridges (play-bridge-answers A7 to A12; play-bridge-march M16).
// KEY-FREE: files in a temporary folder.
//   T1 one at a time, also after a call that failed     T2 what another client wrote is told once
//   T3 a turn left behind is free: at once when its program has ended here, else after a hundred looks that found nothing new
//   T4 a client at work is waited for, from the call's own arrival on, then named; nothing is done meanwhile
//   T5 two clients find the same turn left behind: the slower one does not take away what the quicker one has now
//   T6 a call that takes long keeps its turn; one that hangs does not keep it for ever
//   T7 a client that stood still finds its turn gone, and writes nothing more     T8 the turn is taken in one step
//   T9 a store that writes in its own turn only, and asks once more when the write is done
//   T10 a write of the real store that another client overtakes, at three moments: what that one wrote stays
//   T11 what is left half-written when a turn begins is taken away, and nothing else
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import path from 'node:path';
import { placeOf, playerTurn, TURN_BEAT_MS, TURN_LOOK_MS, TURN_LOOKS, TURN_WAIT_MS } from '../src/player-turn.mjs';
import { createStateStore } from '../../../../permutation-gateway/src/state-store.mjs';

const folder = async fn => { const dir = mkdtempSync(path.join(tmpdir(), 'mcp-turn-')); try { await fn(dir, path.join(dir, 'bridge.turn')); } finally { rmSync(dir, { recursive: true, force: true }); } };
const nap = ms => new Promise(r => setTimeout(r, ms));
/** No program has this process id. */
const NOBODY = 2 ** 30, HERE = placeOf();

test('T1 one at a time, whoever asks; a call that failed gives the turn back; the folder is made when it is not there', () => folder(async (root, _) => {
  const dir = path.join(root, 'new', 'player'), clients = [1, 2, 3].map(() => playerTurn(dir, { everyMs: 1 })), seen = [];
  let inside = 0;
  const call = (c, i) => c.alone(async () => { inside++; seen.push(inside); await nap(3); inside--; if (i % 4 === 3) throw new Error(`call ${i}`); return i; });
  const r = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => call(clients[i % 3], i)));
  assert.deepEqual(seen, Array(12).fill(1));
  assert.deepEqual(r.map(x => x.status === 'fulfilled' ? x.value : x.reason.message), Array.from({ length: 12 }, (_, i) => (i % 4 === 3 ? `call ${i}` : i)));
  assert.deepEqual(readdirSync(dir), [], 'nothing is left in the folder');
  await assert.rejects(call(clients[0], 3), /^Error: call 3$/); assert.deepEqual(readdirSync(dir), [], 'nor by a call that failed');
}));

test('T2 what another client of the player wrote is told to this one, once; its own writes are not; a first call is told to read everything', () => folder(async dir => {
  const [a, b] = [playerTurn(dir), playerTurn(dir)], told = [];
  const write = (what, f = 'state.json') => writeFileSync(path.join(dir, f), what);
  const go = (c, what = null, f) => c.alone(async ({ changed }) => { told.push(changed); if (what !== null) write(what, f); });
  await go(a, '1'); await go(a, 'its own'); await go(a);
  await go(b); await go(a);                                // (b only looked, and wrote nothing)
  await go(b, 'an order of b'); await go(a); await go(a);
  for (const f of ['devnet-budget.json', 'devnet-sigs.json', 'devnet-marches.json']) { await go(b, f, f); await go(a); }
  assert.deepEqual(told, [true, false, false, true, false, false, true, false, false, true, false, true, false, true]);
}));

test('T3 a turn that was left behind is free: at once when its program has ended on this computer, else after a hundred looks that found nothing new in it', () => folder(async (dir, file) => {
  /** How many looks a call needs until it has the turn that `had` is in. */
  const looks = async had => { let n = 0; writeFileSync(file, had); assert.equal(await playerTurn(dir, { everyMs: 1, looks: 20 }).alone(async () => 'done', { go: () => { n++; } }), 'done', had); assert.equal(existsSync(file), false); return n; };
  assert.equal(await looks(`${NOBODY} ${HERE} ended 7`), 2, 'one look finds it so, the next one takes the turn');
  // (its process id is another program's by now; it was written on another computer, or in a container; it holds nothing that can be read)
  for (const had of [`${process.pid} ${HERE} stands-still 7`, `${NOBODY} another-computer at-work 7`, '', 'not a turn']) assert.equal(await looks(had), 22, had);
  assert.deepEqual(readdirSync(dir), []);
  // (on Linux a sandbox counts process ids of its own, and may have the computer's name all the same)
  const [none, one, two] = [() => { throw new Error('no such file'); }, () => 'pid:[4026531836]', () => 'pid:[4026532211]'].map(placeOf);
  assert.deepEqual([none, new Set([none, one, two]).size, [one, two].some(x => /\s/.test(x))], [encodeURIComponent(hostname()), 3, false]);
  assert.ok(TURN_LOOKS * TURN_LOOK_MS >= 5 * TURN_BEAT_MS && TURN_LOOKS * TURN_LOOK_MS < TURN_WAIT_MS, 'one at work is heard several times before it counts as gone; one that is gone keeps no call out');
}));

test('T4 a client at work is waited for; when that takes too long the player hears why, and nothing was done', () => folder(async (dir, file) => {
  const had = `${process.pid} ${HERE} at-work 7`; writeFileSync(file, had);
  let done = 0; const fn = async () => { done++; }, busy = e => e.code === 'PlayerBusy' && e.retryable === true && /another client of this player on this computer .* nothing was done here: ask again/.test(e.message);
  await assert.rejects(playerTurn(dir, { waitMs: 30, everyMs: 5 }).alone(fn), busy);
  // (a call that waited behind another one of its own client has used up its wait: it is not begun again)
  const late = Date.now(); await assert.rejects(playerTurn(dir).alone(fn, { since: late - TURN_WAIT_MS }), busy); assert.ok(Date.now() - late < TURN_WAIT_MS / 2);
  // (one that shall not begin any more does not wait any longer)
  let asked = 0; await assert.rejects(playerTurn(dir, { everyMs: 1 }).alone(fn, { go: () => { if (++asked > 3) throw new Error('stopped'); } }), /^Error: stopped$/);
  assert.deepEqual([done, readFileSync(file, 'utf8')], [0, had], 'its turn is not touched');
  const waiting = playerTurn(dir, { everyMs: 2 }).alone(fn);
  await nap(20); assert.equal(done, 0); rmSync(file); await waiting; assert.equal(done, 1);
  await playerTurn(dir).alone(fn, { since: Date.now() - TURN_WAIT_MS }); assert.equal(done, 2, 'a free turn is taken, however late it is');
  assert.ok(TURN_WAIT_MS <= 30_000, 'many clients give a tool call up after 60 seconds');
}));

test('T5 two clients find the same turn left behind: the slower one puts back what the quicker one has taken by then', () => folder(async (dir, file) => {
  writeFileSync(file, `${NOBODY} ${HERE} ended 7`);
  const fresh = `${process.pid} ${HERE} the-quicker-one 1`;
  // (between this one's look and its move the other one has cleared the old turn and taken its own)
  const slower = playerTurn(dir, { waitMs: 30, everyMs: 5, alive: pid => { if (pid !== NOBODY) return true; writeFileSync(file, fresh); return false; } });
  await assert.rejects(slower.alone(async () => { throw new Error('both at work'); }), { code: 'PlayerBusy' });
  assert.deepEqual([readFileSync(file, 'utf8'), readdirSync(dir)], [fresh, ['bridge.turn']]);
}));

test('T6 a call that takes long keeps its turn, for it says all the while that it is at work; one that hangs says so no longer', () => folder(async dir => {
  const o = { beatMs: 5, everyMs: 1, looks: 40 }, did = [], b = playerTurn(dir, o);
  const slow = playerTurn(dir, o).alone(async () => { did.push('a begins'); await nap(400); did.push('a ends'); });
  await b.alone(async () => { did.push('b'); }); await slow;
  assert.deepEqual(did, ['a begins', 'a ends', 'b']);
  let end; const hangs = playerTurn(dir, { ...o, longestMs: 50 }).alone(() => new Promise(r => { end = r; }));
  assert.equal(await b.alone(async () => 'b again'), 'b again'); end(); await hangs;
  assert.deepEqual(readdirSync(dir), []);
}));

test('T7 a client that stood still finds its turn gone: it writes nothing more, leaves the other one\'s turn alone, and reads everything again at its next call', () => folder(async (dir, file) => {
  const a = playerTurn(dir, { beatMs: 1e6 }), b = playerTurn(dir, { everyMs: 1, looks: 20 });
  assert.throws(() => a.hold(), { code: 'TurnLost' }, 'outside a call nothing is written either');
  let wake; const asleep = new Promise(r => { wake = r; });
  const first = a.alone(async () => { a.hold(); await asleep; a.hold(); writeFileSync(path.join(dir, 'state.json'), 'what a had in its memory'); });
  await b.alone(async () => {
    writeFileSync(path.join(dir, 'state.json'), 'what b wrote'); wake();
    // (whether an order had left by then, the call itself has to say: play-bridge-answers.test.mjs A11)
    await assert.rejects(first, e => e.code === 'TurnLost' && !('sent' in e) && e.retryable === true && /play_status/.test(e.message));
    b.hold();
  });
  assert.deepEqual([readFileSync(path.join(dir, 'state.json'), 'utf8'), existsSync(file)], ['what b wrote', false]);
  await b.alone(async ({ changed }) => assert.equal(changed, false)); await a.alone(async ({ changed }) => assert.equal(changed, true));
  // (that it is at work it says in its own turn, never in the other one's)
  const others = '1 another-computer at-work 1';
  await playerTurn(dir, { beatMs: 1 }).alone(async () => { rmSync(file); writeFileSync(file, others); await nap(40); });
  assert.equal(readFileSync(file, 'utf8'), others);
}));

test('T8 the turn is taken in one step: made, or not; no client looks first and writes then', () => folder(async (dir, file) => {
  // (a name that is there, though a look through it finds nothing)
  symlinkSync(path.join(dir, 'nowhere'), file);
  await assert.rejects(playerTurn(dir, { waitMs: 10, everyMs: 2 }).alone(async () => { throw new Error('taken'); }), { code: 'PlayerBusy' });
  assert.deepEqual(readdirSync(dir), ['bridge.turn']);
}));

test('T9 a store that writes in its own turn only: not once the turn is gone, and a write for which the disk took longer than the others wait is not taken as done', () => folder(async (dir, file) => {
  const others = '1 another-client at-work 1', wrote = [], a = playerTurn(dir);
  const store = a.guarded({ state: 'its state', save(x) { wrote.push(x); if (x === 'slow') writeFileSync(file, others); return this.state; } }), lost = e => e.code === 'TurnLost';
  assert.throws(() => store.save('no call'), lost);
  await a.alone(async () => { assert.equal(store.save('quick'), 'its state'); assert.throws(() => store.save('slow'), lost); assert.throws(() => store.save('late'), lost); });
  assert.deepEqual([wrote, readFileSync(file, 'utf8')], [['quick', 'slow'], others]);
}));

test('T10 a write that another client overtakes, wherever it stood still: what that one wrote stays, and the writer hears that its turn is gone', () => folder(async (root, _) => {
  const real = () => createStateStore(path.join(root, 'x', 'state.json')), moments = {
    // (each: when the other client goes on, in the middle of one write of the first one)
    'before its copy is there': (store, overtaken) => { let had; Object.defineProperty(store, 'state', { get: () => { overtaken(); return had; }, set: v => { had = v; } }); return s => { had = s; store.save(); }; },
    'while it writes its copy': (store, overtaken) => s => store.save({ ...s, toJSON: () => { overtaken(); return s; } }),
    'when it has asked whether its copy may take the place, and the answer was yes': (store, overtaken, given) => { given.asked = overtaken; return s => store.save(s); },
  };
  for (const [when, prepare] of Object.entries(moments)) {
    const dir = path.join(root, 'x'), file = path.join(dir, 'state.json'), store = real(), { save } = store, given = {};
    store.save = function (state, o) { return save.call(this, state, { beforeReplace: () => { o.beforeReplace(); given.asked?.(); } }); };
    const a = playerTurn(dir), others = [];
    // (all of the other client's call is done before the first one goes on: it finds the turn left behind, takes it, reads and writes)
    const overtaken = () => { if (others.length) return; for (const fn of [() => {}, () => writeFileSync(file, '{"by":"b"}')]) others.push(playerTurn(dir, { alive: () => false, everyMs: 1 }).alone(async () => fn())); };
    await a.alone(async () => { a.guarded(store); store.save({ by: 'a' }); assert.equal(readFileSync(file, 'utf8'), '{\n  "by": "a"\n}');
      const write = prepare(store, overtaken, given); assert.throws(() => write({ by: 'a', late: true }), { code: 'TurnLost' }, when); assert.equal(others.length, 2, when); });
    await Promise.all(others);
    assert.deepEqual([readFileSync(file, 'utf8'), readdirSync(dir)], ['{"by":"b"}', ['state.json']], when); rmSync(dir, { recursive: true });
  }
}));

test('T11 a turn begins with taking away what another client left half-written of the player\'s files; everything else in the folder stays', () => folder(async (dir, file) => {
  const half = ['state.json.4711.00ff00ff00ff00ff.tmp', 'state.json.4712.0123456789abcdef.tmp', 'devnet-budget.json.tmp', 'devnet-sigs.json.tmp', 'devnet-marches.json.tmp'];
  // (keys are made outside a turn: a copy of one may be another window's, at work now; a folder of that name is nobody's copy)
  const stay = ['state.json', 'state.json.kept', 'devnet-budget.json', 'wallet.json.tmp', 'session.json.4711.tmp', 'decisions.jsonl', 'HALT', 'notes.tmp'], a = playerTurn(dir);
  mkdirSync(path.join(dir, 'state.json.tmp'));
  for (let i = 0; i < 2; i++) {
    for (const f of [...half, ...stay]) writeFileSync(path.join(dir, f), f);
    assert.deepEqual(await a.alone(async () => readdirSync(dir).sort()), [...stay, 'state.json.tmp', path.basename(file)].sort(), `its call no. ${i + 1}`);
  }
}));
