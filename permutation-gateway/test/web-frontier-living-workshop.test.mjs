// The living map's reading of a village's workshops (permutation-server/web/frontier/living/workshop.mjs): how fast
// they run at a moment, as the program's next settle will find it (permutation-rules holding.rs `Holding::settle`,
// the conversion rule). The numbers are those of the rules' own tests (permutation-rules arms.rs `mod tests`:
// plenty_of_input_runs_at_full_speed, ore_runs_dry_then_production_limits_the_workshop,
// no_input_production_stops_the_workshop_at_zero, settling_is_path_independent,
// dormancy_halves_the_workshop_with_its_inputs, lent_workshops_leave_the_holding_as_if_never_built,
// lending_is_path_independent_and_bounded, all_lent_makes_no_arms_and_uses_no_inputs; research.rs `mod tests`: the
// food of agriculture), worked by hand where a test of the rules only bounds them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARMS, DORMANT_AFTER, INPUTS, WORKSHOP_ARMS, settleS1, workshopAt } from '../../permutation-server/web/frontier/living/workshop.mjs';
import { decodePrefix } from '../../permutation-server/web/frontier/fcodec.mjs';

const T0 = 1_000_000, HOUR = 3600, DAY = 86400, FOOD = 0, ORE = 3, WOOD = 1;
/**
 * A queue's free slots as the page's own codec gives them (fcodec.mjs): the queue of a Holding whose bytes are all
 * zero — four free slots, each a record of zeros and not nothing. (Until the second check of unit 3a every fixture
 * here wrote a free slot as `null`, which no record the page reads carries; a few tests below still do, on purpose:
 * the reading takes both as free.)
 */
const FREE = decodePrefix('Holding', new Uint8Array(1280), { profile: 2 }).queue;
/**
 * A hamlet founded at T0 with `ore` and `wood` in stock (whole units), making `orePh` and `woodPh` an hour and nothing
 * else, with `k` workshops (arms.rs `converting`). `rates`: `[ore, wood, arms]` as the program's `touch_owner(T0)`
 * leaves the stores' rates (thousandths an hour), worked by hand for each case below. `queue`: its items, in its
 * first slots; the rest are free, as the codec gives them.
 */
