#!/usr/bin/env node
// Headless playtests of the demo's single-player goal (demogoal.mjs, liveworld `goal`) in Node: the very world the
// page plays (same rules kernel, same seed), on a hand-moved clock, with a scripted player. No browser, no server, no
// key (the keyless viewer; the player's orders go through the world's own instructions: liveworld `order` and
// `testPlay`). Prints one line per game and, with --log, the castles' changes and the waves.
//
//   node goal-playtest.mjs [--games 5] [--strategy active|human|normal|slow|thin|careful|idle|turtle|all] [--nation 0..5|all] [--turns 200]
//                          [--seeds 1,2,3] [--log] [--set key=value,...]   (DEMO_GOAL overrides, e.g. --set holdBells=12,waveEvery=6)
//                          [--world page|bare] [--paths all|science,economy,exploration,diplomacy] [--plots] [--world-seeds 1,2,…]
// --paths (fix-rwp, D-rec-winpaths-3): the win paths the world plays besides the castles — `all` is the page's own five (boot.mjs).
//   Without it the world has the castles only, and --strategy economy / explore found no path: their players sent 0 orders.
// --plots (fix-rwp): buildings on tiles (bld-impl-1, the page's `plots: true`) — a scripted Build takes the best tile, as the
//   lens card's first row ("plot-here", the quick button's choice, Q-BLD-11).
// --pace normal|slow (fix-rwp, Q-RWP-2): the economy / explore / diplomacy players at a human pace — the first look after
//   PACE[0] turns (±3, by --seeds), then a look every PACE[1] turns (jittered by --seeds) — so each seed is another game
//   (the scripted path players look every turn by default, and the demo world is the same game for every world seed).
// --eco key=value,… (fix-rwp, Q-FRWP-1): DEMO_ECONOMY overrides for a measurement only (arrays as a/b/c, e.g.
//   --eco cost=560/420/140); the page's own rules are untouched.
// --levers fast,escort,share,haul (econ-levers, owner Q-FRWP-1 (b)): the player-only economy levers of demoeconomy.mjs
//   LEVERS for a measurement. Default: the page's (econ-escort, owner Q-EL-1/2: PLAYER_LEVERS, escort:200); `--levers none`
//   turns every lever off.
// --small-start (small-start, owner r0ze 2026-12-10 11:15): the page's one-tile start and free +1 tiles (needs --plots;
//   web/frontier/smallstart.mjs) — the pace measurement of reports/small-start.md.
// --water on|off|farm=2,mint=1,fish=1,fishMax=3,fishReach=2 (water-rules, owner Q-TW-1 (b)): the demo-only water rules
//   (fplots.mjs WATER_RULES; the page's boot turns them on). Default here: off, so earlier reports' numbers stay comparable.
// --home first|page|lake (water-rules): where the scripted player settles — the join's first free site (default, as before),
//   the site the built page itself picks (PAGE_HOMES), or the free site with the most lake tiles within 2 (lakeHome).
// --world-seeds (fix-rwp, Q-RWP-2): the world's own seed (liveworld `seed`: the bell seeds and the AI nations' script; the map
//   is the round's and stays the same) — one game a seed; --seeds stays the scripted player's own jitter.
// --world-seeds also takes ranges: `1..40` (solo-war-p1, D-solo-mvp-1), mixed with commas (`1..5,9`).
// --war (solo-war-p1, wylls-solo-mvp-handoff.md PR 1): the war mode's world (liveworld `war`, screens/demowar.mjs DEMO_WAR) as
//   the page's ?war=1 makes it — the paths' compressed numbers, no camps, no travelers, no castle waves, the match over at
//   T75. It also turns on what the page plays: --plots, --small-start, --water on, --home page and the path map changes
//   (screens/demomapchanges-world.mjs), unless named otherwise. Prints a summary of decision turns and win paths at the end.
// --war-json '{"science":{"cost":30}}' (solo-war-p1): overrides over DEMO_WAR for a tuning measurement (the page's untouched).
// --world page (demo-design-batch; goal-tune.mjs plays it by default): the page's own world — the bandit camps and the
// travelers on, as boot.mjs makes it —, where the human-paced players march their first host on the nearest camp they
// outnumber, as the guide's march step points them, and then the castles. 'bare' (the default here, what the tests and
// the earlier reports played): the world without camps and travelers.
// 'normal' and 'slow' are human-paced players (demo-goal-polish-1): they start late (picking a nation, reading the guide),
// look at the game only every few turns (jittered by --seeds), do at most 3 orders a look and attack the NEAREST castle
// they outnumber (not the best one). The game length is tuned on 'normal' (target 15–20 min = 75–100 turns at 12 s).
// 'thin' and 'careful' (demo-dgp1-waves, Q-DGP-1) play at the 'normal' pace but keep 150 troops on a castle they took,
// or twice the card's "next wave ≈ N" (the late AI waves are tuned so that no game of the three is left without a result).
import { parseArgs } from 'node:util';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { splitPrize } from '../screens/demopot.mjs';
import { TILE_OFFSETS, tileHex, hexDistance, ringProvinces, wedgeOf } from '../../permutation-server/web/frontier/fgeo.mjs';
import { villageFish, WATER_RULES } from '../../permutation-server/web/frontier/fplots.mjs';

const { values: opt } = parseArgs({ strict: false, args: import.meta.url === `file://${process.argv[1]}` ? process.argv.slice(2) : [], options: {
  games: { type: 'string', default: '6' }, strategy: { type: 'string', default: 'all' }, nation: { type: 'string', default: 'all' },
  turns: { type: 'string', default: '220' }, seeds: { type: 'string', default: '' }, log: { type: 'boolean', default: false }, set: { type: 'string', default: '' }, json: { type: 'string' },
  world: { type: 'string', default: 'bare' }, paths: { type: 'string', default: '' }, pace: { type: 'string', default: '' }, eco: { type: 'string', default: '' }, levers: { type: 'string', default: '' }, plots: { type: 'boolean', default: false }, 'small-start': { type: 'boolean', default: false }, 'world-seeds': { type: 'string', default: '' }, water: { type: 'string', default: '' }, home: { type: 'string', default: 'first' },
  war: { type: 'boolean', default: false }, living: { type: 'boolean', default: false }, 'war-json': { type: 'string', default: '' }, 'map-changes': { type: 'string', default: '' },
} });
const over = Object.fromEntries(opt.set.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, Number(v)]; }));
const TURN_SECS = 12;
/** (solo-war-p1) `--home` named on the command line (else --war plays the page's own home sites). */
const HOME_GIVEN = process.argv.some(a => a === '--home' || a.startsWith('--home='));
/** (solo-war-p1) `--war`: the war option (true, or --war-json's object); false without it. */
const WAR_OPT = opt.war ? (opt['war-json'] ? JSON.parse(opt['war-json']) : true) : false;
/** (solo-war-p1) `1..40`, `1,2,3`, `1..5,9` → the list of numbers; [] when empty. */
export function seedList(text) {
  return String(text ?? '').split(',').filter(Boolean).flatMap(x => { const m = /^(\d+)\.\.(\d+)$/.exec(x.trim()); if (!m) return [Number(x)]; const a = Number(m[1]), b = Number(m[2]); return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i); });
}
/** (solo-war-p1) The path map changes (the page's pmc-enable): on with --war unless `--map-changes off`; `--map-changes on` without --war. */
// (solo-war-p2: --war attaches the war's pacts as the page does — screens/pactworld.mjs; --pacts off: none)
const PACTS = opt.war && opt.pacts !== 'off' ? (await import('../screens/pactworld.mjs')).attachPacts : null;
let BOT_DEPART = 74;
const MAP_CHANGES = opt['map-changes'] === 'on' || (opt.war && opt['map-changes'] !== 'off') ? { attach: (await import('../screens/demomapchanges-world.mjs')).attachMapChanges } : false;
/** (water-rules) `--water on` (the walletless demo's water rules, fplots.mjs WATER_RULES), `--water farm=3,mint=0,…` (numbers for a measurement), else off. */
function waterOpt() {
  const w = String(opt.water ?? '');
  if (!w) return opt.war;   // (solo-war-p1: --war plays the page's water rules unless --water off)
  if (w === 'off') return false;
  if (w === 'on') return true;
  return Object.fromEntries(w.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, Number(v)]; }));
}
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
/** (solo-war-p4) `--living`: the living world's stages (demo/src/warvisuals.mjs) counted over every record of every game. */
const LIVING = opt.living ? await import('./src/warvisuals.mjs') : null;

