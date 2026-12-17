// (online-match) An online room's page keeps its hands off this browser's storage. boot.mjs imports this file FIRST, so it
// runs before any other module of the page reads `localStorage`.
//
// A page whose address names a room (`?room=CODE`, the War) plays a war that is not this browser's solo war: it must not
// resume, overwrite or delete the solo war's save, nor the solo guest's page keys. (#761 ran the room on the solo war's
// storage: a room with another seed made boot drop the solo save as "old", and the fresh world cleared the page keys.)
// So the room's page gets its OWN storage, in memory, for this page load only: a copy of the language and the sound
// switches (the player's choice on this device), nothing else. Nothing is written back.
//
// A solo page (no valid `room`) is untouched: `ONLINE_ROOM` is null and `localStorage` is the browser's.

/** The match code rule (matchroom.mjs CODE_RE; repeated here so this tiny file imports nothing). */
const CODE_RE = /^[A-HJ-NP-Z2-9]{4,12}$/;
/** The keys a room's page copies from the browser's storage (read once; never written back). */
export const COPY_KEYS = Object.freeze(['ps-lang', 'ps-ffx:v1', 'wylls-bgm:v1', 'wylls-bell:v1']);

/** The room this page plays, or null: a valid `?room=` on a War page (not `?classic=1`). */
export function roomOf(search = globalThis.location?.search ?? '') {
  try {
    const q = new URLSearchParams(search);
    const code = q.get('room');
    if (!code || !CODE_RE.test(code) || q.get('classic') === '1') return null;
    return code;
  } catch { return null; }
}

/** A Storage-like object in memory: items are its own enumerable keys (Object.keys works as on localStorage). */
export class MemoryStorage {
  getItem(k) { return Object.hasOwn(this, String(k)) ? this[String(k)] : null; }
  setItem(k, v) { this[String(k)] = String(v); }
  removeItem(k) { delete this[String(k)]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
  key(i) { return Object.keys(this)[i] ?? null; }
  get length() { return Object.keys(this).length; }
}

/** Swap this page's `localStorage` for a memory copy (`keys` copied from `from`). → the memory storage, or null. */
export function isolate(win = globalThis, from = null, keys = COPY_KEYS) {
  const mem = new MemoryStorage();
  let real = from;
  try { real ??= win.localStorage; } catch { real = null; }
  for (const k of keys) { try { const v = real?.getItem(k); if (v !== null && v !== undefined) mem.setItem(k, v); } catch { /* storage off */ } }
  try {
    Object.defineProperty(win, 'localStorage', { configurable: true, enumerable: true, get: () => mem });
    return win.localStorage === mem ? mem : null;
  } catch { return null; }
}

export const ONLINE_ROOM = roomOf();
if (ONLINE_ROOM) isolate();
