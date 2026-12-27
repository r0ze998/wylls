// fix-rwp: owner r0ze 2026-12-07 22:40 「全部おすすめで進めて」 (inbox 2026-12-07-2240-r0ze-all-recommended-wyl16-rwp.md;
// details inbox 2026-12-07-2215-rec-winpaths-questions.md, reports/rec-winpaths.md). Display only: no rule changes.
//
//   Q-RWP-1 (a)  the Defeat screen that never showed (Ember, smoke-economy --nation 4, turn 116): an Escape meant for the
//                drawer closed it at once. The screen ignores its keys and presses for RESULT_GRACE_MS, and the card
//                offers "Show the result" once it was closed
//   Q-RWP-3 (a)  a banner over the map when the world council chooses a nation (also the deciding one): councilBanners
//   Q-RWP-4 (a)  "Confirming…" says when the result comes: confirmIn (the record's judgeNext / judgeTurn)
//   Q-RWP-5 (a)  no Contribute once the player's science is 3/3 (being confirmed), on the card and in "While you wait"
//   Q-RWP-6 (a)  no 「ターン N / 新しいターン」 banner while the result screen stands (fx/stage.mjs tollBanner)
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as S from '../screens/demoscience.mjs';
import * as G from '../screens/demogoal.mjs';
import * as WP from '../screens/demowin.mjs';
import * as D from '../screens/demodiplo.mjs';
import { tollBanner } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { TEXT, cardModel, cardHtml, scienceModel, scienceRows, outlookDigest, confirmIn, councilBanners, councilBannerHtml, COUNCIL_BANNER_MS, inResultGrace, RESULT_GRACE_MS, resultKeys } from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const GH = src('../demo/src/goalhud.mjs');

