// item ㉑ (owner r0ze 2026-11-30 09:27): the walletless demo's ECONOMY win path — the great work, hauled by caravan
// (screens/demoeconomy.mjs, liveworld option `economy`) — on top of the win-path registry (screens/demowin.mjs): any
// ONE path wins, the AI nations that favour economy (Cinder, Fjordal) haul for theirs, raiding caravans matters, the
// result screen names the path (EN + JA). Keyless: the keyless viewer; the player's caravans go through the world's own
// route (POST /gw/f/sample/caravan, as the page sends them).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as E from '../screens/demoeconomy.mjs';
import * as WP from '../screens/demowin.mjs';
import * as G from '../screens/demogoal.mjs';
import { hexDistance, locate, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { TEXT, economyModel, economyRows, resultWords, goalAlerts, alertNotice, WARNING, raidReachOf } from '../demo/src/goalhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation, { science = true, economy = true } = {}) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science, economy });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turn: () => { c.move(12_000); live.clock(); } };
}
const send = async live => (await live.relay('POST', '/gw/f/sample/caravan', {})).body;
const untilResult = (live, turn, max = 300) => { let g = null, n = 0; while (!(g = live.goal()).result && n++ < max) turn(); return g; };

test('the rule: loads by the material lacking most, never more than the work lacks, at most two on the road; refusals in order', () => {
  const R = E.DEMO_ECONOMY;
  assert.deepEqual([...R.cost], [700, 525, 175], 'design 01 §4.3 ratio 4 : 3 : 1, compressed (Q-ECO-1)');
  assert.deepEqual(E.loadOf(R, [700, 525, 175], [1000, 1000, 1000]), [240, 0, 0], 'equal shares lacking: wood (the lower index) first, up to the capacity');
  assert.deepEqual(E.loadOf(R, [100, 525, 175], [1000, 1000, 1000]), [0, 240, 0], 'stone lacks the most');
  assert.deepEqual(E.loadOf(R, [10, 20, 175], [5, 999, 999]), [5, 20, 175], 'what the village has; no more than the lack');
  const st = E.createEconomy(R, [{ nation: 0, p: 0, q: 0, tile: 0, hex: { q: 0, r: 0 } }]);
  const path = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }, { q: 4, r: 0 }];
  const go = (o = {}) => E.send(st, { nation: 0, from: { p: 0, q: 0, tile: 0 }, path, stores: [500, 500, 500], bell: 10, ...o });
  assert.equal(go().code, 'NotStarted');
  st.start = 10;
  assert.equal(go({ nation: 7 }).code, 'BadData');
  assert.equal(go({ path: [{ q: 0, r: 0 }] }).code, 'NoPath');
  assert.equal(go({ stores: [0, 0, 0] }).code, 'Empty');
  const a = go(); assert.equal(a.ok, true); assert.deepEqual(a.cargo, [240, 0, 0]); assert.equal(a.caravan.arrive, 12, '4 steps at 3 a turn: 2 turns');
  assert.deepEqual(E.lackOf(st, 0), [460, 525, 175], 'the cargo on the road counts against the lack');
  assert.deepEqual(go().cargo, [0, 240, 0], 'the next load fills what the first does not carry');
  assert.equal(go().code, 'OnRoad');
});

