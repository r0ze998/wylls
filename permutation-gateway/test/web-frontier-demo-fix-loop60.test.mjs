// fix-loop60 (reports/loop-play60.md; no owner decision needed — all follow decided items):
//   BREAK-1  owner Q-LP46-1 (a) "the race line always in sight": the goal card's header and race line are sticky inside the
//            card's own scroll box (one wheel step over an unsqueezed desktop card put the race line at y −119); a control
//            the keyboard reaches is shown clear of them (revealInGoal = #466 revealInCard with the sticky part as an inset).
//            The browser half: demo/fix-loop60-card.mjs (1280x800 / 1440x900 / 390x844, EN + JA, a real wheel).
//   nit-1    the "nobody chosen" council notice carries its own turn stamp: the line no longer repeats "Turn 123".
//   nit-2    JA co-winners are joined with 「と」 everywhere — the race line's form (recs-race Q-LP50-1 (a), #476).
//   nit-3    "You: marker lost at turn 101 (held 46/65)": the judged count says which turn it is of (the live count had
//            gone on to 48/65 by the time the judge, 2 turns behind, read the capture).
// Display only. Keyless: pure functions over hand-made records and fake elements.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

const { TEXT } = H;
afterEach(() => setLang('ja'));
const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

test('BREAK-1: the header and the race line are sticky in the card; the focus scrolls clear of them (scroll-padding + revealInGoal)', () => {
  assert.ok(SRC.includes('#demo-goal > header{position:sticky;top:0;z-index:2;background:#122622}'));
  assert.ok(SRC.includes('#demo-goal > .dg-race{position:sticky;top:var(--dg-hh,0px);z-index:2;background:#122622}'));
  assert.ok(SRC.includes('#demo-goal{scroll-padding-top:calc(var(--dg-stuck,0px) + 8px)}'));
  // the card keeps its own scroll box (no second scroller for the body: scrollTop is what revealInCard and the checks read)
  assert.match(SRC, /#demo-goal\{position:fixed;[^}]*overflow:auto;/);
  assert.doesNotMatch(SRC, /#demo-goal \.dg-body\{[^}]*overflow/);
  // the heights are set where the card is fitted, and the card's focus is revealed below them
  assert.match(SRC, /loop\.add\(stick\);/);
  // (bug-hunt-1207 BH7-N2: the keyboard's focus only — keyFocus)
  assert.match(SRC, /card\.addEventListener\('focusin', e => \{ if \(e\.target !== card && keyFocus\(e\.target\)\) revealInGoal\(card, e\.target\); \}\);/);
});

/** A fake card 112–334 (clientHeight 222, clientTop 1), header 68 px, race line 40 px; body rows at content y. */
function fakeCard() {
  const card = { scrollTop: 0, clientTop: 1, clientHeight: 222, getBoundingClientRect: () => ({ top: 112, bottom: 336 }) };
  const sticky = (top, h) => ({ getBoundingClientRect: () => ({ top, bottom: top + h, height: h }), closest: () => ({}) });
  const header = sticky(113, 68), race = sticky(181, 40);
  card.querySelector = sel => (sel === ':scope > header' ? header : sel === ':scope > .dg-race' ? race : null);
  card.contains = x => x === header || x === race || !!x?.inBody;
  const row = y => ({ inBody: true, closest: () => null, getBoundingClientRect: () => ({ top: 113 + y - card.scrollTop, bottom: 113 + y + 30 - card.scrollTop }) });
  return { card, header, race, row };
}

test('BREAK-1: stuckOf measures the sticky part; revealInGoal brings a row out from under it, leaves the header alone', () => {
  const { card, header, row } = fakeCard();
  assert.deepEqual(H.stuckOf(card), { hh: 68, stuck: 108 });
  assert.deepEqual(H.stuckOf(null), { hh: 0, stuck: 0 });
  // a row the card has scrolled under the race line (content y 400, scrollTop 330: on screen 183–213, behind it)
  card.scrollTop = 330;
  const r = row(400);
  const d = H.revealInGoal(card, r);
  assert.equal(d, (113 + 400 - 330) - 8 - (113 + 108), 'scrolled up just enough: 8 px under the race line');
  assert.ok(r.getBoundingClientRect().top >= 113 + 108 + 8 - 0.5);
  // already clear: no move (block "nearest")
  assert.equal(H.revealInGoal(card, r), 0);
  // below the box: down as far as needed, as revealInCard
  card.scrollTop = 0;
  assert.equal(H.revealInGoal(card, row(400)), (113 + 430) + 8 - (113 + 222));
  // the header's own controls are always in sight: nothing moves (resultClosedFocus's "You won — Play again" too)
  card.scrollTop = 900;
  assert.equal(H.revealInGoal(card, header), 0);
  assert.equal(card.scrollTop, 900);
  // the plain revealInCard (the result screen's .dr-card) is unchanged without an inset
  assert.equal(H.revealInCard.length, 2);
});

test('fix-c3 (D-merge-train-8): the race line grows under a control that keeps the keyboard focus → it comes out; else nothing moves', () => {
  const { card, race, row } = fakeCard();
  let h = 40; race.getBoundingClientRect = () => ({ top: 181, bottom: 181 + h, height: h });
  const doc = { activeElement: null };
  const focus = (el, visible = true) => { el.matches = sel => sel === ':focus-visible' && visible; doc.activeElement = el; return el; };
  // a row revealInGoal placed 8 px under the race line (content y 400 → on screen 229–259 at scrollTop 284)
  card.scrollTop = 284;
  const r = focus(row(400));
  assert.equal(r.getBoundingClientRect().top, 113 + 108 + 8);
  assert.equal(H.keepGoalFocusClear(card, doc), 0, 'clear: nothing moves');
  // the next turn's race line wraps to one more line (40 → 56 px): the row now lies half under it → scrolled out again
  h = 56;
  assert.equal(H.keepGoalFocusClear(card, doc), -16, 'the card scrolled back 16 px: the row moves down with the race line');
  assert.equal(card.scrollTop, 268);
  assert.equal(r.getBoundingClientRect().top, 113 + 124 + 8, '8 px under the taller race line');
  assert.equal(H.keepGoalFocusClear(card, doc), 0);
  // a mouse press's focus (not :focus-visible): nothing moves
  card.scrollTop = 284; focus(r, false);
  assert.equal(H.keepGoalFocusClear(card, doc), 0);
  assert.equal(card.scrollTop, 284);
  // a focus the player scrolled away below the card: not pulled back
  card.scrollTop = 0; focus(row(900));
  assert.equal(H.keepGoalFocusClear(card, doc), 0);
  assert.equal(card.scrollTop, 0);
  // the header's own control, a focus outside the card, no focus: nothing
  card.scrollTop = 900; focus({ ...card.querySelector(':scope > header'), matches: () => true });
  doc.activeElement = card.querySelector(':scope > header');
  assert.equal(H.keepGoalFocusClear(card, doc), 0);
  doc.activeElement = { getBoundingClientRect: () => ({ top: 200, bottom: 230 }), matches: () => true };
  assert.equal(H.keepGoalFocusClear(card, doc), 0);
  doc.activeElement = null;
  assert.equal(H.keepGoalFocusClear(card, doc), 0);
  assert.equal(H.keepGoalFocusClear(null, doc), 0);
  assert.equal(card.scrollTop, 900);
  // wired where the sticky heights are measured anew (every redraw of the card)
  assert.match(SRC, /if \(card\.style\.getPropertyValue\('--dg-stuck'\) !== sv\) card\.style\.setProperty\('--dg-stuck', sv\);\n    \/\/ \(fix-c3[^\n]*\n    keepGoalFocusClear\(card, doc\);\n  \}/);
});

test('BREAK-1: the result closed → "You won — Play again" focused in the sticky header, the card\'s scroll kept', () => {
  const { card } = fakeCard();
  const doc = { activeElement: null };
  const again = { disabled: false, hidden: false, focus() { doc.activeElement = again; }, closest: () => ({}), getBoundingClientRect: () => ({ top: 120, bottom: 140 }) };
  card.hidden = false; card.ownerDocument = doc;
  const q = card.querySelector; card.querySelector = sel => (sel === 'header .dg-again[data-demo-reset]' ? again : q(sel));
  const has = card.contains; card.contains = x => x === again || has(x);
  card.scrollTop = 1466;
  assert.equal(H.resultClosedFocus(card, doc), true);
  assert.equal(card.scrollTop, 1466, 'the header is sticky: the card is not scrolled back to its top');
});

const NOBODY = { kind: 'dipNobody', key: 'dipN:123', bell: 123, castle: null, me: 0, rules: { needStreak: 2, needVotes: 3 },
  session: { bell: 123, chosen: null, streak: 0, total: [2, 0, 2, 0, 0, 0], spend: { 0: { buy: 2 }, 2: { counter: { 0: 2 } } } } };

test('nit-1: the nobody-chosen notice does not repeat its turn (EN + JA); the card\'s own line keeps it', () => {
  const n = H.alertNotice(NOBODY);
  assert.equal(n.bell, 123, 'the notice is stamped with its turn by the feed');
  assert.equal(n.words.en, 'Council: you 2 votes (+2 bought, −2 against by Cinder) · Cinder 2 → nobody chosen (3 nations needed)');
  assert.equal(n.words.ja, '会議：あなた 2票（買った票 +2・シンダーの反対票 −2）・シンダー 2票 → だれも選ばれず（3国の票が必要）');
  for (const l of ['en', 'ja']) assert.doesNotMatch(n.words[l], /Turn 123|ターン 123/);
  // the card's recent lines (no stamp of their own) still say which council
  assert.match(H.councilCountLine(NOBODY.session, 0, NOBODY.rules, TEXT.en), /^Turn 123 council: you 2 votes/);
  assert.match(H.councilCountLine(NOBODY.session, 0, NOBODY.rules, TEXT.ja), /^ターン 123 の会議：あなた 2票/);
});

test('nit-2: JA co-winners are 「ボレアリスとエンバー」 in the result, the frozen card and 世界初 — as in the race line; EN keeps " + "', () => {
  const m = { player: 0, need: 3, hold: 20, science: { need: 3 }, result: { state: 'lost', bell: 151, nations: [1, 4], paths: [{ path: 'science', nations: [1, 4] }] } };
  setLang('ja');
  assert.equal(H.resultWords(m, TEXT.ja).text, 'ボレアリスとエンバーが先に、技術を3つ覚えました。');
  assert.equal(TEXT.ja.raceWith(['ボレアリス', 'エンバー']), 'ボレアリスとエンバー');
  setLang('en');
  assert.equal(H.resultWords(m, TEXT.en).text, 'Borealis + Ember learned 3 techs before you did.');
  // no co-winner list of nations is joined with " + " any more (path names still are: "Economy + Exploration")
  assert.doesNotMatch(SRC, /nations\.map\(nationName\)\.join\(' \+ '\)|filter\(n => n !== m\.player\)\.map\(nationName\)\.join\(' \+ '\)|others\.map\(nationName\)\.join\(' \+ '\)/);
});

test('nit-3: the lost line names the turn the judged count is of (EN + JA); a record line without a turn keeps #476\'s words', () => {
  const X = recent => ({ rules: { holdBells: 65, minTroops: 300 }, start: 40, marker: { p: 9, q: 2, tile: 11 }, holder: 3, since: 101, held: 2, recent });
  const g = { player: 0, exploration: X([{ bell: 55, kind: 'planted', nation: 0 }, { bell: 101, kind: 'lost', nation: 0, by: 3, held: 46 }, { bell: 101, kind: 'planted', nation: 3 }]), diplomacy: null };
  const lost = H.lostOwnPath(g);
  assert.deepEqual(lost, { path: 'exploration', held: 46, hold: 65, bell: 101 });
  assert.equal(TEXT.en.raceLost(lost), 'You: marker lost at turn 101 (held 46/65)');
  assert.equal(TEXT.ja.raceLost(lost), 'あなた：ターン 101 に未踏の印を失いました（46/65 まで守りました）');
  const { bell, ...old } = lost;
  assert.equal(TEXT.en.raceLost(old), 'You: marker lost (held 46/65)');
  assert.equal(TEXT.ja.raceLost(old), 'あなた：未踏の印を失いました（46/65 まで守りました）');
  // the council streak's line is unchanged
  assert.equal(TEXT.en.raceLost({ path: 'diplomacy', k: 1, need: 2 }), 'You: council streak lost (chosen 1/2)');
});

// fix-489 (reports/merge-queue-42.md D-merge-queue-42-1): with the race line sticky, the phone card's `dpl-cap` floor
// (fix-vfl59 upCard: the whole race line in the open card) must not add the card's scrollTop back — the race line no longer
// moves up with the body, so each wheel step raised the cap by what it scrolled (390x844: card 151–1767 vs main 151–542).
// A race line that scrolls with the body (no sticky: main's rule) still adds it. The browser half: fix-loop60-card.mjs C2/C3
// at 390x844 and fix-vfl59-check / fix-vfl59v-check (the phone caps unchanged).
test('fix-489: the phone card cap reads the sticky race line where it stands, without adding scrollTop', () => {
  const PL = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');
  assert.ok(PL.includes("const pinned = !!race && globalThis.getComputedStyle?.(race).position === 'sticky';"));
  assert.ok(PL.includes('race.getBoundingClientRect().bottom - ct + (pinned ? 0 : card.scrollTop) + 2'));
  assert.doesNotMatch(PL, /race\.getBoundingClientRect\(\)\.bottom - ct \+ card\.scrollTop/);
  // the rule's premise: the race line is the sticky one, right under the sticky header
  assert.ok(SRC.includes('#demo-goal > .dg-race{position:sticky;top:var(--dg-hh,0px)'));
});
