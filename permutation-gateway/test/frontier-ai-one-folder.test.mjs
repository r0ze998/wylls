// launch-lane3 (2026-12-26, found by the lane's checker): ONE PROCESS PER FOLDER for an AI player of the devnet world
// (workstreams/13-citizens/resident/devnet/lock.mjs). Two processes over one `--dir` each counted for themselves and
// together passed the day's limits and the turns between two marches. KEY-FREE: files in a temporary folder and a clock
// that is moved by hand; process numbers and machine names are the test's own, no process is started or asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lockFolder, LOCK_FILE, BEAT_MS, STALE_MS } from '../../workstreams/13-citizens/resident/devnet/lock.mjs';

const T0 = Date.UTC(2026, 11, 26, 0, 0, 0);
/** A folder, a clock (`wait` moves it; `meanwhile` is what happens while somebody waits) and the machine's living processes. */
function place(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ai-folder-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const w = { dir, file: path.join(dir, LOCK_FILE), t: T0, living: new Set(), waited: [], meanwhile: async () => {} };
  w.start = (pid, over = {}) => { w.living.add(pid); return lockFolder(dir, { pid, host: 'mac', now: () => w.t, alive: p => w.living.has(p), wait: async ms => { w.waited.push(ms); await w.meanwhile(ms); w.t += ms; }, ...over }).then(l => { utimesSync(w.file, new Date(w.t), new Date(w.t)); return l; }); };
  w.holder = () => JSON.parse(readFileSync(w.file, 'utf8')).pid;
  return w;
}
const refused = p => assert.rejects(p, e => { assert.equal(e.code, 'ResidentFolderInUse'); assert.match(e.message, /another resident is running in this folder \(process 11 on mac, since 2026-12-26T/); assert.match(e.message, /stop that one first, or give this one a --dir of its own/); return true; });

test('the second process does not start and says why; after the first has ended it does', async t => {
  const w = place(t), first = await w.start(11);
  assert.equal(statSync(w.file).mode & 0o777, 0o600);
  await refused(w.start(12)); assert.equal(w.holder(), 11, 'the first one\'s lock is as it was');
  w.t += 10 * STALE_MS; first.beat(); w.t += 1_000; await refused(w.start(12));
  first.release(); assert.equal(existsSync(w.file), false);
  const second = await w.start(12); assert.equal(w.holder(), 12);
  first.release(); assert.equal(w.holder(), 12, 'an old holder never takes the new one\'s lock away'); second.release();
});

test('a lock left by a killed process: its number is nobody\'s now — taken over at once', async t => {
  const w = place(t); await w.start(11); w.living.delete(11); w.t += 1_000; w.waited.length = 0;
  const next = await w.start(12); assert.equal(w.holder(), 12); assert.ok(w.waited.every(ms => ms < 1_000)); next.release();
  // (a machine that starts its programs in the same order gives the same number again: whoever wrote it is gone)
  await w.start(11); const again = await w.start(11, {}); assert.equal(w.holder(), 11); again.release();
});

test('the killed process\'s number belongs to another program now: taken over once the lock has gone cold, not before — and a holder that has only slept is not robbed', async t => {
  const w = place(t); await w.start(11);
  w.t += STALE_MS - 5_000; await refused(w.start(12));
  w.t += 10_000; w.waited.length = 0;
  const next = await w.start(12); assert.equal(w.holder(), 12); assert.ok(w.waited[0] > BEAT_MS, 'watched for longer than one beat'); next.release();
  const sleeper = await w.start(11); w.t += 60 * STALE_MS;   // (the machine slept; both wake up)
  w.meanwhile = async () => { sleeper.beat(); };
  await refused(w.start(12)); assert.equal(w.holder(), 11); sleeper.release();
});

test('a holder on another machine cannot be asked for: judged by its beat', async t => {
  const w = place(t), far = await w.start(11, { host: 'mac' }); w.living.delete(11);
  await refused(w.start(12, { host: 'server' }));
  w.t += STALE_MS + 1_000; const next = await w.start(12, { host: 'server' }); assert.equal(w.holder(), 12);
  far.release(); assert.equal(w.holder(), 12); next.release();
});

test('two starters find the same old lock at once: exactly one goes on', async t => {
  const w = place(t); await w.start(11); w.living.delete(11);
  const real = ms => new Promise(r => setTimeout(r, Math.min(ms, 60)));
  const got = await Promise.allSettled([w.start(21, { wait: real }), w.start(22, { wait: real }), w.start(23, { wait: real })]);
  assert.deepEqual(got.map(x => x.status).sort(), ['fulfilled', 'rejected', 'rejected']);
  assert.equal(w.holder(), [21, 22, 23][got.findIndex(x => x.status === 'fulfilled')]); got.find(x => x.value)?.value.release();
});

test('the lock deleted by hand while the resident runs: written again at its next beat; if a second one took the folder meanwhile, the first stops itself', async t => {
  const w = place(t), lost = []; const first = await w.start(11, { onLost: () => lost.push(11) });
  rmSync(w.file); assert.equal(first.beat(), true); assert.equal(w.holder(), 11);
  rmSync(w.file); const second = await w.start(12);
  assert.equal(first.beat(), false); assert.deepEqual(lost, [11]); assert.equal(w.holder(), 12); second.release();
});

test('a file that is no lock (cut off while it was written): in use while it is fresh, taken over when it is cold', async t => {
  const w = place(t); writeFileSync(w.file, ''); utimesSync(w.file, new Date(w.t), new Date(w.t));
  await assert.rejects(w.start(12), e => e.code === 'ResidentFolderInUse' && /process unknown on unknown/.test(e.message));
  w.t += STALE_MS + 1; const next = await w.start(12); assert.equal(w.holder(), 12); next.release();
});

test('the program takes its folder before a key is made or a count is read, lets go at every end, and stops when it lost it', () => {
  const src = readFileSync(new URL('../../workstreams/13-citizens/resident/devnet/client.mjs', import.meta.url), 'utf8');
  const main = src.slice(src.indexOf('export async function main('), src.indexOf('async function play('));
  assert.match(main, /lock = await lockFolder\(o\.dir, \{ onLost: \(\) => stop\.abort\([^)]*\) \}\); \} catch \(e\) \{ out\('lock', \{ outcome: 'refused', code: e\.code \?\? null, why: e\.message \}\); return 2; \}\n  try \{ return await play\(o, \{ out, stop, deps \}\); \} finally \{ lock\.release\(\); \}/);
  for (const w of ['keyOf(', 'openState(', 'createBudget(', 'createDevnetMarches(']) { assert.ok(!main.includes(w), w); assert.ok(src.indexOf(w, src.indexOf('async function play(')) > 0, w); }
});
