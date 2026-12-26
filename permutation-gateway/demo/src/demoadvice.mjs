// WHAT THE SEAT CAN ORDER NOW — and, for what it cannot order yet, in how many turns and why (lane 6, playtest problem 2:
// on 68 % of the turns the page's next step led to an order that could not be given: too little gold, both building slots
// busy, a host short of stamina, or no such button at all).
//
// The page's next-step button (demo/src/nextbtn.mjs) and the goal card's start buttons read it, so that a step which
// cannot be ordered is not offered, and the wait is said with its turns and its reason. The world is asked, not
// second-guessed: what can be ordered now is the answer of its own dry run (liveworld.mjs `dry`, nothing is written); the
// waits are the world's own village moved forward turn by turn (rules.mjs settledCopy: buildings and promotions under way
// count when they are done), as it goes when nothing else is ordered. No rule, price or record changes.
//
// PURE of clock, files and network; the demo's world only (liveworld.mjs `advice`).

/** Nothing is told of a host of scouts or settlers: they do not march to fight. */
const FIGHTS = unit => unit !== 6 && unit !== 7;

/**
 * `village`: the seat's Holding with its plots (`{tier, stores, production, upkeep, queue, …, plots, reserve}`), as the world
 * keeps it — it is copied, never written. `now` in seconds, `bell` the turn, `startOf(bell)` its first second, `left` the
 * turns the match still has. `order(name, data)` → the world's dry answer `{ok, code?}`. `hosts`: the seat's own,
 * `[{id, unit, troops, forming, busy, stamina, fromBell, readyBell}]`; `marches`: `[{host, unit, arriveBell, settles}]` (`settles`: the turn its record is free again — the
 * arrival's battle is fought and counted first, about two turns after it); `depart`: the stamina a march needs; `free`: whether another march may leave; `acts`: the turns until the world takes another order (0: now);
 * `sends`: what this page may still send before the game day turns, `{left, turns}` (`turns`: until it does), or null: no such limit.
 *
 * → `{turn, builds: [{item, ok, turns, why, res}], queue: {free, turns}, train: {ok, n, turns, why, res}, muster: {ok, n,
 *    unit}, march: {ok, host, turns, why, hosts}, hosts: {id: {ok, turns, why}}, sends: null | {left, turns}}`. `turns`: whole turns until it can be
 *    ordered (0: now), null when not before the match ends. `why`: 'queue' (every building slot is busy), 'stores' (`res`:
 *    the resource that is there last), 'forming', 'resting', 'stamina', 'road' (`turns`: until it arrives), 'result' (arrived,
 *    its turn not counted yet), 'slots' (every march record in use), 'orders' (too many orders at once, or none left to send), 'rule', 'none' (no host).
 */
