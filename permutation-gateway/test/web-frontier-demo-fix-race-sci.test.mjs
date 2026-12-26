// fix-race-sci (test-gaps-33 Q-TG33-1, treated as a bug: the race line must stay honest): the walletless demo's race line
// "Race: Borealis (science 2/3) — about N turns to win" was exact only while the PLAYER learned no tech. A tech the player
// learns first is 20 % cheaper for every rival from the moment it is learned; #427's sciLeft took each tech's cost at the
// bell the rival learned it and read its pace from that ("paid ÷ turns"), so a rival that had pledged most of a tech at the
// full price read too slow: 2–30 turns too many in 30 of 48 science games with a researching player (test-gaps-33). The
// world also stamps a tech learned in a turn's late resolve with the turn BEFORE (liveworld goalJudge(b) runs in turn b+1,
// after the AI's turn — test-gaps-21 BREAK-1's todo), so the bells alone do not say which learn came first.
// Now (goalhud sciRange / sciReplay / playerMayCut):
//   - the count is a replay of the world's own research for every steady rate and start offset, every way the other
//     nations' learns may have fallen in their turns; it is said only when every replay that fits the record gives the
//     same bell (with no further learn by anyone);
//   - while the player researches and does not know a tech the rival still lacks, no count (the player may learn it first
//     and make the rival sooner); the line names the rival without one ("Closest rival", recs-lp48 Q-LP48-2 (a)), by the soonest it may win;
//   - a player who gives no science never cuts a count (exact, as before: 2,376 of 2,376 in 144 seeded games).
// Keyless: pure functions over hand-made records, and seeded games of the real sample world (goal-playtest.mjs) graded
// against the bells the rivals' third techs came.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import { game } from '../demo/goal-playtest.mjs';

afterEach(() => setLang('ja'));
const none = () => [null, null, null, null];
const at = rows => [0, 1, 2, 3, 4, 5].map(n => rows[n] ?? none());
// the demo's research: cost 60, −20 % for each other nation that knows the tech (≤ 3), an AI gives once it holds 5
const sm = (rows, extra = {}) => ({ start: 43, cost: 60, need: 3, disc: [2000, 3], min: 5, at: at(rows), ...extra });

test('sciRange: the demo pace (10 science an hour, a tech every 36 turns from 43) gives one exact bell', () => {
  const bor = { 1: [79, 115, null, null], 4: [79, 115, null, null] };   // Borealis and Ember, tied each time
  for (const t of [80, 116, 130, 150]) assert.deepEqual(H.sciRange(sm(bor), 1, t), { lo: 151 - t, hi: 151 - t, exact: true, raw: 151 - t }, `turn ${t}`);
  assert.equal(H.sciLeft(sm({ 1: [79, null, null, null] }), 1, 100), 51);
  // a tech another nation learned long before costs 48: 168 science by turn 144, and the AI gives only once it holds 5 → 145
  assert.equal(H.sciLeft(sm({ 1: [79, 115, null, null], 0: [null, null, 100, null] }), 1, 140), 5);
  // known the need: 0 (its win is being confirmed); nothing learned yet, no bells, no start: null
  assert.equal(H.sciLeft(sm({ 1: [79, 115, 151, null] }), 1, 151), 0);
  assert.equal(H.sciRange(sm({}), 1, 100), null);
  assert.equal(H.sciLeft({ ...sm(bor), at: null }, 1, 120), null);
  assert.equal(H.sciLeft({ ...sm(bor), start: null }, 1, 120), null);
});

test('sciRange: a record no steady AI makes gives no count (and never a 0 for a nation short of a tech)', () => {
  // Borealis at 79 and 115 would have had its third tech at 151: at turn 160 still 2/3 — no replay fits
  assert.equal(H.sciRange(sm({ 1: [79, 115, null, null] }), 1, 160), null);
  // its second tech before its first could be paid (its first at 79 = 60 science; 63 more by 85 is no steady rate)
  assert.equal(H.sciRange(sm({ 1: [79, 85, null, null] }), 1, 100), null);
  // the AI takes the open tech with the least left, the lowest id on a tie: a first tech of id 1 with nothing cheaper is no AI's
  assert.equal(H.sciRange(sm({ 1: [null, 79, null, null] }), 1, 100), null);
});

