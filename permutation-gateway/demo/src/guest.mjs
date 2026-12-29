// The page keys of one game, beside another game in the same browser (lane 6, 2026-12-30). boot.mjs makes it, save.mjs's recorder moves it.
// (A file of its own: the world's number is made of a part of save.mjs, and moves with whatever save.mjs imports — worldrules.mjs.)
import { MemoryStorage } from './onlinestore.mjs';
import { SLOT_KEY, openSlot } from './save.mjs';

/**
 * The page keys (`isGuest`) of this page's game. The browser's storage has room for those of ONE game, the one whose save stands in the `slot`; a page that was only
 * opened beside a War being played put its own there, and that War, loaded again, had no in-game key (lane6, 2026-12-30; before the marks as well).
 * `keep()`: this page's game has the place, and these are its keys now. `out()`: another game has it: from here on this page's keys are in memory (its
 * `localStorage` answers with them), and those in the storage stay the other game's. `in()`: this page's game has taken the place, its keys go there.
 * `store()`: what this page reads and writes. (Every module of the page reads `localStorage` anew each time: onlinestore.mjs does the same for a room.)
 */
export function createGuest(storage, slot, isGuest, win = globalThis) {
  let kept = {}, apart = false, fixed = false;
  const here = k => apart && isGuest(String(k)), copy = s => Object.fromEntries(Object.keys(s).filter(isGuest).map(k => [k, s.getItem(k)]));
  const own = new (class extends MemoryStorage {
    getItem(k) { return here(k) ? super.getItem(k) : storage.getItem(k); }
    setItem(k, v) { if (here(k)) super.setItem(k, v); else storage.setItem(k, v); }
    removeItem(k) { if (here(k)) super.removeItem(k); else storage.removeItem(k); }
  })();
  const store = () => (apart ? own : storage);
  return {
    store,
    // (the other mode's page may have been opened meanwhile: then the keys in the storage are its game's)
    keep() { try { if (storage.getItem(SLOT_KEY) === slot) kept = copy(storage); } catch { /* storage refused: nothing to keep */ } },
    out() {
      if (apart || !storage) return;
      try { Object.defineProperty(win, 'localStorage', { configurable: true, enumerable: true, get: store }); } catch { fixed = true; return; }   // (then the page's keys stay in the storage, as they always did)
      apart = true;
      for (const [k, v] of Object.entries(kept)) own.setItem(k, v);
    },
    in() {
      if (fixed) return;
      if (apart) kept = copy(own);
      apart = false; own.clear();
      try {
        openSlot(storage, slot, isGuest);
        for (const k of Object.keys(storage)) if (isGuest(k)) storage.removeItem(k);
        for (const [k, v] of Object.entries(kept)) storage.setItem(k, v);
      } catch { this.out(); /* no room: the page goes on with what it has in memory */ }
    },
  };
}