function converting(ore, wood, orePh, woodPh, k, rates, { queue = [] } = {}) {
  const stores = Array.from({ length: 8 }, () => ({ value: 0n, rate: 0n, cap: 2_000_000n, t0: BigInt(T0), frac: 0n }));
  stores[ORE].value = BigInt(ore) * 1000n; stores[WOOD].value = BigInt(wood) * 1000n;
  stores[ORE].rate = BigInt(rates[0]); stores[WOOD].rate = BigInt(rates[1]); stores[ARMS].rate = BigInt(rates[2]);
  const production = [0n, BigInt(woodPh) * 1000n, 0n, BigInt(orePh) * 1000n, BigInt(k) * 4000n, 0n, 0n, 0n];
  return { stores, production, upkeep: Array(8).fill(0n), queue: [...queue, ...FREE].slice(0, FREE.length), tier: 0, lastOwnerAction: T0 };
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

/**
 * The record with an item that changes nothing, done at T0: the reading takes it at that second and sets the rates
 * the rules give there (`apply_rates`), whatever rates the record carried — as the program's `touch_owner(T0)` does.
 */
const ratesAppliedAt0 = h => ({ ...h, queue: [{ kind: 1, arg: FOOD, delta: 0n, doneAt: T0 }, ...h.queue.slice(1)] });
const full = (copies, perHour, more = {}) => ({ copies, bps: 10000, state: 'full', lacking: [], perHour, dormant: false, dryAt: null, dryInput: null, t0: T0, ...more });

test('the rules\' own numbers, the rest: a workshop makes 4 arms an hour; a village is dormant five days after its owner\'s last order', () => {
  assert.equal(WORKSHOP_ARMS, 4_000n);
  assert.equal(DORMANT_AFTER, 5 * DAY);
});

test('dormancy begins at its second: the second before, full production; from it, half — and a record that carries no last order is never dormant', () => {
  const h = converting(2000, 2000, 0, 0, 1, [-8_000, -4_000, 4_000]);
  assert.deepEqual([workshopAt(h, T0 + 5 * DAY - 1).dormant, workshopAt(h, T0 + 5 * DAY - 1).perHour], [false, 4000]);
  assert.deepEqual([workshopAt(h, T0 + 5 * DAY).dormant, workshopAt(h, T0 + 5 * DAY).perHour, workshopAt(h, T0 + 5 * DAY).state], [true, 2000, 'full']);
  // (120 hours of 8 ore and 4 wood an hour were used before that second, and nothing after it in this reading)
  assert.equal(stock(settleS1(h, T0 + 5 * DAY), ORE), 2_000_000n - 120n * 8_000n);
  assert.equal(rate(settleS1(h, T0 + 5 * DAY), ORE), -4_000n);
  for (const none of [undefined, null]) assert.equal(workshopAt({ ...h, lastOwnerAction: none }, T0 + 6 * DAY).dormant, false);
});

test('a store is not filled past its cap, one that stands above its cap is not taken down by what it makes, and none goes below nothing', () => {
  // no workshop: 1,999 wood that grows by 10 an hour under a cap of 2,000
  const h = converting(100, 1999, 0, 10, 0, [0, 10_000, 0]);
  assert.equal(stock(settleS1(h, T0 + HOUR), WOOD), 2_000_000n);
  assert.equal(stock(settleS1(h, T0 + 360), WOOD), 2_000_000n, 'the cap is reached after 360 s');
  assert.equal(stock(settleS1(h, T0 + 359), WOOD), 1_999_997n);
  // (loot may stand above the cap: a positive rate leaves it there)
  const looted = converting(100, 2500, 0, 10, 0, [0, 10_000, 0]);
  assert.equal(stock(settleS1(looted, T0 + HOUR), WOOD), 2_500_000n);
  // an upkeep of 6 ore an hour on 1 ore: nothing is left after ten minutes, and nothing is owed
  // (what is taken is rounded up, as the rules' Euclidean division has it: 599 s take 998.33…, counted as 999)
  const eaten = converting(1, 100, 0, 0, 0, [-6_000, 0, 0]);
  eaten.upkeep[ORE] = 6_000n;
  assert.equal(stock(settleS1(eaten, T0 + 599), ORE), 1n);
  assert.equal(stock(settleS1(eaten, T0 + 600), ORE), 0n);
  assert.equal(stock(settleS1(eaten, T0 + HOUR), ORE), 0n);
});

test('a queue\'s items are taken at their own seconds, the earlier first: an upkeep, a production — neither past its bounds —, and walls not at all', () => {
  const h = converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000]);
  // an upkeep of 2 wood an hour from T0 + 1,000
  const up = settleS1({ ...h, queue: [{ kind: 2, arg: WOOD, delta: 2_000n, doneAt: T0 + 1000 }, null, null, null] }, T0 + 1000);
  assert.deepEqual([up.upkeep[WOOD], rate(up, WOOD), up.queue[0]], [2_000n, 4_000n, null]);
  assert.equal(rate(settleS1({ ...h, queue: [{ kind: 2, arg: WOOD, delta: 2_000n, doneAt: T0 + 1000 }, null, null, null] }, T0 + 999), WOOD), 6_000n);
  // a production is kept between nothing and 1,000 an hour
  const high = settleS1({ ...h, queue: [{ kind: 1, arg: ORE, delta: 5_000_000n, doneAt: T0 + 1000 }, null, null, null] }, T0 + 1000);
  assert.deepEqual([high.production[ORE], rate(high, ORE)], [1_000_000n, 992_000n]);
  const low = settleS1({ ...h, queue: [{ kind: 1, arg: ORE, delta: -50_000n, doneAt: T0 + 1000 }, null, null, null] }, T0 + 1000);
  assert.deepEqual([low.production[ORE], rate(low, ORE)], [0n, -8_000n]);
  // an upkeep is kept between nothing and 100,000,000 an hour
  const heavy = settleS1({ ...h, queue: [{ kind: 2, arg: WOOD, delta: 200_000_000_000n, doneAt: T0 + 1000 }, null, null, null] }, T0 + 1000);
  assert.equal(heavy.upkeep[WOOD], 100_000_000_000n);
  // (an item that names no store: the program refuses such a record, and so does the reading — the test of that below)
  // the earlier item first, whatever its slot: at T0 + 1,500 the second slot's mine is done and the first slot's is not
  const two = { ...h, queue: [{ kind: 1, arg: ORE, delta: 6_000n, doneAt: T0 + 2000 }, { kind: 1, arg: ORE, delta: 3_000n, doneAt: T0 + 1000 }, null, null] };
  assert.deepEqual([settleS1(two, T0 + 1500).production[ORE], settleS1(two, T0 + 1500).queue.map(q => q?.delta ?? null)], [23_000n, [6_000n, null, null, null]]);
  assert.equal(settleS1(two, T0 + 2000).production[ORE], 29_000n);
  // two items at one second are taken in the queue's order (holding.rs settle: "ties: queue order"): 10 wood an
  // hour less 15 is none, and 4 more is 4 — not 14 less 15
  const tied = { ...h, queue: [{ kind: 1, arg: WOOD, delta: -15_000n, doneAt: T0 + 1000 }, { kind: 1, arg: WOOD, delta: 4_000n, doneAt: T0 + 1000 }, null, null] };
  assert.equal(settleS1(tied, T0 + 1000).production[WOOD], 4_000n);
  // an item whose second is before the record's own is taken at the record's
  assert.equal(settleS1({ ...h, queue: [{ kind: 1, arg: ORE, delta: 6_000n, doneAt: T0 - 500 }, null, null, null] }, T0).production[ORE], 26_000n);
  // walls change no rate and keep their place in the queue (the program commits them when no clash can read them)
  const walls = { kind: 4, arg: 0, delta: 300n, doneAt: T0 + 1000 };
  const walled = settleS1({ ...h, queue: [walls, null, null, null] }, T0 + 9000);
  assert.deepEqual(walled.queue, [{ kind: 4, arg: 0, delta: 300n, doneAt: BigInt(T0 + 1000) }, null, null, null]);
  assert.deepEqual(walled.stores.map(a => a.rate), settleS1(h, T0 + 9000).stores.map(a => a.rate));
});

