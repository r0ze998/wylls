// recs-balance: two owner-decided balance rules of the walletless demo (r0ze 2026-12-05 10:03,
// inbox 2026-12-05-1003-r0ze-ri21-era-tp.md), measured before in reports/research-i21.md and reports/measure-i21-2.md.
//   Q-RI21-1 (d)  Borealis's castle waves start one turn later in EVERY game (demogoal.mjs DEMO_GOAL.waveDelay, read by
//                 liveworld.mjs goalWave): a Fjordal science player ties Borealis's castles at 91 (a tie is the
//                 player's win) instead of losing to them at 90.
//   Q-I21-2 (b)   a council tie at the top goes to the tied nation that delivered the most aid since the start (to
//                 anyone), if that is one nation — still chosen only with 3 real votes (demodiplo.mjs tally,
//                 DEMO_DIPLOMACY.tieBreak 'aid'; measure-i21-2 variant (b)). Before: an equal top chose nobody.
// Keyless: the keyless viewer and the world's own test join (no socket, no port, nothing signed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as G from '../screens/demogoal.mjs';
import * as D from '../screens/demodiplo.mjs';
import { voteDecides, cardModel, TEXT } from '../demo/src/goalhud.mjs';

/** The science test player of web-frontier-demo-science.test.mjs (3 Libraries, then the open tech with the least left). */
async function sciencePlayer(nation, goal = true) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal, science: true });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  real += 6_000; live.clock();
  let built = 0;
  for (let i = 0; i < 260; i++) {
    if (built < 3 && live.order('Build', { item: 5 }, null).ok) built++;
    const s = live.goal().science;
    const open = s.techs.filter(t => !t.known).map(t => ({ ...t, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
    if (open.length && s.village >= Math.min(5, open[0].left)) assert.equal((await live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(s.village, open[0].left) })).body.ok, true);
    real += 12_000; live.clock();
    const g = live.goal();
    if (g.result) return { live, g };
  }
  return { live, g: live.goal() };
}

test('Q-RI21-1 (d): the rule — Borealis (1) waits one turn, nobody else; frozen', () => {
  assert.deepEqual({ ...G.DEMO_GOAL.waveDelay }, { 1: 1 });
  assert.ok(Object.isFrozen(G.DEMO_GOAL.waveDelay));
  assert.equal(G.leaderOf(5), 1, 'Borealis is Fjordal\'s rival leader');
});

test('Q-RI21-1 (d): a seeded Fjordal science game — a shared win with Borealis\'s castles at 91 (was lost to them at 90)', async () => {
  const { live, g } = await sciencePlayer(5);
  assert.equal(g.result?.state, 'won', JSON.stringify(g.result));
  assert.equal(g.result.bell - g.posted, 91);
  assert.deepEqual(g.result.paths, [{ path: 'territory', nations: [1] }, { path: 'science', nations: [5] }]);
  // Borealis marched on its own schedule, one turn after the others'
  const waves = live.goalLog().filter(x => x.kind === 'wave'), bor = waves.filter(w => w.nation === 1), rest = waves.filter(w => w.nation !== 1);
  assert.ok(bor.length >= 5 && rest.length >= 5);
  assert.equal(bor[0].bell - g.posted, G.DEMO_GOAL.graceBells + 1, 'Borealis\'s first wave: turn 29');
  assert.equal(rest[0].bell - g.posted, G.DEMO_GOAL.graceBells, 'the others\' first wave: turn 28');
  for (const w of bor) assert.equal(G.waveAt(w.bell - g.posted - 1), w.wave);
  for (const w of rest) assert.equal(G.waveAt(w.bell - g.posted), w.wave);
  assert.equal(live.goal().rules.waveDelay[1], 1, 'the goal record carries the rule');
  // the same game without the delay is the old one
  const was = await sciencePlayer(5, { waveDelay: {} });
  assert.equal(was.g.result.state, 'lost');
  assert.equal(was.g.result.bell - was.g.posted, 90);
  assert.deepEqual(was.g.result.paths, [{ path: 'territory', nations: [1] }]);
});

test('Q-RI21-1 (d): the other nations\' science games keep their result', async () => {
  for (const [nation, state, turns] of [[0, 'won', 91], [1, 'won', 91], [3, 'won', 91], [4, 'lost', 73]]) {
    const { g } = await sciencePlayer(nation);
    assert.deepEqual([g.result.state, g.result.bell - g.posted], [state, turns], `nation ${nation}`);
  }
});

