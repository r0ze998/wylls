// test-gaps-29 (#418 fix-loop45, verify-fl45): what could break without a red PR CI.
//   1. #418's own tests (web-frontier-fix-loop45.test.mjs) were listed in scripts/ci/node-key-tests.txt — run by the manual
//      key-tests job only. A change that re-introduced the turn-change read (a race warning built while the player's own
//      province is a turn behind, never given its "march again from turn N" tail) left every PR-CI job green. They are now
//      reviewed (scripts/ci/node-key-reviewed.txt) and run by the gateway job; section A pins that wiring.
//   2. The goal card's poll (startGoalHud) in cases #418's tests never drive: a host READY at the turn change (queued while
//      the province lags, then nothing to add: never rewritten, no redraw), a new world (Play again) while a tail waits (the
//      old notice is not given the new world's hosts), two warnings at two turn changes (each retold in its own notice,
//      each = what a warning told after the hosts settled says), a result while a tail waits (the closed warning keeps its
//      words), and the page's own feed renderer drawing the retold toast (hud/feed.mjs renderToasts).
//   3. FL45-R1 (verify-fl45: the first warning after a capture, told while the capturing host's march record is still open
//      after arrival — waitOf 'march' + arrived — is never queued) is a known gap, not a regression: a TODO here.
// The browser half (the built page, the card's real 700 ms poll, the toast as drawn) is demo/test-gaps-29-tail.mjs.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { renderToasts } from '../../permutation-server/web/frontier/hud/feed.mjs';
import { alertsNotice, playerCan, startGoalHud } from '../demo/src/goalhud.mjs';
// (lazy-pathfx: the goal card waits for the path effects' chunk before its first record; loaded here first, so a
//  hand-called poll finds it in the module cache — in the page it is fetched beside the card's start)
import '../demo/src/pathfx-lazy.mjs';

afterEach(() => setLang('ja'));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

// ------------------------------------------------------------------ fixtures (as web-frontier-fix-loop45.test.mjs's)
const MILLI = 1000n;
const STORES = [81, 630, 420, 45, 0, 155, 0, 0];
const RATES = [40, 30, 20, 15, 0, 15, 5, 0];
const store = (n, r) => ({ value: BigInt(n) * MILLI, rate: BigInt(r) * MILLI, cap: 100000n * MILLI, t0: 1000n, frac: 0n });
const home = () => ({ p: 2, q: 0, site: 1, gen: 0, tile: 20, state: 2, tier: 0, flags: 0, faction: 0,
  production: baseProduction(0).map((v, i) => (i === 0 ? v + 12000n : v)), reserve: Array(8).fill(0), queue: [], transit: [{ state: 0 }], stores: STORES.map((n, i) => store(n, RATES[i])) });
const H = home();
const host = (seq, extra = {}) => ({ id: hostId({ ...H, seq }), unit: 0, state: 1, faction: 0, tile: 20, troops: 226000, readyBell: 10, staminaValue: 120, staminaBell: 10, pendOp: 0, fromBell: 10, ...extra });
// loop-play45 n at t117: four hosts resting, waiting till 129 / 151 / 153 / 179 (stamina 74 to depart)
const RESTING = [host(1, { staminaValue: 62, staminaBell: 117 }), host(2, { staminaValue: 40, staminaBell: 117 }), host(3, { staminaValue: 38, staminaBell: 117 }), host(4, { staminaValue: 12, staminaBell: 117 })];
const PCASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
/** The page's state at `nowBell`; `resolved`: the turn the page's copy of its own province has settled to (behind = the race). */
const world = ({ entries = RESTING, nowBell = 117, resolved = nowBell } = {}) => ({
  mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } },
  season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [H], land: { stage: 'final' },
  provinces: new Map([['2,0', { province: { p: 2, q: 0, entries, resolvedNext: resolved } }]]),
  nowBell, chain: { now: () => 1000 }, ui: { dismissed: [] }, ownLand: { player: { tiles: 0 } }, demoOutlook: null, feed: [],
});
const goalRec = ({ turn = 117, captured = 1, result = null } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles: PCASTLES.map(c => ({ ...c, since: 0 })), progress: [{ nation: 3, captured, capturedLong: 1, reachAt: null, castles: [] }],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result, science: null, favours: ['castles', 'castles', 'castles', 'castles', 'castles', 'castles'],
});
const NEAR = { key: 'near:3:118', kind: 'near', nation: 3, k: 2, need: 3, left: null, bell: 118, castle: null };
const ECO = { key: 'eco:5:0.75', kind: 'ecoNear', nation: 5, pct: 77, bell: 118, castle: null };
const REST = { en: 'Your hosts can march again from turn 129.', ja: 'あなたの軍勢はターン 129 からまた進軍できます。' };

