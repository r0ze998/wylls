// The walletless demo's PATH MAP CHANGES (owner r0ze 2026-12-08 07:02, inbox 2026-12-08-0702-r0ze-path-actions-change-map.md:
// 「それによってマップの何かが動いたり新しいタイルが出て機能が増えたりした方がいい」): each win path's action leaves a LASTING,
// FUNCTIONAL change on the map, not only a passing effect. OFF unless liveworld.mjs gets `mapChanges` (default false;
// the PAGE turns it on by default since pmc-enable — owner r0ze 2026-12-08 10:07: ON, highway 1.5x — and off with
// `?mapchanges=0`). The numbers below are the measured proposals (reports/path-map-changes-spec.md, Q-PMC-1..n) that
// r0ze turned on. PURE: no world, no clock, no DOM — liveworld.mjs owns the state object, says what stands
// where and pays the villages; these functions decide which tiles change and what each one gives.
//
//   science      LEARNING QUARTER — every tile next to (`quarterRadius`) a nation's standing Library tile is a learning
//                quarter tile of that nation (drawn on the map). Each OTHER building tile of the nation inside the quarter
//                adds `quarterScience` science an hour to the village (at most `quarterMax` a village): the Library lifts
//                its neighbours, as Civ VI's Campus / Humankind's Research Quarter take adjacency. The Library itself
//                GROWS one stage per tech its nation knows (stage 1 + known, drawn bigger); with `stageScience` > 0 each
//                stage adds that much science an hour per Library tile (proposed 0: the stage is visual, Q-PMC-2).
//   economy      HIGHWAY — every tile of a road a caravan ARRIVED over counts one passage (any nation's: a road is a map
//                feature everyone uses); at `highwayAfter` passages the tile becomes a highway, where a caravan's step
//                costs `highwayCost` of a normal step (caravans sent later walk it faster). Civ VI's trade routes lay
//                roads under them; Anno's paved roads speed carts. The finished great work stays as a WONDER tile on
//                its site and gives its nation `wonderGold` gold an hour from then on.
//   exploration  FINDS — the first time any nation plants a claim on the unexplored marker, `ruins` ruins and `veins`
//                gold veins appear on free passable tiles `findRing` tiles from it (in plain sight: the marker's land is
//                charted). A ruin is EXCAVATED once, by the first nation with a host of `findMinTroops` standing alone on
//                it after a turn's resolve: its village gets `ruinCache` (Polytopia's ruins, freeciv's huts, Unciv's
//                Ruins.json: a one-time reward for reaching it). A vein is HELD by a nation whose host of `findMinTroops`
//                stood alone on it `veinHold` turns in a row; its holder's village gets `veinGold` gold an hour while it
//                holds it (another nation holding it as long takes it over). The nation HOLDING the marker counts as
//                standing on every find within `holderReach` tiles of it (its expedition surveys the land around it):
//                measured, a player who left the marker to fetch the finds lost the hold (exploration wins 95 → 18 of
//                120 with `holderReach` 0), so the proposal lets the holder take them without leaving (Q-PMC-6).
//   diplomacy    TRADE POST — a truce made between two nations (a mediation) puts a trade post on the middle tile of
//                the road between their villages. While it stands, each of the two nations' villages gets `postGold` gold
//                an hour (and, with `postFavour` > 0, its mediator earns that favour every `postFavourEvery` turns).
//                A new war between the pair (demodiplo.mjs warsOf lists them again) razes it. (Civ VI's trading
//                posts, Polytopia's embassies: peace that pays both sides.)
import { hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

export const NATIONS = 6;
/** Turns a world hour holds (a turn is 600 world seconds: liveworld econStep's `rate * 600 / 3600`). */
export const TURNS_AN_HOUR = 6;

/** The proposed numbers (Q-PMC-*). A change here changes every save made with the flag on. */
export const DEMO_MAP_CHANGES = Object.freeze({
  // science
  /** The Library's stage is drawn (1 + techs known); `stageScience` science an hour a stage beyond the first. 0 = the stage is
   *  visual only: measured, 1 made the AI science nations win the castle players' games (111 → 93 of 120; Q-PMC-2). */
  quarterRadius: 1, quarterScience: 1, quarterMax: 6, stageScience: 0,
  // economy
  /** A highway step costs `highwayCost` of a normal step: 2/3 = caravans 1.5x as fast on it (owner 2026-12-08 09:30 asked for 1.5x
   *  instead of 2x = 0.5; measured in reports/pmc-remeasure.md: the 2x run let Fjordal's last caravans finish the great work on
   *  the same turn as a science win = 77 ties). r0ze 10:07 turned it on at 1.5x (Q-PMC-3). */
  highwayAfter: 4, highwayCost: 2 / 3, wonderGold: 3,
  // exploration
  ruins: 2, veins: 1, findRing: Object.freeze([2, 3]), findMinTroops: 50, veinHold: 3, veinGold: 5, aiFindTroops: 100,
  /** The marker's holder surveys the finds within this many tiles of the marker as if it stood on them (0: a host must stand on the find). */
  holderReach: 3,
  /** A ruin's one-time cache to the excavating nation's village: whole units by resource key. */
  ruinCache: Object.freeze({ wood: 120, stone: 120, gold: 40, science: 20 }),
  // diplomacy
  postGold: 3,
  /** Favour the MEDIATOR of a standing post's truce earns every `postFavourEvery` turns (0: none — Q-PMC-8 (b)). */
  postFavour: 0, postFavourEvery: 10,
});

const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const hk = h => `${h.q},${h.r}`;

/** A fresh state (the world fills it as things happen). */
export function createMapChanges(rules = DEMO_MAP_CHANGES) {
  return { rules: { ...rules, findRing: [...rules.findRing], ruinCache: { ...rules.ruinCache } }, passes: new Map(), highways: new Map(), wonders: [], finds: [], posts: [], seq: 0, log: [] };
}

// ------------------------------------------------------------------ science: the learning quarter
/**
 * A village's learning quarter (pure): `plots` = its plots `[{item, hq, hr | p,q,tile, standing}]` with `hex` given,
 * `library` = the Library item, `known` = techs its nation knows. → `{libraries: [hex], quarter: [hex], fed: [hex],
 * stage, science}` — `science` = units an hour the quarter and the Libraries' stages add to the village.
 */
export function quarterOf(rules, plots, { library = 5, known = 0 } = {}) {
  const standing = (plots ?? []).filter(x => x.standing && x.hex);
  const libs = standing.filter(x => x.item === library).map(x => x.hex);
  if (!libs.length) return { libraries: [], quarter: [], fed: [], stage: 0, science: 0 };
  const libKeys = new Set(libs.map(hk)), q = new Map();
  for (const l of libs) for (let dq = -rules.quarterRadius; dq <= rules.quarterRadius; dq++) for (let dr = -rules.quarterRadius; dr <= rules.quarterRadius; dr++) {
    const h = { q: l.q + dq, r: l.r + dr };
    if (hexDistance(h.q, h.r, l.q, l.r) > rules.quarterRadius || hexDistance(h.q, h.r, l.q, l.r) === 0 || libKeys.has(hk(h))) continue;
    q.set(hk(h), h);
  }
  const fed = [...new Map(standing.filter(x => x.item !== library && q.has(hk(x.hex))).map(x => [hk(x.hex), x.hex])).values()];
  const stage = 1 + Math.max(0, known | 0);
  const science = Math.min(rules.quarterMax, fed.length * rules.quarterScience) + libs.length * (stage - 1) * rules.stageScience;
  return { libraries: libs, quarter: [...q.values()], fed, stage, science };
}

// ------------------------------------------------------------------ economy: highways and wonders
/** A caravan arrived over `path` (hexes, both ends included): every tile between the ends counts one passage; → the tiles that became highways now. */
export function countPassage(st, path, bell, nation = null) {
  const out = [];
  for (const h of (path ?? []).slice(1, -1)) {
    const k = hk(h), n = (st.passes.get(k) ?? 0) + 1;
    st.passes.set(k, n);
    if (n >= st.rules.highwayAfter && !st.highways.has(k)) { st.highways.set(k, { q: h.q, r: h.r, bell, nation }); out.push({ q: h.q, r: h.r }); }
  }
  if (out.length) st.log.push({ bell, kind: 'highway', tiles: out.map(h => ({ ...h })), nation });
  return out;
}
/** The cumulative step cost along `path` (index i → cost to reach i), highways at `highwayCost`. → [0, …]. */
export function stepCosts(st, path) {
  const out = [0];
  for (let i = 1; i < (path ?? []).length; i++) out.push(out[i - 1] + (st.highways.has(hk(path[i])) ? st.rules.highwayCost : 1));
  return out;
}
/** The index a caravan with cumulative costs `cum` stands on after walking `budget` steps' worth. */
export function indexOnCosts(cum, budget) {
  let i = 0;
  while (i + 1 < cum.length && cum[i + 1] <= budget + 1e-9) i++;
  return i;
}
/** Turns a walk with cumulative costs `cum` takes at `speed` tiles a turn. */
export const turnsOnCosts = (cum, speed) => Math.max(1, Math.ceil((cum.at(-1) - 1e-9) / speed));
/** The great work of `nation` finished at `site` ({p, q, tile, hex}): it stays as a wonder tile. */
export function addWonder(st, nation, site, bell) {
  if (!isNation(nation) || !site || st.wonders.some(w => w.nation === nation)) return null;
  const w = { nation, p: site.p, q: site.q, tile: site.tile, hex: { ...site.hex }, bell };
  st.wonders.push(w);
  st.log.push({ bell, kind: 'wonder', nation });
  return w;
}

// ------------------------------------------------------------------ exploration: finds
/**
 * Where the finds go (pure): `candidates` = free passable tiles `[{p, q, tile, hex}]` near the marker, `marker` = its hex.
 * Those `findRing` tiles away, farthest-apart first: each next find at least 2 tiles from those chosen, in a fixed order
 * (distance from the marker, then p, q, tile). → `[{kind, p, q, tile, hex}]` (ruins first, then veins).
 */
export function placeFinds(rules, candidates, marker) {
  const [lo, hi] = rules.findRing, want = rules.ruins + rules.veins;
  const ring = (candidates ?? []).map(c => ({ ...c, d: hexDistance(c.hex.q, c.hex.r, marker.q, marker.r) })).filter(c => c.d >= lo && c.d <= hi)
    .sort((a, b) => a.d - b.d || a.p - b.p || a.q - b.q || a.tile - b.tile);
  const chosen = [];
  for (const gap of [2, 1]) for (const c of ring) {
    if (chosen.length >= want) break;
    if (chosen.some(x => x.tile === c.tile && x.p === c.p && x.q === c.q) || chosen.some(x => hexDistance(x.hex.q, x.hex.r, c.hex.q, c.hex.r) < gap)) continue;
    chosen.push(c);
  }
  return chosen.map((c, i) => ({ kind: i < rules.ruins ? 'ruin' : 'vein', p: c.p, q: c.q, tile: c.tile, hex: { q: c.hex.q, r: c.hex.r } }));
}
/** The finds appear (once): → the new finds, or [] when they are out already. */
export function revealFinds(st, finds, bell, by) {
  if (st.finds.length || !finds?.length) return [];
  for (const f of finds) st.finds.push({ id: ++st.seq, ...f, hex: { ...f.hex }, bell, holder: null, since: null, by: null, taken: null, owner: null });
  st.log.push({ bell, kind: 'finds', by, finds: st.finds.map(f => ({ id: f.id, kind: f.kind, p: f.p, q: f.q, tile: f.tile })) });
  return st.finds;
}
/**
 * After a bell's resolve (pure): `standingAt(hex)` → the hosts on that tile `[{nation, troops}]`. A nation alone there with
 * `findMinTroops`: excavates a ruin at once (once), holds a vein (owner after `veinHold` turns in a row). → `{excavated:
 * [{find, nation}], owned: [{find, nation, from}]}`.
 */
export function judgeFinds(st, b, standingAt) {
  const out = { excavated: [], owned: [] };
  for (const f of st.finds) {
    const by = new Map();
    for (const h of standingAt(f.hex) ?? []) if (isNation(h.nation) && h.troops > 0) by.set(h.nation, (by.get(h.nation) ?? 0) + h.troops);
    const alone = by.size === 1 ? [...by][0] : null, holder = alone && alone[1] >= st.rules.findMinTroops ? alone[0] : null;
    if (f.kind === 'ruin') {
      if (f.taken === null && holder !== null) { f.taken = b; f.by = holder; st.log.push({ bell: b, kind: 'excavated', find: f.id, nation: holder }); out.excavated.push({ find: f, nation: holder }); }
      continue;
    }
    if (holder !== f.holder) { f.holder = holder; f.since = holder === null ? null : b; }
    if (f.holder !== null && f.holder !== f.owner && b - f.since >= st.rules.veinHold) {
      const from = f.owner;
      f.owner = f.holder;
      st.log.push({ bell: b, kind: 'vein', find: f.id, nation: f.owner, from });
      out.owned.push({ find: f, nation: f.owner, from });
    }
  }
  return out;
}

// ------------------------------------------------------------------ diplomacy: trade posts
/** A truce between a and c (by mediation) puts a post on `at` ({p, q, tile, hex}); one standing post a pair. → the post or null. */
export function addPost(st, a, c, at, bell, by = null) {
  if (!isNation(a) || !isNation(c) || a === c || !at) return null;
  const pair = [Math.min(a, c), Math.max(a, c)];
  if (st.posts.some(x => x.state === 'up' && x.a === pair[0] && x.b === pair[1])) return null;
  const x = { id: ++st.seq, a: pair[0], b: pair[1], by, p: at.p, q: at.q, tile: at.tile, hex: { ...at.hex }, bell, state: 'up', end: null };
  st.posts.push(x);
  st.log.push({ bell, kind: 'post', post: x.id, a: x.a, b: x.b, by });
  return x;
}
/** Razes the standing posts of the pairs at war (`wars` = `[{a, b}]`). → the razed posts. */
export function razePosts(st, wars, bell) {
  const out = [];
  for (const x of st.posts) {
    if (x.state !== 'up' || !(wars ?? []).some(w => Math.min(w.a, w.b) === x.a && Math.max(w.a, w.b) === x.b)) continue;
    x.state = 'razed'; x.end = bell;
    st.log.push({ bell, kind: 'razed', post: x.id, a: x.a, b: x.b });
    out.push(x);
  }
  return out;
}

// ------------------------------------------------------------------ income
/**
 * What every nation's village earns a TURN from the map changes now (whole units ×1000 = milli, by resource key):
 * wonders, veins and trade posts (gold), and the quarter science (given by the world: `science[nation]` units an hour).
 * → `[{gold, science}]` milli a turn, one a nation.
 */
export function incomeOf(st, science = []) {
  const out = Array.from({ length: NATIONS }, () => ({ gold: 0, science: 0 }));
  const add = (n, k, perHour) => { if (isNation(n) && perHour > 0) out[n][k] += Math.round((perHour * 1000) / TURNS_AN_HOUR); };
  for (const w of st.wonders) add(w.nation, 'gold', st.rules.wonderGold);
  for (const f of st.finds) if (f.kind === 'vein' && f.owner !== null) add(f.owner, 'gold', st.rules.veinGold);
  for (const x of st.posts) if (x.state === 'up') { add(x.a, 'gold', st.rules.postGold); add(x.b, 'gold', st.rules.postGold); }
  for (let n = 0; n < NATIONS; n++) add(n, 'science', science[n] ?? 0);
  return out;
}

/** What the page reads (the goal record's `mapChanges`): every changed tile, public (they stand on the map). */
export function recordOf(st, { quarters = [] } = {}) {
  return { rules: { ...st.rules, findRing: [...st.rules.findRing], ruinCache: { ...st.rules.ruinCache } },
    quarters: quarters.map(x => ({ nation: x.nation, stage: x.stage, science: x.science, libraries: x.libraries.map(h => ({ ...h })), quarter: x.quarter.map(h => ({ ...h })), fed: x.fed.map(h => ({ ...h })) })),
    highways: [...st.highways.values()].map(h => ({ q: h.q, r: h.r, bell: h.bell })),
    roads: [...st.passes].filter(([k]) => !st.highways.has(k)).map(([k, n]) => { const [q, r] = k.split(',').map(Number); return { q, r, passes: n }; }),
    wonders: st.wonders.map(w => ({ ...w, hex: { ...w.hex } })),
    finds: st.finds.map(f => ({ ...f, hex: { ...f.hex } })),
    posts: st.posts.filter(x => x.state === 'up').map(x => ({ ...x, hex: { ...x.hex } })),
    recent: st.log.slice(-8).map(x => ({ ...x })) };
}
