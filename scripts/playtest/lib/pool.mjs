// Plays jobs on a few threads. Every thread loads the tree's engine once, behind the repository's no-keys guard: a match
// that reached a key API would fail instead of using it.
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { hungRecord, LIMIT_S, runJobs } from './jobs.mjs';

/** The most threads a run may take (this machine is shared). */
export const MAX_WORKERS = 4;

/**
 * `jobs`: `[{style, seat, seed, watch?}]`; `onRecord(record, job)` as each one ends. Resolves when all have. A match that does not
 * answer for `limit` seconds is recorded as one that hangs, and its thread replaced.
 */
export const playAll = ({ dir, tree, jobs, workers = MAX_WORKERS, limit = LIMIT_S, onRecord }) => runJobs({ jobs, n: Math.min(MAX_WORKERS, workers, availableParallelism()), limit: limit * 1000, onRecord,
  open: () => new Worker(new URL(import.meta.url), { workerData: { dir, tree } }), hung: (job, seconds) => hungRecord(tree, job, seconds) });

if (!isMainThread && workerData?.dir) {
  await import('../../ci/no-keys-guard.mjs');
  const { openTree } = await import('./tree.mjs'), { playAny } = await import('./openings.mjs');
  const X = await openTree(workerData.dir);
  parentPort.on('message', async job => parentPort.postMessage({ record: await playAny(X, workerData.tree, job) }));
  parentPort.postMessage({ ready: true });
}
