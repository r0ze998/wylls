// The walletless demo's save (demo-polish-2; owner Q-WD-6: "saving in the next step"). The demo world survives a
// reload: this file keeps, in the browser's localStorage, what is needed to make the same world again.
//
// What is saved is not the world itself but its INPUTS, and it is replayed on load:
//   - the world's clock (`clock` below is the `wall` the world reads; it starts at 0 when the world is made);
//   - the moment the page first read the world (`seen`: the world's clock starts there);
//   - every POST the page sent (a signed join, order or reveal, as text) with the clock reading it was taken at, and a
//     digest of what the world answered.
// The world (screens/liveworld.mjs) is deterministic: its other nations follow a seeded script, its keeper steps run at
// fixed world times whatever reads come between, and the clock is held still while a POST is taken (so the world
// reads one time for the whole of it, as the replay does). Replaying the inputs at their clock readings therefore
// makes the same world; every answer is compared with its saved digest, and any difference throws (the caller then
// starts a fresh world and says so). The page's own storage (`ps-*`: its guest wallet, its in-game key, its seal book)
// stays where it is, as the real game keeps it.
//
// Why replay and not a snapshot: the world's state is a few dozen closures over Maps, BigInts and byte arrays that
// change with every rule; a snapshot would have to follow each one, a replay follows none of them. A replay costs the
// catch-up (about 4 ms a turn in Node with the fixture encoder memoized: 300 turns ≈ 1.2 s).
//
// The record is versioned twice: `v` (this format) and `world` (a hash of the world bundle, made at build time:
// build.mjs). A save from another format or another world build is old: it is dropped and the world starts fresh.
//
// Sections (demo-npc-merchants): what the PAGE keeps that is no input of the world (the travelers' talk: which line
// each traveler says next) rides in `sections: {<name>: {v, ...}}` — each section carries its own version, and a
// reader takes only the sections (and versions) it knows. A save without `sections` (written before them) is still
// this format; a reader that knows no sections ignores the field. Nothing in a section is replayed or checked.
import { MemoryStorage } from './onlinestore.mjs';

export const SAVE_KEY = 'wylls-demo-save';
// (war-save-split, owner Q-VSW6-3 (b), r0ze 2026-12-13 10:35: the classic demo and the war keep SEPARATE saves — opening
//  ?classic=1 never takes the war in progress away, nor the war the classic game. The classic world's save stays under
//  SAVE_KEY (where every save was before); the war's is under WAR_SAVE_KEY. The page's own keys — the guest wallet, the
//  in-game key, the seal book: what a resumed world is played with — belong to ONE game, so the mode that is not open
//  keeps its page keys in a stash (PAGE_STASH + its slot) next to its save; SLOT_KEY names the slot whose keys are live.)
export const WAR_SAVE_KEY = 'wylls-demo-save:war:2';
/**
 * Where the War was saved up to the page published on 2026-12-28. A tab with that page still open writes there without looking, at every turn and once
 * more as it is loaded again: over the War played in the page of today, as long as both used one name (lane6, verify 2026-12-30). No War there can be
 * played on (its rules are older): it is read once, to say so, and removed.
 */
export const WAR_KEY_BEFORE = 'wylls-demo-save:war';
/** Whether a War stands at the former place; it does no more afterwards. */
export function dropFormer(storage) {
  try { if (storage.getItem(WAR_KEY_BEFORE) === null) return false; storage.removeItem(WAR_KEY_BEFORE); return true; } catch { return false; }
}
export const PAGE_STASH = 'wylls-demo-page:';
export const SLOT_KEY = 'wylls-demo-slot';
/** The save's key of a slot ('war' | 'classic'). */
export const slotKey = slot => (slot === 'war' ? WAR_SAVE_KEY : SAVE_KEY);
/** The world id the save under `key` names, or null (no save, no storage, not a save). */
export function worldOf(storage, key = SAVE_KEY) {
  try { const x = JSON.parse(storage?.getItem(key) ?? 'null'); return typeof x?.world === 'string' ? x.world : null; } catch { return null; }
}
/**
 * A browser from before the slots has ONE save, under SAVE_KEY. Sorted once (SLOT_KEY is written): a save of THIS build
 * (`base`: the build's world id, its world id's first part) is the war's when its world id says so (`…:war…`) and moves
 * under WAR_SAVE_KEY; any other (an earlier build's, a damaged one) can be continued by neither mode, so it goes to the
 * slot being opened — that page says "an earlier version" / "couldn't be loaded" at once, as it always did. The live
 * page keys are that save's. Returns the live slot or null (nothing to sort).
 */
