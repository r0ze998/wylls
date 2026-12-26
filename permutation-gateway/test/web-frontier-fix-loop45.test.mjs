// fix-loop45: loop-play45 nit-1 / D-loop-play45-1 (reports/loop-play45.md §nits). A rival-race warning to a player whose
// hosts are all resting should end "Your hosts can march again from turn N." / 「あなたの軍勢はターン N からまた進軍できます。」
// (lp44-display, Q-LP44-3 (a)); live it did on 2 of 25. The warnings are built the moment the turn changes, when the
// player's own province is still a turn behind: every host reads as settling (hud/keephand.mjs waitOf), so answerOf gave
// `restTurn: null` and the tail said nothing. Now answerOf says `settling`, the warning is told at once, and its tail is
// written into the same notice once the hosts have settled (goalhud.mjs settleTails / retellFeed). Display only.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { answerOf } from '../../permutation-server/web/frontier/hud/outlook.mjs';
import { pushFeed } from '../../permutation-server/web/frontier/hud/feed.mjs';
import { alertsNotice, canWords, playerCan, tailWaits, retellFeed, endWarnings, TAIL_WAIT_TURNS, startGoalHud } from '../demo/src/goalhud.mjs';
// (lazy-pathfx: the goal card waits for the path effects' chunk before its first record; loaded here first, so a
//  hand-called poll finds it in the module cache — in the page it is fetched beside the card's start)
import '../demo/src/pathfx-lazy.mjs';

afterEach(() => setLang('ja'));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const BANNED = /season|シーズン|\bAI\b/i;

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
  nowBell, chain: { now: () => 1000 }, ui: { dismissed: ['onboarding'] /* the guide put away: the panel's own outlook and suggestions (fix-lp85-advice) */ }, ownLand: { player: { tiles: 0 } }, demoOutlook: null, feed: [],
});
const goalRec = ({ turn = 117, captured = 1, result = null } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles: PCASTLES.map(c => ({ ...c, since: 0 })), progress: [{ nation: 3, captured, capturedLong: 1, reachAt: null, castles: [] }],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result, science: null, favours: ['castles', 'castles', 'castles', 'castles', 'castles', 'castles'],
});
const NEAR = { key: 'near:3:118', kind: 'near', nation: 3, k: 2, need: 3, left: null, bell: 118, castle: null };
const ECO = { key: 'eco:5:0.75', kind: 'ecoNear', nation: 5, pct: 77, bell: 118, castle: null };
const REST = { en: 'Your hosts can march again from turn 129.', ja: 'あなたの軍勢はターン 129 からまた進軍できます。' };

// ================================================================== the race, in the pure parts

test('nit-1 answerOf at the turn change: every resting host reads as settling — nothing is claimed (settling), and the rest turn comes once the province has caught up', () => {
  // the turn has just changed to 118; the page's copy of the province is still of turn 116 (resolvedNext + 1 < bell)
  const at = answerOf(world({ nowBell: 118, resolved: 116 }));
  assert.equal(at.hosts, 4);
  assert.equal(at.ready, false);
  assert.equal(at.restTurn, null, 'the settling rows name no rest turn');
  assert.equal(at.settling, true, 'loop-play45 nit-1: the tail must know the hosts have not settled');
  // a moment later in the same turn: settled — the soonest rest (stamina 62 at turn 117, +1 a turn: 74 at turn 129)
  const later = answerOf(world({ nowBell: 118, resolved: 118 }));
  assert.deepEqual({ ready: later.ready, restTurn: later.restTurn, settling: later.settling }, { ready: false, restTurn: 129, settling: false });
  // a ready host, settled: ready, not settling (its own ask stands)
  const ready = answerOf(world({ entries: [host(1)], nowBell: 118, resolved: 118 }));
  assert.deepEqual({ ready: ready.ready, settling: ready.settling }, { ready: true, settling: false });
  // no host: nothing to settle
  assert.equal(answerOf(world({ entries: [], nowBell: 118, resolved: 116 })).settling, false);
});

