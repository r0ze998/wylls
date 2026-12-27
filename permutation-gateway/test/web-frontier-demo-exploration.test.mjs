// item ㉑ (owner r0ze 2026-11-30 09:27): the walletless demo's EXPLORATION win path — the unexplored marker
// (screens/demoexplore.mjs, liveworld option `exploration`) — on the win-path registry (screens/demowin.mjs): any ONE
// path wins, the AI nation that favours exploration (Dunmar) sends expeditions, the player's claim is contested, the
// result screen names the path (EN + JA). Keyless: the keyless viewer; the player's marches go through the world's own
// script (testPlay.march), as the headless playtests' castle marches do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as X from '../screens/demoexplore.mjs';
import * as WP from '../screens/demowin.mjs';
import * as G from '../screens/demogoal.mjs';
import { hexDistance, ringOf, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { SIGHT } from '../../permutation-server/web/frontier/map/survey.mjs';
import { TEXT, explorationModel, explorationRows, resultWords, goalAlerts, alertNotice, WARNING, takeLateWords } from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import { game } from '../demo/goal-playtest.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation, { science = true, economy = true, exploration = true } = {}) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science, economy, exploration });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turn: () => { c.move(12_000); live.clock(); } };
}

test('the rule: markers out of every sight, one long march away, then the design\'s equidistance; a lone host holds, anything else resets; held long it is founded', () => {
  const R = X.DEMO_EXPLORATION;
  const villages = [{ nation: 0, hex: { q: 0, r: 0 }, sight: 4 }, { nation: 1, hex: { q: 30, r: 0 }, sight: 4 }];
  const c = (q, walk, extra = {}) => ({ p: 2, q: 0, tile: q, hex: { q, r: 0 }, centre: 0, walk, ...extra });
  const ranked = X.rankMarkers([c(3, 3), c(24, 24), c(15, 15), c(20, 20), c(25, null), c(28, 28)], villages, R);
  assert.deepEqual(ranked.map(x => x.hex.q), [24, 20, 15], 'in a village\'s sight (3; 28, two tiles from nation 1) and walkless (25) are left out; the walk nearest walkSteps first');
  const tie = X.rankMarkers([c(24, 24), { ...c(16, 24), tile: 16 }], villages, R);
  assert.equal(tie[0].hex.q, 16, 'the same walk: the nations\' distances differ least (16/14 before 24/6)');
  assert.deepEqual(tie[0].distances, { 0: 16, 1: 14 });
  assert.equal(X.chooseMarker([], villages), null);

  const st = X.createExploration(R, { p: 2, q: 0, tile: 5, hex: { q: 9, r: 9 } });
  assert.equal(X.judge(st, 10, [{ nation: 0, troops: 500 }]).holder, null, 'nothing before the start');
  st.start = 10;
  assert.equal(X.judge(st, 11, [{ nation: 0, troops: R.minTroops - 1 }]).holder, null, 'too small a host plants nothing');
  assert.equal(X.judge(st, 12, [{ nation: 0, troops: 60 }, { nation: 0, troops: 60 }]).holder, 0, 'two hosts of one nation together');
  assert.equal(X.judge(st, 13, [{ nation: 0, troops: 500 }, { nation: 1, troops: 5 }]).holder, null, 'another nation there: nobody holds it');
  assert.equal(st.nations[0].lost, 1);
  X.judge(st, 20, [{ nation: 1, troops: 200 }]);
  assert.equal(X.heldOf(st, 20 + 9), 9);
  assert.equal(X.judge(st, 20 + R.holdBells - 1, [{ nation: 1, troops: 200 }]).founded, null);
  assert.deepEqual(X.judge(st, 20 + R.holdBells, [{ nation: 1, troops: 200 }]).founded, { bell: 20 + R.holdBells, nations: [1] });
  assert.deepEqual(X.judge(st, 200, []).founded, { bell: 20 + R.holdBells, nations: [1] }, 'founded stays founded');
  assert.deepEqual(st.log.map(x => x.kind), ['planted', 'lost', 'planted', 'founded']);
  assert.equal(X.legOf([{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }], 1).q, 1);
  assert.equal(X.legOf([{ q: 0, r: 0 }, { q: 1, r: 0 }], 32).q, 1, 'within reach: the marker itself');
  assert.equal(X.legOf([{ q: 0, r: 0 }]), null);
});

