// demo-phone-layout2 (owner r0ze 2026-11-30 09:04, "all recommended"): the walletless demo on a phone.
//   Q-LP36-1 (a)  the March card's castle list folded behind ONE row, "March on a flag castle (n) ›" (loop-play36 BREAK-1)
//   Q-LP38-2 (a)  after a press the guide started (its Train / Form / Build card), the hand bar closes once the order is
//                 taken, so the plate and the guide's next step show (loop-play38 BREAK-2)
//   Q-LP37-5 (a)  while a march is composed the notices are held (hidden, not dropped) until it is sent or put away;
//            (c)  the castles the player holds are in "Nearby destinations" too, marked "reinforce" (loop-play37 BREAK-1, D-2)
//   nit-7         before Join, when the nations sheet leaves the goal card no room (375x667), its sentence stands in the sheet
//   nit-8         map label pile-ups: a traveler's marker stands above a village's name plate; the "While you wait" panel is a
//                 piece of the HUD the map's captions keep out of ("Host formed" stood over it)
// Display only: no rule, no save, no world id is touched. The browser checks are test-gaps-16-phone.mjs (M, CI) and the
// playtest in the PR; this file pins the parts a later edit could silently drop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const PL_SRC = '../demo/src/phonelayout.mjs';

test('Q-LP36-1 a: the castles are folded behind one row with their count; a press opens the list', async () => {
  const PL = await import(PL_SRC);
  const castles = [{ nation: 0, p: 2, q: -2, tile: 0 }, { nation: 1, p: 0, q: 2, tile: 0 }, { nation: 4, p: -2, q: 0, tile: 0 }];
  for (const l of ['en', 'ja']) {
    setLang(l);
    const folded = PL.castlesHtml(castles, '77', null);
    assert.equal((folded.match(/<button/g) ?? []).length, 1, 'one row only');
    assert.match(folded, /class="dpl-fold" data-dpl="castles" aria-expanded="false"/);
    assert.ok(folded.includes(PL.TEXT[l].castlesFold(3)), folded);
    assert.doesNotMatch(folded, /<li|data-dpl-castle/, 'no castle row while folded');
    const open = PL.castlesHtml(castles, '77', null, true);
    assert.match(open, /aria-expanded="true"/);
    assert.equal((open.match(/data-dpl-castle=/g) ?? []).length, 3, 'every castle with its "March here" once open');
  }
  assert.equal(PL.TEXT.en.castlesFold(5), 'March on a flag castle (5)');
  assert.equal(PL.TEXT.ja.castlesFold(5), '旗の城へ進軍する（5）');
  assert.equal(PL.castlesHtml([], '77'), '', 'no castle: no row');
  const s = src(PL_SRC);
  // the press toggles the state and draws at once; the March card going folds it again; the card kept short on a phone
  assert.match(s, /if \(b\?\.dataset\.dpl === 'castles'\) \{ st\.castlesOpen = !st\.castlesOpen; phoneMarch\(doc\); \}/);
  assert.match(s, /if \(!far\) st\.castlesOpen = false;/);
  assert.match(s, /\.hand-pop\.dpl-march \.pop-far\{display:flex;flex-wrap:wrap/);
  // (typography-2, owner Q-TP-1 (a) 12-05: the one type scale — the short screen's march line is the body size, var(--t2) 14 px, not 13)
  assert.match(s, /@media \(max-height:700px\)\{\.hand-pop\.dpl-march \.pop-line\{font-size:var\(--t2\);line-height:1\.3\}\.hand-pop\.dpl-march \.pop-rule\{display:none\}/);
  // still option b (the owner's Q-LPP-2 choice): not switched to a
  assert.equal(PL.PHONE_LAYOUT.march, 'b');
});

// (lane 7, 2026-12-30, the check of the science words: whoever announced a win by science has to keep troops in the own flag castle.
//  The desktop's "Nearby destinations" led there (Q-LP37-5 (c)), the phone's list named five castles and not that one)
test('the player\'s own flag castle stands first in the phone\'s list: "reinforce it", or "take it back" while another nation holds it', async () => {
  const PL = await import(PL_SRC);
  const rec = (player, holders) => ({ player, castles: holders.map((holder, nation) => ({ nation, p: nation, q: 0, tile: 7, holder, since: 95 })) });
  const list = (g, from = { p: 5, q: 0, tile: 7 }, open = true) => PL.castlesHtml(PL.marchCastles(g), '77', from, open);
  const order = html => [...html.matchAll(/<li data-castle="(\d)"/g)].map(m => Number(m[1]));
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = PL.TEXT[l], first = html => html.slice(html.indexOf('<li '), html.indexOf('</li>'));
    // everybody holds their own: the own castle first although it is the farthest, then the others, the nearest first
    const own = list(rec(0, [0, 1, 2, 3, 4, 5]));
    assert.deepEqual(order(own), [0, 5, 4, 3, 2, 1], l);
    assert.ok(first(own).includes(`<span>${t.castleOwn}<small class="dpl-away"> · `), first(own));
    assert.match(first(own), /data-act="compose" data-host="77" data-stay="map" data-dpl-castle="0" data-p="0" data-q="0" data-tile="7">/, 'its press names the castle\'s tile, as every other row\'s');
    assert.ok(own.includes(t.castlesFold(6)), 'the folded row counts it');
    assert.equal(own.split(t.castleOwn).length, 2, 'once, and only there');
    // another nation's castle that the player holds stays out, as before; the own one in a rival's hand, or in nobody's, is still the first, and still the player's:
    // by its nation's name alone ("Aster's castle") nothing said so (the second look at the science words, E)
    for (const holder of [2, null]) {
      const lost = list(rec(0, [holder, 0, 2, 3, 4, 5]));
      assert.deepEqual(order(lost), [0, 5, 4, 3, 2], l);
      assert.ok(first(lost).includes(`<span>${t.castleLost}<small class="dpl-away"> · `) && /data-dpl-castle="0" data-p="0" data-q="0" data-tile="7">/.test(first(lost)), first(lost));
      assert.ok(!lost.includes(t.castleOwn) && lost.split(t.castleLost).length === 2 && lost.includes(t.castlesFold(5)));
    }
    assert.ok(!own.includes(t.castleLost));
    // a host that stands on it is not sent there; one whose place is not read yet is offered it, without a distance
    for (const holder of [0, 2]) {
      const here = list(rec(0, [holder, 1, 2, 3, 4, 5]), { p: 0, q: 0, tile: 7 });
      assert.deepEqual(order(here), [1, 2, 3, 4, 5], l);
      assert.ok(here.includes(t.castlesFold(5)));
    }
    assert.deepEqual(order(list(rec(4, [0, 1, 2, 3, 4, 5]), null)), [4, 0, 1, 2, 3, 5], l);
    // everything held: the own castle alone, and nothing for the host that stands on it
    assert.deepEqual(order(list(rec(0, [0, 0, 0, 0, 0, 0]))), [0], l);
    assert.equal(list(rec(0, [0, 0, 0, 0, 0, 0]), { p: 0, q: 0, tile: 7 }), '', l);
  }
  assert.equal(PL.TEXT.ja.castleOwn, '自分の旗の城：守りを増やす');
  assert.equal(PL.TEXT.en.castleOwn, 'Your own flag castle: reinforce it');
  assert.equal(PL.TEXT.ja.castleLost, '自分の旗の城：取り返す');
  assert.equal(PL.TEXT.en.castleLost, 'Your own flag castle: take it back');
  assert.match(src(PL_SRC), /st\.castles = marchCastles\(g\);/);
});

test('Q-LP38-2 a: a guide press, then its card\'s order: the hand bar is closed once the page took the order', async () => {
  const PL = await import(PL_SRC);
  assert.equal(PL.GUIDE_ORDER, '.hand-pop [data-act="build"], .hand-pop [data-act="train"], .hand-pop [data-act="muster"]');
  const t0 = 1_000_000;
  assert.equal(PL.guideStarted(0, t0), false, 'no guide press: never');
  assert.equal(PL.guideStarted(t0, t0 + 5_000), true);
  assert.equal(PL.guideStarted(t0, t0 + PL.GUIDE_WINDOW_MS + 1), false, 'a press long ago is not the guide\'s');
  assert.equal(PL.guideStarted(t0, t0 - 1), false);
  assert.equal(PL.handDone('village', ''), true, 'bar up, card gone (the order was taken): close');
  assert.equal(PL.handDone('village', 'train'), false, 'the card still up (a refused order): leave it');
  assert.equal(PL.handDone('', ''), false, 'no bar: nothing to close');
  const s = src(PL_SRC);
  assert.match(s, /if \(e\.target\.closest\?\.\('\.next-guide \.next-row-go'\)\) st\.guideAt = Date\.now\(\);/);
  assert.match(s, /if \(o && o\.getAttribute\('aria-disabled'\) !== 'true' && !o\.disabled && guideStarted\(st\.guideAt, Date\.now\(\)\)\) \{ st\.guideAt = 0; closeHandAfterOrder\(doc\); \}/);
  assert.match(s, /pressAct\(doc, '\.hand \[data-act="hand-close"\]'\)/, 'closed by the bar\'s own × (app.mjs hand-close)');
  // phones only: the handler returns at once on a wide page (the guide is the top bar's pill there)
  assert.match(s, /doc\.addEventListener\('click', e => \{\n    if \(!narrow\(\)\) return;/);
  // the page's pieces it relies on
  assert.match(src('../../permutation-server/web/frontier/hud/hud.mjs'), /<div class="next-row next-\$\{next\.kind\}">\n    <button type="button" class="next-row-go"/);
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /if \(r\?\.ok && FS\.hand\?\.pop && FS\.hand\.pop === from\) \{ endPick\(\); FS\.hand = \{ \.\.\.FS\.hand, pop: null/);
});

test('Q-LP37-5 a: while a march is composed on a phone the notices are held, and shown again after', () => {
  const s = src(PL_SRC);
  assert.match(s, /#feed\[data-dpl-hold\]\{visibility:hidden!important\}/);
  assert.match(s, /holdNotices\(feed, !!doc\.getElementById\('mc-title'\)(?: \|\| buildPickShort\(doc\))?\);/);
  // (fix-bi3, owner Q-VPR531-1 (a): a wide page never holds them for a march; only while a building's tile is picked on a
  //  short screen — a phone held sideways at 760 px or more — web-frontier-demo-fix-bi3.test.mjs)
  assert.match(s, /card\.classList\.remove\('dpl-cap'\); holdNotices\(feed, buildPickShort\(doc\)\); return; \}/, 'never for a march on a wide page');
  assert.doesNotMatch(s, /feed\.(innerHTML|replaceChildren|removeChild)|FS\.feed\s*=/, 'held, not dropped');
});

test('Q-LP37-5 c: "Nearby destinations" lists the castles the player holds, to reinforce, after the ones to take', async () => {
  const { castleDestinations, reinforceLast } = await import('../../permutation-server/web/frontier/onboarding.mjs');
  const castles = [0, 1, 2, 3].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n }));
  castles[2].holder = 0;   // the player (nation 0) holds Cinder's castle
  const FS = { sample: { demo: true, goal: { kind: 'flag-castles', holdBells: 20, need: 3, castles } }, citizen: { faction: 0 } };
  const d = castleDestinations(FS);
  assert.deepEqual(d.map(x => [x.nation, !!x.reinforce]), [[0, true], [1, false], [2, true], [3, false]]);
  assert.deepEqual(reinforceLast(d).map(x => x.nation), [1, 3, 0, 2]);
  assert.match(src('../../permutation-server/web/frontier/controller.mjs'), /const cs = reinforceLast\(nearestFirst\(from, castles, routeOf\)\);/);
  assert.match(src('../../permutation-server/web/frontier/hud/marchcard.mjs'), /\$\{q\.reinforce \? html` <span class="tag quick-reinforce">\$\{L`守りを増やす`\}<\/span>` : ''\}/);
  const { EN } = await import('../../permutation-server/web/lang/en-frontier-play.mjs').catch(() => ({ EN: null }));
  const en = EN ?? src('../../permutation-server/web/lang/en-frontier-play.mjs');
  assert.ok(typeof en === 'string' ? en.includes("'守りを増やす': 'reinforce'") : en['守りを増やす'] === 'reinforce');
});

test('nit-7: before Join, when the sheet leaves the goal card no room, its sentence stands in the sheet', () => {
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /const want = !!g && !!head && narrow\(\) && \(g\.posted === null \|\| g\.posted === undefined\) && card\.classList\.contains\('dg-off'\);/);
  assert.match(s, /const text = want \? pickWords\(cardModel\(g\)\) : '';/);
  assert.match(s, /card\.classList\.toggle\('dg-off', met\); pickLine\(\); return;/);
  assert.match(s, /#panel \.dg-pickline\{/);
});

test('verify-pr371: with the drawer open the room is measured from the card\'s own place, box or not (no flicker)', () => {
  // (the card away — dg-off, no box — read top 0, so it came back, measured 150 and went away again at every fit: the
  //  sheet's win line came and went ~8 times a second on 375x667 before Join; live: 77 inserts in 10 s → 1)
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /const room = Math\.floor\(panel\.getBoundingClientRect\(\)\.top - cardTop\(\) - 6\);/);
  assert.doesNotMatch(s, /panel\.getBoundingClientRect\(\)\.top - card\.getBoundingClientRect\(\)\.top/);
  assert.match(s, /function cardTop\(\) \{\n    if \(card\.getClientRects\?\.\(\)\.length \?\? true\) return card\.getBoundingClientRect\(\)\.top;\n    return parseFloat\(getComputedStyle\(card\)\.top\) \|\| 150;/);
});

test('nit-8: a traveler stands above a village\'s name plate; the wait panel is a piece the captions keep out of', async () => {
  const { overPlate } = await import('../demo/src/travelhud.mjs');
  assert.equal(overPlate(300, 40), 254);
  assert.equal(overPlate(300, null), 300);
  assert.equal(overPlate(300, 0), 300);
  assert.match(src('../demo/src/travelhud.mjs'), /y: Math\.round\(overPlate\(s\.y, plateOf\(x, into\)\)\)/);
  const { NO_GO } = await import('../../permutation-server/web/frontier/hud/insets.mjs');
  assert.ok(NO_GO.some(([id, sel]) => id === 'wait' && sel === '#rail .waitp'));
  const { HUD_IDS } = await import('../../permutation-server/web/frontier/fx/safe.mjs');
  assert.ok(HUD_IDS.ghost.includes('wait'), 'it steps back for a set piece, as the rest of the left column');
});

test('nothing saved, the world untouched', () => {
  for (const f of [PL_SRC, '../demo/src/travelhud.mjs']) assert.doesNotMatch(src(f), /localStorage|sessionStorage|indexedDB/);
  assert.doesNotMatch(src('../demo/src/goalhud.mjs'), /localStorage|sessionStorage|indexedDB/);
});

// (fix-503, owner r0ze 2026-12-05 15:16 Q-VTP2-1 (b) / Q-VTP2-2 (a)) the goal card is its one-line pill while the village
// sheet is open at 360 px wide or less, or 460 px tall or less in a mouse's window (1440x900 at 200 %); the window that
// starts with the card open folds it while that sheet is open and opens it again when the sheet goes down. Show / Fold
// stays one line at every width. The browser measurement is in the PR (720x450@2 JA, 360x740 EN).
test('Q-VTP2-1 b: pill mode at <= 360 px wide or <= 460 px tall; the open card folds with the village sheet', async () => {
  const PL = await import(PL_SRC);
  assert.equal(PL.PILL_ONLY, '(max-width: 360px), (max-height: 460px) and (pointer: fine)');
  assert.match(src(PL_SRC), /@media \$\{PILL_ONLY\}\{\nbody:has\(#panel:is\(\[data-sheet="half"\],\[data-sheet="full"\]\)\) #demo-goal\.folded\{/);
  const g = src('../demo/src/goalhud.mjs');
  assert.match(g, /const joined = last\?\.posted !== null && last\?\.posted !== undefined;/);
  assert.match(g, /const want = joined && !!globalThis\.matchMedia\?\.\(PILL_ONLY\)\.matches && \(s === 'half' \|\| s === 'full'\);/);
  assert.match(g, /if \(want && !auto && !byHand && !card\.classList\.contains\('folded'\)\) \{ card\.classList\.add\('folded', 'dg-sheet-fold'\); render\(true\); \}/);
  assert.match(g, /else if \(!want && auto\) \{ card\.classList\.remove\('folded', 'dg-sheet-fold'\); render\(true\); \}/);
  assert.match(g, /phoneMarch\(doc\);   \/\/ \(Q-LPP-2, phonelayout\.mjs\)\n    sheetFold\(\);/);
  // Show / Fold by hand wins over the sheet's fold until the player folds again
  assert.match(g, /card\.classList\.toggle\('folded'\); byHand = !card\.classList\.contains\('folded'\); card\.classList\.remove\('dg-sheet-fold'\);/);
  // Q-VTP2-2 (a): the open/close button never breaks inside its word, at every width
  assert.match(g, /\n#demo-goal header button\{flex:none;white-space:nowrap\}\n/);
});

// (fix-503c, owner r0ze 2026-12-05 21:33 Q-VTP4-1 (a)) a mouse's window with the phone layout (<= 759 px, #495) and 460 px
// tall or less — 1440x900 at 200 % = 720x450 — with a drawer open after Join: the card stands under the top row where a
// phone held sideways has it (SIDE_TOP, 98 px), its one-line pill and the race line under it above the sheet (180 px),
// instead of being away (dg-off at 150 px). Browser numbers in the PR: 720x450@2 EN/JA card 98–157, race 139–156.
test('Q-VTP4-1 a: 200 % window, drawer open: the card under the top row with its race line', async () => {
  const PL = await import(PL_SRC);
  assert.equal(PL.SHORT_SHEET, '(max-width: 759px) and (max-height: 460px) and (pointer: fine)');
  assert.equal(PL.SIDE_TOP, 98);
  const s = src(PL_SRC);
  assert.match(s, /@media \$\{SHORT_SHEET\}\{\n#demo-goal\.dg-high\{top:\$\{SIDE_TOP\}px;left:58px;max-width:calc\(100vw - 153px\)\}/);
  // (the race line PILL_ONLY hides with the sheet open is shown again there, after PILL_ONLY's rule)
  assert.ok(s.indexOf('#demo-goal.dg-high.folded:not(.dg-off) .dg-race{display:block') > s.indexOf('#demo-goal.folded .dg-race{display:none}'));
  // (PILL_ONLY's pill keeps its one line: nowrap + ellipsis)
  assert.match(s, /#demo-goal\.folded header \.dg-pill\{margin-left:0;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer\}/);
  const g = src('../demo/src/goalhud.mjs');
  assert.match(g, /card\.classList\.toggle\('dg-high', joined && narrow\(\) && doc\.getElementById\('panel'\)\?\.dataset\.drawer === 'open' && !!globalThis\.matchMedia\?\.\(SHORT_SHEET\)\.matches\);/);
});