/**
 * (water-rules, --home page) Where the built demo page puts each nation's first village when the player presses Start (it
 * places the village itself; measured in the browser 2026-12-09, build of grok/water-rules — evidence/water-rules/probe-n*.png).
 * The join's own first free site (`--home first`) is another site, so a measurement of what a page player meets uses these.
 */
export const PAGE_HOMES = Object.freeze([{ p: 1, q: 1, site: 6 }, { p: -1, q: 2, site: 3 }, { p: -2, q: 2, site: 11 }, { p: -1, q: -1, site: 9 }, { p: 0, q: -2, site: 8 }, { p: 2, q: -2, site: 10 }].map(Object.freeze));
/**
 * (water-rules, --home lake) The free home site of `nation` (ring 2, its wedge, no camp) with the most lake tiles within
 * WATER_RULES.fishReach — the first such in the join's own order on a tie. A measurement only: a player who reads the
 * water rules and settles by a lake (the page's picker lets a player choose any free site).
 */
export function lakeHome(live, nation) {
  let best = null;
  for (const { p, q } of ringProvinces(2).filter(x => wedgeOf(x.p, x.q) === nation)) {
    const pv = live.province(p, q);
    const terrainAt = (pp, qq, tile) => (live.province(pp, qq)?.terrain?.[tile] ?? null);
    for (let site = 0; site < pv.siteCount; site++) {
      if (pv.siteMirror[site].state !== 0 || (pv.camp.state === 1 && pv.sites[site] === pv.camp.tile)) continue;
      const f = villageFish({ p, q, tile: pv.sites[site] }, terrainAt, WATER_RULES);
      if (!best || f.lakes > best.lakes) best = { p, q, site, lakes: f.lakes };
    }
  }
  return best ? { p: best.p, q: best.q, site: best.site } : null;
}
/** The human-paced players' timing: [first look (turns after the village), [min, max] turns between two looks]. */
export const PACE = { normal: [12, [3, 6]], slow: [18, [5, 8]], thin: [12, [3, 6]], careful: [12, [3, 6]] };
/** The troops a human-paced player keeps on each castle it took, from the card's next wave (default: × 1.25). */
const GUARD = { thin: () => 150, careful: w => Math.max(150, Math.round(w * 2)) };

export async function game({ nation, strategy, turns, set = over, seed = 1, world = opt.world ?? 'bare', camp = 'guide', onLook = null, onEnd = null, science = false, economy = false, ecoOpts = null, exploration = false, expOpts = null, diplomacy = false, dipOpts = null, after = 0, plots = false, worldSeed = null, pathPace = null, water = waterOpt(), home = opt.war && !HOME_GIVEN ? 'page' : (opt.home ?? 'first'), smallStart = !!opt['small-start'] || opt.war, war = WAR_OPT, mapChanges = MAP_CHANGES, pacts = PACTS }) {
  let real = 1_000_000;
  const page = world !== 'bare';
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN_SECS, delay: 3, landMs: 400, wall: () => real, goal: Object.keys(set).length ? set : true, ...(page ? { camps: true, travelers: true } : {}), ...(plots ? { plots: true } : {}), ...(Number.isInteger(worldSeed) ? { seed: worldSeed } : {}), ...(science ? { science } : {}), ...(economy ? { economy } : {}), ...(exploration ? { exploration } : {}), ...(diplomacy ? { diplomacy } : {}), ...(water ? { water } : {}), ...(smallStart ? { smallStart: true } : {}), ...(war ? { war, ...(pacts ? { pacts } : {}) } : {}), ...(mapChanges ? { mapChanges } : {}) });
  live.seen();
  // (solo-war-p2: the scripted player marches when the world's departure cost allows — the war's 54, else 74)
  BOT_DEPART = live.goal?.()?.war?.rules?.departStamina ?? 74;
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.testPlay.join(nation, home === 'lake' ? lakeHome(live, nation) : home === 'page' ? PAGE_HOMES[nation] : null);
  if (!j?.ok) throw new Error(`join: ${JSON.stringify(j)}`);
  const start = live.summary(), T0 = start.turn, t0 = real;
  const events = [];
  let lastHolders = null, orders = 0, refused = {};
  const pst = { ecoOpts, expOpts, dipOpts, quota: 38, used: 0, day1: 144, built: new Set(), dest: new Map(), far: new Set(), t0: T0, rnd: rng(seed * 7919 + nation * 104729 + 17), next: null, camp: page && camp !== 'skip' ? 'todo' : 'none', campLog: [] };
  const me = () => live.summary().me;
  const ord = (name, d, pv) => { const r = live.order(name, d, pv); if (r.ok) orders++; else refused[`${name}:${r.code}`] = (refused[`${name}:${r.code}`] ?? 0) + 1; return r; };
  for (let k = 0; k < turns; k++) {
    step(TURN_SECS * 1000 * 0.5);           // mid-turn: after the turn's resolve and the neighbours' orders
    const s = live.summary(), g = s.goal, b = s.turn;
    const holders = g.castles.map(c => c.holder);
    if (lastHolders) g.castles.forEach((c, i) => { if (holders[i] !== lastHolders[i]) events.push({ turn: b - T0, castle: NAMES[c.nation], from: lastHolders[i] === null ? '-' : NAMES[lastHolders[i]], to: c.holder === null ? '-' : NAMES[c.holder] }); });
    lastHolders = holders;
    // (test-gaps-31: `after` turns more of the same play past the result — the page's "Keep looking" — onLook still told)
    if (g.result && (after <= 0 || b - g.result.bell >= after)) {
      onEnd?.(live, s);   // (solo-war-p4: the last record, with its result — the living world's 'victory' stage)
      return { ...(pst.eco ? { eco: { ...pst.eco, shares: g.economy.sites.map(x => x.share) } } : {}), ...(g.diplomacy ? { dip: { ...(pst.dip ?? {}), favour: g.diplomacy.favour, sessions: (live.diplomacyLog?.() ?? []).filter(x => x.kind === 'session'), log: live.diplomacyLog?.() ?? [] } } : {}), ...(g.exploration ? { exp: { ...(pst.exp ?? {}), holder: g.exploration.holder, held: g.exploration.held, log: live.explorationLog?.() ?? [] } } : {}), ...(live.persona ? { personaStats: personaStats(live, g) } : {}), nation: NAMES[nation], strategy, seed, ...(water ? { fish: g.water?.own?.food ?? null } : {}), result: g.result.state, by: g.result.nations.map(n => NAMES[n]).join('+'), ...(g.result.timeout ? { rank: g.result.rank, ranks: g.result.ranks } : {}), pathWins: (g.result.paths ?? []).map(p => ({ path: p.path, nations: p.nations.map(n => NAMES[n]) })), posted: g.posted, paths: (g.result.paths ?? []).map(p => p.path).join('+'), turns: g.result.bell - g.posted, realMin: ((g.result.bell - g.posted) * TURN_SECS / 60).toFixed(1), orders, refused, events, waves: live.goalLog().filter(x => x.kind === 'wave'), camp: pst.campLog, firstCastle: firstCastle(events, NAMES[nation]) };
    }
    onLook?.(live, s);   // (fix-loop35: a test's look at the world every turn, before the player's orders)
    // (fix-rwp, --pace: a path player's look at a human pace; the castle players keep their own PACE)
    const pp = pathPace && ['economy', 'explore', 'diplomacy'].includes(strategy) ? PACE[pathPace] : null;
    if (pp) {
      if (pst.next === null) pst.next = T0 + pp[0] + Math.floor(pst.rnd() * 7) - 3;
      if (b < pst.next) { step(TURN_SECS * 1000 * 0.5); continue; }
      pst.next = b + pp[1][0] + Math.floor(pst.rnd() * (pp[1][1] - pp[1][0] + 1));
    }
    if (strategy === 'economy') await economyPlay(live, s, ord, pst); else if (strategy === 'diplomacy') await diplomacyPlay(live, s, ord, pst); else if (strategy === 'explore') explorePlay(live, s, ord, pst); else play(live, s, ord, strategy, pst);
    step(TURN_SECS * 1000 * 0.5);
  }
  const g = live.goal();
  return { nation: NAMES[nation], strategy, seed, result: 'none', turns, camp: pst.campLog, firstCastle: firstCastle(events, NAMES[nation]), realMin: (turns * TURN_SECS / 60).toFixed(1), orders, refused, events, progress: g.progress.map(x => `${NAMES[x.nation]}:${x.captured}/${x.capturedLong}`).join(' '), waves: live.goalLog().filter(x => x.kind === 'wave') };
}

