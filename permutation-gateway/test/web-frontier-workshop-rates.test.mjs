// A VILLAGE WITH WORKSHOPS SHOWS WHAT THEY USE (lane 6, 2026-12-26; first written as lane C P1 on 2026-11-16, never run).
// An S1 workshop turns 2 ore and 1 wood into each arm. The page's projection (fland.mjs projectedHolding) set every rate to
// production − upkeep after a finished building or the start of dormancy, so the strip, the price checks and the "ore runs
// out" line showed 8 ore and 4 wood an hour per workshop too much, and lent copies as if they worked at home.
// The numbers below are the Rust rules' own tests (permutation-rules/src/frontier/arms.rs `mod tests`, run by CI's cargo
// test), named beside each case; the Rust text they depend on is pinned. Pure data: no server, no key, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectedHolding, storesAt, ECONOMIC_DORMANT_SECS } from '../../permutation-server/web/frontier/fland.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { LAYOUTS } from '../../permutation-server/web/sdk/frontier/abi-v2-layouts.mjs';
import { RESOURCE_ORDER } from '../../permutation-server/web/frontier/resources.mjs';

const T0 = 1_000_000, HOUR = 3_600, R = n => RESOURCE_ORDER.indexOf(n), ORE = R('Ore'), WOOD = R('Wood'), ARMS = R('Horses');
const read = rel => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
/** arms.rs `converting`: a founded village with `ore` and `wood` in stock, making `oph` and `wph` of them an hour and nothing else, and `k` workshops; its rates not set yet, as after a finished building (a queue item done at T0). */
function converting(ore, wood, oph, wph, k, x = {}) {
  const production = Array(8).fill(0n), values = Array(8).fill(0n);
  production[ORE] = BigInt(oph) * 1000n; production[WOOD] = BigInt(wph) * 1000n; production[ARMS] = BigInt(k) * 4000n;
  values[ORE] = BigInt(ore) * 1000n; values[WOOD] = BigInt(wood) * 1000n;
  return { tier: 0, lastOwnerAction: T0, walls: 0, foodShortfall: 0n, lentWorkshops: 0, production, upkeep: Array(8).fill(0n),
    queue: [{ kind: 1, arg: R('Gold'), delta: 0n, doneAt: BigInt(T0) }],
    stores: values.map((value, i) => ({ value, rate: production[i], cap: 2_000_000n, t0: BigInt(T0), frac: 0n })), ...x };
}
const at = (h, t) => projectedHolding(h, t), stock = (h, r) => h.stores[r].value, rate = (h, r) => h.stores[r].rate;

test('the rules this mirrors: 2 ore and 1 wood an arm, 4 arms an hour a workshop, half when dormant, limited when an input runs dry', () => {
  const arms = read('permutation-rules/src/frontier/arms.rs'), rules = read('permutation-rules/src/frontier/holding.rs');
  assert.match(arms, /assert_eq!\(\(ORE_PER_ARM, WOOD_PER_ARM\), \(2, 1\)\);/);
  assert.match(arms, /pub const WORKSHOP_ARMS_PER_HOUR: i64 = 4;/);
  assert.match(rules, /const CONVERSION_INPUTS: \[\(usize, i64\); 2\] = \[\s*\(Resource::Ore as usize, ORE_PER_ARM\),\s*\(Resource::Wood as usize, WOOD_PER_ARM\),\s*\];/);
  assert.match(rules, /\/\/ without arms production\)\. Ties: queue, dormancy, then dry\./);
  assert.match(rules, /let dry = self\.dry_at\(\)\.filter\(\|&x\| x <= now\);/);
  assert.match(rules, /share = share\.min\(\(rates\[r\]\.max\(0\) as i128 \* one \/ used\)\.min\(one\)\);/);
});

test('arms.rs plenty_of_input_runs_at_full_speed: 20 ore and 10 wood an hour feed one workshop with room', () => {
  const h = at(converting(100, 100, 20, 10, 1), T0 + 10 * HOUR);
  assert.deepEqual([stock(h, ARMS), stock(h, ORE), stock(h, WOOD)], [40_000n, 220_000n, 160_000n]);
  assert.deepEqual([rate(h, ARMS), rate(h, ORE), rate(h, WOOD)], [4_000n, 12_000n, 6_000n]);
});

