// A PART OF THE PAGE THAT COMES AFTER THE FIRST LOAD, AND IS LOST ON THE WAY (launch-lane3, 2026-12-26; found by the lane's
// checker with one request cut, as a tunnel does it). A browser that failed to fetch a module once answers its address from
// memory for as long as the page stays open, without asking anybody (Chromium and WebKit: fx/aftermath-load.mjs met the
// same). So every further try has an address of its own (`?retry=1`), written out where the part is named: the build and the
// key scanner still see which file it is. The same holds for what a file imports itself: a part of two files names both, in
// every try, and neither imports the other. Of the page it imports lang.mjs alone and is handed the rest (`arrive`; both held
// by the test): the build cuts a file of the first load that a later one imports as well out of the page's one big file, a
// piece of its own for every visitor to fetch — nine of them, 5 KiB, before these were handed over. Once the tries are used
// up only reading the page again helps, and whoever needs the part says that (fi18n.mjs `PagePart`).
import { addEnglish } from '../lang.mjs';

/** After a failure the page makes the next try by itself this much later, the last one after six times as long; whoever needs the part sooner makes it at once. */
export const LATE_AGAIN_MS = 5_000;

/**
 * `arrive(module)`: what is done once, as soon as everything of the part is here (null: nothing). `tries`, in their order:
 * each an import of the part's module, or of `[the module, its English table, …]`: any further module of the part is handed to `arrive` after the first. → `load(told)`: a promise of the module, or of
 * null while it is not here, or could not be put in its place — never a rejection. `told()`: draw again; called when it comes, also by a later try. No try is
 * spent while the browser knows that it has no connection.
 */
export function latePart(name, arrive, ...tries) {
  let coming = null, told = null, timer = null;
  const again = () => { if (tries.length) (timer ??= setTimeout(() => { timer = null; load(); }, LATE_AGAIN_MS * (tries.length > 1 ? 1 : 6)))?.unref?.(); };
  function load(f = null) {
    told = f ?? told;
    if (coming) return coming;
    if (!tries.length || globalThis.navigator?.onLine === false) { again(); return Promise.resolve(null); }
    return coming = tries.shift()().then(got => {
      const [m, en, ...more] = Array.isArray(got) ? got : [got];
      if (en) addEnglish({ late: en.default });
      arrive?.(m, ...more); told?.(); return m;
    }).catch(e => { coming = null; console.error(`frontier, ${name}:`, e); again(); return null; });
  }
  return load;
}
