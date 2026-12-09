// test-gaps-61 (2026-12-09): the walletless demo's rules the merged PRs' own tests left open (every break below passed
// every CI list):
//   - econ-escort #594 (owner Q-EL-1/2: "armies under 200 can't stop them"): a host of exactly 200 troops was let pass
//     (`<` → `<=`); `escort:0` / a negative number turned the escort into none (minTroops 0) instead of being ignored;
//   - fix-rwp #581: a result screen stamped in the future (the clock stepped back) counted as its key grace;
//     the result screen came back after "Keep looking" (the once-per-result guard dropped);
//   - fix-lp75 #604 / fix-vpr604 #620: any truthy FS.demoEnded.state (e.g. 'judging') stopped the dial and quieted turns.
// Key-free: pure module functions and source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../screens/demoeconomy.mjs';
import { inResultGrace, RESULT_GRACE_MS } from '../demo/src/goalhud.mjs';
import { demoEnded } from '../../permutation-server/web/frontier/onboarding.mjs';

const path = n => Array.from({ length: n }, (_, i) => ({ q: i, r: 0 }));
const world = levers => { const st = E.createEconomy({ ...E.DEMO_ECONOMY, levers }, []); st.start = 0; st.levers.player = 1; return st; };

test('escort:200 — a host UNDER 200 cannot take the player\'s caravan, a host of 200 or more can (the card\'s own words)', () => {
  assert.deepEqual([...E.PLAYER_LEVERS], ['escort:200']);
  const st = world(E.PLAYER_LEVERS);
  assert.equal(E.escorted(st, 1, 199), true);
  assert.equal(E.escorted(st, 1, 200), false, '200 troops: an army of 200 is not "under 200"');
  assert.equal(E.escorted(st, 1, 201), false);
  assert.equal(E.escorted(st, 2, 1), false, 'only the player\'s nation');
  // and on the road: a 200-troop raider takes the caravan, a 199-troop one does not
  for (const [troops, taken] of [[199, false], [200, true]]) {
    const s = world(E.PLAYER_LEVERS), mine = E.send(s, { nation: 1, from: { p: 0, q: 0, tile: 0 }, path: path(4), stores: [999, 999, 999], bell: 0 });
    E.step(s, 1, () => [{ nation: 3, troops, host: 'h' }]);
    assert.equal(mine.caravan.state === 'taken', taken, `${troops} troops`);
  }
});

test('escort:N takes only a positive whole N: escort:0, a negative or a fraction is the plain escort (every host), never none', () => {
  for (const v of ['escort:0', 'escort:-5', 'escort:1.5', 'escort:x']) {
    assert.deepEqual(E.leversOf([v]).on.escort, { minTroops: null }, v);
    assert.equal(E.escorted(world([v]), 1, 10_000), true, `${v}: the plain escort stops even a huge host`);
  }
  assert.deepEqual(E.leversOf(['escort:1']).on.escort, { minTroops: 1 });
});

test('the result screen\'s key grace starts when it is written and never before (a stamp in the future is no grace)', () => {
  const now = 1_000_000;
  assert.equal(inResultGrace({ dataset: { shownAt: String(now + 1) } }, now), false);
  assert.equal(inResultGrace({ dataset: { shownAt: String(now + RESULT_GRACE_MS) } }, now), false);
  assert.equal(inResultGrace({ dataset: { shownAt: String(now) } }, now), true);
});

test('the result screen is written once per result: after "Keep looking" it stays closed (the card\'s "Show the result" brings it back)', () => {
  const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  assert.match(src, /\n    if \(m\.result && dismissed !== m\.result\.bell && !doc\.getElementById\('demo-result'\) && !eco\.holding\(\)\) \{\n/);
  assert.match(src, /if \(b\.dataset\.dr === 'look'\) \{ dismissed = last\?\.result\?\.bell \?\? true;/);
  assert.match(src, /if \(b\.dataset\.dg === 'result'\) \{ dismissed = null;/);
});

test('demoEnded: only a won or lost game of the walletless demo stops the dial (no other state, no live page)', () => {
  const demo = state => ({ sample: { demo: true }, demoEnded: { state, bell: 9 } });
  assert.equal(demoEnded(demo('won')), 'won');
  assert.equal(demoEnded(demo('lost')), 'lost');
  for (const s of ['judging', 'draw', 'over', 'Won', '', null, undefined, 1, true]) assert.equal(demoEnded(demo(s)), null, String(s));
  assert.equal(demoEnded({ sample: null, demoEnded: { state: 'won', bell: 9 } }), null, 'a live page: never');
  assert.equal(demoEnded({ demoEnded: { state: 'lost' } }), null);
  assert.equal(demoEnded(null), null);
});

test('the dial over: it stands at the result\'s turn or earlier, never jumps forward to a later one (overChip)', async () => {
  const { overChip } = await import('../../permutation-server/web/frontier/app.mjs');
  const live = { bell: 100, secondsLeft: 30, beforeGenesis: false, ended: false };
  assert.deepEqual(overChip(live, { state: 'won', bell: 90 }), { ...live, over: true, bell: 90 });
  assert.deepEqual(overChip(live, { state: 'won', bell: 100 }), { ...live, over: true });
  assert.deepEqual(overChip(live, { state: 'lost', bell: 150 }), { ...live, over: true }, 'a result bell after the dial\'s turn: the dial\'s own turn');
});
