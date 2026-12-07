// fix-sci-estimate (reports/loop-play50.md §BREAK-1): the race line's rival science "about N turns to win" counted to
// the bell the record stamps on the rival's third tech, but the JUDGE posts that win one turn earlier: an AI nation
// learns in its turn's npc step (liveworld scienceStep, bell L) and that step runs before the resolve that judges the
// turn before (goalJudge(L − 1)), so the result reads L − 1 (research-tiebreak finding (a); Q-VP436-1 is r0ze's and
// open — today's rule is kept). On the page the count was 2 late in 3/3 games (d, u, v: "153", judged 151): 1 from that
// lag, 1 from the start's place in its turn (the first tech's ramp, which sciLeft's pace read in; fixed by fix-sci-pace:
// sciStartOffset, test/web-frontier-demo-fix-sci-pace.test.mjs).
// In game d the late count tied Cinder's council turn 153, and the tie went to the council: Borealis + Ember, who won
// at 151 under the old judge (152 under Q-VP436-1 (b)), were never named for 27 turns. The count is now to the judged turn (goalhud sciJudgeLeft in pathsOf).
// (Q-VP436-1 (b), owner 12-04 — the judge now compares learn bells: a rival's science is judged AT its third tech's
//  bell, so the lag is 0 and every count below is to that bell. The structure of each check is kept; the numbers move
//  one turn: judged 150 → 151 at the even pace, 151 → 152 in game d.)
// Keyless: hand-made goal records and seeded games of the page's own world (no socket, no port, nothing signed).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { game } from '../demo/goal-playtest.mjs';

afterEach(() => setLang('ja'));
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const techs = () => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] }));
const none = () => [null, null, null, null];
/** Aster (0) the player; Borealis (1) and Ember (4) research at the same pace (the demo's two science nations). */
const rec = ({ turn, sci, start = 43, diplomacy = null }) => {
  const at = [none(), sci, none(), none(), sci, none()];
  return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: start, player: 0,
    castles: [], progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
    science: { rules: RULES, start, at, known: at.map(a => a.filter(Number.isInteger).length), village: 0, perHour: 5, techs: techs() },
    ...(diplomacy ? { diplomacy } : {}), paths: ['territory', 'science', ...(diplomacy ? ['diplomacy'] : [])], favours: ['diplomacy', 'science', 'diplomacy', 'territory', 'science', 'territory'] };
};
const sciOf = (g, n) => H.pathsOf(g, n, g.turn).find(p => p.path === 'science');

test('sciJudgeLeft: the learn\'s own stamp (Q-VP436-1 (b): lag 0), at least 1 while short of a tech, 0 stays 0, null stays null', () => {
  assert.equal(typeof H.sciJudgeLeft, 'function');
  assert.equal(H.SCI_JUDGE_LAG, 0);
  assert.deepEqual([28, 2, 1, 0, null, undefined].map(H.sciJudgeLeft), [28, 2, 1, 0, null, null]);
});

test('a rival\'s count is to the turn the judge posts (the world\'s even pace: start 43, techs at 79 and 115 → third at 151, judged 151)', () => {
  for (const [t, want] of [[80, 71], [116, 35], [125, 26], [148, 3], [149, 2], [150, 1]]) {
    const g = rec({ turn: t, sci: t < 115 ? [79, null, null, null] : [79, 115, null, null] });
    assert.equal(sciOf(g, 1).left, want, `t${t}: Borealis — judged t151`);
    assert.equal(sciOf(g, 4).left, want, `t${t}: Ember, the same pace, the same count`);
  }
  // at the need: 0 — "its win is being confirmed" (unchanged)
  assert.equal(sciOf(rec({ turn: 151, sci: [79, 115, 151, null] }), 1).left, 0);
});

