// item ㉑ diplomacy (owner r0ze 2026-11-30 17:17 "全部おすすめ" = Q-DIP-1..8 recommended): the walletless demo's
// DIPLOMACY win path — the world council (screens/demodiplo.mjs, liveworld option `diplomacy`) — on the win-path registry
// (screens/demowin.mjs): exactly one nation wins, chosen by OTHER nations at two councils in a row; favour from aid to
// requests and from peace between two nations really at war; counter-votes; the AI nation that favours diplomacy
// (Aster) aids and buys votes, the castle leader contests the player's voters and counter-votes. Keyless: the keyless
// viewer; the player's aid, peace and votes go through the world's own routes (POST /gw/f/sample/aid|mediate|council).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as D from '../screens/demodiplo.mjs';
import * as WP from '../screens/demowin.mjs';
import * as G from '../screens/demogoal.mjs';
import { TEXT, diplomacyModel, diplomacyRows, resultWords, goalAlerts, alertNotice, WARNING, diplomacyRace, canWords, RIVAL_RACES, ownWinReached, pathsOf, raceModel, raceLine, standingsModel, standWords, goalEvents, cardModel, cardHtml } from '../demo/src/goalhud.mjs';
import { game } from '../demo/goal-playtest.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation, { diplomacy = true } = {}) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, exploration: true, diplomacy });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turn: (k = 1) => { for (let i = 0; i < k; i++) { c.move(12_000); live.clock(); } } };
}
const started = (over = {}) => { const st = D.createDiplomacy({ ...D.DEMO_DIPLOMACY, ...over }); st.start = 0; return st; };
const path = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }];

test('the rule: requests, aid (net a pair, capped a recipient), opinion, never a vote for oneself', () => {
  const st = started();
  assert.deepEqual(D.postRequests(st, 0, [0, 1, 2]), [], 'nothing on the start bell');
  const r = D.postRequests(st, 3, [2, 0, 1]);
  assert.deepEqual(r.map(x => x.nation), [0, 1, 2], 'one a nation, from the start + its index, in nation order');
  assert.ok(r.every(x => x.amount >= st.rules.requestMin && x.amount <= st.rules.requestMax && x.amount % 10 === 0 && x.until === x.posted + st.rules.requestLife));
  assert.deepEqual(D.postRequests(st, 4, [0, 1, 2]), [], 'no second while one is open');
  const a = r.find(x => x.nation === 1);
  assert.equal(D.sendAid(st, { from: 1, request: a.id, path, stores: [999, 999, 999], bell: 4 }).code, 'Self');
  assert.equal(D.sendAid(st, { from: 0, request: 999, path, stores: [999, 999, 999], bell: 4 }).code, 'NoRequest');
  assert.equal(D.sendAid(st, { from: 0, request: a.id, path: null, stores: [999, 999, 999], bell: 4 }).code, 'NoPath');
  assert.equal(D.sendAid(st, { from: 0, request: a.id, path, stores: [0, 0, 0], bell: 4 }).code, 'Empty');
  const s1 = D.sendAid(st, { from: 0, request: a.id, path, stores: [40, 40, 40], bell: 4 });
  assert.ok(s1.ok && s1.units === 40 && s1.caravan.arrive === 5, 'what the village has, one turn on a 4-hex road');
  assert.equal(D.lackOf(st, a), a.amount - 40, 'on the road counts');
  assert.deepEqual(D.deliver(st, 4), [], 'not yet');
  const d1 = D.deliver(st, 5);
  assert.equal(d1[0].favour, Math.floor(40 / st.rules.aidPerFavour));
  assert.equal(st.favour[0], d1[0].favour);
  assert.equal(D.opinionOf(st, 1, 0, 6), Math.floor(40 / st.rules.aidPerOpinion), 'the recipient likes the sender');
  // washing: the recipient sends as much back — the second gift earns nothing, and the cap holds per recipient a window
  const back = D.postRequests(st, 40, [0]).length ? st.requests.find(x => x.nation === 0 && x.state === 'open') : st.requests.find(x => x.nation === 0);
  assert.ok(back && back.state === 'open');
  D.sendAid(st, { from: 1, request: back.id, path, stores: [40, 40, 40], bell: 6 });
  const d2 = D.deliver(st, 7);
  assert.equal(d2[0].favour, 0, 'net of what the other gave it: nothing to credit');
  const big = started({ requestMax: 500, requestMin: 500, capacity: 500 });
  const q = D.postRequests(big, 2, [1])[0];
  D.sendAid(big, { from: 0, request: q.id, path, stores: [500, 500, 500], bell: 2 });
  assert.equal(D.deliver(big, 3)[0].favour, big.rules.favourCap, 'at most favourCap from one recipient a window');
  // votes
  assert.equal(D.aiVoteOf(st, 0, 7), null, 'nobody liked enough: abstain');
  st.aid.push({ bell: 7, from: 0, to: 0, units: 999 });
  assert.notEqual(D.aiVoteOf(st, 0, 7), 0, 'never itself');
});

test('the council: ≥ needVotes of the OTHERS, the lone top total; counter-votes block; twice in a row wins; one winner', () => {
  const st = started({ firstSession: 50, sessionEvery: 25 });   // (the as-built schedule: the bells below; the decided one is pinned by the constants test)
  const v = (...c) => Object.fromEntries(c.map((x, n) => [n, x]));
  // nation 1 named by 0, 2, 3 (its own vote for itself never counts)
  assert.deepEqual(D.tally(st, v(1, 1, 1, 1, null, null)).base, [0, 3, 0, 0, 0, 0]);
  assert.equal(D.tally(st, v(1, 1, 1, 1, null, null)).chosen, 1);
  assert.equal(D.tally(st, v(1, 0, 1, null, null, null)).chosen, null, 'two votes are not enough');
  assert.equal(D.tally(st, v(1, 0, 1, 1, 0, 0)).chosen, null, 'an equal top total (3 : 3) chooses nobody');
  assert.equal(D.tally(st, v(1, 2, 1, 1, null, null), { 4: { counter: { 1: 2 } } }).chosen, null, 'two counter-votes drop it below the top');
  assert.equal(D.tally(st, v(1, 2, 1, 1, null, null), { 1: { buy: 2 }, 4: { counter: { 1: 2 } } }).chosen, 1, 'bought votes answer them');
  st.favour[4] = st.rules.favourPerVote * 2; st.favour[1] = st.rules.favourPerVote;
  const s1 = D.session(st, 50, v(1, 2, 1, 1, null, null), { 4: { counter: { 1: 2 } }, 1: { buy: 2 } });
  assert.equal(s1.chosen, null, 'nation 1 could not afford two: it spent nothing; the counters held');
  assert.equal(st.favour[4], 0, 'spent favour is gone');
  assert.equal(st.favour[1], st.rules.favourPerVote, 'unaffordable: nothing spent');
  assert.equal(D.session(st, 75, v(1, 1, 1, 1, null, null)).chosen, 1);
  assert.equal(st.reach, null, 'once is not enough');
  assert.equal(D.session(st, 100, v(2, 2, 1, 2, 2, null)).chosen, 2, 'another nation breaks the streak');
  D.session(st, 125, v(2, 2, 1, 2, 2, null));
  assert.deepEqual(st.reach, { bell: 125, nations: [2] }, 'chosen twice in a row: one nation wins');
  assert.deepEqual(st.log.filter(x => x.kind === 'elected').map(x => x.nation), [2]);
  assert.ok(D.isSession(st, 50) && D.isSession(st, 75) && !D.isSession(st, 60) && D.nextSession(st, 51) === 75);
  // pledges
  const p = started(); p.favour[0] = 100;
  assert.equal(D.pledge(p, 0, { vote: 0 }).code, 'Self');
  assert.equal(D.pledge(p, 0, { buy: 3 }).code, 'TooMany');
  assert.equal(D.pledge(p, 0, { buy: 1, counter: { 2: 1 } }).ok, true);
  p.favour[0] = 10;
  assert.equal(D.pledge(p, 0, { buy: 1 }).code, 'Favour');
});

