// test-gaps-33: PR-CI gaps for #429 (recs-lp45-46 + #427: the goal card's ONE race line — goalhud raceModel / raceLine /
// pathsOf / sciLeft; rival science counted from the record's learn bells, so a reload reads the same; a great work never
// gets a turn count; the castles' own countdown; no race line after the result, where #389's frozen card stands) and
// #430 (test-gaps-32).
// What was there: #429's own tests are hand-made records plus ONE real game (Aster idle: the named rival's count in the
// last 12 turns); its "reload" test is a JSON round trip of one hand-made record. The 720-game checks of fix-429 /
// verify-race / merge-429 (science error 0, no great-work turns, reload diff 0, nothing after the result) were run by
// hand: evidence only, in no CI job. test-gaps-32 reads the frozen card of 5 games, not the race line.
// What PR CI never saw, pinned here over REAL games of the demo's world (keyless createLive, demo/goal-playtest.mjs):
//   R1  every look of 36 seeded games (5 scripted players × 6 nations, the seeded player twice) before the result:
//       EVERY rival with a tech has a science count — not only the named one, both nations of a same-bell tie — and it
//       is exact (look turn + count = the turn its third tech came), or the game ended first; never a count that ran out;
//   R2  a great work — a rival's or the player's — never has a turn count before it is complete, in the model and in the
//       EN and JA words, and is named only while no rival has a timed path;
//   R3  the castles' count is the world's own hold timer (reachAt − turn), only at the need, the same number as the card
//       body's "wins in N", one less every turn the timer stands; the look before a defeat names the winner at 0;
//   R4  which rival is named: the smallest count of every rival's every path, else the furthest along (a reference
//       written here); the line on the card is that line, once, under the header, EN + JA, no "AI"/"season";
//   R5  a reload: the record's JSON round trip gives the same model at every look; and a world made again from the same
//       inputs with NOTHING read in between (what save.mjs's replay does) gives the same record of learn bells and the
//       same race line as the page that polled every few seconds, at three reload turns, on to the result — and
//       save.mjs's own replay() of a science world too;
//   R6  after the result: no race line in the model (the record, the frozen record) nor on the card, every look of 20
//       turns of Keep looking, EN + JA; the standings name the winners first;
//   R8  PR CI runs the browser check (demo/test-gaps-33-race.mjs on the built page joined by the world's keyless test
//       join: the line's place folded and unfolded, the count to the result, gone after it) — walletless-demo, muted;
//   R9  hand cases of sciLeft that no game and no earlier test tells apart: the count is rounded UP (never a turn
//       sooner than the pace gives) — since fix-race-sci a whole-science replay — and records no AI makes give none;
//   R7  (was a todo, D-test-gaps-33-1 / Q-TG33-1: a tech the player learns first makes the rivals' techs cheaper, and
//       #427's count was 2–30 turns too high) while the PLAYER researches a rival's count is exact or not shown: none
//       while the player may cut it (#435 fix-race-sci; owner 2026-12-04 Q-FRS-1 (a), Q-FRS-2 (a)) — the rival is
//       named without one, by the soonest it may win.
// Each assertion fails on a deliberate break (reports/test-gaps-33.md). Nothing signs, no socket, no port.
import { test, after as afterAll } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as GH from '../demo/src/goalhud.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';
import { game } from '../demo/goal-playtest.mjs';

