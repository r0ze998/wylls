// test-gaps-40: #455 (fix-loop52) code that no test held — deliberate breaks of goalhud.mjs ownSciJudged / sciRank /
// pathsOf `rank` that left every goalhud test green (reports/test-gaps-40.md, evidence/test-gaps-40/before.jsonl).
// verify-pr455 ran 18 breaks; its survivors "rank at the need without the lag" and "rank clamp −1 → 0" are here too.
//
// The player's village makes 6 science an hour = 1 a turn (whole numbers: every count below is worked by hand in its
// comment); Borealis and Ember, the science nations, 10 an hour = 36 turns a 60-cost tech, research from start 43 + 1
// (a start after the npc step, #450) → their techs at 80 / 116 / 152. Each other nation's learn makes a tech 20 % cheaper
// for the rest from the next turn (60 → 48 → 36). A learn in turn L is judged L − 1.
//
// Not pinned (open owner questions / open PRs): who wins or which co-winner is named (Q-VP436-1, Q-LP50-1, Q-LP51-1);
// the current turn's remaining science (#457, Q-FOSR-1 — no record here has `villageEnd`); a rival's count while the
// player researches (Q-FRS-1/2, #435). Keyless: hand-made goal records, pure calls.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const FAVOURS = ['diplomacy', 'science', 'diplomacy', 'territory', 'science', 'territory'];
const none = () => [null, null, null, null];
const techs = (at, me) => [0, 1, 2, 3].map(i => {
  const knownBy = at.map((x, n) => (Number.isInteger(x[i]) ? n : null)).filter(n => n !== null);
  const others = knownBy.filter(n => n !== me).length;
  return { id: i, key: `t${i}`, cost: Math.ceil((60 * (10_000 - 2000 * Math.min(3, others))) / 10_000), pledged: 0, known: Number.isInteger(at[me][i]), first: null, knownBy };
});
const rec = ({ turn, player, at, progress = [], start = 43, perHour = 6, village = 0, favours = FAVOURS }) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: start, player,
  castles: [], progress, leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
  science: { rules: RULES, start, at, known: at.map(a => a.filter(Number.isInteger).length), village, perHour, techs: techs(at, player) },
  paths: ['territory', 'science'], favours,
});
const atOf = o => Array.from({ length: 6 }, (_, n) => o[n] ?? none());
const castles3 = (nation, reachAt) => ({ nation, held: 3, own: 0, captured: 3, capturedLong: 3, reachAt });

test('TG40-1 ownSciJudged: the base forecast, and only the OTHER nations that favour science research (breaks O11, O12, O19)', () => {
  // Aster at 1 a turn from 45: tech 0 cheap (36) from 81 → learned 81 (37 given), tech 1 at 117, tech 2 at 153 → judged 152
  assert.equal(H.ownSciJudged(rec({ turn: 44, player: 0, at: atOf({}) })), 152);
  // no nation favours science: nothing gets cheaper — 180 at 1 a turn from 45 → learned 224, judged 223 (the default `at` is
  // the record's turn: 44)
  assert.equal(H.ownSciJudged(rec({ turn: 44, player: 0, at: atOf({}), favours: FAVOURS.map(() => 'territory') })), 223);
  // the player IS a science nation (Borealis): only Ember researches for the forecast, never the player's own nation as an
  // AI — 48 a tech after Ember's learns: 92 (48), then 140, then 188 → judged 187
  assert.equal(H.ownSciJudged(rec({ turn: 44, player: 1, at: atOf({}) })), 187);
});

test('TG40-2 ownSciJudged: an AI counts its next tech from its LAST learn, not its first (break O7)', () => {
  // t120: both AIs learned at 80 and 116 → their next at 152; Aster has 30 on tech 2 (60): 30 more at 1 a turn → 150,
  // judged 149, whatever the AIs do. Counting from the first learn (80) would make tech 2 cheap at 122 → 125.
  const g = rec({ turn: 120, player: 0, at: atOf({ 0: [81, 117, null, null], 1: [80, 116, null, null], 4: [80, 116, null, null] }) });
  g.science.techs[2].pledged = 30;
  assert.equal(H.ownSciJudged(g), 149);
});

test('TG40-3 ownSciJudged: ties go to the lower tech id, and a learn stamped in the record\'s own turn is priced once (breaks O4, O17)', () => {
  // t100: the AIs know tech 0 (36 for Aster); techs 1–3 have 24 of 60 each — all four 36 left. Lower id: tech 0, then the
  // AIs' tech 1 (36 from 117, 12 left) → 128, tech 0 → 148, tech 2 (36 from 153) → 160 → judged 159.
  const tie = rec({ turn: 100, player: 0, at: atOf({ 1: [80, null, null, null], 4: [80, null, null, null] }) });
  for (const i of [1, 2, 3]) tie.science.techs[i].pledged = 24;
  assert.equal(H.ownSciJudged(tie), 159);
  // t116: the AIs' tech 1 stamped at 116 is in the record's price already (36); Aster has 20 on it → 132, then tech 2
  // (36 from 153) → 168 → judged 167. Counting the 116 learns again (24) would read 155.
  const stamp = rec({ turn: 116, player: 0, at: atOf({ 0: [81, null, null, null], 1: [80, 116, null, null], 4: [80, 116, null, null] }) });
  assert.equal(stamp.science.techs[1].cost, 36);
  stamp.science.techs[1].pledged = 20;
  assert.equal(H.ownSciJudged(stamp), 167);
});

