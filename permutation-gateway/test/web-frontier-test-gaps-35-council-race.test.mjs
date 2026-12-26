// test-gaps-35 (2026-12-03): the world council (#392) on #429's race model and the result's standings — each case is a
// deliberate break of goalhud.mjs that left every PR-CI test green (reports/test-gaps-35.md, sweep ids in []).
// Only pathsOf's council part and standingsModel / standWords are read here: raceModel / raceLine / sooner / raceWords /
// sciLeft are being changed by open PRs #432 #433 #435 #436 and are not asserted.
//   K1 [G1]  before the FIRST council no council is "being counted": the turn `sessionEvery` before the first council is
//            no council's turn (next = the first council, not first − every).
//   K2 [G2]  on the council's own turn, once the record's nextSession has moved on and that council is not counted yet,
//            it is the pending one (next = this turn, due 0).
//   K3 [G7]  `due` (the ranking's "one council from winning") needs a nation chosen ONCE with enough votes; enough votes
//            alone, never chosen, is not due.
//   K4 [G6]  a nation's own entry in the leanings is never a vote for itself (only OTHER nations choose).
//   K2 also [G25]: on the council's own turn the words do not say "being counted" (EN + JA; the "next council" wording is Q-LP49-2's, open).
//   K5 [G17, G18, G19, G21, G26]  standings: a winner's row is the path it WON BY even when another path is as far along; among
//            equal shares the path with fewer turns left; an old result with no `paths` names its `nations` as castle
//            winners; the council words say "chosen k/need", not need/k (EN + JA).
//   K6–K14  screens/demodiplo.mjs (pure): request materials rotate [P5]; aid caravans — road cap, capacity, two-hex
//            road [S2 S3 S5], where a caravan stands [S7]; a loss share rounded [V4]; the favour cap's window before the
//            first council [WN1]; opinion — a kept truce leaves the window, aid gross (Q-FDIP-2 a, decided), ties to the
//            lower index [O3 O6 A1]; a council's spend and the recheck's `earned` [RC2 SE1 SE2 SE3]; a partial pledge
//            [PL5]; the war window / truce end / self counter-vote edges [W3 T1 PL3]. mediate() and recordOf() are
//            changed by open PR #436 and are not asserted.
// KEY-FREE: hand-made goal records and diplomacy states only. No world, no network, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT, pathsOf, standingsModel, standWords, standingsHtml } from '../demo/src/goalhud.mjs';
import * as D from '../screens/demodiplo.mjs';

const RULES = { needStreak: 2, needVotes: 3, firstSession: 50, sessionEvery: 30 };
/** A goal record with the council on: start 0 → councils at 50, 80, 110 … */
const rec = ({ turn = 60, nextSession = 80, streak = null, leaning = {}, sessions = [], result = null, extra = {} } = {}) => ({
  posted: 0, player: 2, turn, need: 3, result, paths: ['territory', 'diplomacy'], progress: [], castles: [], rules: { holdBells: 12 }, favours: [0, 1, 2, 3, 4, 5],
  diplomacy: { rules: RULES, start: 0, nextSession, streak, leaning, sessions }, ...extra });
const dip = (g, n) => pathsOf(g, n).find(p => p.path === 'diplomacy') ?? null;
const THREE = { 0: 4, 1: 4, 3: 4 };

test('K1 before the first council nothing is "being counted": next is the first council', () => {
  // turns 20 … 49: the record says the first council (50); 50 − 30 = 20 was never a council
  for (const turn of [20, 21, 35, 49]) {
    const p = dip(rec({ turn, nextSession: 50, streak: { nation: 4, count: 1 }, leaning: THREE }), 4);
    assert.equal(p.next, 50, `turn ${turn}`);
    assert.equal(p.due, 50 - turn, `turn ${turn}: due at the first council`);
    assert.equal(TEXT.en.race.diplomacy(p.k, p.need, p.votes, p.needVotes, p.next, p.now).includes('being counted'), false, `turn ${turn}`);
  }
  // a later council start: the same at its own offset
  const late = { ...rec({ turn: 70, nextSession: 100, leaning: THREE, streak: { nation: 4, count: 1 } }) };
  late.diplomacy = { ...late.diplomacy, start: 50 };
  assert.equal(dip(late, 4).next, 100);
});