test('the walk: a rival host within reach takes the caravan unless its own host stands by; delivered at the site; first complete wins', () => {
  const R = { ...E.DEMO_ECONOMY, cost: [240, 0, 0] };
  const st = E.createEconomy(R, []); st.start = 0;
  const path = Array.from({ length: 7 }, (_, i) => ({ q: i, r: 0 }));
  const one = (hosts, n = 0) => { const s = E.createEconomy(R, []); s.start = 0; E.send(s, { nation: n, from: {}, path, stores: [240, 0, 0], bell: 0 }); for (let b = 0; b <= 3; b++) E.step(s, b, E.nearFrom(hosts)); return s; };
  // no host: delivered at bell 2 (6 steps / 3), the work complete
  const free = one([]);
  assert.equal(free.caravans[0].state, 'arrived'); assert.deepEqual(free.nations[0].delivered, [240, 0, 0]); assert.equal(free.nations[0].doneAt, 2);
  assert.deepEqual(E.reachedOf(free), [{ nation: 0, bell: 2 }]);
  // a rival host of 80 next to tile 4 (passed between bell 1 and 2): taken there, nothing delivered
  const raider = { hex: { q: 4, r: -1 }, nation: 3, troops: 80, host: 'h3' };
  const taken = one([raider]);
  assert.equal(taken.caravans[0].state, 'taken'); assert.equal(taken.caravans[0].by, 3); assert.deepEqual(taken.nations[0].delivered, [0, 0, 0]);
  assert.equal(taken.nations[0].doneAt, null); assert.equal(taken.nations[3].raided, 1);
  assert.equal(taken.log.find(x => x.kind === 'taken').host, 'h3');
  // an escort of its own nation within reach of that tile: safe
  assert.equal(one([raider, { hex: { q: 4, r: 0 }, nation: 0, troops: 60 }]).caravans[0].state, 'arrived');
  // a host too small to raid (or to escort), a host two tiles away: no effect
  assert.equal(one([{ ...raider, troops: 49 }]).caravans[0].state, 'arrived');
  assert.equal(one([{ ...raider, hex: { q: 4, r: -2 } }]).caravans[0].state, 'arrived');
  assert.deepEqual(E.lootOf(R, [240, 101, 0]), [120, 50, 0], 'the raider keeps half');
  // two nations completing at the same bell tie (demowin firstWin takes both)
  const s2 = E.createEconomy(R, []); s2.start = 0;
  for (const n of [1, 4]) E.send(s2, { nation: n, from: {}, path, stores: [240, 0, 0], bell: 0 });
  for (let b = 0; b <= 2; b++) E.step(s2, b, () => []);
  assert.deepEqual(E.reachedOf(s2).map(x => x.nation), [1, 4]);
  assert.deepEqual(WP.firstWin([{ path: 'economy', bell: 2, nations: [1, 4] }, { path: 'science', bell: 2, nations: [0] }]).paths.map(p => p.path), ['science', 'economy'], 'same-turn paths all count (Q-SCI-1 a)');
});

test('the world: sites in the castle provinces, fixed public roads, Cinder and Fjordal favour economy; off unless `economy`', async () => {
  const off = await joined(0, { economy: false });
  assert.equal(off.live.goal().economy, undefined); assert.equal(off.live.economyLog, null);
  assert.equal(await off.live.relay('POST', '/gw/f/sample/caravan', {}), null, 'no caravan route without the economy');
  assert.deepEqual(off.live.goal().paths, ['territory', 'science']);
  const { live } = await joined(0);
  const g = live.goal(), e = g.economy;
  assert.deepEqual(g.paths, ['territory', 'science', 'economy']);
  assert.deepEqual(WP.WIN_PATHS.filter(p => p.live).map(p => p.key), ['territory', 'science', 'economy', 'exploration', 'diplomacy']);
  assert.deepEqual(WP.NATION_PATHS.map((x, n) => (x.path === 'economy' ? n : null)).filter(n => n !== null), [2, 5]);
  assert.equal(e.start, g.posted);
  assert.equal(e.sites.length, 6);
  for (const x of e.sites) {
    const c = g.castles.find(k => k.nation === x.nation);
    assert.deepEqual([x.p, x.q], [c.p, c.q], 'the site is in its nation\'s castle province');
    const a = tileHex(x.p, x.q, x.tile), b = tileHex(c.p, c.q, c.tile);
    assert.ok(hexDistance(a.q, a.r, b.q, b.r) >= 3, 'at least 3 tiles from the castle');
  }
  const mine = e.roads.find(r => r.own);
  assert.ok(mine && mine.length >= 3 && mine.blocked.length === 0, JSON.stringify(mine));
  assert.ok(e.roads.some(r => r.nation === 2) && e.roads.some(r => r.nation === 5));
  assert.deepEqual(e.delivered, [0, 0, 0]);
  assert.equal(live.economyLog()[0].kind, 'start');
  // the player's caravan: what the village has, to the lacking material first; the stores pay it
  const before = e.village, r = await send(live);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.cargo, E.loadOf(E.DEMO_ECONOMY, [700, 525, 175], before));
  const after = live.goal().economy;
  assert.equal(after.onRoad, 1);
  assert.deepEqual(after.village.map((v, i) => v <= before[i] - r.cargo[i] + 20), [true, true, true], 'taken from the village (a turn\'s production at most)');
  assert.ok(after.caravans.some(c => c.nation === 0 && c.cargo), 'the player sees its own cargo');
  assert.ok(after.caravans.filter(c => c.nation !== 0).every(c => c.cargo === null), 'a rival caravan shows its load, not its cargo');
});