/**
 * The scripted player (what a first-time player can do from the page): a farm, an ore mine and a gold mine first, then
 * train what the stores pay for, form hosts, march on the rival castle whose standing defenders it outnumbers (nearest
 * first), keep a host on what it took and send reinforcements when one is attacked. It spends at most the relay's
 * quota (38 orders, +40 at the game day's turn).
 */
/**
 * (item ㉑ economy) The scripted great-work player: a Woodcutter, a Quarry, a second of each; 200 Spearmen mustered at home
 * as the caravans' escort; then a caravan from the goal card whenever it can load `minLoad` (or what the work still lacks)
 * and its road is clear. A rival host standing on the road (the card's "blocked") is attacked by the home host when it is
 * the stronger, else the caravans wait. `st.eco`: what it did.
 */
export async function economyPlay(live, s, ord, st, { builds = [1, 2, 1, 2], guard = 200, minLoad = 120 } = st.ecoOpts ?? {}) {
  const m = s.me, e = s.goal?.economy, b = s.turn;
  if (!m || !e) return;
  st.eco ??= { built: 0, sent: 0, refused: {}, cleared: 0, guard: false };
  const x = st.eco;
  if (x.built < builds.length && ord('Build', { item: builds[x.built] }, { p: m.village[0], q: m.village[1] }).ok) x.built++;
  if (x.built >= 2 && !x.guard && guard > 0) {
    if (m.reserve[0] < guard) ord('Train', { unit: 0, n: guard }, null);
    else if (ord('Muster', { unit: 0, troops: m.reserve[0], tile: m.tile }, { p: m.village[0], q: m.village[1] }).ok) x.guard = true;
  }
  if (x.built < builds.length) return;
  const road = e.roads.find(r => r.own);
  if (road?.blocked.length && guard <= 0) return;   // (a press-only player: it waits)
  if (road?.blocked.length) {
    const foe = [...road.blocked].sort((p, q) => q.troops - p.troops)[0];
    const h = m.hosts.filter(y => y.state === 1 && y.troops >= 100 && !m.marches.some(z => z.host === y.id) && y.readyBell <= b).sort((p, q) => q.troops - p.troops)[0];
    if (h && h.troops > foe.troops * 1.2) { if (live.testPlay.march(h.id, { p: foe.p, q: foe.q, tile: foe.tile }).ok) x.cleared++; return; }
    // (too weak: train and muster a host twice the blocker's size, then attack it)
    const want = Math.max(guard, Math.ceil((foe.troops * 2) / 100) * 100);
    if (m.reserve[0] < want) ord('Train', { unit: 0, n: want - m.reserve[0] }, null);
    else ord('Muster', { unit: 0, troops: m.reserve[0], tile: m.tile }, { p: m.village[0], q: m.village[1] });
    return;
  }
  const left = e.lack.reduce((a, k) => a + k, 0), load = Math.min(e.rules.capacity, e.village.reduce((a, k, i) => a + Math.min(k, e.lack[i]), 0));
  if (e.onRoad < e.rules.maxOnRoad && load > 0 && (load >= minLoad || load >= left)) {
    const r = (await live.relay('POST', '/gw/f/sample/caravan', {})).body;
    if (r.ok) x.sent++; else x.refused[r.code] = (x.refused[r.code] ?? 0) + 1;
  }
}

/**
 * (item ㉑ exploration) The scripted explorer: a farm, an ore mine, a farm; trains what the stores pay for; the strongest
 * ready host of at least `go` troops (default: the marker's least + 50, at least 300) walks the card's staging tiles to the unexplored marker and stays; every other
 * ready host of `reinforce`+ follows it there (holding against the contests). `st.exp`: what it did.
 */
