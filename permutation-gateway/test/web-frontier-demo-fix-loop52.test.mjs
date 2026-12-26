// fix-loop52 (reports/loop-play52.md nit-1, nit-2): two display nits of the race line.
// nit-1: the player's OWN science "You: science k/3, about N turns" was (the cheapest open techs' cost left at TODAY's
//   price − its banked science) ÷ its village's rate. Every tech a science nation learned first later made it cheaper
//   (−20 % each), so the count fell in steps and read 45 turns long at the start (loop-play52 a/e/g/n/s/ya/zg: t179 at
//   t44–59, judged 134). Now goalhud ownSciJudged plays the research forward (the science nations at their own pace,
//   36 turns a tech) and counts to the judge's turn.
// nit-2: at a rival's science win the race line named another nation for ~4 s in the turn after the judged one
//   (za/zd: Aster's council 153; zc: Dunmar's castles 153) and, at t153, "Dunmar … its win is being confirmed" for ~1 s:
//   the science count is floored at 1 while short of a tech and ties went by how far along / nation order. Now the
//   rivals are ranked by the turn the judge would post (pathsOf `rank`, unfloored); the words are unchanged.
// Who wins is not touched (Q-VP436-1 is r0ze's), nor the tie rule (Q-LP50-1). Keyless: hand-made goal records (the
// seeded-game grade is reports/fix-loop52.md, evidence/fix-loop52/scripts/g52.mjs).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const FAVOURS = ['diplomacy', 'science', 'diplomacy', 'territory', 'science', 'territory'];
const none = () => [null, null, null, null];
const techs = (at, me) => [0, 1, 2, 3].map(i => {
  const knownBy = at.map((x, n) => (Number.isInteger(x[i]) ? n : null)).filter(n => n !== null);
  const others = knownBy.filter(n => n !== me).length;
  return { id: i, key: `t${i}`, cost: Math.ceil((60 * (10_000 - 2000 * Math.min(3, others))) / 10_000), pledged: 0, known: Number.isInteger(at[me][i]), first: null, knownBy };
});
/** A goal record: `player`, the learn bells `at` (per nation), castle progress, a council. */
const rec = ({ turn, player, at, progress = [], diplomacy = null, start = 43, perHour = 8, village = 0 }) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: start, player,
  castles: [], progress, leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
  science: { rules: RULES, start, at, known: at.map(a => a.filter(Number.isInteger).length), village, perHour, techs: techs(at, player) },
  ...(diplomacy ? { diplomacy } : {}), paths: ['territory', 'science', ...(diplomacy ? ['diplomacy'] : [])], favours: FAVOURS,
});
const atOf = o => Array.from({ length: 6 }, (_, n) => o[n] ?? none());
const castles3 = (nation, reachAt) => ({ nation, held: 3, own: 0, captured: 3, capturedLong: 3, reachAt });

test('nit-1: the player\'s own science counts to the judge\'s turn through the cheaper techs to come (loop-play52 a: 179 at t44, judged ~134–152)', () => {
  assert.equal(typeof H.ownSciJudged, 'function');
  // Aster researching from 43 at 8 an hour (its village + 1 Library), Borealis and Ember (the science nations, 10 an hour)
  // to learn at 80/116/152 (a start after the npc step): each of their learns cuts the player's next tech to 36 (−40 %),
  // so its techs come at 81, 117, 153 — judged 152 by the old judge, 153 since Q-VP436-1 (b) (owner 12-04: the judge
  // compares learn bells, the judged turn is the learn's own). The old count read the full 60 a tech: 180 ÷ 8/6 → t179.
  const g = rec({ turn: 44, player: 0, at: atOf({}) });
  assert.equal(H.ownSciJudged(g), 153);
  const p = H.pathsOf(g, 0, 44).find(x => x.path === 'science');
  assert.equal(p.left, 109, `t44: "about ${p.left} turns" (was 135: t179; 108 under the old judge)`);
  // the same game later: the forecast holds (the old one fell 179 → 170 → 161 as the techs got cheaper)
  const mid = rec({ turn: 100, player: 0, at: atOf({ 0: [81, null, null, null], 1: [80, null, null, null], 4: [80, null, null, null] }) });
  mid.science.techs[1].pledged = 25;
  assert.equal(H.ownSciJudged(mid), 153);
  const late = rec({ turn: 130, player: 0, at: atOf({ 0: [81, 117, null, null], 1: [80, 116, null, null], 4: [80, 116, null, null] }) });
  late.science.techs[2].pledged = 17;
  assert.equal(H.ownSciJudged(late), 153);
  // not started / no rate: no count (unchanged)
  assert.equal(H.ownSciJudged({ ...g, science: { ...g.science, start: null } }), null);
  assert.equal(H.ownSciJudged({ ...g, science: { ...g.science, perHour: 0 } }), null);
  // banked enough for its last tech now: at least 1 (it can be learned this turn at the earliest; judged the turn before)
  const ready = rec({ turn: 140, player: 0, village: 60, at: atOf({ 0: [81, 117, null, null], 1: [80, 116, null, null], 4: [80, 116, null, null] }) });
  assert.equal(H.pathsOf(ready, 0, 140).find(x => x.path === 'science').left, 1);
});