test('K2 on the council\'s own turn, nextSession moved on and the council not counted yet: it is the pending one', () => {
  const g = rec({ turn: 80, nextSession: 110, streak: { nation: 4, count: 1 }, leaning: THREE, sessions: [{ bell: 50, chosen: 4 }] });
  const p = dip(g, 4);
  assert.equal(p.next, 80);
  assert.equal(p.due, 0);
  assert.match(TEXT.en.race.diplomacy(p.k, p.need, p.votes, p.needVotes, p.next, p.now + 1), /the council of turn 80 is being counted/);
  assert.match(TEXT.ja.race.diplomacy(p.k, p.need, p.votes, p.needVotes, p.next, p.now + 1), /ターン 80 の会議を数えています/);
  // [G25] the words: "being counted" only once the council's turn is past; on its own turn it is not said, in either language.
  //  (verify-pr441: how the "next council" part itself reads — turn N, "(in k turns)", turns only — is r0ze's open
  //  Q-LP49-2 and is NOT pinned here; the two lines that asserted "…, next council turn 80$" went red under (a) and (b).)
  assert.doesNotMatch(TEXT.en.race.diplomacy(p.k, p.need, p.votes, p.needVotes, 80, 80), /being counted/);
  assert.doesNotMatch(TEXT.ja.race.diplomacy(p.k, p.need, p.votes, p.needVotes, 80, 80), /数えています/);
  // once counted (in the sessions), the next one
  assert.equal(dip({ ...g, diplomacy: { ...g.diplomacy, sessions: [{ bell: 50, chosen: 4 }, { bell: 80, chosen: null }] } }, 4).next, 110);
  // a turn before it, the record still names 80 itself (not pending): next 80
  assert.equal(dip(rec({ turn: 79, nextSession: 80, leaning: THREE, sessions: [{ bell: 50, chosen: 4 }] }), 4).next, 80);
});

test('K3 due needs a nation chosen once AND enough votes now; votes alone are not due', () => {
  const S50 = [{ bell: 50, chosen: null }];
  const never = dip(rec({ turn: 60, nextSession: 80, sessions: S50, streak: null, leaning: THREE }), 4);
  assert.deepEqual([never.k, never.votes, never.due, never.left], [0, 3, null, null]);
  const other = dip(rec({ turn: 60, nextSession: 80, sessions: S50, streak: { nation: 1, count: 1 }, leaning: THREE }), 4);
  assert.equal(other.due, null, 'another nation\'s streak');
  const once = dip(rec({ turn: 60, nextSession: 80, sessions: S50, streak: { nation: 4, count: 1 }, leaning: THREE }), 4);
  assert.equal(once.due, 20);
  const short = dip(rec({ turn: 60, nextSession: 80, sessions: S50, streak: { nation: 4, count: 1 }, leaning: { 0: 4, 1: 4 } }), 4);
  assert.equal(short.due, null, 'chosen once, 2 votes');
});

test('K4 a nation\'s own leaning is never a vote for itself', () => {
  const g = rec({ leaning: { 4: 4, 0: 4 } });
  assert.equal(dip(g, 4).votes, 1);
  assert.equal(dip(rec({ leaning: { 4: 4 } }), 4), null, 'its own leaning alone: not on the path');
});