export function explorePlay(live, s, ord, st, { go = null, reinforce = 150, home = 0 } = st.expOpts ?? {}) {
  const m = s.me, x = s.goal?.exploration, b = s.turn;
  if (!m || !x?.marker) return;
  go ??= Math.max(300, x.rules.minTroops + 50);
  st.exp ??= { built: 0, sent: 0, legs: 0, refused: {} };
  const e = st.exp;
  for (const item of [0, 3, 0].slice(e.built)) { if (ord('Build', { item }, { p: m.village[0], q: m.village[1] }).ok) e.built++; else break; }
  for (const n of [1000, 800, 600, 400, 300, 200]) if (ord('Train', { unit: 0, n }, null).ok) break;
  const reserve = live.summary().me.reserve[0];
  if (reserve >= 200) ord('Muster', { unit: 0, troops: Math.min(reserve, 30_000), tile: m.tile }, { p: m.village[0], q: m.village[1] });
  const mk = x.marker, onMarker = h => h.province[0] === mk.p && h.province[1] === mk.q && h.tile === mk.tile;
  const ready = live.summary().me.hosts.filter(h => h.state === 1 && h.unit === 0 && h.stamina >= BOT_DEPART && h.readyBell <= b && !m.marches.some(z => z.host === h.id) && !onMarker(h))
    .sort((a, c) => c.troops - a.troops);
  const atHome = h => h.province[0] === m.village[0] && h.province[1] === m.village[1];
  let homeLeft = ready.filter(atHome).reduce((a, h) => a + h.troops, 0);
  // (the first expedition: every ready host at home together, once they make `go`; then each of `reinforce`+ follows)
  const first = !e.sent && homeLeft >= go;
  for (const h of ready) {
    if (!(first && atHome(h)) && h.troops < (e.sent ? reinforce : go)) continue;
    if (atHome(h) && homeLeft - h.troops < home) continue;
    const from = tileHex(h.province[0], h.province[1], h.tile);
    // the next staging tile: the first of the card's legs farther along than where the host stands
    const legs = x.legs ?? [], dist = l => { const t = tileHex(l.p, l.q, l.tile); return hexDistance(t.q, t.r, from.q, from.r); };
    const leg = atHome(h) ? legs[0] : legs.find(l => dist(l) > 0 && dist(l) <= 30 && (l.last || dist(l) > 4)) ?? legs.at(-1);
    if (!leg) continue;
    const r = live.testPlay.march(h.id, { p: leg.p, q: leg.q, tile: leg.tile });
    if (r.ok) { if (atHome(h)) { e.sent++; if (!first) homeLeft -= h.troops; } e.legs++; } else e.refused[r.code] = (e.refused[r.code] ?? 0) + 1;
  }
}

/**
 * (item ㉑ diplomacy) The scripted diplomat: a Woodcutter, a Quarry and a second Farm; trains and musters what the stores
 * pay for at home (no march: it raids nobody, so no nation dislikes it); sends aid to the open requests (the nations that
 * like it least first, then the nearest) while it has the material and a road slot (`keep`: what it keeps of each);
 * mediates every war the card lists; votes for the nation with the fewest votes (never a threat); buys votes for itself
 * when it leans to ≥ 3 votes, else counters a rival that does. `st.dip`: what it did.
 */
export async function diplomacyPlay(live, s, ord, st, { builds = [1, 2, 0, 1], keep = 0, train = true } = st.dipOpts ?? {}) {
  const m = s.me, d = s.goal?.diplomacy, b = s.turn, me = s.goal?.player;
  if (!m || !d || d.start === null) return;
  st.dip ??= { built: 0, aid: 0, units: 0, mediated: 0, refused: {}, pledges: 0 };
  const x = st.dip;
  if (x.built < builds.length && ord('Build', { item: builds[x.built] }, { p: m.village[0], q: m.village[1] }).ok) x.built++;
  if (train) {
    for (const n of [600, 400, 300, 200]) if (ord('Train', { unit: 0, n }, null).ok) break;
    const reserve = live.summary().me.reserve[0];
    if (reserve >= 200) ord('Muster', { unit: 0, troops: reserve, tile: m.tile }, { p: m.village[0], q: m.village[1] });
  }
  const no = c => { x.refused[c] = (x.refused[c] ?? 0) + 1; };
  for (const w of d.wars) {
    if (w.a === me || w.b === me) continue;
    const r = (await live.relay('POST', '/gw/f/sample/mediate', { a: w.a, b: w.b })).body;
    if (r.ok) x.mediated++; else no(`mediate:${r.code}`);
  }
  const stores = () => live.summary().me.stores;
  const reqs = [...d.requests].filter(r => r.lack > 0 && r.turns !== null).sort((a, c) => (d.opinions[a.nation] ?? 0) - (d.opinions[c.nation] ?? 0) || a.turns - c.turns || a.id - c.id);
  let onRoad = d.caravans.filter(c => c.from === me).length;
  for (const r of reqs) {
    if (onRoad >= d.rules.maxOnRoad) break;
    const have = stores()[[0, 1, 2][r.mat]] - keep;
    if (have < Math.min(r.lack, 30)) continue;
    const a = (await live.relay('POST', '/gw/f/sample/aid', { request: r.id })).body;
    if (a.ok) { x.aid++; x.units += a.units; onRoad++; } else no(`aid:${a.code}`);
  }
  // the council: the leanings now (the AI nations' votes if it met now)
  const lean = Object.entries(d.leaning).filter(([v]) => Number(v) !== me).map(([, c]) => c);
  const count = n => lean.filter(c => c === n).length;
  const others = [0, 1, 2, 3, 4, 5].filter(n => n !== me);
  const vote = [...others].sort((a, c) => count(a) - count(c) || a - c)[0];
  const can = Math.min(d.rules.maxSpend, Math.floor(d.favour[me] / d.rules.favourPerVote));
  const threat = others.filter(n => count(n) >= d.rules.needVotes || d.streak?.nation === n).sort((a, c) => count(c) - count(a))[0];
  const want = count(me) >= d.rules.needVotes - 1 ? { buy: can, counter: {} } : threat !== undefined && can ? { buy: 0, counter: { [threat]: can } } : { buy: 0, counter: {} };
  const p = d.pledge ?? {};
  if (p.vote !== vote || p.buy !== want.buy || JSON.stringify(p.counter ?? {}) !== JSON.stringify(want.counter)) {
    const r = (await live.relay('POST', '/gw/f/sample/council', { vote, ...want })).body;
    if (r.ok) x.pledges++; else no(`council:${r.code}`);
  }
}

/** The turn the player first took a castle of another nation (from the castles' changes), or null. */
const firstCastle = (events, me) => events.find(e => e.to === me && e.castle !== me)?.turn ?? null;

