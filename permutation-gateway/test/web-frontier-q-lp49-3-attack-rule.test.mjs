// Q-LP49-3 (a) (owner r0ze 2026-12-04 09:02: all remaining questions = the recommended option; inbox
// 2026-12-03-0008-loop-play49-questions.md, reports/loop-play49.md BREAK-1). The council card's rule text said "Nations
// you attack will not vote for you" / 「あなたが攻めた国は、あなたに票を入れません」 — not the rule: the council's opinion
// nets aid against losses (screens/demodiplo.mjs opinionOf), and in loop-play49 Aster voted for the player at +20 after
// the player had taken its castle. Option (a) changes the words only — attacked nations like you less (−1 for every 25
// troops, −12 a castle, over 60 turns) and aid wins them back — with the numbers read from the record's rules. The rule
// itself (Q-DIP2-9 / Q-FDIP-2) is not touched. Key-free: pure calls, no socket, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT, dipAttackRule } from '../demo/src/goalhud.mjs';
import * as D from '../screens/demodiplo.mjs';

const R = D.DEMO_DIPLOMACY;

test('Q-LP49-3 (a): the favour rule no longer says attacked nations never vote for you (EN + JA)', () => {
  const en = TEXT.en.dipFavourRule(R.favourPerVote, R.maxSpend, R), ja = TEXT.ja.dipFavourRule(R.favourPerVote, R.maxSpend, R);
  assert.doesNotMatch(en, /will not vote for you/);
  assert.doesNotMatch(ja, /あなたが攻めた国は、あなたに票を入れません/);
  assert.match(en, /Nations you attack like you less: −1 for every 25 troops they lose to you and −12 for each flag castle you take from them \(over the last 60 turns\)\. Aid wins them back\.$/);
  assert.match(ja, /あなたが攻めた国は、あなたを嫌います：その国があなたに失った兵25ごとに好き度 −1、あなたが取った旗の城1つごとに −12（最近60ターンの分）。荷を届ければ、取り戻せます。$/);
  // the sentence before it is unchanged
  assert.match(en, new RegExp(`^Earn favour by sending aid .* At a council, ${R.favourPerVote} favour buys one more vote for you, or one vote against a rival \\(at most ${R.maxSpend} a council\\)\\. `));
  for (const s of [en, ja]) assert.doesNotMatch(s, /\bAI\b|season|シーズン/i);
});

test('Q-LP49-3 (a): the numbers in the words are the rule\'s — what opinionOf does to a nation you attacked', () => {
  assert.deepEqual([R.lossPerOpinion, R.castleOpinion, R.opinionWindow], [25, 12, 60]);
  const st = D.createDiplomacy(R);
  st.start = 0;
  // the player (2) kills 50 of Aster's (0) troops and takes one of its flag castles at turn 10
  D.recordLoss(st, 10, 2, 0, 50);
  D.recordCastle(st, 10, 2, 0);
  assert.equal(D.opinionOf(st, 0, 2, 20), -2 - 12, '−1 per 25 troops, −12 for the castle');
  assert.equal(D.opinionOf(st, 0, 2, 10 + R.opinionWindow), 0, 'forgotten after the window');
  // the text follows a record's own numbers, and an older record without them reads the demo's
  assert.match(dipAttackRule({ lossPerOpinion: 40, castleOpinion: 8, opinionWindow: 30 }, 'en'), /every 40 troops .* −8 for each flag castle .* last 30 turns/);
  assert.equal(dipAttackRule({}, 'ja'), dipAttackRule(R, 'ja'));
  assert.equal(dipAttackRule(undefined, 'en'), dipAttackRule(R, 'en'));
});
