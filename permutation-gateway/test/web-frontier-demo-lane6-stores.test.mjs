// A finished building makes its goods from the moment it is done (lane 6, playtest problem 8 of 2026-12-25).
//
// The program settles a village as a whole: its eight stores share one clock, and a building or tier that finished in
// between counts from its own time (holding.rs `settle`, prog/holding.rs `settle_tiered`). The demo world settled ONE
// store alone in some places — Food every turn for the land's upkeep, Ore at every claim, a refused one too —, so a
// building done before that made nothing until the player's next order touched the village, and a promotion that an
// income settled by the way never brought its base production. Keyless: the keyless viewer, no server, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../screens/rules.mjs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const { RES, QK, MILLI, HOUR } = R;
const NAMES = Object.keys(RES);
/** mulberry32: a fixed sequence per seed. */
const rng = a => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** A founded village with `queue`; `values` (units) its stores, the starter kit without them. */
function village(queue, values = null, upkeep = 0) {
  const h = R.foundHolding(0, 0);
  h.queue = [...queue, null, null, null, null].slice(0, 4);
  if (values) values.forEach((v, r) => { h.stores[r].value = v * MILLI; });
  if (upkeep) { h.upkeep[RES.Food] = upkeep * MILLI; h.stores[RES.Food].rate -= upkeep * MILLI; }
  return h;
}
const farm = (item, doneAt) => ({ kind: QK.PRODUCTION, arg: R.BUILDINGS[item].resource, delta: R.BUILDINGS[item].perHour * MILLI, doneAt });
const units = h => h.stores.map(s => s.value / MILLI);

test('the premise: one store settled alone loses what a finished building made since', () => {
  const lone = village([farm(1, 1 * HOUR)]), whole = village([farm(1, 1 * HOUR)]);
  R.settleAccrual(lone.stores[RES.Food], 5 * HOUR);          // what the land's upkeep did, every turn
  R.touchHolding(lone, 5 * HOUR);
  R.touchHolding(whole, 5 * HOUR);
  assert.equal(units(whole)[RES.Wood] - units(lone)[RES.Wood], 40, 'a Lumber camp done at hour 1 made nothing until hour 5: 4 h × 10 wood');
});

test('settleTiered: to settle more often changes nothing — buildings, a promotion, full stores, hunger, at any times', () => {
  const met = { full: 0, hungry: 0, promoted: 0, walls: 0 };
  for (let seed = 1; seed <= 2_000; seed++) {
    const rnd = rng(seed), at = () => Math.floor(rnd() * 20 * HOUR);
    const q = [farm(Math.floor(rnd() * 6), at()), farm(Math.floor(rnd() * 6), at())];
    if (rnd() < 0.5) q.push({ kind: QK.TIER_UP, arg: 0, delta: 0, doneAt: at() });
    if (rnd() < 0.3) q.push({ kind: QK.WALLS, arg: 0, delta: R.WALL_STEP, doneAt: at() });
    // (stores from empty to over the Hamlet's cap — a caravan's goods may stand over it — and an army that eats more than the land gives)
    const values = Array.from({ length: 8 }, () => Math.floor(rnd() * 2_300)), upkeep = rnd() < 0.4 ? Math.floor(rnd() * 400) : 0;
    const once = village(q, values, upkeep), often = village(q, values, upkeep), end = 21 * HOUR;
    R.touchHolding(once, end);
    for (const t of Array.from({ length: 12 }, at).sort((a, b) => a - b)) { R.settleTiered(often, t); assert.ok(often.stores.every(s => s.t0 === often.stores[0].t0), 'one clock for all stores'); }
    R.touchHolding(often, end);
    assert.deepEqual(often, once, `seed ${seed}`);
    if (once.stores.some(s => s.value === s.cap)) met.full++;
    if (once.foodShortfall > 0) met.hungry++;
    if (once.tier === 1) met.promoted++;
    if (once.walls > 0) met.walls++;
  }
  for (const [k, n] of Object.entries(met)) assert.ok(n > 50, `${k}: met in ${n} villages`);
});

test('settleTiered: a promotion brings the new tier\'s base production, whoever settles the village first', () => {
  const up = { kind: QK.TIER_UP, arg: 0, delta: 0, doneAt: 2 * HOUR };
  const h = village([up]);
  R.settleTiered(h, 3 * HOUR);
  assert.equal(h.tier, 1);
  assert.deepEqual(h.production, R.baseProduction(1), 'the Town\'s base production');
  R.touchHolding(h, 4 * HOUR);
  assert.deepEqual(h.production, R.baseProduction(1), 'once');
  // (what an income's settle did before: the tier without its production, and the owner's touch found nothing to add)
  const was = village([up]);
  R.settleHolding(was, 3 * HOUR);
  R.touchHolding(was, 4 * HOUR);
  assert.deepEqual([was.tier, was.production], [1, R.baseProduction(0)]);
});

test('settledCopy reads the village as an order would find it, and writes nothing', () => {
  const h = village([farm(2, 1 * HOUR), { kind: QK.TIER_UP, arg: 0, delta: 0, doneAt: 2 * HOUR }, { kind: QK.WALLS, arg: 0, delta: R.WALL_STEP, doneAt: 3 * HOUR }, farm(1, 9 * HOUR)]), before = structuredClone(h);
  const k = R.settledCopy(h, 4 * HOUR);
  assert.deepEqual(h, before);
  const touched = structuredClone(h);
  R.touchHolding(touched, 4 * HOUR);
  for (const f of ['tier', 'production', 'upkeep', 'stores', 'queue', 'walls', 'foodShortfall']) assert.deepEqual(k[f], touched[f], f);
  assert.deepEqual([k.tier, k.walls, k.queue.filter(Boolean).length], [1, R.WALL_STEP, 1]);
});