export function adoptLegacy(storage, slot, base) {
  try {
    if (!storage) return null;
    const was = storage.getItem(SLOT_KEY);
    if (was === 'war' || was === 'classic') return was;
    const text = storage.getItem(SAVE_KEY);
    if (text === null || text === undefined) return null;
    const world = worldOf(storage, SAVE_KEY);
    const home = world !== null && (world === base || world.startsWith(`${base}:`)) ? (/:war(?::|$)/.test(world) ? 'war' : 'classic') : slot;
    if (home === 'war') { storage.removeItem(SAVE_KEY); storage.setItem(WAR_SAVE_KEY, text); }
    storage.setItem(SLOT_KEY, home);
    return home;
  } catch { return null; }
}
/**
 * Open `slot`: when the live page keys (`isPageKey`) are the other slot's, they go into that slot's stash (kept only
 * while that slot has a save; without room for the stash that save is given up — it could not be played on) and this
 * slot's stash comes back. Returns 'same' | 'swapped' | 'lost' (the other slot's save was given up) | 'unavailable'.
 */
export function openSlot(storage, slot, isPageKey) {
  try {
    if (!storage) return 'unavailable';
    const was = storage.getItem(SLOT_KEY), live = was === 'war' || was === 'classic' ? was : slot;
    if (live === slot) { storage.setItem(SLOT_KEY, slot); return 'same'; }
    let out = 'swapped';
    const kept = {};
    for (const k of Object.keys(storage)) if (isPageKey(k)) { kept[k] = storage.getItem(k); storage.removeItem(k); }
    storage.removeItem(PAGE_STASH + live);
    if (storage.getItem(slotKey(live)) !== null) {
      try { storage.setItem(PAGE_STASH + live, JSON.stringify(kept)); } catch { storage.removeItem(slotKey(live)); out = 'lost'; }
    }
    let back = null;
    try { back = JSON.parse(storage.getItem(PAGE_STASH + slot) ?? 'null'); } catch { back = null; }
    storage.removeItem(PAGE_STASH + slot);
    if (back && typeof back === 'object' && !Array.isArray(back)) for (const [k, v] of Object.entries(back)) if (isPageKey(k) && typeof v === 'string') storage.setItem(k, v);
    storage.setItem(SLOT_KEY, slot);
    return out;
  } catch { return 'unavailable'; }
}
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
      } catch { /* no room: the page goes on with what it has in memory */ }
    },
  };
}
export const SAVE_V = 1;
/** Above this many characters the save is given up (localStorage holds about 5 M characters per origin, shared). */
export const MAX_CHARS = 2_000_000;

/**
 * The world's clock: milliseconds since the world was made, held still by `freeze` (a POST, a replay) and running on
 * from where it was held by `thaw`. `set(w)` holds it at `w` (the replay).
 */
