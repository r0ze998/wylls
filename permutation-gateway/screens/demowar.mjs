// The walletless demo's WAR mode (solo MVP PR 1, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3 "PR 1"):
// a 75-turn match (12 s × 75 = 15 min) with ALL FIVE win paths live and compressed — flag castles, science, the great
// work, the unexplored marker and the world council — and the noise left out (bandit camps, travelers, the periodic castle
// waves, the long goal card). PURE, as demodiplo.mjs: no world, no clock, no DOM — liveworld.mjs (option `war`) keeps the
// state and calls these; demo/src/goalhud.mjs reads the same numbers for the war strip.
//
// The match clock is T = bell − posted (`posted`: the bell the player's first village was placed, liveworld GOAL.posted).
// The first win of any path ends the match at once (demowin.mjs firstWin, a same-turn tie shared). With no winner by
// T = matchBells the match is over on time: every nation is ranked by its best path's progress — the same `frac` the
// result screen's standings show (goalhud.mjs pathsOf / standingsModel, after the result: council leanings not counted) —,
// then by its territory tiles, then the same rank (1, 1, 3 …).

import { PATH_KEYS } from './demowin.mjs';
import { countStart } from './demoexplore.mjs';

/**
 * The war's numbers. The five path objects are OVERRIDES passed into each path's own rules (DEMO_GOAL, DEMO_SCIENCE,
 * DEMO_ECONOMY, DEMO_EXPLORATION, DEMO_DIPLOMACY stay as they are: the classic demo is untouched). Starting values of the
 * handoff, tuned on `goal-playtest.mjs --war` (reports/solo-war-p1.md has the before/after).
 */