test('each promotion raises the stores\' cap — 2,000, 6,000, 15,000, 40,000 — and a city is promoted no further', () => {
  const up = at => ({ kind: 3, arg: 0, delta: 0n, doneAt: T0 + at });
  const h = { ...converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000]), queue: [up(100), up(200), up(300), up(400)] };
  const tierBase = () => Array(8).fill(0n);
  const at = secs => { const s = settleS1(h, T0 + secs, { tierBase }); return [s.tier, s.stores[WOOD].cap, s.stores[ORE].cap]; };
  assert.deepEqual(at(99), [0, 2_000_000n, 2_000_000n]);
  assert.deepEqual(at(100), [1, 6_000_000n, 6_000_000n]);
  assert.deepEqual(at(250), [2, 15_000_000n, 15_000_000n]);
  assert.deepEqual(at(300), [3, 40_000_000n, 40_000_000n]);
  assert.deepEqual(at(400), [3, 40_000_000n, 40_000_000n], 'the fourth promotion finds a city');
  assert.deepEqual(settleS1(h, T0 + 400, { tierBase }).queue, [null, null, null, null]);
  // the base production that goes is the old tier's and the one that comes is the new tier's, store by store
  const base = tier => [0n, BigInt(tier) * 1_000n, 0n, BigInt(tier * tier) * 100n, 0n, 0n, 0n, 0n];
  const third = settleS1(h, T0 + 300, { tierBase: base });
  assert.deepEqual([third.production[WOOD], third.production[ORE]], [10_000n + 3_000n, 20_000n + 900n]);
  // the new base comes in AFTER everything else that second has brought (proc::holding settle_tiered): an item of
  // that very second that takes 15 wood an hour from a production of 10 leaves none — it does not eat into the base
  // that comes —, whichever of the two stands first in the queue. (No queue the program writes has two items at one
  // second: this holds the reading to the program's order all the same.)
  const less = { kind: 1, arg: WOOD, delta: -15_000n, doneAt: T0 + 100 };
  for (const queue of [[up(100), less, null, null], [less, up(100), null, null]]) {
    const s = settleS1({ ...converting(100, 100, 20, 10, 0, [20_000, 10_000, 0]), queue }, T0 + 100, { tierBase: base });
    assert.deepEqual([s.tier, s.production[WOOD], rate(s, WOOD), s.queue], [1, 1_000n, 1_000n, [null, null, null, null]]);
  }
});

test('lent workshops leave the village as if they had never been built: its stores, its rates and the second an input runs dry', () => {
  // (arms.rs lent_workshops_leave_the_holding_as_if_never_built: k of 3 workshops lent, whatever the inputs)
  for (const [ore, wood, orePh, woodPh] of [[500, 500, 0, 0], [40, 300, 6, 9], [0, 0, 30, 30]]) {
    for (let k = 0; k <= 3; k++) {
      const end = T0 + 13 * HOUR + 77;
      const lent = ratesAppliedAt0({ ...converting(ore, wood, orePh, woodPh, 3, [0, 0, 0]), lentWorkshops: k });
      const fewer = ratesAppliedAt0(converting(ore, wood, orePh, woodPh, 3 - k, [0, 0, 0]));
      for (const at of [T0, T0 + HOUR, end]) {
        assert.deepEqual(settleS1(lent, at).stores, settleS1(fewer, at).stores, `stores: ${k} of 3 lent, ore ${ore}, wood ${wood}, ${at - T0} s`);
        // (the reading says how many are BUILT — the next copy's price counts them all — and what the village's own make)
        const a = workshopAt(lent, at), b = workshopAt(fewer, at);
        assert.deepEqual(a && { ...a, copies: 3 - k }, b, `reading: ${k} of 3 lent, ore ${ore}, wood ${wood}, ${at - T0} s`);
        if (a) assert.equal(a.copies, 3);
      }
    }
  }
});

test('one of two workshops lent: the village makes one workshop\'s arms and uses one workshop\'s inputs; all lent: none, and nothing is said; more lent than are built is no record', () => {
  // (arms.rs lending_is_path_independent_and_bounded: 900 ore, 900 wood, 2 workshops, 1 lent — arms 4 an hour, ore −8)
  const one = { ...converting(900, 900, 0, 0, 2, [-8_000, -4_000, 4_000]), lentWorkshops: 1 };
  assert.deepEqual(workshopAt(one, T0 + HOUR), full(2, 4000, { dryAt: T0 + 405_000, dryInput: 'Ore' }));
  assert.deepEqual([stock(settleS1(one, T0 + HOUR), ARMS), stock(settleS1(one, T0 + HOUR), ORE), stock(settleS1(one, T0 + HOUR), WOOD)], [4_000n, 892_000n, 896_000n]);
  assert.deepEqual(settleS1(ratesAppliedAt0(one), T0).stores.map(a => a.rate), one.stores.map(a => a.rate), 'the rates the rules give at T0 are the record\'s');
  // (arms.rs all_lent_makes_no_arms_and_uses_no_inputs)
  const all = { ...converting(100, 100, 0, 0, 2, [0, 0, 0]), lentWorkshops: 2 };
  for (const h of [all, ratesAppliedAt0(all)]) {
    const s = settleS1(h, T0 + 10 * HOUR);
    assert.deepEqual([stock(s, ARMS), stock(s, ORE), stock(s, WOOD)], [0n, 100_000n, 100_000n]);
    assert.ok(s.stores.every(a => a.rate === 0n));
    assert.equal(workshopAt(h, T0 + 10 * HOUR), null);
  }
  // (the rules' own check of a holding: no more lent than are built)
  for (const lentWorkshops of [3, 5]) assert.deepEqual([settleS1({ ...all, lentWorkshops }, T0 + HOUR), workshopAt({ ...all, lentWorkshops }, T0 + HOUR)], [null, null], `${lentWorkshops} of 2 lent`);
});

