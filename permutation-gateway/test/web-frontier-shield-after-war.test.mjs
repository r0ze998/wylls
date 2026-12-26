// shield-after-war (owner r0ze 2026-12-17 12:35 JST, Q-DM1217-2 (a ★), inbox 2026-12-17-1235-r0ze-ok-qdm1217-2.md): once the
// War is over (its result — Game Over before turn 75 — or time-up), the map's tooltip and the inspector's "Now" list say a
// shield's turns left: 「守られています（あと N ターン攻撃されません）」 / "Shielded (cannot be attacked for N more turns)",
// not "until turn 289", a turn the 75-turn war never reached. Both read people/activity.mjs activityText. DISPLAY ONLY: the
// shield rule is unchanged; the Village chip (「保護 あと N ターン」) and the in-war words of #788 are unchanged.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang, L } from '../../permutation-server/web/lang.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import { activityText, tileActivities } from '../../permutation-server/web/frontier/people/activity.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = f => readFileSync(new URL(f, WEB), 'utf8');
const war = left => { C.setTurnTerms(true); C.setWarLeft(() => left); };
afterEach(() => { C.setTurnTerms(false); C.setWarLeft(null); C.setWarOver(null); setLang('ja'); });

const SITE = until => ({ state: 1, faction: 2, garrison: 0, shieldUntilBell: until, wallItem0Bell: 0xffffffff, wallItem1Bell: 0xffffffff, pend0Bell: 0xffffffff, pend1Bell: 0xffffffff });
const shieldAt = (until, bell) => tileActivities({ prov: { sites: [7], siteMirror: [SITE(until)] } }, { bell }).get(7).find(a => a.kind === 'shield');

test('Q-DM1217-2: warEnded — the War\'s result or time-up; never during the war, outside the War or while unread', () => {
  war(75); assert.equal(C.warEnded(), false, 'the war is on');
  war(1); assert.equal(C.warEnded(), false, 'its last turn');
  war(0); assert.equal(C.warEnded(), true, 'time-up');
  war(8); C.setWarOver(() => true); assert.equal(C.warEnded(), true, 'Game Over with 8 match turns on the clock');
  C.setWarOver(() => { throw new Error('not read'); }); assert.equal(C.warEnded(), false, 'a hook that throws reads as not over');
  C.setWarOver(null);
  war(null); assert.equal(C.warEnded(), false, 'the war\'s length not read yet');
  C.setTurnTerms(false); C.setWarLeft(() => 0); C.setWarOver(() => true);
  assert.equal(C.warEnded(), false, 'the classic demo / a real world');
});

test('Q-DM1217-2: after time-up the map tip / inspector line says the turns left (JA + EN), not a turn number', () => {
  const a = shieldAt(289, 68);
  assert.equal(a.left, 221);
  war(0);
  setLang('ja');
  assert.equal(activityText(a), '守られています（あと 221 ターン攻撃されません）');
  setLang('en');
  assert.equal(activityText(a), 'Shielded (cannot be attacked for 221 more turns)');
  assert.equal(activityText(shieldAt(69, 68)), 'Shielded (cannot be attacked for 1 more turn)');
  assert.equal(activityText(shieldAt(1289, 68)), 'Shielded (cannot be attacked for 1,221 more turns)');
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    assert.doesNotMatch(activityText(a), /289/, `${lang}: no turn the war never reached`);
  }
});

test('Q-DM1217-2: after the War\'s result (Game Over before turn 75) too', () => {
  war(8); C.setWarOver(() => true);
  const a = shieldAt(332, 110);
  setLang('ja');
  assert.equal(activityText(a), '守られています（あと 222 ターン攻撃されません）');
  setLang('en');
  assert.equal(activityText(a), 'Shielded (cannot be attacked for 222 more turns)');
});

test('Q-DM1217-2: unchanged — during the war (#788), unread length, classic / real worlds, an older caller', () => {
  const a = shieldAt(290, 43);
  setLang('en');
  war(75);
  assert.equal(activityText(a), 'Shielded until the war ends (cannot be attacked)', '#788 in-war words');
  assert.equal(activityText(shieldAt(53, 43)), 'Shielded (cannot be attacked until turn 53)', 'a shield that ends inside the war');
  war(null);
  assert.equal(activityText(a), 'Shielded (cannot be attacked until turn 290)', 'war length not read yet');
  C.setTurnTerms(false); C.setWarLeft(() => 0); C.setWarOver(() => true);
  assert.equal(activityText(a), 'Shielded (cannot be attacked until turn 290)', 'classic demo / real world');
  setLang('ja');
  assert.equal(activityText(a), '保護中（ターン 290 まで攻撃されません）');
  war(0);
  assert.equal(activityText({ kind: 'shield', faction: 2, until: 290 }), '保護中（ターン 290 まで攻撃されません）', 'no `left`: the turn');
});

test('Q-DM1217-2: the source line, EN entries free of Japanese and account words; the chip is untouched', () => {
  const act = src('people/activity.mjs');
  assert.match(act, /: Number\.isInteger\(a\.left\) && a\.left > 0 && warEnded\(\) \? L`守られています（あと \$\{fmtNum\(a\.left\)\} ターン攻撃されません）`/);
  assert.match(src('screens/holding.mjs'), /L`保護 あと \$\{fmtNum\(turnsFor\(f\.shieldLeft\)\)\} ターン`/, 'the chip still says its count');
  setLang('en');
  for (const n of [1, 221]) {
    const v = L`守られています（あと ${n} ターン攻撃されません）`;
    assert.doesNotMatch(v, /[぀-ヿ㐀-鿿]|wallet|connect|sign[- ]?up/i, v);
  }
});
