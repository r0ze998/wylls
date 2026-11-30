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
import { TEXT, diplomacyModel, diplomacyRows, resultWords, goalAlerts, alertNotice, WARNING } from '../demo/src/goalhud.mjs';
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
  const st = started();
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
  for (const [nation, strategy] of [[0, 'idle'], [3, 'idle'], [5, 'idle'], [1, 'active'], [3, 'active'], [4, 'normal']]) {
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

test('games: the player wins by diplomacy (Borealis, Fjordal; deterministic), contested by the rival; other paths still win with diplomacy on', async () => {
  for (const nation of [1, 5]) {
    const a = await game({ nation, strategy: 'diplomacy', turns: 220, science: true, economy: true, exploration: true, diplomacy: true });
    assert.deepEqual([a.result, a.paths], ['won', 'diplomacy'], `nation ${nation}`);
    assert.ok(a.turns >= 70 && a.turns <= 110, `not the fastest path: ${a.turns} turns`);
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
  assert.deepEqual([sci.result, sci.paths, sci.turns], ['lost', 'science', 107], 'science');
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
  assert.match(src('../screens/liveworld.mjs'), /exploration = false, diplomacy = false \}/, 'off unless a caller turns it on (only demo/src/boot.mjs does)');
});