test('research: with agriculture a village\'s food is a tenth more, counted before dormancy halves it and rounded down — and a record read without its techs carries rates the reading does not know', () => {
  // (research.rs food_rate: 40 food an hour is 44 with agriculture; here less an upkeep of 3)
  const AGRICULTURE = 1, MASONRY = 2, mine = { kind: 1, arg: ORE, delta: 6_000n, doneAt: T0 + 1000 };
  const h = converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000], { queue: [mine] });
  h.production[FOOD] = 40_000n; h.upkeep[FOOD] = 3_000n; h.stores[FOOD].rate = 41_000n;
  for (const techs of [AGRICULTURE, AGRICULTURE | MASONRY, 0xfff]) assert.deepEqual(workshopAt(h, T0 + 999, { techs }), full(1, 4000), `techs ${techs}`);
  for (const techs of [0, MASONRY, undefined, null]) assert.equal(workshopAt(h, T0 + 999, { techs }), null, `techs ${techs}: 41 food an hour is not what 40 less 3 give`);
  // when the rates are set anew (the mine is done at T0 + 1,000), the food's is set with the tenth:
  // 1,000 s at 41 an hour is 11,388 and 3,200 over; 1,000 s more is 41,003,200 / 3,600 = 11,389
  const with10 = settleS1(h, T0 + 2000, { techs: AGRICULTURE });
  assert.deepEqual([rate(with10, FOOD), stock(with10, FOOD), with10.stores[FOOD].frac], [41_000n, 22_777n, 2_800n]);
  // (read without the techs the food runs 4 an hour short from that second: 37,003,200 / 3,600 = 10,278)
  const without = settleS1(h, T0 + 2000);
  assert.deepEqual([rate(without, FOOD), stock(without, FOOD)], [37_000n, 21_666n]);
  // the tenth is rounded down, and comes before dormancy's half: 15 thousandths an hour are 16, and dormant 8 (not 7)
  const small = ratesAppliedAt0(converting(2000, 2000, 0, 0, 1, [-8_000, -4_000, 4_000]));
  small.production[FOOD] = 15n;
  assert.equal(rate(settleS1(small, T0 + 1, { techs: AGRICULTURE }), FOOD), 16n);
  assert.equal(rate(settleS1(small, T0 + 5 * DAY, { techs: AGRICULTURE }), FOOD), 8n);
  assert.equal(rate(settleS1(small, T0 + 5 * DAY), FOOD), 7n);
  // …and after the production's own bound: 2,000 an hour is counted as 1,000, and makes 1,100
  small.production[FOOD] = 2_000_000n;
  assert.equal(rate(settleS1(small, T0 + 1, { techs: AGRICULTURE }), FOOD), 1_100_000n);
  // no other store is a tenth more
  assert.deepEqual(settleS1(small, T0 + 1, { techs: 0xfff }).stores.slice(1).map(a => a.rate), settleS1(small, T0 + 1).stores.slice(1).map(a => a.rate));
});

test('what the reading says, the rest: how many workshops, the input that runs dry first, both inputs when both stand empty — and "empty" is less than one whole unit', () => {
  // the workshops are counted from the arms the village makes: two make 8 an hour, of 16 ore and 8 wood
  assert.deepEqual(workshopAt(converting(100, 100, 20, 10, 2, [4_000, 2_000, 8_000]), T0 + HOUR), full(2, 8000));
  assert.deepEqual(workshopAt(converting(100, 100, 20, 10, 250, [-1_980_000, -990_000, 1_000_000]), T0 + HOUR).copies, 250, 'as many as a production holds');
  // the wood runs dry first: 10 wood at 4 an hour is 9,000 s (the ore's 1,000 at 8 an hour would last 450,000)
  assert.deepEqual(workshopAt(converting(1000, 10, 0, 0, 1, [-8_000, -4_000, 4_000]), T0 + HOUR), full(1, 4000, { dryAt: T0 + 9_000, dryInput: 'Wood' }));
  // both at the same second: the ore is named (the rules' own order of the inputs)
  assert.deepEqual(workshopAt(converting(16, 8, 0, 0, 1, [-8_000, -4_000, 4_000]), T0 + HOUR), full(1, 4000, { dryAt: T0 + 7_200, dryInput: 'Ore' }));
  // no stock and no production of either: cold, and both are named
  assert.deepEqual(workshopAt(converting(0, 0, 0, 0, 1, [0, 0, 0]), T0 + HOUR), { copies: 1, bps: 0, state: 'cold', lacking: ['Ore', 'Wood'], perHour: 0, dormant: false, dryAt: null, dryInput: null, t0: T0 });
  // a store that holds less than one whole unit stands empty (the page shows 0): 999 thousandths of wood is "no wood";
  // 1,000 is not, and then the input whose own production gives the smaller share is named
  const h = converting(50, 0, 2, 3, 1, [0, 2_000, 1_000]);
  h.stores[WOOD].value = 999n;
  assert.deepEqual(workshopAt(h, T0).lacking, ['Wood']);
  h.stores[WOOD].value = 1_000n;
  assert.deepEqual(workshopAt(h, T0).lacking, ['Ore']);
  // with both inputs' production giving the same share and neither store empty, both are named
  const even = converting(50, 50, 2, 1, 1, [0, 0, 1_000]);
  assert.deepEqual([workshopAt(even, T0).bps, workshopAt(even, T0).lacking, workshopAt(even, T0).perHour], [2500, ['Ore', 'Wood'], 1000]);
});