test('BREAK-1 (loop-play50 game d): the council turn 153 no longer stands in front of the science win the judge posts at 152', () => {
  // the page's own record of game d: research from 43, Borealis and Ember learned techs at 80 and 116 (the start fell
  // after its turn's npc step: the first tech took 37 turns, the next 36); Cinder chosen at the council of 123 and holding
  // 3 votes (Dunmar, Ember, the player) for the council of 153
  const diplomacy = { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50 }, start: 43, streak: { nation: 2, count: 1 },
    leaning: { 0: 2, 1: null, 2: null, 3: 2, 4: 2, 5: null }, nextSession: 153, sessions: [{ bell: 93, chosen: [] }, { bell: 123, chosen: [2] }] };
  for (let t = 126; t <= 150; t++) {
    const g = rec({ turn: t, sci: [80, 116, null, null], diplomacy });
    const cinder = H.pathsOf(g, 2, t).find(p => p.path === 'diplomacy');
    assert.equal(cinder.due, 153 - t, `t${t}: Cinder one council from winning, at 153`);
    const r = H.raceModel(g);
    // was Cinder (council 1/2) every turn: the science count read 153 − t, the tie went to the council (further along)
    assert.equal(r.rival.nation, 1, `t${t}: ${NAMES[r.rival.nation]} ${r.rival.path} named — Borealis + Ember win by science at 152`);
    assert.equal(r.rival.path, 'science');
    assert.ok(r.rival.left < 153 - t, `t${t}: the science count (${r.rival.left}) comes before the council (${153 - t})`);
  }
  setLang('en');
  assert.match(H.raceLine(H.raceModel(rec({ turn: 126, sci: [80, 116, null, null], diplomacy })), H.TEXT.en), /^Race: Borealis \+ Ember \(science 2\/3\) — about 26 turns to win · /);
  setLang('ja');
  assert.match(H.raceLine(H.raceModel(rec({ turn: 126, sci: [80, 116, null, null], diplomacy })), H.TEXT.ja), /^競争：ボレアリスとエンバー（科学 2\/3）勝利まで約26ターン/);
  // (recs-race, owner Q-LP50-1 (a), loop-play50 game d) the two nations that win together are named together; the count is
  //  recs-rules' (Q-VP436-1 (b): judged at the learn's own stamp, lag 0) — 26, not recs-race's 25 (merge-queue-37)
  assert.deepEqual(H.raceModel(rec({ turn: 126, sci: [80, 116, null, null], diplomacy })).rival.with, [4]);
});

/** One idle game of the page's world, the player placing its village `phase` seconds into a turn; every look of every turn at `look` of it. */
async function idleGame(nation, phase, look) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    camps: true, travelers: true, goal: true, science: true, economy: true, exploration: true, diplomacy: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000 + phase * 1000);
  assert.ok(live.testPlay.join(nation)?.ok);
  const looks = [];
  for (let i = 0; i < 260; i++) { step(12_000 * look); const g = live.goal(); looks.push(structuredClone(g)); if (g.result) break; step(12_000 * (1 - look)); }
  return looks;
}

test('seeded games: every look\'s rival science count against the judged turn — exact at the even pace, never early, never "confirming" short of a tech', async () => {
  const seen = { exact: 0, late: 0 };
  // the player's village placed early in its turn (before the npc step: the world's even pace) and late (after it: the
  // first tech's ramp, as in the browser's games d, u, v); looks early, mid and late in a turn
  for (const [nation, phase, look] of [[0, 0, 0.5], [0, 9, 0.1], [0, 9, 0.9], [0, 11, 0.5]]) {   // (Aster idle: the AI's science wins; the other nations lose to castles first)
    const looks = await idleGame(nation, phase, look), fin = looks.at(-1).result, tag = `${NAMES[nation]} phase ${phase} look ${look}`;
    assert.equal(fin?.paths?.[0]?.path, 'science', `${tag}: ${JSON.stringify(fin)}`);
    const at = looks.at(-1).science.at;
    for (const n of fin.nations) assert.equal(fin.bell, at[n].filter(Number.isInteger).sort((a, b) => a - b)[2], `${tag}: ${NAMES[n]} judged at its third tech's stamp (Q-VP436-1 (b))`);
    for (const g of looks.filter(x => !x.result && x.science?.start != null)) for (const n of fin.nations) {
      const p = sciOf(g, n);
      if (!p || p.k === 0) continue;
      if (p.k >= 3) { assert.equal(p.left, 0); continue; }
      const err = g.turn + p.left - Math.max(g.turn + 1, fin.bell);
      assert.ok(p.left >= 1, `${tag} t${g.turn}: short of a tech, not "confirming"`);
      assert.ok(err >= 0, `${tag} t${g.turn}: ${NAMES[n]} "about ${p.left} turns" — before the judged t${fin.bell}`);
      // (the ramp — a start after its turn's npc step — once left sciLeft's pace up to 2 turns slow; fix-sci-pace counts
      //  from where research really started, sciStartOffset: every count is exact at both phases)
      assert.equal(err, 0, `${tag} t${g.turn}: ${NAMES[n]} ${p.k}/3 "about ${p.left} turns", judged t${fin.bell}`);
      seen[err ? 'late' : 'exact']++;
    }
  }
  assert.ok(seen.exact > 450 && seen.late === 0, JSON.stringify(seen));
});

