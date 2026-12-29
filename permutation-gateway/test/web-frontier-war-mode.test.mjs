// WAR MODE skeleton (solo MVP PR 1, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3 "PR 1"): a 75-turn
// match with all five win paths live and compressed, and the noise left out — no bandit camps, no travelers, no periodic
// castle waves. Keyless: the sample world is made with the keyless viewer and signs nothing; the player joins through the
// world's own test instruction.
//   - the pure module (screens/demowar.mjs): DEMO_WAR, warRules, the match clock, the time-up ranking (frac, then land,
//     then the same rank) and its result;
//   - the world (screens/liveworld.mjs option `war`): the compressed numbers apply ONLY with war; every match is over by
//     T75; at T40 every castle guard leaves; no waves / camps / travelers in war (`war.waves` brings the waves back);
//     the classic world is what it was;
//   - the page (demo/src/goalhud.mjs): the win race strip and the time-up words; standings in the world's ranking.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as DW from '../screens/demowar.mjs';
import { DEMO_GOAL } from '../screens/demogoal.mjs';
import { DEMO_SCIENCE } from '../screens/demoscience.mjs';
import { DEMO_ECONOMY } from '../screens/demoeconomy.mjs';
import { DEMO_EXPLORATION } from '../screens/demoexplore.mjs';
import { DEMO_DIPLOMACY } from '../screens/demodiplo.mjs';
import { pathsOf, standingsModel, warStripModel, warStripHtml, warFirstWords, TEXT } from '../demo/src/goalhud.mjs';
import { seedList } from '../demo/goal-playtest.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const TURN = 12;
/** A page-like world (boot.mjs's options) on a hand-moved clock; `war`: the option, or absent for the classic world. */
async function world({ war, nation = 2, seed } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, camps: true, travelers: true,
    ...(seed !== undefined ? { seed } : {}), ...(war !== undefined ? { war } : {}) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.testPlay.join(nation, null);
  assert.ok(j?.ok, JSON.stringify(j));
  return { live, step, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); } };
}
/** Plays an idle player's match to its result (at most `max` turns). → the goal record at the result. */
function toResult(w, max = 90) {
  for (let k = 0; k < max; k++) { w.step(TURN * 1000); const g = w.live.goal(); if (g.result) return g; }
  return w.live.goal();
}
/** War numbers that no path reaches in 75 turns: the match can only end on time. */
const SLOW = { science: { cost: 100_000 }, economy: { cost: [100_000, 100_000, 100_000] }, exploration: { aiFromBells: 999 }, diplomacy: { firstSession: 999 } };

// ------------------------------------------------------------------ the pure module
test('DEMO_WAR: the handoff\'s times, the five path overrides, waves off; warRules merges a path key by key', () => {
  assert.equal(DW.DEMO_WAR.matchBells, 75);
  assert.deepEqual([DW.DEMO_WAR.allyFrom, DW.DEMO_WAR.guardsLeaveAt, DW.DEMO_WAR.exileAt, DW.DEMO_WAR.lastBell, DW.DEMO_WAR.pinLock], [10, 40, 45, 60, 65]);
  assert.equal(DW.DEMO_WAR.waves, false);
  assert.deepEqual(DW.DEMO_WAR.goal, { holdBells: 20, countFrom: 40 });   // (judge-lines, owner Q-JL-1 (b) / Q-JL-5 (b): 10 → 24; r0ze 2026-12-27, F2: 20 turns, counted from turn 40)
  assert.deepEqual([[...DW.DEMO_WAR.economy.cost], DW.DEMO_WAR.economy.aiShareBps, DW.DEMO_WAR.economy.lootAs], [[640, 480, 160], 4500, 'food']);   // (F2)
  assert.deepEqual([DW.DEMO_WAR.exploration.countFrom, DW.DEMO_WAR.ruinCache, DW.DEMO_WAR.strong], [20, { wood: 20, stone: 20, gold: 40, science: 0 }, { units: [3, 4, 5], answer: 3 }]);   // (F2)
  assert.equal(DW.DEMO_WAR.science.cost, 42);   // (solo-war-p3, Q-SW3-2 ★: 36 → 38 with the persona AIs; judge-lines Q-JL-5 (b): 38 → 54; r0ze 2026-12-29: 42 for everyone, then 10 turns of holding — web-frontier-demo-science-hold.test.mjs)
  assert.equal(DW.DEMO_WAR.science.aiSciencePerHour, 3);   // (judge-lines Q-JL-5 (b): the AI science nations' own pace)
  assert.equal(DW.DEMO_WAR.diplomacy.firstSession, 25);
  assert.equal(DW.DEMO_WAR.diplomacy.sessionEvery, 20);
  assert.equal(DW.DEMO_WAR.diplomacy.needStreak, 2);
  assert.equal(DW.DEMO_WAR.exploration.holdBells, 40);   // (judge-lines Q-JL-6 (c): 20 → 40)
  assert.ok(Object.isFrozen(DW.DEMO_WAR) && Object.isFrozen(DW.DEMO_WAR.economy));
  const r = DW.warRules({ science: { cost: 30 }, matchBells: 60 });
  assert.equal(r.science.cost, 30);
  assert.equal(r.matchBells, 60);
  assert.equal(r.goal.holdBells, 20, 'the other paths keep their war numbers');
  assert.deepEqual(DW.warRules(true), DW.warRules({}));
  // the classic numbers are untouched (the war's are override objects)
  assert.deepEqual([DEMO_GOAL.holdBells, DEMO_SCIENCE.cost, DEMO_ECONOMY.cost, DEMO_EXPLORATION.holdBells, DEMO_DIPLOMACY.firstSession], [20, 60, [700, 525, 175], 65, 50]);
});