test('sciRange: test-gaps-33\'s game (Aster researching, seed 1): the learns a turn apart fit more than one pace — no count', () => {
  // the player learned agriculture "at 78" — in the late resolve of turn 78, which runs in turn 79 after Borealis's own
  // learn at 79 — and masonry at 110 (a pledge in turn 110, before the resolve that gave Borealis its masonry "at 109")
  const g = sm({ 0: [78, 110, null, null], 1: [79, 109, null, null], 4: [79, 109, null, null] });
  const x = H.sciRange(g, 1, 120);
  assert.equal(x.exact, false);
  assert.equal(H.sciLeft(g, 1, 120), null, '#427 said "about 89 turns" at t80 and 2–26 too many all the way');
  // the true answer if no one learns again (10 an hour: its third tech at 145) is among the replays; a slower nation that
  // got its discounts earlier (9 an hour) fits too
  assert.ok(x.lo <= 145 - 120 && x.hi >= 145 - 120, JSON.stringify(x));
  // with no learn of anyone else a turn from its own, the same rival is exact
  assert.equal(H.sciRange(sm({ 0: [90, 126, null, null], 1: [79, 115, null, null] }), 1, 120).exact, true);
});

test('playerMayCut: a researching player who lacks a tech the rival lacks may make the rival sooner — no count then', () => {
  const techs = (known, pledged = [0, 0, 0, 0]) => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: pledged[i], known: known.includes(i), left: 60 - pledged[i] }));
  const base = sm({ 1: [79, 115, null, null] });
  // idle: no tech, nothing given — never cuts (the count is exact while nobody learns another tech first)
  assert.equal(H.playerMayCut({ ...base, known: 0, techs: techs([]) }, 1), false);
  // science given to an open tech, or a tech known: researching; bronze / roads are open for both → may cut
  assert.equal(H.playerMayCut({ ...base, known: 0, techs: techs([], [0, 0, 5, 0]) }, 1), true);
  assert.equal(H.playerMayCut({ ...base, known: 1, techs: techs([0]) }, 1), true);
  // the player already knows every tech the rival lacks: nothing it learns makes the rival cheaper → no cut
  assert.equal(H.playerMayCut({ ...base, known: 2, techs: techs([2, 3]) }, 1), false);
});

test('raceModel: a science rival without a count is named "Closest rival" by the soonest it may win, before a later castle rival', () => {
  const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3, aiMinPledge: 5 };
  const techs = known => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: known.includes(i), first: null, knownBy: [] }));
  const rec = ({ turn, mine, rival, reachAt }) => {
    const a = [mine, rival, none(), none(), rival, none()];
    return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0, castles: [],
      progress: [{ nation: 3, captured: 3, capturedLong: 3, reachAt, castles: [1, 2, 4].map(p => ({ p, q: 0, tile: 30, since: 90, from: 90, longAt: 110 })) }], leader: 3, nextWave: null, waveTroops: 0, late: false, result: null,
      science: { rules: RULES, start: 43, at: a, known: a.map(x => x.filter(Number.isInteger).length), village: 0, perHour: 5, techs: techs(mine.map((b, i) => (Number.isInteger(b) ? i : -1)).filter(i => i >= 0)) },
      paths: ['territory', 'science'], favours: ['science', 'science', 'territory', 'territory', 'science', 'territory'] };
  };
  // the player researches (knows agriculture) and lacks bronze / roads, as Borealis does: no count for Borealis; its
  // soonest (with no one learning again) is its third tech at 151, judged 151 (sciJudgeLeft; Q-VP436-1 (b), owner 12-04:
  // the judge compares learn bells, lag 0 — 150 under fix-sci-estimate's old judge): 11 turns, before Dunmar's castles at 160
  const g = rec({ turn: 140, mine: [90, null, null, null], rival: [79, 115, null, null], reachAt: 160 });
  const r = H.raceModel(g);
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left, r.rival.soon], [1, 'science', null, 11]);
  setLang('en');
  assert.equal(H.raceLine(r, H.TEXT.en).split(' · ')[0], 'Closest rival: Borealis (science 2/3)');
  setLang('ja');
  assert.equal(H.raceLine(r, H.TEXT.ja).split(' · ')[0], 'いちばん近いライバル：ボレアリス（科学 2/3）');
  // Dunmar's castles sooner (reachAt 145: 5 turns): Dunmar is named, with its count
  const c = H.raceModel(rec({ turn: 140, mine: [90, null, null, null], rival: [79, 115, null, null], reachAt: 145 }));
  assert.deepEqual([c.rival.nation, c.rival.path, c.rival.left], [3, 'territory', 5]);
  // the player gives no science: Borealis's count is exact and said, to the judged turn 151
  const idle = rec({ turn: 140, mine: none(), rival: [79, 115, null, null], reachAt: 160 });
  assert.deepEqual([H.raceModel(idle).rival.nation, H.raceModel(idle).rival.left], [1, 11]);
  setLang('en');
  // (Ember's record is Borealis's: the same path, the same count — named together, #476 recs-race Q-LP50-1 (a); a rival without
  //  a count is not grouped, as on main: only `left` says "the same turn")
  assert.match(H.raceLine(H.raceModel(idle), H.TEXT.en), /^Race: Borealis \+ Ember \(science 2\/3\) — about 11 turns to win · /);
});

