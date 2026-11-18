// The living map's reading of a village's workshops (permutation-server/web/frontier/living/workshop.mjs): how fast
// they run at a moment, as the program's next settle will find it (permutation-rules holding.rs `Holding::settle`,
// the conversion rule). The numbers are those of the rules' own tests (permutation-rules arms.rs `mod tests`:
// plenty_of_input_runs_at_full_speed, ore_runs_dry_then_production_limits_the_workshop,
// no_input_production_stops_the_workshop_at_zero, settling_is_path_independent,
// dormancy_halves_the_workshop_with_its_inputs), worked by hand where a test of the rules only bounds them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARMS, INPUTS, settleS1, workshopAt } from '../../permutation-server/web/frontier/living/workshop.mjs';

const T0 = 1_000_000, HOUR = 3600, DAY = 86400, ORE = 3, WOOD = 1;
/**
 * A hamlet founded at T0 with `ore` and `wood` in stock (whole units), making `orePh` and `woodPh` an hour and nothing
 * else, with `k` workshops (arms.rs `converting`). `rates`: `[ore, wood, arms]` as the program's `touch_owner(T0)`
 * leaves the stores' rates (thousandths an hour), worked by hand for each case below.
 */
function converting(ore, wood, orePh, woodPh, k, rates, { queue = [] } = {}) {
  const stores = Array.from({ length: 8 }, () => ({ value: 0n, rate: 0n, cap: 2_000_000n, t0: BigInt(T0), frac: 0n }));
  stores[ORE].value = BigInt(ore) * 1000n; stores[WOOD].value = BigInt(wood) * 1000n;
  stores[ORE].rate = BigInt(rates[0]); stores[WOOD].rate = BigInt(rates[1]); stores[ARMS].rate = BigInt(rates[2]);
  const production = [0n, BigInt(woodPh) * 1000n, 0n, BigInt(orePh) * 1000n, BigInt(k) * 4000n, 0n, 0n, 0n];
  return { stores, production, upkeep: Array(8).fill(0n), queue: [...queue, null, null, null, null].slice(0, 4), tier: 0, lastOwnerAction: T0 };
}
const stock = (h, r) => h.stores[r].value, rate = (h, r) => h.stores[r].rate;

test('the rules\' own numbers: an arm is 2 ore and 1 wood, kept in the fifth store', () => {
  assert.equal(ARMS, 4);
  assert.deepEqual(INPUTS.map(([r, per]) => [r, Number(per)]), [[ORE, 2], [WOOD, 1]]);
});

test('with plenty of both inputs the workshop runs at full speed', () => {
  // 20 ore and 10 wood an hour feed one workshop (8 + 4) with room
  const h = converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000]);
  const s = settleS1(h, T0 + 10 * HOUR);
  assert.equal(stock(s, ARMS), 40_000n);
  assert.equal(stock(s, ORE), 220_000n);
  assert.equal(stock(s, WOOD), 160_000n);
  assert.deepEqual(workshopAt(h, T0 + 10 * HOUR), { copies: 1, bps: 10000, state: 'full', lacking: [], perHour: 4000, dormant: false, dryAt: null, dryInput: null, t0: T0 });
});

test('ore runs dry at the second the stores fix, and from then the workshop runs at the share its own ore sustains', () => {
  // ore: 16 in stock, makes 2/h, uses 8/h → −6/h → dry after 16/6 h = 9,600 s. Then 2/8 = 25%: 1 arm an hour.
  const h = converting(16, 500, 2, 20, 1, [-6_000, 16_000, 4_000]), dry = T0 + 9_600;
  const s = settleS1(h, dry + 10 * HOUR);
  assert.equal(stock(s, ARMS), 10_666n + 10_000n);
  assert.ok(stock(s, ORE) >= 0n && stock(s, ORE) < 1000n);
  assert.equal(rate(s, ARMS), 1000n);
  assert.equal(rate(s, ORE), 0n);
  assert.equal(rate(s, WOOD), 19_000n);
  // before: at full speed, and the reading says when the ore runs out
  assert.deepEqual(workshopAt(h, T0 + HOUR), { copies: 1, bps: 10000, state: 'full', lacking: [], perHour: 4000, dormant: false, dryAt: dry, dryInput: 'Ore', t0: T0 });
  assert.equal(workshopAt(h, dry - 1).state, 'full');
  // from that second on: short of ore, a quarter of full speed (though no instruction has touched the record since T0)
  assert.deepEqual(workshopAt(h, dry), { copies: 1, bps: 2500, state: 'short', lacking: ['Ore'], perHour: 1000, dormant: false, dryAt: null, dryInput: null, t0: T0 });
  assert.equal(workshopAt(h, dry + 10 * HOUR).state, 'short');
});

test('a village that makes neither input: the workshops stand cold once the ore is gone, and the ore is what is named', () => {
  const h = converting(7, 9, 0, 0, 3, [-24_000, -12_000, 12_000]);
  const s = settleS1(h, T0 + 10 * HOUR);
  assert.equal(rate(s, ARMS), 0n, 'no inputs, no arms');
  assert.equal(stock(s, ARMS), 3_500n, '7 ore at 2 an arm: 3.5 arms were made');
  assert.ok(stock(s, ORE) >= 0n && stock(s, WOOD) >= 0n);
  // (the ore went first, after 1,050 s; 5.5 wood is still in the store)
  assert.deepEqual(workshopAt(h, T0 + 10 * HOUR), { copies: 3, bps: 0, state: 'cold', lacking: ['Ore'], perHour: 0, dormant: false, dryAt: null, dryInput: null, t0: T0 });
  assert.equal(workshopAt(h, T0 + 1049).state, 'full');
  assert.equal(workshopAt(h, T0 + 1050).state, 'cold');
});