test('an idle player: the economy AIs haul every game, and with science off Fjordal wins by economy (the AI can win by it)', async () => {
  const { live, turn } = await joined(0, { science: false });
  const g = untilResult(live, turn);
  assert.equal(g.result.state, 'lost');
  assert.deepEqual(g.result.paths, [{ path: 'economy', nations: [5] }], JSON.stringify(g.result));
  const turns = g.result.bell - g.posted;
  assert.ok(turns >= 100 && turns <= 130, `Fjordal completes after ${turns} turns`);
  const log = live.economyLog();
  assert.ok(log.some(x => x.kind === 'delivered' && x.nation === 2) && log.some(x => x.kind === 'delivered' && x.nation === 5));
  assert.ok(!log.some(x => x.kind === 'send' && ![2, 5].includes(x.nation)), 'only the economy AIs (and no idle player) send caravans');
  const at = log.length; for (let i = 0; i < 8; i++) turn();
  assert.deepEqual(live.goal().result, g.result); assert.equal(live.economyLog().length, at, 'the result stays; caravans stop');
});

test('balance: with economy on, the idle game lasts as long as before (science / castles first), economy AIs close behind', async () => {
  for (const nation of [0, 3]) {
    const a = await joined(nation, { economy: false }), b = await joined(nation);
    const ga = untilResult(a.live, a.turn), gb = untilResult(b.live, b.turn);
    assert.deepEqual(gb.result.paths, ga.result.paths, `${nation}: the same winner`);
    assert.equal(gb.result.bell, ga.result.bell, `${nation}: the same length`);
    const best = Math.max(...gb.economy.sites.filter(x => [2, 5].includes(x.nation)).map(x => x.share));
    assert.ok(best >= 0.8 && best < 1, `${nation}: an economy AI is ${best} done when the game ends`);
  }
});

test('the player can win by economy (builds, an escort, caravans, clearing blockers) — Borealis; Dunmar loses to Fjordal\'s castles at 92 since Q-RI21-1 (d)', async () => {
  const { game } = await import('../demo/goal-playtest.mjs');
  // (Q-RI21-1 (d), owner r0ze 2026-12-05: Borealis's waves start a turn later in every game; in Dunmar's games its leader
  //  Fjordal then takes the castles at 92 instead of 105, before Dunmar's great work — accepted, research-i21 §B.1 92 → 30 %)
  // (econ-escort, owner Q-EL-1/2: the player's caravans travel escorted — escort:200 — and Dunmar now wins by economy; the
  //  pins below are the world without it, `levers: ['none']`)
  const esc = await game({ nation: 3, strategy: 'economy', turns: 200, set: {}, science: true, economy: true });
  assert.deepEqual([esc.result, esc.paths], ['won', 'economy'], JSON.stringify(esc.eco));
  assert.ok(esc.turns < 92, `before Fjordal's castles at 92: ${esc.turns}`);
  const OFF = { levers: ['none'] };
  const d = await game({ nation: 3, strategy: 'economy', turns: 200, set: {}, science: true, economy: OFF });
  assert.deepEqual([d.result, d.by, d.paths, d.turns], ['lost', 'Fjordal', 'territory', 92], JSON.stringify(d.eco));
  assert.ok(d.eco.shares[3] > 0.8 && d.eco.shares[3] < 1, `Dunmar's great work was well under way: ${d.eco.shares[3]}`);
  const was = await game({ nation: 3, strategy: 'economy', turns: 200, set: { waveDelay: {} }, science: true, economy: OFF });
  assert.deepEqual([was.result, was.paths], ['won', 'economy'], 'without the delay (as before Q-RI21-1): Dunmar wins by economy');
  for (const nation of [1]) {
    const r = await game({ nation, strategy: 'economy', turns: 200, set: {}, science: true, economy: true });
    assert.equal(r.result, 'won', `${nation}: ${r.result} ${r.by} ${r.paths} ${JSON.stringify(r.eco)}`);
    assert.equal(r.paths, 'economy');
    assert.ok(r.turns >= 80 && r.turns <= 110, `won after ${r.turns} turns (castles: 54–76, science: ~92)`);
  }
  // deterministic: the same inputs make the same game (what the save replays)
  const a = await game({ nation: 1, strategy: 'economy', turns: 200, set: {}, science: true, economy: true });
  const b = await game({ nation: 1, strategy: 'economy', turns: 200, set: {}, science: true, economy: true });
  assert.deepEqual([a.turns, a.eco], [b.turns, b.eco]);
});