export function createClock(realNow = () => Date.now()) {
  // (lane6, verify 2026-12-28: a machine puts its clock right now and then, by seconds, and also back. The world's clock went back with it,
  //  an order given then was saved as earlier than the one before it, and the next load threw the whole game away as damaged. A step
  //  back is not taken over: the clock goes on from its last reading)
  let last = -Infinity, back = 0;
  const now = () => { const t = realNow() + back; if (t < last) back += last - t; else last = t; return last; };
  const start = now();
  // (online-match) `pinned`: an online match's lockstep pin — a guest's clock stands exactly where the room creator's clock
  // said, and only `pin` / `unpin` move it. freeze / thaw / release (the save recorder's holds around every POST and the
  // first `seen`) do NOT let it run: in #761 they did, so a guest's clock ran on by itself after its first recorded POST.
  // Null in every solo game: the clock is exactly what it was.
  let offset = 0, held = null, depth = 0, pinned = null;
  const running = () => (pinned !== null ? pinned : offset + (now() - start));
  const release = () => { if (held !== null && pinned === null) offset = held - (now() - start); held = null; depth = 0; };
  return {
    wall: () => (held !== null ? held : running()),
    /** Hold the clock (nested holds: it runs again when the last one thaws). */
    freeze() { if (depth++ === 0 && held === null) held = running(); return held; },
    /** (online-match) Pin the clock at `w` (a lockstep guest): it never moves back, and holds cannot let it run. */
    pin(w) { if (Number.isFinite(w)) pinned = Math.max(pinned ?? -Infinity, w); return pinned; },
    /** (online-match) Let a pinned clock run on from where it stands (the guest becomes the room's clock). */
    unpin() { if (pinned !== null) { offset = pinned - (now() - start); pinned = null; } },
    get pinned() { return pinned !== null; },
    thaw() { if (depth > 0 && --depth === 0) release(); },
    /** The replay: hold the clock at `w` (until `release`). */
    set(w) { held = w; },
    /** Move the clock on by `ms` (a test's fast-forward: the save reads this same clock, so a reload replays it). */
    skip(ms) { if (held === null && Number.isFinite(ms) && ms > 0) offset += ms; },
    release,
    get held() { return held !== null; },
  };
}

/**
 * A short digest of an answer (FNV-1a over its JSON; BigInts as text). Of the relay's `signature` only that there is one:
 * Safari's engine signs the same bytes differently each time, so its replay never gave the saved answer again and every
 * reload lost the game (2026-12-28). It names the sent order and is no part of the world.
 */