afterAll(() => setLang('ja'));
const NAMES = { en: ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], ja: ['アステル', 'ボレアリス', 'シンダー', 'ダンマー', 'エンバー', 'フィヨルダル'] };
const LANGS = ['en', 'ja'], ALL6 = [0, 1, 2, 3, 4, 5], ALL = { science: true, economy: true, exploration: true };
const BANNED = /season|シーズン|\bAI\b/i, AFTER = 20;
const live_ = g => g && g.posted !== null && g.posted !== undefined;
/** The turn each nation's third tech came in the game's last record (null: it never knew three). */
const thirdOf = at => at.map(r => { const b = r.filter(Number.isInteger).sort((x, y) => x - y); return b.length >= 3 ? b[2] : null; });
const rivalPaths = (g, t) => ALL6.filter(n => n !== g.player).flatMap(n => GH.pathsOf(g, n, t).map(p => ({ nation: n, ...p })));
/** The rival the line must name — written apart from goalhud's: the smallest count, then the furthest along, then the first. */
// (fix-474) Q-VP436-1 (b): once the player's own win is reached, a rival whose castles or 3rd tech came AFTER the player's
// reach turn cannot share the win (the judge compares turns) — it is not a candidate. Seen since settle stopped back-dating
// learns (verify-pr474 F-1): research/Aster's 3rd tech 144, Borealis/Ember's 145 (they were stamped 144 by the future discount).
const lateReach = (g, p) => { const own = GH.ownWinReached(g) ? GH.ownReachTurn(g) : null; return own !== null && (p.path === 'territory' || p.path === 'science') && (GH.reachTurnOf(g, p.nation, p.path) ?? -Infinity) > own; };
// (fix-race-sci: a science rival whose count is not shown is ranked by `soon`, the fewest turns it may need; at the same
//  turn a counted path first)
function wantRival(g) {
  const ps = rivalPaths(g, g.turn).filter(p => (p.left !== null || p.frac > 0) && !lateReach(g, p));
  if (!ps.length) return null;
  const key = p => p.left ?? (Number.isFinite(p.soon) ? p.soon : null), hold = g.rules?.holdBells ?? 0;
  const timed = ps.filter(p => key(p) !== null);
  const first = list => {
    const min = Math.min(...list.map(key)), tie0 = list.filter(p => key(p) === min), counted = tie0.filter(p => p.left !== null);
    const tie = counted.length ? counted : tie0, far = Math.max(...tie.map(p => p.frac));
    return tie.find(p => p.frac === far);
  };
  // (recs-race, owner Q-LP50-1 (a)) a fixed turn within 2 turns of a rival's science estimate (a count, or `soon`): the estimate first
  const estOf = w => (w.left !== 0 && w.path !== 'science' ? timed.filter(p => p.path === 'science' && p.left !== 0 && Math.abs(key(p) - key(w)) <= 2) : []);
  if (timed.length) {
    const w = first(timed), est = estOf(w);
    if (key(w) <= hold) return est.length ? first(est) : w;
    if (est.length) { const e = first(est); if (key(e) <= hold) return e; }
  }
  // (recs-race, owner Q-LP51-1 (a)) no timed rival within the hold: a rival at need − 1 captured castles (the furthest)
  const two = ps.filter(p => p.path === 'territory' && p.left === null && Math.min(p.need, p.k) === p.need - 1);
  if (two.length) { const far = Math.max(...two.map(p => p.frac)); return two.find(p => p.frac === far); }
  if (timed.length) {
    const w = first(timed), est = estOf(w);
    return est.length ? first(est) : w;
  }
  const far = Math.max(...ps.map(p => p.frac));
  return ps.find(p => p.frac === far);
}
// (recs-race Q-LP50-1 (a): co-winners on one path carry data-dg-race-with, between the nation and the path)
const raceP = html => [...html.matchAll(/<p class="dg-race" data-dg-race="(\d*)"(?: data-dg-race-with="[\d ]+")? data-dg-race-path="(\w*)">([^<]*)<\/p>/g)];