export function adviceOf({ R, village, faction, now, bell, startOf, left, order, hosts = [], marches = [], depart, free = true, acts = 0, sends = null }) {
  const ahead = Math.max(0, Math.min(R.STAMINA_CAP, left)), seen = [];
  /** The village at the start of the turn `k` turns from now (0: now), when nothing more is ordered. */
  const at = k => (seen[k] ??= Object.assign(R.settledCopy(village, k === 0 ? now : startOf(bell + k)), { plots: village.plots }));
  const slotFree = v => v.queue.filter(Boolean).length < R.QUEUE_SLOTS[v.tier];
  const lacks = (v, cost) => cost.map((c, r) => (v.stores[r].value < c ? r : -1)).filter(r => r >= 0);
  /** The first turn on which `costAt(village)` is there (and a slot, for a building): `{turns, why, res}`. */
  function wait(costAt, slot) {
    let last = null;
    for (let k = 0; k <= ahead; k++) {
      const v = at(k), cost = costAt(v), full = slot && !slotFree(v), short = cost ? lacks(v, cost) : null;
      if (short && !short.length && !full) return { turns: k, why: last?.why ?? null, res: last?.res ?? null };
      last = full ? { why: 'queue', res: null } : { why: short ? 'stores' : 'rule', res: short?.[0] ?? null };
    }
    return { turns: null, why: last?.why ?? null, res: last?.res ?? null };
  }
  // (no order left: whatever the stores and the hosts say, nothing is taken before the game day turns — in a match of 75 turns, never)
  const more = sends && sends.turns <= left ? sends.turns : null, none = sends && sends.left < 1 ? { turns: more, why: 'orders', res: null } : null;
  const refused = acts > 0 ? { turns: acts, why: 'orders', res: null } : { turns: null, why: 'rule', res: null };
  const items = [...R.BUILDINGS.keys(), R.ITEM_WALLS, R.ITEM_TIER_UP];
  const builds = items.map(item => {
    if (none) return { item, ok: false, ...none, code: 'QuotaExceeded' };
    const said = order('Build', { item }), w = said?.ok ? { turns: 0, why: null, res: null } : wait(v => R.buildOrder(v, item, faction).cost ?? null, true);
    // (refused though the stores and the slots are there — too many orders at once: until the next is taken; no tile for it, a
    //  rule of its own —: no turn is promised)
    return { item, ok: !!said?.ok, ...(said?.ok || w.turns !== 0 ? w : refused), ...(said?.ok ? {} : { code: said?.code ?? null }) };
  });
  const slots = (() => { for (let k = 0; k <= ahead; k++) if (slotFree(at(k))) return { free: k === 0, turns: k }; return { free: false, turns: null }; })();
  // the troops a host is formed of are paid by the started hundred: as many hundreds as the stores pay for
  const hundred = R.trainCost(0, 100), have = at(0).stores.map(s => Math.max(0, s.value));
  let n = 100 * Math.max(0, Math.min(R.MAX_HOST_TROOPS / R.MIN_HOST_TROOPS, ...hundred.map((c, r) => (c > 0 ? Math.floor(have[r] / c) : Infinity))));
  if (acts > 0 || none) n = 0;
  while (n > 0 && !order('Train', { unit: 0, n })?.ok) n -= 100;
  const train = n > 0 ? { ok: true, n, turns: 0, why: null, res: null } : { ok: false, n: 0, ...(none ?? (w => (w.turns === 0 ? refused : w))(wait(() => hundred, false))) };
  const units = (village.reserve ?? []).map((k, unit) => ({ unit, n: k })).filter(x => FIGHTS(x.unit) && x.n >= R.MIN_HOST_TROOPS / R.MILLI).sort((a, b) => b.n - a.n);
  // (for the first minute of every turn — about a second of the player's — the province still settles the last one and takes no
  //  Muster and no march, `NotResident`. That is no wait to be told: the step went and came back at every turn, and a press in
  //  that second opened what stood behind it and dropped an unsent march. What the village and the host allow is told throughout)
  const formed = none ? null : units.find(x => (r => !!r?.ok || r?.code === 'NotResident')(order('Muster', { unit: x.unit, troops: Math.min(x.n, R.MAX_HOST_TROOPS / R.MILLI), tile: village.tile }))) ?? null;
  // ---- the hosts
  const own = hosts.filter(h => FIGHTS(h.unit)), told = {};
  /** A march: until it arrives; then until its arrival is counted — no order reaches the host before. */
  const settled = m => Math.max(1, (m.settles ?? m.arriveBell) - bell);
  const away = m => (m.arriveBell > bell ? { ok: false, turns: m.arriveBell - bell, why: 'road' } : { ok: false, turns: settled(m), why: 'result' });
  // (every march record in use: a rested host waits for the first of them to be free)
  const ready = () => !free ? { ok: false, turns: marches.length ? Math.min(...marches.map(settled)) : 1, why: 'slots' }
    : acts > 0 ? { ok: false, turns: acts, why: 'orders' } : { ok: true, turns: 0, why: null };
  for (const h of own) {
    const m = marches.find(x => x.host === h.id);
    if (m) told[h.id] = away(m);
    else if (none) told[h.id] = { ok: false, turns: none.turns, why: none.why };
    else if (h.forming) told[h.id] = { ok: false, turns: Math.max(1, h.fromBell - bell), why: 'forming' };
    else if (h.busy) told[h.id] = { ok: false, turns: 1, why: 'forming' };
    else {
      const rest = Math.max(0, h.readyBell - bell), tired = Math.max(0, depart - h.stamina), turns = Math.max(rest, tired);
      told[h.id] = turns > 0 ? { ok: false, turns, why: tired > rest ? 'stamina' : 'resting' } : ready();
    }
    if (told[h.id].turns !== null && told[h.id].turns > left) told[h.id].turns = null;
  }
  // (marches that left with every troop of a host still show it in `marches` only: they are on their way, too)
  for (const m of marches) if (!told[m.host] && FIGHTS(m.unit)) told[m.host] = away(m);
  const best = own.filter(h => told[h.id].ok).sort((a, b) => b.troops - a.troops)[0] ?? null;
  const soon = Object.entries(told).filter(([, x]) => !x.ok && x.turns !== null).sort((a, b) => a[1].turns - b[1].turns)[0] ?? null;
  const march = best ? { ok: true, host: best.id, turns: 0, why: null, hosts: own.length }
    : soon ? { ok: false, host: soon[0], turns: soon[1].turns, why: soon[1].why, hosts: own.length } : { ok: false, host: null, turns: null, why: none ? none.why : 'none', hosts: own.length };
  return { turn: bell, left, builds, queue: slots, train, muster: formed ? { ok: true, n: formed.n, unit: formed.unit } : { ok: false, n: units[0]?.n ?? 0, unit: units[0]?.unit ?? 0 }, march, hosts: told, sends: sends ? { left: sends.left, turns: more } : null };
}
