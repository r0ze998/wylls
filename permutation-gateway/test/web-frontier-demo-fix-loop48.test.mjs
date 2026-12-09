// fix-loop48 (reports/loop-play48.md §BREAK): the walletless demo's race line under the goal card's header.
//   BREAK-2  the turn the PLAYER learns its 3rd tech, the line said a RIVAL at 2/3 techs was "confirming its win" (4 of 4
//            science wins): sciLeft clamped an estimate that fell below 0 — the player's tech made the rival's missing one
//            20 % cheaper — to 0, and 0 reads "its win is being confirmed". Now a nation short of a tech is ≥ 1 turn away,
//            and once the player's own win is reached a rival is named only if its own win is reached too.
//   BREAK-1  a phone held sideways (667x375): the card stood at 150 px, the resting sheet at 170 px — the race line was
//            always under the sheet. The card stands in the map's strip (phonelayout.mjs SIDE_TOP) and fit() lifts it when
//            a long line would reach the sheet (sideTop / sideLift). The browser half: demo/race-side-check.mjs.
// Keyless: pure functions over hand-made goal records, and the sources.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import * as P from '../demo/src/phonelayout.mjs';
// fix-432b (verify-pr432 HOLD): the sideways card rules apply by size class — the sheet layout (≤ 759 px), the wide
// layout held sideways (844x390, 852x393, 896x414: no sheet), upright phones and the PC — see the three tests at the end.

// (namespace imports: on main each behaviour's test fails on its own — a missing export is undefined)
const { TEXT, raceModel, raceLine, sciLeft, scienceModel, cardModel, cardHtml } = H;
afterEach(() => setLang('ja'));
const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

// research as the demo runs it (screens/demoscience.mjs: cost 60, −20 % for each nation that knew the tech before, ≤ 3)
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const techs = known => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: known.includes(i), first: null, knownBy: [] }));
const none = () => [null, null, null, null];
/**
 * The player (Aster, 0) on the science path; Borealis (1) learned two techs at 70 and 100 and has none since. `mine` the
 * player's learn bells, `rival` Borealis's.
 */
const rec = ({ turn, mine, rival = [70, 100, null, null], result = null, progress = [] }) => {
  const at = [mine, rival, none(), none(), none(), none()];
  const k = a => a.filter(Number.isInteger).length;
  return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
    castles: [], progress, leader: null, nextWave: null, waveTroops: 0, late: false, result,
    science: { rules: RULES, start: 40, at, known: at.map(k), village: 0, perHour: 12, techs: techs(mine.map((b, i) => (Number.isInteger(b) ? i : -1)).filter(i => i >= 0)) },
    paths: ['territory', 'science'], favours: ['science', 'science', 'territory', 'territory', 'territory', 'territory'] };
};
const CONFIRMING = { en: /its win is being confirmed/, ja: /勝ちを確かめています/ };

// (fix-race-sci: the rival's count is now a replay of the world's own research (goalhud sciRange); a record a steady AI
//  cannot make — Borealis at 70 and 100 and nothing by 132, or a player who learned its techs first — gives no count. The
//  BREAK-2 cases below use the demo's own pace: research from 43, Borealis 10 science an hour = a tech every 36 turns,
//  the player learning its first two techs 11 turns after it — a learn a turn after the rival's could have been the one that made the rival's tech cheaper, at a slower rate, and gives no count)
const steady = ({ turn, mine, rival = [79, 115, null, null] }) => {
  const g = rec({ turn, mine, rival });
  g.science.start = 43;
  return g;
};
test('fix-loop48 BREAK-2: the turn the player learns its 3rd tech, no rival at 2/3 is "confirming its win" (EN + JA)', () => {
  // the turn before: the player at 2/3, Borealis 2/3 — its third tech at 151 (115 + 36) if nobody learns again; the player
  // researches and lacks the techs Borealis lacks (its own third makes Borealis's cheaper), so no count: Borealis is named
  // by the soonest it may win (fix-race-sci): 151, judged 151 since Q-VP436-1 (b) (owner 12-04: the judge compares learn
  // bells — lag 0; 150 under fix-sci-estimate's old judge), 12 turns
  const before = steady({ turn: 139, mine: [90, 126, null, null] });
  assert.deepEqual([raceModel(before).rival.nation, raceModel(before).rival.path, raceModel(before).rival.left, raceModel(before).rival.soon], [1, 'science', null, 12]);
  assert.equal(H.sciRange(scienceModel(before), 1, 139).exact, true);
  // the same turn the player learns its third tech (turn 140): Borealis still knows 2 techs
  const won = steady({ turn: 140, mine: [90, 126, 140, null] });
  assert.equal(H.ownWinReached(won), true);
  const r = raceModel(won);
  assert.equal(r.you.path, 'science'); assert.equal(r.you.left, 0);
  assert.equal(r.rival, null, 'a rival still on its way is not named once the player\'s own win is reached');
  for (const l of ['en', 'ja']) {
    setLang(l);
    const line = raceLine(r, TEXT[l]);
    assert.doesNotMatch(line, CONFIRMING[l], `${l}: ${line}`);
    assert.equal(line, l === 'en' ? 'You: science 3/3, being confirmed' : 'あなた：科学 3/3（確かめています）');
    // the card's own markup: the race line says it, and names no rival nation
    const html = cardHtml(cardModel(won), TEXT[l], { folded: true });
    assert.match(html, /<p class="dg-race" data-dg-race="" data-dg-race-path="">/);
    assert.doesNotMatch(html.slice(html.indexOf('dg-race'), html.indexOf('<div class="dg-body">')), CONFIRMING[l]);
  }
  // the whole stretch from the win to the result screen (≤ 3 turns): never the rival "confirming"
  for (let t = 140; t <= 144; t++) { setLang('en'); assert.doesNotMatch(raceLine(raceModel({ ...won, turn: t }), TEXT.en), CONFIRMING.en, `turn ${t}`); }
});