/** One real game, every look kept. `research`: the player also researches (seeded: 1–3 Libraries, some turns skipped). */
async function looksOf({ nation, strategy, seed = 1, research = false, after = AFTER + 3 }) {
  const looks = [];
  let s = seed * 977 + nation * 31 + 5, built = 0, k = 0, pending = Promise.resolve();
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const libs = 1 + Math.floor(rnd() * 3), lazy = rnd() * 0.6, from = Math.floor(rnd() * 40);
  await game({ nation, strategy, seed, turns: 400, world: 'page', ...ALL, after, onLook: live => {
    const g = live.goal();
    looks.push(structuredClone(g));
    if (!research || g.result || k++ < from) return;
    if (built < libs && live.order('Build', { item: 5 }, null).ok) built++;
    const sc = g.science;
    if (!sc || sc.start === null || sc.start === undefined || rnd() < lazy) return;
    const open = sc.techs.filter(x => !x.known).map(x => ({ ...x, left: x.cost - x.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
    if (open.length && sc.village >= Math.min(5, open[0].left)) pending = live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(sc.village, open[0].left) });
  } });
  await pending;
  const before = looks.filter(g => live_(g) && !g.result), end = looks.filter(g => g.result).slice(0, AFTER);
  return { before, end, last: looks[looks.length - 1] };
}

/** Everything a look before the result must show (R1–R5's first half). → what it saw, for the totals. */
function checkLook(g, { third, lastTurn, exact, tag, seen }) {
  const t = g.turn, m = GH.raceModel(g), me = g.player, who = `${tag} t${t}`;
  // ---- R1: every rival's science
  for (const n of ALL6) for (const p of GH.pathsOf(g, n, t)) {
    if (p.path === 'science' && n !== me) {
      if (p.k === 0) assert.equal(p.left, null, `${who}: ${NAMES.en[n]} knows no tech — no count`);
      // (fix-race-sci, Q-FRS-1 (a): none while the player researches and lacks a tech this rival lacks — never in the
      //  idle games of R1, where every rival with a tech has its count)
      else if (p.left === null && !exact && GH.playerMayCut(GH.scienceModel(g), n)) seen.sciCut = (seen.sciCut ?? 0) + 1;
      else {
        assert.ok(Number.isInteger(p.left) && p.left >= 0, `${who}: ${NAMES.en[n]} science ${p.k}/3 has a count (${p.left})`);
        // (fix-sci-estimate, loop-play50 BREAK-1: the count is to the turn the JUDGE posts — an AI's third tech stamped L is
        //  judged L − 1 (its npc step runs before the resolve that judges the turn before; R1b pins that) — at least 1
        //  while it is short of a tech; it was to L, 1 late in every game and 2 in the browser's)
        //  (Q-VP436-1 (b), owner 12-04: the judge compares learn bells — L is judged AT L; the count is to L again, now
        //  because the judge moved, and R1b pins the new judge)
        if (exact && third[n] !== null) { assert.equal(p.left, p.k >= 3 ? 0 : Math.max(1, third[n] - t), `${who}: ${NAMES.en[n]} science ${p.k}/3 "about ${p.left} turns" — its third tech came at t${third[n]}, judged t${third[n]}`); seen.sciExact++; }
        else if (exact) { assert.ok(t + p.left + 1 > lastTurn, `${who}: ${NAMES.en[n]} "about ${p.left} turns" ran out at t${t + p.left} with no third tech (the game went on to t${lastTurn})`); seen.sciOpen++; }
      }
    }
    // ---- R2: a great work never has turns before it is complete — a rival's, the player's
    if (p.path === 'economy') {
      assert.equal(p.left, p.frac >= 1 ? 0 : null, `${who}: ${NAMES.en[n]}'s great work ${p.pct}% has no turn count (${p.left})`);
      seen.eco++;
    }
    // ---- R3: the castles' count is the world's hold timer, only at the need, and the card body's own number
    if (p.path === 'territory') {
      const x = g.progress.find(y => y.nation === n);
      const want = x && x.captured >= g.need && Number.isInteger(x.reachAt) ? Math.max(0, x.reachAt - t) : null;
      assert.equal(p.left, want, `${who}: ${NAMES.en[n]} castles ${x?.captured}/${g.need}, reachAt ${x?.reachAt}`);
      if (n !== me && p.left !== null) {
        assert.equal(GH.cardModel(g).rivals.find(r => r.nation === n)?.left, p.left, `${who}: the card body's "wins in N" for ${NAMES.en[n]} is the race line's number`);
        seen.castle++;
      }
    }
  }
  // ---- R4: who is named
  // #432 (fix-loop48 BREAK-2): once the player's own win is reached, a rival whose own win is not yet reached is not named
  let want = wantRival(g);
  if (want && want.left !== 0 && GH.ownWinReached(g)) want = null;
  if (!m) { assert.equal(want, null, `${who}: no line, and ${JSON.stringify(want)} is on a path`); seen.none++; }
  else {
    assert.deepEqual(m.rival ? [m.rival.nation, m.rival.path, m.rival.left] : null, want ? [want.nation, want.path, want.left] : null, `${who}: the rival that wins soonest`);
    if (m.rival?.path === 'economy' && m.rival.left === null) assert.deepEqual(rivalPaths(g, t).filter(p => p.left !== null), [], `${who}: a great work is named only while no rival has a timed path`);
    if (m.rival) seen[`named:${m.rival.path}`] = (seen[`named:${m.rival.path}`] ?? 0) + 1;
  }
  // ---- R5 (first half): the record's JSON round trip — what a reloaded page reads — gives the same model
  assert.deepEqual(GH.raceModel(JSON.parse(JSON.stringify(g))), m, `${who}: the same after a reload`);
  // ---- the words and the card, EN + JA
  for (const l of LANGS) {
    setLang(l);
    const T = GH.TEXT[l], line = GH.raceLine(m, T), ps = raceP(GH.cardHtml(GH.cardModel(g), T, { folded: true }));
    if (!m) { assert.equal(ps.length, 0, `${who} ${l}: no race line on the card`); continue; }
    assert.equal(ps.length, 1, `${who} ${l}: one race line on the card`);
    assert.deepEqual([ps[0][1], ps[0][2], ps[0][3]], [String(m.rival?.nation ?? ''), m.rival?.path ?? '', line], `${who} ${l}: the card's line is the model's`);
    assert.doesNotMatch(line, BANNED, `${who} ${l}: ${line}`);
    const [rivalPart, youPart] = m.rival ? line.split(' · ') : ['', line];
    if (m.rival) assert.ok(rivalPart.includes(NAMES[l][m.rival.nation]), `${who} ${l}: names ${NAMES[l][m.rival.nation]} — ${rivalPart}`);
    // R2 in words: no number of turns beside a great work that is not complete
    if (m.rival?.path === 'economy' && m.rival.left === null) {
      assert.doesNotMatch(rivalPart, /turn|ターン|about|約/, `${who} ${l}: ${rivalPart}`);
      assert.equal(rivalPart, l === 'en' ? `Closest rival: ${NAMES.en[m.rival.nation]} (great work ${m.rival.pct}%)` : `いちばん近いライバル：${NAMES.ja[m.rival.nation]}（大建造物 ${m.rival.pct}%）`);
    }
    if (m.you?.path === 'economy' && m.you.left === null) { assert.doesNotMatch(youPart, /turn|ターン|about|約/, `${who} ${l}: ${youPart}`); seen.youEco++; }
    // a count in the model is the number in the words
    if (m.rival && m.rival.left > 0) assert.ok(new RegExp(l === 'en' ? `about ${m.rival.left} turns? to win$` : `勝利まで約${m.rival.left}ターン$`).test(rivalPart), `${who} ${l}: ${rivalPart} (count ${m.rival.left})`);
    if (m.rival && m.rival.left === 0) assert.match(rivalPart, l === 'en' ? (m.rival.with?.length ? /their win is being confirmed$/ : /its win is being confirmed$/) : /勝ちを確かめています$/, `${who} ${l}`);   // (fix-en-their: nations named together take "their")
  }
}

const GAMES = [
  ...['idle', 'active', 'normal', 'economy', 'explore'].flatMap(strategy => ALL6.map(nation => ({ nation, strategy, seed: 1 }))),
  ...ALL6.map(nation => ({ nation, strategy: 'normal', seed: 2 })),
];
const seen = { sciExact: 0, sciOpen: 0, eco: 0, castle: 0, none: 0, youEco: 0, defeats: {}, wins: 0, after: 0 };

test(`R1–R4, R6: every look of ${GAMES.length} seeded games — rival science counts exact, no great-work turns, the castles' own timer, the right rival named, nothing after the result (EN + JA)`, async () => {
  for (const a of GAMES) {
    const tag = `${a.strategy}/${a.seed}/${NAMES.en[a.nation]}`;
    const { before, end, last } = await looksOf(a);
    assert.ok(before.length > 40 && end.length === AFTER, `${tag}: ${before.length} looks before the result, ${end.length} after`);
    const third = thirdOf(last.science.at), lastTurn = before[before.length - 1].turn, R = end[0].result;
    for (const g of before) checkLook(g, { third, lastTurn, exact: true, tag, seen });
    // R3: the castles' count goes down one a turn while the world's timer stands
    for (let i = 1; i < before.length; i++) for (const n of ALL6) {
      const a0 = before[i - 1].progress.find(x => x.nation === n), a1 = before[i].progress.find(x => x.nation === n);
      const p0 = GH.pathsOf(before[i - 1], n).find(p => p.path === 'territory'), p1 = GH.pathsOf(before[i], n).find(p => p.path === 'territory');
      if (p0?.left > 0 && p1?.left !== null && a0.reachAt === a1.reachAt) assert.equal(p1.left, p0.left - (before[i].turn - before[i - 1].turn), `${tag} t${before[i].turn}: ${NAMES.en[n]}'s castle count`);
    }
    // the look before the result: a defeat by castles or science names a winner, its win being confirmed (0)
    const by = R.paths.map(p => p.path).join('+'), lost = !R.nations.includes(a.nation), fin = GH.raceModel(before[before.length - 1]);
    if (lost) {
      seen.defeats[by] = (seen.defeats[by] ?? 0) + 1;
      assert.ok(R.nations.includes(fin.rival.nation), `${tag}: the last line names ${NAMES.en[fin.rival.nation]}, the winners are ${R.nations.map(n => NAMES.en[n])}`);
      assert.equal(fin.rival.path, R.paths.find(p => p.nations.includes(fin.rival.nation)).path, `${tag}: by its path`);
      assert.equal(fin.rival.left, 0, `${tag}: its win is being confirmed`);
      // … and a science winner was named, exactly, in every look of the last 20 turns (recs-race, owner Q-LP51-1 (a): beyond
      //  the hold a rival one capture from a castle countdown is named instead of a far estimate — was 30)
      if (by === 'science') for (const g of before.filter(x => x.turn > lastTurn - 20)) { const m = GH.raceModel(g); assert.ok(R.nations.includes(m.rival.nation) && m.rival.path === 'science' && m.rival.left === (g === before[before.length - 1] || m.rival.k >= 3 ? 0 : Math.max(1, R.bell - g.turn)), `${tag} t${g.turn}: ${JSON.stringify(m.rival)}`); }   // (Q-VP436-1 (b): judged on the learn turn — 0 from the look that shows the third tech)
      // R1b (fix-sci-estimate; Q-VP436-1 (b)): the judge's stamp the count reads — every science winner's third tech came ON the result's turn
      if (by === 'science') for (const n of R.paths.find(p => p.path === 'science').nations) assert.equal(R.bell, third[n], `${tag}: ${NAMES.en[n]}'s third tech at t${third[n]}, judged t${R.bell}`);
    } else seen.wins++;
    // ---- R6: after the result — the page's frozen card (#389) and no race line, every look of Keep looking
    const ended = GH.endCastles(end[0]), sci = GH.endScience(end[0]), eco = GH.endEconomy(end[0]);
    for (const g of end) {
      const fr = GH.frozenRecord(g, ended, sci, eco), cm = GH.cardModel(fr);
      assert.equal(GH.raceModel(g), null, `${tag} t${g.turn}: no race after the result`);
      assert.equal(GH.raceModel(fr), null, `${tag} t${g.turn}: none in the frozen record`);
      assert.equal(cm.race, null);
      for (const l of LANGS) {
        setLang(l);
        for (const folded of [false, true]) assert.doesNotMatch(GH.cardHtml(cm, GH.TEXT[l], { folded }), /dg-race/, `${tag} t${g.turn} ${l}: no race line on the frozen card`);
        assert.doesNotMatch(GH.cardHtml(GH.cardModel(g), GH.TEXT[l]), /dg-race/, `${tag} t${g.turn} ${l}: nor on the record as it is`);
      }
      seen.after++;
    }
    // the standings: the winners first, each by the path it won
    const st = GH.standingsModel(end[end.length - 1]);
    assert.deepEqual(st.filter(r => r.won).map(r => r.nation).sort(), [...R.nations].sort(), `${tag}: standings winners`);
    assert.ok(st.slice(0, R.nations.length).every(r => r.won), `${tag}: winners first`);
    for (const r of st.filter(x => x.won)) assert.equal(r.best.path, R.paths.find(p => p.nations.includes(r.nation)).path, `${tag}: ${NAMES.en[r.nation]} won by`);
  }
  // the games were worth reading: every kind of line and of result was seen
  assert.ok(seen.sciExact > 500 && seen.sciOpen > 2000, `science counts checked: ${seen.sciExact} exact, ${seen.sciOpen} ended first`);
  assert.ok(seen.eco > 10_000 && seen.castle > 200 && seen.youEco > 300, JSON.stringify(seen));
  for (const k of ['named:science', 'named:territory', 'named:economy']) assert.ok(seen[k] > 200, `${k}: ${seen[k]}`);
  // (econ-escort, owner Q-EL-1/2: with the player's escort:200 one more economy game is a win — territory defeats 6 → 5)
  assert.ok(seen.defeats.science >= 3 && seen.defeats.territory >= 5 && seen.wins >= 15, JSON.stringify({ ...seen.defeats, wins: seen.wins }));
  assert.equal(seen.after, GAMES.length * AFTER);
});

// ------------------------------------------------------------------ R5: a reload through the world itself
const TURN = 12_000;
const pageWorld = async wall => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
  turn: 12, delay: 3, landMs: 400, wall, goal: true, camps: true, travelers: true, ...ALL });
