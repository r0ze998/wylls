// Plays jobs on a few threads. Every thread loads the tree's engine once, behind the repository's no-keys guard: a match
// that reached a key API would fail instead of using it.
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

/** The most threads a run may take (this machine is shared). */
export const MAX_WORKERS = 4;

/** `jobs`: `[{style, seat, seed, watch?}]`; `onRecord(record, job)` as each one ends. Resolves when all have. */
export function playAll({ dir, tree, jobs, workers = MAX_WORKERS, onRecord }) {
  const n = Math.max(1, Math.min(MAX_WORKERS, workers, availableParallelism(), jobs.length)), todo = [...jobs];
  if (!jobs.length) return Promise.resolve();
  return Promise.all(Array.from({ length: n }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { dir, tree } });
    let job = null, over = false;
    const next = () => { job = todo.shift() ?? null; if (job) w.postMessage(job); else { over = true; w.terminate().then(() => done(), fail); } };
    w.on('message', m => { if (m.ready) return next(); try { onRecord(m.record, job); } catch (e) { fail(e); w.terminate(); return; } next(); });
    w.on('error', fail);
    w.on('exit', code => { if (!over) fail(new Error(`a playing thread stopped (${code}) at ${JSON.stringify(job)}`)); });
  }))).then(() => {});
}

if (!isMainThread && workerData?.dir) {
  await import('../../ci/no-keys-guard.mjs');
  const { openTree } = await import('./tree.mjs'), { playScripted } = await import('./play.mjs');
  const X = await openTree(workerData.dir);
  parentPort.on('message', async job => parentPort.postMessage({ record: await playScripted(X, workerData.tree, job) }));
  parentPort.postMessage({ ready: true });
}