// ------------------------------------------------------------------ Q-RWP-1
test('Q-RWP-1 (a) the result screen ignores Escape / Enter / Space in its first moments, then works as before', () => {
  const now = 1_000_000;
  assert.equal(inResultGrace({ dataset: { shownAt: String(now) } }, now), true, 'just written');
  assert.equal(inResultGrace({ dataset: { shownAt: String(now) } }, now + RESULT_GRACE_MS - 1), true);
  assert.equal(inResultGrace({ dataset: { shownAt: String(now) } }, now + RESULT_GRACE_MS), false, 'after the grace');
  assert.equal(inResultGrace({ dataset: {} }, now), false, 'no stamp (a fake page, an older box): no guard');
  assert.equal(inResultGrace(null, now), false);
  assert.ok(RESULT_GRACE_MS >= 800 && RESULT_GRACE_MS <= 2_000, `about a second (${RESULT_GRACE_MS})`);
  // resultKeys on a fake page: an Escape inside the grace is swallowed (prevented, "Keep looking" not pressed), later it presses it
  const listeners = {}, doc = { activeElement: null, body: null, defaultView: null };
  doc.addEventListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
  const fire = (type, ev) => { for (const fn of listeners[type] ?? []) fn(ev); };
  const look = { clicked: 0, click() { look.clicked++; }, focus() { doc.activeElement = look; } };
  const box = { dataset: { shownAt: String(Date.now()) }, querySelector: s => (s === '[data-dr="look"]' ? look : null), querySelectorAll: () => [look], contains: x => x === look };
  doc.getElementById = id => (id === 'demo-result' ? box : null);
  resultKeys(doc);
  const ev = () => { const e = { key: 'Escape', prevented: false, preventDefault() { e.prevented = true; } }; return e; };
  const e1 = ev(); fire('keydown', e1);
  assert.equal(e1.prevented, true, 'the Escape is the screen\'s (not the drawer\'s under it)');
  assert.equal(look.clicked, 0, 'but inside the grace it does not close the screen');
  box.dataset.shownAt = String(Date.now() - RESULT_GRACE_MS - 5);
  const e2 = ev(); fire('keydown', e2);
  assert.equal(look.clicked, 1, 'after the grace Escape is "Keep looking" (A11Y-6, unchanged)');
  box.dataset.shownAt = String(Date.now());
  for (const k of ['Enter', ' ']) { const e = { key: k, prevented: false, preventDefault() { e.prevented = true; } }; fire('keydown', e); assert.equal(e.prevented, true, `${JSON.stringify(k)} inside the grace: not taken`); }
  box.dataset.shownAt = String(Date.now() - RESULT_GRACE_MS - 5);
  { const e = { key: 'Enter', prevented: false, preventDefault() { e.prevented = true; } }; fire('keydown', e); assert.equal(e.prevented, false, 'Enter after the grace: the button\'s own'); }
  // the page: the stamp and the click guard are written with the screen; the card's "Show the result" opens it again
  assert.match(GH, /box\.dataset\.shownAt = String\(Date\.now\(\)\);/);
  assert.doesNotMatch(GH, /box\.addEventListener\('click'/, 'a pointer click is taken at once (Play again as the screen shows)');
  assert.match(GH, /if \(b\.dataset\.dg === 'result'\) \{ dismissed = null; pressing = 0; render\(true\); return; \}/);
  assert.match(GH, /reopen: !!m\.result && dismissed === m\.result\.bell/);
});

const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
function record({ turn = 50, result = null, science = null, extra = {} } = {}) {
  const g = { posted: 10, player: 0, turn, need: 3, rules: G.DEMO_GOAL, castles, progress: G.progressOf({ castles, bell: turn, postedBell: 10, rules: G.DEMO_GOAL }),
    nextWave: null, waveTroops: 0, late: false, leader: 2, turnSecs: 12, result, favours: WP.NATION_PATHS.map(x => x.path), ...extra };
  if (science) g.science = science;
  return g;
}

test('Q-RWP-1 (a) after "Keep looking" the card offers "Show the result" (EN + JA); not before the result, not while the screen stands', () => {
  const lost = { state: 'lost', bell: 99, nations: [2], paths: [{ path: 'territory', nations: [2] }] };
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = TEXT[l];
    const closed = cardHtml(cardModel(record({ turn: 101, result: lost })), t, { reopen: true });
    // (fix-lp77, LP77-1: the line under the header — the race line's place, which every layout keeps in sight; its own class .dg-reopen —,
    //  not in the body under the "game is over" line: on EN 667x375 that was below the card's window, under the bottom sheet)
    assert.ok(closed.includes(`</header><p class="dg-reopen"><button type="button" data-dg="result">${t.reopen}</button></p><div class="dg-body">`), closed);
    // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: the body has no "game is over" line any more)
    assert.ok(closed.indexOf('data-dg="result"') < closed.indexOf('<div class="dg-body">'), 'above the body');
    assert.doesNotMatch(closed, /data-dg-ended=/, 'no ended line');
    assert.equal(closed.split('data-dg="result"').length - 1, 1, 'once');
    const foldedCard = cardHtml(cardModel(record({ turn: 101, result: lost })), t, { reopen: true, folded: true });
    assert.ok(foldedCard.includes(`</header><p class="dg-reopen"><button type="button" data-dg="result">${t.reopen}</button></p>`), 'in the folded card too (its body is hidden, this line is not)');
    assert.doesNotMatch(cardHtml(cardModel(record({ turn: 101, result: lost })), t), /data-dg="result"/, 'the screen stands: no button');
    assert.doesNotMatch(closed + foldedCard, /dg-race/, 'its own class: after the result the card has no race line (demo/test-gaps-33-race.mjs counts .dg-race)');
    assert.doesNotMatch(cardHtml(cardModel(record()), t, { reopen: true }), /data-dg="result"/, 'no result: no button');
  }
  assert.equal(TEXT.en.reopen, 'Show the result');
  assert.equal(TEXT.ja.reopen, '結果の画面を見る');
});