/** The world joined as `nation` at its 4th second, brought to `ms` — read like the page every 2–7 s, or not read at all. */
async function worldAt(nation, ms, poll) {
  let real = 1_000_000, at = 0, i = 0;
  const live = await pageWorld(() => real);
  const cadence = [2_000, 3_500, 7_000, 5_200, 2_100, 6_600, 4_400, 3_000];
  const reads = () => { live.clock(); live.goal(); live.camps?.(); live.summary(); live.herald('/h/demo/goal', new URL('http://x/h/demo/goal')); };
  const until = target => { while (at < target) { const d = poll ? Math.min(cadence[i++ % cadence.length], target - at) : target - at; real += d; at += d; if (poll) reads(); } };
  until(900); live.seen();
  until(4_000); assert.equal(live.testPlay.join(nation).ok, true);
  until(ms);
  return { live, step: () => { real += TURN; live.clock(); return live.goal(); } };
}
const lineOf = (g, l) => { setLang(l); return GH.raceLine(GH.raceModel(g), GH.TEXT[l]); };

test('R5: a world made again with nothing read in between (a reload\'s replay) has the same learn bells and the same race line as the page that polled — at four reload turns, on to the result', async () => {
  let lines = 0;
  for (const [nation, turns] of [[0, 57], [0, 82], [0, 102], [3, 67]]) {
    const ms = 10_000 + turns * TURN;
    const A = await worldAt(nation, ms, true), B = await worldAt(nation, ms, false);
    let a = A.live.goal(), b = B.live.goal();
    const tag = `${NAMES.en[nation]} reload at t${a.turn}`, rows = [];
    assert.equal(b.turn, a.turn);
    assert.ok(a.science.at.flat().some(Number.isInteger), `${tag}: a tech is known (a state worth comparing)`);
    for (let k = 0; k < 120 && !b.result; k++) {
      assert.deepEqual(b.science.at, a.science.at, `${tag} t${a.turn}: the same learn bells`);
      assert.deepEqual(GH.raceModel(b), GH.raceModel(a), `${tag} t${a.turn}: the same race`);
      for (const l of LANGS) assert.equal(lineOf(b, l), lineOf(a, l), `${tag} t${a.turn} ${l}`);
      assert.match(lineOf(b, 'en'), /^(Race|Closest rival): /, `${tag} t${b.turn}`);   // (#433 recs-lp48: "Closest rival" for an untimed great work)
      rows.push(b); lines++;
      a = A.step(); b = B.step();
    }
    assert.deepEqual(b.result, a.result, `${tag}: the same result`);
    assert.ok(b.result, `${tag}: the game ended`);
    // the reloaded page's counts are still exact, to the end
    const third = thirdOf(b.science.at), lastTurn = rows[rows.length - 1].turn, s = { sciExact: 0, sciOpen: 0, eco: 0, castle: 0, none: 0, youEco: 0 };
    for (const g of rows) checkLook(g, { third, lastTurn, exact: true, tag, seen: s });
    assert.ok(s.sciExact + s.sciOpen > 10, `${tag}: ${JSON.stringify(s)}`);
  }
  // (Q-RI21-1 (d): Dunmar's idle game ends at Fjordal's castles 92, not 105 — 116 looks today, was > 120)
  assert.ok(lines > 110, `${lines} looks compared`);
});