test('the match clock: T = bell − posted; turns left; time up at T75; guards gone from T40', () => {
  assert.equal(DW.matchTurn(110, 43), 67);
  assert.equal(DW.matchTurn(110, null), null);
  assert.equal(DW.turnsLeft(43, 43), 75);
  assert.equal(DW.turnsLeft(117, 43), 1);
  assert.equal(DW.turnsLeft(200, 43), 0);
  assert.equal(DW.turnsLeft(50, null), 75, 'before the posting: the whole match');
  assert.equal(DW.timeUp(117, 43), false);
  assert.equal(DW.timeUp(118, 43), true);
  assert.equal(DW.guardsGone(82, 43), false);
  assert.equal(DW.guardsGone(83, 43), true);
});

test('the time-up ranking: best frac, then territory tiles, then the same rank (1, 1, 3)', () => {
  // a goal record at the last turn: Ember science 2/3, Borealis science 2/3, Cinder great work 40 %, Aster one castle captured
  const g = { paths: ['territory', 'science', 'economy', 'exploration', 'diplomacy'], need: 3,
    progress: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, captured: n === 0 ? 1 : 0, capturedLong: 0 })),
    science: { rules: { need: 3 }, known: [0, 2, 0, 0, 2, 0] },
    economy: { sites: [{ nation: 2, share: 0.4 }, { nation: 5, share: 0 }] },
    exploration: { rules: { holdBells: 20 }, holder: 3, held: 4 },
    diplomacy: { rules: { needStreak: 2 }, start: 1, streak: { nation: 5, count: 1 } } };
  // tiles: Borealis 9, Ember 9 → tied on frac and land; Dunmar 0.2 vs Aster 1/6
  const ranks = DW.timeoutRanks(g, [5, 9, 7, 3, 9, 4]);
  assert.deepEqual(ranks.map(r => [r.nation, r.rank, r.path]), [[1, 1, 'science'], [4, 1, 'science'], [5, 3, 'diplomacy'], [2, 4, 'economy'], [3, 5, 'exploration'], [0, 6, 'territory']]);
  // a tie on frac is broken by the land
  const r2 = DW.timeoutRanks(g, [5, 9, 7, 3, 10, 4]);
  assert.deepEqual(r2.slice(0, 2).map(r => [r.nation, r.rank]), [[4, 1], [1, 2]]);
  // the result: the player first (shared) → won, the paths of the first; else lost, with its rank
  const won = DW.timeoutResult(ranks, 4, 118);
  assert.deepEqual([won.state, won.timeout, won.rank, won.nations, won.paths], ['won', true, 1, [1, 4], [{ path: 'science', nations: [1, 4] }]]);
  const lost = DW.timeoutResult(ranks, 2, 118);
  assert.deepEqual([lost.state, lost.rank, lost.nations], ['lost', 4, [1, 4]]);
  // nobody moved: everyone by land, a single path-less first
  const flat = DW.timeoutRanks({ paths: ['territory'], need: 3, progress: [] }, [1, 2, 3, 3, 0, 0]);
  assert.deepEqual(flat.map(r => [r.nation, r.rank]), [[2, 1], [3, 1], [1, 3], [0, 4], [4, 5], [5, 5]]);
  assert.deepEqual(DW.timeoutResult(flat, 0, 10).paths, []);
});