/** A small deterministic generator (mulberry32) for the human-paced players' jitter. */
function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function play(live, s, ord, strategy, st) {
  const m = s.me, g = s.goal, b = s.turn;
  if (!m) return;
  const quota = () => st.quota + (b >= st.day1 ? 40 : 0) - st.used;
  let looks = Infinity;
  const pace = PACE[strategy];
  if (pace) {
    // a human-paced look: the first after `pace[0]` turns (±3), then every pace[1] turns; at most 3 orders a look
    if (st.next === null) st.next = st.t0 + pace[0] + Math.floor(st.rnd() * 7) - 3;
    if (b < st.next) return;
    st.next = b + pace[1][0] + Math.floor(st.rnd() * (pace[1][1] - pace[1][0] + 1));
    looks = 3;
  }
  const go = (name, d, pv) => { if (quota() < 1 || looks < 1) return { ok: false, code: 'Quota' }; const r = ord(name, d, pv); if (r.ok) { st.used++; looks--; } return r; };
  if (strategy === 'idle') return;
  // 'human': a first-time player — starts 6 turns late (reading the page) and acts every third turn
  if (strategy === 'human' && (b - st.t0 < 6 || (b - st.t0) % 3 !== 0)) return;
  for (const [i, item] of [0, 3, 0].entries()) if (!st.built.has(i) && go('Build', { item }, { p: m.village[0], q: m.village[1] }).ok) st.built.add(i);
  // train: the most Spearmen the stores pay for (a hundred at a time), when at least 200 are affordable
  for (const n of [1000, 800, 600, 400, 300, 200]) if (go('Train', { unit: 0, n }, null).ok) break;
  const reserve = live.summary().me.reserve[0];
  if (reserve >= 200) go('Muster', { unit: 0, troops: Math.min(reserve, 30_000), tile: m.tile }, { p: m.village[0], q: m.village[1] });
  if (process.env.DEBUG && b % 3 === 0) console.log(`    t${b} res ${JSON.stringify(live.summary().me.stores.slice(0,6))} reserve ${live.summary().me.reserve[0]} hosts ${JSON.stringify(live.summary().me.hosts.map(h => [h.troops, h.province.join(','), h.tile, h.stamina, h.state, h.readyBell]))}`);
  if (strategy === 'turtle') return;
  const mine = g.player, home = tileHex(m.village[0], m.village[1], m.tile);
  const standing = c => live.province(c.p, c.q).entries.filter(e => e.state === 1 && e.tile === c.tile);
  const foes = c => standing(c).filter(e => e.faction !== mine).reduce((a, e) => a + Math.floor(e.troops / 1000), 0);
  const ours = c => standing(c).filter(e => e.faction === mine).reduce((a, e) => a + Math.floor(e.troops / 1000), 0);
  const onCastle = h => g.castles.find(c => c.p === h.province[0] && c.q === h.province[1] && c.tile === h.tile);
  const ready = m.hosts.filter(h => h.state === 1 && h.unit === 0 && h.stamina >= BOT_DEPART && h.readyBell <= b && !m.marches.some(x => x.host === h.id) && h.troops >= 100 && !onCastle(h))
    .sort((a, b2) => b2.troops - a.troops);
  const d = c => { const h = tileHex(c.p, c.q, c.tile); return hexDistance(h.q, h.r, home.q, home.r); };
  const coming = c => m.marches.filter(x => st.dest.get(x.host) === `${c.p},${c.q},${c.tile}`).length;
  // defend: a castle of ours with fewer than 150 of ours standing and nothing on its way; then attack what we outnumber
  // (a human-paced player reads the card's "next wave: about N troops a host" and keeps that much and a quarter more on
  //  each castle it took)
  const guard = GUARD[strategy] ? GUARD[strategy](g.waveTroops ?? 0) : pace ? Math.max(150, Math.round((g.waveTroops ?? 0) * 1.25)) : 150;
  const defend = g.castles.filter(c => c.holder === mine && c.nation !== mine && ours(c) < guard && !coming(c));
  const attack = g.castles.filter(c => c.nation !== mine && c.holder !== mine && !coming(c) && !st.far.has(`${c.p},${c.q}`)).sort((a, c) => d(a) - d(c));
  const send = (h, c) => {
    if (quota() < 1 || looks < 1) return false;
    const r = live.testPlay.march(h.id, { p: c.p, q: c.q, tile: c.tile });
    if (r.ok) { st.used++; looks--; st.dest.set(h.id, `${c.p},${c.q},${c.tile}`); } else if (r.code === 'Path') st.far.add(`${c.p},${c.q}`);
    if (process.env.DEBUG) console.log(`      t${b} march ${h.troops} → ${c.p},${c.q}/${c.tile} (foes ${foes(c)}): ${r.ok ? `arrive ${r.arrive}` : r.code}`);
    return r.ok;
  };
  const pool = [...ready];
  for (const c of defend) {
    if (!pace) { const h = pool.shift(); if (!h) break; send(h, c); continue; }
    let sent = ours(c);
    while (sent < guard && pool.length) { const h = pool.shift(); if (send(h, c)) sent += h.troops; }
  }
  // the guide's first march (the page's world, human-paced players): the nearest camp the ready hosts outnumber as they
  // do a castle; until it is tried no castle is attacked (the guide's march step comes before its castle step)
  if (pace && st.camp === 'todo') {
    const camps = (live.camps?.()?.camps ?? []).filter(c => c.up).sort((a, c) => d(a) - d(c));
    const total = pool.reduce((a, h) => a + h.troops, 0);
    for (const c of camps) {
      if (st.far.has(`${c.p},${c.q}`)) continue;
      if (total < c.troops * 1.15 + 20) break;   // (the nearest camp only: wait until it can be beaten)
      let sent = 0;
      while (sent < c.troops * 1.15 + 20 && pool.length) { const h = pool.shift(); if (send(h, c)) sent += h.troops; }
      if (sent > 0) { st.camp = 'done'; st.campLog.push({ turn: b - st.t0, troops: sent, camp: c.troops }); }
      break;
    }
    // (a player whose nearest camp is out of reach goes on to the castles)
    if (st.camp === 'todo' && b - st.t0 > 40) st.camp = 'skipped';
    if (st.camp === 'todo') return;
  }
  // attack: the nearest rival castle the ready hosts together outnumber (1.3 × its standing defenders + 50), all at once
  for (const c of attack) {
    const want = pace ? foes(c) * 1.15 + 20 : foes(c) * 1.3 + 50, total = pool.reduce((a, h) => a + h.troops, 0);
    if (total < want) continue;
    let sent = 0;
    while (sent < want && pool.length) { const h = pool.shift(); if (send(h, c)) sent += h.troops; }
    break;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();

async function main() {
  const strategies = opt.strategy === 'all' ? ['active', 'idle'] : opt.strategy.split(',');
  const nations = opt.nation === 'all' ? [0, 1, 2, 3, 4, 5] : opt.nation.split(',').map(Number);
  // (solo-war-p1: with --war and no --seeds, the scripted player's jitter is the world seed's — each world seed another match)
  const seeds = opt.seeds ? opt.seeds.split(',').map(Number) : [opt.war ? 'world' : 1];
  const wseeds = opt['world-seeds'] ? seedList(opt['world-seeds']) : [null];
  const P = opt.paths === 'all' ? ['science', 'economy', 'exploration', 'diplomacy'] : opt.paths.split(',').filter(Boolean);
  const paths = Object.fromEntries(P.map(k => [k, true]));
  const ecoSet = Object.fromEntries(opt.eco.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, v.includes('/') ? v.split('/').map(Number) : Number(v)]; }));
  if (opt.levers) ecoSet.levers = opt.levers.split(',').filter(Boolean);
  if (Object.keys(ecoSet).length) paths.economy = ecoSet;
  const out = [];
  let n = 0;
  for (const strategy of strategies) for (const worldSeed of wseeds) for (const seed0 of seeds) for (const nation of nations.slice(0, Number(opt.games))) {
    const seed = seed0 === 'world' ? (worldSeed ?? 1) : seed0;
    n++;
    const t = Date.now();
    // (solo-war-p4 --living: the living world's stages of every record — demo/src/warvisuals.mjs livingStages)
    const lv = LIVING ? { st: null, max: {}, first: {} } : null;
    const look = lv ? (_live, s) => { lv.st = LIVING.livingStages(s.goal, lv.st); if (!lv.st) return; for (const axis of lv.st.axes) lv.st.stage[axis].forEach((x, n) => { const k = `${axis}:${x}`; if (!lv.first[k]) lv.first[k] = { nation: n, T: s.goal.turn - s.goal.posted }; }); } : null;
    const r = await game({ nation, strategy, turns: Number(opt.turns), seed, plots: opt.plots || opt.war, worldSeed, pathPace: opt.pace || null, ...paths, ...(lv ? { onLook: look, onEnd: look } : {}) });
    if (lv) r.living = lv.first;
    if (worldSeed !== null) r.worldSeed = worldSeed;
    out.push(r);
    const waves = r.waves.filter(w => w.ok);
    console.log(`${r.strategy.padEnd(6)} s${seed}${worldSeed !== null ? ` w${worldSeed}` : ''} ${r.nation.padEnd(8)} → ${r.result.padEnd(4)} ${r.by ? `(${r.by}${r.paths ? ` ${r.paths}` : ''}) ` : ''}after ${r.turns} turns = ${r.realMin} min; player orders ${r.orders}; castle changes ${r.events.length}; AI wave marches ${waves.length} (raids on player ${waves.filter(w => w.target === 'raid').length}); ${r.progress ?? ''} [${((Date.now() - t) / 1000).toFixed(0)} s]`);
    if (opt.log) { for (const e of r.events) console.log(`    t+${e.turn}: ${e.castle}'s castle ${e.from} → ${e.to}`); console.log(`    refused ${JSON.stringify(r.refused)}`); }
  }
  if (opt.war) console.log(warSummary(out));
  if (opt.war) console.log(personaSummary(out));
  if (opt.war) console.log(shareSummary(out));
  if (LIVING) console.log(livingSummary(out));
  if (opt.json) (await import('node:fs')).writeFileSync(opt.json, JSON.stringify(out, null, 1));
}

