// war-shield-label (owner r0ze 2026-12-17 09:27 JST, Q-LPT-9 (a ★), inbox 2026-12-17-0927-r0ze-ok-qlpt8-9.md): in the War
// the shield only says "until the war ends" / 「戦争の終わりまで」. The founding shield is 288 turns (48 game hours), the war 75,
// so every shield in the War outlasts it. THE 288-TURN RULE IS UNCHANGED — words only.
//  - the Village drawer: the chip "Shielded until the war ends" / 「戦争の終わりまで守られています」 and the facts row
//    "Shield: Until the war ends" / 「保護：戦争の終わりまで」 (screens/holding.mjs);
//  - the map's tooltip and the inspector's "Now" list: "Shielded until the war ends (cannot be attacked)" instead of
//    "Shielded (cannot be attacked until turn 247)" — a turn the 75-turn war never reaches (people/activity.mjs).
// Not a lie anywhere: a shield that ends inside the war keeps its count; once the war is over (time-up, 0 turns left) and
// while the war's length is not read yet the count/turn stays (clock.mjs shieldPastWar). Classic and real worlds unchanged.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang, L } from '../../permutation-server/web/lang.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import { activityText, tileActivities } from '../../permutation-server/web/frontier/people/activity.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = f => readFileSync(new URL(f, WEB), 'utf8');
const T = n => n * C.BELL_SECS;
const war = left => { C.setTurnTerms(true); C.setWarLeft(() => left); };
afterEach(() => { C.setTurnTerms(false); C.setWarLeft(null); C.setWarOver(null); setLang('ja'); });

test('Q-LPT-9: shieldPastWar — in the War a shield that outlasts the war; never after time-up, outside the War or unread', () => {
  war(75);
  assert.equal(C.shieldPastWar(T(288)), true, 'the founding shield in a 75-turn war');
  assert.equal(C.shieldPastWar(T(76)), true);
  assert.equal(C.shieldPastWar(T(75)), false, 'ends on the war\'s last turn: the count stays');
  assert.equal(C.shieldPastWar(T(12)), false, 'a shield that ends inside the war keeps its count');
  war(1);
  assert.equal(C.shieldPastWar(T(214)), true, 'the war\'s last turn');
  war(0);
  assert.equal(C.shieldPastWar(T(213)), false, 'time-up: the war is over, "until the war ends" would not be true');
  war(null);
  assert.equal(C.shieldPastWar(T(288)), false, 'the war\'s length not read yet');
  C.setTurnTerms(false); C.setWarLeft(() => 75);
  assert.equal(C.shieldPastWar(T(288)), false, 'the classic demo / a real world');
  assert.equal(C.shieldPastWar(T(288), 75), false, 'outside turn terms whatever the left');
});

const SITE = (shieldUntilBell) => ({ state: 1, faction: 2, garrison: 0, shieldUntilBell, wallItem0Bell: 0xffffffff, wallItem1Bell: 0xffffffff, pend0Bell: 0xffffffff, pend1Bell: 0xffffffff });
const shieldAt = (until, bell) => tileActivities({ prov: { sites: [7], siteMirror: [SITE(until)] } }, { bell }).get(7).find(a => a.kind === 'shield');

test('Q-LPT-9: the map tooltip / inspector line — "until the war ends" in the War, the turn elsewhere and after time-up', () => {
  const a = shieldAt(290, 43);
  assert.deepEqual(a, { kind: 'shield', faction: 2, until: 290, left: 247 });
  war(75);
  setLang('ja');
  assert.equal(activityText(a), '戦争の終わりまで守られています（攻撃されません）');
  setLang('en');
  assert.equal(activityText(a), 'Shielded until the war ends (cannot be attacked)');
  // a shield that ends inside the war: its turn, as before
  const short = shieldAt(53, 43);
  assert.equal(activityText(short), 'Shielded (cannot be attacked until turn 53)');
  // time-up (0 turns left): the turns left (shield-after-war, Q-DM1217-2 (a), web-frontier-shield-after-war.test.mjs);
  // the classic demo / a real world: the turn, as before
  war(0);
  assert.equal(activityText(a), 'Shielded (cannot be attacked for 247 more turns)');
  C.setTurnTerms(false); C.setWarLeft(() => 75);
  assert.equal(activityText(a), 'Shielded (cannot be attacked until turn 290)');
  setLang('ja');
  assert.equal(activityText(a), '保護中（ターン 290 まで攻撃されません）');
  // an activity built without `left` (an older caller) keeps the turn
  war(75);
  assert.equal(activityText({ kind: 'shield', faction: 2, until: 290 }), '保護中（ターン 290 まで攻撃されません）');
});

