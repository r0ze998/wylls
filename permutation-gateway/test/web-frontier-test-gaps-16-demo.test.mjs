// test-gaps-16: what verify-pr342 and verify-pr346 checked only by hand, on the walletless demo's overlays (demo/src).
//
//   #342 demo-overlay-perf  the three overlays (camphud, goalhud, travelhud) WITH THEIR POLLS RUNNING over the demo's own
//                           world: while nothing changes no overlay asks for a frame, reads a box (a forced layout) or
//                           writes its layer — the polls included (web-frontier-demo-redraw.test.mjs stubs setInterval,
//                           so a poll that wakes the loop on every read went unseen; smoke-idle.mjs allows 60 % of the
//                           browser's frames). A hidden tab: the world moves, no frame, no box read; shown again
//                           (visibilitychange): placed at once, from the new record.
//   #346 demo-design-batch  the goal card's warnings from the card itself (startGoalHud) over a whole idle game of the
//                           demo's world: each event told ONCE (one notice, one flash), never every turn; the flash and the
//                           marked castle rows end after FLASH_MS; a reload mid-game tells nothing old.
//
// A stand-in document (plain objects that count every layout read), a stand-in MutationObserver, hand-run frames, timers
// and polls (as web-frontier-demo-redraw.test.mjs). The world is the demo's in-page world (createLive, keyless, its own
// test hooks): nothing is signed, no request, no socket. The browser half for #345 is demo/test-gaps-16-phone.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { redrawLoop } from '../demo/src/redraw.mjs';
import { goalAlerts, FLASH_MS } from '../demo/src/goalhud.mjs';
import { startGoalHud, loadLateWords } from '../demo/src/goalhud.mjs';
import { startCampHud } from '../demo/src/camphud.mjs';
import { startTravelHud } from '../demo/src/travelhud.mjs';
// (lazy-pathfx: the goal card waits for the path effects' chunk before its first record; loaded here first, so a
//  hand-called poll finds it in the module cache — in the page it is fetched beside the card's start)
import '../demo/src/pathfx-lazy.mjs';
// (lane 6: the notices' later words are a chunk of their own as well, there before the first look)
await loadLateWords();

const SEASON = /season|シーズン/i;