test('arms.rs ore_runs_dry_then_production_limits_the_workshop: dry after 9,600 s, then a quarter of the speed', () => {
  const dry = T0 + 9_600, h = at(converting(16, 500, 2, 20, 1), dry + 10 * HOUR);
  assert.equal(stock(h, ARMS), 4n * 9_600n * 1000n / 3_600n + 10_000n);
  assert.ok(stock(h, ORE) >= 0n && stock(h, ORE) < 1000n);
  assert.deepEqual([rate(h, ARMS), rate(h, ORE), rate(h, WOOD)], [1_000n, 0n, 19_000n]);
  assert.equal(rate(at(converting(16, 500, 2, 20, 1), dry - 1), ARMS), 4_000n, 'full speed up to the second it runs dry');
});

test('arms.rs no_input_production_stops_the_workshop_at_zero and all_lent_makes_no_arms_and_uses_no_inputs', () => {
  const h = at(converting(7, 9, 0, 0, 3), T0 + 10 * HOUR);
  assert.ok(stock(h, ORE) >= 0n && stock(h, WOOD) >= 0n);
  assert.equal(rate(h, ARMS), 0n);
  assert.ok(stock(h, ARMS) >= 3_400n && stock(h, ARMS) <= 3_500n, String(stock(h, ARMS)));
  const lent = at(converting(100, 100, 0, 0, 2, { lentWorkshops: 2 }), T0 + 10 * HOUR);
  assert.deepEqual([stock(lent, ARMS), stock(lent, ORE), stock(lent, WOOD)], [0n, 100_000n, 100_000n]);
  assert.ok(lent.stores.every(s => s.rate === 0n));
});

test('arms.rs dormancy_halves_the_workshop_with_its_inputs', () => {
  const h = converting(100_000, 100_000, 0, 0, 1), dorm = T0 + ECONOMIC_DORMANT_SECS, d = at(h, dorm + 86_400);
  assert.deepEqual([rate(d, ARMS), rate(d, ORE), rate(d, WOOD)], [2_000n, -4_000n, -2_000n]);
  assert.equal(rate(at(h, dorm - 1), ORE), -8_000n);
});

test('arms.rs lent_workshops_leave_the_holding_as_if_never_built: k of 3 lent is a village with 3 − k', () => {
  for (const [ore, wood, oph, wph] of [[500, 500, 0, 0], [40, 300, 6, 9], [0, 0, 30, 30]]) for (let k = 0; k <= 3; k++) {
    const end = T0 + 13 * HOUR + 77;
    assert.deepEqual(at(converting(ore, wood, oph, wph, 3, { lentWorkshops: k }), end).stores, at(converting(ore, wood, oph, wph, 3 - k), end).stores, `${k} lent, ore ${ore}, wood ${wood}`);
  }
});

test('arms.rs settling_is_path_independent: looking often or once gives the same stores (also with buildings under way)', () => {
  const cases = [[30, 40, 3, 5, 2], [16, 500, 2, 20, 1], [0, 0, 9, 1, 2], [7, 3, 11, 2, 4]];
  for (const c of cases) for (const later of [[], [{ kind: 1, arg: ARMS, delta: 4_000n, doneAt: BigInt(T0 + 5_000) }, { kind: 1, arg: ORE, delta: 6_000n, doneAt: BigInt(T0 + 12_345) }]]) {
    const start = converting(...c), end = T0 + 9 * HOUR + 17;
    start.queue.push(...later);
    const once = at(start, end);
    let steps = start;
    for (let t = T0; t < end;) { t = Math.min(end, t + 1_234); steps = at(steps, t); }
    assert.deepEqual(steps.stores, once.stores, `${c} ${later.length}`);
    assert.ok(once.stores.every(s => s.value >= 0n));
    assert.equal(once.foodShortfall, 0n);
  }
});

