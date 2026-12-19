// fix-en-their (reports/loop-play68.md, inbox 2026-12-06-1435 last note): with two co-leaders the EN race line said
// "Borealis + Ember (science 3/3) — its win is being confirmed". Nations named together (TEXT.en.raceWith, "A + B") now
// take "their / they / them"; one nation keeps "its / it". The same rule for every EN line that takes grouped names:
// the chronicle's end lines and the result screen's "… before you did" / council lines. Japanese is unchanged.
// The fixture is fix-lp63's recorded look (Borealis and Ember at science 3/3 on the same turn, the player is Aster).
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';

const { raceModel, raceLine, TEXT } = H;
const F = JSON.parse(readFileSync(new URL('./fixtures/fix-lp63-race-g618-aster-t146.json', import.meta.url), 'utf8'));
const G = F.look;
/** The fixture with nation n's learn bells shifted to `bells`. */
const learns = (g, n, bells) => ({ ...g, science: { ...g.science, at: g.science.at.map((x, i) => (i === n ? bells : x)) } });

test('race line, two grouped nations (the recorded look): "their win is being confirmed"; JA unchanged', () => {
  const r = raceModel(G);
  assert.deepEqual([r.rival.nation, r.rival.with, r.rival.left], [1, [4], 0]);
  const en = raceLine(r, TEXT.en), ja = raceLine(r, TEXT.ja);
  assert.match(en, /^Race: \S+ \+ \S+ \(science 3\/3\) — their win is being confirmed · /);
  assert.doesNotMatch(en, /\bits win\b/);
  assert.match(ja, /^競争：\S+と\S+（科学 3\/3）勝ちを確かめています · /);
});

test('race line, one nation (only one of the two at the need): "its win is being confirmed"; JA the same words', () => {
  // Ember without its 3rd tech: Borealis alone is at the need
  const g4 = learns(G, 4, G.science.at[4].map((b, i) => (i === 2 ? null : b)));
  const one = { ...g4, science: { ...g4.science, known: g4.science.known.map((k, i) => (i === 4 ? 2 : k)) } };
  const r = raceModel(one);
  assert.deepEqual([r.rival.nation, r.rival.with ?? [], r.rival.left], [1, [], 0]);
  const en = raceLine(r, TEXT.en), ja = raceLine(r, TEXT.ja);
  assert.match(en, /^Race: \S+ \(science 3\/3\) — its win is being confirmed · /);
  assert.doesNotMatch(en, /\btheir win\b/);
  assert.match(ja, /^競争：\S+（科学 3\/3）勝ちを確かめています · /);
});

test('the EN words: one nation "it / its", grouped nations "they / their / them" — every line that takes grouped names', () => {
  const t = TEXT.en, one = 'Borealis', two = t.raceWith(['Borealis', 'Ember']), three = t.raceWith(['Borealis', 'Ember', 'Aster']);
  assert.equal(two, 'Borealis + Ember');
  assert.equal(t.raceRival(one, 'science 3/3', 0), 'Race: Borealis (science 3/3) — its win is being confirmed');
  assert.equal(t.raceRival(two, 'science 3/3', 0), 'Race: Borealis + Ember (science 3/3) — their win is being confirmed');
  assert.equal(t.raceRival(three, 'science 3/3', 0), 'Race: Borealis + Ember + Aster (science 3/3) — their win is being confirmed');
  // no pronoun in the other two forms: unchanged for both
  assert.equal(t.raceRival(two, 'science 2/3', 4), 'Race: Borealis + Ember (science 2/3) — about 4 turns to win');
  assert.equal(t.raceRival(two, 'science 2/3', null), 'Closest rival: Borealis + Ember (science 2/3)');
  // the chronicle's end lines
  assert.equal(t.chronEnd(one, 3, 20), 'Borealis won: it held 3 rival flag castles for 20 turns each. The game is over.');
  assert.equal(t.chronEnd(two, 3, 20), 'Borealis + Ember won: they held 3 rival flag castles for 20 turns each. The game is over.');
  assert.equal(t.chronEndSci(one, 3), 'Borealis won: it learned 3 techs first. The game is over.');
  assert.equal(t.chronEndSci(two, 3), 'Borealis + Ember won: they learned 3 techs first. The game is over.');
  assert.equal(t.chronEndEco(one), 'Borealis won: it completed its great work first. The game is over.');
  assert.equal(t.chronEndEco(two), 'Borealis + Ember won: they completed their great works first. The game is over.');
  assert.equal(t.chronEndExp(one, 65), 'Borealis won: it held the unexplored marker for 65 turns first. The game is over.');
  assert.equal(t.chronEndExp(two, 65), 'Borealis + Ember won: they held the unexplored marker for 65 turns first. The game is over.');
  assert.equal(t.chronEndDip(one, 2), 'Borealis won: the world council chose it at 2 councils in a row. The game is over.');
  assert.equal(t.chronEndDip(two, 2), 'Borealis + Ember won: the world council chose them at 2 councils in a row. The game is over.');
  // the result screen
  assert.equal(t.lostEco(one), 'Borealis completed its great work before you did.');
  assert.equal(t.lostEco(two), 'Borealis + Ember completed their great works before you did.');
  assert.equal(t.lostDip(one), 'The world council chose Borealis again and again: the other nations made it their leader.');
  assert.equal(t.lostDip(two), 'The world council chose Borealis + Ember again and again: the other nations made them their leaders.');
});

test('Japanese is unchanged: the same words for one nation and for grouped nations', () => {
  const t = TEXT.ja, one = 'ボレアリス', two = t.raceWith(['ボレアリス', 'エンバー']);
  assert.equal(two, 'ボレアリスとエンバー');
  assert.equal(t.raceRival(one, '科学 3/3', 0), '競争：ボレアリス（科学 3/3）勝ちを確かめています');
  assert.equal(t.raceRival(two, '科学 3/3', 0), '競争：ボレアリスとエンバー（科学 3/3）勝ちを確かめています');
});