test('peace: only a real war (both sides lost), a third nation mediates, the truce kept pays, a loss breaks it', () => {
  const st = started();
  const L = st.rules.warLoss;
  D.recordLoss(st, 5, 1, 2, L);
  assert.deepEqual(D.warsOf(st, 6), [], 'one side\'s losses are no war');
  D.recordLoss(st, 6, 2, 1, L - 1);
  assert.deepEqual(D.warsOf(st, 7), [], 'not enough on the other side');
  D.recordCastle(st, 7, 2, 1);
  assert.deepEqual(D.warsOf(st, 8).map(w => [w.a, w.b]), [[1, 2]], 'a flag castle taken is a war\'s loss');
  assert.equal(D.mediate(st, { by: 1, a: 1, b: 2, bell: 8 }).code, 'Party');
  assert.equal(D.mediate(st, { by: 0, a: 1, b: 3, bell: 8 }).code, 'NoWar');
  assert.equal(D.mediate(st, { by: 0, a: 1, b: 2, bell: 8, accepts: n => n !== 2 }).code, 'Refused');
  const m = D.mediate(st, { by: 0, a: 2, b: 1, bell: 8 });
  assert.ok(m.ok && D.truceOn(st, 1, 2, 9) && !D.truceOn(st, 1, 3, 9));
  assert.deepEqual(D.warsOf(st, 9), [], 'a war under truce is not listed');
  assert.equal(D.mediate(st, { by: 0, a: 1, b: 2, bell: 9 }).code, 'NoWar');
  D.settleTruces(st, 8 + st.rules.truceBells);
  assert.equal(st.favour[0], st.rules.mediationFavour, 'kept to its end');
  assert.equal(D.opinionOf(st, 1, 0, 30) - D.opinionOf(st, 1, 3, 30), st.rules.mediationOpinion, 'both sides like the mediator');
  const s2 = started();
  D.recordLoss(s2, 1, 1, 2, L); D.recordLoss(s2, 1, 2, 1, L);
  D.mediate(s2, { by: 0, a: 1, b: 2, bell: 2 });
  D.recordLoss(s2, 4, 1, 2, 10);
  D.settleTruces(s2, 2 + s2.rules.truceBells);
  assert.equal(s2.favour[0], 0, 'broken: no favour');
  assert.ok(s2.log.some(x => x.kind === 'truce-broken'));
  assert.equal(D.opinionOf(s2, 2, 1, 5) < 0, true, 'losses lower the opinion of the attacker');
});

test('the registry: diplomacy is live, Aster favours it; a same-turn diplomacy and castle win tie (Q-SCI-1 as built)', () => {
  assert.deepEqual(WP.WIN_PATHS.filter(p => p.live).map(p => p.key), ['territory', 'science', 'economy', 'exploration', 'diplomacy']);
  assert.deepEqual(WP.NATION_PATHS.map((x, n) => (x.path === 'diplomacy' ? n : null)).filter(n => n !== null), [0]);
  assert.ok(!WP.NATION_PATHS.some(x => x.path === 'territory'), 'Aster\'s "territory" did nothing of its own (D-item21-exploration-7); it is the diplomat now');
  const w = WP.firstWin([{ path: 'diplomacy', bell: 75, nations: [0] }, { path: 'territory', bell: 75, nations: [2] }, { path: 'exploration', bell: 76, nations: [3] }]);
  assert.deepEqual(w, { bell: 75, nations: [0, 2], paths: [{ path: 'territory', nations: [2] }, { path: 'diplomacy', nations: [0] }] });
  assert.deepEqual(WP.pathsOfResult(WP.resultOf(w, 0), 0), ['diplomacy']);
  assert.deepEqual(WP.pathsOfResult(WP.resultOf(w, 4), 4), ['territory', 'diplomacy']);
});

test('the world: the council starts with the round, requests are posted, aid really leaves the village and arrives; off by default', async () => {
  const { live, turn } = await joined(1);
  let g = live.goal();
  assert.ok(g.paths.includes('diplomacy'));
  assert.equal(g.diplomacy.start, g.posted, 'with the round');
  assert.equal(g.diplomacy.nextSession, g.posted + D.DEMO_DIPLOMACY.firstSession);
  turn(8);
  g = live.goal();
  const reqs = g.diplomacy.requests;
  assert.deepEqual([...new Set(reqs.map(r => r.nation))].sort(), [0, 2, 3, 4, 5], 'every other nation asks; the player\'s own nation does not');
  assert.ok(reqs.every(r => Number.isInteger(r.turns) && r.turns > 0), 'every request has a road from the player\'s village');
  const before = live.summary().me.stores;
  const r = reqs.find(x => before[x.mat] >= 30);
  assert.ok(r, `a request the village can serve: ${JSON.stringify(before)}`);
  const a = (await live.relay('POST', '/gw/f/sample/aid', { request: r.id })).body;
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.ok(live.summary().me.stores[r.mat] <= before[r.mat] - a.units + 1, 'the units left the village');
  assert.equal((await live.relay('POST', '/gw/f/sample/council', { vote: 1 })).body.code, 'Self');
  assert.equal((await live.relay('POST', '/gw/f/sample/council', { vote: 3 })).body.ok, true);
  assert.equal((await live.relay('POST', '/gw/f/sample/mediate', { a: 2, b: 3 })).body.code, 'NoWar');
  turn(a.arrive - a.turn + 3);   // (the judge of a bell runs after its resolve, a turn or two later)
  const log = live.diplomacyLog();
  assert.ok(log.some(x => x.kind === 'delivered' && x.from === 1 && x.to === r.nation && x.units === a.units), 'delivered');
  assert.ok(live.goal().diplomacy.favour[1] > 0, 'favour earned');
  assert.ok(live.goal().diplomacy.opinions[r.nation] > 0, 'the recipient likes the player');
  const off = await joined(1, { diplomacy: false });
  assert.equal(off.live.goal().diplomacy, undefined);
  assert.equal(off.live.diplomacyLog, null);
  assert.equal(await off.live.relay('POST', '/gw/f/sample/aid', { request: 1 }), null, 'no route when off');
});