/**
 * (solo-war-p3) A finished war match's persona facts: each nation's persona (null: the player), the betrayals (who, whom,
 * T), the exile vote, how many set phrases were said, the pacts made, the winners' nations. Read after the result (the
 * personas are hidden until then).
 */
export function personaStats(live, g) {
  const log = live.pactLog?.() ?? [], T = b => b - g.posted;
  const ex = log.find(x => x.kind === 'exile-vote');
  return { personas: [0, 1, 2, 3, 4, 5].map(n => live.persona(n)),
    betrayals: log.filter(x => x.kind === 'betray').map(x => ({ a: x.a, b: x.b, T: T(x.bell), mark: x.mark })),
    exile: ex ? { T: T(ex.bell), exiled: ex.b, counts: ex.counts } : null,
    says: log.filter(x => x.kind === 'say').length, pacts: log.filter(x => x.kind === 'pact' || x.kind === 'truce').length,
    joints: log.filter(x => x.kind === 'joint-came' || x.kind === 'joint-missed').map(x => x.kind),
    winners: g.result.nations, shared: g.result.nations.length > 1, T: T(g.result.bell), timeout: !!g.result.timeout,
    share: shareStats(log, g), weigh: (live.war?.personas?.()?.weigh ?? []).map(x => ({ ...x })) };
}

/**
 * (Pot PR 2) A finished war match's shares and alliance fulfilment: the alliance offers by share (offered / accepted), the
 * alliances' ends (betrayed / ran out / last bell / standing at the result), the world's own tally (g.pact.fulfil) and an
 * independent recount from the full log (`check`: the two agree, and fulfilled + broke = formed for every nation), the
 * seats' simulated past (g.pact.rep) and the prize's share promises paid (g.prize.shares, moved units).
 */
export function shareStats(log, g) {
  const offers = log.filter(x => x.kind === 'offer' && x.what === 'ally'), byId = new Map(offers.map(x => [x.offer, x]));
  const acc = log.filter(x => x.kind === 'accept' && x.what === 'ally').map(x => byId.get(x.offer)).filter(Boolean);
  const per = pct => ({ offered: offers.filter(x => x.share === pct).length, accepted: acc.filter(x => x.share === pct).length, noShare: offers.filter(x => ![20, 35, 50].includes(x.share)).length });
  // the recount: formed at 'pact'; each end once
  const formed = new Array(6).fill(0), kept = new Array(6).fill(0), broke = new Array(6).fill(0), open = new Map(), ends = { betray: 0, expire: 0, lastBell: 0, standing: 0 };
  for (const x of log) {
    if (x.kind === 'pact') { open.set(x.pact, [x.a, x.b]); formed[x.a]++; formed[x.b]++; }
    else if (x.kind === 'betray' && x.what === 'ally' && open.has(x.pact)) { const [a, b] = open.get(x.pact); open.delete(x.pact); broke[x.a]++; kept[x.a === a ? b : a]++; ends.betray++; }
    else if (x.kind === 'expire' && x.what === 'ally' && open.has(x.pact)) { for (const n of open.get(x.pact)) kept[n]++; open.delete(x.pact); ends.expire++; }
    else if (x.kind === 'last-bell') for (const e of x.ended ?? []) if (e.what === 'ally' && open.has(e.pact)) { for (const n of open.get(e.pact)) kept[n]++; open.delete(e.pact); ends.lastBell++; }
  }
  for (const pair of open.values()) { for (const n of pair) kept[n]++; ends.standing++; }
  const f = g.pact?.fulfil ?? [];
  const check = f.length === 6 && f.every((r, n) => r.formed === formed[n] && r.fulfilled === kept[n] && r.broke === broke[n] && r.fulfilled + r.broke === r.formed);
  // (Pot PR 3: every alliance offer — from, to, share, accepted — and every betrayal's share, for the per-persona tables)
  const accIds = new Set(log.filter(x => x.kind === 'accept' && x.what === 'ally').map(x => x.offer));
  const list = offers.map(x => [x.a, x.b, x.share, accIds.has(x.offer) ? 1 : 0]), broken = log.filter(x => x.kind === 'betray' && x.what === 'ally').map(x => [x.a, x.share ?? null]);
  return { by: { 20: per(20), 35: per(35), 50: per(50) }, noShare: per(20).noShare, ends, fulfil: f.map(r => ({ ...r })), check, list, broken,
    rep: g.pact?.rep ?? null, paidShares: g.prize?.shares ?? [], moved: (g.prize?.shares ?? []).length ? (s => g.prize.paid.map((x, n) => x - s[n]))(splitPrize(g.prize.total, g.prize.winners, g.prize.seats)) : null };
}

/**
 * (Pot PR 2) The shares and fulfilment over the war matches: offers / acceptance by share, how alliances ended, the tally's
 * recount check, each persona's fulfilment this match vs its simulated past, and the matches whose prize moved a share.
 */
