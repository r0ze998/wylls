// The living map's memory budget for the map's kept pictures (permutation-server/web/frontier/living/budget.mjs):
// larger caps only on a machine that says it has the memory; a phone keeps the map's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheBudget, machineNow, DEFAULT_BUDGET } from '../../permutation-server/web/frontier/living/budget.mjs';

test('a machine with 8 GB keeps layers of 32 million pixels; with 4 GB, 20 million; with less, the map\'s own', () => {
  assert.deepEqual(cacheBudget({ memoryGb: 8 }), { still: 32_000_000, apron: 40_000_000 });
  assert.deepEqual(cacheBudget({ memoryGb: 4 }), { still: 20_000_000, apron: 26_000_000 });
  assert.deepEqual(cacheBudget({ memoryGb: 2 }), DEFAULT_BUDGET);
  assert.deepEqual(cacheBudget({ memoryGb: 0.5, cores: 16 }), DEFAULT_BUDGET, 'what it says of its memory counts before its cores');
  assert.deepEqual(DEFAULT_BUDGET, { still: null, apron: null });
});

test('a browser that does not say its memory gets the larger caps only with eight cores or more', () => {
  assert.deepEqual(cacheBudget({ cores: 8 }), { still: 32_000_000, apron: 40_000_000 });
  assert.deepEqual(cacheBudget({ cores: 4 }), DEFAULT_BUDGET);
  assert.deepEqual(cacheBudget({}), DEFAULT_BUDGET);
  assert.deepEqual(cacheBudget(), DEFAULT_BUDGET);
});

test('a phone or a tablet keeps the map\'s own caps, whatever it says', () => {
  assert.deepEqual(cacheBudget({ memoryGb: 8, cores: 8, touch: true }), DEFAULT_BUDGET);
});

test('the apron\'s cap holds the still layer and its margin: a ground canvas the still cap takes is not left without an apron', () => {
  for (const b of [cacheBudget({ memoryGb: 8 }), cacheBudget({ memoryGb: 4 })]) {
    // (a 16:9 canvas of exactly the still cap, with the apron's full margin of 256 device px on every side)
    const h = Math.sqrt(b.still * 9 / 16), w = b.still / h;
    assert.ok((w + 512) * (h + 512) <= b.apron, `${b.still} px with its margin fits ${b.apron}`);
  }
});

test('machineNow reads what the browser says, and nothing where there is no browser', () => {
  assert.deepEqual(machineNow({ deviceMemory: 8, hardwareConcurrency: 14 }, { matchMedia: () => ({ matches: false }) }), { memoryGb: 8, cores: 14, touch: false });
  assert.deepEqual(machineNow({ deviceMemory: 4, hardwareConcurrency: 8 }, { matchMedia: () => ({ matches: true }) }), { memoryGb: 4, cores: 8, touch: true });
  assert.deepEqual(machineNow(undefined, {}), { memoryGb: undefined, cores: undefined, touch: false });
});
