// verify-pr376 (independent verification of item ㉒): (V1) a property test over random stocks — no step of a plan is
// one the village cannot pay for within 10 turns of the step before it, checked by the executor's own checkStep in a
// scripted world, and the plan before ㉒ does stall on some of the same stocks; (V2) a charging model provider is never
// CALLED without allowModel (the transport, not only the answer, is gated); (V3) the client refuses --provider claude
// without --allow-paid-model before any read. No network, no key, no charge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled, storesAt, localRule } from '../resident/local/brain.mjs';
import { makePlan, checkStep, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { main } from '../resident/local/client.mjs';
import { modelProvider } from '../resident/local/model.mjs';
import { GOALS } from '../resident/goals.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { BUILD_ITEMS, baseProduction } from '../../../permutation-server/web/frontier/fland.mjs';
import { trainCost } from '../../../permutation-server/web/frontier/hud/rulebook.mjs';

const NOW = 1_800_000_000;
function village({ stores, production, reserve = 0 }) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(v * 1000)), rate: BigInt(Math.round(production[i] * 1000)), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: production.map(x => BigInt(Math.round(x * 1000))), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const obsOf = (raw, extra = {}) => ({ bell: 10, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
  province: { resolvedNext: 9 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })), ...extra });
const mem = () => freshState({ wallet: 'W', goal: 'village-first', nation: 3 });
// chain price written out here (holding.rs duplicate_cost: base × (2 + (n−1)²) / 2), not imported from the planner
const price = (base, n) => Math.floor((base * (2 + (n - 1) ** 2)) / 2);

/** Executes `steps` with the executor's checkStep each turn; production grows with each landed Build. → max wait, stalled? */
function execute(steps, raw0, reserve0, { turns = 400 } = {}) {
  const stores = raw0.stores.map(s => Number(s.value) / 1000), prod = raw0.production.map(x => Number(x) / 1000);
  let reserve = reserve0, i = 0, waited = 0, maxWait = 0;
  for (let t = 1; t <= turns && i < steps.length; t++) {
    prod.forEach((p, r) => { stores[r] += p / 6; });
    const obs = obsOf(village({ stores, production: prod, reserve }), { bell: 10 + t, province: { resolvedNext: 10 + t - 1 } });
    const s = steps[i];
    const r = checkStep({ ...s, idx: i }, obs, mem(), { patience: 10_000 });
    if (r.go) {
      const cost = s.name === 'Build' ? BUILD_ITEMS[s.fields.item].cost.map(c => price(c, s.expect.copy)) : s.name === 'Train' ? trainCost(0, s.fields.n, 1) : [];
      cost.forEach((c, k) => { stores[k] -= c; assert.ok(stores[k] >= -1e-6, `step ${s.note} sent with ${RESOURCE_ORDER[k]} ${stores[k]}`); });
      if (s.name === 'Build') prod[RESOURCE_ORDER.indexOf(BUILD_ITEMS[s.fields.item].resource)] += BUILD_ITEMS[s.fields.item].perHour;
      if (s.name === 'Train') reserve += s.fields.n;
      if (s.name === 'Muster') reserve -= s.fields.troops;
      maxWait = Math.max(maxWait, waited); i++; waited = 0;
    } else if (r.wait) waited++;
    else return { maxWait: Math.max(maxWait, waited), stalled: true, why: r.replan, at: s.note };
  }
  return { maxWait: Math.max(maxWait, waited), stalled: i < steps.length, at: steps[i]?.note };
}

function rng(seed) { let x = seed >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; }; }