test('raids matter: a host on a rival road takes its caravans (the raider keeps half), the AI halts and marches to clear it', async () => {
  const { live, turn } = await joined(0, { science: false });
  const fj = live.goal().economy.roads.find(r => r.nation === 5);
  // a host of the player standing on Fjordal's road (the test's premise: the world places it, as a march would)
  assert.equal(live.testPlay.placeHost(fj.mid, 400).ok, true, 'testPlay.placeHost puts a host of the player on a tile');
  const blockedAt = new Map();
  const look = () => { const g = live.goal(); blockedAt.set(g.turn, g.economy.roads.find(r => r.nation === 5)?.blocked.length ?? 0); };
  let n = 0;
  look();
  while (!live.economyLog().some(x => x.kind === 'taken' && x.nation === 5) && n++ < 60) { turn(); look(); }
  const t = live.economyLog().find(x => x.kind === 'taken' && x.nation === 5);
  assert.ok(t, 'a Fjordal caravan was taken'); assert.equal(t.by, 0); assert.equal(t.mine, true, 'by the player\'s own host');
  assert.ok(live.goal().economy.recent.some(x => x.kind === 'taken' && x.caravan === t.caravan), 'the player\'s record shows its raid');
  // the AI sees the blockade: it sends no caravan into it and marches a host on the raider
  for (let i = 0; i < 4; i++) { turn(); look(); }
  const log = live.economyLog();
  assert.ok(log.some(x => x.kind === 'clear' && x.nation === 5 && x.ok), JSON.stringify(log.filter(x => x.kind === 'clear')));
  assert.ok(log.filter(x => x.kind === 'send' && x.nation === 5 && x.bell > t.bell).every(x => !blockedAt.get(x.bell)), 'no caravan sent into a blockade');
  // and a raided AI is slower than an unraided one
  const free = await joined(0, { science: false }); const gf = untilResult(free.live, free.turn);
  const gr = untilResult(live, turn);
  assert.ok(gr.result.paths.find(p => p.path === 'economy')?.nations.includes(5) ? gr.result.bell > gf.result.bell : true, 'Fjordal completes later (or not at all) when raided');
});

test('the AI ambushes the player\'s road once its work is half done; the player\'s card says the road is blocked', async () => {
  // (econ-escort, owner Q-EL-1/2: the ambush hosts are DEMO_ECONOMY.raidTroops 150, under the player's escort 200 — the
  //  mechanic is read in a world without the lever; the escorted road is the next test)
  const { live, turn } = await joined(1, { economy: { levers: ['none'] } });
  assert.equal(live.testPlay.economyShare(0.55).ok, true);
  let n = 0;
  while (!live.economyLog().some(x => x.kind === 'ambush' && x.ok) && n++ < 15) turn();
  const am = live.economyLog().find(x => x.kind === 'ambush' && x.ok);
  assert.ok(am, 'an ambush marched'); assert.notEqual(am.nation, 1);
  const road = live.goal().economy.roads.find(r => r.own);
  assert.deepEqual(am.dest, road.mid, 'onto the middle of the player\'s road');
  // (the march lands at its arrival bell and stands on the tile once its transit settles, a few turns later)
  for (let i = 0; i < 12 && !live.goal().economy.roads.find(r => r.own).blocked.length; i++) turn();
  const g = live.goal(), em = economyModel(g);
  assert.ok(em.blocked.length >= 1, JSON.stringify(g.economy.roads.find(r => r.own)));
  assert.match(economyRows(em, TEXT.en), /data-dg-blocked=/);
  assert.match(economyRows(em, TEXT.en, { composing: true }), /data-act="dest-quick"[^>]*data-dg-clear="1"/, 'March here: clear the road');
});

