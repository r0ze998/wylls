// fix-lp65 (reports/loop-play65.md BREAK-1 + FT-1; owner Q-LP65-1 (a) and Q-LP65-3 (a), r0ze 07:06 12-06, inbox
// 2026-12-06-0352-loop-play65-questions.md).
// Q-LP65-1 (a): the race line's PLAYER half said "being confirmed" one turn after a rival reached ANOTHER path. Loop-play65
// p6 (Fjordal, fixed map): Borealis's flag castles at 134, the player's 3rd tech at 135 — "You: science 3/3, being
// confirmed" / 「あなた：科学 3/3（確かめています）」 → Defeat (Borealis alone at 134; the judge takes the earliest turn over
// all paths, demowin.mjs firstWin). #515 (Q-LP63-1 (a)) compared the SAME path only. Now any path: "You: science 3/3".
// The fixture is a seeded game the fix-lp65 grader found on main (evidence/fix-lp65/scripts/grade65.mjs; see the
// fixture's `game`): the same shape, Fjordal researching, Borealis's castles one turn earlier.
// Q-LP65-3 (a): a council decided by the tie-break (Q-I21-2 (b): the most aid delivered) says so in its session line —
// "(tie: most aid delivered)" / 「（同票：援助がいちばん多い）」. A council without a tie is unchanged.
// Key-free: no browser, no network, no key.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import * as D from '../screens/demodiplo.mjs';
import { firstWin } from '../screens/demowin.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

afterEach(() => setLang('ja'));
/** The text in language `l`: the nation names follow the page's language (lang.mjs). */
const EN = f => { setLang('en'); try { return f(TEXT.en); } finally { setLang('ja'); } };

const { raceModel, raceLine, ownReachTurn, ownWinReached, reachTurnOf, councilCountLine, councilTie, TEXT } = H;

// ---- Q-LP65-1 (a) -----------------------------------------------------------------------------------------------------
const F = JSON.parse(readFileSync(new URL('./fixtures/fix-lp65-race-fjordal-castles-earlier.json', import.meta.url), 'utf8'));
const G = F.look, ME = G.player, OWN = F.own, RIVAL = F.rival;

test('the recorded look: the player\'s science reached a turn after a rival\'s castles — the judge gave the rival alone', () => {
  assert.equal(ME, 5, 'Fjordal');
  assert.equal(G.result, null);
  assert.equal(ownWinReached(G), true);
  assert.equal(ownReachTurn(G), OWN);
  assert.equal(reachTurnOf(G, ME, 'science'), OWN);
  assert.equal(reachTurnOf(G, RIVAL, 'territory'), OWN - 1);
  assert.equal(reachTurnOf(G, RIVAL, 'science'), null, 'the rival did not reach science: a cross-path case');
  assert.equal(F.result.state, 'lost');
  assert.equal(F.result.bell, OWN - 1);
  assert.deepEqual(F.result.nations, [RIVAL]);
  assert.deepEqual(F.result.paths.map(p => p.path), ['territory']);
});

test('BREAK-1 / Q-LP65-1 (a): the player\'s half shows the count only (EN + JA); the rival\'s half is unchanged', () => {
  const r = raceModel(G);
  assert.equal(r.you.path, 'science');
  assert.equal(r.you.left, 0);
  assert.equal(r.you.late, true);
  const en = EN(t => raceLine(r, t)), ja = raceLine(r, TEXT.ja);
  assert.ok(en.endsWith(' · You: science 3/3'), en);
  assert.ok(ja.endsWith(' · あなた：科学 3/3'), ja);
  assert.doesNotMatch(en, /You: [^·]*being confirmed/);
  assert.doesNotMatch(ja, /あなた：[^·]*確かめています/);
  // no reason text (owner chose (a) over (b))
  assert.doesNotMatch(en, /too late|earlier|first/);
  assert.doesNotMatch(ja, /先に|遅/);
  // the rival's castles are still "being confirmed"
  assert.match(en, /^Race: Borealis \(holds 3\/3 flag castles\) — its win is being confirmed · /);
  assert.match(ja, /勝ちを確かめています · /);
});

/** The look with nation n's castles' reach turn moved to `at`. */
const castlesAt = (g, n, at) => ({ ...g, progress: g.progress.map(x => (x.nation === n ? { ...x, reachAt: at } : x)) });