test('the registry: exploration is live, Dunmar favours it; a same-turn exploration and castle win tie (Q-SCI-1 as built)', () => {
  assert.deepEqual(WP.WIN_PATHS.filter(p => p.live).map(p => p.key), ['territory', 'science', 'economy', 'exploration', 'diplomacy']);
  assert.deepEqual(WP.NATION_PATHS.map((x, n) => (x.path === 'exploration' ? n : null)).filter(n => n !== null), [3]);
  const w = WP.firstWin([{ path: 'exploration', bell: 80, nations: [4] }, { path: 'territory', bell: 80, nations: [0] }, { path: 'science', bell: 81, nations: [1] }]);
  assert.deepEqual(w, { bell: 80, nations: [0, 4], paths: [{ path: 'territory', nations: [0] }, { path: 'exploration', nations: [4] }] });
  assert.deepEqual(WP.pathsOfResult(WP.resultOf(w, 4), 4), ['exploration'], 'won: the player\'s own path');
  assert.deepEqual(WP.pathsOfResult(WP.resultOf(w, 2), 2), ['territory', 'exploration'], 'lost: every winner\'s path');
});

test('the world: the marker is posted with the round at the rim, out of every village\'s sight, one march from the player; off by default', async () => {
  for (const nation of [0, 4]) {
    const { live } = await joined(nation);
    const g = live.goal(), x = g.exploration, s = live.summary();
    assert.ok(g.paths.includes('exploration'));
    assert.ok(x.marker, 'a marker is posted');
    assert.equal(x.start, g.posted, 'with the round');
    assert.equal(ringOf(x.marker.p, x.marker.q), X.DEMO_EXPLORATION.ring, 'at the rim');
    const villages = [s.me, ...s.neighbours].map(v => ({ hex: tileHex(v.village[0], v.village[1], v.tile), tier: v.tier ?? 0 }));
    for (const v of villages) assert.ok(hexDistance(v.hex.q, v.hex.r, x.marker.hex.q, x.marker.hex.r) > SIGHT.village(v.tier), 'unexplored: out of every village\'s sight');
    assert.ok(!g.castles.some(c => c.p === x.marker.p && c.q === x.marker.q), 'not in a flag castle\'s province');
    assert.equal(x.legs.length, 1, 'one march from the player\'s village');
    assert.ok(x.legs[0].last && Math.abs(x.legs[0].steps - X.DEMO_EXPLORATION.walkSteps) <= 4, `about walkSteps: ${x.legs[0].steps}`);
    assert.equal(x.holder, null);
  }
  const { live } = await joined(0, { exploration: false });
  assert.equal(live.goal().exploration, undefined);
  assert.ok(!live.goal().paths.includes('exploration'));
  assert.equal(live.explorationLog, null);
});

test('games: an idle player\'s games are what they were without exploration (winner and turn); the AI can win by exploration', async () => {
  for (const nation of [0, 3, 4]) {
    const on = await game({ nation, strategy: 'idle', turns: 220, science: true, economy: true, exploration: true });
    const off = await game({ nation, strategy: 'idle', turns: 220, science: true, economy: true });
    assert.deepEqual([on.result, on.by, on.paths, on.turns], [off.result, off.by, off.paths, off.turns], `nation ${nation}`);
  }
  // (science and the great works off, Dunmar's expeditions early: the castles are slower than its claim)
  const ai = await game({ nation: 0, strategy: 'idle', turns: 220, exploration: { aiFromBells: 10 } });
  assert.deepEqual([ai.result, ai.by, ai.paths], ['lost', 'Dunmar', 'exploration']);
  assert.ok(ai.exp.log.some(x => x.kind === 'expedition' && x.nation === 3) && ai.exp.log.some(x => x.kind === 'planted' && x.nation === 3));
  assert.ok(!ai.exp.log.some(x => x.kind === 'contest'), 'an AI\'s claim is contested by nobody but the player');
});

