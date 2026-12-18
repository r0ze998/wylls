// test-gaps-53: breaks of #513 (fix-lp62: the council race line's counter-vote clause) and #489 (fix-loop60: JA co-winners
// joined with 「と」 everywhere, "marker lost at turn N") that left the suites green.
//   K1  the clause is only told ("can", owner Q-LP62-1 (b); (c) "count them in" was not chosen): the council path with a
//       counter is the same path as without it — share, ranking turn, votes — plus `against`; a record whose counter has no
//       rival, or whose rival is the countered nation itself, gives no clause
//   K2  "marker lost at turn N": N is the turn of the lost line itself — not the card's turn, not the record's last line;
//       a lost line without a turn gives no `bell` at all
//   K3  JA co-winners are 「AとB」 in the chronicle's end line on every path, in the tech row's 世界初 and in the frozen
//       card's own "the game is over" line; EN keeps "A + B" in all three
//   K4  the sticky header + race line: measured up to the next whole pixel; a control inside the race line is in sight already
//   K5  the page writes the two heights the CSS sticks by (--dg-hh, --dg-stuck) on every frame, in px
//   K6  the result screen of a castle win by two nations names them 「AとB」 / "A + B"
// Keyless: pure functions over hand-made records; K5/K6 on a stand-in document (no browser).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as G from '../screens/demogoal.mjs';
import * as H from '../demo/src/goalhud.mjs';
// (lazy-pathfx: the goal card waits for the path effects' chunk before its first record; loaded here first, so a
//  hand-called poll finds it in the module cache — in the page it is fetched beside the card's start)
import '../demo/src/pathfx-lazy.mjs';

const { TEXT } = H;
beforeEach(() => setLang('en'));
afterEach(() => setLang('en'));

/** A card record of a world with only the council (fix-lp62's own shape), `counter` as the world puts it. */
const rec = ({ counter = null, leaning = { 1: 0, 3: 0, 4: 0, 5: 1, 2: 1 }, streak = null, turn = 110, next = 123 } = {}) => ({
  turn, posted: 43, player: 0, leader: 2, need: 0, castles: [], progress: [], paths: ['diplomacy'], result: null,
  diplomacy: { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50, maxSpend: 2, favourPerVote: 20 }, start: 43, nextSession: next, streak, leaning, sessions: [{ bell: 93 }], favour: [0, 0, 40, 0, 0, 0], counter },
});
const dip = (g, n) => H.pathsOf(g, n).find(p => p.path === 'diplomacy');

test('K1 the counter-votes are told, never counted in: the council path is the same with and without them', () => {
  // the player has the votes (3 of 3 needed), not chosen yet
  const plain = dip(rec(), 0), told = dip(rec({ counter: { by: 2, against: 0, k: 2 } }), 0);
  assert.deepEqual(told.against, { by: 2, k: 2 });
  const { against, ...rest } = told;
  assert.deepEqual(rest, plain, 'share, votes, turns: unchanged by the clause');
  assert.equal(plain.frac, 0.25, 'the votes held now count for half a council');
  // chosen once and holding the votes: one council from the win — still so with the clause (the ranking\'s `due`)
  const once = { nation: 0, count: 1 };
  const due = dip(rec({ streak: once }), 0), dueTold = dip(rec({ streak: once, counter: { by: 2, against: 0, k: 2 } }), 0);
  assert.equal(due.k, 1);
  assert.equal(due.due, 13, 'due at the next council (turn 123, now 110)');
  assert.equal(dueTold.due, 13);
  assert.equal(dueTold.frac, due.frac);
  assert.deepEqual(dueTold.against, { by: 2, k: 2 });
  // the words keep the council's turn after the clause (the player's half: with its countdown), EN + JA
  assert.equal(H.raceWords(told, TEXT.en, true), 'council 0/2, 3 votes (3 needed; Cinder can vote 2 against), next council turn 123 (in 13 turns)');
  assert.equal(H.raceWords(told, TEXT.en, false), 'council 0/2, 3 votes (3 needed; Cinder can vote 2 against), next council turn 123');
  setLang('ja');
  assert.equal(H.raceWords(told, TEXT.ja, true), '世界会議 0/2・票 3（3票で選ばれる・シンダーが反対票を2つ入れられます）・次の会議 ターン 123（あと13ターン）');
});