export function shareSummary(out) {
  const rows = out.filter(r => r.personaStats?.share), n = rows.length;
  if (!n) return '';
  const S = r => r.personaStats.share, pct = (k, d) => `${(100 * k / Math.max(1, d)).toFixed(1)} %`;
  const L = [`\n## shares and fulfilment (Pot PR 2): ${n} matches`];
  L.push(`- the tally's recount from the full log agrees: ${rows.filter(r => S(r).check).length}/${n}; alliance offers without a share: ${rows.reduce((a, r) => a + S(r).noShare, 0)}`);
  L.push('\n| share | offered | accepted | acceptance |\n|---|---|---|---|');
  for (const p of [20, 35, 50]) { const o = rows.reduce((a, r) => a + S(r).by[p].offered, 0), k = rows.reduce((a, r) => a + S(r).by[p].accepted, 0); L.push(`| ${p} % | ${o} | ${k} | ${pct(k, o)} |`); }
  const e = k => rows.reduce((a, r) => a + S(r).ends[k], 0);
  L.push(`\n- alliances ended by: betrayal ${e('betray')}, running out ${e('expire')}, the last bell ${e('lastBell')}, standing at the result (match end) ${e('standing')}`);
  L.push('\n| persona | alliances formed | fulfilled | broke | this-match rate (fulfilled ÷ formed) | simulated past rate (min–max) | simulated matches (min–max) |\n|---|---|---|---|---|---|---|');
  for (const id of ['oathkeeper', 'mediator', 'avenger', 'expander', 'opportunist', 'backstabber', null]) {
    let fo = 0, fu = 0, br = 0; const rates = [], ms = [];
    for (const r of rows) r.personaStats.personas.forEach((p, x) => { if (p !== id) return; const t = S(r).fulfil[x]; if (t) { fo += t.formed; fu += t.fulfilled; br += t.broke; } const rp = S(r).rep?.[x]; if (rp?.rate !== null && rp?.rate !== undefined) rates.push(rp.rate); if (rp) ms.push(rp.matches); });
    const mm = a => (a.length ? `${Math.min(...a)}–${Math.max(...a)}` : '-');
    L.push(`| ${id ?? 'the player (scripted)'} | ${fo} | ${fu} | ${br} | ${fo ? pct(fu, fo) : '-'} | ${mm(rates)} | ${mm(ms)} |`);
  }
  // (Pot PR 3) the shares each persona offered, and what it accepted as the one asked; the betrayals by the share broken
  const IDS = ['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator', null];
  L.push('\n| persona | offered 20 / 35 / 50 (as proposer) | accepted 20 / 35 / 50 (as the one asked: accepted ÷ received) | betrayals of a 20 / 35 / 50 alliance |\n|---|---|---|---|');
  for (const id of IDS) {
    const off = { 20: 0, 35: 0, 50: 0 }, rec = { 20: 0, 35: 0, 50: 0 }, acc = { 20: 0, 35: 0, 50: 0 }, br = { 20: 0, 35: 0, 50: 0 };
    for (const r of rows) {
      const ps = r.personaStats.personas;
      for (const [a, b, sh, ok] of S(r).list ?? []) { if (ps[a] === id && off[sh] !== undefined) off[sh]++; if (ps[b] === id && rec[sh] !== undefined) { rec[sh]++; acc[sh] += ok; } }
      for (const [a, sh] of S(r).broken ?? []) if (ps[a] === id && br[sh] !== undefined) br[sh]++;
    }
    const to = off[20] + off[35] + off[50];
    L.push(`| ${id ?? 'the player (scripted)'} | ${[20, 35, 50].map(k => `${off[k]} (${to ? Math.round(100 * off[k] / to) : 0} %)`).join(' / ')} | ${[20, 35, 50].map(k => `${acc[k]}/${rec[k]} = ${rec[k] ? Math.round(100 * acc[k] / rec[k]) : '-'} %`).join(' / ')} | ${br[20]} / ${br[35]} / ${br[50]} |`);
  }
  // (Pot PR 3) how often the pot and the shown rate TURNED a decision (the same decision without them)
  L.push('\n| persona | alliance answers | turned by the prize share + record: to yes / to no | breaks the prize-share term caused / prevented |\n|---|---|---|---|');
  for (const id of IDS.filter(Boolean)) {
    let ans = 0, toYes = 0, toNo = 0, br = 0, kept = 0;
    for (const r of rows) for (const x of r.personaStats.weigh ?? []) {
      if (r.personaStats.personas[x.nation] !== id) continue;
      if (x.what === 'answer') { ans++; if (x.flip) { if (x.yes) toYes++; else toNo++; } } else if (x.what === 'break') { if (x.broke) br++; else kept++; }
    }
    L.push(`| ${id} | ${ans} | ${toYes} / ${toNo} | ${br} / ${kept} |`);
  }
  const standing = rows.filter(r => S(r).paidShares.length), paid = standing.filter(r => (S(r).moved ?? []).some(x => x !== 0));
  L.push(`\n- decided before the last bell (T < 60): ${rows.filter(r => r.personaStats.T < 60).length}/${n}; with alliances (shares) standing at the result: ${standing.length}/${n}; of them a WINNER's share passed part of the prize to its ally: ${paid.length}/${n}`);
  for (const r of paid.slice(0, 8)) L.push(`  - w${r.worldSeed ?? '-'} ${r.nation} T${r.personaStats.T}: winners ${r.personaStats.winners.map(x => NAMES[x]).join('+')}; promises ${S(r).paidShares.map(x => `${NAMES[x.from]}→${NAMES[x.to]} ${x.pct}%`).join(', ')}; moved ${S(r).moved.map(x => (x / 1e6).toFixed(2)).join(' / ')}`);
  return L.join('\n');
}

/**
 * (solo-war-p3) The handoff PR 3 acceptance over the war matches: betrayal in ≥ 80 % of matches; each nation's win rate
 * 10–25 %; no persona over 40 %; each path deciding ≥ 5 % of matches (judged on the human-style batch since owner Q-JL-8 b,
 * below); plus time-ups and shared wins (T65) — Q-SW1-6/7.
 * A nation's win rate = the matches it is among the winners of (a shared win counts for each) / all matches; a
 * persona's = the matches the nation it was dealt to won / the matches it was dealt in. → markdown text.
 * (judge-lines, owner Q-JL-3 D3 2026-12-15 23:34) THE NATION LINE'S DEFINITION: this run's 10–25 % (the scripted `normal`
 * player, 40 world seeds × 6 nations) AND, in a batch of a newcomer-paced player (wylls-grok-state evidence/judge-lines
 * jl-batch.mjs `newcomer` — first look T≈6, then every 3–6 turns, accepts half the offers, never betrays), every AI-held
 * seat wins ≥ 5 % of the matches it plays — a nation that can never win against an ordinary player fails the line.
 * (judge-lines-d, owner Q-JL-8 (b) 2026-12-16 10:42) THE PATH LINE'S DEFINITION: "each path decides ≥ 5 % of matches" is
 * judged on the HUMAN-STYLE batch (wylls-grok-state evidence/judge-lines jl-batch.mjs builder / scientist / explorer /
 * aggressor / betrayer / newcomer, jl-analyze.mjs row ALL-human), not here: this run's player is one fixed script, so its
 * path shares measure that script (its castle wins were its own). This run judges the nations (10–25 %), betrayal (≥ 80 %)
 * and the personas (≤ 40 %); its path table is printed for reference only, with no ✗.
 */
/**
 * (solo-war-p4, handoff PR 4 "完了条件（Living World）") How many games showed each axis at each stage (any nation, any
 * record), and the first game of each — a world seed, a nation and the match turn to look at it in the browser.
 */
export function livingSummary(out) {
  const axes = ['territory', 'science', 'economy', 'exploration', 'diplomacy'], stages = ['early', 'mid', 'near', 'check', 'victory'];
  const lines = ['living world (games with the stage at least once, of ' + out.length + '):'];
  for (const a of axes) {
    const cells = stages.map(st => { const hit = out.filter(r => r.living?.[`${a}:${st}`]); const f = hit[0]; return `${st} ${hit.length}${f ? ` (w${f.worldSeed ?? '-'} ${f.nation} → ${NAMES[f.living[`${a}:${st}`].nation]} T${f.living[`${a}:${st}`].T})` : ''}`; });
    lines.push(`  ${a.padEnd(11)} ${cells.join(' · ')}`);
  }
  return lines.join('\n');
}