test('games: the player wins by exploration (Borealis, Dunmar; deterministic); its claim is contested; other paths still win with exploration on', async () => {
  for (const nation of [1, 3]) {
    const a = await game({ nation, strategy: 'explore', turns: 220, science: true, economy: true, exploration: true });
    assert.deepEqual([a.result, a.paths], ['won', 'exploration'], `nation ${nation}`);
    assert.ok(a.turns >= 65 && a.turns <= 100, `a long hold: ${a.turns} turns`);
    const contests = a.exp.log.filter(x => x.kind === 'contest');
    assert.ok(contests.length >= 3, 'contested');
    assert.ok(contests.every(x => x.nation !== nation), 'by rivals');
    if (nation !== 3) assert.ok(contests.every(x => x.nation === 3), 'by the nation that favours exploration');
    const b = await game({ nation, strategy: 'explore', turns: 220, science: true, economy: true, exploration: true });
    assert.deepEqual([b.result, b.turns, b.exp.log.length], [a.result, a.turns, a.exp.log.length], 'deterministic');
  }
  for (const nation of [0, 2]) {
    const c = await game({ nation, strategy: 'active', turns: 220, science: true, economy: true, exploration: true });
    assert.deepEqual([c.result, c.paths], ['won', 'territory'], `castles, nation ${nation}`);
  }
  const e = await game({ nation: 1, strategy: 'economy', turns: 220, science: true, economy: true, exploration: true });
  assert.deepEqual([e.result, e.paths, e.turns], ['won', 'economy', 85], 'the great work, as without exploration');
});

