// KEEPING A VILLAGE STARTED WITHOUT A KEY APP (launch-lane3 2026-12-25). Its key lives in this browser only; the one way out of it is
// the recovery file (frecovery.mjs). What this module does needs no key and changes nothing about it: it asks the browser
// not to throw the page's data away, says so where a browser does it by itself, and warns inside another app's screen, whose
// data an ordinary browser never sees.
// This is the part of the first load; what the start screen says of it is fkeepvillage-text.mjs. No key, no chain.
import { latePart } from './flate.mjs';
import { html } from '../util.mjs';
import { icon } from './hud/icons.mjs';

/**
 * Ask the browser to keep this page's data (StorageManager.persist). → 'kept' | 'not-kept' | 'unknown' (no such request here,
 * or it failed). Never throws, never blocks a start. Firefox asks the visitor, so there it is made only at the start
 * itself (`first`), not again at every return; other browsers decide in silence, and more readily for a page used often.
 */
export async function askToKeep({ storage = globalThis.navigator?.storage, ua = globalThis.navigator?.userAgent ?? '', first = false } = {}) {
  try {
    if (typeof storage?.persist !== 'function') return 'unknown';
    if (await storage.persisted?.()) return 'kept';
    if (!first && /\bFirefox\//.test(ua)) return 'not-kept';
    return (await storage.persist()) ? 'kept' : 'not-kept';
  } catch { return 'unknown'; }
}

/** What the start screen says of it: `html(g)` under the start button, `above(g)` over the nations (fkeepvillage-text.mjs `arrive`); until then the one old line stands (screens/join.mjs guestJoin). `draw`: draw again. */
export const keepNotes = {};
const words = latePart('what the start screen says of keeping a village', m => m.arrive(keepNotes, html, icon),
  () => Promise.all([import('./fkeepvillage-text.mjs'), import('../lang/en-frontier-keep.mjs')]),
  () => Promise.all([import('./fkeepvillage-text.mjs?retry=1'), import('../lang/en-frontier-keep.mjs?retry=1')]),
  () => Promise.all([import('./fkeepvillage-text.mjs?retry=2'), import('../lang/en-frontier-keep.mjs?retry=2')]));
/** Bring that file: as a real world's page starts, and again at the start screen's next question if it failed. Never in the walletless demo, which keeps no village. `then`: draw again. */
export function loadKeepNotes(then = null) {
  if (globalThis.__wyllsDemo || keepNotes.html) return null;
  keepNotes.draw = then;
  return words(then);
}