test('K5 standings: the path won by, ties by turns left, old results without paths, the council words (EN + JA)', () => {
  // Fjordal (5) won by its great work; its science is also complete (3/3, frac 1 too): the row says the great work
  const sci = { rules: { need: 3, cost: 60 }, start: 0, known: [0, 0, 0, 0, 0, 3], village: 0, perHour: 0, techs: [] };
  const site = (nation, share) => ({ nation, p: nation, q: 2, tile: 9, share, done: null });
  const base = { posted: 0, player: 0, turn: 150, need: 3, progress: [], castles: [], rules: { holdBells: 12 }, favours: [0, 1, 2, 3, 4, 5], science: sci,
    economy: { rules: { cost: [1, 1, 1] }, start: 0, sites: [site(5, 1), site(2, 0.4)] } };
  for (const order of [['science', 'economy'], ['economy', 'science']]) {
    const g = { ...base, paths: ['territory', ...order], result: { state: 'lost', bell: 148, nations: [5], paths: [{ path: 'economy', nations: [5] }] } };
    const row = standingsModel(g).find(r => r.nation === 5);
    assert.equal(row.won, true);
    assert.equal(row.best.path, 'economy', `paths ${order}`);
    assert.equal(standWords(row.best, TEXT.en), 'Great work: 100% built');
  }
  // a non-winner with two paths equally far along: the one with fewer turns left. Dunmar (3) at the result (148): castles
  //  3/3 captured, none long yet (frac 0.5, wins at reachAt) and the marker held 30 of 60 turns (frac 0.5, 30 left)
  const tie = reachAt => ({ ...base, paths: ['territory', 'exploration'], economy: undefined, science: undefined,
    progress: [{ nation: 3, captured: 3, capturedLong: 0, reachAt }], exploration: { rules: { holdBells: 60 }, start: 0, holder: 3, since: 118 },
    result: { state: 'lost', bell: 148, nations: [5], paths: [{ path: 'territory', nations: [5] }] } });
  for (const [reachAt, path] of [[158, 'territory'], [198, 'exploration']]) {
    const ps = pathsOf(tie(reachAt), 3, 148);
    assert.deepEqual(ps.map(p => [p.path, p.frac, p.left]), [['territory', 0.5, reachAt - 148], ['exploration', 0.5, 30]], 'the tie as built');
    assert.equal(standingsModel(tie(reachAt)).find(r => r.nation === 3).best.path, path, `castles in ${reachAt - 148}, marker in 30`);
  }
  // an old result (before the win-path registry) has no `paths`: its nations won by the castles
  const old = { ...base, paths: ['territory'], economy: undefined, science: undefined, progress: [{ nation: 1, captured: 3, capturedLong: 3, reachAt: 148 }],
    result: { state: 'lost', bell: 148, nations: [1] } };
  const st = standingsModel(old);
  assert.deepEqual([st[0].nation, st[0].won, st[0].best.path], [1, true, 'territory']);
  assert.equal(st.filter(r => r.won).length, 1);
  // the council words: chosen k of need in a row — 1 of 2 is not "2/1"
  const one = { path: 'diplomacy', frac: 0.5, left: null, k: 1, need: 2, votes: 0, needVotes: 3, next: null, now: 150 };
  assert.equal(standWords(one, TEXT.en), 'World council: chosen 1/2 in a row');
  assert.equal(standWords(one, TEXT.ja), '世界会議：続けて 1/2 回選ばれた');
  // [G26] no rows (no result): no standings section at all
  assert.equal(standingsHtml([], TEXT.en), '');
  assert.equal(standingsHtml(standingsModel({ ...base, paths: ['territory'], result: null }), TEXT.ja), '');
});

// ------------------------------------------------------------------ demodiplo.mjs mechanics (pure; not #436's mediate/recordOf)
const started = (over = {}) => { const st = D.createDiplomacy({ ...D.DEMO_DIPLOMACY, ...over }); st.start = 0; return st; };
const line = n => Array.from({ length: n }, (_, i) => ({ q: i, r: 0 }));

test('K6 [P5] a nation\'s requests rotate through the materials (Food, Wood, Stone, Food …)', () => {
  const st = started();
  const mats = [];
  let b = 1;
  for (let k = 0; k < 4; k++) {
    for (; b < 400; b++) { const r = D.postRequests(st, b, [0]); if (r.length) { mats.push(r[0].mat); break; } }
    const open = st.requests.find(r => r.state === 'open');
    open.state = 'filled'; open.closed = b;   // (filled at once: the next one is due requestEvery turns after it was posted)
  }
  assert.deepEqual(mats, [0, 1, 2, 0]);
  // another nation starts one material on: nation 1's first request asks for Wood
  assert.equal(D.postRequests(started(), 2, [1])[0].mat, 1);
});