// ------------------------------------------------------------------ Q-I21-2 (b): the council tie
const started = (over = {}) => { const st = D.createDiplomacy({ ...D.DEMO_DIPLOMACY, ...over }); st.start = 0; return st; };
const vote = (...c) => Object.fromEntries(c.map((x, n) => [n, x]));
/** Delivered aid as deliveries() records it (st.aid): `units` from `from` to `to`. */
const gave = (st, from, to, units, bell = 10) => st.aid.push({ bell, from, to, units, mat: 0 });
// A 3–3 top of real votes (six voters, none for itself): Aster, Borealis and Ember vote Cinder (2); Cinder, Dunmar and
// Fjordal vote Ember (4).
const tie33 = vote(2, 2, 4, 4, 2, 4);

test('Q-I21-2 (b): the rule — tieBreak \'aid\' in the demo\'s numbers, the 3 real votes kept', () => {
  assert.equal(D.DEMO_DIPLOMACY.tieBreak, 'aid');
  assert.equal(D.COUNCIL_TIE_BREAK, 'aid');
  assert.equal(D.DEMO_DIPLOMACY.needVotes, 3);
});

test('Q-I21-2 (b): a council tie at the top → the tied nation that delivered the most aid is chosen (was: nobody)', () => {
  const st = started();
  gave(st, 2, 0, 120); gave(st, 2, 3, 60); gave(st, 4, 1, 150);   // Cinder 180 delivered, Ember 150
  const t = D.tally(st, tie33);
  assert.deepEqual(t.base, [0, 0, 3, 0, 3, 0]);
  assert.deepEqual(t.tied, [2, 4]);
  assert.deepEqual(t.aidGiven, [0, 0, 180, 0, 150, 0]);
  assert.equal(t.chosen, 2, 'Cinder: tied at 3, the most aid');
  const s = D.session(st, 50, tie33);
  assert.equal(s.chosen, 2);
  assert.deepEqual(st.streak, { nation: 2, count: 1 });
  const log = st.log.find(x => x.kind === 'session');
  assert.deepEqual([log.chosen, log.tied, log.aidGiven], [2, [2, 4], [0, 0, 180, 0, 150, 0]], 'the session log says the tie and the aid');
  // the aid of every recipient counts, from the start (aid Ember delivers later turns it)
  gave(st, 4, 5, 40, 60);
  assert.equal(D.tally(st, tie33).chosen, 4, 'Ember 190 > Cinder 180');
  // 'none' is the old rule: nobody
  const old = started({ tieBreak: 'none' });
  gave(old, 2, 0, 180); gave(old, 4, 1, 150);
  assert.equal(D.tally(old, tie33).chosen, null, 'as before Q-I21-2: an equal top chooses nobody');
});

test('Q-I21-2 (b): the 3 real votes stay — a tie of 2 real votes, or a tie made by favour votes for a nation of 2, chooses nobody', () => {
  // 2–2 (Cinder 2, Ember 2): Cinder has the most aid, but only 2 real votes (research-i21 D-1: council 50's usual case)
  const st = started();
  gave(st, 2, 0, 480); gave(st, 4, 1, 390);
  const t = D.tally(st, vote(2, 4, null, 2, null, 4));
  assert.deepEqual([t.base[2], t.base[4], t.tied], [2, 2, [2, 4]]);
  assert.equal(t.chosen, null);
  // Cinder 3 real · Ember 2 real + 1 bought: a 3–3 top; Ember has the most aid but 2 real votes → nobody; Cinder more → Cinder
  const v = vote(2, 2, 4, 2, null, 4), spend = { 4: { buy: 1, counter: {} } };
  const a = started(); gave(a, 4, 1, 300); gave(a, 2, 0, 100);
  assert.deepEqual([D.tally(a, v, spend).total[2], D.tally(a, v, spend).total[4]], [3, 3]);
  assert.equal(D.tally(a, v, spend).chosen, null, 'Ember: the most aid, 2 real votes');
  const b = started(); gave(b, 4, 1, 100); gave(b, 2, 0, 300);
  assert.equal(D.tally(b, v, spend).chosen, 2, 'Cinder: the most aid, 3 real votes');
  // equal aid (0 vs 0 is the usual case): nobody
  assert.equal(D.tally(started(), tie33).chosen, null, 'no aid on either side');
});

