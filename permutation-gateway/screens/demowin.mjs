// The walletless demo's WIN PATHS (item ㉑, owner r0ze 2026-11-30 09:27: "any one path achieved = win; per-AI-nation
// favoured path; the result screen says which path won"). PURE: the paths' own judges (demogoal.mjs flag castles,
// demoscience.mjs science) say WHEN and WHO; this module says which result that is.
//
// (economy = the great work, demoeconomy.mjs, is live since item ㉑ economy: Cinder and Fjordal favour it; exploration =
// the unexplored marker, demoexplore.mjs, since item ㉑ exploration: Dunmar favours it — Q-EXP-4; diplomacy = the world
// council, demodiplo.mjs, since item ㉑ diplomacy: Aster favours it — Q-DIP-6, Q-DIP2-1.)
// Adding a path later: add its
// key to WIN_PATHS (the order is the result screen's order on a tie), give the world a judge that returns
// `{bell, nations}` (or null) for it, and add its words to the card (demo/src/goalhud.mjs TEXT.paths). Nothing else here
// changes.

/** Every path the demo knows, in the result screen's order. `live`: judged in this demo world. */
export const WIN_PATHS = Object.freeze([
  Object.freeze({ key: 'territory', live: true }),
  Object.freeze({ key: 'science', live: true }),
  Object.freeze({ key: 'economy', live: true }),
  Object.freeze({ key: 'exploration', live: true }),
  Object.freeze({ key: 'diplomacy', live: true }),
]);
export const PATH_KEYS = Object.freeze(WIN_PATHS.map(p => p.key));

/**
 * Each AI nation's favoured path (data, by nation index: Aster, Borealis, Cinder, Dunmar, Ember, Fjordal). A nation
 * favouring science contributes its village's science every turn and starts with `libraries` extra Libraries; one
 * favouring economy sends caravans to its great work and starts with `quarries` extra Quarries; one favouring exploration
 * sends expeditions to the unexplored marker (demoexplore.mjs); one favouring diplomacy sends aid to other nations'
 * requests and buys council votes for itself (demodiplo.mjs); one favouring territory does none of these (no nation now). The flag-castle LEADER (demogoal.mjs leaderOf: two nations along from the
 * player) marches the castle waves whatever it favours — the castle race needs its rival.
 */
export const NATION_PATHS = Object.freeze([
  Object.freeze({ path: 'diplomacy' }),
  Object.freeze({ path: 'science', libraries: 1 }),
  Object.freeze({ path: 'economy', quarries: 1 }),
  Object.freeze({ path: 'exploration' }),
  Object.freeze({ path: 'science', libraries: 1 }),
  Object.freeze({ path: 'economy', quarries: 1 }),
]);
export const favours = (n, path) => NATION_PATHS[n]?.path === path;

/**
 * The first win over every path: `found` = `[{path, bell, nations}]` (each path's own earliest achievement, or absent).
 * → `{bell, nations, paths: [{path, nations}]}` of the earliest bell, or null.
 * Tie rule (Q-SCI-1, recommended (a)): every path reached at that same bell counts; the nations are the union. So two
 * nations on two paths in the same turn tie, and one nation reaching two paths in one turn won by both.
 */
export function firstWin(found) {
  const ok = (found ?? []).filter(x => x && PATH_KEYS.includes(x.path) && Number.isInteger(x.bell) && Array.isArray(x.nations) && x.nations.length);
  if (!ok.length) return null;
  const bell = Math.min(...ok.map(x => x.bell));
  const at = ok.filter(x => x.bell === bell).sort((a, b) => PATH_KEYS.indexOf(a.path) - PATH_KEYS.indexOf(b.path));
  const nations = [...new Set(at.flatMap(x => x.nations))].sort((a, b) => a - b);
  return { bell, nations, paths: at.map(x => ({ path: x.path, nations: [...x.nations].sort((a, b) => a - b) })) };
}

/** The game's result for the player: `{state, bell, nations, paths}` — won when the player's nation is among them (a tie is a win, Q-DSG-2). */
export function resultOf(win, player) {
  if (!win) return null;
  return { state: win.nations.includes(player) ? 'won' : 'lost', bell: win.bell, nations: [...win.nations], paths: win.paths.map(p => ({ ...p, nations: [...p.nations] })) };
}

/** The path(s) the result names for the screen: the player's own when won, else the winners'. */
export function pathsOfResult(result, player) {
  if (!result?.paths) return ['territory'];
  const mine = result.paths.filter(p => p.nations.includes(player));
  return (result.state === 'won' && mine.length ? mine : result.paths).map(p => p.path);
}