test('K1 no clause from a counter without a rival, or by the countered nation itself (the world never writes either)', () => {
  // Cinder (the rival) with three votes for it, and a counter naming Cinder against Cinder
  const self = rec({ counter: { by: 2, against: 2, k: 2 }, leaning: { 0: 2, 1: 2, 3: 2 } });
  assert.equal(dip(self, 2).votes, 3);
  assert.equal(dip(self, 2).against, undefined);
  assert.doesNotMatch(H.raceWords(dip(self, 2), TEXT.en), /against/);
  // no `by`: nobody to name
  for (const by of [undefined, null, '2']) {
    const g = rec({ counter: { by, against: 0, k: 2 } });
    assert.equal(dip(g, 0).against, undefined, `by ${by}`);
    assert.doesNotMatch(H.raceLine(H.raceModel(g), TEXT.en), /can vote|undefined|null/);
  }
});

const X = (recent, holder = 3) => ({ rules: { holdBells: 65, minTroops: 300 }, start: 40, marker: { p: 9, q: 2, tile: 11 }, holder, since: 101, held: 9, recent });

test('K2 the lost marker\'s turn is the lost line\'s own: not the card\'s turn, not the record\'s last line', () => {
  // lost at 101; Dunmar planted at 101, lost it to Ember at 108 — the record\'s last lines are theirs; the card is at turn 110
  const g = { player: 0, turn: 110, diplomacy: null, exploration: X([{ bell: 55, kind: 'planted', nation: 0 }, { bell: 101, kind: 'lost', nation: 0, by: 3, held: 46 }, { bell: 101, kind: 'planted', nation: 3 },
    { bell: 108, kind: 'lost', nation: 3, by: 4, held: 7 }, { bell: 108, kind: 'planted', nation: 4 }], 4) };
  const lost = H.lostOwnPath(g);
  assert.deepEqual(lost, { path: 'exploration', held: 46, hold: 65, bell: 101 });
  assert.equal(TEXT.en.raceLost(lost), 'You: marker lost at turn 101 (held 46/65)');
  // a lost line the record gives no turn for: no `bell` key at all, and the words of #476
  const old = H.lostOwnPath({ player: 0, turn: 110, diplomacy: null, exploration: X([{ kind: 'planted', nation: 0 }, { kind: 'lost', nation: 0, by: 3, held: 46 }]) });
  assert.deepEqual(old, { path: 'exploration', held: 46, hold: 65 });
  assert.equal(Object.hasOwn(old, 'bell'), false);
  assert.equal(TEXT.en.raceLost(old), 'You: marker lost (held 46/65)');
  assert.equal(TEXT.ja.raceLost(old), 'あなた：未踏の印を失いました（46/65 まで守りました）');
});

const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
const ended = paths => ({ turn: 160, posted: 43, player: 0, leader: 2, need: 3, castles, progress: G.progressOf({ castles, bell: 160, postedBell: 43, rules: G.DEMO_GOAL }), rules: G.DEMO_GOAL, nextWave: null, waveTroops: 0, late: false, turnSecs: 12,
  result: { bell: 151, state: 'lost', nations: [...new Set(paths.flatMap(p => p.nations))], paths } });

test('K3 JA: two winners on one path are 「AとB」 in the chronicle\'s end line — every path; EN keeps "A + B"', () => {
  const end = (path, nations) => H.goalEvents({ ...ended([{ path, nations }]), science: { rules: { need: 3 } }, exploration: { rules: { holdBells: 65 } }, diplomacy: { rules: { needStreak: 2 } } }).at(-1).words;
  const hold = G.DEMO_GOAL.holdBells;
  assert.deepEqual(end('science', [1, 4]), { ja: 'ボレアリスとエンバーの勝利：技術を3つ、世界で最初に覚えました。ゲームは終わりました。', en: 'Borealis + Ember won: they learned 3 techs first. The game is over.' });
  assert.deepEqual(end('economy', [2, 5]), { ja: 'シンダーとフィヨルダルの勝利：大建造物を世界で最初に完成させました。ゲームは終わりました。', en: 'Cinder + Fjordal won: they completed their great works first. The game is over.' });
  assert.deepEqual(end('exploration', [3, 4]), { ja: 'ダンマールとエンバーの勝利：未踏の印を世界で最初に65ターン守り切りました。ゲームは終わりました。', en: 'Dunmar + Ember won: they held the unexplored marker for 65 turns first. The game is over.' });
  assert.deepEqual(end('diplomacy', [1, 2]), { ja: 'ボレアリスとシンダーの勝利：世界会議に2回続けて選ばれました。ゲームは終わりました。', en: 'Borealis + Cinder won: the world council chose them at 2 councils in a row. The game is over.' });
  assert.deepEqual(end('territory', [3, 5]), { ja: `ダンマールとフィヨルダルの勝利：ほかの国の旗の城を3つ、それぞれ${hold}ターン守り切りました。ゲームは終わりました。`, en: `Dunmar + Fjordal won: they held 3 rival flag castles for ${hold} turns each. The game is over.` });
});

