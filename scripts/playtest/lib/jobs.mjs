// Gives jobs to a few hands and never waits for one of them for ever: a hand that stops is an error of the run, a hand that does not
// answer is a match that hangs — written down as one, the hand taken away and another put in its place. PURE: what a hand is
// (a thread, pool.mjs; a stand-in in the tests) is handed in.
import { playedBy } from './players.mjs';
import { base, resultPart } from './record.mjs';

/** The longest a match may take (a match takes a second or two; a busy machine needs some tens). */
export const LIMIT_S = 300;

/**
 * Runs `f(beat)` and gives up when `beat(where)` has not been called for `ms`: a page in an endless loop never answers, and whoever
 * waits for it alone waits for ever. The error names the last place that was reached.
 */
export function withBeat(ms, f) {
  let clock = null, last = 'the start';
  return new Promise((ok, no) => {
    const beat = where => { if (where) last = where; clearTimeout(clock); clock = setTimeout(() => no(new Error(`no answer for ${Math.round(ms / 1000)} s, last at ${last}: it hangs`)), ms); };
    beat();
    f(beat).then(ok, no).finally(() => clearTimeout(clock));
  });
}

/**
 * The matches of a browser set: every nation in every world, or (`rotate`) one nation a world, the next world with the next nation.
 * A dozen matches then show six worlds and not one, and every nation is still played equally often: so the number of worlds must
 * be a multiple of the number of nations. → `{jobs}` or `{refused}`.
 */
export function pageJobs({ seeds, seats, devices, rotate = false }) {
  if (rotate && seeds.length % seats.length) return { refused: `--rotate plays each world with one nation: ${seeds.length} worlds are no multiple of ${seats.length} nations` };
  return { jobs: seeds.flatMap((seed, i) => (rotate ? [seats[i % seats.length]] : seats).flatMap(seat => devices.map(device => ({ device, seat, seed })))) };
}

/** The record of a match that never came back. */
export const hungRecord = (tree, { style, seat, seed }, seconds) => ({ ...base({ kind: 'scripted', tree: playedBy(tree, style), style, seat, seed }), ...resultPart(null), frozen: 0, errors: [`no answer for ${seconds} s: the match hangs`], ms: seconds * 1000 });

/**
 * Plays `jobs` on `n` hands. `open()` → a hand as node:worker_threads has them: `on('message' | 'error' | 'exit')`,
 * `postMessage(job)`, `terminate()`; it says `{ready: true}` once and answers every job with `{record}`. `onRecord(record, job)` as each
 * ends; `hung(job, seconds)` → the record of one that does not. Resolves when all have ended; rejects when a hand stops or fails,
 * or is not ready in time, and then stops the others.
 */
export function runJobs({ jobs, n, open, onRecord, hung, limit = LIMIT_S * 1000 }) {
  const todo = [...jobs], hands = new Set();
  let failed = null;
  const stop = e => { failed ??= e; for (const w of hands) w.terminate(); };
  const hand = () => new Promise((done, fail) => {
    const w = open();
    let job = null, over = false, clock = null;
    hands.add(w);
    const end = (then, x) => { if (over) return; over = true; clearTimeout(clock); hands.delete(w); Promise.resolve(w.terminate()).then(() => then(x), fail); };
    const wait = f => { clearTimeout(clock); clock = setTimeout(f, limit); };
    const next = () => { job = failed ? null : todo.shift() ?? null; if (!job) return end(done); wait(late); w.postMessage(job); };
    // (its job is written down as hanging; the jobs that are left go on with a fresh hand)
    const late = () => { try { onRecord(hung(job, Math.round(limit / 1000)), job); } catch (e) { return end(fail, e); } end(() => (todo.length && !failed ? hand().then(done, fail) : done())); };
    wait(() => end(fail, new Error(`a playing thread was not ready after ${Math.round(limit / 1000)} s`)));
    w.on('message', m => { if (over) return; clearTimeout(clock); if (!m.ready) { try { onRecord(m.record, job); } catch (e) { return end(fail, e); } } next(); });
    w.on('error', e => end(fail, e));
    w.on('exit', code => end(fail, new Error(`a playing thread stopped (${code}) at ${JSON.stringify(job)}`)));
  }).catch(e => { stop(e); throw e; });
  if (!todo.length) return Promise.resolve();
  return Promise.all(Array.from({ length: Math.max(1, Math.min(n, todo.length)) }, hand)).then(() => {});
}