export const DEMO_WAR = Object.freeze({
  /** The match length in turns (12 s × 75 = 15 min). */
  matchBells: 75,
  /** Alliances open (PR 2). */
  allyFrom: 10,
  /** Every nation's flag-castle guard (DEMO_GOAL.guardTroops) leaves its castle at this T. */
  guardsLeaveAt: 40,
  /** The exile vote (PR 3), the last bell (PR 2: every pact ends), the guess pins lock (PR 5). */
  exileAt: 45, lastBell: 60, pinLock: 65,
  /** The periodic castle waves (liveworld goalWave): off in war. `true` brings them back for a measurement only
   *  (until PR 3's persona AI marches instead). */
  waves: false,
  /** Q-SW1-1 ★ (a measurement's finding, reports/solo-war-p1.md): each AI nation's own win path (its science pledges, great
   *  work caravans, marker expeditions, council aid) starts 0..paceJitter turns late, drawn from the world seed — without
   *  it every seed plays the same match and the AI paths finish in one fixed order. */
  paceJitter: 12,
  /** (solo-war-p2, owner Q-SW1-5 (a ★), Q-SW2-1 ★) The stamina a march's departure costs in war (the program's 74 —
   *  travel::march_stamina(32) — elsewhere). Stamina comes back +1 a turn up to the cap of 120 (unchanged: the kernel
   *  checks it as an input) and a battle costs 20, so a host that marched and fought marches again 2 × 54 − 100 = 8 turns
   *  later (74: 48), one that only marched at once (74: 28). */
  departStamina: 54,
  // (the handoff's starting values, tuned on `goal-playtest.mjs --war --paths all --world-seeds 1..40 --strategy normal`,
  //  reports/solo-war-p1.md: with economy [420, 315, 105], exploration aiFromBells 15 and the council's AI aid from T50 every
  //  match ended at T39–42 — Fjordal's great work, Dunmar's marker — and the council never chose anyone in time)
  //  (judge-lines, owner Q-JL-1 (b) / Q-JL-5 (b) 2026-12-15: 10 → 24 — an engaged castle player won at T45–49, a 9.8-min
  //  match; 24 puts every scripted style's mean result at T65+ (the 14-day line 13–17 min). reports/judge-lines.md Round 3)
  //  (r0ze 2026-12-27, "as recommended" — early wins, F2; measured in lane 5's report: 24 → 20, and no castle counts before
  //  turn `countFrom` of the match, so no win by the castles comes before T60: before, the fastest came at T35)
  goal: Object.freeze({ holdBells: 20, countFrom: 40 }),
  /** (solo-war-p3, Q-SW3-2 ★: 36 → 38 — with the persona AIs stopping the other four paths, science, the one path no
   *  army can stand on, decided 42 % of the matches at 36; 38 is the 40-seed measurement's balance, reports/solo-war-p3.md) */
  //  (judge-lines Round 3, owner Q-JL-5 (b): 38 → 54 — a focused science player finished at T59; the AI science nations'
  //  own pace (aiSciencePerHour, liveworld scienceStart) keeps them in the race at the dearer techs: without it they won 0–1 %)
  //  (r0ze 2026-12-29, "put it in": science from the first turn won 95 % of the matches. The third tech now announces the win, and
  //  the nation has to hold its own flag castle for `holdBells` turns after it — demoscience.mjs announcedOf. A tech is cheaper
  //  for it, 54 → 42, and its price no longer falls when others know it. Lane 5's report: 0 % for who does not guard the castle,
  //  55–60 % for the best hand, first win at T62)
  science: Object.freeze({ cost: 42, discountBpsPerNation: 0, aiSciencePerHour: 3, holdBells: 10 }),
  /** (tuned: the handoff's [420, 315, 105] finished at T39; 500 at T57, 560 at T72 — caravan-sized steps) */
  //  (judge-lines Round 3, owner Q-JL-5 (b): [520, 390, 130] → [600, 450, 150] — a focused great-work player finished at T62)
  //  (r0ze 2026-12-27, F2: [600, 450, 150] → [640, 480, 160] and the AI's share 5,000 → 4,500; `lootAs` 'food': what is taken
  //  from a caravan feeds the raider's village and builds no great work — three raids finished one at T38)
  economy: Object.freeze({ cost: Object.freeze([640, 480, 160]), aiShareBps: 4_500, lootAs: 'food' }),
  /** (tuned: aiFromBells 15 → 30 — a marker planted at T~20 was founded at T40–43; solo-war-p3, Q-SW3-2 ★: 30 → 33 —
   *  the persona AIs' contests rarely reach the far marker in time, and Dunmar's marker decided 30–50 % of the matches;
   *  judge-lines Round 3, owner Q-JL-6 (c): holdBells 20 → 40 and aiFromBells 33 → 20 — a player who rushed the marker at
   *  T~10 held it to a T30–35 win; the AI marker nation (Dunmar) sets out earlier to stay in the race) */
  //  (r0ze 2026-12-27, F2: the hold counts from turn `countFrom` of the match, however early the marker was planted)
  exploration: Object.freeze({ holdBells: 40, countFrom: 20, aiFromBells: 20, aiEvery: 10 }),
  /** (tuned: aiFromBells — the favoured nation's aid — 50 → 5, so Aster can be chosen at the T25/T45/T65 councils) */
  diplomacy: Object.freeze({ firstSession: 25, sessionEvery: 20, needStreak: 2, aiFromBells: 5 }),
  /** (r0ze 2026-12-27, F2) What a ruin near the marker gives (demomapchanges.mjs DEMO_MAP_CHANGES.ruinCache elsewhere:
   *  120 / 120 / 40 / 20): two ruins paid a third of a great work and half a tech at T12. */
  ruinCache: Object.freeze({ wood: 20, stone: 20, gold: 40, science: 0 }),
  /** (r0ze 2026-12-27, F2) An AI nation answers strong troops with pikes: its army against a place whose defenders' nation
   *  has any of `units` (pikes, crossbows, knights) comes as `answer`, else as spearmen (liveworld.mjs answerUnit). Crossbows
   *  and knights were never beaten by the spearmen every AI army was. */
  strong: Object.freeze({ units: Object.freeze([3, 4, 5]), answer: 3 }),
});

/** The path override objects of DEMO_WAR (the keys a world option of the same name takes). */
export const WAR_PATH_RULES = Object.freeze(['goal', 'science', 'economy', 'exploration', 'diplomacy']);

/**
 * The war's rules with `over` (the world option `war` when it is an object; `true`: none) laid over DEMO_WAR — the path
 * objects merged key by key, so `{science: {cost: 30}}` keeps the other numbers. → a frozen object.
 */