test('Q-I21-2 (b): the page — the record carries aidGiven; "your vote decides" follows the tie-break; the rule line says it', () => {
  const st = started();
  gave(st, 2, 0, 180); gave(st, 4, 1, 150);
  const rec = D.recordOf(st, 0, 20, { votes: tie33 });
  assert.deepEqual(rec.aidGiven, [0, 0, 180, 0, 150, 0]);
  assert.equal(rec.rules.tieBreak, 'aid');
  // the player (Aster, 0) leans to Cinder: with its vote Cinder 3 = Ember 3 and Cinder delivered more → chosen; without, Ember 3 alone
  const d = { ...rec, leaning: tie33, streak: null, reach: null, nextSession: 50 };
  assert.deepEqual(voteDecides(d, 0, 20), { nation: 2, votes: 3, wins: null });
  assert.equal(voteDecides({ ...d, rules: { ...d.rules, tieBreak: 'none' } }, 0, 20), null, 'old rule: a tie chooses nobody, so the vote decides nothing');
  // (ui-trim-1217, owner r0ze 2026-12-17: the card's council rule is one line with the win condition — the tie-break is the rule's (above), no longer a sentence)
  assert.equal(TEXT.en.dipRule(3, 2), 'Chosen by the world council 2 times in a row wins (it needs votes from at least 3 of the other five nations).');
  assert.doesNotMatch(TEXT.ja.dipRule(3, 2), /同票/);
});

// Q-RB-1 (b), owner r0ze 2026-12-05 11:32 (inbox 2026-12-05-1132-r0ze-rb1.md): the card's "Next rival attack wave in N
// turns (about M troops a host)" is the rival LEADER's own next wave — Borealis's +1 counted. Display only.
async function idleWaves(nation, goal = true, turns = 70) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  const said = [];
  for (let i = 0; i < turns * 4; i++) {
    real += 3_000; live.clock();
    const g = live.goal();
    if (g.result) break;
    if (g.nextWave !== null) said.push({ turn: g.turn, at: g.nextWave, troops: g.waveTroops, wave: g.wave, card: cardModel(g).nextWave });
  }
  return { live, g: live.goal(), said };
}
/** Every reading against the bells the leader's own wave hosts really left (goal log): the next one not yet sent. */
function againstLeader(live, g, said, L) {
  const log = live.goalLog().filter(x => x.kind === 'wave' && x.nation === L), sent = [...new Set(log.map(x => x.bell))].sort((a, b) => a - b);
  const waveOf = new Map(log.map(x => [x.bell, x.wave]));
  let n = 0;
  for (const x of said) {
    const next = sent.find(b => b >= x.turn), after = sent.find(b => b > x.turn);
    if (next === undefined || (next === x.turn && after === undefined)) continue;
    const want = x.at === next ? next : after;
    assert.ok(x.at === next || (next === x.turn && x.at === after), `turn ${x.turn}: the card says ${x.at}, the leader ${L} sends at ${next}`);
    assert.equal(x.troops, G.waveTroops(waveOf.get(want)), `turn ${x.turn}: that wave's troops`);
    assert.equal(x.card, x.at - x.turn, 'the card counts to that turn');
    n++;
  }
  return { n, sent };
}

test('Q-RB-1 (b): a Fjordal player\'s card counts to Borealis\'s own (delayed) wave turn and troops', async () => {
  const { live, g, said } = await idleWaves(5);
  const { n, sent } = againstLeader(live, g, said, 1);
  assert.ok(n >= 150 && sent.length >= 3, `${n} readings, ${sent.length} Borealis waves`);
  assert.equal(sent[0] - g.posted, G.DEMO_GOAL.graceBells + 1);
  // between an undelayed wave's step and Borealis's a turn later, the card still names Borealis's wave of that number
  const gap = said.filter(x => G.waveAt(x.turn - g.posted) !== null && x.wave === G.waveAt(x.turn - g.posted));
  assert.ok(gap.length > 0 && gap.every(x => x.at === x.turn + 1 && x.card === 1), JSON.stringify(gap.slice(0, 3)));
  assert.match(TEXT.en.wave(1, 100), /^Next rival attack wave in 1 turn/);
});

test('Q-RB-1 (b): a leader with no delay (Aster → Cinder) — the card is the undelayed schedule, as before', async () => {
  const { live, g, said } = await idleWaves(0);
  const { n, sent } = againstLeader(live, g, said, 2);
  assert.ok(n >= 150);
  assert.equal(sent[0] - g.posted, G.DEMO_GOAL.graceBells);
  for (const x of said) assert.equal(G.waveAt(x.at - g.posted), x.wave + 1, `turn ${x.turn}: the next undelayed wave`);
});

test('Q-RB-1 (b): without the delay rule, the Fjordal card is the undelayed schedule again', async () => {
  const { live, g, said } = await idleWaves(5, { waveDelay: {} }, 40);
  const { n, sent } = againstLeader(live, g, said, 1);
  assert.ok(n >= 80);
  assert.equal(sent[0] - g.posted, G.DEMO_GOAL.graceBells);
});
