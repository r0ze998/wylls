// test-gaps-38: breaks of #444 (fix-sci-estimate — a rival's science "about N turns to win" is counted to the turn the
// JUDGE posts: goalhud sciJudgeLeft in pathsOf) that no PR-CI test saw (reports/test-gaps-38.md). One deliberate break at
// a time on main with the unmerged test-gaps-35/36/37b files laid over: these stayed green.
// Hand-made goal records at the world's even pace (research from 43, a rival's techs at 79 and 115 → its third at 151,
// judged 150), an idle player. Not pinned here, on purpose: which of two rivals with the SAME turn is named, whether
// nations on one path are named together and which of two rivals within 2 turns stands first (Q-LP50-1, open — so every
// record whose rival is NAMED has one science rival, and a castle rival is not put within 2 turns AHEAD of it: T4),
// the count of a rival whose techs a researching player made cheaper (Q-TG33-1, #435), the pace after a start late in
// its turn (#450), the player's own science turn (#448), a learn inside the judge's delay (Q-VP436-1: the lag's size is
// read from SCI_JUDGE_LAG, pinned once by fix-sci-estimate's own test).
// T9–T10: #448 (fix-loop51 — the player's own science is read at the turn the judge will stamp: the record's `judgeNext`,
// goalhud ownReachTurn), merged while this run was under way: the break verify-pr448 found green (the world's `judgeNext`
// in the first 64 game-seconds of a turn) and a `judgeNext` that is not a whole turn.
// Keyless: pure calls on hand-made records, and (T10) a few turns of the page's keyless in-memory world (no socket, no
// port, nothing signed).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';

afterEach(() => setLang('ja'));
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const techs = () => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] }));
const none = () => [null, null, null, null];
const FAV = ['diplomacy', 'science', 'diplomacy', 'territory', 'science', 'territory'];
/** Aster (0) the idle player; `who` the nations researching at the even pace (learn bells `sci`); `extra` laid over the record.
 *  (verify-pr456: one researching rival by default — two at the same pace would pin Q-LP50-1's "named together".) */
const rec = ({ turn, sci = turn >= 115 ? [79, 115, null, null] : [79, null, null, null], who = [1], start = 43, extra = {} }) => {
  const at = [0, 1, 2, 3, 4, 5].map(n => (who.includes(n) ? [...sci] : none()));
  return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: start, player: 0,
    castles: [], progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
    science: { rules: RULES, start, at, known: at.map(a => a.filter(Number.isInteger).length), village: 0, perHour: 5, techs: techs() },
    paths: ['territory', 'science'], favours: FAV, ...extra };
};
const sciOf = (g, n, at = g.turn) => H.pathsOf(g, n, at).find(p => p.path === 'science');
const LAG = H.SCI_JUDGE_LAG;

test('T1 sciJudgeLeft: every whole count above the lag is moved by it (2 … 400), nothing else is a count', () => {
  assert.ok(Number.isInteger(LAG) && LAG >= 0);
  for (let n = LAG + 1; n <= 400; n++) assert.equal(H.sciJudgeLeft(n), Math.max(1, n - LAG), `${n}`);
  // not a whole number of turns: no count (never "NaN turns", "Infinity turns", "2.5 turns")
  for (const x of [NaN, Infinity, -Infinity, 2.5, '3', '', true, {}, [], undefined, null]) assert.equal(H.sciJudgeLeft(x), null, String(x));
  // at or past the need: "its win is being confirmed" — never a count again
  for (const x of [0, -1, -7]) assert.equal(H.sciJudgeLeft(x), 0, String(x));
});

test('T2 pathsOf counts a rival\'s science from the turn it is ASKED for, not the record\'s own turn', () => {
  const g = rec({ turn: 120, who: [1, 4] });   // (two nations' counts are read here; no rival is named)
  assert.equal(sciOf(g, 1).left, 151 - LAG - 120, 'at the record\'s turn');
  for (const at of [116, 121, 125, 140, 149]) {
    assert.equal(sciOf(g, 1, at).left, Math.max(1, 151 - LAG - at), `asked for t${at}`);
    assert.equal(sciOf(g, 4, at).left, Math.max(1, 151 - LAG - at), `Ember, asked for t${at}`);
  }
  // the default turn is the card's count turn (turnOfCount: the record's turn while there is no result)
  assert.deepEqual(H.pathsOf(g, 1), H.pathsOf(g, 1, 120));
});