/** A stand-in document (plain objects) and hand-run polls: enough for the goal card to draw itself. */
function harness() {
  const polls = [], real = { si: globalThis.setInterval, raf: globalThis.requestAnimationFrame, gcs: globalThis.getComputedStyle, mm: globalThis.matchMedia, MO: globalThis.MutationObserver };
  globalThis.setInterval = (f, ms) => { polls.push({ f, ms }); return polls.length; };
  globalThis.requestAnimationFrame = () => 0;
  globalThis.getComputedStyle = () => ({ visibility: 'visible', opacity: '1', top: '112px', zIndex: '21' });
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
  const byId = new Map();
  const make = tag => {
    const classes = new Set(), attrs = new Map();
    let id = '';
    const el = {
      nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, hidden: false, children: [], isConnected: true, style: {}, innerHTML: '', textContent: '', offsetWidth: 90, offsetHeight: 30, scrollHeight: 100,
      get id() { return id; }, set id(v) { id = v; byId.set(v, el); },
      classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c), toggle: (c, on) => { const w = on === undefined ? !classes.has(c) : !!on; if (w) classes.add(c); else classes.delete(c); return w; } },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: k => attrs.get(k) ?? null, removeAttribute: k => attrs.delete(k),
      appendChild: c => { el.children.push(c); return c; }, remove: () => {}, contains: () => false, addEventListener: () => {},
      getClientRects: () => [1], getBoundingClientRect: () => ({ top: 0, bottom: 10, left: 0, right: 10, width: 10, height: 10 }),
      closest: () => null, querySelector: () => null, querySelectorAll: () => [],
    };
    return el;
  };
  const doc = { visibilityState: 'visible', createElement: make, getElementById: k => byId.get(k) ?? null, querySelectorAll: () => [], querySelector: () => null, elementFromPoint: () => null, elementsFromPoint: () => [], addEventListener: () => {} };
  doc.documentElement = make('html'); doc.head = make('head'); doc.body = make('body');
  return {
    doc, async poll() { for (const p of polls) await p.f(); },
    restore() { globalThis.setInterval = real.si; globalThis.requestAnimationFrame = real.raf; globalThis.getComputedStyle = real.gcs; globalThis.matchMedia = real.mm; globalThis.MutationObserver = real.MO; },
  };
}

/** A goal record with rival progress per nation ({nation: captured}); `posted` names the world (Play again: another). */
const recOf = ({ turn, caps = { 3: 1 }, result = null, posted = 40 }) => ({
  ...goalRec({ turn, result }), posted,
  progress: Object.entries(caps).map(([n, c]) => ({ nation: Number(n), captured: c, capturedLong: 1, reachAt: null, castles: [] })),
});
const own = FS => FS.provinces.get('2,0').province;
/** The card on the stand-in document, its world and its record; `inval` counts the panel redraws it asks for. */
function card(FS) {
  const h = harness(), s = { rec: null, inval: 0, live: { goal: () => s.rec } };
  globalThis.__wyllsDemo = { world: async () => s.live, section: { get: () => null, set: () => {} } };
  startGoalHud(h.doc, { FS, invalidate: (...p) => { if (p.includes('panel')) s.inval++; }, read: async () => null });
  return Object.assign(s, { poll: () => h.poll(), done: () => { h.restore(); delete globalThis.__wyllsDemo; } });
}
/** The turn changes to `bell` with the page's copy of its own province still of the turn before (the race). */
const turnChange = (FS, s, bell, caps, extra = {}) => { FS.nowBell = bell; own(FS).resolvedNext = bell - 2; s.rec = recOf({ turn: bell, caps, ...extra }); };
const tail = l => (l === 'en' ? /march again from turn/ : /からまた進軍できます/);