/** Frames, timers, polls (setInterval) and Date.now by hand; a stand-in observer; a document that counts layout reads. */
function harness() {
  const frames = [], timers = [], polls = [], observers = [], reads = { n: 0, what: {} }, writes = { n: 0, what: {} };
  let clock = 0;
  const T0 = 1_800_000_000_000;
  const real = { raf: globalThis.requestAnimationFrame, MO: globalThis.MutationObserver, st: globalThis.setTimeout, ct: globalThis.clearTimeout, si: globalThis.setInterval, perf: globalThis.performance, gcs: globalThis.getComputedStyle, mm: globalThis.matchMedia, now: Date.now };
  const read = k => { reads.n++; reads.what[k] = (reads.what[k] ?? 0) + 1; };
  const wrote = k => { writes.n++; writes.what[k] = (writes.what[k] ?? 0) + 1; };
  globalThis.requestAnimationFrame = f => { frames.push(f); return frames.length; };
  globalThis.setTimeout = (f, ms = 0) => { const t = { f, at: clock + ms, id: timers.length + 1 + Math.random() }; timers.push(t); return t.id; };
  globalThis.clearTimeout = id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
  globalThis.setInterval = (f, ms) => { polls.push({ f, ms }); return polls.length; };
  Date.now = () => T0 + clock;
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => clock } });
  globalThis.getComputedStyle = e => { read('getComputedStyle'); return e?.cs ?? { visibility: 'visible', opacity: '1', top: '112px', zIndex: '21' }; };
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
  globalThis.MutationObserver = class {
    constructor(cb) { this.cb = cb; this.q = []; observers.push(this); }
    observe() {}
    disconnect() {}
    takeRecords() { const q = this.q; this.q = []; return q; }
  };
  const tell = rec => { for (const o of observers) o.q.push(rec); };
  // (a browser tells the observers after the task: here at the end of each step the test drives)
  const flush = () => { for (const o of observers) { const q = o.takeRecords(); if (q.length) o.cb(q); } };
  const byId = new Map(), docListeners = new Map();
  const make = tag => {
    const listeners = new Map(), classes = new Set(), attrs = new Map(), style = {};
    let id = '', html = '', text = '';
    const el = {
      nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, hidden: false, children: [], parent: null, isConnected: true, type: '',
      get id() { return id; }, set id(v) { id = v; byId.set(v, el); },
      get innerHTML() { return html; }, set innerHTML(v) { wrote(`${id || tag}.innerHTML`); tell({ type: 'childList', target: el, addedNodes: [1], removedNodes: [1] }); html = String(v); },
      get textContent() { return text; }, set textContent(v) { wrote(`${id || tag}.textContent`); tell({ type: 'childList', target: el, addedNodes: [1], removedNodes: [1] }); text = String(v); },
      get offsetWidth() { read('offsetWidth'); return 90; }, get offsetHeight() { read('offsetHeight'); return 30; }, get scrollHeight() { read('scrollHeight'); return 100; },
      classList: {
        add: (...c) => c.forEach(x => { if (!classes.has(x)) { classes.add(x); tell({ type: 'attributes', target: el, attributeName: 'class', oldValue: '#' }); } }),
        remove: (...c) => c.forEach(x => { if (classes.has(x)) { classes.delete(x); tell({ type: 'attributes', target: el, attributeName: 'class', oldValue: '#' }); } }),
        contains: c => classes.has(c),
        toggle: (c, on) => { const w = on === undefined ? !classes.has(c) : !!on; if (w !== classes.has(c)) { if (w) classes.add(c); else classes.delete(c); tell({ type: 'attributes', target: el, attributeName: 'class', oldValue: '#' }); } return w; },
      },
      setAttribute: (k, v) => { tell({ type: 'attributes', target: el, attributeName: k, oldValue: attrs.get(k) ?? null }); attrs.set(k, String(v)); },
      getAttribute: k => (k === 'class' ? [...classes].join(' ') : attrs.get(k) ?? null),
      style: new Proxy(style, { set(o, k, v) { if (o[k] !== v) { wrote(`${id || tag}.style`); tell({ type: 'attributes', target: el, attributeName: 'style', oldValue: '#' }); } o[k] = v; return true; } }),
      appendChild: c => { c.parent = el; el.children.push(c); tell({ type: 'childList', target: el, addedNodes: [c], removedNodes: [] }); return c; },
      remove: () => { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null; },
      contains: () => false,
      addEventListener: (ev, f) => { listeners.set(ev, [...(listeners.get(ev) ?? []), f]); },
      getClientRects: () => { read('getClientRects'); return [1]; },
      getBoundingClientRect: () => { read('getBoundingClientRect'); return { top: 0, bottom: 10, left: 0, right: 10, width: 10, height: 10 }; },
      closest: () => null, querySelector: () => null, querySelectorAll: () => [],
    };
    return el;
  };
  const doc = {
    visibilityState: 'visible', createElement: make, getElementById: k => byId.get(k) ?? null, querySelectorAll: () => [], querySelector: () => null,
    elementFromPoint: () => { read('elementFromPoint'); return doc.mapCanvas ?? null; }, elementsFromPoint: () => { read('elementsFromPoint'); return []; },
    addEventListener: (ev, f) => { docListeners.set(ev, [...(docListeners.get(ev) ?? []), f]); },
    fire: (ev, e = {}) => { for (const f of docListeners.get(ev) ?? []) f({ type: ev, ...e }); },
  };
  doc.documentElement = make('html'); doc.head = make('head'); doc.body = make('body');
  return {
    doc, frames, timers, polls, reads, writes,
    flush,
    frame() { flush(); const fs = frames.splice(0); for (const f of fs) f(clock); clock += 16; flush(); return fs.length; },
    settle(n = 400) { let k = 0; flush(); while (frames.length && k < n) { this.frame(); k++; } return k; },
    later(ms) { const end = clock + ms; for (;;) { const due = timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!due) break; timers.splice(timers.indexOf(due), 1); clock = Math.max(clock, due.at); due.f(); flush(); } clock = end; },
    /** Every poll of the overlays once (as their setInterval would), awaited. */
    async poll() { for (const p of polls) await p.f(); flush(); },
    get clock() { return clock; },
    zero() { reads.n = 0; reads.what = {}; writes.n = 0; writes.what = {}; },
    restore() {
      globalThis.requestAnimationFrame = real.raf; globalThis.MutationObserver = real.MO; globalThis.setTimeout = real.st; globalThis.clearTimeout = real.ct; globalThis.setInterval = real.si;
      Object.defineProperty(globalThis, 'performance', { configurable: true, value: real.perf }); globalThis.getComputedStyle = real.gcs; globalThis.matchMedia = real.mm; Date.now = real.now;
    },
  };
}