test('a village without workshops: when its rates are set, each store\'s is its production less its upkeep — half the production once dormant —, and nothing is converted', () => {
  const plain = ratesAppliedAt0(converting(100, 100, 20, 10, 0, [0, 0, 0]));
  plain.production[FOOD] = 7_000n; plain.upkeep[FOOD] = 9_000n;
  assert.deepEqual(settleS1(plain, T0).stores.map(a => a.rate), [-2_000n, 10_000n, 0n, 20_000n, 0n, 0n, 0n, 0n]);
  assert.deepEqual(settleS1(plain, T0 + 5 * DAY).stores.map(a => a.rate), [-5_500n, 5_000n, 0n, 10_000n, 0n, 0n, 0n, 0n]);
  assert.equal(workshopAt(plain, T0 + HOUR), null);
  // where there are no workshops, an input store that stands empty under an upkeep makes nothing "run limited":
  // its rate is the plain one, and nothing is asked of a share
  const drained = ratesAppliedAt0(converting(0, 100, 0, 10, 0, [0, 0, 0]));
  drained.upkeep[ORE] = 3_000n;
  assert.deepEqual(settleS1(drained, T0 + HOUR).stores.slice(1, 4).map(a => [a.value, a.rate]), [[110_000n, 10_000n], [0n, 0n], [0n, -3_000n]]);
  // …nor where every workshop is lent
  const lentOut = ratesAppliedAt0({ ...converting(0, 100, 0, 10, 2, [0, 0, 0]), lentWorkshops: 2 });
  lentOut.upkeep[ORE] = 3_000n;
  assert.deepEqual(settleS1(lentOut, T0 + HOUR).stores.slice(1, 5).map(a => [a.value, a.rate]), [[110_000n, 10_000n], [0n, 0n], [0n, -3_000n], [0n, 0n]]);
  // an item on the first store counts like any other; a record that does not say its tier is a hamlet's
  assert.equal(settleS1({ ...plain, queue: [{ kind: 1, arg: FOOD, delta: 5_000n, doneAt: T0 + 1000 }, null, null, null] }, T0 + 1000).production[FOOD], 12_000n);
  const { tier: _hamlet, ...untiered } = converting(100, 100, 20, 10, 0, [20_000, 10_000, 0], { queue: [{ kind: 3, arg: 0, delta: 0n, doneAt: T0 + 100 }] });
  const promoted = settleS1(untiered, T0 + 100, { tierBase: () => Array(8).fill(0n) });
  assert.deepEqual([promoted.tier, promoted.stores[WOOD].cap], [1, 6_000_000n]);
  // what happens is taken in the order of its seconds: dormancy from the fifth day, a saw mill done on the sixth —
  // 120 h at 10 wood an hour, 24 h at 5, 24 h at 10 (the mill's 20, halved)
  const mill = converting(0, 0, 0, 10, 0, [0, 10_000, 0], { queue: [{ kind: 1, arg: WOOD, delta: 10_000n, doneAt: T0 + 6 * DAY }] });
  assert.equal(stock(settleS1(mill, T0 + 7 * DAY), WOOD), 1_200_000n + 120_000n + 240_000n);
});

test('the bounds of running dry: an input that neither grows nor falls never does; the second an input would go below nothing is the workshops\' last at full speed; what a store carries over counts', () => {
  // 8 ore an hour feed the 8 a workshop uses: the ore stands still, and nothing runs dry
  assert.deepEqual(workshopAt(converting(100, 100, 8, 10, 1, [0, 6_000, 4_000]), T0 + HOUR), full(1, 4000));
  // …and with the wood falling beside it, it is the wood that is named (10 wood at 4 an hour: 9,000 s)
  assert.deepEqual(workshopAt(converting(100, 10, 8, 0, 1, [0, -4_000, 4_000]), T0 + HOUR), full(1, 4000, { dryAt: T0 + 9_000, dryInput: 'Wood' }));
  // 3 thousandths of ore at 8 an hour last one whole second: full speed for that second, then cold —
  // 1 thousandth of an arm was made; 2 thousandths last no whole second: cold from the first, and nothing is made
  const last = ratesAppliedAt0(converting(0, 500, 0, 20, 1, [0, 0, 0])), none = ratesAppliedAt0(converting(0, 500, 0, 20, 1, [0, 0, 0]));
  last.stores[ORE].value = 3n; none.stores[ORE].value = 2n;
  assert.deepEqual([workshopAt(last, T0).state, workshopAt(last, T0).dryAt, workshopAt(last, T0 + 1).state, stock(settleS1(last, T0 + HOUR), ARMS)], ['full', T0 + 1, 'cold', 1n]);
  assert.deepEqual([workshopAt(none, T0).state, stock(settleS1(none, T0 + HOUR), ARMS)], ['cold', 0n]);
  // the part of a thousandth a store carries over is part of what it holds: 16 ore and 3,000 / 3,600 of a
  // thousandth at 8 an hour last 7,200 s (57,603,000 / 8,000), and the ore is still the one named
  const carried = converting(16, 500, 0, 20, 1, [-8_000, 16_000, 4_000]);
  carried.stores[ORE].frac = 3_000n;
  assert.deepEqual(workshopAt(carried, T0 + HOUR), full(1, 4000, { dryAt: T0 + 7_200, dryInput: 'Ore' }));
  // the least share is a share: an ore production of one thousandth an hour runs the workshops at one part in ten
  // thousand — "short", not "cold" —, which is less than a thousandth of an arm an hour
  const thin = converting(0, 500, 0, 20, 1, [1, 20_000, 0]);
  thin.production[ORE] = 1n;
  assert.deepEqual(workshopAt(thin, T0), { copies: 1, bps: 1, state: 'short', lacking: ['Ore'], perHour: 0, dormant: false, dryAt: null, dryInput: null, t0: T0 });
  // a moment within a second is that second, at dormancy's bound too: half a second before it, not dormant
  const h = converting(2000, 2000, 0, 0, 1, [-8_000, -4_000, 4_000]);
  assert.deepEqual([workshopAt(h, T0 + 5 * DAY - 0.5).dormant, workshopAt(h, T0 + 5 * DAY - 0.5).perHour, workshopAt(h, T0 + 5 * DAY + 0.5).dormant], [false, 4000, true]);
});