test('V1 property, 400 random villages: every planned step is paid within 10 turns of the step before it (executor checkStep, scripted world); the pre-㉒ plan stalls on some', () => {
  const R = rng(0x376), W = PLAN_LIMITS.affordWithinBells;
  let cases = 0, oldOver = 0, empty = 0, withLeft = 0;
  for (let k = 0; k < 400; k++) {
    const stores = [0, 1, 2, 3, 4, 5, 6, 7].map(i => (i === 4 || i > 5 ? 0 : Math.floor(R() ** 2 * 4000)));
    // production = the tier-0 base + whole building copies (the record's copy count is read from production above base)
    const base = baseProduction(0).map(x => Number(x) / 1000);
    const production = base.map((b, i) => { const it = BUILD_ITEMS.find(x => RESOURCE_ORDER.indexOf(x.resource) === i && x.perHour > 0); return b + (it ? Math.floor(R() * 4) * it.perHour : 0); });
    const reserve = R() < 0.3 ? Math.floor(R() * 300) : 0;
    const raw = village({ stores, production, reserve });
    const obs = obsOf(raw);
    const p = makePlan(obs, GOALS['village-first'], { mem: mem() });
    if (!p) continue;
    cases++;
    if (!p.steps.length) { empty++; assert.ok(p.left.length > 0, 'no plan always says what is missing'); continue; }
    if (p.left.length) withLeft++;
    for (const l of p.left) assert.ok(typeof l.why === 'string' && l.why.length && l.missing && typeof l.missing === 'object', JSON.stringify(l));
    const e = execute(p.steps, raw, reserve);
    assert.ok(!e.stalled && e.maxWait <= W, `case ${k} stores ${stores} prod ${production} reserve ${reserve}: ${JSON.stringify(e)} steps ${p.steps.map(s => s.note).join(' | ')}`);
    const old = makePlan(obs, GOALS['village-first'], { limits: { ...PLAN_LIMITS, affordWithinBells: null }, mem: mem() });
    const eo = execute(old.steps, raw, reserve);
    if (eo.stalled || eo.maxWait > W) oldOver++;
  }
  assert.ok(cases >= 350, `cases ${cases}`);
  assert.ok(oldOver > 20 && withLeft > 20, `the property has teeth: pre-㉒ over-window ${oldOver}, plans with left-out steps ${withLeft}, empty ${empty}`);
  console.log(`# V1 cases ${cases}, pre-㉒ plans over the window ${oldOver}, ㉒ plans with left-out steps ${withLeft}, no-plan ${empty}`);
});

test('V2 a charging model provider without allowModel is never CALLED (no paid request), and the decision is refused', async () => {
  const raw = village({ stores: [3000, 3000, 3000, 3000, 0, 3000, 0, 0], production: [40, 30, 20, 15, 0, 15, 5, 0] });
  let calls = 0;
  const complete = async () => { calls++; return { text: '{"choice":"build:0","why":"x","commit":[],"drop":[]}', usage: { inputTokens: 1 } }; };
  const lines = [];
  const send = async () => { throw new Error('nothing may be sent'); };
  const st = mem();
  await localStep({ store: { state: st, save() {} }, observe: async () => obsOf(raw), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]),
    provider: modelProvider({ complete, name: 'paid', charges: true }) });
  assert.equal(calls, 0, 'the paid transport was called before the allow check');
  assert.equal(lines.find(([s]) => s === 'decide')?.[1].by, 'refused');
  assert.equal(lines.filter(([s]) => s === 'model').length, 0, 'no model usage line without a call');
  // allowed: called once
  await localStep({ store: { state: mem(), save() {} }, observe: async () => obsOf(raw), send: async (o, { onSigned }) => { onSigned('S'.padEnd(88, '1')); return { outcome: 'landed', signature: 'S'.padEnd(88, '1') }; }, follow: async () => 'landed', bellNow: async () => 10, log: () => {},
    provider: modelProvider({ complete, name: 'paid', charges: true }), allowModel: true });
  assert.equal(calls, 1);
});

test('V3 the client: --provider claude without --allow-paid-model exits 64 before any read or file; every other spelling too', async () => {
  const real = globalThis.fetch; let fetched = 0;
  globalThis.fetch = async () => { fetched++; throw new Error('no network in this test'); };
  const err = process.stderr.write; const said = []; process.stderr.write = s => { said.push(String(s)); return true; };
  try {
    const base = ['--launcher', 'http://127.0.0.1:41601', '--key', '/nonexistent/vpr376/k', '--dir', '/nonexistent/vpr376/d'];
    for (const extra of [['--provider', 'claude'], ['--provider', 'claude', '--model', 'claude-opus-5-5'], ['--provider', 'claude', '--commit-log'], ['--provider', 'Claude', '--allow-paid-model'], ['--provider', 'dry-model', '--allow-paid-model'], ['--allow-paid-model'], ['--allow-paid-model=1', '--provider', 'claude']]) {
      assert.equal(await main([...base, ...extra], { print: () => {} }), 64, extra.join(' '));
    }
  } finally { globalThis.fetch = real; process.stderr.write = err; }
  assert.equal(fetched, 0);
  assert.ok(said.length >= 7, said.join(''));
});