test('T3 the judged turn is counted for any rival nation that researches, in any world — not only the two that favour science', () => {
  // Cinder (favours the council), Dunmar and Fjordal (castles) researching at the same pace as Borealis
  for (const [t, sci] of [[90, [79, null, null, null]], [130, [79, 115, null, null]]]) {
    const g = rec({ turn: t, sci, who: [1, 2, 3, 4, 5] });
    const want = sciOf(g, 1).left;
    assert.equal(want, 151 - LAG - t);
    for (const n of [2, 3, 4, 5]) assert.equal(sciOf(g, n).left, want, `t${t}: nation ${n} (${FAV[n]})`);
    // a record without the nations' favoured paths, and one with a council: the same count
    assert.equal(sciOf({ ...g, favours: undefined }, 2).left, want, 'no favours in the record');
    const diplomacy = { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50 }, start: 43, streak: null, leaning: {}, nextSession: 153, sessions: [] };
    assert.equal(sciOf({ ...g, diplomacy, paths: ['territory', 'science', 'diplomacy'] }, 3).left, want, 'a world with a council');
  }
  // a nation that favours castles and researches is named by its science when that is all the race there is
  const r = H.raceModel(rec({ turn: 130, who: [3] }));
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [3, 'science', 151 - LAG - 130]);
  // a record without the nations' favoured paths (an older record) still has its six nations in the race
  const old = H.raceModel({ ...rec({ turn: 130, who: [5] }), favours: undefined });
  assert.deepEqual([old.rival.nation, old.rival.path, old.rival.left], [5, 'science', 151 - LAG - 130]);
});

test('T4 the race line RANKS a science rival by the same judged-turn count it shows (castles one turn later are not named)', () => {
  // Dunmar holds 3/3 castles (2 held long: further along than science 2/3) and reaches its win one turn AFTER the judge
  // posts Borealis's science — or three turns before it (verify-pr456: not one turn before — Q-LP50-1 (a) would put a
  // science estimate in front of an exact count within 2 turns; science first when it is the sooner holds under every answer)
  const castlesAt = reachAt => ({ progress: [{ nation: 3, held: 3, own: 1, captured: 3, capturedLong: 2, reachAt }] });   // (no `castles` list: the row's counts stand as given, countsAt)
  for (const t of [120, 135, 145]) {
    const sciTurn = 151 - LAG;   // the turn the judge posts the science win
    let r = H.raceModel(rec({ turn: t, extra: castlesAt(sciTurn + 1) }));
    assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [1, 'science', sciTurn - t], `t${t}: science (judged t${sciTurn}) before castles at t${sciTurn + 1}`);
    r = H.raceModel(rec({ turn: t, extra: castlesAt(sciTurn - 3) }));
    assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [3, 'territory', sciTurn - 3 - t], `t${t}: castles at t${sciTurn - 3} before the science win`);
  }
  // a counted science rival stands before a rival that is further along but has no count (a great work at 90 %)
  const eco = { economy: { rules: {}, sites: [{ nation: 2, share: 0.9 }] }, paths: ['territory', 'science', 'economy'] };
  const r = H.raceModel(rec({ turn: 120, extra: eco }));
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [1, 'science', 151 - LAG - 120]);
});