test('R5: save.mjs\'s own replay() of a science world — the reloaded world\'s record gives every view the same race line', async () => {
  const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };
  const hand = () => { let real = 1_000_000; return { c: createClock(() => real), move: ms => { real += ms; } }; };
  const ls = memory(), X = hand(), one = await pageWorld(X.c.wall);
  const rec = createRecorder({ storage: ls, worldId: 'w', clock: X.c });
  X.move(700); rec.seen(one);
  // ~125 turns of a page that reads every 3–8 s and posts once (keyless: refused, the same at the replay)
  for (let k = 0; k < 180; k++) {
    X.move(3_000 + (k % 4) * 1_700);
    one.goal(); one.summary();
    // (the page's join is a signed POST the save replays; keyless, the world's test join stands in for it — made at the
    //  clock reading of a recorded POST, and again at that reading when the replay takes that POST)
    if (k === 1) { X.c.freeze(); assert.equal(one.testPlay.join(2).ok, true); X.c.thaw(); await rec.post('POST', '/gw/f/relay', JSON.stringify({ tx: 'AAAA' }), () => one.relay('POST', '/gw/f/relay', { tx: 'AAAA' })); }
    rec.tick(one.turn());
  }
  rec.write();
  const Y = hand(), two = await pageWorld(Y.c.wall);
  let joined = 0;
  await replay({ seen: () => two.seen(), relay: (...a) => { if (!joined++) assert.equal(two.testPlay.join(2).ok, true); return two.relay(...a); } }, readSave(ls, 'w').save, Y.c);
  assert.equal(joined, 1);
  const a = one.goal(), b = two.goal();
  assert.equal(b.turn, a.turn);
  assert.ok(a.turn > 115 && !a.result, `turn ${a.turn}`);
  assert.deepEqual(b.science.at, a.science.at, 'the same learn bells after the replay');
  assert.ok(a.science.at.filter(r => r.filter(Number.isInteger).length === 2).length >= 2, `two nations know two techs: ${JSON.stringify(a.science.at)}`);
  assert.deepEqual(b, a, 'the whole goal record');
  // each nation's view of the same record
  for (const P of ALL6) {
    const va = { ...a, player: P }, vb = { ...b, player: P };
    assert.deepEqual(GH.raceModel(vb), GH.raceModel(va), `${NAMES.en[P]}'s view`);
    for (const l of LANGS) assert.equal(lineOf(vb, l), lineOf(va, l), `${NAMES.en[P]}'s view ${l}`);
    // (fix-race-sci, Q-FRS-1 (a): a view whose nation researches and lacks a tech the science rival lacks names it
    //  without a count)
    const mb = GH.raceModel(vb);
    if (mb.rival?.path === 'science' && mb.rival.left === null) {
      assert.ok(GH.playerMayCut(GH.scienceModel(vb), mb.rival.nation), `${NAMES.en[P]}'s view: no count only when it may cut it`);
      assert.match(lineOf(vb, 'en'), /^Closest rival: \w+ \(science 2\/3\) · /, `${NAMES.en[P]}'s view: ${lineOf(vb, 'en')}`);
    } else assert.match(lineOf(vb, 'en'), /^Race: \w+ \((science 2\/3|holds 3\/3 flag castles)\) — about \d+ turns? to win · /, `${NAMES.en[P]}'s view: ${lineOf(vb, 'en')}`);
  }
});