// (recs-race, owner Q-LP51-1 (a): beyond the hold (20 turns) a rival one capture from a castle countdown is named instead
//  of a far science estimate, so the science winner is pinned over the last 20 looks — was 30)
test('the headless game of fix-427 (Aster idle, goal-playtest): the last 20 looks name a science winner with the judged turn', async () => {
  const rows = []; let posted = null;
  const res = await game({ nation: 0, strategy: 'idle', turns: 300, world: 'page', science: true, economy: true, exploration: true, diplomacy: true,
    onLook: live => { const g = live.goal(); if (Number.isInteger(g?.posted)) posted = g.posted; if (g && !g.result && g.posted !== null && g.posted !== undefined) rows.push({ turn: g.turn, r: H.raceModel(g) }); } });
  assert.equal(res.paths, 'science');
  const judged = posted + res.turns, winners = res.by.split('+');
  for (const { turn, r } of rows.filter(x => x.turn > judged - 20)) {
    assert.ok(winners.includes(NAMES[r.rival.nation]) && r.rival.path === 'science', `t${turn}: ${JSON.stringify(r.rival)}`);
    // (Q-VP436-1 (b): judged AT the third tech's bell — in that turn 0 once the record shows the tech, 1 before its npc step)
    assert.equal(r.rival.left, turn > judged ? 0 : turn === judged ? (r.rival.k >= 3 ? 0 : 1) : judged - turn, `t${turn}: judged t${judged}`);
  }
});

test('recs-race Q-LP50-1 (a): a fixed turn within 2 turns of a rival\'s science estimate — the estimate is named first; 3 turns apart the sooner one stays', () => {
  // t126 of game d's science (Borealis + Ember about 26 turns, judged 152 — recs-rules Q-VP436-1 (b) lag 0; recs-race wrote
  //  this at 25 / 151 and the reach turns below one lower, merge-queue-37) against Dunmar's castle countdown
  const cas = reachAt => ({ ...rec({ turn: 126, sci: [80, 116, null, null] }), progress: [{ nation: 3, captured: 3, capturedLong: 2, reachAt }] });
  assert.equal(sciOf(cas(150), 1).left, 26);
  for (const [reachAt, path] of [[150, 'science'], [151, 'science'], [152, 'science'], [154, 'science'], [149, 'territory']]) {
    assert.equal(H.raceModel(cas(reachAt)).rival.path, path, `castles reach ${reachAt} (in ${reachAt - 126}) vs science about 26`);
  }
  // castles reached (left 0, its win is being confirmed) are never displaced by an estimate
  const reached = { ...cas(126), progress: [{ nation: 3, captured: 3, capturedLong: 3, reachAt: 126 }] };
  assert.equal(H.raceModel({ ...reached, turn: 126 }).rival.path, 'territory');
  // grouping needs the same path, the same turns and the same words: Borealis alone ahead of Ember is not "Borealis + Ember"
  const apart = rec({ turn: 126, sci: [80, 116, null, null] });
  apart.science.at[4] = [80, null, null, null]; apart.science.known[4] = 1;
  assert.equal(H.raceModel(apart).rival.with, undefined);
  setLang('en');
  assert.match(H.raceLine(H.raceModel(cas(150)), H.TEXT.en), /^Race: Borealis \+ Ember \(science 2\/3\) — about 26 turns to win · /);
});
