// The walletless demo's EXPLORATION win path (item ㉑, owner r0ze 2026-11-30 09:27: "exploration = unexplored marker";
// proposal items-21-22 §3 ㉓ "the first nation to place a village in the far marker's district", design 01 §4.4).
// PURE: no world, no clock, no DOM — liveworld.mjs (option `exploration`) owns the state object, says which hosts stand
// on the marker and marches the AI expeditions; these functions choose the marker and judge.
//
// The rule (demo only; nothing of it is in the program — the proposal's first slice, as the great work's):
//   the marker   ONE unexplored marker is posted with the round (the player's first village): a tile at the map's edge
//                (ring 2, the demo's outermost ring: design 01 §4.4 "beyond the map's rim"), in a province with no
//                village and no flag castle, out of the sight of every village of every nation when it is posted (the
//                survey's own sight rule, web/frontier/map/survey.mjs SIGHT.village: "unexplored"), as far from the
//                player's village as one long march (`walkSteps`: a host's stamina after a long march takes some 60
//                turns to come back, so a marker two marches away would be a different game for every nation), and
//                among those — the design's rule for a map with no centre — the one whose distances from the nations
//                differ the least (rankMarkers). Its place is public (posted, shown through the fog); its land is not
//                (the fog stays). (Q-EXP-2)
//   planting     A nation "places its village there" (design 01 §4.4; Civ VII's Exploration-age legacy path is likewise
//                about settling distant lands) — compressed for a demo with one village a player: an EXPEDITION, a host
//                of at least `minTroops` of the nation standing on the marker tile with no host of another nation there
//                (after the turn's resolve: a clash there decides who stays), plants the nation's claim; held for
//                `holdBells` turns in a row it is FOUNDED and the nation wins by exploration. Leaving it, or losing it,
//                resets the count (as a flag castle's hold). Nations at the same bell tie (demowin.mjs Q-SCI-1).
//                (Q-EXP-1)
//   the far way  A march is at most 32 steps (rules MAX_PATH_STEPS): a marker beyond that is reached in legs — the
//                world offers a staging tile on the way (`legOf`), as Freeciv's explorer (server/advisors/
//                autoexplorer.c) walks toward the unknown a stretch at a time.
//   the AI       A nation that favours exploration (demowin.mjs NATION_PATHS) sends an expedition of `aiTroops` from its
//                village `aiFromBells` turns after the posting (its scouts' time), and a new one every `aiEvery` turns
//                while it holds nothing there. The PLAYER's claim is CONTESTED (as only the player's caravan road is
//                ambushed, Q-ECO-6): from `contestFrom` turns of its hold, every `contestEvery` turns an AI nation that
//                favours exploration (else the AI village nearest the marker) marches on it with the card's next-wave
//                troops × `contestBps` (liveworld.mjs exploreStep). (Q-EXP-4, Q-EXP-5)
// Numbers: DEMO_EXPLORATION below (demo/goal-playtest.mjs --strategy explore; Q-EXP-3).
import { hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

export const NATIONS = 6;

/** The demo's numbers (a change here changes every save: the world bundle's id changes with it). [provisional] */
export const DEMO_EXPLORATION = Object.freeze({
  /** The ring the marker is posted in (the demo map's rim). */
  ring: 2,
  /** The steps of the walk from the player's village the marker is posted nearest (one long march: a march is at most 32). */
  walkSteps: 24,
  /** Troops a host needs to plant (and keep) the claim. */
  minTroops: 100,
  /** Turns the claim is held in a row to be founded (a flag castle: 20; three are needed). */
  holdBells: 65,
  /** The turn of the match the hold counts from at the earliest (0: from the planting; the War: demowar.mjs DEMO_WAR.exploration). */
  countFrom: 0,
  /** The AI expeditions: the first `aiFromBells` turns after the posting, then every `aiEvery` turns while not holding. */
  aiFromBells: 50, aiEvery: 20, aiTroops: 300,
  /** The player's hold is contested from `contestFrom` turns, every `contestEvery` turns, with the next wave's troops × contestBps / 10,000. */
  contestFrom: 8, contestEvery: 8, contestBps: 30_000,
});

const lexLess = (a, b) => { const i = a.findIndex((x, j) => x !== b[j]); return i >= 0 && a[i] < b[i]; };
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;

/**
 * The markers in the order the world tries them (pure): `candidates` = `[{p, q, tile, hex, centre, walk}]` (the world's
 * free tiles of the rim's empty provinces; `centre` = tiles from the province's centre; `walk` = steps of the shortest
 * passable walk from the player's village, null when none), `villages` = `[{nation, hex, sight}]` (every village;
 * `sight` its sight radius in tiles). A candidate in any village's sight is not unexplored and is left out, as is one
 * with no walk. Order: the walk nearest `rules.walkSteps` (one long march: every player's marker is as far — Q-EXP-2),
 * then the design's rule (the nations' distances differ least; each nation's = from the nearest of its villages), then
 * the farther from every village, the province's centre, the lower p, q, tile. → `[{…candidate, spread, distances}]`.
 */
export function rankMarkers(candidates, villages, rules = DEMO_EXPLORATION) {
  const nations = [...new Set(villages.map(v => v.nation))].filter(isNation).sort((a, b) => a - b);
  const out = [];
  for (const c of candidates) {
    if (!Number.isInteger(c.walk) || villages.some(v => hexDistance(v.hex.q, v.hex.r, c.hex.q, c.hex.r) <= v.sight)) continue;
    const d = nations.map(n => Math.min(...villages.filter(v => v.nation === n).map(v => hexDistance(v.hex.q, v.hex.r, c.hex.q, c.hex.r))));
    const spread = Math.max(...d) - Math.min(...d), near = Math.min(...d);
    out.push({ c, k: [Math.abs(c.walk - rules.walkSteps), spread, -near, c.centre ?? 0, c.p, c.q, c.tile], spread, distances: Object.fromEntries(nations.map((n, i) => [n, d[i]])) });
  }
  return out.sort((a, b) => (lexLess(a.k, b.k) ? -1 : lexLess(b.k, a.k) ? 1 : 0)).map(x => ({ ...x.c, spread: x.spread, distances: x.distances }));
}
/** The first of rankMarkers, or null. */
export const chooseMarker = (candidates, villages, rules = DEMO_EXPLORATION) => rankMarkers(candidates, villages, rules)[0] ?? null;

/** A fresh state: `marker` = `{p, q, tile, hex}` (or null: no marker could be posted — the path never wins). */
export function createExploration(rules = DEMO_EXPLORATION, marker = null) {
  return { rules: { ...rules }, start: null, marker: marker ? { ...marker, hex: { ...marker.hex } } : null, holder: null, since: null, reach: null,
    nations: Array.from({ length: NATIONS }, () => ({ planted: 0, lost: 0, best: 0 })), log: [] };
}

/**
 * After a bell's resolve (pure): `standing` = the hosts standing on the marker tile `[{nation, troops}]`. One nation with
 * `minTroops` and no other nation there holds it (from the first bell it did, kept while it does); anything else ends a
 * hold. A hold of `holdBells` turns founds the claim. → `{holder, since, founded: {bell, nations} | null}`; logs changes.
 */
export function judge(st, b, standing) {
  if (st.start === null || !st.marker || st.reach) return { holder: st.holder, since: st.since, founded: st.reach };
  const by = new Map();
  for (const h of standing ?? []) if (isNation(h.nation) && h.troops > 0) by.set(h.nation, (by.get(h.nation) ?? 0) + h.troops);
  const strong = [...by].filter(([, t]) => t >= st.rules.minTroops);
  const holder = by.size === 1 && strong.length === 1 ? strong[0][0] : null;
  if (holder !== st.holder) {
    if (st.holder !== null) { st.nations[st.holder].lost++; st.log.push({ bell: b, kind: 'lost', nation: st.holder, by: holder, held: b - st.since }); }
    if (holder !== null) { st.nations[holder].planted++; st.log.push({ bell: b, kind: 'planted', nation: holder }); }
    st.holder = holder; st.since = holder === null ? null : b;
  }
  if (st.holder !== null) {
    const x = st.nations[st.holder];
    x.best = Math.max(x.best, b - st.since);
    if (countOf(st, b) >= st.rules.holdBells) { st.reach = { bell: b, nations: [st.holder] }; st.log.push({ bell: b, kind: 'founded', nation: st.holder }); }
  }
  return { holder: st.holder, since: st.since, founded: st.reach };
}

/** Turns the holder has stood on it (0 when nobody holds it): the clock of the AI's contests, which come from the planting on. */
export const heldOf = (st, b) => (st.holder === null || st.since === null ? 0 : Math.max(0, b - st.since));
/** The bell a hold planted at `since` counts from: never before turn `countFrom` of the match. */
export const countStart = (st, since) => Math.max(since, (st.start ?? 0) + (st.rules?.countFrom ?? 0));
/** Turns of the hold that count toward `holdBells` now (0 when nobody holds it, and before the count begins). */
export const countOf = (st, b) => (st.holder === null || st.since === null ? 0 : Math.max(0, b - countStart(st, st.since)));

/**
 * A staging tile on the way (pure): `path` = the hexes from the host to the marker (inclusive), `steps` the most a march
 * may walk. → the hex `steps` along (the marker itself when it is within reach), or null without a path.
 */
export function legOf(path, steps = 32) {
  if (!Array.isArray(path) || path.length < 2) return null;
  return path[Math.min(path.length - 1, steps)];
}

/** What the page's goal card reads (inside GET /h/demo/goal): the marker, who holds it and how long; the player's own log. */
export function recordOf(st, player, b) {
  return { rules: { ...st.rules }, start: st.start, marker: st.marker ? { p: st.marker.p, q: st.marker.q, tile: st.marker.tile, hex: { ...st.marker.hex } } : null,
    holder: st.holder, held: countOf(st, b), since: st.since, reach: st.reach,
    mine: isNation(player) ? { ...st.nations[player] } : null,
    recent: st.log.filter(x => x.kind !== 'founded').slice(-6).map(x => ({ ...x })) };
}
