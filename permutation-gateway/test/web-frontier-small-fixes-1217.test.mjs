// small-fixes-1217 (r0ze 2026-12-17 19:57 ★ 1a): two small follow-ups that a unit test can read.
//   - D-verify-pr789-1: the War's goal card said its lake line per hour (「+1/時」) on its first paint, before app.mjs
//     turned the page's turn terms on. The card's own record says it is the War (`m.war`): goalhud warTerms reads that
//     too, so the first paint already says it per turn. Outside the War (no `m.war`, turn terms off) it is hourly as before.
//   - D-verify-pr793-1: clock.mjs warEnded is true on a result even while the war's length is not read yet (the comment
//     said false; the code is unchanged and is what this pins).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { TEXT, waterLines, warTerms } from '../demo/src/goalhud.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';

afterEach(() => { C.setTurnTerms(false); C.setWarLeft(null); C.setWarOver(null); });
const RULES = { farm: 3, mint: 2, fish: 1, fishMax: 3, fishReach: 2 };
const HOURLY = /\/h\b|\/時/, TURNS = /\/turn\b|\/ターン/;

test('warTerms: turn terms on, or the card is the War\'s; else false', () => {
  assert.equal(warTerms({}), false);
  assert.equal(warTerms(null), false);
  assert.equal(warTerms({ war: { left: 75 } }), true, 'the War\'s record before turn terms are on');
  C.setTurnTerms(true);
  assert.equal(warTerms({}), true);
});

test('waterLines: the War\'s first paint (turn terms not on yet) says the lake line per turn (EN and JA)', () => {
  for (const t of [TEXT.en, TEXT.ja]) {
    const water = { ...RULES, own: { lakes: 2, food: 2 } };
    const first = waterLines({ posted: true, water, war: { left: 75 } }, t);
    assert.match(first, TURNS); assert.doesNotMatch(first, HOURLY);
    // (the same as once turn terms are on)
    C.setTurnTerms(true);
    assert.equal(waterLines({ posted: true, water, war: { left: 75 } }, t), first);
    C.setTurnTerms(false);
    // (the classic demo: no war record, no turn terms — hourly, unchanged)
    const classic = waterLines({ posted: true, water }, t);
    assert.match(classic, HOURLY); assert.doesNotMatch(classic, TURNS);
  }
});

test('warEnded: a result makes it true while the war\'s length is not read yet; time-up needs the length', () => {
  C.setTurnTerms(true); C.setWarLeft(() => null);
  assert.equal(C.warEnded(), false, 'no result, length unread');
  C.setWarOver(() => true);
  assert.equal(C.warEnded(), true, 'a result, length unread');
  C.setTurnTerms(false);
  assert.equal(C.warEnded(), false, 'outside turn terms');
});