test('fix-loop48 BREAK-2: sciLeft is 0 only for a nation that knows the need — one short of a tech is ≥ 1 turn away', () => {
  // the player's tech made Borealis's missing one cheaper (48: 41 of it pledged by 140): ≥ 1 turn, never 0
  const won = steady({ turn: 140, mine: [90, 126, 140, null] });
  assert.ok(sciLeft(scienceModel(won), 1, 140) >= 1, String(sciLeft(scienceModel(won), 1, 140)));
  // a rival "behind its own pace" (70 and 100, nothing by 139: no steady AI does that): no count at all, and never
  // "confirmed" (turn 139: was 0 before fix-loop48, "about 1 turn" after it)
  const late = rec({ turn: 139, mine: [60, 80, null, null] });
  assert.equal(sciLeft(scienceModel(late), 1, 139), null);
  const r = raceModel(late);
  assert.deepEqual([r.rival.nation, r.rival.left], [1, null]);
  setLang('en');
  assert.match(raceLine(r, TEXT.en), /^Closest rival: Borealis \(science 2\/3\) · /);
  setLang('ja');
  assert.doesNotMatch(raceLine(r, TEXT.ja), CONFIRMING.ja);
  // a nation that knows the need: 0, its win is being confirmed (unchanged)
  const three = rec({ turn: 139, mine: [60, 80, null, null], rival: [70, 100, 130, null] });
  assert.equal(sciLeft(scienceModel(three), 1, 139), 0);
  setLang('en');
  assert.match(raceLine(raceModel(three), TEXT.en), /^Race: Borealis \(science 3\/3\) — its win is being confirmed · /);
});

test('fix-loop48 BREAK-2: a rival whose own win is reached is still named next to the player\'s — both are judged', () => {
  // the same turn both nations reach 3 techs
  const both = rec({ turn: 133, mine: [60, 80, 133, null], rival: [70, 100, 133, null] });
  const r = raceModel(both);
  assert.deepEqual([r.rival.nation, r.rival.left, r.you.left], [1, 0, 0]);
  setLang('en');
  assert.equal(raceLine(r, TEXT.en), 'Race: Borealis (science 3/3) — its win is being confirmed · You: science 3/3, being confirmed');
  // a rival holding all its castles long (reachAt passed) while the player's science is reached: named, confirming
  const castles = rec({ turn: 133, mine: [60, 80, 133, null], progress: [{ nation: 3, captured: 3, capturedLong: 3, reachAt: 132, castles: [1, 2, 4].map(p => ({ p, q: 0, tile: 30, since: 90, from: 90, longAt: 110 })) }] });
  assert.deepEqual([raceModel(castles).rival.nation, raceModel(castles).rival.path, raceModel(castles).rival.left], [3, 'territory', 0]);
});

