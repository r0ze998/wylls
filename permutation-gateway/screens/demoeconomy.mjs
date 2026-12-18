// The walletless demo's ECONOMY win path (item ㉑, owner r0ze 2026-11-30 09:27: "economy = great work: a nation hauls
// materials by caravan to build a great work; first to complete wins; raiding caravans becomes war"; proposal
// items-21-22 §3 ㉑, design 01 §4.3). PURE: no world, no clock, no DOM — liveworld.mjs (option `economy`) owns the state
// object, says where the hosts stand and pays/loots the villages; these functions judge.
//
// The rule (demo only; nothing of it is in the program — the proposal's first slice: "a demo-only input, as the traveler"):
//   the work      Every nation has ONE great-work site (placed with the world, in the province of its flag castle; Q-ECO-2).
//                 The work needs `cost` of wood, stone and gold (design 01 §4.3's 20,000 : 15,000 : 5,000, compressed).
//                 The first nation whose site holds the whole cost has COMPLETED it and wins by economy. Like a world
//                 wonder of Civ VI / Unciv (`WonderAlreadyBuilt`): one completion ends the race for everyone.
//   the caravan   Materials reach a site only by caravan (Freeciv's "Help Wonder": a caravan unit carries its shields into
//                 the wonder of the city it reaches). One press loads up to `capacity` units from the village — the
//                 material the work lacks most first (the proposal's AI rule "the most-lacking material", used for the
//                 player's load too: Q-ECO-4) — and the caravan walks the shortest passable path to the site, `speed`
//                 tiles a turn, visible to everyone on the map. At most `maxOnRoad` caravans of a nation on the road.
//                 On arrival its whole cargo is added to the site (never more than the cost: the rest goes back to
//                 nobody — it is not sent, `loadOf` never loads more than the work still lacks after the caravans on the road).
//   the raid      A caravan passing within `reach` tiles of a rival nation's standing host (≥ `raidMinTroops`) is TAKEN,
//                 unless a host of its own nation (≥ `raidMinTroops`) stands within `reach` of that same tile (an escort).
//                 Half the cargo (`lootBps`) goes to the raiding host's village, the rest is lost (Civ V/VI: a military unit at war that reaches a
//                 trade unit plunders it and gains its value; Freeciv civ2civ3 "Capture Units"; a civilian stacked with a
//                 military unit is protected). Taken cargo never counts for the work (design 01 §4.3). Hosts on the march
//                 are on no tile (the program's transit) and raid nothing. (Q-ECO-3)
//   the AI        A nation that favours economy (demowin.mjs NATION_PATHS) sends a caravan whenever its village can load
//                 `aiMinLoad` and it has a free road slot; it starts with `quarries` extra Quarries (as the science AIs'
//                 Libraries). Once the player's work is `raidFrom` done, rival nations ambush the player's caravan road
//                 (liveworld.mjs econStep, Q-ECO-6).
// Numbers: DEMO_ECONOMY below (demo/goal-playtest.mjs --economy; Q-ECO-1).
import { DIRECTIONS, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

export const NATIONS = 6;
/** The materials of the work, as rules.mjs RES indices (Wood, Stone, Gold) and keys. */
export const MATERIALS = Object.freeze([Object.freeze({ res: 1, key: 'wood' }), Object.freeze({ res: 2, key: 'stone' }), Object.freeze({ res: 5, key: 'gold' })]);

/** The demo's numbers (a change here changes every save: the world bundle's id changes with it). */
export const DEMO_ECONOMY = Object.freeze({
  /** Whole units of each material the work needs: wood, stone, gold (design 01: 20,000 / 15,000 / 5,000 = 4 : 3 : 1, here × 175 [provisional]). */
  cost: Object.freeze([700, 525, 175]),
  /** Units one caravan carries, all materials together. */
  capacity: 240,
  /** A nation's caravans on the road at once. */
  maxOnRoad: 2,
  /** Tiles a caravan walks a turn (as the travelers). */
  speed: 3,
  /** Tiles from a standing host within which it raids (or escorts) a passing caravan. */
  reach: 1,
  /** Troops a host needs to raid or to escort. */
  raidMinTroops: 50,
  /** The least load an AI sends. */
  aiMinLoad: 120,
  /** The share of its village's production an AI nation that favours economy puts into the work (its stock at the start
   *  counts whole); the rest it keeps for its village. */
  aiShareBps: 5_000,
  /** Extra Quarries of an AI nation that favours economy. */
  quarries: 1,
  /** The share of a taken cargo the raider's village gets (the rest is lost in the fight). */
  lootBps: 5_000,
  /** The share of the player's work done from which rivals ambush its road; every `raidEvery` turns; `raidTroops` a host. */
  raidFrom: 0.5, raidEvery: 10, raidTroops: 150,
});

/**
 * (econ-levers, owner r0ze 2026-12-08 Q-FRWP-1 (b): PLAYER-ONLY levers for the economy path, measured before any ships)
 * Every lever is OFF unless the world is made with `economy: { levers: ['fast', …] }` (goal-playtest --levers …, the
 * page's `?econ-lever=` for a browser smoke). Each applies to the human player's nation only (`st.levers.player`, set when
 * the player joins); the AI nations' caravans, raids and works are untouched.
 * (econ-escort, owner r0ze 2026-12-08 09:30 Q-EL-1/2: `escort:200` is ON for the player — PLAYER_LEVERS below, which
 *  liveworld.mjs gives every world with the economy path, the page's included — and the goal card says so. fast / share /
 *  haul stay OFF (measurement only). `--levers none` / `?econ-lever=none` turn every lever off for a comparison.)
 *   fast    the player's caravans walk `speed` tiles a turn (Civ VI's trade-route roads; Unciv unit movement bonus)
 *   escort  the player's caravans cannot be taken, and a rival host on the road does not block them (Civ V/VI: a
 *           civilian stacked with a military unit is protected; here the escort is free). `escort:N`: only a rival host
 *           of N troops or more takes (or blocks) them — raiding stays war, small hosts no longer stop the road
 *   share   what a player's caravan delivers counts `bps`/10,000 toward the work (Unciv Difficulties.json
 *           `buildingCostModifier`, which also cheapens the human's wonders; Civ VI Corvée +15 % toward wonders)
 *   haul    the player's caravans carry `capacity` and `maxOnRoad` may be on the road at once
 */
export const LEVERS = Object.freeze({
  fast: Object.freeze({ speed: 6 }),
  escort: Object.freeze({ minTroops: null }),
  share: Object.freeze({ bps: 12_500 }),
  haul: Object.freeze({ capacity: 360, maxOnRoad: 3 }),
});
/** The levers every live world gives the player (econ-escort, owner Q-EL-1/2): caravans that armies under 200 cannot take or stop. */
export const PLAYER_LEVERS = Object.freeze(['escort:200']);
/** The number a lever reads from `name:N` (speed, minTroops, bps, capacity). */
const LEVER_ARG = Object.freeze({ fast: 'speed', escort: 'minTroops', share: 'bps', haul: 'capacity' });
/** `['fast', 'escort:200', …]` or `'fast,share'` → `{fast: {...}, …}` (unknown names are dropped); `player` is set on join. */
export function leversOf(list) {
  const on = {};
  for (const x of Array.isArray(list) ? list : String(list ?? '').split(',')) {
    const [k, v] = String(x).trim().split(':');
    if (!Object.hasOwn(LEVERS, k)) continue;
    on[k] = { ...LEVERS[k], ...(v !== undefined && Number.isInteger(Number(v)) && Number(v) > 0 ? { [LEVER_ARG[k]]: Number(v) } : {}) };
  }
  return { player: null, on };
}
// (online-match) `st.levers.people`: an online match's people (a Set) — every person's caravans get the levers, the same on
// every browser (the viewer differs per browser). Absent in a solo war: the one player's, as before.
const leverFor = (st, nation) => !!st.levers && (st.levers.people ? st.levers.people.has(nation) : st.levers.player !== null && nation === st.levers.player);
const leverOn = (st, nation, k) => leverFor(st, nation) && !!st.levers.on[k];
/** The rules that apply to `nation`'s caravans: the player's with its levers on, everyone else's as they are. */
export function rulesFor(st, nation) {
  const R = st.rules;
  if (!leverFor(st, nation)) return R;
  const L = st.levers.on;
  return { ...R, ...(L.fast ? { speed: L.fast.speed } : {}), ...(L.haul ? { capacity: L.haul.capacity, maxOnRoad: L.haul.maxOnRoad } : {}) };
}
/** (lever `share`) A caravan's cargo as it counts toward the work: × `bps`/10,000 for the player, else as it is. */
const creditOf = (st, nation, k) => (leverOn(st, nation, 'share') ? Math.floor((k * st.levers.on.share.bps) / 10_000) : k);
/** (lever `escort`) Whether a rival host of `troops` cannot take (or block) `nation`'s caravans: every host, or one under `minTroops`. */
export const escorted = (st, nation, troops = Infinity) => leverOn(st, nation, 'escort') && (st.levers.on.escort.minTroops === null || troops < st.levers.on.escort.minTroops);

const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const sum = a => a.reduce((x, y) => x + y, 0);

/** A fresh state: `sites` = `[{nation, p, q, tile, hex}]` (one a nation, the world places them); nothing delivered. */
export function createEconomy(rules = DEMO_ECONOMY, sites = []) {
  const { levers = null, ...base } = rules;
  return { rules: { ...base, cost: [...base.cost] }, levers: levers ? leversOf(levers) : null, start: null, sites: sites.map(s => ({ ...s })),
    nations: Array.from({ length: NATIONS }, () => ({ delivered: MATERIALS.map(() => 0), doneAt: null, sent: 0, taken: 0, raided: 0 })), caravans: [], seq: 0, log: [] };
}

/** What a nation's work still lacks of each material, after what is delivered and what its caravans on the road carry. */
export function lackOf(st, nation) {
  const x = st.nations[nation], road = st.caravans.filter(c => c.nation === nation && c.state === 'road');
  return st.rules.cost.map((c, i) => Math.max(0, c - x.delivered[i] - sum(road.map(r => creditOf(st, nation, r.cargo[i])))));
}

/**
 * A caravan's load: up to `capacity` units from `stores` (whole units, [wood, stone, gold]), never more than `lack` of a
 * material; the material lacking most (as a share of its cost) first, then the next. → [wood, stone, gold].
 */
export function loadOf(rules, lack, stores) {
  const out = MATERIALS.map(() => 0);
  let room = rules.capacity;
  const order = MATERIALS.map((_, i) => i).sort((a, b) => lack[b] / rules.cost[b] - lack[a] / rules.cost[a] || a - b);
  for (const i of order) {
    const k = Math.max(0, Math.min(room, lack[i], Math.floor(stores[i] ?? 0)));
    out[i] = k; room -= k;
    if (room <= 0) break;
  }
  return out;
}

/** What the raider's village gets of a taken cargo: `lootBps` of each material, rounded down. */
export const lootOf = (rules, cargo) => cargo.map(k => Math.floor((k * rules.lootBps) / 10_000));

/** Turns a caravan takes on a path of `n` hexes (both ends included). */
export const walkTurns = (rules, n) => Math.max(1, Math.ceil((n - 1) / rules.speed));

/**
 * Send a caravan: `{nation, from: {p, q, tile}, path: [hex], stores: [w, s, g], bell}` → `{ok: true, caravan, cargo}` or
 * `{ok: false, code}` (in this order: NotStarted, BadData, Done, NoPath, OnRoad, Empty). The caller takes `cargo` from the
 * village's stores.
 */
export function send(st, { nation, from, path, stores, bell }) {
  if (st.start === null) return { ok: false, code: 'NotStarted' };
  if (!isNation(nation) || !Number.isInteger(bell)) return { ok: false, code: 'BadData' };
  if (st.nations[nation].doneAt !== null || reachedOf(st).length) return { ok: false, code: 'Done' };
  if (!Array.isArray(path) || path.length < 2) return { ok: false, code: 'NoPath' };
  const R = rulesFor(st, nation);
  if (st.caravans.filter(c => c.nation === nation && c.state === 'road').length >= R.maxOnRoad) return { ok: false, code: 'OnRoad' };
  // (lever `share`: the player loads only what the work still lacks once its cargo counts higher)
  const lack = lackOf(st, nation).map(k => (leverOn(st, nation, 'share') ? Math.ceil((k * 10_000) / st.levers.on.share.bps) : k));
  const cargo = loadOf(R, lack, stores ?? []);
  if (!sum(cargo)) return { ok: false, code: 'Empty' };
  const c = { id: ++st.seq, nation, from: { ...from }, path: path.map(h => ({ q: h.q, r: h.r })), cargo, depart: bell, arrive: bell + walkTurns(R, path.length), at: -1, state: 'road', end: null, by: null, ...(R.speed !== st.rules.speed ? { speed: R.speed } : {}) };
  st.caravans.push(c);
  st.nations[nation].sent++;
  st.log.push({ bell, kind: 'send', nation, caravan: c.id, cargo: [...cargo], arrive: c.arrive });
  return { ok: true, caravan: c, cargo: [...cargo] };
}

/** Where a caravan stands at bell b: its index along the path (0 = the village, last = the site). */
// (path-map-changes, demomapchanges.mjs: a caravan sent with highways on its road carries `cum`, the cumulative step cost
//  along its path — a highway step costs less — and walks its speed of that a turn; without `cum`, one tile a step as before.
//  econ-levers: a caravan's own `speed` (the player's `fast` lever) before the rules' speed)
export const indexAt = (st, c, b) => {
  const speed = c.speed ?? st.rules.speed;
  if (!Array.isArray(c.cum)) return Math.max(0, Math.min(c.path.length - 1, (b - c.depart) * speed));
  const budget = Math.max(0, (b - c.depart) * speed);
  let i = 0;
  while (i + 1 < c.cum.length && c.cum[i + 1] <= budget + 1e-9) i++;
  return i;
};

/**
 * The judgement of bell b: every caravan on the road walks to its place at b, tile by tile; on each tile it is raided as
 * the rule says (`hostsNear(hex, reach)` → `[{nation, troops, host}]`, the standing hosts within `reach` tiles of the
 * hex, from the world); a caravan at its site delivers. Then the completions: a nation whose site holds the cost
 * completes at b. → `{taken: [{caravan, by, host}], delivered: [caravan], done: [nation]}`. Idempotent for one bell.
 */
export function step(st, b, hostsNear) {
  const out = { taken: [], delivered: [], done: [] };
  if (st.start === null) return out;
  const R = st.rules;
  for (const c of st.caravans.filter(x => x.state === 'road').sort((x, y) => x.id - y.id)) {
    const to = indexAt(st, c, b);
    for (let i = c.at + 1; i <= to; i++) {
      const near = hostsNear(c.path[i], R.reach).filter(h => h.troops >= R.raidMinTroops);
      const rivals = near.filter(h => h.nation !== c.nation && !escorted(st, c.nation, h.troops)), escort = near.some(h => h.nation === c.nation);
      c.at = i;
      if (rivals.length && !escort) {
        const by = [...rivals].sort((x, y) => y.troops - x.troops || x.nation - y.nation)[0];
        c.state = 'taken'; c.end = b; c.by = by.nation;
        st.nations[c.nation].taken++; st.nations[by.nation].raided++;
        st.log.push({ bell: b, kind: 'taken', nation: c.nation, caravan: c.id, by: by.nation, host: by.host ?? null, cargo: [...c.cargo], tile: { ...c.path[i] } });
        out.taken.push({ caravan: c, by: by.nation, host: by.host ?? null });
        break;
      }
    }
    if (c.state === 'road' && c.at === c.path.length - 1) {
      const x = st.nations[c.nation];
      c.cargo.forEach((k, i) => { x.delivered[i] = Math.min(R.cost[i], x.delivered[i] + creditOf(st, c.nation, k)); });
      c.state = 'arrived'; c.end = b;
      st.log.push({ bell: b, kind: 'delivered', nation: c.nation, caravan: c.id, cargo: [...c.cargo] });
      out.delivered.push(c);
    }
  }
  for (let n = 0; n < NATIONS; n++) {
    const x = st.nations[n];
    if (x.doneAt === null && x.delivered.every((k, i) => k >= R.cost[i])) { x.doneAt = b; out.done.push(n); st.log.push({ bell: b, kind: 'done', nation: n }); }
  }
  return out;
}

/** The nations that completed their work at the earliest bell (a same-bell completion ties — demowin.mjs firstWin). */
export function reachedOf(st) {
  const done = st.nations.map((x, n) => ({ n, b: x.doneAt })).filter(x => x.b !== null);
  if (!done.length) return [];
  const b = Math.min(...done.map(x => x.b));
  return done.filter(x => x.b === b).map(x => ({ nation: x.n, bell: b }));
}

/** A nation's share of the work done, 0..1 (delivered only). */
export const shareOf = (st, n) => sum(st.nations[n].delivered) / sum(st.rules.cost);

/**
 * What the page reads (the goal record's `economy`): the rules, every site with its nation's share done (a site is
 * a building in plain sight), the player's own delivered/lacking numbers, every caravan on the road (where it is now,
 * its nation and load — caravans are seen on the map — and its `route`: the tiles ahead of it to its site, for the page's
 * drawing only, path-economy), and the player's last caravans' fates.
 */
export function recordOf(st, player, b) {
  const mine = isNation(player) ? st.nations[player] : null;
  const own = isNation(player) ? rulesFor(st, player) : st.rules;
  return { rules: { ...own, cost: [...own.cost] }, ...(st.levers && Object.keys(st.levers.on).length ? { levers: Object.keys(st.levers.on) } : {}), ...(st.levers?.on.escort ? { escort: st.levers.on.escort.minTroops } : {}), start: st.start, materials: MATERIALS.map(m => m.key),
    sites: st.sites.map(s => ({ nation: s.nation, p: s.p, q: s.q, tile: s.tile, share: Math.round(shareOf(st, s.nation) * 1000) / 1000, done: st.nations[s.nation].doneAt })),
    delivered: mine ? [...mine.delivered] : null, lack: mine ? lackOf(st, player) : null, onRoad: mine ? st.caravans.filter(c => c.nation === player && c.state === 'road').length : 0,
    sent: mine?.sent ?? 0, taken: mine?.taken ?? 0, raided: mine?.raided ?? 0,
    caravans: st.caravans.filter(c => c.state === 'road').map(c => { const i = indexAt(st, c, b); return { id: c.id, nation: c.nation, hex: { ...c.path[i] }, load: sum(c.cargo), cargo: c.nation === player ? [...c.cargo] : null, arrive: c.arrive, dest: { ...c.path.at(-1) }, route: c.path.slice(i).map(h => ({ q: h.q, r: h.r })) }; }),
    recent: st.log.filter(x => (x.kind === 'taken' && (x.nation === player || x.mine === true)) || (x.kind === 'delivered' && x.nation === player)).slice(-6).map(x => ({ ...x, cargo: [...x.cargo] })) };
}

/** The standing hosts near a hex, from a list `[{hex, nation, troops, host}]`: within `reach` tiles. Pure helper for the world. */
export function nearFrom(list) {
  return (hex, reach) => list.filter(h => hexDistance(h.hex.q, h.hex.r, hex.q, hex.r) <= reach);
}

/** The shortest path on `open` (a Set of "q,r") avoiding nothing else — travelers.mjs pathBetween's twin, kept here so the economy bundle is self-contained. */
export function pathOn(open, a, b) {
  const hk = h => `${h.q},${h.r}`, start = hk(a), goal = hk(b);
  if (!open.has(start) || !open.has(goal)) return null;
  const prev = new Map([[start, null]]), queue = [a];
  for (let i = 0; i < queue.length; i++) {
    const h = queue[i];
    if (hk(h) === goal) break;
    for (const [dq, dr] of DIRECTIONS) { const n = { q: h.q + dq, r: h.r + dr }, k = hk(n); if (!open.has(k) || prev.has(k)) continue; prev.set(k, h); queue.push(n); }
  }
  if (!prev.has(goal)) return null;
  const out = [];
  for (let h = b; h; h = prev.get(hk(h))) out.push(h);
  return out.reverse();
}