test('settling is path independent: one reading to the end and many short ones give the same stores', () => {
  const cases = [
    [30, 40, 3, 5, 2, [-13_000, -3_000, 8_000]],
    [16, 500, 2, 20, 1, [-6_000, 16_000, 4_000]],
    // (no stock at all: limited from T0 — ore 9/16, wood 1/8 → one eighth of full speed)
    [0, 0, 9, 1, 2, [7_000, 0, 1_000]],
  ];
  for (const c of cases) {
    const end = T0 + 9 * HOUR + 17, once = settleS1(converting(...c), end);
    let steps = converting(...c), t = T0;
    while (t < end) { t = Math.min(t + 1_234, end); steps = settleS1(steps, t); }
    assert.deepEqual(steps.stores, once.stores, `stores of ${c.slice(0, 5)}`);
    // (the reading is the same but for the time its record was last settled, which is what was stepped)
    assert.deepEqual({ ...workshopAt(steps, end), t0: T0 }, workshopAt(converting(...c), end));
  }
});

test('a dormant village\'s workshop runs at half speed with half its inputs, and that is still "full speed" for it', () => {
  const h = converting(2000, 2000, 0, 0, 1, [-8_000, -4_000, 4_000]), at = T0 + 5 * DAY + DAY;
  const s = settleS1(h, at);
  assert.equal(rate(s, ARMS), 2_000n);
  assert.equal(rate(s, ORE), -4_000n);
  const w = workshopAt(h, at);
  assert.equal(w.state, 'full');
  assert.equal(w.dormant, true);
  assert.equal(w.perHour, 2000);
});

test('a mine that is finished brings a workshop short of ore back to full speed at that second', () => {
  // ore: none in stock, makes 6/h against the 8 a workshop uses → three quarters of full speed
  const mine = { kind: 1, arg: ORE, delta: 6_000n, doneAt: T0 + 1000 };
  const h = converting(0, 500, 6, 20, 1, [0, 17_000, 3_000], { queue: [mine] });
  assert.deepEqual(workshopAt(h, T0 + 999), { copies: 1, bps: 7500, state: 'short', lacking: ['Ore'], perHour: 3000, dormant: false, dryAt: null, dryInput: null, t0: T0 });
  const after = workshopAt(h, T0 + 1000);
  assert.equal(after.state, 'full');
  assert.equal(after.perHour, 4000);
  assert.equal(after.dryAt, null, '12 ore an hour feed the 8 it uses');
  const s = settleS1(h, T0 + 1000 + HOUR);
  assert.equal(rate(s, ORE), 4_000n);
  assert.equal(s.queue[0], null, 'the finished item has left the queue');
});

test('what is named as lacking is the store that stands empty; with none empty, the input whose production gives the smaller share', () => {
  // the wood ran dry (share 3/4), but the ore's own production gives only a quarter: the workshops run at a quarter,
  // the ore store neither grows nor falls, the wood store fills again
  const h = converting(50, 0, 2, 3, 1, [0, 2_000, 1_000]);
  assert.deepEqual(workshopAt(h, T0).lacking, ['Wood']);
  assert.equal(workshopAt(h, T0).bps, 2500);
  // an hour later there are 2 wood again: nothing stands empty, and the ore's production is what holds the workshop back
  assert.deepEqual(workshopAt(h, T0 + HOUR).lacking, ['Ore']);
});

test('nothing is said of a village without workshops, of one whose record these rules did not write, or of no record', () => {
  assert.equal(workshopAt(converting(100, 100, 20, 10, 0, [20_000, 10_000, 0]), T0 + HOUR), null);
  // (rates that are neither the full nor the limited ones)
  assert.equal(workshopAt(converting(100, 100, 20, 10, 1, [1, 2, 3]), T0 + HOUR), null);
  assert.equal(workshopAt(null, T0), null);
  assert.equal(workshopAt({ stores: [] }, T0), null);
  assert.equal(settleS1(null, T0), null);
});

test('a promotion that is done needs the season\'s table of base productions: with it the new base counts, without it nothing is said', () => {
  // a hamlet whose own ore is 6 an hour (three quarters of a workshop's 8) is promoted at T0 + 500: the town's base
  // is 3 ore more, and the workshop runs faster from that second
  const up = { kind: 3, arg: 0, delta: 0n, doneAt: T0 + 500 };
  const h = converting(0, 500, 6, 20, 1, [0, 17_000, 3_000], { queue: [up] });
  const tierBase = tier => [0n, 0n, 0n, tier >= 1 ? 3_000n : 0n, 0n, 0n, 0n, 0n];
  assert.equal(workshopAt(h, T0 + 499, { tierBase }).bps, 7500);
  assert.equal(workshopAt(h, T0 + 499).bps, 7500, 'before the promotion is done the table is not needed');
  const after = workshopAt(h, T0 + 500, { tierBase });
  assert.equal(after.state, 'full', '6 + 3 ore an hour feed the 8 it uses');
  const s = settleS1(h, T0 + 500, { tierBase });
  assert.equal(s.tier, 1);
  assert.equal(s.production[ORE], 9_000n);
  assert.equal(s.stores[ORE].cap, 6_000_000n, 'a town\'s stores hold 6,000');
  assert.equal(workshopAt(h, T0 + 500), null, 'no table: no guess');
  assert.equal(settleS1(h, T0 + 500), null);
});

test('a reading before the record\'s own time changes nothing', () => {
  const h = converting(16, 500, 2, 20, 1, [-6_000, 16_000, 4_000]);
  assert.deepEqual(settleS1(h, T0 - 5).stores, h.stores);
});
