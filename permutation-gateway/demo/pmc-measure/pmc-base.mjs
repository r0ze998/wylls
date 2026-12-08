#!/usr/bin/env node
// pmc-measure (path-map-changes #595 measurements; pmc-remeasure 2026-12-08): a copy of #581's demo/goal-playtest.mjs (the
// branch's version: --paths/--plots/--pace players) plus the `mapChanges` option and a human-paced science player
// (sciOpts.pre: farms/mines first = the 'science-mixed' plan). pmc-run.mjs drives it; results.csv holds every game of the
// OFF / ON 2x (highwayCost 0.5) / ON 1.5x (highwayCost 2/3, the flag's value now) sets; compare.py prints the tables.
// Measurement only: no test reads it, nothing in the page imports it.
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
// --world-seeds (fix-rwp, Q-RWP-2): the world's own seed (liveworld `seed`: the bell seeds and the AI nations' script; the map
//   is the round's and stays the same) — one game a seed; --seeds stays the scripted player's own jitter.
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
import * as W from '../../screens/world.mjs';
import { createLive } from '../../screens/liveworld.mjs';
import { attachMapChanges } from '../../screens/demomapchanges-world.mjs';
import { TILE_OFFSETS, tileHex, hexDistance } from '../../../permutation-server/web/frontier/fgeo.mjs';

const { values: opt } = parseArgs({ strict: false, args: import.meta.url === `file://${process.argv[1]}` ? process.argv.slice(2) : [], options: {
  games: { type: 'string', default: '6' }, strategy: { type: 'string', default: 'all' }, nation: { type: 'string', default: 'all' },
  turns: { type: 'string', default: '220' }, seeds: { type: 'string', default: '1' }, log: { type: 'boolean', default: false }, set: { type: 'string', default: '' }, json: { type: 'string' },
  world: { type: 'string', default: 'bare' }, paths: { type: 'string', default: '' }, pace: { type: 'string', default: '' }, eco: { type: 'string', default: '' }, plots: { type: 'boolean', default: false }, 'world-seeds': { type: 'string', default: '' },
} });
const over = Object.fromEntries(opt.set.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, Number(v)]; }));
const TURN_SECS = 12;
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];

/** The human-paced players' timing: [first look (turns after the village), [min, max] turns between two looks]. */
export const PACE = { normal: [12, [3, 6]], slow: [18, [5, 8]], thin: [12, [3, 6]], careful: [12, [3, 6]] };
/** The troops a human-paced player keeps on each castle it took, from the card's next wave (default: × 1.25). */
const GUARD = { thin: () => 150, careful: w => Math.max(150, Math.round(w * 2)) };