test('no part of the demo world settles one store alone, or a village without its promotions', () => {
  for (const f of ['../screens/liveworld.mjs', '../screens/personaworld.mjs']) assert.deepEqual(src(f).match(/R\.(settleAccrual|settleHolding|accrualAt)\(/g), null, f);
});

// (the check of the branch, 2026-12-26: a gift that settled only the receiver's Food was noticed by nobody. Two people in one War, so that the
//  receiver's stores can be read)
test('a gift of food: the village that gets it is settled as a whole, with what its finished buildings made', async () => {
  const run = async gift => {
    const { live, port } = await createHeadlessMatch({ seed: 3, nation: 0 }), post = async body => { const r = (await live.relay('POST', '/gw/f/sample/pact', body)).body; assert.equal(r.ok, true, JSON.stringify(r)); };
    let n = 0;
    const step = () => port.submit({ requestId: `lane6-gift-${String(n).padStart(4, '0')}`, turn: port.state().match.turn, orders: [], commit: ++n > 0 });
    const other = () => live.testPlay.seats().find(x => x.nation === 3).stores, seen = [];
    assert.equal(live.testPlay.openMatch({ nations: [0, 3], view: 0 }).ok, true);
    for (const item of [0, 1]) await post({ op: 'live', nation: 3, do: 'build', item });      // (a Farm and a Lumber camp, done some turns later)
    for (let k = 0; k < 14; k++) await step();
    if (gift) await post({ op: 'gift', to: 3, goods: 50 });
    seen.push(other());
    for (let k = 0; k < 6; k++) await step();
    seen.push(other());
    return seen;
  };
  const [given, plain] = [await run(true), await run(false)];
  for (const k of [0, 1]) assert.deepEqual(given[k].map((v, r) => v - plain[k][r]), NAMES.map((_, r) => (r === RES.Food ? 50 : 0)), `${k ? 'six turns later' : 'at once'}: the food given, and nothing else won or lost`);
});

// ------------------------------------------------------------------ in the War the page plays
/** A War with two buildings ordered at the start and nothing after: `{live, port, step(orders), truth()}`. */
async function war({ seed = 3, nation = 0, first }) {
  const { live, port } = await createHeadlessMatch({ seed, nation });
  let n = 0;
  const step = async orders => { const r = await port.submit({ requestId: `lane6-stores-${String(n).padStart(4, '0')}`, turn: n++, orders, commit: true }); return r; };
  const r = await step(first);
  assert.deepEqual(r.refused, [], 'the first orders pass');
  // the village just after its orders, on its own clock: what the program makes of it (no upkeep, which takes Food only)
  const alone = live.testPlay.kernel();
  const truth = () => { const k = structuredClone(alone); R.touchHolding(k, Math.floor(live.now())); return k; };
  return { live, port, step, truth };
}
const NOT_FOOD = NAMES.map((_, r) => r).filter(r => r !== RES.Food);

test('a War: the goods of finished buildings are in the village — read, and kept by the next order', async () => {
  const w = await war({ first: [{ kind: 'build', item: 1 }, { kind: 'build', item: 0 }] });
  let checked = 0;
  for (let k = 0; k < 30; k++) {
    await w.step([]);
    const me = w.live.summary().me, k0 = w.truth(), g = w.live.goal();
    for (const r of NOT_FOOD) assert.deepEqual([NAMES[r], me.stores[r], me.perHour[r]], [NAMES[r], Math.floor(k0.stores[r].value / MILLI), k0.stores[r].rate / MILLI], `turn ${k + 1}`);
    // (the great work's card and the science card say the same village)
    assert.deepEqual(g.economy.village, [RES.Wood, RES.Stone, RES.Gold].map(r => me.stores[r]), 'the caravan card');
    assert.equal(g.science.village, me.stores[RES.Science]);
    assert.equal(g.science.perHour, me.perHour[RES.Science]);
    if (me.perHour[RES.Wood] > R.BASE_PROD[1]) checked++;
    assert.ok(me.queue.every(q => q.doneIn > 0), 'a finished building does not wait in the queue');
  }
  assert.ok(checked > 10, `the Lumber camp stood for ${checked} turns`);
  assert.ok(w.live.summary().land.tiles.length > 0, 'the land\'s upkeep ran (its first tile came with the first building)');
  const before = w.live.summary().me.stores;
  const r = w.live.order('Harvest', {}, null);
  assert.equal(r.ok, true);
  assert.deepEqual(NOT_FOOD.map(x => w.live.summary().me.stores[x]), NOT_FOOD.map(x => before[x]), 'an order changes nothing of it');
});

test('a War: a refused claim costs nothing — the ore of a finished Mine stays', async () => {
  const w = await war({ first: [{ kind: 'build', item: 3 }] });
  let refused = 0;
  for (let k = 0; k < 30; k++) {
    await w.step([]);
    const far = { p: 99, q: 99, tile: 0 }, home = w.live.summary().me.village;
    // (the village's own tile is no free land, and a tile outside the map is none)
    for (const at of [far, { p: home[0], q: home[1], tile: w.live.summary().me.tile }]) { const a = (await w.live.relay('POST', '/gw/f/sample/territory', at)).body; if (a.ok === false) refused++; }
    const me = w.live.summary().me, k0 = w.truth();
    assert.deepEqual([me.stores[RES.Ore], me.perHour[RES.Ore]], [Math.floor(k0.stores[RES.Ore].value / MILLI), k0.stores[RES.Ore].rate / MILLI], `turn ${k + 1}`);
  }
  assert.equal(refused, 60);
  assert.ok(w.live.summary().me.perHour[RES.Ore] > R.BASE_PROD[RES.Ore], 'the Mine stands');
});