// ================================================================== A. the wiring: #418's tests and these run in PR CI

test('A: every gateway test of the demo goal card (it imports demo/src/goalhud.mjs) runs key-free in PR CI — fix-loop45\'s was a key test', () => {
  const keyTests = new Set(read('../../scripts/ci/node-key-tests.txt').split('\n').filter(l => l && !l.startsWith('#')));
  const reviewed = new Set(read('../../scripts/ci/node-key-reviewed.txt').split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/)[0]));
  for (const f of ['permutation-gateway/test/web-frontier-fix-loop45.test.mjs', 'permutation-gateway/test/web-frontier-test-gaps-29.test.mjs']) {
    assert.ok(!keyTests.has(f), `${f} is listed in node-key-tests.txt: no PR-CI job runs it`);
    assert.ok(reviewed.has(f), `${f} has its reviewed closure in node-key-reviewed.txt`);
  }
  // the rule, for the next goal-card test: none of them is left to the manual job
  const dir = new URL('./', import.meta.url), goalTests = [];
  for (const f of readFileSync(new URL('../../scripts/ci/node-key-tests.txt', import.meta.url), 'utf8').split('\n')) {
    if (!f.startsWith('permutation-gateway/test/')) continue;
    let src = '';
    try { src = readFileSync(new URL(f.slice('permutation-gateway/test/'.length), dir), 'utf8'); } catch { continue; }
    if (/demo\/src\/goalhud\.mjs/.test(src)) goalTests.push(f);
  }
  assert.deepEqual(goalTests, [], 'goal-card tests run by the manual key-tests job only');
  // the gateway job runs the glob through the key-free runner; the walletless job runs the browser half
  const ci = read('../../.github/workflows/ci.yml');
  assert.match(ci, /scripts\/ci\/node-keyfree\.sh permutation-gateway 'test\/\*\.test\.mjs'/);
  assert.match(ci, /\n\s+node test-gaps-29-tail\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"\n/);
});

// ================================================================== B. the card's poll in the cases #418's tests do not drive

test('B1: a host READY at the turn change (the province a turn behind) — queued, then nothing to add: never rewritten, no redraw (EN + JA)', async () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const FS = world({ entries: [host(1), ...RESTING.slice(1)], nowBell: 117 }), s = card(FS);
    try {
      s.rec = recOf({ turn: 117 }); await s.poll();
      turnChange(FS, s, 118, { 3: 2 }); await s.poll();
      assert.equal(FS.feed.length, 1);
      const words = FS.feed[0].words, before = s.inval;
      assert.doesNotMatch(words[l], tail(l));
      own(FS).resolvedNext = 118; await s.poll(); await s.poll();
      assert.deepEqual(FS.feed[0].words, words, 'a ready host: the warning is as before');
      assert.equal(s.inval, before, 'no redraw for a notice that did not change');
    } finally { s.done(); }
  }
});

test('B2: Play again while a tail waits — the old world\'s notice is never given the new world\'s hosts (EN)', async () => {
  setLang('en');
  const FS = world({ nowBell: 117 }), s = card(FS);
  try {
    s.rec = recOf({ turn: 117 }); await s.poll();
    turnChange(FS, s, 118, { 3: 2 }); await s.poll();
    const told = FS.feed[0].words.en;
    assert.doesNotMatch(told, tail('en'));
    // a new world (Play again: another world object, another posted turn), its hosts settled at once
    s.live = { goal: () => s.rec }; s.rec = recOf({ turn: 119, caps: { 3: 0 }, posted: 90 }); FS.nowBell = 119; own(FS).resolvedNext = 119;
    await s.poll(); await s.poll();
    assert.equal(FS.feed[0].words.en, told, 'the old world\'s warning keeps its words');
  } finally { s.done(); }
});

