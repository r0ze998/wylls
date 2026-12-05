// test-gaps-47: deliberate breaks (mutations) of the code merged 2026-12-04 evening — #476 recs-race, #475 recs-a11y,
// #474 recs-rules — that every existing key-free test let through (reports/test-gaps-47.md has the table). Each test
// below names the break ids it catches. Key-free: pure functions over hand-made records and small fake documents (no
// browser, no socket, no port, nothing signed). Text is asserted only where no open PR changes it (#489 fix-loop60
// rewrites the dipNobody notice and the marker's raceLost words, #480 adds a territory "one more" rival: neither is
// asserted here).
import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));

const RULES = { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50, maxSpend: 2, favourPerVote: 20, minOpinion: 0, maxOnRoad: 2, capacity: 50 };
/** A council record at t126: the player (Aster, 0) votes for Cinder (2). */
const dip = (leaning, over = {}) => ({ rules: RULES, start: 43, streak: null, leaning, nextSession: 153, favour: [0, 0, 0, 0, 0, 0], pledge: { vote: leaning[0] ?? null, buy: 0, counter: {} }, ...over });

// ---------- #476 Q-LP50-2 (a) voteDecides ----------

test('R1: a nation\'s vote for itself is not counted — 2 others + Cinder\'s own vote is not 3 votes, so the player decides nothing', () => {
  // Cinder (2) leans to itself; the player (0) and Dunmar (3) lean to Cinder: base votes 2 < 3 needed, with or without the player
  assert.equal(H.voteDecides(dip({ 0: 2, 1: null, 2: 2, 3: 2, 4: null, 5: null }), 0, 126), null);
  // (the same with Ember (4) as a third real voter: decisive)
  assert.deepEqual(H.voteDecides(dip({ 0: 2, 1: null, 2: 2, 3: 2, 4: 2, 5: null }), 0, 126), { nation: 2, votes: 3, wins: null });
});

test('R2: a tie for the most votes chooses nobody — the player\'s vote in a 2–2 tie (needVotes 2) does not decide', () => {
  // (six nations and no vote for oneself leave no 3–3 tie: needVotes 2, Cinder (2) by the player and Dunmar, Fjordal (5) by
  //  Borealis and Cinder)
  const r = { ...RULES, needVotes: 2 };
  const d = dip({ 0: 2, 1: 5, 2: 5, 3: 2, 4: null, 5: null }, { rules: r });
  assert.equal(H.voteDecides(d, 0, 126), null, 'Cinder 2 – Fjordal 2: nobody is chosen with the player\'s vote either');
  // control: Fjordal one vote short → the player's vote decides
  assert.deepEqual(H.voteDecides(dip({ 0: 2, 1: 5, 2: null, 3: 2, 4: null, 5: null }, { rules: r }), 0, 126), { nation: 2, votes: 2, wins: null });
});

test('R5/R6/R8: "Chosen again at turn N, X wins" only for a nation one council from its streak, at a council still to come; nothing once a path is reached', () => {
  const lean = { 0: 2, 1: null, 2: null, 3: 2, 4: 2, 5: null };
  // R5: needStreak 3 and Cinder chosen once — chosen again it is at 2/3, not a win
  assert.deepEqual(H.voteDecides(dip(lean, { rules: { ...RULES, needStreak: 3 }, streak: { nation: 2, count: 1 } }), 0, 126), { nation: 2, votes: 3, wins: null });
  // R8: the council of the record's nextSession is already behind the look (being counted): no "chosen again at turn 120"
  assert.deepEqual(H.voteDecides(dip(lean, { streak: { nation: 2, count: 1 }, nextSession: 120 }), 0, 126), { nation: 2, votes: 3, wins: null });
  assert.deepEqual(H.voteDecides(dip(lean, { streak: { nation: 2, count: 1 } }), 0, 126), { nation: 2, votes: 3, wins: 153 }, 'control');
  // R6: the council path already reached (the record's reach) — the vote decides nothing any more
  assert.equal(H.voteDecides(dip(lean, { streak: { nation: 2, count: 1 }, reach: { bell: 123, nation: 2 } }), 0, 126), null);
});

// ---------- #476 Q-LP49-1 (a) councilCountLine / notices ----------