// ------------------------------------------------------------------ R7: the player researches
test('R2–R5 hold while the player researches too (6 seeded games): no great-work turns, the right rival named, the card\'s line, the reload', async () => {
  const s = { sciExact: 0, sciOpen: 0, eco: 0, castle: 0, none: 0, youEco: 0 };
  let own = 0;
  for (const nation of ALL6) {
    const { before, last } = await looksOf({ nation, strategy: 'idle', seed: 1, research: true, after: 0 });
    for (const g of before) { checkLook(g, { third: thirdOf(last.science.at), lastTurn: before[before.length - 1].turn, exact: false, tag: `research/${NAMES.en[nation]}`, seen: s }); if (GH.raceModel(g)?.you?.path === 'science') own++; }
  }
  // (recs-race Q-LP51-1 (a): far science estimates give way to 2/3-castles rivals beyond the hold — 124 of these looks
  //  name science today, was > 150; 88 since Q-RI21-1 (d), Borealis's waves a turn later: the castles end some of these games sooner)
  assert.ok(own > 150 && s['named:science'] > 80, `the player's own science was on the line ${own} times; ${JSON.stringify(s)}`);
});

test('R7: a rival\'s science count, when the line shows one while the player researches, is exact (fix-race-sci, Q-FRS-1/2 (a))', async () => {
  // (verify-tg33: `after: 3` — the record that holds a rival's third tech comes with the result; with `after: 0` the
  //  game stops short of it, no row is read and this test passes without asserting anything)
  // D-test-gaps-33-1 / Q-TG33-1 was: a tech the player learns first makes the rivals' open techs 20 % cheaper (and what
  // they had pledged counts in full), so #427's count read 2–30 turns too high. #435 (fix-race-sci; owner 2026-12-04:
  // Q-FRS-1 (a), Q-FRS-2 (a)): a count only when every steady replay of the rival's research that fits the record gives
  // one bell, and none while the player researches and lacks a tech the rival lacks (playerMayCut) — the rival is then
  // named without one. Every count shown is to the judged turn (fix-sci-estimate), exact.
  let rows = 0, shown = 0, hidden = 0;
  const off = [];
  for (const nation of ALL6) {
    const { before, last } = await looksOf({ nation, strategy: 'idle', seed: 1, research: true, after: 3 });
    const third = thirdOf(last.science.at);
    for (const g of before) for (const n of ALL6) if (n !== g.player && third[n] !== null) {
      const p = GH.pathsOf(g, n, g.turn).find(x => x.path === 'science');
      if (!(p.k > 0)) continue;
      rows++;
      if (p.left === null) {
        hidden++;
        const sm = GH.scienceModel(g), x = GH.sciRange(sm, n, g.turn);
        assert.ok(GH.playerMayCut(sm, n) || !x?.exact, `${NAMES.en[nation]} researching, t${g.turn}: ${NAMES.en[n]}'s count is hidden only when the player may cut it or the record cannot tell it`);
        continue;
      }
      shown++;
      // (the judged turn is the third tech's own stamp since Q-VP436-1 (b), owner 12-04: lag 0, as R1)
      const want = p.k >= 3 ? 0 : Math.max(1, third[n] - g.turn);
      if (p.left !== want) off.push(`${NAMES.en[nation]} researching, t${g.turn}: ${NAMES.en[n]} science ${p.k}/3 "about ${p.left} turns" — its third tech came at t${third[n]}, judged t${third[n]}`);
    }
  }
  assert.ok(rows > 200, `rival counts read against a third tech that came: ${rows}`);
  // (seed 1's researching players know a tech from early on: every count of these games is hidden — the shown ones of
  //  researching games are graded over 5 seeded games in web-frontier-demo-fix-race-sci.test.mjs)
  assert.ok(hidden > 200, `counts hidden while the player researched: ${hidden} (shown ${shown})`);
  assert.deepEqual(off.slice(0, 3), [], `${off.length} of ${shown} shown counts are not exact`);
});