test('the card and the result: EN + JA words, no "AI" in the new words; the alerts; the boot pin', () => {
  takeLateWords(lateWords);   // (lane6: the player's own claim is told with the words of the page's late chunk)
  const keys = ['anyRule4', 'expTitle', 'expRule', 'expFar', 'expYours', 'expNone', 'expHeld', 'expYouHold', 'expGo', 'expStop', 'expTake', 'expReinforce', 'expPlantedLine', 'expLostLine', 'demoNote', 'pillExp', 'wonExp', 'lostExp', 'warnExpPlanted', 'warnExpHalf', 'warnExpLost', 'warnExpLeft', 'expPlantedOwn', 'markerLabel'];
  for (const l of ['en', 'ja']) for (const k of keys) {
    const v = TEXT[l][k];
    assert.ok(v !== undefined, `${l}.${k}`);
    const said = typeof v === 'function' ? v(...(k === 'expFar' ? [24, 2] : k === 'expHeld' || k === 'expLostLine' ? ['Dunmar', 12, 65] : ['Dunmar', 12])) : v;
    assert.doesNotMatch(String(said), /\bAI\b/, `${l}.${k}: no "AI" in play (Q-UX-2)`);
  }
  const rec = { posted: 10, player: 0, turn: 50, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path),
    exploration: { rules: X.DEMO_EXPLORATION, start: 10, marker: { p: 1, q: -2, tile: 37, hex: { q: 2, r: -16 } }, holder: 3, held: 20, since: 30, reach: null,
      legs: [{ p: 1, q: -1, tile: 4, last: false, steps: 20 }, { p: 1, q: -2, tile: 37, last: true, steps: 8 }], recent: [{ bell: 30, kind: 'planted', nation: 3 }] } };
  const xm = explorationModel(rec);
  assert.equal(xm.steps, 28);
  assert.equal(xm.mine, false);
  const rows = explorationRows(xm, TEXT.en, { composing: true });
  assert.match(rows, /data-dg-exp-stop="1"/);
  assert.match(rows, /data-act="dest-quick" data-p="1" data-q="-2" data-tile="37" data-dg-exp-go="1">March here: take the marker from (?:Dunmar|ダンマール)</);
  assert.match(rows, /(?:Dunmar|ダンマール) holds the marker: 20 \/ 65 turns/, 'the nation names follow the page\'s language (CIV_NAMES)');
  assert.doesNotMatch(explorationRows(xm, TEXT.en), /dest-quick/, 'the buttons only while a march is composed');
  assert.match(explorationRows(explorationModel({ ...rec, exploration: { ...rec.exploration, holder: 0 } }), TEXT.en, { composing: true }), /data-dg-exp-go="1">March here: reinforce the marker</, 'holding it: reinforcements go by the same button');
  assert.match(explorationRows(xm, TEXT.ja, { composing: true }), /ここへ進軍：(?:Dunmar|ダンマール)から印を奪う/);
  assert.equal(explorationModel({ ...rec, exploration: undefined }), null);
  // the result screen
  const won = resultWords({ result: { state: 'won', nations: [0], paths: [{ path: 'exploration', nations: [0] }] }, player: 0, need: 3, hold: 20 }, TEXT.en);
  assert.deepEqual(won.paths, ['exploration']); assert.equal(won.line, 'Win path: Exploration'); assert.equal(won.text, TEXT.en.wonExp(65));   // (recs-lp45-46, Q-FL46-1 (b): "hold … for 65 turns")
  const lost = resultWords({ result: { state: 'lost', nations: [3], paths: [{ path: 'exploration', nations: [3] }] }, player: 0, need: 3, hold: 20 }, TEXT.ja);
  assert.equal(lost.line, '勝った道：探検'); assert.match(lost.text, /未踏の印を65ターン守り切りました/);
  // the alerts: a rival plants; holds half the time; the player plants (a success) and loses it (a warning)
  const at = (holder, held, since, turn = 50) => ({ ...rec, turn, exploration: { ...rec.exploration, holder, held, since } });
  const kinds = (a, b) => goalAlerts(a, b).map(x => x.kind);
  assert.deepEqual(kinds(at(null, 0, null), at(3, 0, 50)), ['expRival']);
  assert.deepEqual(kinds(at(3, 32, 18), at(3, 33, 17)), ['expHalf']);
  assert.deepEqual(kinds(at(null, 0, null), at(0, 0, 50)), ['expPlanted']);
  assert.deepEqual(kinds(at(0, 10, 40), at(3, 0, 50)), ['expRival', 'expLost']);
  assert.deepEqual(kinds(at(0, 10, 40), at(null, 0, null)), ['expLost']);
  const notes = goalAlerts(at(0, 10, 40), at(3, 0, 50)).map(alertNotice);
  assert.match(notes[1].words.en, /lost the unexplored marker to (?:Dunmar|ダンマール)/);
  assert.equal(WARNING({ kind: 'expPlanted' }), false); assert.equal(WARNING({ kind: 'expLost' }), true);
  assert.match(goalAlerts(at(0, 10, 40), at(null, 0, null)).map(alertNotice)[0].words.ja, /数え直し/);
  assert.match(src('../demo/src/boot.mjs'), /goal: true, science: true, economy: true, exploration: true,/);
});