test('C2/C3/C6: a council that chose the player — "your nation chosen (k/need)", the player not among the others, no "·" part when the others had no vote', () => {
  setLang('en');
  const line = (total, chosen = 0) => H.councilCountLine({ bell: 120, total, spend: {}, chosen, streak: 1 }, 0, RULES, H.TEXT.en);
  assert.equal(line([3, 0, 1, 0, 0, 0]), 'Turn 120 council: you 3 votes · Cinder 1 → your nation chosen (1/2)');
  assert.equal(line([3, 0, 0, 0, 0, 0]), 'Turn 120 council: you 3 votes → your nation chosen (1/2)');
  setLang('ja');
  assert.match(H.councilCountLine({ bell: 120, total: [3, 0, 0, 0, 0, 0], spend: {}, chosen: 0, streak: 1 }, 0, RULES, H.TEXT.ja), /^ターン 120 の会議：あなた 3票 → /);
});

const DG = { player: 0, turn: 125, need: 3, posted: 0, result: null, castles: [], progress: [], rules: { holdBells: 20 } };
const atS = sessions => ({ ...DG, diplomacy: { rules: RULES, start: 43, streak: null, leaning: {}, nextSession: 150, sessions } });
const S = (bell, chosen, streak, total) => ({ bell, chosen, streak, total, spend: {} });

test('E1/E2: "Your council streak ended" only when the council before chose the player and this one does not', () => {
  const me1 = S(90, 0, 1, [3, 0, 0, 0, 0, 0]);
  // chosen again: the success notice only (E2)
  assert.deepEqual(H.goalAlerts(atS([me1]), atS([me1, S(120, 0, 2, [3, 0, 0, 0, 0, 0])])).map(x => x.kind), ['dipChosen']);
  // a rival chosen before, nobody now: no streak of the player's to end (E1)
  const riv = S(90, 4, 1, [0, 0, 0, 0, 3, 0]);
  assert.deepEqual(H.goalAlerts(atS([riv]), atS([riv, S(120, null, 0, [1, 0, 0, 0, 1, 0])])).map(x => x.kind), ['dipNobody']);
});

// ---------- #475 recs-a11y ----------

