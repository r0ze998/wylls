// war-turn-dial — owner r0ze 2026-12-13 08:01 JST (inbox 2026-12-13-0801-r0ze-all-approved.md §4.1): in the war
// (`?war=1`) the turn dial showed the sample world's own turn (43, then 44 right after the first village) instead of the
// MATCH turn. Display only, no rule change: the war's page says T = turn − posted — the dial as "T/75", 「開始前」 /
// "Before start" until the first village — on the dial, its card and every line that names a turn; the classic demo and
// every other page say the world's turn as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ST from '../../permutation-server/web/frontier/seasonterms.mjs';
import * as APP from '../../permutation-server/web/frontier/app.mjs';
import { L, Lh, fmtNum, setLang, isTurnSlot, turnSlots, setTurnSlot } from '../../permutation-server/web/lang.mjs';
import { setMatch, matchState, matchTurnOf, turnNo, matchChip, chipMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { renderDialCard } from '../../permutation-server/web/frontier/hud/dialcard.mjs';
import { tollText } from '../../permutation-server/web/frontier/intro/title.mjs';
import { matchTurn, turnsLeft, warRecord, DEMO_WAR } from '../screens/demowar.mjs';
import { warMatch, warStripModel } from '../demo/src/goalhud.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const text = m => [].concat(m).join('').replace(/<[^>]+>/g, '');
const POSTED = 43;   // the sample world's turn when the first village is founded (the fixture stands at 40)
const chipAt = (bell, secondsLeft = 372) => ({ bell, secondsLeft, beforeGenesis: false, ended: false });
/** The goal record's war part at world turn `bell` (liveworld.mjs: DW.warRecord(WAR, b, GOAL.posted, …)). */
const goalAt = (bell, posted) => ({ turn: bell, posted, player: 2, war: warRecord(DEMO_WAR, bell, posted) });

test('the page\'s match comes from the goal record: posted and the war\'s length, nothing worked out twice', () => {
  assert.deepEqual(warMatch(goalAt(42, null), true), { known: true, posted: null, of: 75 }, 'before the first village');
  assert.deepEqual(warMatch(goalAt(80, POSTED), true), { known: true, posted: POSTED, of: 75 });
  assert.deepEqual(warMatch(null, true), { known: false }, 'the war\'s page before its record is read');
  assert.equal(warMatch(null, false), null, 'the classic page');
  assert.equal(warMatch({ turn: 80, posted: POSTED, player: 2 }, false), null, 'a classic goal record: no match');
  assert.equal(warMatch({ turn: 80, posted: POSTED, player: 2 }, true), null, 'a record without a war is no war, whatever the address');
  // the page's T is the war's own (demowar.mjs matchTurn — the war strip's count)
  for (const b of [POSTED, POSTED + 1, POSTED + 37, POSTED + 75, POSTED + 90]) {
    const g = goalAt(b, POSTED), m = warMatch(g, true);
    assert.equal(matchTurnOf(b, m), matchTurn(b, POSTED));
    assert.equal(matchTurnOf(b, m), g.war.T);
    assert.equal(matchTurnOf(b, m), warStripModel({ ...g, paths: ['territory'], need: 3, progress: [], castles: [] })?.T ?? g.war.T);
    assert.equal(Math.min(75, matchTurnOf(b, m)) + turnsLeft(b, POSTED), 75, 'the dial\'s T and the strip\'s turns left make the match');
  }
  assert.equal(matchTurnOf(POSTED - 1, { known: true, posted: POSTED, of: 75 }), null, 'a turn before the match has no match turn');
  assert.equal(matchTurnOf(50, null), null);
  // goalhud tells the page on each read of the record, and at once on the war's page
  const hud = src('../demo/src/goalhud.mjs');
  assert.match(hud, /\n      last = live\?\.goal \? live\.goal\(\) : null;\n(?:      \/\/[^\n]*\n)*      if \(setMatch\(warMatch\(last\)\)\) invalidate\?\.\('all'\);\n/);
  assert.match(hud, /\n  setMatch\(warMatch\(null\)\);/);
});

test('the dial: war before the first village, T0, T37, T75; the classic dial the world\'s turn (EN/JA)', () => {
  const { chipText, dialParts, dialMarkup, overChip } = APP;
  try {
    ST.setTermsPace(() => 1);
    // ---- classic: no match, the world's own turn, as before
    assert.equal(setMatch(null), false);
    assert.equal(matchState(), null);
    setLang('en');
    assert.equal(matchChip(chipAt(43)).match, undefined);
    assert.equal(chipText(matchChip(chipAt(43))), 'Turn 43 · 6:12 left');
    assert.equal(chipText(matchChip(chipAt(1034))), 'Turn 1,034 · 6:12 left');
    assert.deepEqual(dialParts(matchChip(chipAt(44))), { label: 'Turn', num: '44', left: '6:12' });
    setLang('ja');
    assert.equal(chipText(matchChip(chipAt(43))), 'ターン 43 · 残り 6:12');
    // ---- the war's page before its record is read: no turn yet (never the world's 43)
    assert.equal(setMatch({ known: false }), true);
    setLang('en');
    assert.equal(chipText(matchChip(chipAt(43))), 'Turn —');
    assert.deepEqual(dialParts(matchChip(chipAt(43))), { label: 'Turn', num: '—', left: '' });
    // ---- before the first village
    assert.equal(setMatch({ posted: null, of: 75 }), true);
    assert.equal(setMatch({ posted: null, of: 75 }), false, 'told again: nothing changed');
    assert.deepEqual(chipMatch(matchChip(chipAt(42))), { state: 'before' });
    assert.equal(chipText(matchChip(chipAt(42))), 'Turn — · Before start');
    assert.deepEqual(dialParts(matchChip(chipAt(42))), { label: 'Turn', num: '—', left: 'Before start' });
    assert.equal(text(dialMarkup(matchChip(chipAt(42)))), 'Turn — · Before start', 'the element reads chipText');
    assert.match([].concat(dialMarkup(matchChip(chipAt(42)))).join(''), /<span class="dial-num">—<\/span>.*<span class="dial-left">Before start<\/span>$/);
    setLang('ja');
    assert.equal(chipText(matchChip(chipAt(42))), 'ターン — · 開始前');
    assert.deepEqual(dialParts(matchChip(chipAt(42))), { label: 'ターン', num: '—', left: '開始前' });
    assert.equal(text(dialMarkup(matchChip(chipAt(42)))), 'ターン — · 開始前');
    // ---- the match: T0 right after the first village (the world's 43), T37, T75
    assert.equal(setMatch({ posted: POSTED, of: 75 }), true);
    for (const [bell, T] of [[POSTED, 0], [POSTED + 1, 1], [POSTED + 37, 37], [POSTED + 75, 75]]) {
      const chip = matchChip(chipAt(bell));
      assert.deepEqual(chipMatch(chip), { state: 'on', T, of: 75, text: `${T}/75` });
      setLang('en');
      assert.equal(chipText(chip), `Turn ${T}/75 · 6:12 left`);
      assert.deepEqual(dialParts(chip), { label: 'Turn', num: `${T}/75`, left: '6:12' });
      assert.equal(text(dialMarkup(chip)), `Turn ${T}/75 · 6:12 left`);
      setLang('ja');
      assert.equal(chipText(chip), `ターン ${T}/75 · 残り 6:12`);
      assert.deepEqual(dialParts(chip), { label: 'ターン', num: `${T}/75`, left: '6:12' });
      assert.equal(text(dialMarkup(chip)), `ターン ${T}/75 · 残り 6:12`);
    }
    // the world goes on under a match that is over: the dial stands at 75/75, and at the result's turn once there is one
    assert.equal(chipText(matchChip(chipAt(POSTED + 90))), 'ターン 75/75 · 残り 6:12');
    setLang('en');
    assert.equal(chipText(overChip(matchChip(chipAt(POSTED + 90)), { state: 'lost', bell: POSTED + 75 })), 'Turn 75/75 · Game Over');
    assert.equal(chipText(overChip(matchChip(chipAt(POSTED + 90)), { state: 'won', bell: POSTED + 52 })), 'Turn 52/75 · Game Over');
    assert.deepEqual(dialParts(overChip(matchChip(chipAt(POSTED + 90)), { state: 'won', bell: POSTED + 52 })), { label: 'Turn', num: '52/75', left: 'Over' });
    // on a faster clock the real-time tail stays on a running dial, and "Before start" has none
    ST.setTermsPace(() => 50);
    assert.match(chipText(matchChip(chipAt(POSTED + 5))), /^Turn 5\/75 · 6:12 left \(about \d+ seconds in real time\)$/);
    assert.match([].concat(dialMarkup(matchChip(chipAt(POSTED + 5)))).join(''), /dial-real/);
    setMatch({ posted: null, of: 75 });
    assert.doesNotMatch([].concat(dialMarkup(matchChip(chipAt(42)))).join(''), /dial-real|real time/);
  } finally { ST.setTermsPace(() => 1); setMatch(null); setLang('ja'); }
});

test('the dial\'s card says the same', () => {
  try {
    setLang('en');
    setMatch({ posted: null, of: 75 });
    assert.match(text(renderDialCard(matchChip(chipAt(42)))), /Turn —\s*Before start/);
    setMatch({ posted: POSTED, of: 75 });
    assert.match(text(renderDialCard(matchChip(chipAt(POSTED + 37)))), /Turn 37\/75\s*Next turn in\s*6:12/);
    assert.match(text(renderDialCard({ ...matchChip(chipAt(POSTED + 75)), over: true })), /Turn 75\/75\s*Game Over/);
    setMatch(null);
    assert.match(text(renderDialCard(matchChip(chipAt(80)))), /Turn 80\s*Next turn in\s*6:12/, 'classic: the world\'s turn');
  } finally { setMatch(null); setLang('ja'); }
});

test('the lines that name a turn say the match turn in the war, and the world\'s turn everywhere else', () => {
  const lines = bell => [tollText(bell), L`ターン ${fmtNum(bell)} のまとめ：${'村 1'}`, L`戦いはありませんでした（ターン ${fmtNum(bell)}）`, L`第${fmtNum(bell)}ターンまでを確認済みにしました`, text(Lh`ターン ${fmtNum(bell)} に到着`)];
  try {
    setLang('ja');
    assert.equal(setMatch(null), false);
    assert.deepEqual(lines(48), ['ターン 48', 'ターン 48 のまとめ：村 1', '戦いはありませんでした（ターン 48）', '第48ターンまでを確認済みにしました', 'ターン 48 に到着'], 'classic');
    setMatch({ posted: POSTED, of: 75 });
    assert.deepEqual(lines(48), ['ターン 5', 'ターン 5 のまとめ：村 1', '戦いはありませんでした（ターン 5）', '第5ターンまでを確認済みにしました', 'ターン 5 に到着']);
    assert.equal(tollText(POSTED), 'ターン 0', 'the first village\'s turn is turn 0 of the match');
    assert.equal(tollText(POSTED - 2), 'ターン —', 'a turn before the match has no match turn');
    setLang('en');
    assert.equal(tollText(48), 'Turn 5', 'the English follows the same place');
    assert.equal(L`ターン ${fmtNum(48)} のまとめ：${'1 village update'}`, 'Turn 5 in brief: 1 village update');
    setLang('ja');
    // a count of turns, a time, a word, a turn already said: as given
    assert.equal(L`あと ${fmtNum(48)} ターンで土地を手放し始めます`, 'あと 48 ターンで土地を手放し始めます');
    assert.equal(L`${fmtNum(48)}ターン守り切りました`, '48ターン守り切りました');
    assert.equal(L`次のターン${'6:12'}`, '次のターン6:12');
    assert.equal(L`到着はターン ${'—'}`, '到着はターン —');
    assert.equal(L`ターン ${'5/75'} · 残り ${'6:12'}`, 'ターン 5/75 · 残り 6:12', 'the dial\'s own "T/75" is not counted down a second time');
    assert.equal(L`到着候補：ターン ${48}〜${50}`, '到着候補：ターン 5〜7', 'a range');
    // turnNo, the goal card's own lines (demo/src/goalhud.mjs tables)
    assert.equal(turnNo(48), '5'); assert.equal(turnNo('48'), '5'); assert.equal(turnNo('1,043'), '1,000'); assert.equal(turnNo(40), '—');
    assert.equal(turnNo('—'), '—'); assert.equal(turnNo(null), null); assert.equal(turnNo('5/75'), '5/75');
    setMatch(null);
    assert.equal(turnNo(48), 48, 'no match: the value itself, untouched'); assert.equal(turnNo('1,043'), '1,043');
    assert.equal(L`ターン ${fmtNum(48)} のまとめ：${'村 1'}`, 'ターン 48 のまとめ：村 1', 'and the page\'s lines are the world\'s again');
  } finally { setMatch(null); setTurnSlot(null); setLang('ja'); }
});

test('which places of a text name a turn', () => {
  assert.equal(isTurnSlot('（ターン ', '）'), true);
  assert.equal(isTurnSlot('第', 'ターンまで'), true);
  assert.equal(isTurnSlot('第 ', ' ターン'), true);
  assert.equal(isTurnSlot('第', '〜'), true);
  assert.equal(isTurnSlot('〜', 'ターンの記録'), true);
  assert.equal(isTurnSlot('〜', '', true), true, 'a range\'s end after a turn');
  assert.equal(isTurnSlot('〜', '', false), false);
  assert.equal(isTurnSlot('あと ', ' ターンで'), false, 'a count of turns');
  // (verify-war-turn-dial: the castle panel's line of a march that has arrived — conquest.mjs — printed the world's turn)
  assert.equal(isTurnSlot('到着のターン（', '）は決着済みです。'), true);
  assert.equal(isTurnSlot(' ターン（', '）続けて保つと'), false, 'a count\'s length in minutes');
  assert.match(src('../../permutation-server/web/frontier/screens/conquest.mjs'), /L`到着のターン（\$\{fmtNum\(r\.arriveBell \?\? 0\)\}）は決着済みです。/);
  assert.equal(isTurnSlot('ターン', 'で旗を立てられます'), false, 'a time after 「ターン」 without the space (proto: clockOf)');
  assert.equal(isTurnSlot('第 ', ' 回：'), false, 'a round, not a turn');
  assert.equal(isTurnSlot('兵 ', '）'), false);
  const strings = Object.assign(['', 'の砦へ：ターン ', ' に到着、兵 ', ''], { raw: [] });
  assert.deepEqual(turnSlots(strings), [1]);
  // the goal card's own tables name a turn through turnNo (no bare `turn ${turn}` left in them)
  const hud = src('../demo/src/goalhud.mjs');
  assert.doesNotMatch(hud, /(?:[Tt]urn|ターン) \$\{(?:turn|next|wins|l\.bell|num\(turn\))\}/);
  assert.ok((hud.match(/(?:[Tt]urn|ターン) \$\{turnNo\(/g) ?? []).length >= 90);
  // and the page applies the match to the dial's chip in both places that draw it
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /overChip\(stoppedChip\(matchChip\(bellChip\(FS\.clock, now\)\), FS\.worldEnded\), FS\.demoEnded\)/);
  assert.match(app, /dialMarkup\(FS\.clock \? stoppedChip\(matchChip\(bellChip\(FS\.clock, now\)\), FS\.worldEnded\) : null\)/);
  assert.match(app, /const chipNow = FS\.clock \? matchChip\(bellChip\(FS\.clock, now\)\) : null;/);
});

// verify-war-turn-dial (Q-WTD-1 ★(a) "no countdown"): before the first village the dial said "Before start" over a ring
// that still drained and turned amber with every turn of the sample world, and the English words ran onto its stroke.
test('before the war\'s first village the dial\'s ring counts nothing down either', () => {
  const app = src('../../permutation-server/web/frontier/app.mjs'), css = src('../../permutation-server/web/frontier/frontier.css');
  // the tick's own test: the dial's state of the meter it draws (hud.bellModel is a chip with `frac` and `urgency`)
  assert.match(app, /\n    const wait = !over && \['unknown', 'before'\]\.includes\(chipMatch\(matchChip\(m\)\)\?\.state\);\n    const urgency = over \|\| wait \? 'calm' : m\.urgency;\n/);
  assert.match(app, /setProperty\('--f', over \? '0\.000' : wait \? '1\.000' : m\.frac\.toFixed\(3\)\);/, 'the ring stands empty (--f 1: nothing of the arc drawn)');
  assert.match(app, /if \(\(pill\.dataset\.wait \?\? ''\) !== \(wait \? '1' : ''\)\) pill\.dataset\.wait = wait \? '1' : '';/);
  assert.match(css, /\n\.dial\[data-wait="1"\] \.dial-left \{ font-size: 11px; letter-spacing: -\.01em; \}\n/, 'and "Before start" stays inside it');
  assert.match(css, /\.dial-arc \{[^}]*stroke-dashoffset: calc\(var\(--f, 0\) \* 100px\)/, '--f 1 is the empty ring');
  const meter = (bell, extra = {}) => ({ bell, secondsLeft: 40, beforeGenesis: false, ended: false, frac: 0.93, urgency: 'warn', ...extra });
  const waits = m => ['unknown', 'before'].includes(chipMatch(matchChip(m))?.state);
  try {
    setMatch(null);
    assert.equal(waits(meter(42)), false, 'the classic demo, a real world: the ring as it was');
    setMatch({ known: false });
    assert.equal(waits(meter(42)), true, 'the war\'s record not read yet');
    setMatch({ posted: null, of: 75 });
    assert.equal(waits(meter(42)), true, 'no first village yet');
    assert.equal(waits({ bell: null, secondsLeft: null, frac: 0, urgency: 'calm' }), false, 'no clock: nothing to say');
    setMatch({ posted: POSTED, of: 75 });
    assert.equal(waits(meter(POSTED)), false, 'the match is on: the ring drains with its turns');
    assert.equal(waits(meter(POSTED + 80)), false);
  } finally { setMatch(null); setTurnSlot(null); }
});