test('a record that is not consistent — by the rules\' own check of a holding that was not read from a program account (holding.rs check_consistent) — is no record to read', () => {
  // (every holding the program writes passes that check; the rules' settle does not make it, and neither did this
  // reading until the first check of unit 3a. What the reading says of a record leans on it: half of whole workshops
  // is not nothing, every store has the one second, none holds less than nothing)
  const sound = () => converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000]);
  const broken = [
    ['a production below nothing', h => { h.production[FOOD] = -1n; }],
    ['an upkeep below nothing', h => { h.upkeep[WOOD] = -1n; }],
    ['a store that holds less than nothing', h => { h.stores[ORE].value = -1n; }],
    ['a carried part below nothing', h => { h.stores[2].frac = -1n; }],
    ['a carried part of a whole hour', h => { h.stores[2].frac = 3_600n; }],
    ['a store with a second of its own', h => { h.stores[7].t0 = BigInt(T0 + 1); }],
    ['arms that are not whole workshops', h => { h.production[ARMS] = 4_001n; }],
    ['arms of less than one workshop', h => { h.production[ARMS] = 3_999n; }],
    ['more workshops lent than are built', h => { h.lentWorkshops = 2; }],
    ['workshops lent below nothing', h => { h.lentWorkshops = -1; }],
    ['a tier above a city', h => { h.tier = 4; }],
    ['a tier below a hamlet', h => { h.tier = -1; }],
    ['a tier that is no whole number', h => { h.tier = 1.5; }],
    ['seven stores', h => { h.stores.pop(); }],
    ['nine stores', h => { h.stores.push({ ...h.stores[0] }); }],
  ];
  for (const [what, breakIt] of broken) {
    const h = sound();
    breakIt(h);
    assert.deepEqual([settleS1(h, T0 + HOUR), workshopAt(h, T0 + HOUR), settleS1(h, T0 - 5)], [null, null, null], what);
  }
  // at its bound each of these is a record: nothing in a store, a carried part one short of the hour, no upkeep,
  // every workshop lent, a city
  const edge = sound();
  edge.stores[ORE].value = 0n; edge.stores[2].frac = 3_599n; edge.upkeep[WOOD] = 0n; edge.production[FOOD] = 0n; edge.tier = 3;
  assert.equal(stock(settleS1(edge, T0 + HOUR), ARMS), 4_000n);
  assert.notEqual(settleS1({ ...sound(), lentWorkshops: 1 }, T0 + HOUR), null);
  // (the record the rules' own guard in dry_at is for — arms of 4,001 thousandths with a workshop lent, which halve
  // to nothing while dormant, verify-pr363 F4 — is one of these: the reading says nothing of it, and has no such guard)
  const odd = ratesAppliedAt0({ ...converting(0, 100, 0, 0, 1, [0, 0, 0]), lentWorkshops: 1, lastOwnerAction: T0 - 5 * DAY });
  odd.production[ARMS] = 4_001n; odd.upkeep[ORE] = 1_000n;
  assert.deepEqual([settleS1(odd, T0 + 10 * HOUR), workshopAt(odd, T0 + 10 * HOUR)], [null, null]);
});

test('a reading leaves the record as it was, keeps what it does not read, and takes a moment within a second as that second', () => {
  const h = { ...converting(16, 500, 2, 20, 1, [-6_000, 16_000, 4_000], { queue: [{ kind: 2, arg: WOOD, delta: 1_000n, doneAt: T0 + 50 }] }), p: 2, q: 0, site: 3, name: 'kept' };
  const before = structuredClone(h);
  const s = settleS1(h, T0 + 10 * HOUR);
  workshopAt(h, T0 + 10 * HOUR);
  assert.deepEqual(h, before, 'the record is not written');
  assert.deepEqual([s.p, s.q, s.site, s.name, s.lastOwnerAction], [2, 0, 3, 'kept', T0]);
  assert.deepEqual(s.upkeep, [0n, 1_000n, 0n, 0n, 0n, 0n, 0n, 0n]);
  assert.deepEqual(s.production, h.production);
  assert.notEqual(s.stores, h.stores);
  assert.deepEqual(settleS1(h, T0 + 3600.9).stores, settleS1(h, T0 + 3600).stores);
  assert.deepEqual(workshopAt(h, T0 + 9_600.9), workshopAt(h, T0 + 9_600));
  // a record without its production is no record to read
  assert.equal(workshopAt({ stores: h.stores }, T0), null);
  assert.equal(settleS1({ stores: h.stores }, T0), null);
  // what a record does not say, or says in no number, is nothing: no upkeep at all, a production that is a word
  const said = ratesAppliedAt0(converting(100, 100, 20, 10, 1, [0, 0, 0]));
  const unsaid = { ...said, upkeep: undefined, production: said.production.map((p, i) => (i === 2 ? 'much' : p)) };
  assert.deepEqual(settleS1(unsaid, T0).stores.map(a => a.rate), [0n, 6_000n, 0n, 12_000n, 4_000n, 0n, 0n, 0n]);
  assert.deepEqual(settleS1(unsaid, T0).upkeep, Array(8).fill(0n));
});