test('fix-loop48 BREAK-1: sideways the card stands in the map\'s strip above the resting sheet; a long race line is lifted', () => {
  const { SIDE_TOP, SIDE_TOP_MIN } = P, sideTop = (...a) => P.sideTop(...a);
  assert.equal(SIDE_TOP, 98); assert.equal(SIDE_TOP_MIN, 56);
  // 667x375 measured: the sheet's top at 170 (168 in JA); a one-line race line ends at 150, two lines at ~166
  assert.equal(sideTop(98, 150, 170), 98);
  assert.equal(sideTop(98, 166, 170), 98);
  // three lines end at 180: lifted by what reaches the sheet (foot − 2), back down when the line is short again
  assert.equal(sideTop(98, 180, 170), 86);
  assert.equal(sideTop(86, 150, 170), 98);
  // never above the top bar's foot
  assert.equal(sideTop(98, 300, 170), 56);
  // no sheet measured: its CSS place
  assert.equal(sideTop(98, 180, 0), 98);
  // the rules: only sideways (the media query and "Continue sideways anyway"); goalhud.mjs fit() calls it
  const pl = src('../demo/src/phonelayout.mjs'), hud = src('../demo/src/goalhud.mjs');
  assert.match(pl, /body\.dpl-sideways-ok #demo-goal\{top:\$\{SIDE_TOP\}px;left:58px;/);
  // (fix-432b: inside the SHEET layout's sideways block — 759 px and narrower —, not every sideways phone's)
  assert.equal(blockOf(pl, 'body.dpl-sideways-ok #demo-goal{top:${SIDE_TOP}px;left:58px;'), '@media ${SIDE_SHEET}{');
  assert.match(pl, /const side = !!globalThis\.matchMedia\?\.\(SIDE_SHEET\)\.matches && !!doc\.body\?\.classList\.contains\('dpl-sideways-ok'\);/);
  assert.match(hud, /sideLift\(card, doc\);/);
});

// ---- fix-432b (verify-pr432 HOLD §1): the sideways rules hit phones with the WIDE layout --------------------------------
// The @media line a rule of phonelayout.mjs's CSS stands under (the nearest one opened before it and not closed).
function blockOf(text, rule) {
  const at = text.indexOf(rule);
  assert.ok(at > 0, rule);
  const open = text.lastIndexOf('\n@media ', at), close = text.lastIndexOf('\n}\n', at);
  assert.ok(open > close, `${rule}: inside a media block`);
  return text.slice(open + 1, text.indexOf('\n', open + 1));
}
// A media query of the forms phonelayout.mjs writes, evaluated for a screen: `v` {w, h, coarse}.
function matches(q, v) {
  return q.split(' and ').every(part => {
    const [k, x] = part.replace(/[()]/g, '').split(':').map(t => t.trim());
    if (k === 'orientation') return (v.w > v.h ? 'landscape' : 'portrait') === x;
    if (k === 'pointer') return (v.coarse ? 'coarse' : 'fine') === x;
    const n = parseFloat(x);
    return { 'max-height': v.h <= n, 'max-width': v.w <= n, 'min-width': v.w >= n }[k] ?? assert.fail(`unknown ${k}`);
  });
}
const PHONE = (w, h) => ({ w, h, coarse: true });
const SHEET_SIZES = [PHONE(667, 375), PHONE(740, 360), PHONE(568, 320)];
const WIDE_SIDE_SIZES = [PHONE(844, 390), PHONE(852, 393), PHONE(896, 414)];
const UPRIGHT_AND_PC = [PHONE(375, 667), PHONE(390, 844), { w: 1440, h: 900, coarse: false }];
// A page for sideLift: the goal card, its race line, #panel (the drawer closed), the top row's controls; the sideways
// "Continue anyway" pressed. Boxes {l, t, r, b} in screen px, as measured on the built page (fix-432b probe).
function fakePage(v, { card, race, panel, row = [] }) {
  const rect = b => ({ left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t });
  const el = (b, extra = {}) => ({ getBoundingClientRect: () => rect(b), getClientRects: () => [1], dataset: {}, ...extra });
  const raceEl = el(race), style = { top: '' };
  const cardEl = el(card, { style, querySelector: s => (s === '.dg-race' ? raceEl : null) });
  const doc = { body: { classList: { contains: c => c === 'dpl-sideways-ok' } }, getElementById: id => (id === 'panel' ? el(panel) : null), querySelectorAll: () => row.map(b => el(b)) };
  return { cardEl, style, doc, media: q => ({ matches: matches(q, v) }) };
}
function withScreen(v, fn) {
  const had = { mm: globalThis.matchMedia, cs: globalThis.getComputedStyle, ih: globalThis.innerHeight };
  globalThis.matchMedia = q => ({ matches: matches(q, v) });
  globalThis.getComputedStyle = () => ({ visibility: 'visible', top: '98px' });
  globalThis.innerHeight = v.h;
  try { return fn(); } finally { globalThis.matchMedia = had.mm; globalThis.getComputedStyle = had.cs; globalThis.innerHeight = had.ih; }
}
// 844x390 as measured: the wide layout's #panel is the left column region (top 64), "Start over" 250,71–326,93, the
// dial 380,1–469,89, the lens row 574,60–832,96; the card right of the left column, its race line one line
const AT_844 = { card: { l: 258, t: 98, r: 832, b: 151 }, race: { l: 259, t: 130, r: 831, b: 150 }, panel: { l: 476, t: 64, r: 832, b: 378 },
  row: [{ l: 250, t: 71, r: 326, b: 93 }, { l: 380, t: 1, r: 469, b: 89 }, { l: 574, t: 60, r: 664, b: 96 }, { l: 12, t: 64, r: 48, b: 100 }] };

test('fix-432b size class "sideways, sheet layout" (667x375, 740x360, 568x320): the card\'s strip place and its lift are theirs alone', () => {
  const { SIDEWAYS, SIDE_SHEET } = P;
  assert.equal(SIDE_SHEET, `${SIDEWAYS} and (max-width: 759px)`);
  for (const v of SHEET_SIZES) assert.ok(matches(SIDE_SHEET, v), `${v.w}x${v.h}`);
  for (const v of [...WIDE_SIDE_SIZES, ...UPRIGHT_AND_PC]) assert.ok(!matches(SIDE_SHEET, v), `${v.w}x${v.h}`);
  // each placement rule of the strip stands under SIDE_SHEET (it stood under SIDEWAYS: every sideways phone)
  const pl = src('../demo/src/phonelayout.mjs');
  assert.equal(blockOf(pl, 'body.dpl-sideways-ok #demo-goal{top:${SIDE_TOP}px;left:58px;'), '@media ${SIDE_SHEET}{');
  // sideLift at 667x375 still lifts a three-line line above the sheet (170): 98 → 86
  const at667 = { card: { l: 58, t: 98, r: 572, b: 182 }, race: { l: 59, t: 130, r: 571, b: 180 }, panel: { l: 0, t: 170, r: 667, b: 375 } };
  const f = fakePage(PHONE(667, 375), at667);
  withScreen(PHONE(667, 375), () => P.sideLift(f.cardEl, f.doc));
  assert.equal(f.style.top, '86px');
  // (CI on Linux, JA: the header grew, the lift took the card over "最初から" 214,71–280,93.) The lift stops 4 px under
  // the top row's controls that meet the card's columns: never above 97 here
  const g = fakePage(PHONE(667, 375), { ...at667, row: [{ l: 214, t: 71, r: 280, b: 93 }, { l: 8, t: 60, r: 52, b: 104 }] });
  withScreen(PHONE(667, 375), () => P.sideLift(g.cardEl, g.doc));
  assert.equal(g.style.top, '97px', 'lifted only to the floor, not over "Start over" (93 + 4)');
  assert.equal(P.sideTop(98, 180, 170, 97), 97);
  assert.equal(P.rowFloor(58, 572, [{ l: 214, t: 71, r: 280, b: 93 }]), 97);
  assert.equal(P.rowFloor(58, 572, [{ l: 8, t: 60, r: 52, b: 104 }]), P.SIDE_TOP_MIN, 'a control beside the card does not count');
  // and it seldom needs the lift: the header is one row (the pill ends in "…", the button never wraps — JA "ひらく" wrapped
  // with the council's "会議 0/2") and the race line at most two lines, in the sheet layout
  // (recs-lp48 on top of fix-432b, verify-pr433 §4: 22 px — with 24 px the second race line went 4 px under the village hand bar at 667x375)
  assert.match(pl, /body\.dpl-sideways-ok #demo-goal header button\{min-height:22px;padding:0 7px;flex:none;white-space:nowrap\}/);
  assert.match(pl, /body\.dpl-sideways-ok #demo-goal header \.dg-pill\{white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis\}/);
  assert.equal(blockOf(pl, 'body.dpl-sideways-ok #demo-goal .dg-race{display:-webkit-box;-webkit-line-clamp:2;'), '@media ${SIDE_SHEET}{');
});

test('fix-432b size class "sideways, wide layout" (844x390, 852x393, 896x414): the card is not lifted over "Start over"; it stands under the top row', () => {
  const { SIDEWAYS, SIDE_WIDE, SIDE_TOP } = P;
  assert.equal(SIDE_WIDE, `${SIDEWAYS} and (min-width: 760px)`);
  for (const v of WIDE_SIDE_SIZES) assert.ok(matches(SIDE_WIDE, v), `${v.w}x${v.h}`);
  for (const v of [...SHEET_SIZES, ...UPRIGHT_AND_PC]) assert.ok(!matches(SIDE_WIDE, v), `${v.w}x${v.h}`);
  // verify-pr432: sideLift took the wide layout's #panel (top 64) for the sheet and lifted the card to 56, over "Start over"
  // (250,71–326,93). Now it keeps the card under the top row's controls that meet its columns: the lens row's foot 96 + 4
  const f = fakePage(PHONE(844, 390), AT_844);
  withScreen(PHONE(844, 390), () => P.sideLift(f.cardEl, f.doc));
  assert.equal(f.style.top, '100px');
  const top = parseFloat(f.style.top);
  for (const b of AT_844.row.slice(0, 3)) assert.ok(top >= b.b, `the card (top ${top}) is under ${JSON.stringify(b)}`);
  // 896x414: the lens row stands lower (84–120): the card follows it
  assert.equal(P.wideTop(258, 884, [{ l: 250, t: 71, r: 326, b: 93 }, { l: 626, t: 84, r: 716, b: 120 }]), 124);
  // nothing in the row above it: its place; the map's buttons further down (World at 224) never count
  assert.equal(P.wideTop(258, 832, [{ l: 576, t: 224, r: 660, b: 260 }]), SIDE_TOP);
  // the CSS: right of the left column (the plate's width), under SIDE_WIDE
  const pl = src('../demo/src/phonelayout.mjs');
  assert.equal(blockOf(pl, 'body.dpl-sideways-ok #demo-goal{top:${SIDE_TOP}px;left:calc(var(--edge) + var(--plate-w) + 6px);'), '@media ${SIDE_WIDE}{');
  // fit(): the short card there (header + race line; Show opens the rest), ending above the map's controls when opened
  const hud = src('../demo/src/goalhud.mjs');
  assert.match(hud, /const wideSide = !narrow\(\) && sideWide\(doc\);\n\s+if \(wideSide\) \{ short = true; mh = card\.classList\.contains\('dg-forced'\) \? `\$\{sideWideRoom\(card, doc\)\}px` : ''; \}/);
  assert.equal(P.wideRoom(100, 258, 832, [{ l: 576, t: 224, r: 660 }, { l: 165, t: 316, r: 679 }, { l: 720, t: 192, r: 832 }], 390), 84);
  assert.equal(P.wideRoom(100, 258, 832, [], 390), 282);
  assert.equal(P.wideRoom(100, 258, 832, [{ l: 258, t: 120, r: 400 }], 390), 40, 'at least its header');
  // the notices (top right, 64 down) begin under the card instead of over its Show button and the race line's end
  assert.equal(P.wideNoticeMargin({ l: 484, r: 832, t: 64, h: 80 }, { l: 258, r: 832, t: 100, b: 153 }, 390), 95);
  assert.equal(P.wideNoticeMargin({ l: 484, r: 832, t: 64, h: 30 }, { l: 258, r: 832, t: 100, b: 153 }, 390), 0, 'one that ends above the card stays');
  // (fix-landscape-notice, verify-pr432b gap 2: they were lifted back over the card here — 18 — when they would pass the
  //  foot; now they stay under it and the column is cut at the foot, scrolling inside: wideNoticeCap)
  assert.equal(P.wideNoticeMargin({ l: 484, r: 832, t: 64, h: 300 }, { l: 258, r: 832, t: 100, b: 153 }, 390), 95, 'never back over the card');
  assert.equal(P.wideNoticeCap({ t: 64, h: 300 }, 95, 390), 223, 'cut at the foot, 8 px');
  assert.equal(P.wideNoticeCap({ t: 64, h: 80 }, 95, 390), 0, 'no cut when it fits');
  assert.equal(P.wideNoticeCap({ t: 64, h: 300 }, 95, 318), 151, 'above the tabs where they share its columns (tabs top 316 + 2)');
  assert.equal(P.wideNoticeCap({ t: 64, h: 600 }, 300, 390), 40, 'at least 40 px');
  assert.equal(P.wideNoticeMargin({ l: 484, r: 832, t: 64, h: 80 }, null, 390), 0);
  // the Travelers / Relations buttons' "under the card" slot follows the card's left edge on a wide page
  for (const f of ['../demo/src/travelhud.mjs', '../demo/src/relhud.mjs']) assert.match(src(f), /left: innerWidth >= 760 \? Math\.max\(edge, Math\.round\(box\(card\)\.l\)\) : edge, top: box\(card\)\.b \+ 8/, f);
});

test('fix-432b size class "upright and PC" (375x667, 390x844, 1440x900): neither sideways place applies; sideLift leaves the card\'s CSS top', () => {
  const { SIDE_SHEET, SIDE_WIDE } = P;
  for (const v of UPRIGHT_AND_PC) {
    assert.ok(!matches(SIDE_SHEET, v) && !matches(SIDE_WIDE, v), `${v.w}x${v.h}`);
    const f = fakePage(v, { card: { l: 12, t: 150, r: 300, b: 200 }, race: { l: 13, t: 180, r: 299, b: 199 }, panel: { l: 0, t: 170, r: v.w, b: v.h }, row: AT_844.row });
    f.style.top = '56px';   // (a top left by an earlier sideways layout is cleared)
    withScreen(v, () => P.sideLift(f.cardEl, f.doc));
    assert.equal(f.style.top, '', `${v.w}x${v.h}`);
    assert.equal(withScreen(v, () => P.sideWide(f.doc)), false);
  }
});

test('fix-landscape-notice (D-verify-pr432-2, Q-FLN-1 (a)): sideways with the sheet layout, a notice lies over the resting sheet under the card, never over its race line or Show', () => {
  const { SIDE_SHEET } = P;
  for (const v of SHEET_SIZES) assert.ok(matches(SIDE_SHEET, v), `${v.w}x${v.h}`);
  // 667x375 as measured (verify-pr432b, this run): the card 98–145 (race line 128–144), the feed's own top 108, one notice
  // 62 high, the resting sheet at 170, the tabs at 316. Main lifted it to 108–170 (over the card: the line under it in
  // 127/200 samples); now it begins under the card, 151–213, over the sheet's top
  const card = { t: 98, b: 145 };
  assert.equal(P.sheetNoticeMargin(108, 62, card, 0, 316), 43);
  assert.ok(108 + P.sheetNoticeMargin(108, 62, card, 0, 316) >= card.b + 6);
  // the card opened (capped at 98–188): under it still
  assert.equal(108 + P.sheetNoticeMargin(108, 62, { t: 98, b: 188 }, 0, 316), 194);
  // the drawer half up (head row 147–191), the card folded to its header 98–129: under the head row, over the drawer's body
  assert.equal(212 + P.sheetNoticeMargin(212, 42, { t: 98, b: 129 }, 191, 316), 212, 'already under both: stays');
  assert.equal(103 + P.sheetNoticeMargin(103, 42, { t: 98, b: 129 }, 191, 316), 197);
  // past the tabs / the village card (the foot): never lifted back over the card (fix-loop59, loop-play59 BREAK-1 — a grouped
  // "This turn" notice 180 high at 162 under the open card 98–188 was lifted to 136, over the race line 128–144); the column is
  // cut at the foot and scrolls inside (sheetNoticeCap)
  assert.equal(108 + P.sheetNoticeMargin(108, 200, card, 0, 316), card.b + 6);
  assert.equal(108 + P.sheetNoticeMargin(108, 400, card, 0, 316), card.b + 6);
  assert.equal(162 + P.sheetNoticeMargin(162, 180, { t: 98, b: 188 }, 0, 316), 194, 'loop-play59 x1 t58: under the open card');
  assert.equal(P.sheetNoticeCap(162, 32, 180, 316), 122, 'cut at the foot');
  assert.equal(P.sheetNoticeCap(162, 32, 238, 316), 122);
  assert.equal(P.sheetNoticeCap(108, 43, 62, 316), 0, 'no cut when it fits');
  assert.equal(P.sheetNoticeCap(108, 200, 300, 316), 40, 'at least 40 px');
  // under the drawer's head row too, never lifted over it
  assert.equal(103 + P.sheetNoticeMargin(103, 200, { t: 98, b: 129 }, 191, 316), 197);
  // with no card or head row it may still rise toward the screen's top 8 px to fit, as before
  assert.equal(108 + P.sheetNoticeMargin(108, 250, null, 0, 316) + 250, 316);
  assert.equal(108 + P.sheetNoticeMargin(108, 400, null, 0, 316), 8);
  // no card up: where it stands
  assert.equal(P.sheetNoticeMargin(108, 62, null, 0, 316), 0);
  // meets: the lifted place of main (108–170) meets the card; one that ends above it or starts 6 px under it does not
  assert.equal(P.sheetMeets(108, 62, 98, 145), true);
  assert.equal(P.sheetMeets(40, 50, 98, 145), false);
  assert.equal(P.sheetMeets(151, 62, 98, 145), false);
  // the page: placeNotices takes the sheet rule on SIDE_SHEET only (the foot without the resting sheet), over the sheet's z
  const pl = src('../demo/src/phonelayout.mjs');
  assert.match(pl, /const sheet = choice !== 'b' && notices && \(side \|\| upDrawer \|\| upCard\);/);
  assert.match(pl, /const side = sideSheet\(doc\), upright = !side && !globalThis\.matchMedia\?\.\(SIDEWAYS\)\.matches, upDrawer = choice !== 'b' && notices && drawer && upright;/);
  assert.match(pl, /if \(overSheet\) \{ const sf = upCard \? foot : footTop\(doc, false\); mt = sheetNoticeMargin\(top, h, cr && \{ t: cr\.top, b: cr\.bottom \}, headB, sf\); cap = sheetNoticeCap\(top, mt, h, sf\); \}/);
  // (fix-loop59, loop-play59 BREAK-1: over the sheet the z is strictly above the sheet's, even where it also meets the card)
  assert.match(pl, /const z = zc \|\| zs \? String\(Math\.max\(zc, zs\)\) : '';/);
  assert.match(pl, /const pr = overSheet && notices \? doc\.getElementById\('panel'\)\?\.getBoundingClientRect\(\) : null;/);
  assert.match(pl, /function footTop\(doc, sheet = true\) \{/);
  assert.match(pl, /export const sideSheet = \(doc = globalThis\.document\) => !!globalThis\.matchMedia\?\.\(SIDE_SHEET\)\.matches && !!doc\.body\?\.classList\.contains\('dpl-sideways-ok'\);/);
  // no other size class takes it
  for (const v of [...WIDE_SIDE_SIZES, ...UPRIGHT_AND_PC]) assert.ok(!matches(SIDE_SHEET, v), `${v.w}x${v.h}`);
});

test('fix-lp59-upright (Q-LP59-1 (a), r0ze 2026-12-04 17:59): upright with the drawer open, a notice that would pass the drawer\'s top lies under the card and the drawer\'s head row, over its content — never lifted over the race line', () => {
  const pl = src('../demo/src/phonelayout.mjs');
  // the upright drawer takes the sheet rule only when the notice would pass the drawer's top (one that fits above stays)
  assert.match(pl, /const crosses = notices && top \+ mt \+ h > foot;\n  if \(notices && top \+ mt \+ h > foot\) mt = Math\.max\(8 - top, Math\.floor\(foot - h - top\)\);/);
  // (fix-bh7, owner Q-BH7-4 (a): `high` — a drawer opened at or above 120 px, not a foot — takes the same rule)
  assert.match(pl, /let overSheet = upDrawer \|\| upCard \? crosses \|\| high : sheet && \(!drawer \|\| high \|\| \(!!cr && sheetMeets\(top \+ mt, h, cr\.top, cr\.bottom\)\)\);/);
  // the head row is read for the upright drawer too (sheet && drawer), and no hold is added: nothing is delayed
  assert.match(pl, /const headB = sheet && drawer \? /);
  assert.doesNotMatch(pl, /upDrawer[^\n]*holdNotices/);
  // loop-play59 d (390x844, village drawer half: head row 365–409, card folded 150–260, tabs 785): a 238-px grouped notice
  // whose natural top is 212 went to 126 (over the race line 219–259); now 415, whole above the tabs
  assert.equal(212 + P.sheetNoticeMargin(212, 238, { t: 150, b: 260 }, 409, 785), 415);
  assert.equal(P.sheetNoticeCap(212, 203, 238, 785), 0);
  // 375x667 hosts (head row 391–435, tabs 608): under the head row, cut at the tabs and scrolling inside
  assert.equal(214 + P.sheetNoticeMargin(214, 238, { t: 150, b: 277 }, 435, 608), 441);
  assert.equal(P.sheetNoticeCap(214, 227, 238, 608), 167);
  // the header's rule text says so
  assert.match(pl, /open drawer on an upright phone \(fix-lp59-upright, Q-LP59-1 \(a\)\)/);
});

test('fix-vfl59 (Q-VFL59-1 (a), r0ze 2026-12-04 21:13): upright with the drawer closed and the goal card open, a tall notice begins under the card, is cut above the plate and scrolls inside — never lifted over the race line or Fold', () => {
  const pl = src('../demo/src/phonelayout.mjs');
  // upright (not the sideways sheet, not SIDEWAYS), drawer closed, the card open, notices up, option not 'b'
  // (fix-vfl59v, Q-VFL59V-1 (a), draft: `up` — the folded card too; see the next test)
  assert.match(pl, /const upCard = choice !== 'b' && notices && !drawer && upright && up;/);
  assert.match(pl, /const sheet = choice !== 'b' && notices && \(side \|\| upDrawer \|\| upCard\);/);
  // taken only when the column would pass the foot (one that fits stays where it was), cut at the plate itself (`foot`)
  assert.match(pl, /let overSheet = upDrawer \|\| upCard \? crosses \|\| high : /);
  assert.match(pl, /const sf = upCard \? foot : footTop\(doc, false\);/);
  // the card is sized from the column's whole height (not its cut height: no creep pass by pass), and keeps its race line
  assert.match(pl, /const reserve = Math\.max\(84, notices \? \(upCard \? Math\.max\(feed\.getBoundingClientRect\(\)\.height, feed\.scrollHeight\) : feed\.getBoundingClientRect\(\)\.height\) : 0\);/);
  assert.match(pl, /const race = upCard \? card\.querySelector\('\.dg-race'\) \?\? card\.querySelector\('\.dg-reopen'\) : null/);
  assert.match(pl, /const cap = Math\.max\(floor, Math\.floor\(foot - ct - 6 - reserve - 6\)\);/);
  // nothing is held for it
  assert.doesNotMatch(pl, /upCard[^\n]*holdNotices/);
  // verify-fix-loop59 / fix-vfl59-check, 375x667 EN: card top 150, race line 219–259, plate 462; the grouped "This turn" card
  // (238 high, natural top 162) was lifted by 62 to 224–462, over the race line. Now the card keeps the line (150–261) and
  // the column begins under it, 267, cut at the plate: 195 shown, the rest scrolls inside
  assert.equal(Math.max(8 - 162, Math.floor(462 - 238 - 162)), 62, 'the old lift: 224, over the race line');
  assert.equal(162 + P.sheetNoticeMargin(162, 238, { t: 150, b: 261 }, 0, 462), 267);
  assert.equal(P.sheetNoticeCap(162, 105, 238, 462), 195);
  // the stacked warnings (verify-fix-loop59 real play t90–96: 228–461, 233 high) the same way
  assert.equal(P.sheetNoticeCap(162, P.sheetNoticeMargin(162, 300, { t: 150, b: 261 }, 0, 462), 300, 462), 195);
  // the header's rule text says so
  assert.match(pl, /card open on an upright phone \(fix-vfl59, Q-VFL59-1 \(a\)\)/);
});

test('fix-vfl59v (Q-VFL59V-1 (a), owner 12-05 01:27): upright, drawer closed, goal card FOLDED: a tall notice begins under the folded card, is cut above the plate and scrolls inside — never over its header or Show', () => {
  const pl = src('../demo/src/phonelayout.mjs');
  // the card up (folded or open), not only open; the open card's sizing (choice c) still needs `open`
  assert.match(pl, /const upCard = choice !== 'b' && notices && !drawer && upright && up;/);
  assert.doesNotMatch(pl, /const upCard = [^\n]*&& open;/);
  assert.match(pl, /if \(choice === 'c' && open && !drawer\) \{/);
  assert.doesNotMatch(pl, /upCard[^\n]*holdNotices/);
  // verify-fix-vfl59 fold-comb / fix-vfl59v-check, 375x667 JA, 5 warnings: folded card 150–264 (header 151–223), plate 460;
  // the column (427 high, natural top 162) was lifted by 130 to 32–459, over the header and Show. Now under the card, 270,
  // cut at the plate: 189 shown, the rest scrolls inside
  assert.equal(Math.max(8 - 162, Math.floor(460 - 427 - 162)), -129, 'the old lift: over the folded header and Show');
  assert.equal(162 + P.sheetNoticeMargin(162, 427, { t: 150, b: 264 }, 0, 460), 270);
  assert.equal(P.sheetNoticeCap(162, 108, 427, 460), 190);
  // the header's rule text says so
  assert.match(pl, /same with the card folded \(fix-vfl59v, Q-VFL59V-1 \(a\)\): never over its header or Show/);
});

test('fix-lp66 (loop-play66 BREAK-3): with the drawer open a notice never lies over the drawer\'s controls — the drawer\'s content starts under it, a row of the drawer stays above the tabs', () => {
  const pl = src('../demo/src/phonelayout.mjs');
  // the live j1 shot, 667x375 JA: card header 98–139, drawer head row foot 191, tabs 316, notice 82 high at its own top 212
  // (it stood at 212–294, its × on the Village card's Build). Now: begins at 197, cut so 52 px of the drawer show, band 73
  assert.equal(P.DRAWER_ROOM, 52);
  assert.deepEqual(P.drawerNotice(212, 82, { t: 98, b: 139 }, 191, 316), { mt: -15, cap: 67, band: 79 });
  // 667x360 / 740x360: head 184, tabs 301 → 190–249, the drawer's content from 255
  assert.deepEqual(P.drawerNotice(212, 82, { t: 98, b: 132 }, 184, 301), { mt: -22, cap: 59, band: 71 });
  // upright 390x844: under the head row 409, room enough — not cut; the content starts 6 px under the notice
  assert.deepEqual(P.drawerNotice(212, 143, { t: 150, b: 264 }, 409, 785), { mt: 203, cap: 0, band: 155 });
  // never less than 40 px shown; no notice, no band
  assert.equal(P.drawerNotice(200, 300, null, 191, 250).cap, 40);
  assert.equal(P.drawerNotice(200, 0, null, 191, 316).band, 0);
  // wired: the band on the drawer (CSS var + class), cleared on wide pages and when held / no notice
  assert.match(pl, /#panel\.dpl-band #panel-body\{margin-top:var\(--dpl-band\)\}/);
  assert.match(pl, /#panel\.dpl-band \.sheet-handle::after\{/);
  assert.match(pl, /if \(sheet && drawer && headB > 0 && !held\) \{/);
  assert.match(pl, /drawerBand\(doc, band\);/);
  assert.match(pl, /drawerBand\(doc, 0\);\n\s+const \{ mt, cap \} = sideWide\(doc\)/);
});