test('K7 [S2, S3, S5] aid: at most maxOnRoad caravans a sender, a caravan carries at most `capacity`, a path needs two hexes', () => {
  const st = started();
  for (const n of [1, 2, 3]) D.postRequests(st, 1 + n, [n]);
  const reqs = st.requests.filter(r => r.state === 'open');
  assert.equal(reqs.length, 3);
  const send = (r, path = line(4)) => D.sendAid(st, { from: 0, request: r.id, path, stores: [999, 999, 999], bell: 5 });
  assert.equal(send(reqs[0], line(1)).code, 'NoPath', 'one hex is no road');
  assert.equal(send(reqs[0], []).code, 'NoPath');
  assert.equal(st.rules.maxOnRoad, 2);
  assert.equal(send(reqs[0]).ok, true);
  assert.equal(send(reqs[1]).ok, true);
  assert.equal(send(reqs[2]).code, 'OnRoad', 'a third caravan on the road is refused');
  assert.equal(st.caravans.filter(c => c.from === 0).length, 2);
  // a smaller caravan (the rules take `capacity`): a request of 100 gets 50, then the other 50
  const small = started({ capacity: 50, requestMin: 100, requestMax: 100 });
  const q = D.postRequests(small, 2, [1])[0];
  assert.equal(q.amount, 100);
  const a = D.sendAid(small, { from: 0, request: q.id, path: line(4), stores: [999, 999, 999], bell: 3 });
  assert.equal(a.units, 50);
  assert.equal(D.lackOf(small, q), 50);
});

test('K8 [S7] a caravan stands `speed` hexes further each turn, at its last hex once there', () => {
  const st = started();
  const r = D.postRequests(st, 2, [1])[0];
  const path = line(8);
  const { caravan: c } = D.sendAid(st, { from: 0, request: r.id, path, stores: [999, 999, 999], bell: 4 });
  assert.equal(st.rules.speed, 3);
  assert.equal(c.arrive, 4 + D.walkTurns(st.rules, 8));
  assert.deepEqual([4, 5, 6, 7, 20].map(b => D.caravanAt(st, c, b).q), [0, 3, 6, 7, 7]);
});

test('K9 [V4] a clash\'s share of a loss is recorded rounded to the nearest troop', () => {
  const st = started();
  D.recordLoss(st, 5, 1, 2, 24.6);
  D.recordLoss(st, 5, 1, 2, 24.4);
  assert.deepEqual(st.damage.map(x => x.troops), [25, 24]);
});

test('K10 [WN1] the favour cap is a council window\'s: the turns before the first council are a window of their own', () => {
  const st = started({ requestMin: 120, requestMax: 120 });
  assert.equal(st.rules.favourCap, 15);
  const give = (b, arriveBy) => {
    const r = D.postRequests(st, b, [1])[0] ?? st.requests.find(x => x.state === 'open' && x.nation === 1);
    const a = D.sendAid(st, { from: 0, request: r.id, path: line(2), stores: [999, 999, 999], bell: b });
    assert.equal(a.ok, true, JSON.stringify(a));
    return D.deliver(st, arriveBy)[0].favour;
  };
  // 120 units before the first council (turn 50): 20 favour's worth, capped at 15
  assert.equal(give(30, 31), 15);
  // 120 more just after it (turn 55, window 1): the net over the opinion window is 240 = 40, 15 already earned → the cap again
  assert.equal(give(54, 55), 15);
  assert.equal(st.favour[0], 30);
});

test('K11 [O3, O6, A1] opinion: a kept truce leaves the window; aid is counted gross (Q-FDIP-2 a); a tie votes the lower index', () => {
  // a truce mediated by 0 between 1 and 2, kept at turn 20: liked by both for the 60-turn opinion window, then not
  const st = started();
  st.truces.push({ by: 0, a: 1, b: 2, bell: 0, end: 20, state: 'kept' });
  assert.equal(D.opinionOf(st, 1, 0, 79), st.rules.mediationOpinion);
  assert.equal(D.opinionOf(st, 1, 0, 80), 0, 'turn 20 is outside (80 − 60, 80]');
  // Q-FDIP-2 (a): opinion does not net aid — a wash leaves both liking each other
  assert.equal(st.rules.opinionNet, false);
  const w = started();
  w.aid.push({ bell: 10, from: 0, to: 1, units: 100, mat: 0 }, { bell: 11, from: 1, to: 0, units: 100, mat: 0 });
  assert.equal(D.opinionOf(w, 1, 0, 12), 10);
  assert.equal(D.opinionOf(w, 0, 1, 12), 10);
  // the same with the rule switched on: netted to 0
  const n = started({ opinionNet: true });
  n.aid.push(...w.aid);
  assert.equal(D.opinionOf(n, 1, 0, 12), 0);
  // a voter liking two nations equally votes the lower index (D-verify-dip-1)
  const t = started();
  t.aid.push({ bell: 10, from: 2, to: 0, units: 80, mat: 0 }, { bell: 10, from: 4, to: 0, units: 80, mat: 0 });
  assert.equal(D.aiVoteOf(t, 0, 12), 2);
});