/** A record with `items` in its first slots and the rest free as the codec gives them; `asNull`: the same, the free slots as `null`. */
const decoded = (h, items = []) => ({ ...h, queue: [...items, ...FREE].slice(0, FREE.length) });
const asNull = (h, items = []) => ({ ...h, queue: [...items, null, null, null, null].slice(0, 4) });

test('a free slot as the page\'s codec gives it — a record of zeros — is no item: the record\'s own rates stand, and a record whose rates the rules do not give stays unsaid', () => {
  assert.deepEqual(FREE, Array(4).fill({ doneAt: 0n, kind: 0, arg: 0, delta: 0n }), 'what the codec gives of an empty queue');
  // (Until the first check of unit 3a such a slot was taken as an item done at second 0, and every record the page
  // read had its rates set anew at its own second, whatever it carried. The three cases that showed it:)
  // 1. limited rates left standing while both inputs have stock again (a settle that sets no rates wrote the
  //    record): the workshops wait at the share the ore's own production gives — a quarter —, not at full speed
  const standing = converting(50, 2, 2, 3, 1, [0, 2_000, 1_000]);
  for (const h of [standing, decoded(standing), asNull(standing)]) {
    assert.deepEqual(workshopAt(h, T0 + HOUR), { copies: 1, bps: 2500, state: 'short', lacking: ['Ore'], perHour: 1000, dormant: false, dryAt: null, dryInput: null, t0: T0 });
    const s = settleS1(h, T0 + HOUR);
    assert.deepEqual([stock(s, ORE), stock(s, WOOD), stock(s, ARMS), rate(s, ARMS)], [50_000n, 4_000n, 1_000n, 1_000n]);
    assert.deepEqual(s.queue, [null, null, null, null], 'a free slot is told as nothing');
  }
  // 2. rates that are neither the full nor the limited ones: nothing is said
  assert.equal(workshopAt(decoded(converting(100, 100, 20, 10, 1, [1, 2, 3])), T0 + HOUR), null);
  // 3. a village with agriculture read without its techs: unsaid — not "at full speed" with its food a tenth short
  const farm = converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000]);
  farm.production[FOOD] = 40_000n; farm.upkeep[FOOD] = 3_000n; farm.stores[FOOD].rate = 41_000n;
  assert.deepEqual(workshopAt(decoded(farm), T0 + HOUR, { techs: 1 }), full(1, 4000));
  assert.equal(workshopAt(decoded(farm), T0 + HOUR), null);
  assert.equal(rate(settleS1(decoded(farm), T0 + HOUR), FOOD), 41_000n, 'its food runs on at the record\'s own rate');
  // an item beside free slots is taken as ever, and the free slots change nothing of it
  const mine = { kind: 1, arg: ORE, delta: 6_000n, doneAt: BigInt(T0 + 1000) };
  const short = converting(0, 500, 6, 20, 1, [0, 17_000, 3_000]);
  assert.deepEqual([workshopAt(decoded(short, [mine]), T0 + 999).bps, workshopAt(decoded(short, [mine]), T0 + 1000).state], [7500, 'full']);
  assert.deepEqual(settleS1(decoded(short, [mine]), T0 + 1000 + HOUR), settleS1({ ...short, queue: [mine, null, null, null] }, T0 + 1000 + HOUR));
  // a free slot is free whatever else it carries (the program skips it by its kind alone)
  const litter = { kind: 0, arg: ORE, delta: 9_000n, doneAt: BigInt(T0 + 10) };
  assert.deepEqual(settleS1({ ...standing, queue: [litter, litter, null, FREE[0]] }, T0 + HOUR), settleS1(standing, T0 + HOUR));
});

test('a record the program itself would refuse is no record to read: an item of a kind it does not know, a production or an upkeep of no store, walls of no size', () => {
  const h = converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000]);
  const withItem = q => ({ ...h, queue: [q, null, null, null] });
  const read = q => [settleS1(withItem(q), T0 + 2000), workshopAt(withItem(q), T0 + 2000)];
  for (const kind of [1, 2]) for (const arg of [8, 99, -1, 2.5, NaN, 'x']) assert.deepEqual(read({ kind, arg, delta: 9_000n, doneAt: T0 + 1000 }), [null, null], `kind ${kind}, store ${arg}`);
  for (const kind of [5, 9, 255, -1, 2.5, NaN]) assert.deepEqual(read({ kind, arg: 0, delta: 0n, doneAt: T0 + 1000 }), [null, null], `kind ${kind}`);
  for (const delta of [-1n, 0x1_0000_0000n]) assert.deepEqual(read({ kind: 4, arg: 0, delta, doneAt: T0 + 1000 }), [null, null], `walls of ${delta}`);
  // … whenever the item is done: the program reads the whole queue as it opens the record
  assert.deepEqual(read({ kind: 9, arg: 0, delta: 0n, doneAt: T0 + 9_000_000 }), [null, null]);
  assert.deepEqual(settleS1({ ...h, queue: [null, null, null, { kind: 1, arg: 8, delta: 1n, doneAt: T0 + 9_000_000 }] }, T0), null, 'in any slot');
  // what it takes: each of the record's stores, walls of any size a u32 holds, a promotion whatever else its slot carries
  for (const arg of [0, 7]) assert.notEqual(settleS1(withItem({ kind: 1, arg, delta: 1_000n, doneAt: T0 + 1000 }), T0 + 2000), null, `store ${arg}`);
  for (const delta of [0n, 0xffff_ffffn]) assert.notEqual(settleS1(withItem({ kind: 4, arg: 0, delta, doneAt: T0 + 1000 }), T0 + 2000), null, `walls of ${delta}`);
  assert.equal(settleS1(withItem({ kind: 3, arg: 99, delta: -5n, doneAt: T0 + 1000 }), T0 + 2000, { tierBase: () => Array(8).fill(0n) }).tier, 1);
});