export async function game({ nation, strategy, turns, set = over, seed = 1, world = opt.world ?? 'bare', camp = 'guide', onLook = null, science = false, economy = false, ecoOpts = null, exploration = false, expOpts = null, diplomacy = false, dipOpts = null, after = 0, plots = false, worldSeed = null, pathPace = null, mapChanges = false, sciOpts = null }) {
  let real = 1_000_000;
  const page = world !== 'bare';
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN_SECS, delay: 3, landMs: 400, wall: () => real, goal: Object.keys(set).length ? set : true, ...(page ? { camps: true, travelers: true } : {}), ...(plots ? { plots: true } : {}), ...(Number.isInteger(worldSeed) ? { seed: worldSeed } : {}), ...(mapChanges ? { mapChanges: { attach: attachMapChanges, ...(typeof mapChanges === 'object' ? { rules: mapChanges } : {}) } } : {}), ...(science ? { science } : {}), ...(economy ? { economy } : {}), ...(exploration ? { exploration } : {}), ...(diplomacy ? { diplomacy } : {}) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.testPlay.join(nation);
  if (!j?.ok) throw new Error(`join: ${JSON.stringify(j)}`);
  const start = live.summary(), T0 = start.turn, t0 = real;
  const events = [];
  let lastHolders = null, orders = 0, refused = {};
  const pst = { ecoOpts, expOpts, dipOpts, sciOpts, quota: 38, used: 0, day1: 144, built: new Set(), dest: new Map(), far: new Set(), t0: T0, rnd: rng(seed * 7919 + nation * 104729 + 17), next: null, camp: page && camp !== 'skip' ? 'todo' : 'none', campLog: [] };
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
      return { mc: mcOf(live), sci: pst.sci ?? null, sciKnown: g.science ? g.science.techs?.map(t => t.known) : null, ...(pst.eco ? { eco: { ...pst.eco, shares: g.economy.sites.map(x => x.share) } } : {}), ...(g.diplomacy ? { dip: { ...(pst.dip ?? {}), favour: g.diplomacy.favour, sessions: (live.diplomacyLog?.() ?? []).filter(x => x.kind === 'session'), log: live.diplomacyLog?.() ?? [] } } : {}), ...(g.exploration ? { exp: { ...(pst.exp ?? {}), holder: g.exploration.holder, held: g.exploration.held, log: live.explorationLog?.() ?? [] } } : {}), nation: NAMES[nation], strategy, seed, result: g.result.state, by: g.result.nations.map(n => NAMES[n]).join('+'), paths: (g.result.paths ?? []).map(p => p.path).join('+'), turns: g.result.bell - g.posted, realMin: ((g.result.bell - g.posted) * TURN_SECS / 60).toFixed(1), orders, refused, events, waves: live.goalLog().filter(x => x.kind === 'wave'), camp: pst.campLog, firstCastle: firstCastle(events, NAMES[nation]) };
    }
    onLook?.(live, s);   // (fix-loop35: a test's look at the world every turn, before the player's orders)
    // (fix-rwp, --pace: a path player's look at a human pace; the castle players keep their own PACE)
    const pp = pathPace && ['economy', 'explore', 'diplomacy', 'science'].includes(strategy) ? PACE[pathPace] : null;
    if (pp) {
      if (pst.next === null) pst.next = T0 + pp[0] + Math.floor(pst.rnd() * 7) - 3;
      if (b < pst.next) { step(TURN_SECS * 1000 * 0.5); continue; }
      pst.next = b + pp[1][0] + Math.floor(pst.rnd() * (pp[1][1] - pp[1][0] + 1));
    }
    if (strategy === 'economy') await economyPlay(live, s, ord, pst); else if (strategy === 'science') await sciencePlay(live, s, ord, pst); else if (strategy === 'diplomacy') await diplomacyPlay(live, s, ord, pst); else if (strategy === 'explore') explorePlay(live, s, ord, pst); else play(live, s, ord, strategy, pst);
    step(TURN_SECS * 1000 * 0.5);
  }
  const g = live.goal();
  return { mc: mcOf(live), sci: pst.sci ?? null, nation: NAMES[nation], strategy, seed, result: 'none', turns, camp: pst.campLog, firstCastle: firstCastle(events, NAMES[nation]), realMin: (turns * TURN_SECS / 60).toFixed(1), orders, refused, events, progress: g.progress.map(x => `${NAMES[x.nation]}:${x.captured}/${x.capturedLong}`).join(' '), waves: live.goalLog().filter(x => x.kind === 'wave') };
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
  // (path-map-changes: a find near the marker that the player has not got draws the nearest ready host of 100+ within one march (30 tiles) —
  //  one host a find — as a player who sees the new tiles on the map would send one; the rest keep to the marker)
  const finds = (s.goal?.mapChanges?.finds ?? []).filter(f => (f.kind === 'ruin' ? f.taken === null : f.owner !== s.goal.player));
  e.toFind ??= new Map();
  const onFind = h => (s.goal?.mapChanges?.finds ?? []).some(f => h.province[0] === f.p && h.province[1] === f.q && h.tile === f.tile);
  for (const f of finds) {
    const ft = tileHex(f.p, f.q, f.tile);
    const busy = [...e.toFind.entries()].some(([hid, fid]) => fid === f.id && (m.marches.some(z => z.host === hid) || live.summary().me.hosts.some(h => h.id === hid && h.province[0] === f.p && h.province[1] === f.q && h.tile === f.tile)));
    if (busy) continue;
    const cand = live.summary().me.hosts.filter(h => h.state === 1 && h.unit === 0 && h.troops >= 100 && h.stamina >= 74 && h.readyBell <= b && !m.marches.some(z => z.host === h.id) && !onMarker(h) && !onFind(h) && ![...e.toFind.keys()].includes(h.id))
      .map(h => { const t = tileHex(h.province[0], h.province[1], h.tile); return { h, d: hexDistance(t.q, t.r, ft.q, ft.r) }; }).filter(z => z.d <= 30).sort((a, c) => a.d - c.d || a.h.troops - c.h.troops)[0];
    if (!cand) continue;
    const r = live.testPlay.march(cand.h.id, { p: f.p, q: f.q, tile: f.tile });
    if (r.ok) { e.toFind.set(cand.h.id, f.id); e.finds = (e.finds ?? 0) + 1; } else e.refused[`find:${r.code}`] = (e.refused[`find:${r.code}`] ?? 0) + 1;
  }
  const ready = live.summary().me.hosts.filter(h => h.state === 1 && h.unit === 0 && h.stamina >= 74 && h.readyBell <= b && !m.marches.some(z => z.host === h.id) && !onMarker(h) && !onFind(h) && !e.toFind.has(h.id))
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
  const ready = m.hosts.filter(h => h.state === 1 && h.unit === 0 && h.stamina >= 74 && h.readyBell <= b && !m.marches.some(x => x.host === h.id) && h.troops >= 100 && !onCastle(h))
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
  const seeds = opt.seeds.split(',').map(Number);
  const wseeds = opt['world-seeds'] ? opt['world-seeds'].split(',').map(Number) : [null];
  const P = opt.paths === 'all' ? ['science', 'economy', 'exploration', 'diplomacy'] : opt.paths.split(',').filter(Boolean);
  const paths = Object.fromEntries(P.map(k => [k, true]));
  const ecoSet = Object.fromEntries(opt.eco.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, v.includes('/') ? v.split('/').map(Number) : Number(v)]; }));
  if (Object.keys(ecoSet).length) paths.economy = ecoSet;
  const out = [];
  let n = 0;
  for (const strategy of strategies) for (const worldSeed of wseeds) for (const seed of seeds) for (const nation of nations.slice(0, Number(opt.games))) {
    n++;
    const t = Date.now();
    const r = await game({ nation, strategy, turns: Number(opt.turns), seed, plots: opt.plots, worldSeed, pathPace: opt.pace || null, ...paths });
    if (worldSeed !== null) r.worldSeed = worldSeed;
    out.push(r);
    const waves = r.waves.filter(w => w.ok);
    console.log(`${r.strategy.padEnd(6)} s${seed}${worldSeed !== null ? ` w${worldSeed}` : ''} ${r.nation.padEnd(8)} → ${r.result.padEnd(4)} ${r.by ? `(${r.by}${r.paths ? ` ${r.paths}` : ''}) ` : ''}after ${r.turns} turns = ${r.realMin} min; player orders ${r.orders}; castle changes ${r.events.length}; AI wave marches ${waves.length} (raids on player ${waves.filter(w => w.target === 'raid').length}); ${r.progress ?? ''} [${((Date.now() - t) / 1000).toFixed(0)} s]`);
    if (opt.log) { for (const e of r.events) console.log(`    t+${e.turn}: ${e.castle}'s castle ${e.from} → ${e.to}`); console.log(`    refused ${JSON.stringify(r.refused)}`); }
  }
  if (opt.json) (await import('node:fs')).writeFileSync(opt.json, JSON.stringify(out, null, 1));
}