test('F1/F2: the turn strip is parted for a reader too — "This turn: Turn 12. x. y." (each row ends with a hidden ". ")', () => {
  return import('../../permutation-server/web/frontier/hud/feed.mjs').then(feed => {
    setLang('en');
    const strip = String(feed.renderTurnStrip({ turn: 12, items: [{ id: 'a', kind: 'arrival', p: 1, q: 0, text: 'x' }, { id: 'b', kind: 'arrival', p: 1, q: 0, text: 'y' }] }));
    const reader = strip.replace(/<button[\s\S]*?<\/button>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    assert.equal(reader, 'This turn: Turn 12. x. y.');
  });
});

test('RC1/RC2: the result screen closed — no focus to a disabled or hidden result button, nor into a hidden card', () => {
  const doc = { activeElement: null };
  const again = { disabled: false, hidden: false, focus() { doc.activeElement = this; }, getBoundingClientRect: () => ({ top: 10, bottom: 30 }) };
  const card = { hidden: false, ownerDocument: doc, querySelector: sel => (sel === 'header .dg-again[data-demo-reset]' ? again : null), contains: () => true,
    getBoundingClientRect: () => ({ top: 0, bottom: 400 }), clientTop: 0, clientHeight: 400, scrollTop: 0 };
  assert.equal(H.resultClosedFocus(card, doc), true, 'control: the shown button takes the focus');
  doc.activeElement = null;
  again.disabled = true;
  assert.equal(H.resultClosedFocus(card, doc), false); assert.equal(doc.activeElement, null, 'RC1: not a disabled button');
  again.disabled = false; again.hidden = true;
  assert.equal(H.resultClosedFocus(card, doc), false); assert.equal(doc.activeElement, null, 'RC1: not a hidden button');
  again.hidden = false; card.hidden = true;
  assert.equal(H.resultClosedFocus(card, doc), false); assert.equal(doc.activeElement, null, 'RC2: not into a hidden card');
});

/** A small page for skiplinks.mjs: body/head, getElementById, createElement (a nav whose innerHTML makes its two links),
 *  a goal card and the dock's tabs whose presence the test switches. */
function skipPage() {
  const doc = { activeElement: null, ids: new Map(), tabs: [] };
  const node = (tag, o = {}) => {
    const attrs = new Map(), kids = [], on = {};
    const e = { tagName: tag.toUpperCase(), hidden: false, dataset: {}, textContent: '', id: '', kids,
      getAttribute: k => (attrs.has(k) ? attrs.get(k) : null), setAttribute: (k, v) => attrs.set(k, String(v)),
      closest: () => null, getClientRects: () => [1], focus() { doc.activeElement = e; },
      addEventListener: (k, f) => { on[k] = f; }, fire: (k, ev) => on[k]?.(ev),
      appendChild: c => { kids.push(c); if (c.id) doc.ids.set(c.id, c); return c; },
      prepend: c => { kids.unshift(c); if (c.id) doc.ids.set(c.id, c); },
      querySelectorAll: sel => (sel === '[data-skip]' ? kids.filter(k => k.dataset.skip) : []), ...o };
    Object.defineProperty(e, 'innerHTML', { set(h) { for (const m of h.matchAll(/data-skip="(\w+)"/g)) { const a = node('a'); a.dataset.skip = m[1]; a.hidden = /hidden/.test(h); a.closest = sel => (sel === '[data-skip]' ? a : null); kids.push(a); } } });
    return e;
  };
  doc.head = node('head'); doc.body = node('body');
  doc.createElement = tag => node(tag);
  doc.getElementById = id => doc.ids.get(id) ?? null;
  doc.querySelectorAll = sel => (sel === '#tabs [data-act="tab"]' ? doc.tabs : []);
  doc.node = node;
  return doc;
}

test('SK4/SK5/SK6/SK8: startSkipLinks — once only, a named landmark in the page\'s language, links shown while their place is there (never hidden under the focus), Enter does not follow the href', async () => {
  const { startSkipLinks } = await import('../demo/src/skiplinks.mjs');
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    setLang('en');
    const doc = skipPage();
    startSkipLinks(doc);
    startSkipLinks(doc);
    const navs = doc.body.kids.filter(k => k.id === 'demo-skip');
    assert.equal(navs.length, 1, 'SK5: a second start adds no second nav');
    const nav = navs[0], [goal, tabs] = nav.kids;
    assert.equal(nav.getAttribute('aria-label'), 'Skip links', 'SK8: the landmark is named');
    assert.deepEqual([goal.textContent, goal.hidden, tabs.textContent, tabs.hidden], ['Skip to the goal card', true, 'Skip to the village tabs', true], 'before joining both hidden');
    // joined: the card and the Village tab are there → shown at the next check
    const card = doc.node('section', { id: 'demo-goal' }); doc.ids.set('demo-goal', card);
    const village = doc.node('button'); village.dataset = { act: 'tab', tab: 'holding' }; doc.tabs = [village];
    mock.timers.tick(1000);
    assert.deepEqual([goal.hidden, tabs.hidden], [false, false]);
    // the card goes away while its link holds the focus: the link stays (SK4); the other one hides
    doc.activeElement = goal; doc.ids.delete('demo-goal'); doc.tabs = [];
    mock.timers.tick(1000);
    assert.equal(goal.hidden, false, 'SK4: the focused link is not hidden under the focus');
    assert.equal(tabs.hidden, true);
    // the language follows
    setLang('ja');
    mock.timers.tick(1000);
    assert.equal(nav.getAttribute('aria-label'), 'スキップリンク');
    assert.equal(tabs.textContent, '村のタブへ移る');
    // Enter (a click) moves the focus itself and stops the href's jump (SK6)
    doc.ids.set('demo-goal', card); doc.activeElement = goal;
    let stopped = false;
    nav.fire('click', { target: goal, preventDefault: () => { stopped = true; } });
    assert.equal(stopped, true, 'SK6: the link\'s own jump is stopped');
    assert.equal(doc.activeElement, card);
  } finally { mock.timers.reset(); }
});