export function warRules(over = true) {
  const o = over && typeof over === 'object' ? over : {};
  const out = { ...DEMO_WAR, ...o };
  for (const k of WAR_PATH_RULES) out[k] = Object.freeze({ ...DEMO_WAR[k], ...(o[k] && typeof o[k] === 'object' ? o[k] : {}) });
  // (the departure's stamina: a whole number 1..120 — the cap the kernel checks — else the war's own)
  if (!(Number.isInteger(out.departStamina) && out.departStamina >= 1 && out.departStamina <= 120)) out.departStamina = DEMO_WAR.departStamina;
  return Object.freeze(out);
}

/** The match turn T of `bell` (null before the posting). */
export const matchTurn = (bell, posted) => (Number.isInteger(posted) && Number.isInteger(bell) ? bell - posted : null);
/** Turns left in the match at `bell` (the full length before the posting, 0 once over). */
export const turnsLeft = (bell, posted, rules = DEMO_WAR) => { const T = matchTurn(bell, posted); return T === null ? rules.matchBells : Math.max(0, rules.matchBells - T); };
/** The match is over on time at `bell` (T ≥ matchBells). */
export const timeUp = (bell, posted, rules = DEMO_WAR) => { const T = matchTurn(bell, posted); return T !== null && T >= rules.matchBells; };
/** The castle guards have left by `bell` (T ≥ guardsLeaveAt). */
export const guardsGone = (bell, posted, rules = DEMO_WAR) => { const T = matchTurn(bell, posted); return T !== null && T >= rules.guardsLeaveAt; };

/**
 * Each path's progress of nation `n` in a goal record `g` (liveworld goalRecord's shape) at its result: the very `frac`
 * of goalhud.mjs pathsOf after a result (council leanings not counted), without its turn estimates. A path a nation has
 * not started on is absent. → `[{path, frac, k?, need?, pct?, held?, hold?, sure?}]` in PATH_KEYS order. (Science announced: its last
 * tech counts as far as the castle has been held since, and nothing without the castle; `sure` is what the nation cannot lose again.)
 */
export function pathFracs(g, n) {
  const out = [];
  if (!g) return out;
  const paths = Array.isArray(g.paths) && g.paths.length ? g.paths : ['territory'];
  const need = Number(g.need) || 0;
  if (paths.includes('territory') && need > 0) {
    const x = (g.progress ?? []).find(y => y.nation === n);
    const k = Math.min(need, x?.captured ?? 0), long = Math.min(need, x?.capturedLong ?? 0);
    out.push({ path: 'territory', frac: (long + 0.5 * (k - long)) / need, k: x?.captured ?? 0, need });
  }
  const sc = g.science;
  if (paths.includes('science') && sc && Array.isArray(sc.known)) {
    const sn = sc.rules?.need ?? 3, k = Math.min(sn, Number(sc.known[n] ?? 0)), a = sc.announced?.find(y => y.nation === n);
    out.push({ path: 'science', frac: a ? (sn - 1 + a.held / a.hold) / sn : k / sn, k, need: sn, ...(a ? { held: a.held, hold: a.hold, sure: (sn - 1) / sn } : {}) });
  }
  const e = g.economy;
  if (paths.includes('economy') && e && Array.isArray(e.sites)) {
    const site = e.sites.find(x => x.nation === n);
    if (site) { const sh = Math.max(0, Math.min(1, Number(site.share) || 0)); out.push({ path: 'economy', frac: sh, pct: Math.floor(sh * 1000) / 10 }); }
  }
  const x = paths.includes('exploration') ? g.exploration : null;
  if (x && x.rules && x.holder === n) out.push({ path: 'exploration', frac: Math.min(1, (x.held ?? 0) / x.rules.holdBells), held: x.held ?? 0, hold: x.rules.holdBells });
  const d = paths.includes('diplomacy') ? g.diplomacy : null;
  if (d && d.rules && d.start !== null && d.start !== undefined) {
    const dn = d.rules.needStreak ?? 2, k = d.streak && d.streak.nation === n ? Math.min(dn, Number(d.streak.count) || 0) : 0;
    if (k > 0) out.push({ path: 'diplomacy', frac: Math.min(1, k / dn), k, need: dn });
  }
  return out;
}

/** A nation's best path: the highest frac, the earlier path of PATH_KEYS on a tie; null when it has none above 0. */
export function bestPath(fracs) {
  const ok = (fracs ?? []).filter(p => p.frac > 0);
  if (!ok.length) return null;
  return [...ok].sort((a, b) => b.frac - a.frac || PATH_KEYS.indexOf(a.path) - PATH_KEYS.indexOf(b.path))[0];
}