test('K12 [RC2, SE1, SE2, SE3] a council: taken-back favour leaves `earned` too; spend over maxSpend or against itself is not spent; bought votes are spent once', () => {
  // recheck: favour earned by a wash is taken back from favour AND earned
  const st = started();
  st.aid.push({ bell: 10, from: 0, to: 1, units: 60, mat: 0 }, { bell: 12, from: 1, to: 0, units: 60, mat: 0 });
  st.credits.push({ bell: 10, from: 0, to: 1, favour: 10 });
  st.favour[0] = 10; st.earned[0] = 10;
  assert.deepEqual(D.recheckFavour(st, 50), [{ from: 0, to: 1, favour: 10 }]);
  assert.deepEqual([st.favour[0], st.earned[0]], [0, 0]);
  // the session's spend
  const s = started();
  s.favour = [100, 100, 100, 100, 100, 100];
  const none = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null };
  const r1 = D.session(s, 50, none, { 1: { buy: 3 }, 2: { counter: { 2: 1 } }, 3: { buy: 1, counter: { 3: 2 } } });
  assert.equal(r1.spend[1], undefined, 'three votes are over maxSpend (2): nothing spent');
  assert.equal(r1.spend[2], undefined, 'a counter-vote against itself is not spent');
  assert.deepEqual(r1.spend[3], { buy: 1, counter: {} }, 'only the vote it may buy');
  assert.deepEqual(s.favour, [100, 100, 100, 80, 100, 100]);
  // the player's pledge: what it bought is spent at one council, its vote stays
  const p = started();
  p.favour[0] = 100;
  assert.equal(D.pledge(p, 0, { vote: 3, buy: 1 }).ok, true);
  const spend = { 0: { buy: p.pledges.get(0).buy, counter: p.pledges.get(0).counter } };
  D.session(p, 50, { ...none, 0: 3 }, spend);
  assert.deepEqual(p.pledges.get(0), { vote: 3, buy: 0, counter: {} });
  assert.equal(p.favour[0], 80);
});

test('K13 [PL5] a pledge that names one part keeps the others', () => {
  const st = started();
  st.favour[0] = 100;
  assert.equal(D.pledge(st, 0, { vote: 3 }).ok, true);
  assert.equal(D.pledge(st, 0, { buy: 1 }).ok, true);
  assert.equal(D.pledge(st, 0, { counter: { 4: 1 } }).ok, true);
  assert.deepEqual(st.pledges.get(0), { vote: 3, buy: 1, counter: { 4: 1 } });
  assert.equal(D.pledge(st, 0, { vote: null }).ok, true);
  assert.deepEqual(st.pledges.get(0), { vote: null, buy: 1, counter: { 4: 1 } });
});

test('K14 [W3, T1, PL3] edges: a war is losses inside the last `warWindow` turns; a truce no longer holds on its end turn; no counter-vote against itself', () => {
  const st = started();
  D.recordLoss(st, 10, 1, 2, 80);
  D.recordLoss(st, 10, 2, 1, 80);
  assert.equal(st.rules.warWindow, 40);
  assert.deepEqual(D.warsOf(st, 49).map(w => [w.a, w.b]), [[1, 2]]);
  assert.deepEqual(D.warsOf(st, 50), [], 'turn 10 is outside (50 − 40, 50]');
  const t = started();
  t.truces.push({ by: 0, a: 1, b: 2, bell: 30, end: 50, state: 'on' });
  assert.equal(D.truceOn(t, 1, 2, 49), true);
  assert.equal(D.truceOn(t, 2, 1, 50), false, 'its end turn: over');
  const p = started();
  p.favour[0] = 100;
  assert.equal(D.pledge(p, 0, { counter: { 0: 1 } }).code, 'BadData');
  assert.equal(p.pledges.has(0), false);
});