// ------------------------------------------------------------------ Q-RWP-3
test('Q-RWP-3 (a) councilBanners: every new session that chose a nation — also once the record has the result; none after a reload', () => {
  const rules = { ...D.DEMO_DIPLOMACY ?? {}, needStreak: 2 };
  const dip = sessions => ({ rules, sessions });
  const s1 = { bell: 100, chosen: 0, streak: 1, total: [4, 0, 1, 0, 0, 0] }, s2 = { bell: 110, chosen: 0, streak: 2, total: [4, 0, 1, 0, 0, 0] };
  const sN = { bell: 120, chosen: null, streak: 0, total: [1, 1, 1, 1, 1, 1] }, sR = { bell: 130, chosen: 3, streak: 1, total: [0, 0, 0, 4, 0, 0] };
  const prev = record({ extra: { diplomacy: dip([s1]) } });
  assert.deepEqual(councilBanners(prev, record({ extra: { diplomacy: dip([s1, s2]) } })), [{ key: 'cb:110', nation: 0, k: 2, need: 2, bell: 110, next: 110 + rules.sessionEvery, per: rules.favourPerVote, mine: true }]);
  const withResult = record({ result: { state: 'won', bell: 110, nations: [0], paths: [{ path: 'diplomacy', nations: [0] }] }, extra: { diplomacy: dip([s1, s2]) } });
  assert.equal(councilBanners(prev, withResult).length, 1, 'the deciding council is shown even when the result came in the same look');
  assert.deepEqual(councilBanners(record({ extra: { diplomacy: dip([s1, s2]) } }), record({ extra: { diplomacy: dip([s1, s2, sN, sR]) } })).map(b => [b.bell, b.nation, b.mine]), [[130, 3, false]], 'a council that chose nobody: no banner');
  assert.deepEqual(councilBanners(null, record({ extra: { diplomacy: dip([s1, s2]) } })), [], 'the first record of the page (a reload): none');
  assert.deepEqual(councilBanners(record({ extra: { diplomacy: dip([]), player: 1 } }), record({ extra: { diplomacy: dip([s1]) } })), [], 'another player (a new world): none');
  assert.deepEqual(councilBanners(prev, record()), [], 'no diplomacy path: none');
});