/** The demo's world (as boot.mjs makes it), its clock by hand; a player of `nation` joined. */
async function world(nation = 2) {
  let wall = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => wall });
  live.seen(); wall += 4_000; live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  wall += 6_000; live.clock();
  return { live, turn() { wall += 12_000; live.clock(); }, read: (p, q, b) => Promise.resolve(live.herald(`/h/clash/${p},${q}/${b}`, new URL(`http://x/h/clash/${p},${q}/${b}`))?.body ?? null) };
}

/** The page's map: a FrontierMap whose camera the test moves; every tile on screen (so each marker is placed and hit-tested). */
function pageMap(h) {
  const m = Object.create(FrontierMap.prototype);
  m.cam = { drawn: { x: 0, y: 0, zoom: 1 } };
  m.dirty = true; m.stage = null; m.ground = { getContext: () => null }; m.canvas = h.doc.createElement('canvas');
  m.project = (x, y) => ({ x: 200 + (((Math.round(x + m.cam.drawn.x) % 800) + 800) % 800), y: 200 + (((Math.round(y + m.cam.drawn.y) % 500) + 500) % 500) });
  h.doc.mapCanvas = m.canvas;
  return m;
}

test('#342 the three overlays with their polls running: nothing changes → no frame, no box read, no write; a hidden tab → none while the world moves; shown again → placed from the new record', async () => {
  const h = harness();
  const w = await world(2);
  try {
    globalThis.__wyllsDemo = { world: async () => w.live, section: { get: () => null, set: () => {} } };
    startCampHud(h.doc); startGoalHud(h.doc, { read: w.read }); startTravelHud(h.doc);
    assert.equal(h.polls.length, 3, 'three polls (camps 1 s, goal and travelers 700 ms)');
    const map = pageMap(h);
    await h.poll(); await h.poll();
    map.draw(); h.settle();
    const L = redrawLoop(h.doc);
    assert.equal(L.stats.mode, 'on-change');
    // the overlays drew something to rest on (else "nothing written" proves nothing)
    const camps = h.doc.getElementById('demo-camps'), flags = h.doc.getElementById('demo-castles'), trav = h.doc.getElementById('demo-travelers');
    assert.match(camps.innerHTML, /data-camp=/, 'camp markers drawn');
    assert.match(flags.innerHTML, /data-castle=/, 'castle flags drawn');
    assert.ok(trav.children.length > 0, `traveler markers drawn (${trav.children.length})`);
    assert.ok(h.reads.n > 0, 'placing them read the page\'s boxes');
    // a traveler that walks asks for its next pixel (wakeIn): the world's clock is not moved, and time does not pass —
    // nothing changes. ~30 s of polls (43 rounds of the three) on the very same world.
    h.zero(); const f0 = L.stats.frames, k0 = L.stats.wakes;
    for (let i = 0; i < 43; i++) { await h.poll(); h.settle(); }
    assert.equal(h.frames.length, 0, 'no frame asked for');
    assert.equal(L.stats.frames - f0, 0, `no overlay frame in 43 poll rounds (woken ${L.stats.wakes - k0}×: ${JSON.stringify(L.stats.why)})`);
    assert.equal(h.reads.n, 0, `no layout read (${JSON.stringify(h.reads.what)})`);
    assert.equal(h.writes.n, 0, `nothing written (${JSON.stringify(h.writes.what)})`);
    // a draw of the map that did not move its camera: nothing either
    map.draw(); map.draw(); h.settle();
    assert.equal(L.stats.frames - f0, 0); assert.equal(h.reads.n, 0, 'a draw with the same camera reads no box');

    // woken with nothing new (a finger on the page, an overlay's own ask): the frames place again, but no layer is
    // rebuilt with what it already shows (smoke-idle.mjs I2b in a browser; here for each of the three)
    h.zero(); h.doc.fire('pointerdown'); L.wake(); h.settle();
    assert.ok(L.stats.frames > f0, 'the wake ran frames');
    for (const id of ['demo-camps', 'demo-castles', 'demo-travelers', 'demo-goal', 'demo-trav-list']) {
      assert.equal((h.writes.what[`${id}.innerHTML`] ?? 0) + (h.writes.what[`${id}.textContent`] ?? 0), 0, `${id}: not rebuilt with the same markup (${JSON.stringify(h.writes.what)})`);
    }
    // hidden: the world goes on for 3 turns (new records: camps, castles, travelers), the polls read them — no frame, no box read
    // (a frame already asked for when the tab is hidden does not place either)
    const campsBefore = camps.innerHTML, flagsBefore = flags.innerHTML;
    L.wake();
    assert.equal(h.frames.length, 1, 'a frame is pending');
    h.doc.visibilityState = 'hidden'; h.doc.fire('visibilitychange');
    const f1 = L.stats.frames;
    h.zero(); h.frame();
    assert.equal(L.stats.frames - f1, 0, 'the frame pending when the tab was hidden placed nothing');
    assert.equal(h.reads.n, 0, `and read no box (${JSON.stringify(h.reads.what)})`);
    for (let i = 0; i < 3; i++) { w.turn(); h.later(12_000); await h.poll(); map.draw(); h.settle(); }
    map.cam.drawn = { x: 40, y: 0, zoom: 1 }; map.draw(); h.settle();
    assert.equal(L.stats.frames - f1, 0, 'a hidden tab runs no overlay frame');
    assert.equal(h.frames.length, 0, 'and asks for none');
    const hiddenReads = { ...h.reads.what };
    assert.equal((hiddenReads.getBoundingClientRect ?? 0) + (hiddenReads.elementFromPoint ?? 0) + (hiddenReads.elementsFromPoint ?? 0), 0, `no box read or hit test while hidden (${JSON.stringify(hiddenReads)})`);
    assert.equal(camps.innerHTML, campsBefore, 'the camp markers wait');
    // shown again: the next frame places them, from the record read while hidden
    h.doc.visibilityState = 'visible'; h.doc.fire('visibilitychange');
    assert.equal(h.frames.length, 1, 'shown again: a frame is asked for at once');
    h.zero(); h.settle();
    assert.ok(L.stats.frames > f1, 'placed');
    assert.ok(h.reads.n > 0, 'boxes read again');
    assert.ok(camps.innerHTML !== campsBefore || flags.innerHTML !== flagsBefore, 'the markers moved with the camera / the new record');
    // and quiet again
    h.zero(); const f2 = L.stats.frames;
    for (let i = 0; i < 10; i++) { await h.poll(); h.settle(); }
    assert.equal(L.stats.frames - f2, 0); assert.equal(h.reads.n, 0); assert.equal(h.writes.n, 0);
    // a new record does wake them (the guard is not "never")
    w.turn(); h.later(12_000); await h.poll();
    assert.ok(h.frames.length >= 1 || L.stats.frames > f2, 'a new turn\'s record wakes the overlays');
    h.settle();
  } finally { h.restore(); delete globalThis.__wyllsDemo; }
});