test('T5 the words: the last turn before the judged one reads "about 1 turn", and only the need reads "being confirmed" (EN + JA)', () => {
  const line = (g, lang) => { setLang(lang); return H.raceLine(H.raceModel(g), H.TEXT[lang]); };
  const last = 151 - LAG - 1;   // one turn before the judged turn
  for (const t of [last, last + 1]) {
    const g = rec({ turn: t });
    assert.equal(H.raceModel(g).rival.left, 1, `t${t}`);
    assert.match(line(g, 'en'), /^Race: Borealis \(science 2\/3\) — about 1 turn to win · You: nothing started yet$/, `t${t}`);
    assert.match(line(g, 'ja'), /^競争：ボレアリス（科学 2\/3）勝利まで約1ターン · あなた：まだどの道も始めていません$/, `t${t}`);
  }
  const two = rec({ turn: last - 1 });
  assert.match(line(two, 'en'), /^Race: Borealis \(science 2\/3\) — about 2 turns to win · /);
  assert.match(line(two, 'ja'), /^競争：ボレアリス（科学 2\/3）勝利まで約2ターン · /);
  const full = rec({ turn: 151, sci: [79, 115, 151, null] });
  assert.match(line(full, 'en'), /^Race: Borealis \(science 3\/3\) — its win is being confirmed · /);
  assert.match(line(full, 'ja'), /^競争：ボレアリス（科学 3\/3）勝ちを確かめています · /);
});

test('T6 a rival that took the unexplored marker THIS turn (held 0 of the hold) is already in the race, with the whole hold to go', () => {
  const marker = (holder, held) => ({ exploration: { rules: { holdBells: 65, minTroops: 20 }, start: 43, marker: { p: 0, q: 0, tile: 0 }, holder, held, recent: [], legs: [] }, paths: ['territory', 'science', 'exploration'] });
  let r = H.raceModel(rec({ turn: 60, who: [], extra: marker(3, 0) }));
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left, r.rival.held], [3, 'exploration', 65, 0]);
  // … and stands behind a science rival the judge names sooner (65 turns of hold against 151 − LAG − 130)
  r = H.raceModel(rec({ turn: 130, extra: marker(3, 0) }));
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [1, 'science', 151 - LAG - 130]);
  // … and in front of one the judge names later
  r = H.raceModel(rec({ turn: 82, sci: [79, null, null, null], extra: marker(3, 3) }));
  assert.equal(sciOf(rec({ turn: 82, sci: [79, null, null, null] }), 1).left, 151 - LAG - 82);
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [3, 'exploration', 62]);
});

test('T7 the player\'s own part of the line is its SOONEST begun path (a counted one before an uncounted one), whatever the paths\' order', () => {
  // the player holds the marker (5 of 65 turns: 60 to go) and has taken one flag castle (no count): the marker is named
  const mine = { progress: [{ nation: 0, held: 2, own: 1, captured: 1, capturedLong: 0, reachAt: null }],
    exploration: { rules: { holdBells: 65, minTroops: 20 }, start: 43, marker: { p: 0, q: 0, tile: 0 }, holder: 0, held: 5, recent: [], legs: [] }, paths: ['territory', 'science', 'exploration'] };
  const r = H.raceModel(rec({ turn: 100, extra: mine }));
  assert.deepEqual([r.you.path, r.you.left], ['exploration', 60]);
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [1, 'science', 151 - LAG - 100], 'the rival\'s part is not changed by the player\'s own');
  setLang('en');
  assert.equal(H.raceLine(r, H.TEXT.en), `Race: Borealis (science 1/3) — about ${151 - LAG - 100} turns to win · You: marker 5/65, about 60 turns`);
  // with the castle alone: the castle
  const alone = H.raceModel(rec({ turn: 100, extra: { progress: mine.progress } }));
  assert.deepEqual([alone.you.path, alone.you.left], ['territory', null]);
});

test('T8 the player\'s science is "begun" once it has given science to a tech, before it knows any (the path is named, not "nothing started yet")', () => {
  const given = n => { const g = rec({ turn: 100 }); g.science.techs[1].pledged = n; return g; };
  assert.equal(H.raceModel(given(0)).you, null);
  setLang('en');
  assert.match(H.raceLine(H.raceModel(given(0)), H.TEXT.en), / · You: nothing started yet$/);
  const r = H.raceModel(given(12));
  assert.deepEqual([r.you.path, r.you.k, r.you.need], ['science', 0, 3]);   // (its own turn count is not pinned here: #448 / fix-loop52)
  assert.match(H.raceLine(r, H.TEXT.en), / · You: science 0\/3/);
  setLang('ja');
  assert.match(H.raceLine(r, H.TEXT.ja), / · あなた：科学 0\/3/);
});

