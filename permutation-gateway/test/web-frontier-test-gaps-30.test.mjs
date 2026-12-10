// test-gaps-30: PR-CI gaps left after #418 (fix-loop45: a race warning told at the turn change gets "Your hosts can march
// again from turn N." once the hosts settle) and test-gaps-29 (#419: wiring, ready host, Play again, two warnings at two
// turn changes, a result, the toast renderer, browser check). Every #418/#419 test settles the hosts in the SAME turn the
// warning was told (as live, verify-fl45). Not driven anywhere:
//   W1 a tail that settles in a LATER turn — turn+1 … turn+TAIL_WAIT_TURNS must still be retold (give up only after that);
//      dropping the wait to the told turn, or `<= until` → `< until`, kept every test green;
//   W2 several tails settling in one poll — the panel is asked to redraw ONCE (fix-loop45 report: "The panel redraws once");
//   W3 the hosts gone while the tail waits (all lost in the turn's clash) — the retold notice is what a warning told then
//      says (the no-host form), never the stale ask, never "march again".
// Shapes copied from web-frontier-fix-loop45.test.mjs (lp44-display's village and hosts).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { alertsNotice, playerCan, TAIL_WAIT_TURNS, startGoalHud } from '../demo/src/goalhud.mjs';
// (lazy-pathfx: the goal card waits for the path effects' chunk before its first record; loaded here first, so a
//  hand-called poll finds it in the module cache — in the page it is fetched beside the card's start)
import '../demo/src/pathfx-lazy.mjs';

afterEach(() => setLang('ja'));

// ------------------------------------------------------------------ the player's village and hosts (lp44-display's shapes)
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
const goalRec = ({ turn = 117, captured = 1, result = null, more = [] } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles: PCASTLES.map(c => ({ ...c, since: 0 })), progress: [{ nation: 3, captured, capturedLong: 1, reachAt: null, castles: [] }, ...more],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result, science: null, favours: ['castles', 'castles', 'castles', 'castles', 'castles', 'castles'],
});
const REST = { en: 'Your hosts can march again from turn 129.', ja: 'あなたの軍勢はターン 129 からまた進軍できます。' };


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

/** A goal card on a stand-in page: `step(turn, {resolved, captured, more, entries})` moves the world and polls once. */
function card(l) {
  setLang(l);
  const h = harness();
  let rec = goalRec({ turn: 117, captured: 1 });
  const live = { goal: () => rec };
  globalThis.__wyllsDemo = { world: async () => live, section: { get: () => null, set: () => {} } };
  const FS = world({ nowBell: 117, resolved: 117 });
  const s = { FS, inval: 0, h, rec: () => rec };
  startGoalHud(h.doc, { FS, invalidate: (...p) => { if (p.includes('panel')) s.inval++; }, read: async () => null });
  s.step = async (turn, { resolved = turn, captured = rec.progress[0].captured, more = rec.progress.slice(1), entries } = {}) => {
    FS.nowBell = turn;
    const pr = FS.provinces.get('2,0').province;
    pr.resolvedNext = resolved;
    if (entries) pr.entries = entries;
    rec = goalRec({ turn, captured, more });
    await h.poll();
  };
  s.done = () => { h.restore(); delete globalThis.__wyllsDemo; };
  return s;
}
const tailOf = (n, l) => n.words[l].endsWith(l === 'ja' ? REST.ja : ` ${REST.en}`);