test('the same turn ties (firstWin shares it): the player stays "being confirmed"', () => {
  const tie = castlesAt(G, RIVAL, OWN);
  assert.deepEqual(firstWin([{ path: 'territory', bell: OWN, nations: [RIVAL] }, { path: 'science', bell: OWN, nations: [ME] }]).nations, [RIVAL, ME].sort());
  const r = raceModel(tie);
  assert.equal(r.you.late, undefined);
  assert.ok(raceLine(r, TEXT.en).endsWith('You: science 3/3, being confirmed'));
  assert.ok(raceLine(r, TEXT.ja).endsWith('あなた：科学 3/3（確かめています）'));
});

test('a rival\'s castles AFTER the player: unchanged (fix-loop49 drops the rival; the player is "being confirmed")', () => {
  const r = raceModel(castlesAt(G, RIVAL, OWN + 1));
  assert.equal(r.you.late, undefined);
  assert.ok(raceLine(r, TEXT.en).endsWith('You: science 3/3, being confirmed'));
});

test('every other path of a rival counts: judged economy / exploration / diplomacy reach one turn earlier → count only', () => {
  const base = castlesAt(G, RIVAL, null);
  assert.ok(raceLine(raceModel(base), TEXT.en).endsWith('You: science 3/3, being confirmed'), 'no earlier rival: unchanged');
  const judged = { bell: OWN - 1, nations: [RIVAL] };
  for (const [path, g] of [['economy', { ...base, economy: { ...(base.economy ?? {}), sites: base.economy?.sites ?? [], reach: judged } }],
    ['exploration', { ...base, exploration: { ...(base.exploration ?? {}), reach: judged } }],
    ['diplomacy', { ...base, diplomacy: { ...(base.diplomacy ?? {}), reach: judged } }]]) {
    assert.equal(reachTurnOf(g, RIVAL, path), OWN - 1, path);
    const r = raceModel(g);
    assert.equal(r.you.late, true, path);
    assert.ok(raceLine(r, TEXT.en).endsWith(' You: science 3/3') || raceLine(r, TEXT.en) === 'You: science 3/3', `${path}: ${raceLine(r, TEXT.en)}`);
    assert.ok(raceLine(r, TEXT.ja).endsWith('あなた：科学 3/3'), path);
  }
});

test('the player\'s own path need not be science: its marker hold full at the same turn, the rival\'s castles a turn earlier → count only', () => {
  // the player's 3rd tech taken away; it held the unexplored marker the whole hold, full at OWN
  const x = G.exploration, hold = x.rules.holdBells;
  const sci = { ...G.science, at: G.science.at.map((a, i) => (i === ME ? a.map(b => (b === OWN ? null : b)) : a)), known: G.science.known.map((k, i) => (i === ME ? k - 1 : k)) };
  const mark = { ...G, science: sci, exploration: { ...x, holder: ME, since: OWN - hold, held: hold } };
  assert.equal(ownReachTurn(mark), OWN);
  const r = raceModel(mark);
  assert.deepEqual([r.you.path, r.you.left, r.you.late], ['exploration', 0, true]);
  assert.equal(EN(t => raceLine(r, t)).split(' · ').at(-1), `You: marker ${hold}/${hold}`);
  assert.doesNotMatch(raceLine(r, TEXT.ja).split(' · ').at(-1), /確かめています/);
  // the rival's castles at the same turn: shared, "being confirmed"
  assert.equal(EN(t => raceLine(raceModel(castlesAt(mark, RIVAL, OWN)), t)).split(' · ').at(-1), `You: marker ${hold}/${hold}, being confirmed`);
});

test('LATE_PATHS: every path (Q-LP65-1 (a))', () => {
  assert.deepEqual([...H.LATE_PATHS].sort(), ['diplomacy', 'economy', 'exploration', 'science', 'territory']);
});

// ---- Q-LP65-3 (a) -----------------------------------------------------------------------------------------------------
const started = (over = {}) => { const st = D.createDiplomacy({ ...D.DEMO_DIPLOMACY, ...over }); st.start = 0; return st; };