/** (path-map-changes) What the map changes did in a game: counts from the record and the log. */
function mcOf(live) {
  const rec = live.mapChanges?.();
  if (!rec) return null;
  const log = live.mapChangesLog?.() ?? [];
  return { highways: rec.highways.length, wonders: rec.wonders.map(w => w.nation), finds: rec.finds.map(f => ({ kind: f.kind, by: f.by, owner: f.owner })), posts: log.filter(x => x.kind === 'post').length, razed: log.filter(x => x.kind === 'razed').length,
    quarters: rec.quarters.map(q => ({ nation: q.nation, stage: q.stage, science: q.science, fed: q.fed.length })), paid: rec.paid, revealAt: log.find(x => x.kind === 'finds')?.bell ?? null, firstHighway: log.find(x => x.kind === 'highway')?.bell ?? null };
}
/** (paths-balance's science player, human-paced by --pace) 3 Libraries, then the village's science to the open tech closest to done. */
export async function sciencePlay(live, s, ord, st, { libs = 3, pre = [] } = st.sciOpts ?? {}) {
  st.sci ??= { built: 0, pledges: 0, refused: {} };
  const x = st.sci, m = s.me, plan = [...pre, ...Array(libs).fill(5)];
  if (!m) return;
  if (x.built < plan.length && ord('Build', { item: plan[x.built] }, { p: m.village[0], q: m.village[1] }).ok) x.built++;
  const sc = live.goal().science; if (!sc) return;
  const open = sc.techs.filter(t => !t.known).map(t => ({ ...t, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
  if (open.length && sc.village >= Math.min(5, open[0].left)) { const r = (await live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(sc.village, open[0].left) })).body; if (r?.ok) x.pledges++; else x.refused[r?.code] = (x.refused[r?.code] ?? 0) + 1; }
}