test('nit-1 canWords: no tail while the hosts settle (no wrong turn), the march-again turn once they have (EN + JA)', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    assert.equal(canWords({ hosts: 4, ready: false, restTurn: 151, settling: true, reserve: 0 }), '', 'a settling host may be the soonest: no turn is said');
    assert.equal(canWords({ hosts: 4, ready: false, restTurn: 129, settling: false, reserve: 0 }), REST[l]);
    // (lane6, owner Q-VLN-4 (a): a turn after the war's last one is said in words — "from turn 89" stood in a war of 75 turns)
    assert.equal(canWords({ hosts: 4, ready: false, restTurn: 129, settling: false, reserve: 0, last: 129 }), REST[l], 'the last turn itself is a turn');
    assert.equal(canWords({ hosts: 4, ready: false, restTurn: 130, settling: false, reserve: 0, last: 129 }), l === 'ja' ? '休んでいる軍勢は、この戦争ではもう進軍できません。' : 'Your resting hosts cannot march again in this war.');
    assert.equal(canWords({ hosts: 0, reserve: 0, troops: { n: 200, now: false, turn: 130 }, own: {}, last: 129 }), l === 'ja' ? 'いまあなたの軍勢はありません。' : 'You have no host now.', 'nor troops that would be paid for after it');
  }
  assert.equal(tailWaits({ hosts: 4, settling: true }), true);
  assert.equal(tailWaits({ hosts: 4, settling: false }), false);
  assert.equal(tailWaits({ hosts: 0, settling: false }), false);
  assert.equal(tailWaits(null), false);
});

test('nit-1 the race reproduced: a warning told at the turn change gets "march again from turn N" in the same notice once the hosts settle (EN + JA); over and absent notices are left alone', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const FS = world({ nowBell: 118, resolved: 116 }), g = goalRec({ turn: 118, captured: 2 });
    const can0 = playerCan(FS, g);
    assert.equal(tailWaits(can0), true);
    const told = alertsNotice([NEAR], can0);
    assert.doesNotMatch(told.words[l], /129|march again|進軍できます/, 'at the turn change the tail is not known');
    let feed = pushFeed([], [told]);
    // the province catches up: the same notice, its tail from the settled hosts
    FS.provinces.get('2,0').province.resolvedNext = 118;
    const can1 = playerCan(FS, g);
    assert.equal(tailWaits(can1), false);
    const after = retellFeed(feed, alertsNotice([NEAR], can1));
    assert.notEqual(after, feed);
    assert.equal(after.length, 1);
    assert.equal(after[0].id, told.id, 'the same notice');
    assert.equal(after[0].at, feed[0].at, 'when it arrived is kept');
    assert.ok(after[0].words.en.endsWith(` ${REST.en}`), after[0].words.en);
    assert.ok(after[0].words.ja.endsWith(REST.ja), after[0].words.ja);
    assert.equal(after[0].text, after[0].words[l]);
    for (const k of ['en', 'ja']) assert.doesNotMatch(after[0].words[k], BANNED);
    // two warnings of one look: one notice, the tail once at its end
    const two = alertsNotice([NEAR, ECO], can0);
    feed = pushFeed([], [two]);
    const two1 = retellFeed(feed, alertsNotice([NEAR, ECO], can1))[0];
    assert.equal(two1.id, two.id);
    assert.equal(two1.words.en.split(REST.en).length, 2, 'once');
    assert.ok(two1.words.en.endsWith(REST.en));
    // the same words: the same feed; a notice not in the feed: the same feed; a result: the closed warning is not rewritten
    assert.equal(retellFeed(after, alertsNotice([NEAR], can1)), after);
    assert.equal(retellFeed(after, { id: 'dg:other', words: { en: 'x', ja: 'x' } }), after);
    const over = endWarnings(pushFeed([], [told]), { state: 'won', bell: 119 });
    assert.equal(retellFeed(over, alertsNotice([NEAR], can1)), over);
  }
});

// ================================================================== the race, through the goal card itself (startGoalHud)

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

test('nit-1 the goal card: a rival warning told while the hosts settle ends with "march again from turn N" once they have — told once, the same notice (EN + JA)', async () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const h = harness();
    try {
      let rec = goalRec({ turn: 117, captured: 1 });
      const live = { goal: () => rec };
      globalThis.__wyllsDemo = { world: async () => live, section: { get: () => null, set: () => {} } };
      const FS = world({ nowBell: 117, resolved: 117 });
      let inval = 0;
      startGoalHud(h.doc, { FS, invalidate: (...p) => { if (p.includes('panel')) inval++; }, read: async () => null });
      await h.poll();
      assert.equal(FS.feed.length, 0);
      // the turn changes: Dunmar takes its 2nd castle, and the page's own province is still of turn 116
      FS.nowBell = 118; FS.provinces.get('2,0').province.resolvedNext = 116;
      rec = goalRec({ turn: 118, captured: 2 });
      await h.poll();
      assert.equal(FS.feed.length, 1, 'the warning is told at once');
      const id = FS.feed[0].id, at = FS.feed[0].at;
      assert.match(FS.feed[0].words.en, /^Warning: Dunmar now holds 2 of the 3 flag castles it needs/);
      assert.doesNotMatch(FS.feed[0].words.en, /march again/);
      // still settling a poll later: nothing yet, nothing wrong
      await h.poll();
      assert.doesNotMatch(FS.feed[0].words.en, /march again/);
      const before = inval;
      // the province catches up (the next read of it, same turn)
      FS.provinces.get('2,0').province.resolvedNext = 118;
      await h.poll();
      assert.equal(FS.feed.length, 1, 'no second notice');
      assert.equal(FS.feed[0].id, id); assert.equal(FS.feed[0].at, at);
      assert.ok(FS.feed[0].words.en.endsWith(` ${REST.en}`), FS.feed[0].words.en);
      assert.ok(FS.feed[0].words.ja.endsWith(REST.ja), FS.feed[0].words.ja);
      assert.equal(FS.feed[0].text, FS.feed[0].words[l]);
      assert.equal(inval, before + 1, 'the panel redrawn once for it');
      // and never again
      await h.poll(); await h.poll();
      assert.equal(inval, before + 1);
    } finally { h.restore(); delete globalThis.__wyllsDemo; }
  }
});

