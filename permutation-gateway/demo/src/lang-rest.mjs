// first-load-trim: fetch the lazy part of the English dictionaries (src/lang-rest-table.mjs, its own chunk in the demo
// bundle — src/langsplit.mjs says what is in it) once the page is idle, and merge it into lang.mjs's table (addEnglish:
// a key already asked for and shown in Japanese re-renders the page in English). Nothing on the first screen waits for it.
// (no retry after a failed fetch: the chunk holds only keys the build found no use of on this page — they stay as they were)
import { addEnglish } from '../../../permutation-server/web/lang.mjs';

let started = false;

/** Start the fetch (once per page). `idle(fn)`: when — requestIdleCallback with a 4 s cap, else a 2 s timer. */
export function startEnglishRest({ idle = whenIdle, load = () => import('./lang-rest-table.mjs') } = {}) {
  if (started) return false;
  started = true;
  idle(() => load().then(m => addEnglish(m.default ?? {}), () => { /* the keys stay as they were */ }));
  return true;
}

function whenIdle(fn) {
  if (typeof globalThis.requestIdleCallback === 'function') globalThis.requestIdleCallback(() => fn(), { timeout: 4000 });
  else setTimeout(fn, 2000);
}