test('the card and the result screen say the great work in EN and JA (never "season"); warnings on a rival near done and a taken caravan', () => {
  const sites = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: 1, q: 0, tile: 6, share: n === 5 ? 0.8 : n === 0 ? 0.25 : 0, done: null }));
  const g = { posted: 10, player: 0, turn: 50, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path),
    economy: { rules: E.DEMO_ECONOMY, start: 10, sites, delivered: [300, 100, 0], lack: [400, 425, 175], onRoad: 1, village: [50, 90, 30], caravans: [{ id: 3, nation: 5, hex: { q: 1, r: 1 }, load: 240, cargo: null }],
      recent: [{ bell: 40, kind: 'delivered', nation: 0, caravan: 1, cargo: [240, 0, 0] }], roads: [{ nation: 0, own: true, mid: { p: 1, q: 0, tile: 3 }, length: 12, turns: 4, blocked: [] }, { nation: 5, own: false, mid: { p: 2, q: -2, tile: 4 }, length: 11, turns: 4, blocked: [] }], reach: null } };
  const em = economyModel(g);
  assert.deepEqual([em.pct, em.load, em.onRoad, em.turns], [25, 170, 1, 4]);
  assert.deepEqual(em.cargo, [50, 90, 30], 'the press sends what the village has that the work lacks');
  assert.deepEqual(em.rivals.map(r => [r.nation, r.pct]), [[5, 80], [2, 0]]);
  for (const lang of ['en', 'ja']) {
    const t = TEXT[lang], rows = economyRows(em, t, { composing: true });
    assert.match(rows, /data-dg="eco" data-load="170"/);
    assert.match(rows, /data-dg-raid="5"/, 'March here: raid the rival road (while a march is composed)');
    assert.ok(rows.includes(lang === 'en' ? 'Send caravan: 50 wood · 90 stone · 30 gold (4 turns)' : '隊商を出す：木 50・石 90・金 30（4ターン）'));
    assert.doesNotMatch(economyRows(em, t), /data-dg-raid/, 'no march buttons while no march is composed');
    const won = resultWords({ result: { state: 'won', bell: 99, nations: [0], paths: [{ path: 'economy', nations: [0] }] }, player: 0, need: 3, hold: 20 }, t);
    assert.deepEqual(won.paths, ['economy']);
    assert.equal(won.line, lang === 'en' ? 'Win path: Economy' : '勝った道：経済');
    assert.equal(won.text, t.wonEco);
    const lost = resultWords({ result: { state: 'lost', bell: 99, nations: [5], paths: [{ path: 'economy', nations: [5] }] }, player: 0, need: 3, hold: 20 }, t);
    assert.ok(lost.text.endsWith(t.lostEco('X').slice(1)), 'the economy loser line'); assert.equal(lost.paths[0], 'economy');
  }
  const hud = src('../demo/src/goalhud.mjs');
  assert.doesNotMatch(hud.slice(hud.indexOf('export const TEXT'), hud.indexOf('const T = () =>')), /season|シーズン/i, 'no "season"');
  for (const l of ['en', 'ja']) for (const [k, v] of Object.entries(TEXT[l]).filter(([k]) => k.startsWith('eco') || ['anyRule3', 'wonEco', 'lostEco', 'warnEcoNear', 'warnEcoTaken', 'tookCaravan', 'siteLabel'].includes(k))) {
    const w = typeof v === 'function' ? v('X', 1, 2) : typeof v === 'object' ? JSON.stringify(v) : v;
    assert.doesNotMatch(String(w), /\bAI\b|ＡＩ/, `no "AI" in play (Q-UX-2): ${l}.${k}`);
  }
  for (const k of ['anyRule3', 'ecoTitle', 'ecoRule', 'ecoRaidRule', 'ecoBlocked', 'ecoSend', 'wonEco', 'lostEco', 'warnEcoNear', 'warnEcoTaken', 'tookCaravan', 'demoNote']) assert.ok(TEXT.en[k] && TEXT.ja[k], `EN and JA for ${k}`);
  // (ui-trim-1217, owner r0ze 2026-12-17: "in this demo … only counts" once at the card's end, and the caravan rule once — ecoRaidRule)
  assert.equal(TEXT.en.ecoNote, undefined); assert.equal(TEXT.en.ecoRoads, undefined);
  for (const k of Object.keys(TEXT.en.ecoRefused)) assert.ok(TEXT.ja.ecoRefused[k], k);
  // warnings: a rival crossing 75 %; the player's caravan taken (warning); a rival caravan taken by the player's host (success)
  const prev = { ...g, economy: { ...g.economy, sites: sites.map(x => ({ ...x, share: x.nation === 5 ? 0.7 : x.share })), recent: [] } };
  const now = { ...g, economy: { ...g.economy, recent: [{ bell: 49, kind: 'taken', nation: 0, caravan: 7, by: 3, cargo: [100, 0, 0] }, { bell: 49, kind: 'taken', nation: 5, caravan: 8, by: 0, mine: true, cargo: [0, 200, 0] }] } };
  const al = goalAlerts(prev, now).filter(a => a.kind.startsWith('eco'));
  assert.deepEqual(al.map(a => [a.kind, a.nation]), [['ecoNear', 5], ['ecoTaken', 3], ['ecoRaid', 5]]);
  assert.deepEqual(al.map(WARNING), [true, true, false], 'the player\'s own raid is a success notice, not a warning');
  assert.ok(alertNotice(al[0]).words.en.includes('80%') && alertNotice(al[0]).words.ja.includes('経済'));
  assert.equal(goalAlerts(null, now).length, 0, 'a reload tells nothing old');
  assert.equal(economyModel({ posted: 1, castles: [] }), null, 'no economy block: no economy part');
});

