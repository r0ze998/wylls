// Q-LP49-3 (a) (owner r0ze 2026-12-04 09:02: all remaining questions = the recommended option; inbox
// 2026-12-03-0008-loop-play49-questions.md, reports/loop-play49.md BREAK-1). The council card's rule text said "Nations
// you attack will not vote for you" / 「あなたが攻めた国は、あなたに票を入れません」 — not the rule: the council's opinion
// nets aid against losses (screens/demodiplo.mjs opinionOf), and in loop-play49 Aster voted for the player at +20 after
// the player had taken its castle. Option (a) changes the words only — attacked nations like you less (−1 for every 25
// troops, −12 a castle, over 60 turns) and aid wins them back — with the numbers read from the record's rules. The rule
// itself (Q-DIP2-9 / Q-FDIP-2) is not touched. Key-free: pure calls, no socket, nothing signed.
// (ui-trim-1217, owner r0ze 2026-12-17: the council's long explanation became one line with the win condition — the
//  favour/attack sentence is no longer on the card at all, so it can say nothing wrong; the rule's numbers are tested below)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import * as D from '../screens/demodiplo.mjs';

const { TEXT } = H;
const R = D.DEMO_DIPLOMACY;

test('Q-LP49-3 (a) + ui-trim-1217: the card never says attacked nations never vote for you — no favour/attack sentence at all (EN + JA)', () => {
  assert.equal(TEXT.en.dipFavourRule, undefined); assert.equal(TEXT.ja.dipFavourRule, undefined);
  assert.equal(H.dipAttackRule, undefined);
  const hud = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(hud, /will not vote for you|あなたが攻めた国は、あなたに票を入れません|Nations you attack like you less|あなたが攻めた国は、あなたを嫌います/);
  for (const l of ['en', 'ja']) assert.doesNotMatch(TEXT[l].dipRule(3, 2), /\bAI\b|season|シーズン/i);
});

test('Q-LP49-3 (a): the rule itself — what opinionOf does to a nation you attacked', () => {
  assert.deepEqual([R.lossPerOpinion, R.castleOpinion, R.opinionWindow], [25, 12, 60]);
  const st = D.createDiplomacy(R);
  st.start = 0;
  // the player (2) kills 50 of Aster's (0) troops and takes one of its flag castles at turn 10
  D.recordLoss(st, 10, 2, 0, 50);
  D.recordCastle(st, 10, 2, 0);
  assert.equal(D.opinionOf(st, 0, 2, 20), -2 - 12, '−1 per 25 troops, −12 for the castle');
  assert.equal(D.opinionOf(st, 0, 2, 10 + R.opinionWindow), 0, 'forgotten after the window');
});