test('K3 JA: 世界初 of a tech two nations learned on one turn says 「AとB」; EN "A + B"; the frozen card has no end line of its own (game-over-trim)', () => {
  const sm = { techs: [{ id: 0, key: 'agriculture', known: false, pledged: 10, cost: 100, left: 90, first: { nations: [1, 4] }, knownBy: null }], village: 0, frozen: false, started: true };
  const m = H.cardModel(ended([{ path: 'territory', nations: [1, 4] }]));
  setLang('ja');
  assert.ok(H.scienceRows(sm, TEXT.ja).includes('<span class="dg-sub">世界初：ボレアリスとエンバー</span>'));
  const ja = H.cardHtml(m, TEXT.ja);
  // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: no "ゲームは終わりました：…の勝ちです。…" line on the card; the
  //  chronicle's end line, pinned above, still names both with 「と」)
  assert.doesNotMatch(ja, /data-dg-ended=|ゲームは終わりました/, 'no end line on the card');
  assert.doesNotMatch(ja, /ボレアリス \+ エンバー/);
  setLang('en');
  assert.ok(H.scienceRows(sm, TEXT.en).includes('<span class="dg-sub">world first: Borealis + Ember</span>'));
  assert.doesNotMatch(H.cardHtml(m, TEXT.en), /data-dg-ended=|The game is over/);
});

// ------------------------------------------------------------------ the sticky part (fix-loop60 BREAK-1), without a browser
test('K4 the sticky part is measured up to the next whole pixel; a control of the race line itself is never scrolled to', () => {
  const box = h => ({ getBoundingClientRect: () => ({ height: h }) });
  const card = { scrollTop: 300, clientTop: 1, clientHeight: 222, getBoundingClientRect: () => ({ top: 112, bottom: 336 }), contains: () => true,
    querySelector: sel => (sel === ':scope > header' ? box(68.4) : sel === ':scope > .dg-race' ? box(40.3) : null) };
  assert.deepEqual(H.stuckOf(card), { hh: 69, stuck: 109 }, 'a fraction of a pixel of the race line under the body would show through');
  // a button inside the race line (not the header): it is always in sight — the card keeps its scroll
  const inRace = { closest: sel => (sel.includes('#demo-goal > .dg-race') ? {} : null), getBoundingClientRect: () => ({ top: 185, bottom: 205 }) };
  assert.equal(H.revealInGoal(card, inRace), 0);
  assert.equal(card.scrollTop, 300);
  // a row of the body behind the sticky part does move the card (the same box, no `closest` match)
  const row = { closest: () => null, getBoundingClientRect: () => ({ top: 185 - (card.scrollTop - 300), bottom: 205 - (card.scrollTop - 300) }) };
  assert.equal(H.revealInGoal(card, row), 185 - 8 - (113 + 109));
});