test('goal-playtest --world-seeds takes ranges (D-solo-mvp-1): 1..40, mixed with commas', () => {
  assert.deepEqual(seedList('1..5'), [1, 2, 3, 4, 5]);
  assert.equal(seedList('1..40').length, 40);
  assert.deepEqual(seedList('1..3,9'), [1, 2, 3, 9]);
  assert.deepEqual(seedList('4,7'), [4, 7]);
  assert.deepEqual(seedList(''), []);
});

// ------------------------------------------------------------------ the world
test('compression applies ONLY with war: the classic world plays DEMO_* as they are and has no war field', async () => {
  const c = await world(), cg = c.live.goal();
  assert.equal(cg.rules.holdBells, DEMO_GOAL.holdBells);
  assert.equal(cg.science.rules.cost, DEMO_SCIENCE.cost);
  assert.deepEqual(cg.economy.rules.cost, [...DEMO_ECONOMY.cost]);
  assert.equal(cg.exploration.rules.holdBells, DEMO_EXPLORATION.holdBells);
  assert.equal(cg.diplomacy.rules.firstSession, DEMO_DIPLOMACY.firstSession);
  assert.equal(cg.war, undefined);
  assert.ok(c.live.camps && c.live.travelers, 'the classic page world keeps its camps and travelers');
  const w = await world({ war: true }), wg = w.live.goal();
  assert.deepEqual([wg.rules.holdBells, wg.rules.countFrom, cg.rules.countFrom, cg.exploration.rules.countFrom], [20, 40, 0, 0]);   // (F2: only the War counts from a turn of its own)
  assert.deepEqual([wg.science.rules.cost, wg.science.rules.holdBells, cg.science.rules.holdBells], [42, 10, undefined]);
  assert.deepEqual(wg.economy.rules.cost, [...DW.DEMO_WAR.economy.cost]);
  assert.equal(wg.exploration.rules.holdBells, 40);
  assert.equal(wg.exploration.rules.aiFromBells, DW.DEMO_WAR.exploration.aiFromBells);
  assert.deepEqual([wg.diplomacy.rules.firstSession, wg.diplomacy.rules.sessionEvery, wg.diplomacy.rules.needStreak], [25, 20, 2]);
  assert.deepEqual([wg.war.rules.matchBells, wg.war.T, wg.war.left, wg.war.guardsLeft], [75, wg.turn - wg.posted, 75 - (wg.turn - wg.posted), null]);
  // the caller's own path object goes over the war's
  const o = await world({ war: { science: { cost: 30 } } });
  assert.equal(o.live.goal().science.rules.cost, 30);
});

test('no waves, camps or travelers in war; war.waves brings the waves back (a measurement switch)', async () => {
  const w = await world({ war: true });
  assert.equal(w.live.camps, null);
  assert.equal(w.live.travelers, null);
  w.turns(DEMO_GOAL.graceBells + 12);
  assert.equal(w.live.goalLog().filter(x => x.kind === 'wave').length, 0);
  assert.equal(w.live.goal().nextWave, null);
  // the classic world marches its first wave at the grace turn
  const c = await world();
  c.turns(DEMO_GOAL.graceBells + 4);
  assert.ok(c.live.goalLog().some(x => x.kind === 'wave'), 'classic: waves from the grace turn');
  const v = await world({ war: { waves: true } });
  v.turns(DEMO_GOAL.graceBells + 4);
  assert.ok(v.live.goalLog().some(x => x.kind === 'wave'), 'war.waves: the waves are back');
});