test('nit-2 za/zd: in the turn after Ember\'s judged science win, Aster\'s council of the next turn no longer stands in front of it', () => {
  const diplomacy = { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50 }, start: 43, streak: { nation: 0, count: 1 },
    leaning: { 0: null, 1: 0, 2: 0, 3: 0, 4: 0, 5: null }, nextSession: 153, sessions: [{ bell: 93, chosen: [] }, { bell: 123, chosen: [0] }] };
  // t152 before Ember's npc step: its 3rd tech not stamped yet (loop-play52 brk.js: at[4] = [80,116,null])
  const g = rec({ turn: 152, player: 1, at: atOf({ 4: [80, 116, null, null] }), diplomacy });
  const r = H.raceModel(g);
  assert.equal(NAMES[r.rival.nation], 'Ember', JSON.stringify(r.rival));
  assert.equal(r.rival.left, 1, 'the words are unchanged: "about 1 turn" until the stamp');
  setLang('en');
  assert.match(H.raceLine(r, H.TEXT.en), /^Race: Ember \(science 2\/3\) — about 1 turn to win/);
  // after the stamp (152): "its win is being confirmed"
  const g2 = rec({ turn: 152, player: 1, at: atOf({ 4: [80, 116, 152, null] }), diplomacy });
  assert.match(H.raceLine(H.raceModel(g2), H.TEXT.en), /^Race: Ember \(science 3\/3\) — its win is being confirmed/);
});

test('nit-2 zc: Dunmar\'s castles reached at 153 are not named over Ember\'s science judged at 151 — not at t152, not "confirming" at t153', () => {
  const progress = [castles3(3, 153)];
  const r152 = H.raceModel(rec({ turn: 152, player: 1, at: atOf({ 4: [80, 116, null, null] }), progress }));
  assert.equal(NAMES[r152.rival.nation], 'Ember', `t152: ${JSON.stringify(r152.rival)}`);
  const r153 = H.raceModel(rec({ turn: 153, player: 1, at: atOf({ 4: [80, 116, 152, null] }), progress }));
  assert.equal(NAMES[r153.rival.nation], 'Ember', `t153: ${JSON.stringify(r153.rival)}`);
  assert.equal(r153.rival.left, 0);
  setLang('en');
  assert.doesNotMatch(H.raceLine(r153, H.TEXT.en), /Dunmar/);
});

test('nit-2: a real co-winner or an earlier castle win is still named (the rank is the judge\'s turn, not a science bonus)', () => {
  // Dunmar's castles reached at 151 = Ember's science judged at 151: both win — either may be named, both are winners
  for (const t of [152, 153]) {
    const r = H.raceModel(rec({ turn: t, player: 1, at: atOf({ 4: t === 152 ? [80, 116, null, null] : [80, 116, 152, null] }), progress: [castles3(3, 151)] }));
    assert.ok([3, 4].includes(r.rival.nation), `t${t}: ${JSON.stringify(r.rival)}`);
  }
  // Dunmar's castles reached at 150, before Ember's 151: Dunmar wins alone and stays named
  const r = H.raceModel(rec({ turn: 152, player: 1, at: atOf({ 4: [80, 116, 152, null] }), progress: [castles3(3, 150)] }));
  assert.equal(NAMES[r.rival.nation], 'Dunmar', JSON.stringify(r.rival));
  // mid-game the order is the old one: Ember 30 turns out vs Dunmar's castles 17 turns out → Dunmar
  const mid = H.raceModel(rec({ turn: 121, player: 1, at: atOf({ 4: [80, 116, null, null] }), progress: [castles3(3, 138)] }));
  assert.equal(NAMES[mid.rival.nation], 'Dunmar');
});
