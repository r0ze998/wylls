// What one order takes from its fee payer (src/frontier/payer-measure.mjs): an honest order is not called too dear because
// somebody else's order moved the same payer in the same moment, and a drain is never taken for that. The relay's Join and
// the page's act with it: frontier-test-gaps-61-sponsor-off.test.mjs, frontier-act-sponsor.test.mjs. Numbers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureOrder, MEASURE_PAUSE_MS, MEASURE_TRIES } from '../src/frontier/payer-measure.mjs';

/** Measure over `rows` of [pre, post, alone?]; → [what was lost in the one gone by, how many were taken, how often it waited]. */
async function measured(rows, most) {
  let n = 0; const waits = [];
  const m = await measureOrder(async () => { const [pre, post, alone] = rows[Math.min(n++, rows.length - 1)]; return { pre, post, alone }; }, most, { pause: async ms => { waits.push(ms); } });
  assert.ok(waits.every(ms => ms === MEASURE_PAUSE_MS));
  return [m.post === null ? null : m.pre - m.post, n, waits.length];
}

test('a good measurement counts at once; one that another order disturbed is taken again', async () => {
  assert.deepEqual(await measured([[100, 90]], 10), [10, 1, 0]);
  assert.deepEqual(await measured([[100, 80], [90, 80]], 10), [10, 2, 1], 'the other one took 10 in between');
  assert.deepEqual(await measured([[100, 70], [90, 70], [80, 70]], 10), [10, 3, 2], 'and again');
  assert.deepEqual(await measured([[100n, 80n], [90n, 80n]], 10n), [10n, 2, 1], 'the relay counts in BigInt');
});

test('a drain stays one: believed at once when nothing else moved, else when it says the same twice, and never after more than three tries', async () => {
  assert.deepEqual(await measured([[100, 80, true], [90, 80]], 10), [20, 1, 0]);
  assert.deepEqual(await measured([[100, 80], [100, 80], [90, 80]], 10), [20, 2, 1]);
  assert.deepEqual(await measured([[100, 60], [100, 70], [100, 80], [90, 80]], 10), [20, MEASURE_TRIES, MEASURE_TRIES - 1]);
  assert.equal(MEASURE_TRIES, 3);
});

test('a simulation without a balance, and one that fails, are for the caller', async () => {
  assert.deepEqual(await measured([[100, null], [90, 80]], 10), [null, 1, 0]);
  await assert.rejects(measureOrder(async () => { throw new Error('simulation'); }, 10), /simulation/);
});