test('T40: every castle\'s guard leaves (the castle stays its holder\'s); not in the classic world', async () => {
  const w = await world({ war: true });
  w.turns(38);
  let g = w.live.goal();
  assert.equal(g.war.guardsLeft, null);
  const guardsOn = () => w.live.goal().castles.map(c => w.live.province(c.p, c.q).entries.filter(e => e.state === 1 && e.tile === c.tile).reduce((a, e) => a + e.troops, 0));
  assert.ok(guardsOn().every(x => x >= DEMO_GOAL.guardTroops * 1000), 'the guards stand until T40');
  const holders = g.castles.map(c => c.holder);
  w.turns(4);
  g = w.live.goal();
  const left = w.live.goalLog().filter(x => x.kind === 'guard-leave');
  assert.equal(left.length, 6);
  assert.ok(left.every(x => x.ok && x.troops === DEMO_GOAL.guardTroops && x.bell - g.posted === 40), JSON.stringify(left));
  assert.equal(g.war.guardsLeft - g.posted, 40);
  assert.deepEqual(guardsOn(), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(g.castles.map(c => c.holder), holders, 'the castles stay their holders\'');
  const c = await world();
  c.turns(44);
  assert.equal(c.live.goalLog().filter(x => x.kind === 'guard-leave').length, 0);
});

test('every war match is over by T75: the paths at war pace, and on time when none can finish', async () => {
  for (const seed of [1, 7]) {
    const g = toResult(await world({ war: true, seed }));
    assert.ok(g.result, `seed ${seed}: a result`);
    assert.ok(g.result.bell - g.posted <= 75, `seed ${seed}: over at T${g.result.bell - g.posted}`);
  }
  const g = toResult(await world({ war: SLOW, nation: 0 }));
  assert.equal(g.result.timeout, true);
  assert.equal(g.result.bell - g.posted, 75, 'judged at T75');
  assert.equal(g.result.ranks.length, 6);
  assert.deepEqual(g.result.nations, g.result.ranks.filter(r => r.rank === 1).map(r => r.nation).sort((a, b) => a - b));
  assert.equal(g.result.state, g.result.rank === 1 ? 'won' : 'lost');
  assert.equal(g.war.left, 0);
  // the classic world with the same slow numbers has no clock: no result at T75
  const c = await world();
  c.turns(78);
  assert.ok(!c.live.goal().result || c.live.goal().result.timeout === undefined);
});

test('the time-up ranking is the result screen\'s: each nation\'s frac is goalhud pathsOf\'s after the result', async () => {
  const w = await world({ war: SLOW, nation: 3 });
  const g = toResult(w);
  assert.equal(g.result.timeout, true);
  for (const r of g.result.ranks) {
    const ps = pathsOf(g, r.nation);
    const best = Math.max(0, ...ps.map(p => p.frac));
    assert.equal(r.frac, best, `${r.nation}: world ${r.frac} vs card ${best}`);
  }
  // the standings list in the world's ranking order
  assert.deepEqual(standingsModel(g).map(x => x.nation), g.result.ranks.map(r => r.nation));
});

test('the same seed and inputs make the same war: two worlds agree on the result and the log', async () => {
  const a = toResult(await world({ war: true, seed: 3 })), b = toResult(await world({ war: true, seed: 3 }));
  assert.deepEqual(a.result, b.result);
});

// ------------------------------------------------------------------ the page
test('the win race strip: top line, one row a path with its leader, the guards line; no strip in the classic card', async () => {
  const w = await world({ war: true, nation: 4 });
  w.turns(5);
  const g = w.live.goal(), m = warStripModel(g);
  assert.deepEqual(m.rows.map(r => r.path), ['territory', 'science', 'economy', 'exploration', 'diplomacy']);
  for (const lang of ['en', 'ja']) {
    const html = warStripHtml(m, TEXT[lang]);
    assert.match(html, lang === 'en' ? /Practice war: the other 5 nations are all AI · \d+ turns left/ : /練習戦：他の5カ国はすべてAI · 残り\d+ターン/);
    assert.equal((html.match(/data-dg-war-path=/g) ?? []).length, 5);
    assert.match(html, lang === 'en' ? /Castle guards leave in \d+ turns/ : /旗城の守備隊が退くまで\d+ターン/);
    // no crypto words on the war's surfaces
    assert.doesNotMatch(html, /wallet|token|crypto|blockchain|NFT|Solana|USDC|ウォレット|トークン|暗号/i);
  }
  assert.match(warStripHtml(m, TEXT.en), /Castles 0\/3.*Science 0\/3.*Great Work 0%.*Marker 0\/40.*Council 0\/2/s);
  assert.equal(warStripModel({ ...g, war: undefined }), null);
  assert.equal(warStripHtml(null), '');
});

test('the win race strip says "you lead" (not "you leads") on a path the player leads; a rival reads "<Nation> leads"', async () => {
  const w = await world({ war: true, nation: 4 });
  w.turns(5);
  const m = warStripModel(w.live.goal());
  m.rows[0] = { ...m.rows[0], lead: 4, you: true };   // the player (Ember) leads the castles
  m.rows[1] = { ...m.rows[1], lead: 1, you: false };  // Borealis leads science
  m.rows[2] = { ...m.rows[2], lead: null, you: false };
  const en = warStripHtml(m, TEXT.en), ja = warStripHtml(m, TEXT.ja);
  const lines = html => [...html.matchAll(/<span class="dg-war-ln">([^<]*)<\/span>/g)].map(x => x[1]);
  // (nation names follow the page's language, not the table: only the words around them are checked here)
  // (ui-trim-1217, owner r0ze 2026-12-17: a path nobody leads shows its dash only — no 「まだ誰も」 / "nobody yet" on each row; the tooltip keeps it)
  const [a, b, c] = lines(en);
  assert.equal(a, 'you lead');
  assert.match(b, /^\S+ leads$/);
  assert.equal(c, undefined);
  assert.doesNotMatch(en.replace(/title="[^"]*"/g, ''), /nobody yet/);
  assert.doesNotMatch(en, /you leads/);
  assert.match(en, /title="\S+ \(you\) leads"/);
  const [ja0, ja1, ja2] = lines(ja);
  assert.equal(ja0, '首位 あなた');
  assert.match(ja1, /^首位 \S+$/);
  assert.equal(ja2, undefined);
  assert.doesNotMatch(ja.replace(/title="[^"]*"/g, ''), /まだ誰も/);
});

test('the time-up words: "Time\'s up — 1st Ember (Science 2/3)" and in Japanese', () => {
  const r = { timeout: true, rank: 3, ranks: [{ nation: 4, rank: 1, path: 'science', frac: 2 / 3, best: { path: 'science', frac: 2 / 3, k: 2, need: 3 } }, { nation: 1, rank: 2 }, { nation: 0, rank: 3 }] };
  const en = warFirstWords(r, 0, TEXT.en), ja = warFirstWords(r, 0, TEXT.ja);
  // (the nation's name is the page language's: Node's default page language is Japanese)
  assert.equal(en.what, 'Science 2/3');
  // (ui-trim-1217, owner r0ze 2026-12-17: the result is said once — the headline above says "Time's up", the line under it only the first place)
  assert.equal(TEXT.en.war.timeUpLine('Ember', en.what), '1st Ember (Science 2/3)');
  assert.match(TEXT.en.war.timeUpLine(en.names, en.what), /^1st \S+ \(Science 2\/3\)$/);
  assert.match(TEXT.ja.war.timeUpLine(ja.names, ja.what), /^1位 .+（科学 2\/3）$/);
  // (demo-polish, Q-VWP-2 (b)) a time-up FIRST place is a win (Q-SW1-3): the result headline says "Victory (time's up)"; any other rank "Time's up"
  assert.equal(TEXT.en.war.timeUpWon, "Victory (time's up)"); assert.equal(TEXT.ja.war.timeUpWon, '勝利（時間切れ）');
  assert.equal(TEXT.en.war.timeUp, "Time's up"); assert.equal(TEXT.ja.war.timeUp, '時間切れ');
  assert.match(readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8'), /const head = up \? `<h2 id="demo-result-title">\$\{esc\(won \? t\.war\.timeUpWon : t\.war\.timeUp\)\}<\/h2>/);
  assert.equal(TEXT.en.war.rank(3, 6), 'You placed 3rd of 6.');
  assert.equal(TEXT.ja.war.rank(4, 6), 'あなたは6カ国中4位です。');
  // the player first: named as "you (Ember)"
  assert.match(warFirstWords(r, 4, TEXT.en).names, /^you \(\S+\)$/);
});

test('the page: the war world (?war=1, and since solo-war-p6 the build\'s default — warmode.mjs), without camps and travelers, under its own save id', () => {
  const boot = src('../demo/src/boot.mjs');
  // (solo-war-p6: WAR comes from warmode.mjs pageMode — ?war=1, ?classic=1, ?seed=N and DEMO.defaultMode; the save id
  //  carries the war's seed, and its world options the seed — web-frontier-war-hash.test.mjs checks the mode itself)
  assert.match(boot, /const MODE = pageMode\(page\.searchParams, \{ defaultMode: DEMO\.defaultMode \?\? 'war', saved: SAVED_WORLD, base: WORLD_ID \}\);\nWAR = MODE\.war;/);
  assert.match(boot, /const SAVE_WORLD = WORLD_ID \+ \(WAR \? ':war' : ''\) \+ \(WAR_RULES \? /);
  assert.match(boot, /readSave\(LS, SAVE_WORLD, KEY\)/);   // (war-save-split: the war's own save key, save.mjs slotKey)
  assert.match(boot, /const KEY = slotKey\(SLOT\);/);
  // (solo-war-p4's ?war-seed=N is warmode.mjs's alias of PR 6's ?seed=N: the seed goes into the world options and the save id)
  assert.match(boot, /const WAR_OPT = WAR \? \{ war: WAR_RULES \?\? true, camps: false, travelers: false, seed: MODE\.seed \} : \{\};/);
  assert.match(boot, /\(WAR \? `:s\$\{MODE\.seed\}` : ''\);/);
  assert.match(boot, /camps: true[^\n]*mapChanges, \.\.\.WAR_OPT, landMs:/, 'after camps/travelers: true, so the war turns them off');
});

// (owner Q-VSW6D-1 (b), r0ze 2026-12-13 11:26: "wallet を抜いて War 向けの説明に書き換えて" — the link preview / search text)
test('Q-VSW6D-1: the link preview and the entry page\'s description describe the war and have no wallet / crypto word (build.mjs)', () => {
  const build = readFileSync(new URL('../demo/build.mjs', import.meta.url), 'utf8');
  const og = /\n  description: '([^']+)',\n/.exec(build)?.[1], root = /<meta name="description" content="([^"]+)">/.exec(build)?.[1];
  assert.equal(og, 'A 15-minute war of six nations in your browser: ally, betray and race five paths to victory. Free.');
  assert.equal(root, 'Wylls — a 15-minute war of six nations in your browser. Free.');
  for (const text of [og, root]) {
    assert.doesNotMatch(text, /wallet|crypto|chain|token|solana|web3|nft/i);
    assert.match(text, /war/i);
    assert.ok(text.length <= 160, 'a link preview shows about 160 characters (check.mjs)');
  }
  // (one text for the three tags: name=description, og:description, twitter:description)
  for (const tag of ["['name', 'description', OG.description]", "['property', 'og:description', OG.description]", "['name', 'twitter:description', OG.description]"]) assert.ok(build.includes(tag), tag);
});

// (live-playtest-1215, owner Q-LPT-7 (a), slice 1) In the War the numbers a player decides by are said in turns: build times,
// the strip's spans, the march card's waits, the "while you wait" due times and the shield; the game clock stays on the dial.
// Off by default (every other world, every other test): clock.mjs setTurnTerms; app.mjs turns it on for FS.sample.demo.war.
test('Q-LPT-7: turn terms — the War says build times, waits, due times and the shield in turns; off elsewhere', async () => {
  const C = await import('../../permutation-server/web/frontier/clock.mjs');
  const { took } = await import('../../permutation-server/web/frontier/hud/orderparts.mjs');
  const { span } = await import('../../permutation-server/web/frontier/hud/hud.mjs');
  const { waitWords } = await import('../../permutation-server/web/frontier/screens/march.mjs');
  const { dueText } = await import('../../permutation-server/web/frontier/screens/shell.mjs');
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  try {
    assert.equal(C.turnTermsOn(), false, 'off by default');
    assert.equal(took(3600), '1時間');
    C.setTurnTerms(() => true);
    assert.equal(C.turnsFor(600), 1); assert.equal(C.turnsFor(601), 2); assert.equal(C.turnsFor(0), 1);
    assert.equal(took(3600), '6 ターン');
    assert.equal(span(1200), '2 ターン');
    assert.equal(waitWords({}, 1800), '3 ターン後');
    // (verify-lp1215-nits) with the page's clock a wait is counted as the dial counts turns: on turn 7 (10 game seconds
    // in) an arrival at the start of turn 11 is "in 4 turns", and a result drawn 60 s into turn 13 is "in 6 turns" — its
    // length alone (3,650 s) rounded up to 7, beside "Result around turn 13"
    const G = 1_000_000, at7 = { chain: { now: () => G + 7 * 600 + 10 }, clock: { genesisTs: G } };
    assert.equal(waitWords(at7, 11 * 600 - (7 * 600 + 10)), '4 ターン後');
    assert.equal(waitWords(at7, 13 * 600 + 60 - (7 * 600 + 10)), '6 ターン後');
    assert.equal(C.turnsFor(13 * 600 + 60 - (7 * 600 + 10)), 7, 'the length alone');
    assert.equal(waitWords({ chain: { now: () => G + 7 * 600 + 599.5 }, clock: { genesisTs: G } }, 0.5), '1 ターン後', 'the next turn\'s start');
    assert.equal(waitWords(at7, 30), '1 ターン後', 'never "in 0 turns"');
    assert.equal(dueText(10_000 + 1300, 10_000), '3 ターン後');
    setLang('en');
    assert.equal(took(60), '1 turn');
    assert.equal(took(3600), '6 turns');
    assert.equal(waitWords({}, 1200), 'in 2 turns');
    assert.equal(C.countdown(3725), '1:02:05', 'the dial keeps the clock');
    C.setTurnTerms(() => { throw new Error('no page'); });
    assert.equal(C.turnTermsOn(), false, 'a provider that throws is off');
  } finally { C.setTurnTerms(false); setLang('ja'); }
  assert.equal(took(3600), '1時間');
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /\n  setTurnTerms\(\(\) => FS\.sample\?\.demo\?\.war === true\);\n  setTermsPace\(/);
});

// (war-per-turn-rates, owner Q-LPT-8 (a), r0ze 2026-12-17 09:27 — slice 2 of Q-LPT-7) In the War every RATE is said per turn:
// the strip (token, hover text, popovers), the Resources table and its column, the build list, a tile's yield, the land
// upkeep, the lakes and the goal card's science — the hourly figure ÷ 6, one decimal (Q-PTR-1 ★; the land upkeep to the
// thousandth, Q-PTR-2 ★). Display only: the records keep their hourly numbers; every other world says the hour as before.
test('Q-LPT-8: per-turn rates — the War says every rate per turn (÷ 6, one decimal); off elsewhere', async () => {
  const C = await import('../../permutation-server/web/frontier/clock.mjs');
  const H = await import('../../permutation-server/web/frontier/hud/hud.mjs');
  const { renderLedger, landUpkeepWords, foodStalledWords } = await import('../../permutation-server/web/frontier/screens/holding.mjs');
  const { landPart, landSplit } = await import('../../permutation-server/web/frontier/landfood.mjs');
  const { outlookLine } = await import('../../permutation-server/web/frontier/hud/outlook.mjs');
  const { TEXT } = await import('../demo/src/goalhud.mjs');
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  const food = { resource: 'Food', name: '食料', value: 321, cap: 2000, perHour: 40, fullIn: null, state: 'ok' };
  const b = { resource: 'Food', name: '食料', total: 322, perHour: 40, rows: [{ holding: { p: 0, q: 0, site: 0, tier: 0 }, value: 322, cap: 2000, perHour: 40, fullIn: null, state: 'ok' }] };
  const stores = [{ resource: 'Food', value: 322, cap: 2000, perHour: 40 }, { resource: 'Science', value: 2, cap: 2000, perHour: 5 }];
  const landRow = { perHour: 39.01, villagePerHour: 40, landPerHour: 0.99 };
  const lever = { kind: 'troops', unit: 0, n: 100, parts: [], secs: 7200, turn: 12, lever: { item: 0, resource: 'Food', perHour: 12 }, leverTurn: 9 };
  try {
    // the figure: ÷ 6, one decimal (goalhud perTurnOf's rule); a small one to the thousandth when asked
    assert.deepEqual([40, 30, 20, 15, 12, 17, 5, 3, 6, -3, 0].map(n => C.perTurnRate(n)), [6.7, 5, 3.3, 2.5, 2, 2.8, 0.8, 0.5, 1, -0.5, 0]);
    assert.equal(C.perTurnRate(0.99, 3), 0.165);
    assert.equal(C.perTurnRate(990, 0), 165, 'milli-food: whole milli');
    // off (every world but the War): the hour, as before
    assert.equal(C.rateShown(40), 40);
    assert.match(H.resourceTitle(food), /毎時 \+40/);
    assert.match(String(renderLedger(stores)), /<th scope="col">毎時<\/th>[\s\S]*\+40\/時[\s\S]*\+5\/時/);
    assert.equal(landUpkeepWords(990), '土地の維持費: 食料 0.99/時');
    assert.equal(TEXT.ja.sciVillage(3, 5), 'あなたの村の科学：3（毎時 +5。書庫1つで +3）');
    assert.match(outlookLine(lever).replace(/\u2060/g, '').replace(/\u00a0/g, ' '), /食料 \+12\/時/);
    // on (the War): per turn
    C.setTurnTerms(() => true);
    assert.equal(C.rateShown(40), 6.7);
    assert.equal(H.resourceTitle(food), '食料 321 / 2,000 · 毎ターン +6.7');
    assert.equal(H.rateWords(food), '+6.7');
    assert.equal(H.perRate('+6.7'), '+6.7/ターン');
    assert.match(String(H.renderBreakdown(b)), /合計 322 · 毎ターン \+6\.7/);
    assert.match(String(H.renderAllBreakdowns([b])), /毎ターン \+6\.7/);
    const ledger = String(renderLedger(stores));
    assert.match(ledger, /<th scope="col">毎ターン<\/th>/);
    assert.match(ledger, /\+6\.7\/ターン[\s\S]*\+0\.8\/ターン/);
    assert.doesNotMatch(ledger, /毎時|\/時/);
    assert.equal(landUpkeepWords(990), '土地の維持費: 食料 0.165/ターン');
    assert.equal(foodStalledWords(-3), '食料の増え方はもう 0 以下です（−0.5/ターン）。次の1マスの維持費は、本拠地が毎ターン作る食料では払えません。');
    assert.equal(landPart(landRow), '（土地 −0.165）');
    assert.equal(landSplit(landRow), '（村 +6.7 · 土地 −0.165）');
    assert.match(outlookLine(lever).replace(/\u2060/g, '').replace(/\u00a0/g, ' '), /食料 \+2\/ターン/);
    // the goal card's science: one figure, per turn — "+0.8 a turn" as the outlook's science line says it
    assert.equal(TEXT.en.sciVillageTurn(3, 5), 'Your village\'s science: 3 (+0.8 a turn; each Library adds 0.5)');
    assert.equal(TEXT.ja.sciVillageTurn(3, 5), 'あなたの村の科学：3（毎ターン +0.8。書庫1つで +0.5）');
    assert.equal(TEXT.en.waterRuleTurn({ fishReach: 2, fish: 1, fishMax: 3, farm: 2, mint: 1 }), 'Lakes: each lake tile within 2 of your village gives food +0.2/turn (up to +0.5). A Farm beside a lake +0.3 food, a Mint +0.2 gold.');
    assert.equal(TEXT.en.waterYoursTurn(3, 3), 'Your village has 3 lake tiles near it: food +0.5/turn.');
    setLang('en');
    assert.equal(H.resourceTitle({ ...food, name: 'Food' }), 'Food 321 / 2,000 · +6.7 per turn');
    assert.equal(H.perRate('+2.5'), '+2.5/turn');
    assert.match(String(renderLedger(stores)), /<th scope="col">Per turn<\/th>[\s\S]*\+6\.7\/turn/);
    assert.equal(landUpkeepWords(990), 'land upkeep: 0.165 food per turn');
    assert.match(outlookLine(lever).replace(/\u2060/g, '').replace(/\u00a0/g, ' '), /Food \+2 a turn/);
  } finally { C.setTurnTerms(false); setLang('ja'); }
  assert.match(H.resourceTitle(food), /毎時 \+40/, 'off again: the hour');
  // the page's sources: every hourly rate line of the War's screens has its per-turn twin behind turn terms
  const read = p => readFileSync(new URL(`../../permutation-server/web/frontier/${p}`, import.meta.url), 'utf8');
  for (const [p, twin] of [['hud/plots.mjs', 'いちばん良いマス：${ground} +${rateNum(plotPerHour(item, o))}/ターン'], ['hud/hand.mjs', '/ターン`'],
    ['hud/inspect.mjs', '/ターン（最大'], ['map/fmap.mjs', '/ターン（上限）'], ['screens/sampleclaim.mjs', '/ターン、自分の村から'], ['hud/waitpanel.mjs', '毎ターンの産出'],
    ['hud/firststeps.mjs', '毎ターンの産出'], ['screens/conquestguide.mjs', '毎ターンの産出']]) assert.ok(read(p).includes(twin), `${p}: ${twin}`);
});
