// item13-residents-local (2026-12-01): live local-play findings on the item ㉒ planner (#376). KEY-FREE, no network.
// R1: a left-out step's `missing` and its `why` text say whole resource units. The planner's stock simulation adds a
//     turn's production (perHour / 6, e.g. 40/6) per turn waited, so the stock goes fractional, and the live log said
//     `missing: {Food: 60.333333333333336, Wood: 175}` and `Food 0.3333333333333357 missing`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled, storesAt, missingOf } from '../resident/local/brain.mjs';
import { makePlan, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { GOALS } from '../resident/goals.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

const NOW = 1_800_000_000;
function village(stores, production) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(v * 1000)), rate: BigInt(production[i] * 1000), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: production.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const obsOf = raw => ({ bell: 10, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
  province: { resolvedNext: 9 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })) });

test('R1 missingOf: a fractional stock gives whole missing units (rounded up)', () => {
  const obs = { stores: RESOURCE_ORDER.map(() => ({ perHour: 40 })) };
  const m = missingOf(obs, [100, 50], [39.666666666666664, 49.66666666666667]);
  assert.deepEqual(m.short, { [RESOURCE_ORDER[0]]: 61, [RESOURCE_ORDER[1]]: 1 });
});

test('R1 makePlan: every left-out step says whole numbers (seeded villages, production not divisible by 6)', () => {
  let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
  let fractional = 0, leftSteps = 0;
  for (let k = 0; k < 200; k++) {
    const stores = [rnd(700), rnd(600), rnd(400), rnd(300), 0, rnd(300), 0, 0];
    const prod = [10 + rnd(50), 10 + rnd(40), 5 + rnd(30), 5 + rnd(20), 0, 5 + rnd(20), 0, 0];
    const obs = obsOf(village(stores, prod));
    const made = makePlan(obs, GOALS['village-first'], { limits: PLAN_LIMITS, mem: freshState({ wallet: 'W', goal: 'village-first', nation: 3 }) });
    for (const l of made?.left ?? []) {
      leftSteps++;
      for (const v of Object.values(l.missing ?? {})) if (!Number.isInteger(v)) fractional++;
      if (/\d\.\d/.test(l.why)) fractional++;
    }
  }
  assert.ok(leftSteps > 50, `the villages leave steps out (${leftSteps})`);
  assert.equal(fractional, 0);
});