export function personaSummary(out) {
  const rows = out.filter(r => r.personaStats), n = rows.length;
  if (!n) return '';
  const pct = (k, d = n) => `${(100 * k / Math.max(1, d)).toFixed(1)} %`;
  const L = [`\n## persona summary (PR 3 acceptance): ${n} matches`];
  const betr = rows.filter(r => r.personaStats.betrayals.length).length;
  L.push(`- matches with a betrayal: ${betr}/${n} = ${pct(betr)} (want ≥ 80 %)`);
  L.push(`- betrayals: ${rows.reduce((a, r) => a + r.personaStats.betrayals.length, 0)} (by T: ${(() => { const ts = rows.flatMap(r => r.personaStats.betrayals.map(x => x.T)).sort((a, b) => a - b); return ts.length ? `${ts[0]}–${ts[Math.floor(ts.length / 2)]}–${ts.at(-1)}` : '-'; })()})`);
  const ex = rows.filter(r => r.personaStats.exile), exd = ex.filter(r => r.personaStats.exile.exiled !== null);
  L.push(`- exile votes held: ${ex.length}/${n}; a nation exiled: ${exd.length} (${pct(exd.length)})`);
  L.push(`- set phrases said: ${rows.reduce((a, r) => a + r.personaStats.says, 0)}; pacts made: ${rows.reduce((a, r) => a + r.personaStats.pacts, 0)}; joint attacks judged: ${rows.reduce((a, r) => a + r.personaStats.joints.length, 0)}`);
  const ups = rows.filter(r => r.personaStats.timeout).length, shared = rows.filter(r => r.personaStats.shared && !r.personaStats.timeout), t65 = shared.filter(r => r.personaStats.T === 65).length;
  L.push(`- time-ups (Q-SW1-6): ${ups}/${n} = ${pct(ups)}; shared wins (Q-SW1-7): ${shared.length}/${n} = ${pct(shared.length)}, of them at T65: ${t65}`);
  L.push('\n| nation | win rate (want 10–25 %) | wins |\n|---|---|---|');
  for (let x = 0; x < 6; x++) { const w = rows.filter(r => r.personaStats.winners.includes(x)).length; L.push(`| ${NAMES[x]} | ${pct(w)}${w / n < 0.1 || w / n > 0.25 ? ' ✗' : ''} | ${w} |`); }
  L.push('\n| persona | dealt | won | win rate (want ≤ 40 %) | betrayals by it |\n|---|---|---|---|---|');
  for (const id of ['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator']) {
    const dealt = rows.filter(r => r.personaStats.personas.includes(id));
    const won = dealt.filter(r => r.personaStats.winners.some(w => r.personaStats.personas[w] === id)).length;
    const by = rows.reduce((a, r) => a + r.personaStats.betrayals.filter(x => r.personaStats.personas[x.a] === id).length, 0);
    L.push(`| ${id} | ${dealt.length} | ${won} | ${pct(won, dealt.length)}${won / Math.max(1, dealt.length) > 0.4 ? ' ✗' : ''} | ${by} |`);
  }
  const pw = rows.filter(r => r.personaStats.winners.includes(NAMES.indexOf(r.nation))).length;
  L.push(`\n- the scripted player (as each nation) won ${pw}/${n} = ${pct(pw)}`);
  // (judge-lines-d, owner Q-JL-8 (b)) reference only: the ≥ 5 % path line is judged on the human-style batch (see above)
  L.push('\n| path (decided matches; a time-up counts its 1st place\'s best path) | matches (reference only — the ≥ 5 % line is judged on the human-style batch, owner Q-JL-8 b) |\n|---|---|');
  for (const p of ['territory', 'science', 'economy', 'exploration', 'diplomacy']) { const k = rows.filter(r => (r.pathWins ?? []).some(x => x.path === p) || (r.ranks && String(r.paths).split('+').includes(p))).length; L.push(`| ${p} | ${k} = ${pct(k)} |`); }
  return L.join('\n');
}

/**
 * (solo-war-p1) The war measurement's summary (handoff PR 1 acceptance): matches over by T75, the decision-turn histogram
 * (5-turn bins), the win paths (a shared win counts each path), time-ups, the share decided before T45, and the player's
 * results. `out`: game() rows. → markdown text.
 */
export function warSummary(out) {
  const n = out.length, done = out.filter(r => r.result !== 'none');
  const by75 = done.filter(r => r.turns <= 75).length, early = done.filter(r => !r.ranks && r.turns < 45).length, ups = done.filter(r => r.ranks).length;
  const bins = new Map();
  for (const r of done) { const lo = Math.min(75, Math.floor(r.turns / 5) * 5); bins.set(lo, (bins.get(lo) ?? 0) + 1); }
  const paths = new Map(), pathNat = new Map();
  for (const r of done.filter(x => !x.ranks)) for (const p of r.pathWins ?? []) { paths.set(p.path, (paths.get(p.path) ?? 0) + 1); pathNat.set(p.path, new Set([...(pathNat.get(p.path) ?? []), ...p.nations])); }
  const timeupFirst = new Map();
  for (const r of done.filter(x => x.ranks)) for (const p of (r.paths || '(none)').split('+')) timeupFirst.set(p, (timeupFirst.get(p) ?? 0) + 1);
  const res = new Map();
  for (const r of out) res.set(r.result, (res.get(r.result) ?? 0) + 1);
  const L = [];
  L.push(`\n## war summary: ${n} matches`);
  L.push(`- over by T75: ${by75}/${n}${n - done.length ? ` (NO RESULT: ${n - done.length})` : ''}`);
  L.push(`- decided by a path before T45: ${early}/${n} = ${(100 * early / Math.max(1, n)).toFixed(1)} %`);
  L.push(`- time-ups (T75, ranked): ${ups}/${n} = ${(100 * ups / Math.max(1, n)).toFixed(1)} %`);
  L.push(`- player result: ${[...res].map(([k, v]) => `${k} ${v}`).join(', ')}`);
  L.push('\n| decision turn | matches |\n|---|---|');
  for (const lo of [...bins.keys()].sort((a, b) => a - b)) L.push(`| ${lo === 75 ? '75 (time-up)' : `${lo}–${lo + 4}`} | ${bins.get(lo)} ${'#'.repeat(Math.ceil(bins.get(lo) / 4))} |`);
  L.push('\n| win path (decided matches; a shared win counts each path) | wins | winners |\n|---|---|---|');
  for (const p of ['territory', 'science', 'economy', 'exploration', 'diplomacy']) L.push(`| ${p} | ${paths.get(p) ?? 0} | ${[...(pathNat.get(p) ?? [])].sort().join(', ')} |`);
  if (ups) { L.push('\n| time-up: 1st place\'s best path | matches |\n|---|---|'); for (const [p, v] of [...timeupFirst].sort()) L.push(`| ${p} | ${v} |`); }
  // per player nation: what decided its matches
  L.push('\n| player nation | won | lost | time-up | decision turns (min–median–max) | win paths |\n|---|---|---|---|---|---|');
  for (const nat of NAMES) {
    const rs = out.filter(r => r.nation === nat);
    if (!rs.length) continue;
    const ts = rs.filter(r => r.result !== 'none').map(r => r.turns).sort((a, b) => a - b), pc = new Map();
    for (const r of rs) for (const p of r.ranks ? [{ path: 'time-up' }] : r.pathWins ?? []) pc.set(p.path, (pc.get(p.path) ?? 0) + 1);
    L.push(`| ${nat} | ${rs.filter(r => r.result === 'won').length} | ${rs.filter(r => r.result === 'lost').length} | ${rs.filter(r => r.ranks).length} | ${ts[0]}–${ts[Math.floor(ts.length / 2)]}–${ts.at(-1)} | ${[...pc].map(([k, v]) => `${k} ${v}`).join(', ')} |`);
  }
  return L.join('\n');
}