/**
 * The time-up ranking (handoff PR 1): best path's frac (high first), then territory tiles (more first), then the same
 * rank — competition ranking, 1, 1, 3. `g`: the goal record at the last bell; `tiles[n]`: nation n's territory tiles;
 * `nations`: how many. → `[{nation, rank, path, frac, tiles}]` sorted by rank, then nation.
 */
export function timeoutRanks(g, tiles = [], nations = 6) {
  const rows = [];
  for (let n = 0; n < nations; n++) {
    const best = bestPath(pathFracs(g, n));
    rows.push({ nation: n, path: best?.path ?? null, frac: best?.frac ?? 0, tiles: Number(tiles[n]) || 0, ...(best ? { best } : {}) });
  }
  rows.sort((a, b) => b.frac - a.frac || b.tiles - a.tiles || a.nation - b.nation);
  rows.forEach((r, i) => { const p = rows[i - 1]; r.rank = p && p.frac === r.frac && p.tiles === r.tiles ? p.rank : i + 1; });
  return rows;
}

/**
 * (r0ze 2026-12-27: "cannot win this way" is said only when it is true) The most `path` can still give nation `n` when the match
 * is over on time (pathFracs' own measure), whatever happens until then: a castle held long by the last turn 1, every other one of
 * the need a half — one taken to the end counts half; the marker from the turn it counts from (demoexplore.mjs countStart) to the
 * last; a council streak as it stands once no council meets again; science announced, its last tech for the turns its castle can still
 * be held. 1 where nothing bounds it. A place taken but not judged yet is
 * the nation's from the turn of its arrival on: the first turn the world has still to judge (`judgeNext`), up to two before the dial's. Pure.
 */
export function mostAtEnd(g, n, path) {
  const end = g.posted + g.war.rules.matchBells, first = Number.isInteger(g.judgeNext) ? Math.min(g.turn, g.judgeNext) : g.turn;
  if (path === 'territory') {
    const need = Number(g.need) || 0, hold = Number(g.rules?.holdBells) || 0;
    if (!need || Math.max(first, g.posted + (Number(g.rules?.countFrom) || 0)) + hold <= end) return 1;   // (a castle taken now can still be held long)
    const long = Math.min(need, ((g.progress ?? []).find(x => x.nation === n)?.castles ?? []).filter(c => c.longAt <= end).length);
    return (long + 0.5 * (need - long)) / need;
  }
  if (path === 'exploration') {
    const x = g.exploration, hold = Number(x?.rules?.holdBells) || 0;
    return hold > 0 ? Math.max(0, Math.min(1, (end - countStart(x, x.holder === n && Number.isInteger(x.since) ? x.since : first)) / hold)) : 1;
  }
  if (path === 'diplomacy') {
    const d = g.diplomacy, last = d?.nextSession - d?.rules?.sessionEvery;
    if (!(d?.nextSession > end) || !((d.sessions ?? []).some(s => s.bell === last) || last < d.start + d.rules.firstSession)) return 1;
    return d.streak?.nation === n ? Math.min(1, d.streak.count / d.rules.needStreak) : 0;
  }
  if (path === 'science') {
    const s = g.science, need = s?.rules?.need ?? 3, hold = Number(s?.rules?.holdBells) || 0, from = s?.announced?.find(x => x.nation === n)?.from ?? first;
    return hold > 0 ? Math.min(1, (need - 1 + Math.max(0, end - from) / hold) / need) : 1;
  }
  return 1;
}
/**
 * (r0ze 2026-12-27) Whether nation `n`, which can no longer complete `path` before the match is over, cannot win by it on time either
 * (timeoutRanks): the most it can still have there is less than what some nation has for certain — a tech known and a great
 * work's share are never lost again. (Less, not equal: a tie is broken by land.) Pure.
 */
export function outOfReach(g, n, path) {
  if (!g?.war || g.result || ![g.posted, g.turn, g.war.rules?.matchBells].every(Number.isInteger)) return false;
  let sure = 0;
  for (let m = 0; m < 6; m++) for (const x of pathFracs(g, m)) if (x.path === 'science' || x.path === 'economy') sure = Math.max(sure, x.sure ?? x.frac);
  return mostAtEnd(g, n, path) < sure;
}