test('TG40-4 ownSciJudged: an old record (no learn bells, no tech costs) and the guards (breaks O1, O2, O15, O16)', () => {
  const withAt = rec({ turn: 44, player: 0, at: atOf({ 0: [20, null, null, null] }) });
  const noAt = structuredClone(withAt);
  delete noAt.science.at;
  // without `at`: the player's known tech as learned long ago and every other nation's row empty (its rows from `favours`)
  // — the same forecast as the record that has the bells
  assert.equal(H.ownSciJudged(noAt), H.ownSciJudged(withAt));
  // (Aster knows tech 0, so the AIs pay 48 for it → 73; tech 1 for Aster at full price → 104, which makes it 48 for the
  //  AIs → 105, their tech 2 → 141; Aster's tech 2 (36 from 142) has 37 by then → 142 → judged 141)
  assert.equal(H.ownSciJudged(noAt), 141);
  const bare = rec({ turn: 44, player: 0, at: atOf({}) });
  delete bare.science.at;
  assert.equal(H.ownSciJudged(bare), 152, 'the science nations from `favours` still research');
  // a tech without a cost: priced from the rules and its knownBy, not as free
  const noCost = rec({ turn: 44, player: 0, at: atOf({}) });
  for (const t of noCost.science.techs) delete t.cost;
  assert.equal(H.ownSciJudged(noCost), 152);
  // no player, a zero cost, a turn that is not whole: no count (and no throw)
  const g = rec({ turn: 44, player: 0, at: atOf({}) });
  assert.equal(H.ownSciJudged({ ...g, player: null }), null);
  assert.equal(H.ownSciJudged({ ...g, science: { ...g.science, rules: { ...RULES, cost: 0 } } }), null);
  assert.equal(H.ownSciJudged(g, 44.5), null);
});

const sm = g => H.scienceModel(g);
test('TG40-5 sciRank at the need: its need-th bell in time order less the lag, less `at` (breaks R1, R2, R3, R7)', () => {
  // Ember's 3rd tech stamped 152 → judged 151: −1 at 152, −2 at 153 (verify-pr455 survivor "rank at the need without the lag")
  assert.deepEqual([152, 153].map(t => H.sciRank(sm(rec({ turn: t, player: 1, at: atOf({ 4: [80, 116, 152, null] }) })), 4, t)), [-1, -2]);
  // four bells out of order: the 3rd in time (152) counts, not the 3rd listed nor the last → 151 − 160
  assert.equal(H.sciRank(sm(rec({ turn: 160, player: 1, at: atOf({ 4: [152, 80, 158, 116] }) })), 4, 160), -9);
  // no count yet / a turn that is not whole: null
  const g = rec({ turn: 60, player: 1, at: atOf({}) });
  assert.equal(H.sciRank(sm(g), 4, 60), null);
  assert.equal(H.sciRank(sm(g), 4, 60.5), null);
});

// (#435 fix-race-sci, open: its sciLeft has no `floor` parameter and floors at 1 inside. With its sciLeft spliced onto
//  main this test fails — and so do #455's own nit-2 tests (web-frontier-demo-fix-loop52 #2, #3): a rebase of #435 must
//  give sciRank an unfloored count again. reports/test-gaps-40.md §6.)
test('TG40-5b sciRank short of the need: the unfloored count less the lag, never before at − 1 (breaks R4, R5, R6, R8)', () => {
  // 2/3, on pace for its 3rd tech at 152 (judged 151): 1, 0, −1 — and still −1 when it is late (verify-pr455 survivor
  // "clamp −1 → 0")
  assert.deepEqual([150, 151, 152, 153].map(t => H.sciRank(sm(rec({ turn: t, player: 1, at: atOf({ 4: [80, 116, null, null] }) })), 4, t)), [1, 0, -1, -1]);
});

test('TG40-6 raceModel: a castle reach ON the rival\'s learn bell loses to the science judged the turn before (breaks R1, R3, P4)', () => {
  // Ember stamped 152 → judged 151; Dunmar's castles reached at 152: Ember wins alone and is named at 153 and 154
  for (const t of [153, 154]) {
    const r = H.raceModel(rec({ turn: t, player: 1, at: atOf({ 4: [80, 116, 152, null] }), progress: [castles3(3, 152)] }));
    assert.equal(r.rival.nation, 4, `t${t}: ${JSON.stringify(r.rival)}`);
  }
  // castles reached at 158 while Ember (2/3) is late: castles first (Ember judged 159 at the earliest). Not 159: there
  // both rank −1 (a dead tie, broken today by `frac`); who the line names in a tie is owner question Q-LP50-1 (fix-464,
  // verify-pr464 nit)
  const r = H.raceModel(rec({ turn: 160, player: 1, at: atOf({ 4: [80, 116, null, null] }), progress: [castles3(3, 158)] }));
  assert.equal(r.rival.nation, 3, `reach 158: ${JSON.stringify(r.rival)}`);
});

test('TG40-7 pathsOf: `rank` is added only where it differs from `left` (breaks P2, P3)', () => {
  // the player's own science: its rank is its left — no field
  const own = H.pathsOf(rec({ turn: 100, player: 0, at: atOf({ 1: [80, null, null, null], 4: [80, null, null, null] }) }), 0, 100).find(x => x.path === 'science');
  assert.equal(own.left, 107);
  assert.ok(!('rank' in own), JSON.stringify(own));
  // castles reached later: left = reach − at, no field; reached 5 turns ago: left 0, rank −5 (unclamped)
  const ahead = H.pathsOf(rec({ turn: 100, player: 1, progress: [castles3(3, 120)], at: atOf({}) }), 3, 100).find(x => x.path === 'territory');
  assert.equal(ahead.left, 20);
  assert.ok(!('rank' in ahead), JSON.stringify(ahead));
  const past = H.pathsOf(rec({ turn: 125, player: 1, progress: [castles3(3, 120)], at: atOf({}) }), 3, 125).find(x => x.path === 'territory');
  assert.equal(past.left, 0);
  assert.equal(past.rank, -5);
});