test('nit-1 the goal card: a province that never catches up — the warning stays as told after TAIL_WAIT_TURNS (no wrong tail)', async () => {
  setLang('en');
  const h = harness();
  try {
    let rec = goalRec({ turn: 117, captured: 1 });
    const live = { goal: () => rec };
    globalThis.__wyllsDemo = { world: async () => live, section: { get: () => null, set: () => {} } };
    const FS = world({ nowBell: 117, resolved: 117 });
    startGoalHud(h.doc, { FS, read: async () => null });
    await h.poll();
    FS.nowBell = 118; FS.provinces.get('2,0').province.resolvedNext = 116;
    rec = goalRec({ turn: 118, captured: 2 });
    await h.poll();
    const told = FS.feed[0].words.en;
    for (let t = 119; t <= 118 + TAIL_WAIT_TURNS + 1; t++) { FS.nowBell = t; rec = { ...rec, turn: t }; await h.poll(); }
    // it catches up after the wait was given up: the notice stays as told
    FS.provinces.get('2,0').province.resolvedNext = FS.nowBell;
    await h.poll();
    assert.equal(FS.feed[0].words.en, told);
  } finally { h.restore(); delete globalThis.__wyllsDemo; }
});

test('nit-1 source pins: the warning remembers its tail while the hosts settle, the poll settles it, canWords waits (goalhud.mjs, outlook.mjs)', () => {
  const s = read('../demo/src/goalhud.mjs');
  assert.match(s, /if \(FS && warns\.length && tailWaits\(can\)\) tails\.push\(/);
  assert.match(s, /if \(last\) \{ await warn\(live, last\); settleTails\(live, last\); \}/);
  assert.match(s, /!can\.ready && !can\.settling && Number\.isInteger\(can\.restTurn\)/);
  const o = read('../../permutation-server/web/frontier/hud/outlook.mjs');
  assert.match(o, /if \(w\.why === 'settling'\) \{ behind = true; continue; \}/);
  assert.match(o, /settling: behind && !ready/);
});

// ================================================================== nit-2: the "Looking ahead" order

test('nit-2 "Looking ahead": a player with hosts reads its next host first, then the science; a player with none, the science first (EN + JA)', async () => {
  const { waitModel, renderWaitPanel } = await import('../../permutation-server/web/frontier/hud/waitpanel.mjs');
  const { outlookDigest } = await import('../demo/src/goalhud.mjs');
  const SCI = { rules: { need: 3, cost: 60 }, start: 40, known: [1, 1, 0, 0, 0, 0], village: 34, perHour: 11,
    techs: [{ id: 0, key: 'agriculture', cost: 60, pledged: 60, known: true, first: null, knownBy: [0] }, { id: 1, key: 'masonry', cost: 48, pledged: 0, known: false, first: null, knownBy: [1] }, { id: 2, key: 'bronze', cost: 60, pledged: 10, known: false, first: null, knownBy: [] }] };
  const digest = outlookDigest({ ...goalRec(), science: SCI });
  for (const l of ['en', 'ja']) {
    setLang(l);
    const withHosts = { ...world({ nowBell: 117 }), demoOutlook: digest };
    assert.deepEqual(waitModel(withHosts).outlook.map(x => x.kind), ['troops', 'science', 'idle'], 'a castle player: its next host leads');
    const html = String(renderWaitPanel(withHosts, waitModel(withHosts), { open: true })).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
    assert.deepEqual([...html.matchAll(/data-wait-outlook="(\w+)"/g)].map(m => m[1]), ['troops', 'science', 'idle'], 'drawn in that order');
    assert.match(html, l === 'en' ? /data-wait-outlook="troops">Next 200 Spearmen/ : /data-wait-outlook="troops">次の 槍兵 200/);
    const none = { ...world({ entries: [], nowBell: 117 }), demoOutlook: digest };
    assert.deepEqual(waitModel(none).outlook.map(x => x.kind), ['science', 'troops', 'idle'], 'no host: the science leads');
  }
});