test('B3: two warnings at two turn changes — each retold in its own notice, each = what a warning told after the hosts settled says (EN + JA)', async () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const FS = world({ nowBell: 117 }), s = card(FS);
    try {
      s.rec = recOf({ turn: 117, caps: { 3: 1, 4: 1 } }); await s.poll();
      turnChange(FS, s, 118, { 3: 2, 4: 1 }); await s.poll();
      const first = FS.feed[0].id;
      own(FS).resolvedNext = 118; await s.poll();
      turnChange(FS, s, 121, { 3: 2, 4: 2 }); await s.poll();
      assert.equal(FS.feed.length, 2, 'two warnings, two notices');
      const second = FS.feed.find(x => x.id !== first);
      assert.doesNotMatch(second.words[l], tail(l), 'the second told at its turn change, bare');
      own(FS).resolvedNext = 121; await s.poll();
      assert.deepEqual(FS.feed.map(x => x.id).sort(), [first, second.id].sort(), 'no third notice');
      const settled = playerCan(FS, s.rec);
      for (const x of FS.feed) {
        assert.match(x.words[l], tail(l), `${x.id} got its tail`);
        assert.equal(x.text, x.words[l]);
      }
      // the second one says what one told now (settled) says, word for word
      const now = FS.feed.find(x => x.id === second.id), warns = [{ key: 'near:4:121', kind: 'near', nation: 4, k: 2, need: 3, left: null, bell: 121, castle: null }];
      assert.deepEqual(now.words, alertsNotice(warns, settled).words);
    } finally { s.done(); }
  }
});

test('B4: a result while a tail waits — the warning is closed (over) and keeps its words (EN)', async () => {
  setLang('en');
  const FS = world({ nowBell: 117 }), s = card(FS);
  try {
    s.rec = recOf({ turn: 117 }); await s.poll();
    turnChange(FS, s, 118, { 3: 2 }); await s.poll();
    const told = FS.feed[0].words.en;
    s.rec = recOf({ turn: 119, caps: { 3: 2 }, result: { state: 'lost', bell: 119, nations: [3], path: 'castles' } }); FS.nowBell = 119; own(FS).resolvedNext = 119;
    await s.poll(); await s.poll();
    assert.equal(FS.feed[0].over, true);
    assert.equal(FS.feed[0].words.en, told);
  } finally { s.done(); }
});

test('B5: the page\'s own toast renderer draws the retold notice — one toast, the tail in it, in the page\'s language (EN + JA)', async () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const FS = world({ nowBell: 117 }), s = card(FS);
    try {
      s.rec = recOf({ turn: 117 }); await s.poll();
      turnChange(FS, s, 118, { 3: 2 }); await s.poll();
      const toasts0 = renderToasts(FS.feed).map(String);
      assert.equal(toasts0.length, 1);
      assert.doesNotMatch(toasts0[0], tail(l));
      own(FS).resolvedNext = 118; await s.poll();
      const toasts = renderToasts(FS.feed).map(String);
      assert.equal(toasts.length, 1, 'the same toast, not a second one');
      assert.ok(toasts[0].includes(REST[l]), toasts[0]);
      assert.ok(toasts[0].includes(`data-id="${FS.feed[0].id}"`));
    } finally { s.done(); }
  }
});

// ================================================================== C. the known gap (verify-fl45 FL45-R1)

test.todo('FL45-R1: the first warning after a capture, told while the capturing host still reads waitOf {why: "march", arrived} (its transit record open after arrival, LP7-6), is not queued — it stays without "march again from turn N" (main and #418 alike; follow-up nit)');