export function digest(value) {
  let text;
  try { text = JSON.stringify(value ?? null, (k, x) => (k === 'signature' && x ? 1 : typeof x === 'bigint' ? `${x}n` : x instanceof Uint8Array ? Array.from(x) : x)); } catch { text = 'unjsonable'; }
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const isNum = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
/** Whether `s` has the shape this file writes (anything else is a damaged save). */
export function validSave(s) {
  if (!s || typeof s !== 'object' || !isNum(s.w) || !Array.isArray(s.events)) return false;
  let last = 0;
  for (const e of s.events) {
    if (!e || typeof e !== 'object' || !isNum(e.w) || e.w < last || e.w > s.w) return false;
    last = e.w;
    if (e.k === 'seen') continue;
    if (e.k !== 'post' || typeof e.m !== 'string' || typeof e.p !== 'string' || !/^\/(gw|coop)\//.test(e.p) || !(e.b === null || typeof e.b === 'string') || typeof e.r !== 'string') return false;
  }
  return true;
}

/**
 * What the storage holds: `{status: 'none'}` (nothing saved), `{status: 'resume', save}`, `{status: 'old'}` (another
 * format or world build), `{status: 'corrupt'}` (not this file's shape), or `{status: 'unavailable'}` (no storage).
 * `key`: the slot's (slotKey; the classic world's by default).
 */
export function readSave(storage, worldId, key = SAVE_KEY) {
  let text;
  try { if (!storage) return { status: 'unavailable' }; text = storage.getItem(key); } catch { return { status: 'unavailable' }; }
  if (text === null || text === undefined) return { status: 'none' };
  let s;
  try { s = JSON.parse(text); } catch { return { status: 'corrupt' }; }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { status: 'corrupt' };
  if (s.v !== SAVE_V || s.world !== worldId) return { status: 'old' };
  return validSave(s) ? { status: 'resume', save: s } : { status: 'corrupt' };
}

/** The saved answer did not come again: the world would not be the one that was saved. */
export class ReplayMismatch extends Error {
  constructor(i, want, got) { super(`replay: input ${i} answered ${got}, saved ${want}`); this.code = 'ReplayMismatch'; this.index = i; }
}

// (as boot.mjs reads a POST's body: an empty body is {})
const bodyOf = text => { try { return JSON.parse(text || '{}'); } catch { return null; } };

/**
 * Make the saved world again: every input at its clock reading, then the clock at the saved reading, running.
 * `live` is a new world made with `clock.wall`. Throws ReplayMismatch when an answer differs from the saved one.
 * → the signatures the orders were sent with (`s`, given to the page) → those they have now: Safari's engine signs anew (`digest`), and the page
 * asked this world for 59 s after an order it had been given before the reload (lane6, verify 2026-12-28).
 */
export async function replay(live, save, clock) {
  const again = new Map();
  for (let i = 0; i < save.events.length; i++) {
    const e = save.events[i];
    clock.set(e.w);
    if (e.k === 'seen') { live.seen(); continue; }
    let r;
    try { const a = await live.relay(e.m, e.p, bodyOf(e.b)); r = digest(a); if (e.s && a?.body?.signature) again.set(e.s, a.body.signature); } catch (err) { r = `throw:${digest(String(err?.message ?? err))}`; }
    if (r !== e.r) throw new ReplayMismatch(i, e.r, r);
  }
  clock.set(save.w);
  clock.release();
  return again;
}

/** Whether an order was given in this game (`events`: a save's). A game that was only opened has none. */
export const ordered = events => events.some(e => e?.k === 'post');
/** The world of the game that stands in the place, if an order was given in it (one that cannot be read counts: the safe side), or null. */
export function playedAt(storage, key) {
  const world = worldOf(storage, key);
  try { return world !== null && ordered(JSON.parse(storage.getItem(key)).events) ? world : null; } catch { return world; }
}

/** A page that has not looked at the storage for this long may have slept (ms), and looks again this much later (`awake`). */
export const SLEPT_MS = 3_000, LOOK_AGAIN_MS = 250;
/**
 * The recorder: `seen(live)`, `post(m, p, bodyText, run)` (run = the world's answer), `tick(turn)` (a write when the
 * turn changed), `write()` (also on pagehide), `take()` (the player is at this page), `clear()` ("Start over"). `state()`
 * says whether saving works: `{on, why, inputs}` (why: 'full' when the storage refused or the save grew too big,
 * 'unavailable' without storage, 'other': take()). `game`: this game's own mark (two games of one world — begun
 * again — are not one); `front`: the page is the one looked at; `away`: another game stands in the place (below); `guest`: this game's page keys (createGuest).
 */
export function createRecorder({ storage, worldId, clock, from = null, maxChars = MAX_CHARS, key = SAVE_KEY, game = from?.game, front = true, away = false, guest = null, now = () => Date.now(), later = (f, ms) => setTimeout(f, ms) }) {
  const events = from ? [...from.events] : [];
  // (the page's own sections: kept as they were read, written with every save; a damaged field is dropped)
  const sections = {};
  if (from?.sections && typeof from.sections === 'object' && !Array.isArray(from.sections)) {
    for (const [k, x] of Object.entries(from.sections)) if (x && typeof x === 'object' && !Array.isArray(x) && Number.isInteger(x.v)) sections[k] = x;
  }
  let seenDone = events.some(e => e.k === 'seen');
  let on = !!storage, why = storage ? null : 'unavailable', lastTurn = null, stopped = false;
  let chain = Promise.resolve();
  // (lane6, verify 2026-12-28: one War open in two tabs. Each wrote the War as IT knew it, so the tab left behind, a turn later or as it was closed,
  //  wrote the older War over the newer, and every order given in the other tab was gone. Now one page writes, the one the player is at: `mine` is the
  //  text it read or wrote last, and while another text stands there another page has written since. Then nothing is written from here until the
  //  player is back at this page — take(). A page opened behind another writes nothing before that either)
  // (verify 2026-12-30: a text without a mark is from a page of before the marks, left open since. It writes at every turn and as it is closed, without
  //  looking: taken for another page's, it stopped this one for good or had it load the older War. It is written over, as it always was)
  const unmarked = t => game !== undefined && t !== null && !/^[^[]*"game":"/.test(t);
  const there = () => { try { const t = storage.getItem(key) ?? null; return unmarked(t) ? mine : t; } catch { return mine; } };
  // (verify 2026-12-30: a War that was only opened — a challenge link in another tab, an old tab loaded again — took the place of the one being played, which was
  //  saved no more. A game nobody has given an order in pushes none aside: while another stands in the place this page is `away`, writes nothing and
  //  keeps its page keys to itself, until its own first order. That order takes the place (`claim`: it is given, and not written yet). And a game that is
  //  played takes an empty place, or one with a game nobody has given an order in, back)
  let mine = null, looked = now(), dozing = false, left = false, claim = false;
  mine = storage ? there() : null;
  /** Whether what is read in the storage now is true: a page that slept (a tab in the back, a locked phone) wakes with its own old copy of it, and sees the other pages' writes from its next task on. */
  function awake() {
    const t = now(), slept = Math.abs(t - looked) > SLEPT_MS;
    looked = t;
    if (slept && !dozing) { dozing = true; later(() => { dozing = false; looked = now(); write(); }, LOOK_AGAIN_MS); }
    return !dozing;
  }
  function fail(reason) {
    on = false; why = reason;
    // a save that can no longer follow the world is dropped: a reload then starts fresh, page storage and all (another game's stays)
    if (!away) try { storage?.removeItem(key); } catch { /* nothing more to do */ }
    return false;
  }
  function write() {
    if (!on || stopped || !front || !awake() || (!claim && (there() !== mine || (away && !ordered(events))))) return false;
    // (until the saved game is made again the clock stands before its last input: a page closed or put away in that moment
    //  wrote a save that ends before its own orders, which the next load took for a damaged one)
    const text = JSON.stringify({ v: SAVE_V, world: worldId, w: Math.max(Math.floor(clock.wall()), from?.w ?? 0), savedAt: Date.now(), ...(game === undefined ? {} : { game }), events, ...(Object.keys(sections).length ? { sections } : {}) });
    if (text.length > maxChars) return fail('full');
    try { storage.setItem(key, text); mine = text; } catch (e) { return fail(/quota/i.test(String(e?.name ?? '') + String(e?.message ?? '')) || e?.code === 22 ? 'full' : 'unavailable'); }
    if (away) { away = claim = false; guest?.in(); } else guest?.keep();
    return true;
  }
  /** An order, in the list and in the save. The first one gives this game the place, whatever other game stands there. */
  function add(e) {
    if (!ordered(events) && worldOf(storage, key) !== worldId) claim = away = true;
    events.push(e);
    write();
  }
  return {
    events,
    seen(live) {
      if (seenDone) { live.seen(); return; }
      const w = clock.freeze();
      try { live.seen(); } finally { clock.thaw(); }
      seenDone = true;
      events.push({ w, k: 'seen' });
      write();
    },
    /** Take one POST: the clock is held for the whole of it, and one POST at a time (as the replay takes them). */
    post(m, p, bodyText, run) {
      // (take() said 'more': this page is being loaded again into the newer War. An order taken now was answered "ok", and gone with the page)
      if (left) return new Promise(() => {});
      const go = async () => {
        const w = clock.freeze();
        try {
          let r;
          try { r = await run(); } catch (err) { add({ w, k: 'post', m, p, b: bodyText ?? null, r: `throw:${digest(String(err?.message ?? err))}` }); throw err; }
          add({ w, k: 'post', m, p, b: bodyText ?? null, r: digest(r), ...(r?.body?.signature ? { s: r.body.signature } : {}) });
          return r;
        } finally { clock.thaw(); }
      };
      const out = chain.then(go, go);
      chain = out.then(() => {}, () => {});
      return out;
    },
    tick(turn) { if (on && !stopped) awake(); if (turn !== lastTurn) { lastTurn = turn; write(); } },
    /**
     * The player is at this page (it came to the front, or was pressed). 'mine': no other page did anything it does not know, and from now on this
     * page writes. 'more': the War was played on, or begun again, in another page: this one is to load it, and takes no order any more. 'later': just waked, ask again. 'other':
     * another War that is played stands there now: this page's is kept no more, and `state()` says so. 'away': the same, and in this page's no order was given yet: its first
     * will take the place.
     */
    take() {
      if (!on || stopped) return 'off';
      if (!awake()) return 'later';
      const text = there();
      if (!claim && text !== mine) {
        let s = null;
        try { s = JSON.parse(text ?? 'null'); } catch { s = null; }
        if (s?.v !== SAVE_V || !validSave(s)) s = null;
        const same = s?.world === worldId, idle = text === null || (s && !ordered(s.events));
        if (same && s.game === game && s.events.every((e, i) => JSON.stringify(e) === JSON.stringify(events[i]))) mine = text;
        else if (idle && ordered(events)) { away = true; mine = text; }   // (its page keys went with the place, and come back with it: write)
        else if (same) { left = true; return 'more'; }
        else {
          away = true; guest?.out();
          if (ordered(events)) { on = false; why = 'other'; return why; }
        }
      } else if (front) return away ? 'away' : 'mine';
      front = true;
      write();
      return away ? 'away' : 'mine';
    },
    /** Another page has written `k` (the storage's own event): is it another game's save, the page keys in the storage are that game's from now on, and this page goes on with its own in memory. */
    moved(k) {
      if (k !== key && k !== null) return;
      let s = null;
      try { s = JSON.parse(there() ?? 'null'); } catch { s = null; }
      if (s?.world !== worldId || s.game !== game) guest?.out();
    },
    /** The world of the game being played that this page's first order will take the place of, or null. */
    beside: () => (away && !ordered(events) ? playedAt(storage, key) : null),
    /** A section of the page's own (`{v, ...}`, a JSON object with an integer version), or null. */
    section: name => (Object.hasOwn(sections, name) ? structuredClone(sections[name]) : null),
    /** Keep a section (written at once). A value that is not `{v: integer, ...}` is refused (false). */
    setSection(name, value) {
      if (typeof name !== 'string' || !value || typeof value !== 'object' || Array.isArray(value) || !Number.isInteger(value.v)) return false;
      try { sections[name] = JSON.parse(JSON.stringify(value)); } catch { return false; }
      return write();
    },
    write,
    /** Stop writing and leave the save as it is (a browser that cannot replay it: `why` says why). */
    disable(reason) { on = false; why = String(reason); },
    /** "Start over": the save is removed and nothing more is written from this page (another game's stays). */
    clear() { stopped = true; if (!away) try { storage?.removeItem(key); } catch { /* nothing more to do */ } },
    state: () => ({ on: on && !stopped, why, inputs: events.filter(e => e.k === 'post').length }),
  };
}

/**
 * The page and its save (boot.mjs). The player is at this page when it comes to the front, and when it is pressed: of two windows side by side only the
 * press tells which. Was the War played on, or begun again, in another tab meanwhile, `newer` is called — this page's own is the older, and an order
 * given on it would be lost. As the page is put away or closed, what it has is written. (`storage`: another page of this browser wrote something)
 */
export function followPlayer(saver, newer, { win = globalThis, doc = win.document, later = (f, ms) => setTimeout(f, ms) } = {}) {
  const here = () => {
    const r = saver.take();
    if (r === 'more') newer(); else if (r === 'later') later(here, LOOK_AGAIN_MS + 50);
  };
  win.addEventListener?.('pagehide', () => saver.write());
  win.addEventListener?.('storage', e => saver.moved(e.key));
  doc?.addEventListener('visibilitychange', () => { if (doc.visibilityState !== 'hidden') here(); else saver.write(); });
  for (const k of ['pageshow', 'focus']) win.addEventListener?.(k, here);
  for (const k of ['pointerdown', 'keydown']) win.addEventListener?.(k, here, true);
}