// ------------------------------------------------------------------ R8
test('R8: PR CI runs the browser check of test-gaps-33 (walletless-demo, muted, the runtime mute belt)', () => {
  const yml = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const i = yml.indexOf('run: node test-gaps-33-race.mjs --dir dist-pages');
  assert.ok(i > 0, 'ci.yml runs demo/test-gaps-33-race.mjs on the built bundle');
  const step = yml.slice(yml.lastIndexOf('- name:', i), i);
  assert.match(step, /working-directory: permutation-gateway\/demo/);
  assert.match(step, /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs/);
  assert.ok(yml.lastIndexOf('walletless-demo:', i) > 0 && i > yml.indexOf('node build.mjs --out dist-pages'), 'in the walletless-demo job, after the bundle is built');
  const src = readFileSync(new URL('../demo/test-gaps-33-race.mjs', import.meta.url), 'utf8');
  assert.match(src, /chromium\.launch\(muted\(\{ headless: true \}\)\)/, 'the browser starts muted');
  assert.match(src, /testPlay\.join\(0\)/, 'joined by the keyless test join');
  assert.doesNotMatch(src, /data-act="join"|\.click\([^)]*join/i, 'the page\'s Join is never pressed');
  assert.match(src, /nothing signed but the load-time preflight/, 'and it counts what the page signs');
});