test('SK1/SK2/SK3: skipTarget — a Village tab hidden by an ancestor (or not laid out) is no target; the card keeps a tabindex it already has', async () => {
  const { skipTarget, skipTo } = await import('../demo/src/skiplinks.mjs');
  const doc = skipPage();
  const village = doc.node('button'); village.dataset = { act: 'tab', tab: 'holding' };
  doc.tabs = [village];
  assert.equal(skipTarget(doc, 'tabs'), village);
  village.closest = sel => (sel === '[hidden], [inert]' ? {} : null);           // inside a hidden / inert dock
  assert.equal(skipTarget(doc, 'tabs'), null, 'SK1/SK2: a tab in a hidden or inert dock');
  village.closest = () => null; village.getClientRects = () => [];               // display: none
  assert.equal(skipTarget(doc, 'tabs'), null, 'SK1: a tab with no box');
  const card = doc.node('section'); doc.ids.set('demo-goal', card);
  card.closest = sel => (sel === '[hidden], [inert]' ? {} : null);
  assert.equal(skipTarget(doc, 'goal'), null, 'SK2: a card under an inert ancestor');
  card.closest = () => null;
  card.setAttribute('tabindex', '0');
  assert.equal(skipTo(doc, 'goal'), true);
  assert.equal(card.getAttribute('tabindex'), '0', 'SK3: a tabindex the card has is kept');
});

test('K3/K4/K5: the drawer\'s opener — a lookalike inside the drawer is not counted, a non-control is found again only as itself, an opener now inside the drawer is not used', async () => {
  const { nameOpener, findOpener } = await import('../../permutation-server/web/frontier/hud/kbfocus.mjs');
  const doc = { activeElement: null, all: [] };
  const el = (tagName, dataset = {}, parent = null, control = true) => {
    const e = { tagName, dataset, parent, isConnected: true, disabled: false, id: '', getAttribute: () => null, closest: () => null, getClientRects: () => [1],
      matches: () => control, contains(x) { for (let y = x; y; y = y.parent) if (y === e) return true; return false; }, focus() { doc.activeElement = e; } };
    doc.all.push(e); return e;
  };
  doc.body = el('BODY'); doc.querySelectorAll = tag => doc.all.filter(x => x.isConnected && x.tagName === tag);
  const panel = el('SECTION');
  // K4: the dock's tab redrawn; the drawer holds a button doing the same → the one outside is still found
  const tab = el('BUTTON', { act: 'tab', tab: 'territory' });
  doc.activeElement = tab;
  const n = nameOpener(panel, null, doc);
  tab.isConnected = false;
  const inside = el('BUTTON', { act: 'tab', tab: 'territory' }, panel), again = el('BUTTON', { act: 'tab', tab: 'territory' });
  assert.equal(findOpener(n, panel, doc), again, 'K4: the lookalike inside the drawer is not a second answer');
  inside.isConnected = false;
  // K5: a focused non-control (no CONTROL match) has no key: once it is gone, nothing "like" it is taken
  const div = el('DIV', { x: '1' }, null, false);
  doc.activeElement = div;
  const nd = nameOpener(panel, null, doc);
  assert.equal(nd.key, null, 'K5: no key for a non-control');
  div.isConnected = false;
  el('DIV', { x: '1' }, null, false);
  assert.equal(findOpener(nd, panel, doc), null);
  // K3: the opener node moved into the drawer → not given the focus back
  const b = el('BUTTON', { act: 'open-x' });
  doc.activeElement = b;
  const nb = nameOpener(panel, null, doc);
  b.parent = panel;
  assert.equal(findOpener(nb, panel, doc), null, 'K3: an opener now inside the drawer');
});

// ---------- #476 Q-LP50-1 (a) raceModel: the estimate named on a tie, co-winners named together ----------