test('Q-LPT-9: the Village drawer chip and facts row say the words (source) and their EN; the old words are gone', () => {
  const h = src('screens/holding.mjs');
  assert.match(h, /chip\(turnTermsOn\(\) \? \(shieldPastWar\(f\.shieldLeft\) \? L`戦争の終わりまで守られています` : L`保護 あと \$\{fmtNum\(turnsFor\(f\.shieldLeft\)\)\} ターン`\) : `\$\{L`保護 あと \$\{countdown\(f\.shieldLeft\)\}`\}\$\{realTail\(f\.shieldLeft\)\}`/);
  assert.match(h, /row\(L`保護`, shieldPastWar\(f\.shieldLeft\) \? L`戦争の終わりまで` : turnTermsOn\(\) \? L`残り \$\{fmtNum\(turnsFor\(f\.shieldLeft\)\)\} ターン` : L`残り \$\{countdown\(f\.shieldLeft\)\}`\)/);
  for (const f of ['screens/holding.mjs', 'people/activity.mjs', '../lang/en-frontier.mjs']) {
    assert.doesNotMatch(src(f), /この戦争のあいだ保護|この戦争のあいだずっと|Shielded for this war|For this whole war/, f);
  }
  setLang('en');
  const out = [L`戦争の終わりまで守られています`, L`戦争の終わりまで`, L`戦争の終わりまで守られています（攻撃されません）`];
  assert.deepEqual(out, ['Shielded until the war ends', 'Until the war ends', 'Shielded until the war ends (cannot be attacked)']);
  for (const v of out) assert.doesNotMatch(v, /[぀-ヿ㐀-鿿]|wallet|connect|sign[- ]?up/i, v);
  // the count in the War and the clock elsewhere: unchanged
  assert.equal(L`保護 あと ${12} ターン`, 'Shielded for 12 turns');
  assert.equal(L`保護 あと ${'3:59:59'}`, 'Shielded for 3:59:59');
});

// (verify-pr788, D-verify-pr788-1) the War's result before its 75th turn ("Turn 65/75 · Game Over": a nation won or the
// player lost) ends the war too: measured in the browser, the chip, row and map tip said "until the war ends" with 8 match
// turns still on the clock after Game Over. The count stays then, as after time-up.
test('Q-LPT-9: after the War has its result (Game Over before turn 75) the shield keeps its count', () => {
  war(8);
  assert.equal(C.shieldPastWar(T(222)), true, 'before the result');
  C.setWarOver(() => true);
  assert.equal(C.shieldPastWar(T(222)), false, 'Game Over with 8 match turns on the clock');
  const a = shieldAt(332, 110);
  setLang('en');
  assert.equal(activityText(a), 'Shielded (cannot be attacked for 222 more turns)', 'shield-after-war: the turns left');
  C.setWarOver(() => { throw new Error('not read'); });
  assert.equal(C.shieldPastWar(T(222)), true, 'a hook that throws reads as not over');
  C.setWarOver(null);
  assert.equal(C.shieldPastWar(T(222)), true);
  const app = src('app.mjs');
  assert.match(app, /\n  setWarOver\(\(\) => !!demoEnded\(FS\)\);\n  setWarLeft\(\(\) => warTurnsLeftOf\(matchState\(\), FS\.nowBell\)\);/);
});
