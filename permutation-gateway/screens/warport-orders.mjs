// WHAT THE SEAT MAY ORDER NOW, and what it costs and brings — for the seat at the Match Port (screens/warport.mjs).
// The page names every building, troop and technology with its price and effect, greys out what cannot be ordered and says
// what is missing, and before a march it says when the army arrives, who stands there and how many would be left. The Port
// took bare numbers (`item: 5`), named no price, and answered a wrong guess with a code. This is the page's side of it.
//
// Every entry carries `order`: the very object submit_orders takes, with the LARGEST amount possible now (a smaller one is
// possible too), and `ok`, as diplomacy.allowed does. An order the seat cannot send now is told only on request (`all`),
// with the world's `reason` and what is `short`. The world is asked, not second-guessed, wherever it can be asked without
// a trace: Build, Train and Muster by its own dry run (liveworld.mjs `dry`: nothing is written); the rest by the same
// rules it judges by.
//
// Nothing is written and nothing is ordered. PURE of files, clock and network.
import { loadOf } from './demoeconomy.mjs';
import { pactOf, peaceBits } from './demopact.mjs';
import { kernel } from './kernel.mjs';
import * as R from './rules.mjs';
import { homeOf, named, placeOf, tilesBetween } from './warport-paths.mjs';
import { BUILD_NAMES, UNIT_NAMES, safeCode } from './warport-schema.mjs';
import { GENESIS_TS, seasonRecord } from './world.mjs';
import { DEPART_STAMINA, setDepartStamina } from '../../permutation-server/web/frontier/fmarch.mjs';
import { hexDistance, TILE_OFFSETS, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { forecast } from '../../permutation-server/web/frontier/hud/forecast.mjs';
import { judgeTileClaim, nextClaimOre, sampleClaimRows } from '../../permutation-server/web/frontier/sampleland.mjs';

const RES_NAMES = Object.keys(R.RES).map(k => k.toLowerCase());
/** `[0, 80000, …]` (thousandths) → `{wood: 80}` in whole units. */
const priced = cost => Object.fromEntries(cost.map((c, i) => [RES_NAMES[i], Math.ceil(c / R.MILLI)]).filter(([, n]) => n > 0));
/** What is missing of `cost` (thousandths) in `have` (whole units): `{wood: 12}`. */
const missing = (cost, have) => Object.fromEntries(cost.map((c, i) => [RES_NAMES[i], Math.ceil(c / R.MILLI) - have[i]]).filter(([, n]) => n > 0));
/** What happens on turn N — an arrival, a battle, a caravan's load, a council meeting, the end — is in the state on turn N + 2 at the latest (the world judges a turn once nothing can still arrive in it). */
const SETTLES = 2;
/** The first building of all is up in a minute of the world's time (liveworld.mjs Build, `intro`). */
const FIRST_BUILD_SECS = 60;

/** What a unit is good for, as the page's rulebook says it (hud/rulebook.mjs UNIT_STATS, BEATS): class, strength of one troop, the class it beats. */
export const UNIT_FACTS = Object.freeze([
  ['melee', 10, 'mounted'], ['ranged', 10, 'melee'], ['mounted', 10, 'ranged'], ['melee', 22, 'mounted'], ['ranged', 22, 'melee'], ['mounted', 22, 'ranged'], ['scout', 0, null],
].map(([cls, strength, beats]) => Object.freeze({ cls, strength, beats })));

/** `{live, seat, posted, ways, sent}` (`ways`: createPaths' reading; `sent`: where the seat's armies on their way were sent, host → `{p, q, tile, arrive}`) → the seat's orders over a summary `s` (live.summary()). */
export function createOrders({ live, seat, posted, ways, sent = new Map() }) {
  const K = kernel(), RINGS = seasonRecord().rings.map(r => ({ ring: r.d, seed: r.seed }));
  const T = b => b - posted;
  const marchCost = s => s.goal.war.rules.departStamina;

  /** The village settled to now (liveworld.mjs testPlay.kernel: a copy), and what its stores hold in whole units. */
  function village() { const k = live.testPlay.kernel(); return { k, have: k.stores.map(x => Math.max(0, Math.floor(x.value / R.MILLI))) }; }

  function builds(s, { k, have }) {
    const lots = live.plots?.() ?? null, home = homeOf(s), now = live.now();
    return BUILD_NAMES.map((name, item) => {
      const v = structuredClone(k); if (lots) v.plots = lots.plots;   // (a copy's price goes by the copies that stand)
      const o = R.buildOrder(v, item, seat), order = { kind: 'build', item };
      if (o.error) return { order, name, code: o.error };
      const q = R.enqueue(v, now, item < R.ITEM_WALLS && lots?.plots.length === 0 ? FIRST_BUILD_SECS : o.secs, o.item), spot = lots?.options?.[item]?.[0] ?? null;
      const adds = item < R.ITEM_WALLS ? { perHour: withLift({ [RES_NAMES[R.BUILDINGS[item].resource]]: R.BUILDINGS[item].perHour + (spot?.bonus ?? 0) }, spot?.lift) }
        : item === R.ITEM_WALLS ? { walls: R.WALL_STEP } : { slots: R.QUEUE_SLOTS[k.tier + 1], room: R.STORAGE_CAP[k.tier + 1] / R.MILLI, perHour: priced(R.baseProduction(k.tier + 1).map((x, i) => x - R.baseProduction(k.tier)[i])) };
      const dry = live.order('Build', { item, dry: true }, { p: home.p, q: home.q }), lack = missing(o.cost, have);
      return { order, name, cost: priced(o.cost), ...(q.doneAt ? { turns: Math.max(1, Math.ceil((q.doneAt - now) / R.BELL_SECS)) } : {}), adds, ...(spot ? { tile: { p: spot.p, q: spot.q, tile: spot.tile } } : {}),
        ...(dry.ok ? {} : { code: dry.code ?? 'Kernel', ...(Object.keys(lack).length ? { short: lack } : {}) }) };
    });
  }
  /** The gold and science a building adds to the Mints and Libraries beside it, on top of its own. */
  function withLift(perHour, lift) { for (const [r, n] of Object.entries(lift ?? {})) perHour[r.toLowerCase()] = (perHour[r.toLowerCase()] ?? 0) + n; return perHour; }

  /** Troops are paid by the started hundred and stand in the reserve at once. */
  const trains = (s, { have }) => UNIT_NAMES.map((name, unit) => {
    const one = R.trainCost(unit, 100), hundreds = Math.min(300, ...one.map((c, i) => (c > 0 ? Math.floor((have[i] * R.MILLI) / c) : Infinity)));
    let n = hundreds * 100;
    while (n > 0 && !live.order('Train', { unit, n, dry: true }, null).ok) n -= 100;   // (a hundred's price is rounded down: more hundreds can cost a little more)
    const lack = missing(one, have);
    return { order: { kind: 'train', unit, n: n || 100 }, name, per100: priced(one), ...(n ? {} : { code: live.order('Train', { unit, n: 100, dry: true }, null).code ?? 'Kernel', ...(Object.keys(lack).length ? { short: lack } : {}) }) };
  });

  /** The reserve into armies (of 100 troops or more; they take orders two turns later) and spearmen into the village's garrison. */
  function reserves(s) {
    const home = homeOf(s), out = [];
    s.me.reserve.forEach((n, unit) => {
      if (n * R.MILLI < R.MIN_HOST_TROOPS || !UNIT_NAMES[unit]) return;
      const order = { kind: 'muster', unit, troops: Math.min(n, R.MAX_HOST_TROOPS / R.MILLI), tile: home.tile }, dry = live.order('Muster', { unit, troops: order.troops, tile: home.tile, dry: true }, { p: home.p, q: home.q });
      out.push({ order, name: UNIT_NAMES[unit], ordersFrom: T(s.turn) + SETTLES, ...(dry.ok ? {} : { code: dry.code ?? 'Kernel' }) });
    });
    if (s.me.reserve[0] > 0) { const code = garrisonCode(s, s.me.reserve[0]); out.push({ order: { kind: 'garrison', delta: s.me.reserve[0] }, name: UNIT_NAMES[0], ...(code ? { code } : {}) }); }
    return out;
  }

  /** Why the village can give no order at all now (its allowance of actions, asked by a dry Harvest), or null. */
  const noOrders = s => { const home = homeOf(s), can = live.order('Harvest', { dry: true }, { p: home.p, q: home.q }); return can.ok ? null : can.code ?? 'Kernel'; };
  /** Why the world would refuse `n` spearmen for the garrison now, or null. (Garrison has no dry run: this is liveworld.mjs Garrison's own rule.) */
  function garrisonCode(s, n) {
    const home = homeOf(s), none = noOrders(s), pv = live.province(home.p, home.q), m = pv?.siteMirror[s.me.village[2]];
    if (none || !m) return none ?? 'Kernel';
    if (!R.residentOk(pv.resolvedNext, s.turn)) return 'NotResident';
    const waiting = [[m.pend0Bell, m.pend0Delta], [m.pend1Bell, m.pend1Delta]].filter(([, d]) => Number(d ?? 0) !== 0);
    if (n * R.MILLI > R.MAX_HOST_TROOPS - (m.garrison + waiting.reduce((a, [, d]) => a + Number(d), 0))) return 'Kernel';
    return waiting.length > 1 && !waiting.some(([b]) => b === s.turn) ? 'HostBusy' : null;
  }

  /** What an army can do besides marching: break up (its troops are in the reserve once the world has judged the turn), and an army of scouts looks at tiles nobody has explored (liveworld.mjs Dissolve and Explore: their own rules, they have no dry run). */
  function armies(s) {
    const none = noOrders(s), out = [];
    for (const h of s.me.hosts) {
      const at = placeOf(h), pv = live.province(at.p, at.q);
      const code = none ?? (h.state !== 1 || !pv || !R.residentOk(pv.resolvedNext, s.turn) ? 'NotResident' : s.me.marches.some(m => m.host === h.id) ? 'HostInTransit' : h.pending ? 'HostBusy' : null);
      out.push({ order: { kind: 'dissolve', host: h.id }, name: UNIT_NAMES[h.unit], reserveFrom: T(s.turn) + SETTLES, ...(code ? { code } : {}) });
      if (h.unit !== R.SCOUT) continue;
      const o = TILE_OFFSETS[at.tile], near = TILE_OFFSETS.map((x, tile) => ({ tile, far: hexDistance(o.q, o.r, x.q, x.r) })).filter(x => x.far <= 1), left = near.filter(x => !((pv?.exploredMask ?? 0n) >> BigInt(x.tile) & 1n)).sort((a, b) => a.far - b.far || a.tile - b.tile);
      const tiles = (left.length ? left : near).slice(0, 2).map(x => x.tile), why = code ?? (s.me.explore ? 'HostBusy' : left.length ? null : 'Explored');
      out.push({ order: { kind: 'explore', host: h.id, n: tiles.length, tiles }, works: [Math.min(tiles.length, s.me.floorLeft ?? 0) * R.WORKS_EXPLORE, tiles.length * R.WORKS_EXPLORE], ...(why ? { code: why } : {}) });
    }
    return out;
  }

  /** The first turn an army can march on (null: it is on the way, being formed or not settled where it arrived). */
  function marchFrom(h, s) {
    if (h.state !== 1 || h.pending || s.me.marches.some(m => m.host === h.id)) return null;
    return T(s.turn + Math.max(0, h.readyBell - s.turn, marchCost(s) - h.stamina));
  }
  /** The turn one march from `a` to `b` arrives on, or null when no march reaches it (the world's own planner and lead). */
  function arrival(a, b, unit, s) {
    const plan = K.call('plan_path', { start: tileHex(a.p, a.q, a.tile), dest: tileHex(b.p, b.q, b.tile), unit, blocked: [], seeds: RINGS });
    if (!plan.ok || !plan.value || !plan.value.dirs.length || plan.value.dirs.length > R.MAX_PATH_STEPS) return null;
    const early = K.call('earliest_arrival_bell', { genesis_ts: GENESIS_TS, depart_ts: Math.floor(live.now()), secs: R.travelSecs(seat, plan.value.secs) }).value;
    return Math.max(s.turn + R.MIN_ARRIVAL_LEAD_BELLS, early);
  }
  /**
   * Why the world would turn an army that arrives at `dest` on bell `arrive` back unfought, with half its troops gone, or
   * null. It says so only when the army is there; the page refuses these before it sends (fmarch.mjs checkMarch
   * `arrivalTaken`, owner Q-LP70-1 (a)). One army of the seat's may arrive in a province on a turn, and a village under
   * its shield (or one that marches from under its own) takes no army of another nation: in the War, all of them.
   */
  function barred(dest, arrive, s) {
    if (s.me.marches.some(m => { const to = sent.get(m.host); return to && to.arrive === m.arriveBell && to.arrive === arrive && to.p === dest.p && to.q === dest.q; })) return 'ArrivalTaken';
    const pv = live.province(dest.p, dest.q), m = pv?.siteMirror[pv.sites.indexOf(dest.tile)];
    return m?.state === 1 && m.faction !== seat && Math.max(m.shieldUntilBell, s.me.shieldUntilBell) > arrive ? 'Shielded' : null;
  }
  /** The same for a march of army `h` sent now (null too when it cannot march now: the world says why). */
  function turnedBack(h, dest, s) {
    if (s.me.marches.length >= R.TRANSIT_SLOTS) return null;
    const arrive = marchFrom(h, s) === T(s.turn) ? arrival(placeOf(h), dest, h.unit, s) : null;
    return arrive === null ? null : barred(dest, arrive, s);
  }
  /** The two barbarian camps nearest the village that a march from it reaches. */
  function camps(s) {
    const home = homeOf(s), out = [];
    for (let p = home.p - 2; p <= home.p + 2; p++) for (let q = home.q - 2; q <= home.q + 2; q++) {
      const c = live.province(p, q)?.camp;
      if (c?.state === 1) out.push({ p, q, tile: c.tile, troops: c.troops });
    }
    return out.sort((a, b) => tilesBetween(home, a) - tilesBetween(home, b)).slice(0, 2);
  }
  /** The places a march is for: the castles, the marker (or the next stop on the way), the village's own road when it is blocked, the camps, home. */
  function goals(s) {
    const x = s.goal.exploration, blocked = s.goal.economy?.roads?.find(r => r.own)?.blocked ?? [];
    return [...s.goal.castles.map(c => ({ to: 'castle', nation: c.nation, holder: c.holder, dest: c })), ...(x?.marker ? [{ to: 'marker', dest: x.marker }] : []), ...(x?.legs ?? []).filter(l => l.last === false).map(l => ({ to: 'stop', dest: l })),
      ...blocked.map(b => ({ to: 'road', nation: b.nation, dest: b })), ...camps(s).map(c => ({ to: 'camp', camp: c.troops, dest: c })), { to: 'home', dest: homeOf(s) }];
  }
  /** The pact the seat will be in with nation `n` when the army arrives (they do not fight; a partner's castle stays its holder's: pactworld.mjs `held`), or null. */
  const partner = (n, arrive, s) => (n === seat || !Number.isInteger(n) ? null : pactOf(s.goal.pact, seat, n, arrive));
  /** Who would stand against the army, and how many of it would be left, as the page's march card says before the march is sent. */
  function fight(h, goal, arrive, s) {
    const place = goal.dest, inSight = ways.sees(place, s), pv = live.province(place.p, place.q), camp = goal.camp ?? 0;
    // (a castle out of sight: its holder's troops only, an estimate, as on the page; with no nation holding it, nothing is known)
    const guess = !inSight && goal.holder >= 0 && goal.holder < 6, others = ways.standing(place, s, goal.holder ?? null).filter(x => x.nation !== seat);
    const foes = camp + others.filter(x => !partner(x.nation, arrive, s)).reduce((n, x) => n + x.troops, 0), friends = others.filter(x => partner(x.nation, arrive, s)).map(x => x.nation);
    const told = { foes: inSight || guess || goal.camp !== undefined ? foes : null, ...(guess ? { estimate: true } : {}), ...(friends.length ? { partners: friends } : {}) };
    if (!foes || !pv || !(inSight || guess)) return told;
    // (out of sight the page counts a castle's holder only; who is at peace is told for the turn of the arrival)
    const known = { ...pv, relations: peaceBits(s.goal.pact, arrive), ...(inSight ? {} : { entries: pv.entries.filter(e => e.tile !== place.tile || e.faction === goal.holder || e.faction === seat) }) }, was = DEPART_STAMINA;
    let f;
    setDepartStamina(marchCost(s));
    try { f = forecast(K, { host: { id: h.id, unit: h.unit, troops: h.troops, staminaValue: h.stamina, staminaBell: s.turn }, dest: place, departBell: s.turn, arriveBell: arrive, stance: 0, retreat: 'never' }, known, seat); } finally { setDepartStamina(was); }
    // (`stays`: how often it then stands there; else it is thrown back and what is left of it goes home)
    return { ...told, ...(f.ok ? { left: [f.troops.min, f.troops.max], stays: Math.round(((f.fates.Stays ?? 0) / f.runs) * 100) / 100 } : {}) };
  }
  function marches(s) {
    const out = [], full = s.me.marches.length >= R.TRANSIT_SLOTS;
    for (const h of s.me.hosts) {
      if (marchFrom(h, s) !== T(s.turn)) continue;
      for (const goal of goals(s)) {
        if (tilesBetween(placeOf(h), goal.dest) === 0) continue;
        const dest = { p: goal.dest.p, q: goal.dest.q, tile: goal.dest.tile }, arrive = arrival(placeOf(h), dest, h.unit, s), entry = { order: { kind: 'march', host: h.id, dest }, to: goal.to, ...(goal.nation !== undefined ? { nation: goal.nation } : {}) };
        if (arrive === null) out.push({ ...entry, code: 'Path' });
        else {
          const code = full ? 'TransitState' : barred(dest, arrive, s);
          out.push({ ...entry, arriveTurn: T(arrive), ...fight(h, goal, arrive, s), ...(goal.to === 'castle' && partner(goal.holder, arrive, s) ? { pact: partner(goal.holder, arrive, s).kind } : {}), ...(code ? { code } : {}) });
        }
      }
    }
    return out;
  }

  function research(s, { have }) {
    return (s.goal.science?.techs ?? []).filter(t => !t.known).map(t => {
      const rest = Math.max(1, t.cost - t.pledged), amount = Math.min(rest, have[R.RES.Science]);
      return { order: { kind: 'research', tech: t.id, amount: amount || 1 }, name: t.key, learns: amount >= rest, ...(amount ? {} : { code: 'Insufficient', short: { science: 1 } }) };
    });
  }
  function caravan(s, { have }) {
    const e = s.goal.economy, road = e?.roads?.find(r => r.own);
    if (!e || e.sites.find(x => x.nation === seat)?.done) return [];
    const load = loadOf(e.rules, e.lack, [have[R.RES.Wood], have[R.RES.Stone], have[R.RES.Gold]]);
    const code = !road ? 'NoPath' : e.onRoad >= e.rules.maxOnRoad ? 'OnRoad' : load.every(n => n === 0) ? 'Empty' : null;
    return [{ order: { kind: 'caravan' }, load: named(load), ...(road ? { arriveTurn: T(s.turn) + road.turns } : {}), ...(road?.blocked.length ? { taken: true } : {}), ...(code ? { code } : {}) }];
  }
  /** The free tile nearest the village that a claim may take (the page's own list, the world's own judge), its price in ore and the food it costs an hour. */
  function land(s) {
    if (!s.land) return [];
    const home = homeOf(s), mine = s.land.tiles, provinces = [];
    for (const t of s.territory ?? []) if (Math.max(Math.abs(t.p - home.p), Math.abs(t.q - home.q), Math.abs(t.p + t.q - home.p - home.q)) <= 1) provinces.push({ p: t.p, q: t.q, province: live.province(t.p, t.q), owners: t.owners });
    const row = sampleClaimRows({ provinces, home, faction: seat, ownTiles: new Set(mine.map(x => `${x.p},${x.q},${x.tile}`)), near: { ...home, tier: s.me.tier } }).find(x => x.tile !== null);
    if (!row) return [];
    // (a tile an army or a building took on its way — `auto` — is no claim of this turn)
    const judged = judgeTileClaim({ tile: row.tile, owner: 'nobody', nearest: { home: 0 }, owned: mine.length, claimsThisTurn: mine.filter(x => x.bell === s.turn && !x.auto).length, upkeepUnpaid: s.land.unpaidSince !== null, balance: s.me.stores[R.RES.Ore] });
    return [{ order: { kind: 'territory', p: row.p, q: row.q, tile: row.tile }, cost: { ore: nextClaimOre(mine.length) }, adds: { perHour: { food: -row.upkeepMilli / R.MILLI } }, ...(judged.ok ? {} : { code: judged.code, ...(judged.code === 'Insufficient' ? { short: oreShort(s), ...harvestFirst(s) } : {}) }) }];
  }
  /** The ore the next claim lacks. The world judges a claim by the store as it was last written, not by the village settled to now. */
  const oreShort = s => { const n = nextClaimOre(s.land?.tiles.length) - s.me.stores[R.RES.Ore]; return n > 0 ? { ore: n } : {}; };
  /** `{first: 'harvest'}`: the ore for the next claim is there once the village is settled (a finished mine counts from then on). Said before the claim is sent: a refused one settles the ore without the mine, and it is lost. */
  const harvestFirst = s => (village().have[R.RES.Ore] >= nextClaimOre(s.land?.tiles.length) ? { first: 'harvest' } : {});

  /** The orders of this moment. `all`: also those that would be refused, each with its `reason`. */
  function orders(s, { all = false } = {}) {
    if (!s.me || s.goal.result) return [];
    const v = village(), list = [...builds(s, v), ...trains(s, v), ...reserves(s), ...marches(s), ...armies(s), ...research(s, v), ...caravan(s, v), ...land(s)];
    return (all ? list : list.filter(x => !x.code)).map(({ order, code, ...facts }) => ({ order, ok: !code, ...(code ? { reason: safeCode(code) } : {}), ...facts }));
  }
  /** What an order the world refused for want of stores or troops was short of: `{food: 30}`, or null when it was something else. */
  function shortOf(o, s) {
    const { k, have } = village();
    if (o.kind === 'build') { const v = structuredClone(k), lots = live.plots?.(); if (lots) v.plots = lots.plots; const b = R.buildOrder(v, o.item, seat); return b.cost ? missing(b.cost, have) : null; }
    if (o.kind === 'train') { const c = R.trainCost(o.unit, o.n); return c ? missing(c, have) : null; }
    if (o.kind === 'territory') return oreShort(s);
    if (o.kind === 'research') return o.amount > have[R.RES.Science] ? { science: o.amount - have[R.RES.Science] } : null;
    if (o.kind === 'muster' || o.kind === 'garrison') { const want = o.troops ?? o.delta, unit = o.unit ?? 0, got = s.me.reserve[unit] ?? 0; return want > got ? { [UNIT_NAMES[unit] ?? 'troops']: want - got } : null; }
    return null;
  }

  /** The numbers behind the orders (the full state only): what never changes during a match. */
  function rules(s) {
    const w = s.goal.war.rules, tier = s.me.tier;
    return {
      turns: { alliancesFrom: w.allyFrom, castleGuardsLeave: w.guardsLeaveAt, exileVote: w.exileAt, lastBell: w.lastBell, pinsLock: w.pinLock, last: w.matchBells, toldAfter: SETTLES },
      village: { slots: R.QUEUE_SLOTS[tier], room: R.STORAGE_CAP[tier] / R.MILLI, turnSecs: R.BELL_SECS },
      march: { stamina: w.departStamina, staminaMax: R.STAMINA_CAP, staminaPerTurn: 1, staminaPerFight: R.ENGAGE_STAMINA, troopsMin: R.MIN_HOST_TROOPS / R.MILLI, atOnce: R.TRANSIT_SLOTS },
      units: UNIT_NAMES.map((name, unit) => ({ unit, name, ...UNIT_FACTS[unit], per100: priced(R.trainCost(unit, 100)) })),
    };
  }
  return { orders, marchFrom, turnedBack, shortOf, rules };
}