// (fix-490) The science discount is 0 here: then one rival's learns do not change another's costs, and both the current
// pace estimate and #435's (fix-race-sci) replay give each rival an exact count. Where the two models count differently
// (T3/T4: 14/13 vs 12/11 turns), the counts are read from the record, never fixed: what is checked is the race rule.
const SCI_RULES = { need: 3, cost: 60, discountBpsPerNation: 0, discountMaxNations: 0 };
const techs = () => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] }));
const none = () => [null, null, null, null];
/** Aster (0) the player, not researching; Borealis (1) and Ember (4) with their own learn bells; Dunmar's (3) castles. */
const race = ({ turn = 116, b, e, castlesAt = null }) => {
  const at = [none(), b, none(), none(), e, none()];
  return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 43, player: 0,
    castles: [], progress: castlesAt === null ? [] : [{ nation: 3, captured: 3, capturedLong: 2, reachAt: castlesAt }], leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
    science: { rules: SCI_RULES, start: 43, at, known: at.map(a => a.filter(Number.isInteger).length), village: 0, perHour: 5, techs: techs() },
    paths: ['territory', 'science'], favours: ['diplomacy', 'science', 'diplomacy', 'territory', 'science', 'territory'] };
};
const pathOf = (g, n, path) => H.pathsOf(g, n, g.turn).find(p => p.path === path);
const sciLeftOf = (g, n) => pathOf(g, n, 'science').left;
/** Borealis 2/3 and Ember 2/3, Ember exactly one turn sooner (the fixture's guard). */
const ONE_APART = { b: [74, 101, null, null], e: [73, 100, null, null] };
const oneApart = (g) => {
  const [lb, le] = [sciLeftOf(g, 1), sciLeftOf(g, 4)];
  assert.ok(Number.isInteger(lb) && Number.isInteger(le), `fixture: both counted (${lb}, ${le})`);
  assert.equal(le, lb - 1, 'fixture: Ember one turn sooner');
  return le;
};

test('T3: two science estimates within the tie of a nearer castle reach — the SOONER estimate is named', () => {
  const le = oneApart(race(ONE_APART));
  // Dunmar's castles reach one turn before Ember's estimate (a fixed turn, nearer than both; both estimates within RACE_TIE)
  const g = race({ ...ONE_APART, castlesAt: 116 + le - 1 });
  assert.equal(pathOf(g, 3, 'territory').left, le - 1, 'fixture: castles nearer');
  assert.ok(H.RACE_TIE >= 2, 'fixture: both estimates (one and two turns after the castles) within the tie');
  assert.deepEqual([sciLeftOf(g, 1), sciLeftOf(g, 4)], [le + 1, le], 'fixture: the castles change no estimate');
  const r = H.raceModel(g).rival;
  assert.deepEqual([r.nation, r.path, r.left], [4, 'science', le]);
});

test('T4: same path and same words but other turns are not "A + B" — Borealis 2/3 and Ember 2/3 one turn sooner', () => {
  const g = race(ONE_APART);
  const le = oneApart(g);
  const r = H.raceModel(g).rival;
  assert.equal(r.nation, 4);
  assert.equal(r.with, undefined, 'one more turn apart: not named together');
  setLang('en');
  assert.match(H.raceLine(H.raceModel(g), H.TEXT.en), new RegExp(`^Race: Ember \\(science 2/3\\) — about ${le} turns to win · `));
});

test('T5: same turns but other words are not "A + B" — Borealis science 2/3 and Ember 1/3, both about 35 turns', () => {
  const g = race({ b: [79, 115, null, null], e: [79, null, null, null] });
  assert.deepEqual([sciLeftOf(g, 1), sciLeftOf(g, 4)], [35, 35], 'fixture');
  const r = H.raceModel(g).rival;
  assert.equal(r.with, undefined);
  setLang('en');
  assert.doesNotMatch(H.raceLine(H.raceModel(g), H.TEXT.en), / \+ /);
});

// ---------- #474 Q-LP49-3 (a): the card's favour rule reads the record's own numbers ----------

test('A1/A2: the favour rule on the card says the record\'s attack numbers (EN + JA), not the demo defaults', () => {
  const r = { favourPerVote: 20, maxSpend: 2, lossPerOpinion: 40, castleOpinion: 8, opinionWindow: 30 };
  assert.match(H.TEXT.en.dipFavourRule(r.favourPerVote, r.maxSpend, r), /−1 for every 40 troops they lose to you and −8 for each flag castle you take from them \(over the last 30 turns\)\. Aid wins them back\.$/);
  assert.match(H.TEXT.ja.dipFavourRule(r.favourPerVote, r.maxSpend, r), /兵40ごとに好き度 −1、あなたが取った旗の城1つごとに −8（最近30ターンの分）。/);
});