test('Q-RWP-3 (a) the council banner\'s words (EN + JA): who was chosen, k/need, what it means', () => {
  setLang('en');
  const en = councilBannerHtml({ nation: 0, k: 1, need: 2, bell: 100, mine: true }, TEXT.en);
  assert.ok(en.includes('World council: your nation chosen (1/2)') && en.includes('Chosen once more in a row, and you win.') && en.includes('Turn 100'), en);
  const enR = councilBannerHtml({ nation: 0, k: 2, need: 2, bell: 123, mine: false }, TEXT.en);
  assert.ok(enR.includes('World council: Aster chosen (2/2)') && enR.includes('Aster&#39;s diplomacy win is being confirmed.') || enR.includes("Aster's diplomacy win is being confirmed."), enR);
  assert.equal(TEXT.en.cbSub('Dunmar', 1, 3, false), 'Chosen 2 times more in a row, Dunmar wins.');
  setLang('ja');
  const ja = councilBannerHtml({ nation: 0, k: 2, need: 2, bell: 123, mine: false }, TEXT.ja);
  assert.ok(ja.includes('世界会議：アステルが選ばれました（2/2）') && ja.includes('アステルの外交の勝利を確かめています。') && ja.includes('ターン 123'), ja);
  assert.equal(TEXT.ja.cbSub('ダンマール', 1, 2, false), 'あと1回続けて選ばれるとダンマールの勝ちです。');
  assert.ok(COUNCIL_BANNER_MS >= 4_000 && COUNCIL_BANNER_MS <= 10_000);
  // the page: shown from warn() before goalAlerts (which tells nothing once the record has a result); a polite status under the result screen
  assert.match(GH, /const cbs = councilBanners\(base, g\)\.filter\(b => !told\.has\(b\.key\)\);/);
  assert.match(GH, /el\.setAttribute\('role', 'status'\); el\.setAttribute\('aria-live', 'polite'\);/);
  assert.match(GH, /#demo-council\{position:fixed;[^}]*z-index:190;/, 'under the result screen (200)');
  assert.match(GH, /#demo-council\.dcb-over\{z-index:210;top:12px\}/, 'the deciding council with its result in the same look: above the dimmed screen, at the top');
  // (demo-polish, final-live-pass I-2) on a phone the result's headline is at the top: the banner stands at the bottom edge there
  assert.match(GH, /@media \(max-width:759px\)\{#demo-council\.dcb-over\{top:auto;bottom:calc\(12px \+ env\(safe-area-inset-bottom,0px\)\)\}\}/);
  assert.match(GH, /doc\.getElementById\('demo-council'\)\?\.classList\.toggle\('dcb-over', !!doc\.getElementById\('demo-result'\)\);/);
  assert.match(GH, /@media \(prefers-reduced-motion:reduce\)\{#demo-council\{animation:none\}\}/);
});

// ------------------------------------------------------------------ Q-RWP-4
test('Q-RWP-4 (a) confirmIn: the dial turns until the judgement that posts a reach', () => {
  setLang('en');
  assert.equal(confirmIn({ turn: 114, judgeNext: 113, judgeTurn: 115 }, 113), 1, 'the next judgement (of 113) runs in turn 115: next turn');
  assert.equal(confirmIn({ turn: 115, judgeNext: 113, judgeTurn: 115 }, 113), 0, 'this turn');
  assert.equal(confirmIn({ turn: 114, judgeNext: 113, judgeTurn: 115 }, 114), 2, 'a reach after judgeNext waits for its own turn\'s judgement');
  assert.equal(confirmIn({ turn: 114 }, 113), null, 'an older record: not known');
  assert.equal(confirmIn({ turn: 114, judgeNext: 113, judgeTurn: 115 }, null), null);
  // the card model: the player's own and a rival's
  const cs = castles.map(c => (c.nation === 1 || c.nation === 3 || c.nation === 4 ? { ...c, holder: 0, since: 20 } : c));
  const g = { ...record({ turn: 41 }), castles: cs, progress: G.progressOf({ castles: cs, bell: 41, postedBell: 10, rules: G.DEMO_GOAL }), judgeNext: 40, judgeTurn: 42 };
  const m = cardModel(g);
  assert.equal(m.confirming, true);
  assert.equal(m.confirmIn, 1, `reach ${g.progress[0].reachAt}, judged next turn`);
  assert.equal(cardModel({ ...g, judgeTurn: undefined }).confirmIn, null);
  const html = cardHtml(m, TEXT.en);
  assert.ok(html.includes('Held long 3/3 ✓ Confirming… result next turn'), 'the pill');
  assert.ok(html.includes('All 3 held long ✓ Victory is being confirmed: the result comes next turn.'), 'the line');
  const rg = { ...g, player: 5, castles: cs, progress: G.progressOf({ castles: cs, bell: 41, postedBell: 10, rules: G.DEMO_GOAL }) };
  assert.ok(cardHtml(cardModel(rg), TEXT.en).includes('Rival Aster has held 3 — the result comes next turn.'), 'a rival\'s');
});

test('Q-RWP-4 (a) the words (EN + JA): this turn / next turn / in N turns, the old words when the record does not say', () => {
  const want = {
    en: [[null, 'Held long 3/3 ✓ Confirming…', 'in a few turns'], [0, 'Held long 3/3 ✓ Confirming… result this turn', 'this turn'], [1, 'Held long 3/3 ✓ Confirming… result next turn', 'next turn'], [3, 'Held long 3/3 ✓ Confirming… result in 3 turns', 'in 3 turns']],
    ja: [[null, '守り切った 3/3 ✓ 確認中…', '数ターンで'], [0, '守り切った 3/3 ✓ 確認中…結果はこのターン', 'このターンのうちに'], [1, '守り切った 3/3 ✓ 確認中…結果は次のターン', '次のターンに'], [3, '守り切った 3/3 ✓ 確認中…結果は3ターン後', '3ターン後に']],
  };
  for (const [l, rows] of Object.entries(want)) {
    const t = TEXT[l];
    for (const [left, pill, when] of rows) {
      assert.equal(t.pillConfirming(3, left), pill);
      assert.ok(t.pillConfirming(3, left).startsWith(t.pill(3, 3)), 'the pill before/after the window is its prefix (fix-loop38)');
      assert.ok(t.confirming(3, left).includes(when), `${l} ${left}: ${t.confirming(3, left)}`);
      assert.ok(t.rivalConfirming('X', 3, left).includes(when));
    }
  }
  // the world: the record's judgeTurn is the dial turn of the next resolve step (display only)
  assert.match(src('../screens/liveworld.mjs'), /judgeNext: st\.next\.resolve, judgeTurn: bellOf\(resolveAt\(st\.next\.resolve\)\),/);
});

// ------------------------------------------------------------------ Q-RWP-5
test('Q-RWP-5 (a) no Contribute once the player knows the techs the science path needs (being confirmed), card and "While you wait"', () => {
  const sci = known => ({ rules: S.DEMO_SCIENCE, start: 10, village: 25, perHour: 5, known,
    techs: [0, 1, 2].map(id => ({ id, key: ['agriculture', 'masonry', 'bronze'][id], cost: 36, pledged: 36, known: true, first: { bell: 30, nations: [0] }, knownBy: [0] })).concat([{ id: 3, key: 'roads', cost: 48, pledged: 10, known: false, first: null, knownBy: [] }]) });
  const need = S.DEMO_SCIENCE.need ?? 3;
  const reached = record({ science: sci([need, 0, 0, 0, 0, 0]) }), short = record({ science: { ...sci([need - 1, 0, 0, 0, 0, 0]), techs: sci([0]).techs.map((x, i) => (i === 2 ? { ...x, known: false, pledged: 0, knownBy: [] } : x)) } });
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    assert.doesNotMatch(scienceRows(scienceModel(reached), t), /data-dg="sci"/, `${l}: 3/3 — no Contribute on Roads`);
    assert.match(scienceRows(scienceModel(reached), t), /data-dg-tech="3"/, 'the row stays (display)');
    assert.match(scienceRows(scienceModel(short), t), /data-dg="sci"/, `${l}: 2/3 — Contribute stays`);
  }
  assert.equal(outlookDigest(reached).science.next, null, '"While you wait": no next tech, so no Contribute there');
  assert.notEqual(outlookDigest(short).science.next, null);
});

// ------------------------------------------------------------------ Q-RWP-6
test('Q-RWP-6 (a) no turn banner while the result screen stands; the toll itself (ripple, chip) goes on', () => {
  assert.equal(tollBanner({ land: { stage: 'village' } }), true);
  assert.equal(tollBanner({ land: { stage: 'village' }, resultScreen: true }), false, 'the result screen stands');
  assert.equal(tollBanner({ land: { stage: 'village' }, resultScreen: false }), true, '"Keep looking": the banners again');
  assert.equal(tollBanner({ land: { stage: 'none' } }), false, 'before Join (Q-LP43-3 (a), unchanged)');
  assert.match(GH, /if \(FS\) FS\.resultScreen = !!doc\.getElementById\('demo-result'\);/, 'kept every poll');
  assert.match(GH, /rkeys\?\.pull\(\);\n\s*if \(FS\) FS\.resultScreen = true;/, 'set when the screen is written');
  // ("Keep looking" removes the screen: the next poll — 700 ms — clears the flag; a turn lasts 12 s or more)
  assert.match(GH, /setInterval\(poll, 700\);/);
});

// ------------------------------------------------------------------ fix-0730-ui (owner 07:30 12-09, item 16 = Q-LP77-2 ★a)
test('item 16 a phone\'s council banner: after the turn banner, in the band under the dial, and no notice with the same words', async () => {
  const { councilBand, councilWait, bannerSays, COUNCIL_PHONE_WAIT_MS, COUNCIL_PHONE_WAIT_MAX_MS } = await import('../demo/src/goalhud.mjs');
  // when: not before 1.5 s, then as soon as the turn banner has gone, at the latest after 3.5 s
  assert.equal(COUNCIL_PHONE_WAIT_MS, 1_500);
  assert.ok(COUNCIL_PHONE_WAIT_MAX_MS > COUNCIL_PHONE_WAIT_MS && COUNCIL_PHONE_WAIT_MAX_MS + COUNCIL_BANNER_MS < 12_000, 'banner and wait end inside one 12 s turn');
  assert.equal(councilWait(0, false), 1_500);
  assert.equal(councilWait(600, true), 900);
  assert.equal(councilWait(1_500, false), 0, 'the turn banner gone: shown');
  assert.equal(councilWait(1_500, true), 250, 'still up: a little longer');
  assert.equal(COUNCIL_PHONE_WAIT_MAX_MS, 3_500);
  assert.equal(councilWait(3_250, true), 250);
  assert.equal(councilWait(3_300, true), 0, 'never past the cap');
  // where — an upright phone (390 x 844: dial foot 78, the card from 150): under the dial, across the screen
  const widths = [];
  assert.deepEqual(councilBand({ vw: 390, dial: { l: 206, b: 78 }, cardTop: 150, barBottom: 52, heightAt: w => { widths.push(w); return 51; } }), { left: 8, top: 82, width: 374 });
  assert.deepEqual(widths, [374], 'its height is asked at the width it gets');
  assert.deepEqual(councilBand({ vw: 390, dial: { l: 206, b: 78 }, cardTop: 150, barBottom: 52, heightAt: () => 66 }), { left: 8, top: 82, width: 374 }, 'three lines (JA) still fit: 82 + 66 = 148');
  // a phone held sideways (667 x 375: the card begins at 98, right under the dial): its foot on the card's top, left of the dial
  assert.deepEqual(councilBand({ vw: 667, dial: { l: 483, b: 78 }, cardTop: 98, barBottom: 52, heightAt: () => 42 }), { left: 8, top: 54, width: 469 });
  assert.deepEqual(councilBand({ vw: 667, dial: { l: 483, b: 78 }, cardTop: 98, barBottom: 52, heightAt: () => 60 }), { left: 8, top: 54, width: 469 }, 'too tall: never above the top bar\'s foot (it lies on the card\'s header)');
  // no goal card on screen: under the dial; no room beside the dial either (a tall banner on a narrow upright phone): under the dial
  assert.deepEqual(councilBand({ vw: 390, dial: { l: 206, b: 78 }, cardTop: null, heightAt: () => 51 }), { left: 8, top: 82, width: 374 });
  assert.deepEqual(councilBand({ vw: 390, dial: { l: 206, b: 78 }, cardTop: 100, barBottom: 52, heightAt: () => 51 }), { left: 8, top: 82, width: 374 });
  assert.deepEqual(councilBand({ vw: 844, dial: { l: 660, b: 78 }, cardTop: 98, barBottom: 52, heightAt: () => 42 }), { left: 8, top: 54, width: 560 }, 'never wider than the desktop banner');
  // (lane6, 2026-12-26: it stood on the button for the map's layers) beside the map's own buttons at the left (search and layers, x 8-52), as wide as
  // the rest of the screen; the numbers are the built page's: dial foot 94, goal card from 166, layers button y 110-154
  const phone = (vw, h, more = {}) => councilBand({ vw, dial: { l: vw / 2 - 4, b: 94 }, cardTop: 166, barBottom: 52, heightAt: () => h, keep: 52, ...more });
  assert.deepEqual(phone(390, 44), { left: 58, top: 98, width: 324 });
  assert.deepEqual(phone(390, 66), { left: 58, top: 98, width: 324 }, 'the band is 66 px high');
  assert.deepEqual(phone(360, 77), { left: 58, top: 87, width: 294 }, 'taller (the longest names at 360 px): up over the dial\'s foot, never down over the card, never on the buttons');
  assert.deepEqual(phone(320, 130), { left: 58, top: 54, width: 254 }, 'never behind the top bar');
  assert.deepEqual(phone(390, 44, { cardTop: null }), { left: 58, top: 98, width: 324 });
  // held sideways: 667 x 375 as upright; where the card begins right under the row of buttons, left of the dial and beside the search button
  assert.deepEqual(councilBand({ vw: 667, dial: { l: 484, b: 82 }, cardTop: 150, barBottom: 52, heightAt: () => 42, keep: 52 }), { left: 58, top: 86, width: 560 });
  assert.deepEqual(councilBand({ vw: 932, dial: { l: 418, b: 99 }, cardTop: 110, barBottom: 52, heightAt: () => 42, keep: 48 }), { left: 54, top: 66, width: 358 });
  assert.deepEqual(councilBand({ vw: 844, dial: { l: 374, b: 99 }, cardTop: null, barBottom: 52, heightAt: () => 42, keep: 48 }), { left: 142, top: 103, width: 560 }, 'wide enough: in the middle, as before');
  assert.match(GH, /const keep = Math\.max\(\.\.\.\['\.lens-toggle', '#search-btn'\]\.map\(s => box\(doc\.querySelector\(s\)\)\?\.right \?\? 0\)\) \|\| null;/, 'both buttons, where they are shown');
  assert.match(GH, /const at = councilBand\(\{.*, keep \}\);/, 'and handed on: without it the notice stands on them again');
  assert.match(GH, /#demo-council\.dcb-phone:not\(\[hidden\]\)\{display:block;/, 'put away, it stays away');
  // the war's news beside them too, and under this notice when both are up (seen in the browser: two lines high there, it lay on the notice's words and took its tap)
  const news = /@media \(max-width:700px\)\{#war-news\{top:58px;left:58px;right:8px;z-index:(\d+);/.exec(src('../demo/src/warvisuals-hud.mjs')), own = /#demo-council\{[^}]*z-index:(\d+)/.exec(GH);
  assert.ok(news && own && Number(news[1]) < Number(own[1]), JSON.stringify([news?.[1], own?.[1]]));
  // what is not said twice: the notice of the council choice the banner shows — and nothing else
  const b = { key: 'cb:123', nation: 3, k: 1, need: 2, bell: 123, mine: false };
  assert.equal(bannerSays({ kind: 'dipRival', nation: 3, bell: 123 }, b), true);
  assert.equal(bannerSays({ kind: 'dipChosen', bell: 123 }, b), true);
  assert.equal(bannerSays({ kind: 'dipRival', nation: 3, bell: 93 }, b), false, 'an earlier council (not the one shown)');
  assert.equal(bannerSays({ kind: 'dipEnded', bell: 123 }, b), false, 'the player\'s streak ended: still written');
  assert.equal(bannerSays({ kind: 'dipNobody', bell: 123 }, b), false);
  assert.equal(bannerSays({ kind: 'full', bell: 123 }, b), false);
  assert.equal(bannerSays({ kind: 'dipRival', bell: 123 }, null), false, 'a desktop (no phone banner): the notice is written');
  // the page: a phone only (upright ≤ 759 px, or held sideways); not delayed when the result came with it; desktop as before
  assert.match(GH, /const cbPhone = \(\) => narrow\(\) \|\| !!globalThis\.matchMedia\?\.\(SIDEWAYS\)\.matches;/);
  assert.match(GH, /const cbOnPhone = cbs\.length && cbPhone\(\) \? cbs\.at\(-1\) : null;\n\s*if \(cbs\.length\) showCouncil\(cbs\.at\(-1\), cbOnPhone && !g\.result \? COUNCIL_PHONE_WAIT_MS : 0\);/);
  assert.match(GH, /for \(const a of fresh\) told\.add\(a\.key\);\n(?:\s*\/\/[^\n]*\n)*\s*const twice = cbOnPhone \? fresh\.filter\(a => bannerSays\(a, cbOnPhone\)\) : \[\];\n\s*for \(const a of twice\) fresh\.splice\(fresh\.indexOf\(a\), 1\);\n\s*if \(twice\.some\(WARNING\)\) flashUntil = Date\.now\(\) \+ FLASH_MS;\n\s*if \(!fresh\.length\) return;/, 'left out before the notices are made (still marked told); the card still flashes for a rival\'s choice');
  assert.match(GH, /el\.className = `\$\{b\.nobody \? 'dcb-nobody' : b\.mine \? 'dcb-mine' : 'dcb-rival'\}\$\{cbPhone\(\) \? ' dcb-phone' : ''\}`;/);
  assert.match(GH, /#demo-council\.dcb-phone:not\(\.dcb-over\)\{left:var\(--dcb-l,8px\);top:var\(--dcb-t,82px\);width:var\(--dcb-w,auto\);max-width:none;transform:none;/, 'placed by the page; the deciding council over the result screen keeps its place at the top');
  assert.match(GH, /toggle\('dcb-over', !!doc\.getElementById\('demo-result'\)\);\n\s*placeCouncil\(\);/, 'placed again at every poll (the card moves)');
  // while it waits it is marked, so the path effects do not put their own council banner in its place
  assert.match(GH, /el\.dataset\.pending = b\.key; cbWait = setTimeout\(tick, wait\);/);
  assert.match(src('../demo/src/diplomacyfx.mjs'), /if \(!\(el && \(!el\.hidden \|\| el\.dataset\.pending\)\) && !doc\.getElementById\('demo-result'\)\) fx\.play\?\.\('banner', councilBannerArgs\(ev\)\);/);
});

// ------------------------------------------------------------------ LP81-1 (fix-lp81; owner 07:30 item 16 = Q-LP77-2 ★a, Q-LP81-1 ★a)
test('LP81-1 a phone: a council that chose nobody has the same small banner under the dial (no effects banner, no notice with the same words)', async () => {
  const { councilNobody, bannerSays } = await import('../demo/src/goalhud.mjs');
  const rules = { ...D.DEMO_DIPLOMACY ?? {}, needStreak: 2, needVotes: 3 };
  const dip = sessions => ({ rules, sessions });
  const s1 = { bell: 81, chosen: 2, streak: 1, total: [0, 0, 4, 0, 0, 0] };
  const sN = { bell: 93, chosen: null, streak: 0, total: [0, 2, 1, 0, 0, 0] };
  const sT = { bell: 105, chosen: null, streak: 0, total: [3, 3, 0, 0, 0, 0], base: [3, 3, 0, 0, 0, 0], tied: [0, 1], aidGiven: [5, 5, 0, 0, 0, 0] };
  const prev = record({ extra: { diplomacy: dip([s1]) } });
  // the sessions since the last look that chose nobody, oldest first; the chosen ones stay councilBanners'
  assert.deepEqual(councilNobody(prev, record({ extra: { diplomacy: dip([s1, sN]) } })), [{ key: 'cb:93', nobody: true, nation: null, bell: 93, needVotes: 3, why: null }]);
  assert.deepEqual(councilNobody(prev, record({ extra: { diplomacy: dip([s1, sN, sT]) } })).map(b => [b.bell, b.why]), [[93, null], [105, { aid: true }]]);
  assert.deepEqual(councilNobody(null, record({ extra: { diplomacy: dip([s1, sN]) } })), [], 'a reload: none');
  assert.deepEqual(councilNobody(record({ extra: { diplomacy: dip([]), player: 1 } }), record({ extra: { diplomacy: dip([sN]) } })), [], 'a new world: none');
  assert.deepEqual(councilNobody(prev, record({ extra: { diplomacy: dip([s1, { bell: 93, chosen: null }]) } })), [], 'no count (total) in the record: none, as goalAlerts');
  assert.deepEqual(councilBanners(prev, record({ extra: { diplomacy: dip([s1, sN]) } })), [], 'councilBanners (the desktop) unchanged: chosen nations only');
  // its words (EN + JA)
  setLang('en');
  const en = councilBannerHtml({ key: 'cb:93', nobody: true, nation: null, bell: 93, needVotes: 3, why: null }, TEXT.en);
  assert.ok(en.includes('Turn 93') && en.includes('World council: nobody chosen') && en.includes('A nation needs the votes of 3 nations.') && !en.includes('dcb-flag'), en);
  assert.equal(TEXT.en.cbNobodySub(3, { aid: true }), 'Tie, and the tied nations delivered equal aid.');
  assert.equal(TEXT.en.cbNobodySub(3, { short: 'you' }), 'Tie: your nation lacked the votes of 3 nations.');
  assert.equal(TEXT.en.cbNobodySub(3, { short: 'Aster' }), 'Tie: Aster lacked the votes of 3 nations.');
  setLang('ja');
  const ja = councilBannerHtml({ key: 'cb:93', nobody: true, nation: null, bell: 93, needVotes: 3, why: null }, TEXT.ja);
  assert.ok(ja.includes('ターン 93') && ja.includes('世界会議：だれも選ばれませんでした') && ja.includes('選ばれるには3国の票が必要です。'), ja);
  assert.equal(TEXT.ja.cbNobodySub(3, { aid: true }), '同票で、援助も同じでした。');
  assert.equal(TEXT.ja.cbNobodySub(3, { short: 'you' }), '同票：あなたの国は3国の票に届きませんでした。');
  // told once: the dipNobody notice of that council is not written; other councils' notices and a chosen banner's are as before
  const bN = { key: 'cb:93', nobody: true, nation: null, bell: 93, needVotes: 3, why: null };
  assert.equal(bannerSays({ kind: 'dipNobody', bell: 93 }, bN), true);
  assert.equal(bannerSays({ kind: 'dipNobody', bell: 81 }, bN), false);
  assert.equal(bannerSays({ kind: 'dipEnded', bell: 93 }, bN), false, 'the player\'s streak ended: still written');
  assert.equal(bannerSays({ kind: 'dipRival', nation: 2, bell: 93 }, bN), false);
  assert.equal(bannerSays({ kind: 'dipNobody', bell: 93 }, { key: 'cb:93', nation: 3, k: 1, need: 2, bell: 93, mine: false }), false);
  // the page: phones only add them (then the latest is shown, after the turn banner, under the dial); a desktop as before
  assert.match(GH, /const cbs = councilBanners\(base, g\)\.filter\(b => !told\.has\(b\.key\)\);\n(?:\s*\/\/[^\n]*\n)*\s*if \(cbPhone\(\)\) \{ cbs\.push\(\.\.\.councilNobody\(base, g\)\.filter\(b => !told\.has\(b\.key\)\)\); cbs\.sort\(\(a, b\) => a\.bell - b\.bell\); \}\n\s*for \(const b of cbs\) told\.add\(b\.key\);/);
});