// A stand-in page for startGoalHud (test-gaps-30's harness; here every frame of the redraw loop is run by hand and the
// elements keep their CSS variables).
const PCASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
const pageWorld = () => ({
  mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } },
  season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [], land: { stage: 'final' },
  provinces: new Map(), nowBell: 117, chain: { now: () => 1000 }, ui: { dismissed: [] }, ownLand: { player: { tiles: 0 } }, demoOutlook: null, feed: [],
});
const pageRec = (result = null, turn = 117) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles: PCASTLES.map(c => ({ ...c, since: 0 })), progress: [{ nation: 3, captured: 1, capturedLong: 1, reachAt: null, castles: [] }],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result, science: null, favours: ['castles', 'castles', 'castles', 'castles', 'castles', 'castles'],
});
function page(lang) {
  setLang(lang);
  const polls = [], frames = [], real = { si: globalThis.setInterval, raf: globalThis.requestAnimationFrame, gcs: globalThis.getComputedStyle, mm: globalThis.matchMedia, MO: globalThis.MutationObserver, demo: globalThis.__wyllsDemo };
  globalThis.setInterval = (f, ms) => { polls.push({ f, ms }); return polls.length; };
  globalThis.requestAnimationFrame = f => { frames.push(f); return frames.length; };
  globalThis.getComputedStyle = () => ({ visibility: 'visible', opacity: '1', top: '112px', zIndex: '21' });
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.MutationObserver = undefined;   // (redraw.mjs: no observer → the loop runs every frame)
  const byId = new Map();
  const make = tag => {
    const classes = new Set(), attrs = new Map(), vars = new Map();
    let id = '';
    const el = {
      nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, hidden: false, children: [], isConnected: true, innerHTML: '', textContent: '', offsetWidth: 90, offsetHeight: 30, scrollHeight: 100, parts: {},
      style: { setProperty: (k, v) => vars.set(k, String(v)), getPropertyValue: k => vars.get(k) ?? '', removeProperty: k => vars.delete(k) }, vars,
      get id() { return id; }, set id(v) { id = v; byId.set(v, el); },
      classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c), toggle: (c, on) => { const w = on === undefined ? !classes.has(c) : !!on; if (w) classes.add(c); else classes.delete(c); return w; } },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: k => attrs.get(k) ?? null, removeAttribute: k => attrs.delete(k),
      appendChild: c => { el.children.push(c); return c; }, remove: () => {}, contains: () => false, addEventListener: () => {},
      getClientRects: () => [1], getBoundingClientRect: () => ({ top: 0, bottom: 10, left: 0, right: 10, width: 10, height: 10 }),
      closest: () => null, querySelector: sel => el.parts[sel] ?? null, querySelectorAll: () => [],
    };
    return el;
  };
  const doc = { visibilityState: 'visible', createElement: make, getElementById: k => byId.get(k) ?? null, querySelectorAll: () => [], querySelector: () => null, elementFromPoint: () => null, elementsFromPoint: () => [], addEventListener: () => {} };
  doc.documentElement = make('html'); doc.head = make('head'); doc.body = make('body');
  let rec = pageRec();
  globalThis.__wyllsDemo = { world: async () => ({ goal: () => rec }), section: { get: () => null, set: () => {} } };
  H.startGoalHud(doc, { FS: pageWorld(), invalidate: () => {}, read: async () => null });
  return {
    doc, set: r => { rec = r; }, poll: async () => { for (const p of polls) await p.f(); },
    /** One frame of the page: every callback asked for so far. */
    frame() { const fs = frames.splice(0); assert.ok(fs.length >= 1, 'the redraw loop asked for a frame'); fs.forEach(f => f(0)); },
    done() { globalThis.setInterval = real.si; globalThis.requestAnimationFrame = real.raf; globalThis.getComputedStyle = real.gcs; globalThis.matchMedia = real.mm; globalThis.MutationObserver = real.MO; if (real.demo === undefined) delete globalThis.__wyllsDemo; else globalThis.__wyllsDemo = real.demo; },
  };
}

test('K5 the page keeps the card\'s two sticky heights current: --dg-hh = the header, --dg-stuck = header + race line, in px, each frame', async () => {
  const p = page('en');
  try {
    await p.poll();
    const card = p.doc.getElementById('demo-goal');
    assert.ok(card, 'the goal card is on the page');
    const sizes = { h: 68.4, r: 40.3 };
    card.parts[':scope > header'] = { getBoundingClientRect: () => ({ height: sizes.h }) };
    card.parts[':scope > .dg-race'] = { getBoundingClientRect: () => ({ height: sizes.r }) };
    p.frame();
    assert.equal(card.style.getPropertyValue('--dg-hh'), '69px', 'where the race line sticks: under the header');
    assert.equal(card.style.getPropertyValue('--dg-stuck'), '109px', 'what the focus scrolls clear of: header + race line');
    // the race line wraps to a second line (a rival joins it): the next frame follows; the header's height stays
    sizes.r = 57;
    p.frame();
    assert.equal(card.style.getPropertyValue('--dg-hh'), '69px');
    assert.equal(card.style.getPropertyValue('--dg-stuck'), '126px');
  } finally { p.done(); }
});

test('K6 the result screen of a castle win by two nations names them 「AとB」 (JA) / "A + B" (EN)', async () => {
  for (const [lang, who] of [['ja', 'ボレアリスとエンバー'], ['en', 'Borealis + Ember']]) {
    const p = page(lang);
    try {
      await p.poll();
      assert.equal(p.doc.getElementById('demo-result'), null, 'no result yet');
      // (a result without `paths` is the castles\': the screen\'s own sentence names the winners)
      p.set(pageRec({ state: 'lost', bell: 119, nations: [1, 4] }, 120));
      await p.poll();
      const box = p.doc.getElementById('demo-result');
      assert.ok(box, 'the result screen is up');
      assert.equal(box.dataset.result, 'lost');
      assert.ok(box.innerHTML.includes(TEXT[lang].lostText(who, 3, 20)), `${lang}: ${box.innerHTML.replace(/<svg.*?<\/svg>/g, '').slice(0, 300)}`);
    } finally { p.done(); }
  }
});