test('Q-LP65-3 (a): a council decided by the tie-break says "(tie: most aid delivered)" (a real session)', () => {
  const st = started({ firstSession: 50, sessionEvery: 25 });
  // the player Dunmar (3) and Aster (0) both named by 3 others; Dunmar delivered more aid → Dunmar chosen
  st.aid.push({ from: 3, to: 1, units: 6, bell: 10 }, { from: 0, to: 2, units: 2, bell: 11 });
  const s = D.session(st, 50, { 0: 3, 1: 3, 2: 3, 3: 0, 4: 0, 5: 0 });
  assert.equal(s.total[3], s.total[0]);
  assert.equal(s.chosen, 3);
  const rec = D.recordOf(st, 3, 51), log = rec.recent.find(x => x.kind === 'session');
  assert.deepEqual(log.tied, [0, 3]);
  assert.equal(councilTie(log), true);
  assert.equal(councilTie(rec.sessions[0]), true, 'the sessions list (no `tied`): read from the totals');
  assert.equal(EN(t => councilCountLine(log, 3, st.rules, t)), 'Turn 50 council: you 3 votes · Aster 3 → your nation chosen (1/2) (tie: most aid delivered)');
  assert.equal(councilCountLine(log, 3, st.rules, TEXT.ja), 'ターン 50 の会議：あなた 3票・アステル 3票 → あなたの国が選ばれた（1/2）（同票：援助がいちばん多い）');
  // seen by Aster (0), which lost the tie
  assert.equal(EN(t => councilCountLine(log, 0, st.rules, t)), 'Turn 50 council: you 3 votes · Dunmar 3 → Dunmar chosen (1/2) (tie: most aid delivered)');
  // the card's recent lines carry it
  const g = { player: 3, turn: 51, need: 3, posted: 0, result: null, castles: [], progress: [], rules: { holdBells: 20 }, diplomacy: rec };
  assert.match(EN(t => H.diplomacyRows(H.diplomacyModel(g), t)), /your nation chosen \(1\/2\) \(tie: most aid delivered\)/);
});

test('Q-LP65-3 (a): no tie, or a tie that chose nobody — unchanged', () => {
  const st = started({ firstSession: 50, sessionEvery: 25 });
  const s = D.session(st, 50, { 0: 3, 1: 3, 2: 3, 3: 0, 4: 0, 5: 1 });
  assert.equal(s.chosen, 3);
  const log = D.recordOf(st, 3, 51).recent.find(x => x.kind === 'session');
  assert.equal(log.tied, null);
  assert.equal(councilTie(log), false);
  assert.equal(EN(t => councilCountLine(log, 3, st.rules, t)), 'Turn 50 council: you 3 votes · Aster 2 → your nation chosen (1/2)');
  assert.equal(councilCountLine(log, 3, st.rules, TEXT.ja), 'ターン 50 の会議：あなた 3票・アステル 2票 → あなたの国が選ばれた（1/2）');
  // a tie with equal aid: nobody chosen; councilTie (the chosen-by-tie-break reason) stays false — the reason for nobody
  //  is the tie's own since fix-bh7 (owner Q-BH7-7 (a): "(tie: equal aid)", test/web-frontier-demo-fix-bh7.test.mjs)
  const st2 = started({ firstSession: 50, sessionEvery: 25 });
  const s2 = D.session(st2, 50, { 0: 3, 1: 3, 2: 3, 3: 0, 4: 0, 5: 0 });
  assert.equal(s2.chosen, null);
  const log2 = D.recordOf(st2, 3, 51).recent.find(x => x.kind === 'session');
  assert.equal(councilTie(log2), false);
  assert.doesNotMatch(councilCountLine(log2, 3, st2.rules, TEXT.en), /most aid delivered/);
  assert.doesNotMatch(councilCountLine(log2, 3, st2.rules, TEXT.ja), /援助がいちばん多い/);
  // the old count-line records (test-gaps-47 shape: no `tied`): a lone top is no tie
  assert.equal(councilTie({ total: [3, 0, 1, 0, 0, 0], chosen: 0 }), false);
  assert.equal(councilTie({ total: [3, 0, 3, 0, 0, 0], chosen: 0 }), true);
  assert.equal(councilTie({ total: [3, 0, 3, 0, 0, 0], chosen: null }), false);
});