// (Q-VP436-1 (b), owner 12-04: the judge compares learn bells, so the player's science is judged AT its learn turn —
//  OWN_SCI_JUDGE_LAG 0 and `judgeNext` is no longer read by ownReachTurn. T9 pins that no judgeNext moves the reach.)
test('T9 ownReachTurn: no `judgeNext` moves the reach — it is the learn turn (Q-VP436-1 (b): lag 0)', () => {
  // the player (Aster) learned its third tech at 135; the judge has posted nothing yet
  const own = judgeNext => { const g = rec({ turn: 135, who: [] }); g.science.at[0] = [79, 109, 135, null]; g.science.known[0] = 3; return { ...g, judgeNext }; };
  assert.equal(H.OWN_SCI_JUDGE_LAG, 0);
  const bound = 135 - H.OWN_SCI_JUDGE_LAG;
  assert.equal(H.ownWinReached(own(undefined)), true);
  for (const x of [undefined, null, NaN, Infinity, '133', 133.5, {}, []]) assert.equal(H.ownReachTurn(own(x)), bound, `judgeNext ${String(x)}`);
  assert.equal(H.ownReachTurn(own(bound - 1)), bound, 'a whole turn before the learn turn does not move it (was the judge\'s under the old rule)');
  assert.equal(H.ownReachTurn(own(bound + 3)), bound, 'a whole turn after it never moves the reach later');
  // the same for a player whose nation favours science (Borealis, Ember), with and without `judgeNext`
  for (const me of [1, 4]) for (const jn of [undefined, bound - 1]) {
    const g = { ...rec({ turn: 135, who: [] }), player: me, judgeNext: jn };
    g.science.at[me] = [79, 109, 135, null]; g.science.known[me] = 3;
    assert.equal(H.ownReachTurn(g), bound, `player ${me}, judgeNext ${jn}`);
  }
  // a reach on the record's very turn is the player's own already (its castles' reach turn is this turn)
  const castles = rec({ turn: 100, who: [], extra: { progress: [{ nation: 0, held: 3, own: 1, captured: 3, capturedLong: 3, reachAt: 100 }] } });
  assert.equal(H.ownWinReached(castles), true);
  assert.equal(H.ownReachTurn(castles), 100);
  assert.equal(H.ownReachTurn({ ...castles, turn: 99 }), null, 'not before it');
});

test('T10 the world\'s `judgeNext`: two turns back for the first 64 of a turn\'s 600 game-seconds (the judge of turn b runs 64 s into turn b + 2), then one turn back', async () => {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    camps: true, travelers: true, goal: true, science: true, economy: true, exploration: true, diplomacy: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(0)?.ok);
  // 20 looks a turn (0.6 s of a 12 s turn = 30 game-seconds): the judgement falls 64 game-seconds in, between the 2nd and 3rd look
  const by = new Map();
  for (let i = 0; i < 240; i++) { step(600); const g = live.goal(); if (!by.has(g.turn)) by.set(g.turn, []); by.get(g.turn).push(g.judgeNext - g.turn); }
  const full = [...by].filter(([, v]) => v.length === 20);
  assert.ok(full.length >= 9, `${full.length} whole turns looked at`);
  for (const [turn, v] of full) {
    assert.ok(v.every(d => d === -2 || d === -1), `turn ${turn}: ${v}`);
    const early = v.filter(d => d === -2).length;
    assert.ok(early >= 1 && early <= 3, `turn ${turn}: ${early} of 20 looks before the turn's judgement (64 of 600 game-seconds)`);
    assert.deepEqual(v, [...v].sort((a, b) => a - b), `turn ${turn}: the judgement comes once, then the next one is a turn later`);
  }
});