test('W1: a tail whose hosts settle in a LATER turn — turn+1 and the last waited turn (turn+TAIL_WAIT_TURNS) are still retold in the same notice; still settling one turn past it, given up (EN + JA)', async () => {
  assert.equal(TAIL_WAIT_TURNS, 3, 'the wait this test walks (fix-loop45)');
  for (const l of ['en', 'ja']) {
    for (const late of [1, TAIL_WAIT_TURNS, TAIL_WAIT_TURNS + 1]) {
      const s = card(l);
      try {
        await s.step(117);
        // Dunmar takes its 2nd castle at the turn change; the page's own province is still of turn 116 (settling)
        await s.step(118, { resolved: 116, captured: 2 });
        assert.equal(s.FS.feed.length, 1);
        const { id, at } = s.FS.feed[0], told = s.FS.feed[0].words[l];
        assert.ok(!tailOf(s.FS.feed[0], l), 'told bare while settling');
        // the province keeps lagging behind for `late` turn changes — the first poll of each turn reads it a turn behind …
        for (let t = 119; t <= 118 + late; t++) {
          await s.step(t, { resolved: t - 2 });
          assert.equal(s.FS.feed[0].words[l], told, `still as told at turn ${t}`);
        }
        // … and catches up later in turn 118 + late (past the wait, that first poll had given it up)
        await s.step(118 + late, { resolved: 118 + late });
        assert.equal(s.FS.feed.length, 1, 'no second notice');
        assert.equal(s.FS.feed[0].id, id); assert.equal(s.FS.feed[0].at, at);
        if (late <= TAIL_WAIT_TURNS) {
          assert.ok(tailOf(s.FS.feed[0], 'en') && tailOf(s.FS.feed[0], 'ja'), `settled at +${late}: retold — ${s.FS.feed[0].words[l]}`);
          assert.ok(s.FS.feed[0].words[l].startsWith(told), 'the warning itself kept');
          assert.equal(s.FS.feed[0].text, s.FS.feed[0].words[l]);
        } else {
          assert.equal(s.FS.feed[0].words[l], told, `settled at +${late}: the wait was given up, left as told`);
        }
      } finally { s.done(); }
    }
  }
});

test('W2: two tails that settle in the same poll — both notices retold, the panel asked to redraw once (EN + JA)', async () => {
  for (const l of ['en', 'ja']) {
    const s = card(l);
    try {
      await s.step(117);
      await s.step(118, { resolved: 116, captured: 2 });
      // a second rival (Ember, nation 4) reaches 2 of 3 at the next turn change, the province still behind
      await s.step(119, { resolved: 117, more: [{ nation: 4, captured: 2, capturedLong: 1, reachAt: null, castles: [] }] });
      assert.equal(s.FS.feed.length, 2, 'two notices told');
      assert.ok(s.FS.feed.every(n => !tailOf(n, l)), 'both told bare while settling');
      const before = s.inval;
      await s.step(119, { resolved: 119 });
      assert.equal(s.FS.feed.length, 2);
      assert.ok(s.FS.feed.every(n => tailOf(n, 'en') && tailOf(n, 'ja')), s.FS.feed.map(n => n.words[l]).join(' | '));
      assert.equal(s.inval, before + 1, 'one redraw for both retold notices');
      await s.step(119, { resolved: 119 });
      assert.equal(s.inval, before + 1, 'and none after');
    } finally { s.done(); }
  }
});

test('W3: every host lost while the tail waits — the notice is retold as a warning told then says (no host), never the stale ask or "march again" (EN + JA)', async () => {
  for (const l of ['en', 'ja']) {
    const s = card(l);
    try {
      await s.step(117);
      await s.step(118, { resolved: 116, captured: 2 });
      const told = s.FS.feed[0];
      assert.match(told.words.en, /Take one back/, 'told as an ask: the player had hosts');
      // the province catches up: the turn's clash took every host
      await s.step(118, { resolved: 118, entries: [] });
      const can = playerCan(s.FS, s.rec());
      assert.equal(can.hosts, 0);
      const fresh = alertsNotice([{ key: 'near:3:118', kind: 'near', nation: 3, k: 2, need: 3, left: null, bell: 118, castle: null }], can);
      const n = s.FS.feed[0];
      assert.equal(n.id, told.id); assert.equal(n.at, told.at);
      assert.deepEqual(n.words, fresh.words, 'retold = what the warning says to a player with no host');
      assert.doesNotMatch(n.words.en, /march again|Take one back/);
      assert.doesNotMatch(n.words.ja, /また進軍できます/);
      assert.equal(n.text, n.words[l]);
    } finally { s.done(); }
  }
});