/**
 * The match's result on time: `{state, timeout: true, bell, nations, paths, ranks, rank}` — `state` 'won' when the player is
 * ranked first (a shared first too, as a same-turn tie is a shared win: demowin.mjs resultOf), else 'lost' (Q-SW1-3 ★: the
 * page's end music, path effects and save read won/lost; `timeout` tells the result screen to say "Time's up"); `nations`:
 * the first-ranked; `paths`: their best paths (`[{path, nations}]`, PATH_KEYS order; empty when nobody moved on any path);
 * `rank`: the player's own. The world's other paths stop here as at any result.
 */
export function timeoutResult(ranks, player, bell) {
  const first = ranks.filter(r => r.rank === 1);
  const byPath = new Map();
  for (const r of first) if (r.path) byPath.set(r.path, [...(byPath.get(r.path) ?? []), r.nation]);
  const paths = [...byPath].sort((a, b) => PATH_KEYS.indexOf(a[0]) - PATH_KEYS.indexOf(b[0])).map(([path, nations]) => ({ path, nations: nations.sort((a, b) => a - b) }));
  const rank = ranks.find(r => r.nation === player)?.rank ?? null;
  return { state: rank === 1 ? 'won' : 'lost', timeout: true, bell, nations: first.map(r => r.nation).sort((a, b) => a - b), paths,
    ranks: ranks.map(r => ({ nation: r.nation, rank: r.rank, path: r.path, frac: r.frac, tiles: r.tiles, ...(r.best ? { best: { ...r.best } } : {}) })),
    rank };
}

/**
 * The war strip's facts for the page (goalRecord's `war` field): the rules' times, T, turns left, whether the guards have
 * left. Display only.
 * (small-fixes-1218, D-goal-card-turns-3) `result` (the goal's result, its `bell`): T and turns left stand at the end turn the
 * dial says (endBell) instead of moving on with the world (T read 85 in a 75-turn war). Before a result: as before.
 */
export function warRecord(rules, bell, posted, guardsLeft = null, result = null) {
  const at = endBell(bell, posted, result, rules);
  return { rules: { matchBells: rules.matchBells, allyFrom: rules.allyFrom, guardsLeaveAt: rules.guardsLeaveAt, exileAt: rules.exileAt, lastBell: rules.lastBell, pinLock: rules.pinLock, waves: !!rules.waves, departStamina: rules.departStamina },
    T: matchTurn(at, posted), left: turnsLeft(at, posted, rules), guardsLeft };
}
/**
 * (small-fixes-1218, D-goal-card-turns-3; owner Q-GCT-1 (a)) The bell the war record stands at: `bell`; after a result its
 * end turn as the dial says it — the result's bell, no later than the match's last turn (posted + matchBells: goalhud
 * warOverAt, matchturn chipMatch over app.mjs overChip) nor than `bell`. Display only.
 */
export function endBell(bell, posted, result, rules = DEMO_WAR) {
  const b = result?.bell;
  if (!result || !Number.isInteger(b) || !Number.isInteger(posted) || !Number.isInteger(bell) || b < posted) return bell;
  return Math.min(bell, b, posted + rules.matchBells);
}
/**
 * (verify-pr796, D-verify-pr796-1) The turns the war has left at goal record `g`'s own world turn — what `g.war.left` said
 * before small-fixes-1218 stood it at the end turn: the same after a result's end turn as before it, and running on to 0
 * with the world after a result. The displays outside #795's decision (warvisuals.mjs lateToWin / stopLate: the map's
 * "in check" disc, the strip's rows, the AI's "Stop the leader" words; goalhud.mjs warLeftOf: the race alerts) read this,
 * so they say what they said before. null outside the War. Display only. (goalhud.mjs warLeftOf is the same rule.)
 */
export function worldLeft(g) {
  const w = g?.war;
  if (!w || !Number.isInteger(w.left)) return null;
  if (!g.result || !Number.isInteger(g.turn) || !Number.isInteger(g.posted) || !Number.isInteger(w.rules?.matchBells)) return w.left;
  return turnsLeft(g.turn, g.posted, w.rules);
}