test('#346 the goal card itself over a whole idle game: each warning once (one notice, one flash), never every turn; the flash ends; a reload tells nothing old', async () => {
  setLang('en');
  const h = harness();
  const w = await world(2);
  const mk = () => { const s = { feed: [], pushes: [] }; return { FS: new Proxy(s, { set(o, k, v) { if (k === 'feed' && v[0] && !o.feed.some(x => x.id === v[0].id)) o.pushes.push({ ...v[0], turn: w.live.goal().turn }); o[k] = v; return true; } }), s }; };
  try {
    globalThis.__wyllsDemo = { world: async () => w.live, section: { get: () => null, set: () => {} } };
    const A = mk(); let inval = 0;
    // (demo-endgame-notices: the result's own one redraw of the whole page — FS.demoEnded, Q-LP38-1 — is 'all', not a notice's)
    startGoalHud(h.doc, { FS: A.FS, invalidate: (...parts) => { if (parts.includes('panel')) inval++; }, read: w.read });
    const poll = h.polls[0].f, card = h.doc.getElementById('demo-goal');
    await poll(); h.settle();
    // the reloaded page: started on another document at turn 60 (its first record tells nothing old)
    let B = null, pollB = null, h2doc = null;
    const mine = [];    // my own derivation: the goal records' events (attacks apart: they need the clash reports)
    let prev = null, flashSeen = 0, flashOffOk = 0, rowsOff = 0, rowsOn = 0;
    for (let i = 0; i < 200; i++) {
      w.turn();
      const g = w.live.goal();
      mine.push(...goalAlerts(prev, g)); prev = g;
      const before = A.s.pushes.length;
      h.later(12_000 - 9_100);
      await poll();
      if (pollB) await pollB();
      if (A.s.pushes.length > before) {
        assert.equal(A.s.pushes.length, before + 1, `turn ${g.turn}: one notice per look`);
        assert.ok(card.classList.contains('dg-flash'), `turn ${g.turn}: the card flashes`); flashSeen++;
        if (/dg-alert/.test(card.innerHTML)) rowsOn++;
        // FLASH_MS later (the poll runs every 700 ms): the flash and the marked rows are over
        h.later(FLASH_MS + 100); await poll();
        if (!card.classList.contains('dg-flash')) flashOffOk++;
        if (!/dg-alert/.test(card.innerHTML)) rowsOff++;
      } else {
        h.later(9_100); await poll();
        assert.ok(!card.classList.contains('dg-flash'), `turn ${g.turn}: no flash without a new warning`);
      }
      if (g.turn >= 60 && !B) {
        h2doc = harnessDoc(h); B = mk();
        startGoalHud(h2doc, { FS: B.FS, read: w.read });
        pollB = h.polls.at(-1).f;
        await pollB();
        assert.equal(B.s.pushes.length, 0, 'a reload (a new page at turn 60) tells nothing that happened before it');
      }
      if (g.result) break;
    }
    const g = w.live.goal();
    assert.equal(g.result?.state, 'lost', 'an idle player loses');
    const got = A.s.pushes, ids = got.map(x => x.id);
    if (process.env.TG16_DEBUG) console.log(got.map(x => `${x.turn}:${x.id}`).join('\n'), { flashSeen, rowsOn, rowsOff, turns: g.turn });
    assert.ok(got.length >= 3, `warnings told (${got.length}): ${got.map(x => `${x.turn}:${x.demoGoal}`).join(' ')}`);
    assert.equal(new Set(ids).size, ids.length, 'no notice told twice');
    const keys = got.flatMap(x => x.id.slice(3).split('+'));
    assert.equal(new Set(keys).size, keys.length, 'no event in two notices');
    // every event of the records told, nothing the records do not show (attacks: one per clash bell, on a castle)
    const recKeys = new Set(mine.map(a => a.key)), toldRec = keys.filter(k => !k.startsWith('att:'));
    assert.deepEqual([...recKeys].filter(k => !toldRec.includes(k)), [], 'every record event told');
    assert.deepEqual(toldRec.filter(k => !recKeys.has(k)), [], 'no record event invented');
    for (const k of keys.filter(x => x.startsWith('att:'))) assert.match(k, /^att:[0-5]:\d+$/);
    // not every turn: the looks with a warning are few, and no run of warned turns is long
    const turns = [...new Set(got.map(x => x.turn))].sort((a, b) => a - b);
    let run = 1, longest = 1;
    for (let i = 1; i < turns.length; i++) { run = turns[i] === turns[i - 1] + 1 ? run + 1 : 1; longest = Math.max(longest, run); }
    assert.ok(turns.length <= 30, `warned on ${turns.length} turns of the game`);
    assert.ok(longest <= 4, `longest run of warned turns ${longest} (${turns.join(',')})`);
    assert.equal(flashSeen, got.length, 'a flash for every notice');
    assert.equal(flashOffOk, got.length, 'and over FLASH_MS later');
    assert.ok(rowsOn >= 1, `a castle row marked while it flashes (${rowsOn})`);
    assert.equal(rowsOff, got.length, 'no row still marked after FLASH_MS');
    // (fix-v373, Q-V373-1 (a): and once at the result, which closes the warnings told before it — greyed in the list, no notice)
    assert.equal(inval, got.length + 1, 'the page asked to redraw its panel once per notice, and once at the result');
    assert.ok(A.s.feed.length >= got.length && A.s.feed.every(x => x.over === true), 'every warning told before the end is over');
    for (const x of got) { assert.equal(x.kind, 'goal'); assert.equal(x.lead, true); assert.doesNotMatch(`${x.words.en} ${x.words.ja}`, SEASON); }
    // the reloaded page: from turn 60 on, the same events as the first page, each once (nothing older)
    const after = got.filter(x => x.turn > 60).map(x => x.id), bIds = B.s.pushes.map(x => x.id);
    assert.equal(new Set(bIds).size, bIds.length);
    assert.ok(bIds.every(id => !got.some(x => x.id === id && x.turn <= 60)), 'the reloaded page tells nothing from before it');
    assert.ok(after.filter(id => !id.includes('att:')).every(id => bIds.includes(id)), 'and every later record event');
  } finally { h.restore(); delete globalThis.__wyllsDemo; setLang('ja'); }
});

/** A second page's document on the same harness (a reload: same clocks and polls). */
function harnessDoc(h) {
  const d = Object.create(h.doc);
  const byId = new Map();
  d.getElementById = k => byId.get(k) ?? null;
  d.createElement = tag => { const e = h.doc.createElement(tag); const desc = Object.getOwnPropertyDescriptor(e, 'id'); Object.defineProperty(e, 'id', { get: desc.get, set(v) { desc.set(v); byId.set(v, e); } }); return e; };
  d.head = d.createElement('head'); d.body = d.createElement('body'); d.documentElement = d.createElement('html');
  d.addEventListener = () => {};
  return d;
}