test('a moment that is no number is no moment: nothing is said, and nothing is thrown', () => {
  const h = converting(100, 100, 20, 10, 1, [12_000, 6_000, 4_000]);
  for (const now of [NaN, undefined, null, Infinity, -Infinity, '1003600', {}, [], true]) {
    assert.equal(settleS1(h, now), null, `settleS1 at ${typeof now} ${String(now)}`);
    assert.equal(workshopAt(h, now), null, `workshopAt at ${typeof now} ${String(now)}`);
  }
  // a whole second handed in as a BigInt is that second
  assert.deepEqual(settleS1(h, BigInt(T0 + HOUR)), settleS1(h, T0 + HOUR));
  assert.deepEqual(workshopAt(h, BigInt(T0 + HOUR)), workshopAt(h, T0 + HOUR));
  assert.equal(stock(settleS1(h, BigInt(T0 + HOUR)), ARMS), 4_000n);
});

test('a promotion puts the food\'s upkeep within its bounds — the program sets every rate anew there by setting that upkeep again — and no other store\'s (a record the program cannot write)', () => {
  const up = { kind: 3, arg: 0, delta: 0n, doneAt: T0 + 500 }, tierBase = () => Array(8).fill(0n);
  const h = converting(100, 100, 20, 10, 0, [20_000, 10_000, 0], { queue: [up] });
  h.upkeep[FOOD] = 200_000_000_000n; h.upkeep[WOOD] = 200_000_000_000n;
  assert.deepEqual([settleS1(h, T0 + 499, { tierBase }).upkeep[FOOD], settleS1(h, T0 + 500, { tierBase }).upkeep[FOOD]], [200_000_000_000n, 100_000_000_000n]);
  assert.equal(settleS1(h, T0 + 500, { tierBase }).upkeep[WOOD], 200_000_000_000n);
  // an upkeep within its bounds is left as it is — none, 5 an hour, the most there is — and the food's rate is set by it
  for (const food of [0n, 5_000n, 100_000_000_000n]) {
    const k = converting(100, 100, 20, 10, 0, [20_000, 10_000, 0], { queue: [up] });
    k.upkeep[FOOD] = food; k.production[FOOD] = 7_000n;
    const s = settleS1(k, T0 + 500, { tierBase });
    assert.deepEqual([s.upkeep[FOOD], rate(s, FOOD)], [food, 7_000n - food], `an upkeep of ${food}`);
  }
});

test('an input that would run dry in the very second the village goes dormant: dormancy is taken first, as the rules order a tie — the halved workshops run one second more, and use the last of the ore', () => {
  // one workshop uses 8 ore an hour: 960 ore last 432,000 s, the five days to dormancy. With one thousandth more and
  // 1,000 / 3,600 of a thousandth carried over, the ore would go below nothing in that very second
  const h = converting(0, 2000, 0, 0, 1, [-8_000, -4_000, 4_000]), dorm = T0 + 5 * DAY;
  h.stores[ORE].value = 960_001n; h.stores[ORE].frac = 1_000n;
  assert.deepEqual(workshopAt(h, dorm - 1), full(1, 4000, { dryAt: dorm, dryInput: 'Ore' }));
  // at that second: dormant, at a dormant village's full speed — 4 ore an hour, which the thousandth that is left
  // (and what it carries) lasts one second
  assert.deepEqual(workshopAt(h, dorm), full(1, 2000, { dormant: true, dryAt: dorm + 1, dryInput: 'Ore' }));
  assert.deepEqual(workshopAt(h, dorm + 1), { copies: 1, bps: 0, state: 'cold', lacking: ['Ore'], perHour: 0, dormant: true, dryAt: null, dryInput: null, t0: T0 });
  assert.equal(stock(settleS1(h, dorm + HOUR), ORE), 0n, 'the last thousandth was used: the dry-out taken first would have left it');
});

test('how long an input lasts is counted from what its store holds, to the thousandth: one thousandth is not nothing, nothing is not one, and what a store carries over counts with either', () => {
  // ore: 6 an hour made and 8 used, 2 an hour short. One thousandth lasts 3,600 / 2,000 of a second: one whole second
  const holding = (value, frac) => { const h = ratesAppliedAt0(converting(0, 500, 6, 20, 1, [0, 0, 0])); h.stores[ORE].value = value; h.stores[ORE].frac = frac; return h; };
  const short = { copies: 1, bps: 7500, state: 'short', lacking: ['Ore'], perHour: 3000, dormant: false, dryAt: null, dryInput: null, t0: T0 };
  assert.deepEqual(workshopAt(holding(1n, 0n), T0), full(1, 4000, { dryAt: T0 + 1, dryInput: 'Ore' }), 'one thousandth: a second at full speed');
  assert.deepEqual(workshopAt(holding(1n, 0n), T0 + 1), short);
  assert.deepEqual(workshopAt(holding(0n, 0n), T0), short, 'nothing: short from the first second');
  // nothing in the store and 3,000 / 3,600 of a thousandth carried over: that lasts a second too; 1,999 / 3,600 does not
  assert.deepEqual(workshopAt(holding(0n, 3_000n), T0), full(1, 4000, { dryAt: T0 + 1, dryInput: 'Ore' }));
  assert.deepEqual(workshopAt(holding(0n, 1_999n), T0), short);
});