test('what the player reads: a farm finished beside a workshop leaves its ore and wood at what is really left to spend', () => {
  // ore 13 an hour from the land, wood 30: the workshop takes 8 and 4. The strip said 13 and 30 once the farm was done.
  const production = [40_000n, 30_000n, 20_000n, 13_000n, 4_000n, 15_000n, 5_000n, 0n], recorded = [40_000n, 26_000n, 20_000n, 5_000n, 4_000n, 15_000n, 5_000n, 0n];
  const h = converting(0, 0, 0, 0, 0, { production, queue: [{ kind: 1, arg: R('Food'), delta: 10_000n, doneAt: BigInt(T0 + 10) }], stores: recorded.map(r => ({ value: 100_000n, rate: r, cap: 2_000_000n, t0: BigInt(T0), frac: 0n })) });
  const shown = t => Object.fromEntries(storesAt(h, t, RESOURCE_ORDER).map(s => [s.resource, s.perHour]));
  const before = shown(T0 + 5), after = shown(T0 + 20);
  assert.deepEqual([before.Food, before.Wood, before.Ore, before.Horses], [40, 26, 5, 4]);
  assert.deepEqual([after.Food, after.Wood, after.Ore, after.Horses], [50, 26, 5, 4]);
});

test('research keeps its part: agriculture\'s +10 % of the food, with and without a workshop; no workshop: the plain net rates, as before', () => {
  const production = [40_000n, 30_000n, 20_000n, 13_000n, 4_000n, 15_000n, 5_000n, 0n];
  const of = (k, techs = 0) => { const h = converting(0, 0, 0, 0, 0, { faction: 2, production: production.map((v, i) => (i === ARMS ? BigInt(k) * 4_000n : v)) }); if (techs) Object.defineProperty(h, 'researchMask', { value: { nation: 2, techs }, enumerable: false }); return at(h, T0 + 20).stores.map(s => s.rate); };
  assert.deepEqual(of(0), production.map((v, i) => (i === ARMS ? 0n : v)));
  assert.deepEqual(of(0, 1).map((v, i) => v - of(0)[i]), [4_000n, 0n, 0n, 0n, 0n, 0n, 0n, 0n]);
  for (const techs of [0, 1]) assert.deepEqual(of(1, techs).map((v, i) => v - of(0, techs)[i]), [0n, -4_000n, 0n, -8_000n, 4_000n, 0n, 0n, 0n]);
});

test('a village as the chain stores it: the lent copies are read from its record (v2 LENT_WORKSHOPS)', () => {
  const layout = LAYOUTS.accounts.find(a => a.kind === 'Holding'), off = Object.fromEntries(layout.fields.map(f => [f.name, f.off]));
  const b = new Uint8Array(1280), dv = new DataView(b.buffer), i64 = (o, v) => dv.setBigInt64(o, BigInt(v), true);
  b.set(new TextEncoder().encode(layout.magic ?? ''), 0);
  b[16] = 2;
  const rec = off.STORES, size = layout.fields.find(f => f.name === 'STORES').len / 8;
  for (let i = 0; i < 8; i++) { i64(off.PRODUCTION + 8 * i, i === ARMS ? 8_000 : i === ORE ? 13_000 : i === WOOD ? 30_000 : 0); }
  dv.setUint32(off.LENT_WORKSHOPS, 1, true);
  i64(off.LAST_OWNER_ACTION, T0);
  const h = decode('Holding', b, { profile: 2 });
  assert.equal(h.lentWorkshops, 1);
  assert.deepEqual([h.production[ARMS], h.stores.length, size > 0, rec > 0], [8_000n, 8, true, true]);
  // two workshops, one lent, a building done at T0 + 10: one works at home
  const p = at({ ...h, stores: h.stores.map(s => ({ ...s, value: 100_000n, cap: 2_000_000n, t0: BigInt(T0) })), queue: [{ kind: 1, arg: R('Food'), delta: 10_000n, doneAt: BigInt(T0 + 10) }] }, T0 + 20);
  assert.deepEqual([rate(p, ORE), rate(p, WOOD), rate(p, ARMS)], [5_000n, 26_000n, 4_000n]);
});