// ------------------------------------------------------------------ seeded games of the real sample world
// The science player of test-gaps-33's exploration: from a seeded look on it builds 1–3 Libraries and gives its village's
// science to its cheapest open tech, skipping a seeded share of the looks. `research: false`: the player gives nothing.
const rng = s => () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
async function looksOf({ strategy, seed, nation, research }) {
  const looks = [], rnd = rng(seed * 977 + nation * 31 + 5), libs = 1 + Math.floor(rnd() * 3), lazy = rnd() * 0.6, startAt = Math.floor(rnd() * 40);
  let built = 0, pending = Promise.resolve(), k = 0;
  await game({ nation, strategy, turns: 300, seed, world: 'page', science: true, economy: true, exploration: true, after: 3, onLook: live => {
    const g = live.goal(); looks.push(structuredClone(g));
    if (!research || g.result || k++ < startAt) return;
    if (built < libs && live.order('Build', { item: 5 }, null).ok) built++;
    const s = g.science; if (!s || s.start === null || s.start === undefined || rnd() < lazy) return;
    const open = s.techs.filter(t => !t.known).map(t => ({ ...t, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
    if (open.length && s.village >= Math.min(5, open[0].left)) pending = live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(s.village, open[0].left) });
  } });
  await pending;
  return looks;
}
/** Every rival science count the race line's paths show, graded against the bell its third tech came. */
function grade(looks) {
  const last = looks[looks.length - 1], R = last.result, fin = last.science.at;
  const third = fin.map(r => { const b = r.filter(Number.isInteger).sort((x, y) => x - y); return b.length >= 3 ? b[2] : null; });
  const out = { shown: 0, exact: 0, wrong: [], afterLearn: 0, researching: 0, dropped: 0 };
  for (const g of looks) {
    if (g.posted === null || g.posted === undefined || g.result) continue;
    const researching = g.science.known[g.player] > 0 || g.science.techs.some(x => !x.known && x.pledged > 0);
    for (let n = 0; n < 6; n++) {
      if (n === g.player || !(g.science.known[n] > 0) || g.science.known[n] >= 3) continue;
      const p = H.pathsOf(g, n, g.turn).find(x => x.path === 'science');
      if (p.left === null) { out.dropped++; continue; }
      const end = third[n] ?? R?.bell ?? Infinity;
      // another nation's learn the look's record did not have yet, of a tech the rival had not learned well before it:
      // the rival's tech got cheaper after the look (a count read then cannot know it)
      const later = fin.some((row, m) => m !== n && row.some((b, i) => Number.isInteger(b) && !Number.isInteger(g.science.at[m][i]) && b <= end + 1 && !(Number.isInteger(fin[n][i]) && fin[n][i] + 1 < b)));
      out.shown++;
      if (researching) out.researching++;
      // (to the turn the judge posts: the third tech's stamp less SCI_JUDGE_LAG, at least 1 — fix-sci-estimate)
      const ok = third[n] !== null ? p.left === Math.max(1, third[n] - H.SCI_JUDGE_LAG - g.turn) : !(R && g.turn + p.left <= R.bell);
      if (ok) out.exact++;
      else if (later && !researching) out.afterLearn++;
      else out.wrong.push({ turn: g.turn, n, left: p.left, third: third[n], later, researching });
    }
  }
  return out;
}

test('seeded games, the player researching: no count shown is wrong; with no research every count is exact', { timeout: 600_000 }, async t => {
  const sum = { shown: 0, exact: 0, wrong: [], afterLearn: 0, researching: 0, dropped: 0 };
  const add = (x, tag) => { for (const k of ['shown', 'exact', 'afterLearn', 'researching', 'dropped']) sum[k] += x[k]; sum.wrong.push(...x.wrong.map(w => ({ ...w, tag }))); };
  const plain = { shown: 0, exact: 0 };
  // (test-gaps-33's games: seed 1 nations 0 / 3 and seed 3 nation 3 are science games with a researching player;
  //  seed 3 nation 3 starts researching late — its counts read before that are the 'afterLearn' ones)
  for (const [seed, nation] of [[1, 0], [1, 3], [3, 3]]) add(grade(await looksOf({ strategy: 'idle', seed, nation, research: true })), `sci idle ${seed}/${nation}`);
  for (const [seed, nation] of [[1, 0], [2, 1]]) { const x = grade(await looksOf({ strategy: 'idle', seed, nation, research: false })); add(x, `none ${seed}/${nation}`); plain.shown += x.shown; plain.exact += x.exact; }
  assert.deepEqual(sum.wrong, [], 'a count that was wrong though no learn came after it, or while the player researched');
  assert.equal(plain.exact, plain.shown, 'no research: every count exact');
  assert.ok(plain.shown >= 100, `no research: the counts are still shown (${plain.shown})`);
  t.diagnostic(`counts shown ${sum.shown} (exact ${sum.exact}; while the player researched ${sum.researching}; read before the player began researching and cut by its later learn ${sum.afterLearn}); no count ${sum.dropped}`);
});

// ------------------------------------------------------------------ verify-pr435 F1: three guards no test pinned
// (verify-pr435 mutations M4b, M2 and M7 survived the key-free tests: each test below fails when its line is broken)
test('pathsOf: an idle player sees no count for a rival whose fitting replays disagree — exact or not shown (verify-pr435 M4b)', () => {
  // test-gaps-33's learns a turn apart (Aster 78 / 110, Borealis and Ember 79 / 109) fit more than one pace; the player is
  // Cinder, who has learned nothing and given nothing (playerMayCut is false): the count is still not shown, Borealis is
  // ranked by the soonest it may win (lo 25 to the stamp; the judged turn is the stamp since Q-VP436-1 (b), lag 0: 25)
  const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3, aiMinPledge: 5 };
  const a = at({ 0: [78, 110, null, null], 1: [79, 109, null, null], 4: [79, 109, null, null] });
  const g = { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn: 120, turnSecs: 12, posted: 40, player: 2, castles: [],
    progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
    science: { rules: RULES, start: 43, at: a, known: a.map(x => x.filter(Number.isInteger).length), village: 0, perHour: 5, techs: [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] })) },
    paths: ['territory', 'science'], favours: ['science', 'science', 'territory', 'territory', 'science', 'territory'] };
  const sm = H.scienceModel(g);
  assert.equal(H.playerMayCut(sm, 1), false, 'the idle player cannot cut it');
  assert.deepEqual(H.sciRange(sm, 1, 120), { lo: 25, hi: 30, exact: false });
  const p = H.pathsOf(g, 1, 120).find(x => x.path === 'science');
  assert.deepEqual([p.left, p.soon], [null, 25], JSON.stringify(p));
  setLang('en');
  assert.doesNotMatch(H.raceLine(H.raceModel(g), H.TEXT.en), /turns? to win/);
});

