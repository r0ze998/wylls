// fix-lp63 (reports/loop-play63.md BREAK-1; owner Q-LP63-1 (a), inbox 2026-12-05-2228): the race line's PLAYER half said
// "being confirmed" one turn after a rival reached the same goal. Loop-play63 k6: Ember learned its 3rd tech at 152, the
// player (Borealis) at 153 — 「あなた：科学 3/3（確かめています）」 / "You: science 3/3, being confirmed" — while the judge
// (Q-VP436-1 (b): the earliest learn bell wins, the same bell shares) gave Ember the win alone. Now the player's half shows
// the count only, no promise and no reason: 「あなた：科学 3/3」 / "You: science 3/3".
// The fixture is the seeded game the fix-lp63 grader found on main (grade.mjs game #618: Aster, turtle, seed 18, a
// researching player): Borealis and Ember learned their 3rd tech at 145, Aster at 146; result Borealis + Ember at 145.
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';

const { raceModel, raceLine, ownReachTurn, ownWinReached, reachTurnOf, TEXT } = H;

const F = JSON.parse(readFileSync(new URL('./fixtures/fix-lp63-race-g618-aster-t146.json', import.meta.url), 'utf8'));
const G = F.look;
/** The fixture with nation n's learn bells shifted to `bells`. */
const learns = (g, n, bells) => ({ ...g, science: { ...g.science, at: g.science.at.map((x, i) => (i === n ? bells : x)) } });

test('the recorded look: rivals at 145, the player at 146 — the judge gave the rivals alone', () => {
  assert.deepEqual([G.turn, G.player, G.result, G.science.reach], [146, 0, null, null]);
  assert.equal(ownWinReached(G), true);
  assert.equal(ownReachTurn(G), 146);
  assert.equal(reachTurnOf(G, 1, 'science'), 145);
  assert.equal(reachTurnOf(G, 4, 'science'), 145);
  assert.deepEqual([F.result.state, F.result.bell, F.result.nations], ['lost', 145, [1, 4]]);
});

test('BREAK-1 / Q-LP63-1 (a): the player\'s half shows the count only (EN + JA); the rivals\' half is unchanged', () => {
  const r = raceModel(G);
  assert.equal(r.you.path, 'science');
  assert.equal(r.you.late, true);
  const en = raceLine(r, TEXT.en), ja = raceLine(r, TEXT.ja);
  assert.ok(en.endsWith(' · You: science 3/3'), en);
  assert.ok(ja.endsWith(' · あなた：科学 3/3'), ja);
  assert.doesNotMatch(en, /You: [^·]*being confirmed/);
  assert.doesNotMatch(ja, /あなた：[^·]*確かめています/);
  // no reason text (owner chose (a) over (b))
  assert.doesNotMatch(en, /earlier|first/);
  assert.doesNotMatch(ja, /先に/);
  // the rivals still share a win being confirmed (they won)
  assert.match(en, /^Race: .+ \+ .+ \(science 3\/3\) — their win is being confirmed · /);   // (fix-en-their: two nations, "their")
  assert.match(ja, /勝ちを確かめています · /);
});

test('the same turn ties: the player shares the win and stays "being confirmed"', () => {
  const tie = learns(learns(G, 1, [79, 111, 146, null]), 4, [79, 111, 146, null]);
  const r = raceModel(tie);
  assert.equal(r.you.late, undefined);
  assert.ok(raceLine(r, TEXT.en).endsWith('You: science 3/3, being confirmed'));
  assert.ok(raceLine(r, TEXT.ja).endsWith('あなた：科学 3/3（確かめています）'));
});

test('a rival learning AFTER the player: unchanged (fix-loop49 drops the rival; the player is "being confirmed")', () => {
  const later = learns(learns(G, 1, [79, 111, 147, null]), 4, [79, 111, 147, null]);
  const r = raceModel(later);
  assert.equal(r.rival, null);
  assert.equal(raceLine(r, TEXT.en), 'You: science 3/3, being confirmed');
});

test('the judge\'s own posted reach counts: rivals judged at 145 → count only', () => {
  const judged = { ...G, science: { ...G.science, reach: { bell: 145, nations: [1, 4] } } };
  assert.ok(raceLine(raceModel(judged), TEXT.en).endsWith('You: science 3/3'));
});

test('LATE_PATHS: every path since fix-lp65 (owner Q-LP65-1 (a): a rival\'s earlier reach on ANY path; see fix-lp65 test)', () => {
  assert.ok(H.LATE_PATHS.has('science'));
  assert.equal(H.LATE_PATHS.size, 5);
});