test('games: AI-only games are what they were without diplomacy (winner, path, turn); the AI nation can win by diplomacy', async () => {
  // (fix-dip: Dunmar's idle game is no longer one of them — Aster wins it by diplomacy, Q-VDIP-3 b; see the F-3 test)
  for (const [nation, strategy] of [[0, 'idle'], [5, 'idle'], [1, 'active'], [3, 'active'], [4, 'normal']]) {
    const on = await game({ nation, strategy, turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
    const off = await game({ nation, strategy, turns: 220, science: true, economy: true, exploration: true });
    assert.deepEqual([on.result, on.by, on.paths, on.turns], [off.result, off.by, off.paths, off.turns], `${strategy} ${nation}`);
  }
  // (science, the great works and the marker off, Aster's aid from the start: the castles are slower than its election)
  const ai = await game({ nation: 2, strategy: 'idle', turns: 220, diplomacy: { aiFromBells: 0 } });
  assert.deepEqual([ai.result, ai.by, ai.paths], ['lost', 'Aster', 'diplomacy']);
  const s = ai.dip.sessions;
  assert.ok(s.length >= 2 && s.at(-1).chosen === 0 && s.at(-2).chosen === 0, 'chosen twice in a row');
  assert.ok(s.at(-1).base[0] >= D.DEMO_DIPLOMACY.needVotes && s.at(-1).votes[0] !== 0, 'by other nations; never by itself');
});

test('games: the player wins by diplomacy (Aster, Borealis, Fjordal; deterministic), contested by the rival; other paths still win with diplomacy on', async () => {
  // (finish-392b, Q-V392B-1 (b) first council at 50 then every 30, Aster aids from 50: the scripted diplomat wins at 80 as
  //  Aster, Borealis and Fjordal; Cinder and Dunmar lose to science at 107 (108 since Q-VP436-1 (b): the judge posts the third tech's own turn), Ember to Aster's castles at 73.
  //  At 40/30 (finish-392) it won at 70 as Aster, Borealis and Ember)
  for (const nation of [0, 1, 5]) {
    const a = await game({ nation, strategy: 'diplomacy', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
    assert.deepEqual([a.result, a.paths], ['won', 'diplomacy'], `nation ${nation}`);
    assert.ok(a.turns >= 80 && a.turns <= 110, `not the fastest path: ${a.turns} turns`);
    assert.deepEqual(a.dip.sessions.map(s => s.bell - (a.dip.sessions[0].bell - D.DEMO_DIPLOMACY.firstSession)), [50, 80], 'councils at 50 and 80 after the start; won at the second');
    assert.ok(a.dip.aid >= 10 && a.dip.units >= 600, 'it gave real goods');
    const last = a.dip.sessions.at(-1);
    assert.ok(last.base[nation] >= D.DEMO_DIPLOMACY.needVotes && last.votes[nation] !== nation);
    const rival = G.leaderOf(nation);
    assert.ok(a.dip.log.some(x => x.kind === 'aid' && x.from === rival), 'the rival contested its voters');
    const b = await game({ nation, strategy: 'diplomacy', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
    assert.deepEqual([b.result, b.turns, b.dip.log.length], [a.result, a.turns, a.dip.log.length], 'deterministic');
  }
  const c = await game({ nation: 2, strategy: 'active', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
  assert.deepEqual([c.result, c.paths, c.turns], ['won', 'territory', 54], 'castles');
  const e = await game({ nation: 1, strategy: 'economy', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
  assert.deepEqual([e.result, e.paths, e.turns], ['won', 'economy', 85], 'the great work');
  const x = await game({ nation: 1, strategy: 'explore', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
  assert.deepEqual([x.result, x.paths, x.turns], ['won', 'exploration', 74], 'the marker');
  const sci = await game({ nation: 0, strategy: 'idle', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
  assert.deepEqual([sci.result, sci.paths, sci.turns], ['lost', 'science', 108], 'science (Q-VP436-1 (b): the learn turn, was 107)');
});

test('the card and the result: EN + JA words, no "AI" in the new words; rows and buttons; the alerts; the boot pin', () => {
  const keys = Object.keys(TEXT.en).filter(k => /^dip|^anyRule5$|^pillDip$|^wonDip$|^lostDip$|^warnDip|^aidLabel$/.test(k));
  assert.ok(keys.length >= 40);
  const args = ['Cinder', 3, 'wood', 4];
  for (const l of ['en', 'ja']) for (const k of keys) {
    const v = TEXT[l][k];
    assert.ok(v !== undefined, `${l}.${k}`);
    const said = typeof v === 'function' ? v(...(k === 'dipSpendNow' ? [1, ['2 against Cinder']] : k === 'dipVoteNow' ? ['Cinder'] : args)) : JSON.stringify(v);
    assert.doesNotMatch(String(said), /\bAI\b|season|シーズン/i, `${l}.${k}: no "AI" or season in play (Q-UX-2)`);
  }
  const rec = { posted: 10, player: 1, turn: 70, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path),
    diplomacy: { rules: D.DEMO_DIPLOMACY, start: 10, nextSession: 85, streak: { nation: 4, count: 1 }, favour: [0, 45, 0, 0, 20, 0], opinions: { 0: 12, 2: -3, 3: 9, 4: 7, 5: 0 },
      leaning: { 0: 1, 1: 3, 2: 4, 3: 1, 4: 1, 5: null }, pledge: { vote: 3, buy: 1, counter: {} }, village: [10, 200, 50],
      requests: [{ id: 7, nation: 2, mat: 1, amount: 100, filled: 0, lack: 100, until: 90, turns: 6 }, { id: 8, nation: 3, mat: 0, amount: 60, filled: 0, lack: 60, until: 80, turns: 4 }, { id: 9, nation: 5, mat: 2, amount: 60, filled: 60, lack: 0, until: 80, turns: 4 }],
      caravans: [], wars: [{ a: 0, b: 2, lostA: 200, lostB: 100 }, { a: 1, b: 2, lostA: 200, lostB: 300 }], truces: [], sessions: [{ bell: 60, no: 1, chosen: 4, streak: 1, base: [0, 1, 0, 0, 3, 0], total: [0, 1, 0, 0, 3, 0], votes: {} }], recent: [], reach: null } };
  const dm = diplomacyModel(rec);
  assert.equal(dm.mine, 3, 'three nations lean to the player');
  assert.equal(dm.threat, 4, 'the nation chosen last time');
  assert.deepEqual(dm.requests.map(r => r.id), [7, 8], 'covered requests are not offered');
  assert.deepEqual(dm.wars.map(w => `${w.a}:${w.b}`), ['0:2'], 'not a war of the player\'s own');
  assert.equal(dm.canSpend, true);
  const rows = diplomacyRows(dm, TEXT.en);
  assert.match(rows, /data-dg="aid" data-request="7">Send 100 wood \(6 turns\)</);
  assert.match(rows, /data-dg="aid" data-request="8">Send 10 food \(4 turns\)</, 'what the village has (10 of 60)');
  assert.match(diplomacyRows(diplomacyModel({ ...rec, diplomacy: { ...rec.diplomacy, village: [0, 200, 50] } }), TEXT.en), /<span class="dg-muted">Your village has no food to send\.<\/span>/);
  assert.match(rows, /data-dg="med" data-a="0" data-b="2"/);
  assert.match(rows, /data-dg="vote" data-n="3" aria-pressed="true"/);
  assert.doesNotMatch(rows, /data-dg="vote" data-n="1"/, 'no button to vote for oneself');
  assert.match(rows, /data-dg="counter" data-n="4"/);
  assert.match(diplomacyRows(dm, TEXT.ja), /和平を取り持つ/);
  assert.equal(diplomacyModel({ ...rec, diplomacy: undefined }), null);
  // the result screen
  const won = resultWords({ result: { state: 'won', nations: [1], paths: [{ path: 'diplomacy', nations: [1] }] }, player: 1, need: 3, hold: 20 }, TEXT.en);
  assert.deepEqual([won.paths, won.line, won.text], [['diplomacy'], 'Win path: Diplomacy', TEXT.en.wonDip]);
  const lost = resultWords({ result: { state: 'lost', nations: [0], paths: [{ path: 'diplomacy', nations: [0] }] }, player: 1, need: 3, hold: 20 }, TEXT.ja);
  assert.equal(lost.line, '勝った道：外交'); assert.match(lost.text, /盟主/);
  // the alerts: a rival chosen (a warning), the player chosen (a success)
  const at = sessions => ({ ...rec, diplomacy: { ...rec.diplomacy, sessions } });
  const s1 = { bell: 60, chosen: 4, streak: 1 }, s2 = { bell: 85, chosen: 1, streak: 1 };
  assert.deepEqual(goalAlerts(at([]), at([s1])).map(x => x.kind), ['dipRival']);
  assert.deepEqual(goalAlerts(at([s1]), at([s1])).map(x => x.kind), [], 'once');
  assert.deepEqual(goalAlerts(at([s1]), at([s1, s2])).map(x => x.kind), ['dipChosen']);
  const n = alertNotice(goalAlerts(at([]), at([s1]))[0]);
  assert.match(n.words.en, /world council chose (?:Ember|エンバー) \(1\/2\)/);
  assert.equal(WARNING({ kind: 'dipRival' }), true); assert.equal(WARNING({ kind: 'dipChosen' }), false);
  assert.match(src('../demo/src/boot.mjs'), /exploration: true, diplomacy: true,/);
});

test('world 3 (as #375\'s research gate): the council lives only in the walletless demo\'s in-page world — no judge, route, page or program reads it', async () => {
  const { GOAL_KINDS } = await import('../src/frontier/world-goals.mjs');
  assert.ok(!GOAL_KINDS.some(k => k.live && k.kind === 'diplomacy'), 'the real world-goals judge has no live diplomacy goal');
  const { readdirSync, statSync } = await import('node:fs');
  const root = new URL('../../', import.meta.url).pathname, hits = [];
  const walk = d => { for (const n of readdirSync(root + d)) { const f = `${d}/${n}`; if (n === 'node_modules' || n === 'target' || n.startsWith('.')) continue; if (statSync(root + f).isDirectory()) walk(f); else if (/\.(mjs|js|rs)$/.test(n) && /demodiplo|sample\/(?:aid|mediate|council)/.test(readFileSync(root + f, 'utf8'))) hits.push(f); } };
  for (const d of ['permutation-server/web', 'permutation-gateway/src', 'permutation-prize/src']) walk(d);
  assert.deepEqual(hits, [], 'the real page, the gateway routes and judges and the prize program never name it');
  assert.doesNotMatch(src('../demo/src/goalhud.mjs'), /from ['"][^'"]*demodiplo/, 'the card reads the record only (no import)');
  assert.match(src('../screens/liveworld.mjs'), /exploration = false, diplomacy = false(?:, mapChanges = false)? \}/, 'off unless a caller turns it on (only demo/src/boot.mjs does)');
});

// ---------------------------------------------------------------- fix-dip: verify-dip F-1..3 (Q-VDIP-1..3 + Q-FDIP-1..3 recommended, r0ze 2026-12-02 12:04)
const AS_BUILT = { rivalShunsPlayer: false, chosenAgainX: 1, favourRecheck: false, aiFromBells: 75, firstSession: 50, sessionEvery: 25 };
const vote = (...c) => Object.fromEntries(c.map((x, n) => [n, x]));
/** One aid caravan from `from` to `to` (a request of `to` posted for it), delivered at bell `at`. */
function gift(st, from, to, units, at) {
  const r = { id: ++st.seq, nation: to, mat: 0, amount: units, filled: 0, posted: at - 2, until: at + 30, state: 'open', closed: null };
  st.requests.push(r);
  const s = D.sendAid(st, { from, request: r.id, path: [{ q: 0, r: 0 }, { q: 1, r: 0 }], stores: [units, units, units], bell: at - 1 });
  assert.ok(s.ok, s.code);
  return D.deliver(st, at).find(x => x.caravan.id === s.caravan.id).favour;
}

test('fix-dip constants: each answer is one named line, and DEMO_DIPLOMACY reads it', () => {
  assert.deepEqual([D.RIVAL_NEVER_VOTES_PLAYER, D.CHOSEN_AGAIN_OPINION_X, D.FAVOUR_NET_OVER_OPINION_WINDOW, D.OPINION_NET_AID, D.AI_AID_FROM_BELLS, [...D.COUNCIL_TURNS]], [true, 2, true, false, 50, [50, 30]]);
  const R = D.DEMO_DIPLOMACY;
  assert.deepEqual([R.rivalShunsPlayer, R.chosenAgainX, R.favourRecheck, R.opinionNet, R.aiFromBells, R.firstSession, R.sessionEvery],
    [D.RIVAL_NEVER_VOTES_PLAYER, D.CHOSEN_AGAIN_OPINION_X, D.FAVOUR_NET_OVER_OPINION_WINDOW, D.OPINION_NET_AID, D.AI_AID_FROM_BELLS, ...D.COUNCIL_TURNS]);
});

test('F-1 / Q-VDIP-1 (b): the castle rival never votes for the player; a nation the council chose before needs chosenAgainX × the liking', () => {
  const st = started(), min = st.rules.minOpinion, per = st.rules.aidPerOpinion;
  st.aid.push({ bell: 5, from: 1, to: 0, units: (min + 1) * per }, { bell: 5, from: 2, to: 0, units: min * per });
  assert.equal(D.opinionOf(st, 0, 1, 6), min + 1);
  assert.equal(D.aiVoteOf(st, 0, 6), 1, 'the nation it likes most');
  assert.equal(D.aiVoteOf(st, 0, 6, { shun: 1 }), 2, 'never the shunned nation (the player, when the voter is its castle rival): the next it likes enough');
  assert.equal(D.aiVoteOf(st, 0, 6, { shun: 2 }), 1);
  // nation 1 chosen once: now it needs chosenAgainX × minOpinion from a voter
  D.session(st, 50, vote(1, null, 1, 1, null, null));
  assert.equal(st.sessions.at(-1).chosen, 1);
  assert.ok(D.chosenBefore(st, 1) && !D.chosenBefore(st, 2));
  assert.equal(D.needOpinion(st, 1), min * st.rules.chosenAgainX);
  assert.equal(D.needOpinion(st, 2), min);
  assert.equal(D.aiVoteOf(st, 0, 51), 2, 'likes 1 more (+7), but +7 < +12 for a nation chosen before: votes 2 (+6)');
  st.aid.push({ bell: 52, from: 1, to: 0, units: (min * 2 - (min + 1)) * per });
  assert.equal(D.aiVoteOf(st, 0, 53), 1, '+12: votes for it again');
  // the world: the castle leader's vote never names the player, even when it likes the player best
  const a = started({ chosenAgainX: 1 });
  a.aid.push({ bell: 5, from: 2, to: 4, units: 20 * per });
  assert.equal(D.aiVoteOf(a, 4, 6), 2, 'as built (a): the rival votes for the player that aids it');
});

test('F-1 in a game: the castle rival never votes for the player; the card says so (EN + JA); as built it did', async () => {
  const leader = G.leaderOf(2);
  const g = await game({ nation: 2, strategy: 'diplomacy', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
  assert.ok(g.dip.sessions.length >= 1);
  assert.ok(g.dip.sessions.every(s => s.votes[leader] !== 2), `${leader} never votes for Cinder`);
  const old = await game({ nation: 2, strategy: 'diplomacy', turns: 220, science: true, economy: true, exploration: true, diplomacy: { ...AS_BUILT } });
  assert.ok(old.dip.sessions.some(s => s.votes[leader] === 2), 'as built (a): Ember voted for Cinder (verify-dip F-1)');
  assert.deepEqual([old.result, old.paths, old.turns], ['won', 'diplomacy', 100], 'the as-built constants give the as-built game (verify-dip §5: Cinder 100)');
  const { live, turn } = await joined(2);
  turn(60);
  const gs = live.summary().goal, dm = diplomacyModel(gs);
  assert.equal(dm.rival, leader);
  assert.notEqual(gs.diplomacy.leaning[leader], 2, 'the card\'s leaning row agrees');
  const en = TEXT.en.dipVoteRule('Ember', dm.minOpinion, dm.againOpinion), ja = TEXT.ja.dipVoteRule('エンバー', dm.minOpinion, dm.againOpinion);
  assert.equal(en, 'Ember, your castle rival, never votes for you. A nation votes for the nation it likes most, if it likes it at least +6; for a nation the council already chose, at least +12.');
  assert.equal(ja, 'エンバー（城のライバル）は、あなたには票を入れません。どの国も、好き度が +6 以上の国のうち、いちばん好きな国に票を入れます（会議に一度選ばれた国には +12 以上）。');
  assert.match(diplomacyRows(dm, TEXT.en), /data-dg-dip-voterule="4">[^<,]+, your castle rival, never votes for you\./);
  assert.equal(TEXT.en.dipVoteRule(null, 6, 6), 'A nation votes for the nation it likes most, if it likes it at least +6.', 'as built: no rival line, no "again" clause');
});

test('F-2 / Q-VDIP-2 (a): aid favour is net a pair over the opinion window and re-checked at the council — a wash keeps nothing', () => {
  // W1: both sides delivered on the same turn — the first deliverer kept 10 as built
  const w1 = started();
  assert.equal(gift(w1, 0, 1, 60, 10), 10);
  assert.equal(gift(w1, 1, 0, 60, 10), 0, 'net of the first: nothing');
  D.session(w1, 50, vote(null, null, null, null, null, null));
  assert.deepEqual([w1.favour[0], w1.favour[1]], [0, 0], 'the council takes the first deliverer\'s 10 back');
  assert.ok(w1.log.some(x => x.kind === 'favour-back' && x.from === 0 && x.favour === 10));
  // W2: a 26-turn lag (out of the old 25-turn window) — both earned as built
  const w2 = started();
  assert.equal(gift(w2, 0, 1, 60, 10), 10);
  assert.equal(gift(w2, 1, 0, 60, 36), 0, 'inside the 60-turn window: net 0');
  D.session(w2, 50, vote(null, null, null, null, null, null));
  assert.deepEqual([w2.favour[0], w2.favour[1]], [0, 0]);
  // a gift not sent back keeps its favour; a second council takes nothing more
  const g = started();
  assert.equal(gift(g, 0, 1, 60, 10), 10);
  assert.equal(gift(g, 2, 1, 30, 12), 5);
  D.session(g, 50, vote(null, null, null, null, null, null)); D.session(g, 75, vote(null, null, null, null, null, null));
  assert.deepEqual([g.favour[0], g.favour[2]], [10, 5]);
  assert.deepEqual(D.recheckFavour(g, 75), [], 'idempotent');
  // a part wash keeps the net; favour already spent is not owed (never below 0)
  const p = started();
  gift(p, 0, 1, 120, 10); gift(p, 1, 0, 60, 20);
  D.session(p, 50, vote(null, null, null, null, null, null));
  assert.equal(p.favour[0], 10, '120 − 60 = 60 net → 10');
  const s = started();
  gift(s, 0, 1, 120, 10); s.favour[0] = 0; gift(s, 1, 0, 120, 20);
  D.session(s, 50, vote(null, null, null, null, null, null));
  assert.equal(s.favour[0], 0, 'spent before the council: nothing taken, never negative');
  // as built (b): credit final, net over sessionEvery only
  const old = started({ favourRecheck: false, sessionEvery: 25 });   // (as built: net over the 25-turn session window)
  gift(old, 0, 1, 60, 10); gift(old, 1, 0, 60, 36);
  D.session(old, 50, vote(null, null, null, null, null, null));
  assert.deepEqual([old.favour[0], old.favour[1]], [10, 10], 'as built: both kept it (verify-dip W2)');
});

test('F-3 / Q-VDIP-3 (b) by Q-DIP2-4 (b), Q-V392B-1 (b): the AI nation (Aster) is chosen in a full game, and with the first council at 50 an idle player loses to the castles first', async () => {
  // (Q-V392B-1 (b): councils 50/80/110 — Aster is chosen at 80, but Fjordal's castles at 105 come before the council at 110;
  //  92 since Q-RI21-1 (d), Borealis's waves a turn later: it no longer takes Fjordal's targets first.
  //  At 40/30 (finish-392) Aster won by the council at 100, beating Dunmar's great work in 10 of 20 balance games.
  //  Aster still wins by the council where the castles are slower: the 'AI nation elected' test above)
  const g = await game({ nation: 3, strategy: 'idle', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
  assert.deepEqual([g.result, g.by, g.paths, g.turns], ['lost', 'Fjordal', 'territory', 92]);
  assert.deepEqual(g.dip.sessions.map(s => s.chosen), [null, 0], 'Aster chosen at 80 by the others (councils 50/80)');
  assert.ok(g.dip.sessions.at(-1).base[0] >= D.DEMO_DIPLOMACY.needVotes && g.dip.sessions.at(-1).votes[0] !== 0);
  const old = await game({ nation: 3, strategy: 'idle', turns: 220, science: true, economy: true, exploration: true, diplomacy: { ...AS_BUILT } });
  assert.deepEqual([old.result, old.by, old.paths, old.turns], ['lost', 'Fjordal', 'territory', 92], 'as built: the castles first (verify-dip F-3)');
});

test('test gaps (verify-dip B3, B18): a no-choice council breaks the streak; a kept mediation raises both sides\' opinion', () => {
  const st = started();
  D.session(st, 50, vote(1, null, 1, 1, null, null));
  assert.equal(st.streak.count, 1);
  D.session(st, 75, vote(null, null, null, null, null, null));
  assert.equal(st.streak, null, 'nobody chosen: the streak is gone');
  // (the voters like 1 enough twice over, so Q-VDIP-1 b does not stop it)
  D.session(st, 100, vote(1, null, 1, 1, null, null));
  assert.deepEqual([st.streak.count, st.reach], [1, null], 'not "twice in a row"');
  const m = started();
  D.recordLoss(m, 1, 1, 2, m.rules.warLoss); D.recordLoss(m, 1, 2, 1, m.rules.warLoss);
  const before = [D.opinionOf(m, 1, 0, 2), D.opinionOf(m, 2, 0, 2)];
  D.mediate(m, { by: 0, a: 1, b: 2, bell: 2 });
  D.settleTruces(m, 2 + m.rules.truceBells);
  assert.deepEqual([D.opinionOf(m, 1, 0, 30), D.opinionOf(m, 2, 0, 30)], before.map(o => o + m.rules.mediationOpinion));
});

test('finish-392: the race-line hook (diplomacyRace, for #427/#429 raceOf), the own-race tail, a rival chosen is a rival race, own win reached', () => {
  const base = { started: true, player: 2, streakNeed: 2, need: 3, next: 12, mine: 1, threat: null, streak: null, nations: [] };
  assert.equal(diplomacyRace(null), null);
  assert.equal(diplomacyRace({ ...base, started: false }), null);
  assert.deepEqual(diplomacyRace(base), { cands: [], prog: [], own: null }, 'nothing yet');
  // a rival chosen once: one council from winning — the next council's turns, no pace
  assert.deepEqual(diplomacyRace({ ...base, streak: { nation: 4, count: 1 } }),
    { cands: [{ nation: 4, path: 'diplomacy', left: 12, pace: false }], prog: [{ nation: 4, path: 'diplomacy', f: 0.5, what: [1, 2] }], own: null });
  // a rival the council would choose now (not yet chosen): progress only
  assert.deepEqual(diplomacyRace({ ...base, threat: 0 }).prog, [{ nation: 0, path: 'diplomacy', f: 0.25, what: [0, 2] }]);
  // the player chosen once, and leaning enough now
  assert.deepEqual(diplomacyRace({ ...base, streak: { nation: 2, count: 1 }, mine: 4 }).own, { path: 'diplomacy', f: 0.75, what: [1, 2] });
  assert.deepEqual([TEXT.en.racePathDip, TEXT.ja.racePathDip, TEXT.en.raceWhatDip(1, 2), TEXT.ja.raceWhatDip(1, 2)], ['the world council', '世界会議', 'chosen 1/2 councils in a row', '続けて選ばれた会議 1/2']);
  // the "what you can do" tail names the council streak
  assert.match(canWords({ hosts: 0, reserve: 0, troops: { now: true, n: 100 }, own: { dip: { k: 1, need: 2 } } }, TEXT.en), /Your own race goes on: council 1\/2\./);
  assert.ok(RIVAL_RACES.has('dipRival'), 'no rival-council warning once the player has reached its own goal');
  const g = { player: 1, result: null, progress: [], diplomacy: { rules: { needStreak: 2 }, streak: { nation: 1, count: 2 } } };
  assert.equal(ownWinReached(g), true);
  assert.equal(ownWinReached({ ...g, diplomacy: { ...g.diplomacy, streak: { nation: 1, count: 1 } } }), false);
  assert.equal(ownWinReached({ ...g, diplomacy: { ...g.diplomacy, streak: { nation: 3, count: 2 } } }), false);
});

test('verify-pr392c merge: the world council in #429\'s one race line — exact facts only (streak, votes now, next council turn), no turn estimate; gone after the result; standings', () => {
  const rules = { needStreak: 2, needVotes: 3 };
  const g = { posted: 0, player: 2, turn: 60, need: 3, result: null, paths: ['territory', 'diplomacy'], progress: [], castles: [], rules: { holdBells: 12 },
    favours: [0, 1, 2, 3, 4, 5], diplomacy: { rules, start: 0, nextSession: 80, streak: { nation: 4, count: 1 }, leaning: { 0: 4, 1: 4, 3: 2, 5: 4 } } };
  // a rival chosen once with 3 votes now: on the line with its exact numbers, no "about N turns"
  assert.deepEqual(pathsOf(g, 4).find(p => p.path === 'diplomacy'), { path: 'diplomacy', frac: 0.75, left: null, due: 20, k: 1, need: 2, votes: 3, needVotes: 3, next: 80, now: 60 });
  const r = raceModel(g);
  assert.equal(r.rival.nation, 4);
  assert.equal(r.rival.path, 'diplomacy');
  const en = raceLine(r, TEXT.en), ja = raceLine(r, TEXT.ja);
  // (recs-lp48, owner Q-LP48-2 (a): a rival without turns is the "Closest rival", no longer one that "leads")
  // (recs-race, owner Q-LP49-2 (a): a rival one council from winning — "wins if chosen at turn 80 (in 20 turns)", no
  //  nested brackets, no "leads"; the player's own "next council turn 80 (in 20 turns)")
  assert.match(en, /^Race: \S+ \(council 1\/2\) — wins if chosen at turn 80 \(in 20 turns\) · /);
  assert.match(ja, /^競争：\S+（世界会議 1\/2）ターン 80 の会議で選ばれると勝ち（あと20ターン） · /);
  assert.doesNotMatch(en, /about|to win/);
  assert.doesNotMatch(ja, /約|勝利まで/);
  // ranking: a rival chosen once holding enough votes is due at the next council (20 turns): it outranks a castle win 30 turns
  //  off, not one 10 turns off — and the words still give no turn count for the council
  const cas = reachAt => ({ ...g, progress: [{ nation: 1, captured: 3, capturedLong: 2, reachAt }] });
  assert.equal(raceModel(cas(90)).rival.path, 'diplomacy');
  assert.equal(raceModel(cas(70)).rival.path, 'territory');
  assert.equal(raceModel({ ...cas(90), diplomacy: { ...g.diplomacy, leaning: { 0: 4, 1: 4, 3: 2 } } }).rival.path, 'territory', 'with 2 votes it is not due');
  // the player's own council: one vote is "begun"; no vote and no streak is nothing started
  assert.deepEqual(r.you, { path: 'diplomacy', frac: 0, left: null, due: null, k: 0, need: 2, votes: 1, needVotes: 3, next: 80, now: 60 });
  assert.match(en, / · You: council 0\/2, 1 vote \(3 needed\), next council turn 80 \(in 20 turns\)$/);
  assert.match(ja, / · あなた：世界会議 0\/2・票 1（3票で選ばれる）・次の会議 ターン 80（あと20ターン）$/);
  // a rival with the votes but no streak yet is not one council from winning: its words as before (no countdown inside
  //  its brackets, which would nest a third pair)
  const noStreak = raceLine(raceModel({ ...g, diplomacy: { ...g.diplomacy, streak: null } }), TEXT.en);
  assert.match(noStreak, /^Closest rival: \S+ \(council 0\/2, 3 votes \(3 needed\), next council turn 80\) · You: .*\(in 20 turns\)$/);
  const noVote = { ...g, diplomacy: { ...g.diplomacy, leaning: { 0: 4, 1: 4, 5: 4 } } };
  assert.equal(raceModel(noVote).you, null);
  // a nation with neither streak nor a vote is not on the path; a rival with 1 vote is not named (frac 0)
  assert.equal(pathsOf(noVote, 3).some(p => p.path === 'diplomacy'), false);
  assert.equal(raceModel({ ...noVote, diplomacy: { ...noVote.diplomacy, streak: null, leaning: { 0: 3 } } }), null);
  // before the first council (start null) nothing
  assert.equal(pathsOf({ ...g, diplomacy: { ...g.diplomacy, start: null } }, 4).some(p => p.path === 'diplomacy'), false);
  // the council of turn 80 is held in that turn's npc step: for about a turn the record's nextSession is already 110 while
  //  turn 80's council is not counted yet — the line says it is being counted, not "next council turn 110"
  const lag = { ...g, turn: 81, diplomacy: { ...g.diplomacy, rules: { ...rules, firstSession: 50, sessionEvery: 30 }, nextSession: 110, sessions: [{ bell: 50, chosen: 4 }] } };
  assert.equal(pathsOf(lag, 4).find(p => p.path === 'diplomacy').next, 80);
  assert.equal(pathsOf(lag, 4).find(p => p.path === 'diplomacy').due, 0);
  assert.match(raceLine(raceModel(lag), TEXT.en), /\(council 1\/2\) — wins if chosen by the council of turn 80 \(being counted\)/);
  assert.match(raceLine(raceModel(lag), TEXT.ja), /ターン 80 の会議で選ばれると勝ち（数えています）/);
  const held = { ...lag, diplomacy: { ...lag.diplomacy, sessions: [{ bell: 50, chosen: 4 }, { bell: 80, chosen: null }], streak: null } };
  assert.equal(pathsOf(held, 4).some(p => p.path === 'diplomacy'), true, 'still 3 votes');
  assert.equal(pathsOf(held, 4).find(p => p.path === 'diplomacy').next, 110);
  // after the result: no race line; standings use the streak only (leanings keep moving after the result)
  const won = { ...g, turn: 81, result: { state: 'lost', bell: 80, nations: [4], paths: [{ path: 'diplomacy', nations: [4] }] }, diplomacy: { ...g.diplomacy, streak: { nation: 4, count: 2 } } };
  assert.equal(raceModel(won), null);
  const st = standingsModel(won);
  assert.deepEqual([st[0].nation, st[0].won, st[0].best.path, st[0].best.votes, st[0].best.next], [4, true, 'diplomacy', 0, null]);
  assert.equal(standWords(st[0].best, TEXT.en), 'World council: chosen 2/2 in a row');
  assert.equal(standWords(st[0].best, TEXT.ja), '世界会議：続けて 2/2 回選ばれた');
  assert.equal(st.find(x => x.nation === 2).best, null, 'the player\'s votes do not count after the result');
});

// ------------------------------------------------------------------ fix-council-text (D-docs-diplo-1, D-docs-diplo-2)
test('D-docs-diplo-1: a council win\'s chronicle end line names the council (EN + JA), in a real game and by hand; a castles win reads as before', async () => {
  const need = D.DEMO_DIPLOMACY.needStreak;
  // a real game: the scripted diplomat wins by the council as Aster — the page's own record a few turns after the result
  let seen = null;
  const a = await game({ nation: 0, strategy: 'diplomacy', turns: 220, science: true, economy: true, exploration: true, diplomacy: true, after: 5, onLook: (live, s) => { if (s.goal.result) seen = s.goal; } });
  assert.deepEqual([a.result, a.paths], ['won', 'diplomacy']);
  assert.ok(seen && seen.result.paths.some(p => p.path === 'diplomacy'), 'the record of a council win');
  const ends = goalEvents(seen).filter(e => e.key.startsWith('end:'));
  assert.equal(ends.length, 1, 'one end line');
  assert.equal(ends[0].words.en, `Aster won: the world council chose it at ${need} councils in a row. The game is over.`);
  assert.equal(ends[0].words.ja, `アステルの勝利：世界会議に${need}回続けて選ばれました。ゲームは終わりました。`);
  assert.equal(ends[0].mine, true);
  for (const l of ['en', 'ja']) assert.doesNotMatch(ends[0].words[l], /flag castles|旗の城|\bAI\b|season|シーズン/i, `${l}: not the castles' sentence; no "AI", no season`);
  // by hand: another nation's council win seen by the player; the number is the rule's
  const base = { posted: 10, player: 1, turn: 92, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [] };
  const lost = { ...base, result: { state: 'lost', bell: 90, nations: [4], paths: [{ path: 'diplomacy', nations: [4] }] }, diplomacy: { rules: { ...D.DEMO_DIPLOMACY, needStreak: 3 } } };
  const e = goalEvents(lost).find(x => x.key === 'end:90');
  assert.equal(e.words.en, 'Ember won: the world council chose it at 3 councils in a row. The game is over.');
  assert.equal(e.words.ja, 'エンバーの勝利：世界会議に3回続けて選ばれました。ゲームは終わりました。');
  assert.equal(e.mine, false);
  // the castles' path, and a result without paths (older): the castles' line, word for word as before
  for (const r of [{ state: 'lost', bell: 90, nations: [4], paths: [{ path: 'territory', nations: [4] }] }, { state: 'lost', bell: 90, nations: [4] }]) {
    const c = goalEvents({ ...base, result: r, diplomacy: { rules: D.DEMO_DIPLOMACY } }).find(x => x.key === 'end:90');
    assert.equal(c.words.en, `Ember won: it held 3 rival flag castles for ${G.DEMO_GOAL.holdBells} turns each. The game is over.`);
    assert.equal(c.words.ja, `エンバーの勝利：ほかの国の旗の城を3つ、それぞれ${G.DEMO_GOAL.holdBells}ターン守り切りました。ゲームは終わりました。`);
  }
  // a tie of the castles and the council: both sentences
  const both = goalEvents({ ...base, result: { state: 'won', bell: 90, nations: [1, 4], paths: [{ path: 'territory', nations: [1] }, { path: 'diplomacy', nations: [4] }] }, diplomacy: { rules: D.DEMO_DIPLOMACY } }).find(x => x.key === 'end:90');
  assert.match(both.words.en, /^Borealis won: it held 3 rival flag castles .* Ember won: the world council chose it at 2 councils in a row\. The game is over\.$/);
});

test('D-docs-diplo-2: the card\'s council rule says when the council really meets — first COUNCIL_TURNS[0] turns after the village, then every COUNCIL_TURNS[1] (EN + JA), from the rule itself', async () => {
  const [first, every] = D.COUNCIL_TURNS;
  assert.notEqual(first, every, 'the decided schedule has a later first council');
  assert.deepEqual([D.DEMO_DIPLOMACY.firstSession, D.DEMO_DIPLOMACY.sessionEvery], [first, every]);
  const en = TEXT.en.dipRule(3, 2, every, first), ja = TEXT.ja.dipRule(3, 2, every, first);
  assert.ok(en.startsWith(`The world council first meets ${first} turns after you found your village, then every ${every} turns. Each nation votes for ANOTHER nation`), en);
  assert.ok(ja.startsWith(`世界会議は、あなたが村を開いてから${first}ターン後に初めて開かれ、そのあとは${every}ターンごとに開かれます。どの国も、自分以外の国に1票を入れます。`), ja);
  for (const s of [en, ja]) { assert.doesNotMatch(s, /^Every |^\d+ターンごとに/, 'not "every N turns" alone'); assert.doesNotMatch(s, /\bAI\b|season|シーズン/i); }
  // a schedule whose first council is one interval after the start reads as plain "every N turns"
  assert.ok(TEXT.en.dipRule(3, 2, 25, 25).startsWith('Every 25 turns the world council meets. Each nation'));
  assert.ok(TEXT.ja.dipRule(3, 2, 25, 25).startsWith('25ターンごとに世界会議が開かれます。どの国も'));
  // the rule's own words are true of the rule: the session bells of a round started at 0
  const st = started();
  const bells = []; for (let b = 0; b <= first + 2 * every; b++) if (D.isSession(st, b)) bells.push(b);
  assert.deepEqual(bells, [first, first + every, first + 2 * every]);
  // the card of a live world prints it with the world's own numbers (both languages)
  const { live, turn } = await joined(1); turn(2);
  const g = live.summary().goal, m = cardModel(g);
  assert.deepEqual([m.diplomacy.rules.firstSession, m.diplomacy.rules.sessionEvery], [first, every]);
  assert.equal(g.diplomacy.nextSession - g.diplomacy.start, first, 'the first council of this world');
  for (const l of ['en', 'ja']) {
    const html = cardHtml(m, TEXT[l]);
    assert.ok(html.includes(TEXT[l].dipRule(m.diplomacy.need, m.diplomacy.streakNeed, every, first).replace(/&/g, '&amp;')), `${l}: the card's rule line`);
    assert.doesNotMatch(html, l === 'en' ? /Every \d+ turns the world council meets/ : />\d+ターンごとに世界会議が開かれます/, `${l}: the old line is gone`);
  }
  // the page passes the rule's first council, not a number of its own
  assert.match(src('../demo/src/goalhud.mjs'), /t\.dipRule\(dm\.need, dm\.streakNeed, dm\.rules\.sessionEvery, dm\.rules\.firstSession\)/);
});

test('recs-race Q-LP50-2 (a): one line under "your vote" only when the player\'s vote decides the council\'s pick (loop-play50 d)', async () => {
  const { voteDecides, diplomacyModel, diplomacyRows } = await import('../demo/src/goalhud.mjs');
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  const rules = { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50, maxSpend: 2, favourPerVote: 20, minOpinion: 0, maxOnRoad: 2, capacity: 50 };
  // game d at t126: Dunmar, Ember and the player (Aster, 0) lean to Cinder (2), chosen once at 123; council 153
  const d = { rules, start: 43, streak: { nation: 2, count: 1 }, leaning: { 0: 2, 1: null, 2: null, 3: 2, 4: 2, 5: null }, nextSession: 153, favour: [0, 0, 0, 0, 0, 0], pledge: { vote: 2, buy: 0, counter: {} } };
  assert.deepEqual(voteDecides(d, 0, 126), { nation: 2, votes: 3, wins: 153 });
  // not decisive: a fourth voter, or the player's vote elsewhere, or abstaining, or Cinder short even with it
  assert.equal(voteDecides({ ...d, leaning: { ...d.leaning, 5: 2 } }, 0, 126), null);
  assert.equal(voteDecides({ ...d, leaning: { ...d.leaning, 0: 1 } }, 0, 126), null);
  assert.equal(voteDecides({ ...d, leaning: { ...d.leaning, 0: null } }, 0, 126), null);
  assert.equal(voteDecides({ ...d, leaning: { ...d.leaning, 4: 1 } }, 0, 126), null);
  // not chosen before: decisive, no "wins"
  assert.deepEqual(voteDecides({ ...d, streak: null }, 0, 126), { nation: 2, votes: 3, wins: null });
  const g = { player: 0, turn: 126, diplomacy: d };
  setLang('en');
  const en = diplomacyRows(diplomacyModel(g), TEXT.en);
  assert.match(en, /data-dg-dip-decides="2">Your vote is one of Cinder&#39;s 3 votes: without it Cinder is not chosen\. Chosen again at turn 153, Cinder wins\.</);
  setLang('ja');
  assert.match(diplomacyRows(diplomacyModel(g), TEXT.ja), /あなたの票はシンダーの3票のうちの1票です。あなたの票がなければシンダーは選ばれません。ターン 153 にもう一度選ばれると、シンダーの勝ちです。/);
  assert.doesNotMatch(diplomacyRows(diplomacyModel({ ...g, diplomacy: { ...d, leaning: { ...d.leaning, 5: 2 } } }), TEXT.en), /data-dg-dip-decides/);
  setLang('ja');
});

test('recs-race Q-LP49-1 (a): each council shows what it counted (card line + notice when nobody is chosen); a broken streak of yours is a notice', async () => {
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  const { councilCountLine } = await import('../demo/src/goalhud.mjs');
  // a real session: the player (1) is named by 0, 2, 3 and buys 2 favour votes; Ember (4) casts 2 against it
  const st = started({ firstSession: 50, sessionEvery: 25 });
  st.favour[4] = st.rules.favourPerVote * 2; st.favour[1] = st.rules.favourPerVote * 2;
  const s = D.session(st, 50, { 0: 1, 1: 2, 2: 1, 3: 1, 4: 2, 5: 2 }, { 4: { counter: { 1: 2 } }, 1: { buy: 2 } });
  const rec = D.recordOf(st, 1, 51);
  assert.deepEqual(rec.sessions[0].spend, { 1: { buy: 2, counter: {} }, 4: { buy: 0, counter: { 1: 2 } } }, 'the record carries what each nation spent');
  assert.deepEqual(rec.recent.find(x => x.kind === 'session').spend, rec.sessions[0].spend);
  setLang('en');
  const line = councilCountLine(rec.sessions[0], 1, st.rules, TEXT.en);
  assert.equal(s.chosen, null);
  assert.equal(line, `Turn 50 council: you ${s.total[1]} votes (+2 bought, −2 against by Ember) · Cinder ${s.total[2]} → nobody chosen (${st.rules.needVotes} nations needed)`);
  setLang('ja');
  assert.match(councilCountLine(rec.sessions[0], 1, st.rules, TEXT.ja), /^ターン 50 の会議：あなた \d票（買った票 \+2・エンバーの反対票 −2）・シンダー \d票 → だれも選ばれず（3国の票が必要）$/);
  setLang('en');
  // the card's recent lines use it
  const g = { player: 1, turn: 51, need: 3, posted: 0, result: null, castles: [], progress: [], rules: { holdBells: 20 }, diplomacy: rec };
  assert.match(diplomacyRows(diplomacyModel(g), TEXT.en), /Turn 50 council: you \d votes \(\+2 bought, −2 against by Ember\)/);
  // notices: nobody chosen → the count line (not a warning); your streak ended → a WARNING (owner Q-BHG-2 (a), 2026-12-05)
  const at = sessions => ({ ...g, diplomacy: { ...rec, sessions } });
  const chosenMe = { bell: 20, chosen: 1, streak: 1, total: [0, 3, 0, 0, 0, 0], spend: {} };
  const a1 = goalAlerts(at([chosenMe]), at([chosenMe, rec.sessions[0]]));
  assert.deepEqual(a1.map(x => x.kind), ['dipEnded', 'dipNobody']);
  assert.equal(alertNotice(a1[0]).words.en, 'Your council streak ended (0/2).');
  // (fix-loop60, loop-play60 nit-1: the notice has its own turn stamp, so the line does not repeat "Turn 50")
  assert.match(alertNotice(a1[1]).words.en, /^Council: you \d votes/);
  assert.match(alertNotice(a1[1]).words.ja, /^会議：あなた \d票/);
  assert.doesNotMatch(alertNotice(a1[1]).words.en, /Turn 50/);
  assert.equal(WARNING(a1[1]), false);
  assert.equal(WARNING(a1[0]), true, 'Q-BHG-2 (a): "Your council streak ended" stays a warning');
  // a council that chose the player keeps its own notice only; one that chose a rival breaks the streak too
  const rival = { bell: 50, chosen: 4, streak: 1, total: [0, 0, 0, 0, 3, 0], spend: {} };
  assert.deepEqual(goalAlerts(at([chosenMe]), at([chosenMe, rival])).map(x => x.kind), ['dipEnded', 'dipRival']);
  setLang('ja');
});