test('sciReplay: the player\'s own learn may take effect SCI_PLAYER_EARLY turns before its stamp — an AI\'s never (verify-pr435 M2)', () => {
  assert.equal(H.SCI_PLAYER_EARLY, 2);
  // the browser's case: Aster's tech 1 "at 111" made Borealis's "at 109" (the page's world catches up lazily). Borealis at
  // 10 an hour holds 50 of tech 1's 60 by 109: only the 20 % off (48) learns it there, so the player's learn came by 109
  const rows = { 0: [null, 111, null, null], 1: [79, 109, null, null] };
  const x = H.sciRange(sm(rows, { player: 0 }), 1, 112);
  assert.ok(x && x.lo === 32, `a replay fits with the player's learn two turns early: ${JSON.stringify(x)}`);
  // the same bells from an AI nation (stamped when it came): no steady replay fits — no count, no soonest
  assert.equal(H.sciRange(sm(rows, { player: 2 }), 1, 112), null);
});

test('sciReplay: nations that learn a tech FIRST at the same bell do not make it cheaper for each other there — the tie rule (verify-pr435 M7)', () => {
  // Borealis and Ember both learn tech 1 first at 109. At 10 an hour Borealis holds 50 of its 60 by then: only Ember's
  // discount (48) would learn it at 109, and the world's tie rule (demoscience.mjs othersOf) gives none at that bell — no
  // steady replay fits this record
  assert.equal(H.sciRange(sm({ 1: [79, 109, null, null], 4: [79, 109, null, null] }), 1, 112), null);
  // tied at the demo's own pace (79 / 115, no discount needed): exact, as test 1
  assert.deepEqual(H.sciRange(sm({ 1: [79, 115, null, null], 4: [79, 115, null, null] }), 1, 116), { lo: 35, hi: 35, exact: true, raw: 35 });
});