test('the page sends caravans through the world route; the demo turns the economy on; the save replays it (a POST)', () => {
  const hud = src('../demo/src/goalhud.mjs');
  assert.match(hud, /fetch\('\/gw\/f\/sample\/caravan', \{ method: 'POST'/);
  assert.match(src('../screens/liveworld.mjs'), /if \(ECO && method === 'POST' && path === '\/gw\/f\/sample\/caravan'\)/);
  assert.match(src('../demo/src/boot.mjs'), /goal: true, science: true, economy: true,/);
  assert.match(src('../demo/src/boot.mjs'), /if \(method === 'POST'\) return \(await SAVER\.post\(/, 'every POST is a saved world input');
  void locate;
});

test('the castles still win with economy on: the scripted castle player wins by territory (Aster, Cinder, Fjordal)', async () => {
  const { game } = await import('../demo/goal-playtest.mjs');
  for (const nation of [0, 2, 5]) {
    const a = await game({ nation, strategy: 'active', turns: 200, set: {}, science: true, economy: true });
    assert.equal(a.result, 'won', `${nation}: ${a.result} ${a.by} ${a.paths}`);
    assert.equal(a.paths, 'territory');
  }
});

// (live-playtest-1215, owner Q-LPT-1 (a)) Borealis's host at its village, seed 1: "March here: raid Fjordal's road" opened an
// order "No path there was found" that could not be sealed, beside an arrival turn. The goal card now offers a raid only on a
// road the composing host can reach (raidReachOf: the march card's own planner); unknown (no rules module yet) keeps it.
test('Q-LPT-1: a raid button only for a road the composing host can reach; raidReachOf asks the planner once per host, place and turn', () => {
  const sites = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: 1, q: 0, tile: 6, share: n === 5 ? 0.5 : n === 2 ? 0.4 : 0, done: null }));
  const g = { posted: 10, player: 1, turn: 20, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path),
    economy: { rules: E.DEMO_ECONOMY, start: 10, sites, delivered: [0, 0, 0], lack: [520, 390, 130], onRoad: 0, village: [50, 90, 30], caravans: [], recent: [],
      roads: [{ nation: 5, own: false, mid: { p: 2, q: -2, tile: 4 }, length: 11, turns: 4, blocked: [] }, { nation: 2, own: false, mid: { p: 1, q: 0, tile: 1 }, length: 27, turns: 9, blocked: [] }], reach: null } };
  const em = economyModel(g);
  const fjordalOut = d => !(d.p === 2 && d.q === -2);
  const rows = economyRows(em, TEXT.en, { composing: true, canRaid: fjordalOut });
  assert.doesNotMatch(rows, /data-dg-raid="5"/, 'no raid on a road out of reach');
  assert.match(rows, /data-dg-raid="2"/, 'a reachable road keeps its raid');
  assert.match(economyRows(em, TEXT.en, { composing: true, canRaid: null }), /data-dg-raid="5"/, 'not known: as before');
  // raidReachOf: null without a draft or a rules module; the planner's answer, asked once per key
  assert.equal(raidReachOf({ compose: null, kernel: {} }), null);
  assert.equal(raidReachOf({ compose: { host: { tile: 3, unit: 2 }, origin: { p: 0, q: 1 } }, kernel: null }), null);
  let asked = 0;
  const FS = { compose: { host: { tile: 3, unit: 2 }, origin: { p: 0, q: 1 } }, kernel: {}, nowBell: 7, record: { rings: [] } };
  const reach = raidReachOf(FS, (k, a) => { asked++; return { ok: !(a.to.p === 2 && a.to.q === -2) }; });
  assert.equal(reach({ p: 2, q: -2, tile: 4 }), false);
  assert.equal(reach({ p: 2, q: -2, tile: 4 }), false);
  assert.equal(reach({ p: 1, q: 0, tile: 1 }), true);
  assert.equal(asked, 2, 'one planner call per host, place and turn');
});