// ------------------------------------------------------------------ R9
// (in the scripted games the AI's techs come at even gaps and the division leaves no rest, so "round to nearest" and
//  "the last tech's gap alone" read the same there — and #429's hand cases all leave a rest of .8 or none)
// (fix-race-sci: sciLeft is now a whole-science replay of the world's research (sciRange), not "paid ÷ turns": the count
//  rounds no rest, it is the bell the replay's pledges reach the cost. test-gaps-33's two hand records are no AI's —
//  with techs 2 and 3 cheaper since 90 the AI takes one of them, not tech 1 at 115; techs at 61 and 115 are no steady
//  rate — and give no count (D-fix-race-sci-4). The same two properties, on records the world's AI makes:)
test('R9: sciLeft is a count up to the bell the whole-science pledges reach the cost — a discount after its last tech, and records no AI makes (hand cases)', () => {
  const at = rows => ALL6.map(n => rows[n] ?? [null, null, null, null]);
  const sm = rows => ({ start: 43, cost: 60, need: 3, disc: [2000, 3], at: at(rows) });
  // Borealis learned techs 0 and 1 at 79 and 115 (10 science an hour, 60 a tech); three other nations learn techs 2 and 3
  // at 116–118 → its next tech costs 24: it holds 5 at 118 and pledges 5 at 118, 121, 124, 127 and the last 4 at 130 (the
  // pace "24 × 72 ÷ 120 = 14.4 turns" rounded UP: 115 + 15) — never 129
  const three = { 1: [79, 115, null, null], 0: [null, null, 116, 116], 2: [null, null, 117, 117], 3: [null, null, 118, 118] };
  for (const d of [4, 5, 10, 14]) assert.equal(GH.sciLeft(sm(three), 1, 115 + d), 15 - d, `${d} turns after its second tech`);
  // and the race line says it to the judged turn, 130 (sciJudgeLeft; the learn bell itself since Q-VP436-1 (b), lag 0 —
  // 129 under fix-sci-estimate's old judge)
  assert.equal(GH.sciJudgeLeft(GH.sciLeft(sm(three), 1, 120)), 10);
  // test-gaps-33's own hand records: no AI makes them — no count, never a guess
  assert.equal(GH.sciLeft(sm({ 1: [79, 115, null, null], 0: [null, null, 90, 91], 2: [null, null, 92, 93], 3: [null, null, 94, 95] }), 1, 116), null);
  assert.equal(GH.sciLeft(sm({ 1: [61, 115, null, null] }), 1, 116), null);
  assert.equal(GH.sciLeft(sm({ 1: [97, 115, null, null] }), 1, 116), null);
});