test('Q-LP64-1 (a): the marker-lost notice names the record\'s turn (loop-play64 j2, seeded: Fjordal planted t55, Dunmar 528 v 495 at t117, plants t118; the page sees it at t119)', () => {
  const st = X.createExploration(X.DEMO_EXPLORATION, { p: -2, q: 0, tile: 49, hex: { q: -16, r: 10 } });
  st.start = 43;
  const FJ = 5, DU = 3;
  const page = turn => ({ posted: 10, player: FJ, turn, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path), exploration: X.recordOf(st, FJ, turn) });
  X.judge(st, 55, [{ nation: FJ, troops: 495 }]);
  for (let b = 56; b <= 116; b++) X.judge(st, b, [{ nation: FJ, troops: 495 }]);
  const t118 = page(118);
  assert.equal(t118.exploration.held, 63, 'the page counts on from `since` (the count stays as it is: 63/65 at t118)');
  X.judge(st, 117, [{ nation: FJ, troops: 495 }, { nation: DU, troops: 528 }]);
  const t119 = page(119);
  assert.deepEqual(t119.exploration.recent.at(-1), { bell: 117, kind: 'lost', nation: FJ, by: null, held: 62 });
  const lost = goalAlerts(t118, t119);
  assert.deepEqual(lost.map(a => [a.kind, a.bell, a.key]), [['expLost', 117, 'expL:117']], 'the record\'s turn, not the page\'s 119');
  const n = alertNotice(lost[0]);
  assert.match(n.words.en, /No host of yours holds the unexplored marker any more \(turn 117\)/);
  assert.match(n.words.ja, /未踏の印を守るあなたの軍勢がいなくなりました（ターン 117）/);
  X.judge(st, 118, [{ nation: DU, troops: 528 }]);
  const rival = goalAlerts(t119, page(120));
  assert.deepEqual(rival.map(a => [a.kind, a.bell]), [['expRival', 118]]);
  assert.ok(lost[0].bell < rival[0].bell, 'the loss reads before the rival\'s plant');
  // (taken straight from the holder by a rival in one judge: the same record turn; with no `lost` entry, the page's turn)
  const st2 = X.createExploration(X.DEMO_EXPLORATION, { p: -2, q: 0, tile: 49, hex: { q: -16, r: 10 } }); st2.start = 43;
  X.judge(st2, 60, [{ nation: FJ, troops: 495 }]);
  const a2 = { ...page(70), exploration: X.recordOf(st2, FJ, 70) };
  X.judge(st2, 71, [{ nation: DU, troops: 528 }]);
  const b2 = { ...page(73), exploration: X.recordOf(st2, FJ, 73) };
  assert.deepEqual(goalAlerts(a2, b2).map(a => [a.kind, a.bell]), [['expRival', 71], ['expLost', 71]]);
  assert.deepEqual(goalAlerts(a2, { ...b2, exploration: { ...b2.exploration, recent: [] } }).find(a => a.kind === 'expLost').bell, 73);
  assert.match(src('../demo/src/goalhud.mjs'), /kind: 'expLost', nation: x\.holder, bell, castle: null/);
});

test('world 3 (as #375\'s research gate): exploration lives only in the walletless demo\'s in-page world — no judge, route, page or program reads it (Q-RECS-1: but the local TEST marker judge, behind --unexplored-marker)', async () => {
  const { GOAL_KINDS } = await import('../src/frontier/world-goals.mjs');
  assert.equal(GOAL_KINDS.find(k => k.id === 'unexplored-mark').live, false, 'the real (devnet / local) world-goals judge does not judge the marker');
  // (every module of the real page, the gateway's routes and judges, and the Rust crates' JS: none names the module)
  const { readdirSync, statSync } = await import('node:fs');
  const root = new URL('../../', import.meta.url).pathname, hits = [];
  const walk = d => { for (const n of readdirSync(root + d)) { const f = `${d}/${n}`; if (n === 'node_modules' || n === 'target' || n.startsWith('.')) continue; if (statSync(root + f).isDirectory()) walk(f); else if (/\.(mjs|js|rs)$/.test(n) && readFileSync(root + f, 'utf8').includes('demoexplore')) hits.push(f); } };
  for (const d of ['permutation-server/web', 'permutation-gateway/src', 'permutation-prize/src']) walk(d);
  // (Q-RECS-1 (1), owner r0ze 2026-12-04 09:02: the LOCAL worlds' TEST marker reuses the demo's judge — one module, and
  //  only the launcher's world-goals judge reaches it, with `--unexplored-marker` alone; the page and devnet never do)
  assert.deepEqual(hits, ['permutation-gateway/src/frontier/local-play-marker.mjs'], 'the real page, the gateway routes and judges and the prize program never name it — but the local TEST marker judge');
  assert.match(src('../src/frontier/local-play-world-goals.mjs'), /if \(marker\) mstate = markerStep\(/, 'the world-goals judge steps the marker only when it was asked for');
  assert.doesNotMatch(src('../demo/src/goalhud.mjs'), /from ['"][^'"]*demoexplore/, 'the card reads the record only (no import)');
  assert.match(src('../screens/liveworld.mjs'), /science = false, economy = false, exploration = false(?:, diplomacy = false)?(?:, mapChanges = false)? \}/, 'off unless a caller turns it on (only demo/src/boot.mjs does)');
});
