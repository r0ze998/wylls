// bug-hunt-goalhud-2: goalhud.mjs defects left by stacked fixes (the walletless demo's goal card).
//
//   BH2-R  the race line after the player's marker win: ownReachTurn had no turn for the exploration path until the judge
//          posted its `reach` (the judge runs a turn or two after the turn; the record's `held` already counts them), so
//          raceModel's turn order (fix-loop49 / fix-436 / Q-VP436-1 (b)) was skipped and a rival whose castles reached
//          LATER than the player's hold was named "its win is being confirmed" — the judge (demoexplore.mjs judge:
//          reach = {bell: since + holdBells}; demowin firstWin: the earliest bell) gives the player the win alone.
//          The council path has no such window: demodiplo.mjs session sets the streak and `reach` together.
//   BH2-C  the chronicle's end line for a result on two paths at one turn said "The game is over." twice, and the Japanese
//          was joined with a space between sentences (everywhere else in the file Japanese joins with '').
//   BH2-P  the card's press guard: a first tap's 400 ms timer cleared the hold of a second tap made within it (one timer now)
//   BH2-Q  one poll at a time: the 700 ms tick and the orders' `await poll()` could overlap and finish out of order
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { raceModel, raceLine, ownReachTurn, ownWinReached, reachTurnOf, goalEvents, oneAtATime, TEXT } from '../demo/src/goalhud.mjs';

const GOAL = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

/** A record: the player (0) has held the marker since turn 70 (hold 65: reached at 135, not judged yet); rival 1 holds 3/3 castles reached at `reachAt`. */
function rec({ reachAt, turn = 137, held = turn - 70, reach = null, holder = 0 }) {
  const ks = [{ p: 0, q: 0, tile: 1, from: reachAt - 40, longAt: reachAt - 20 }, { p: 1, q: 0, tile: 1, from: reachAt - 36, longAt: reachAt - 16 }, { p: 2, q: 0, tile: 1, from: reachAt - 20, longAt: reachAt }];
  return { posted: 10, turn, player: 0, need: 3, rules: { holdBells: 20, perNation: 1 }, castles: [], favours: [0, 0, 0, 0, 0, 0],
    progress: [{ nation: 1, held: 3, own: 0, captured: 3, capturedLong: 3, reachAt, castles: ks }],
    exploration: { rules: { holdBells: 65, minTroops: 100 }, start: 20, holder, held, since: 70, reach, recent: [] } };
}

test('BH2-R: a rival whose castles reached after the player\'s marker hold is not named (the judge gives the player the win alone)', () => {
  const g = rec({ reachAt: 136 });
  assert.equal(ownWinReached(g), true);
  assert.equal(ownReachTurn(g), 135, 'since 70 + hold 65');
  const r = raceModel(g);
  assert.equal(r.rival, null, raceLine(r, TEXT.en));
  assert.doesNotMatch(raceLine(r, TEXT.en), /its win is being confirmed/);
});

test('BH2-R: a rival at the same turn still ties and stays named; the judge\'s own reach wins over the estimate', () => {
  const r = raceModel(rec({ reachAt: 135 }));
  assert.equal(r.rival?.nation, 1);
  assert.match(raceLine(r, TEXT.en), /its win is being confirmed/);
  // the judge posted: its bell, as before
  assert.equal(reachTurnOf(rec({ reachAt: 136, reach: { bell: 135, nations: [0] } }), 0, 'exploration'), 135);
  // another nation holding, or the hold not full yet: no turn
  assert.equal(reachTurnOf(rec({ reachAt: 136 }), 1, 'exploration'), null);
  assert.equal(reachTurnOf(rec({ reachAt: 136, turn: 130 }), 0, 'exploration'), null);
  assert.equal(reachTurnOf(rec({ reachAt: 136, holder: 2 }), 0, 'exploration'), null);
});

test('BH2-C: a result on two paths at one turn is one chronicle line, "The game is over." once, Japanese joined without a space', () => {
  const g = { posted: 10, turn: 140, player: 0, need: 3, rules: { holdBells: 20 }, castles: [], progress: [], science: { rules: { need: 3 } },
    result: { state: 'won', bell: 135, nations: [0, 1], paths: [{ path: 'science', nations: [0] }, { path: 'territory', nations: [1] }] } };
  const { words } = goalEvents(g).at(-1);
  assert.equal(words.en.match(/The game is over\./g).length, 1, words.en);
  assert.ok(words.en.endsWith('The game is over.'));
  assert.match(words.en, /techs first\. \S+ won: it held 3 rival flag castles/);
  assert.equal(words.ja.match(/ゲームは終わりました。/g).length, 1, words.ja);
  assert.doesNotMatch(words.ja, /。 /);
  // one path: unchanged
  const one = goalEvents({ ...g, result: { ...g.result, nations: [0], paths: [{ path: 'science', nations: [0] }] } }).at(-1).words;
  assert.match(one.en, /won: it learned 3 techs first\. The game is over\.$/);
  assert.match(one.ja, /覚えました。ゲームは終わりました。$/);
});

test('BH2-P: the press guard keeps one timer, cleared by the next press', () => {
  assert.match(GOAL, /card\.addEventListener\('pointerdown', \(\) => \{ clearTimeout\(pressEnd\); pressEnd = null; pressing = Date\.now\(\); \}\);/);
  assert.match(GOAL, /clearTimeout\(pressEnd\); pressEnd = setTimeout\(\(\) => \{ pressEnd = null; pressing = 0; \}, 400\);/);
});

test('BH2-Q: poll runs one at a time and a poll asked for meanwhile runs after it', async () => {
  assert.match(GOAL, /const poll = oneAtATime\(pollOnce\);/);
  assert.doesNotMatch(GOAL, /async function poll\(\)/);
  let running = 0, most = 0, runs = 0;
  const release = [];
  const poll = oneAtATime(async () => { running++; most = Math.max(most, running); runs++; await new Promise(r => release.push(r)); running--; });
  const tick = () => new Promise(r => setTimeout(r, 0));
  const a = poll(), b = poll(), c = poll();
  assert.equal(a, b); assert.equal(b, c);
  await tick();
  release.shift()();                          // the first run ends; ONE more runs for the two polls asked meanwhile
  await tick();
  assert.equal(runs, 2);
  release.shift()();
  await a;
  assert.equal(most, 1, 'never two at once');
  assert.equal(runs, 2);
  const d = poll();
  assert.notEqual(d, a, 'a new run after the last ended');
  await tick(); release.shift()(); await d;
  assert.equal(runs, 3);
});
