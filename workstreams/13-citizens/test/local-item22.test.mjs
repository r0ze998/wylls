// item ㉒ CivBench AI fixes (r0ze 2026-11-30 09:27): (1) EVERY win path pushed to the resident each turn, (2) no plan
// or promise of an order the village cannot pay for — the missing resources said instead, (3) the model's prompt path
// (a fake transport and the dry one; no network, no key, no charge anywhere in this file).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCandidates, localRule, LOCAL_ORDERS, ORDER_KINDS, WIDE_HOME_ORDER, settled, storesAt, missingOf } from '../resident/local/brain.mjs';
import { makePlan, makePlanSteps, checkStep, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { take, affordCheck, ruleCommitProvider, COMMIT_LIMITS } from '../resident/local/commit.mjs';
import { buildPrompt, parseAnswer, modelProvider, dryComplete, mockComplete, openaiChatBody, openaiCompatComplete, modelEndpoint, SYSTEM, ANSWER_SCHEMA, OPENAI_TEMPERATURE, COMMIT_ORDER_NAMES } from '../resident/local/model.mjs';
import { winPathsDigest } from '../../../permutation-gateway/src/frontier/local-play-win-paths.mjs';
import { GOALS } from '../resident/goals.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { BUILD_ITEMS } from '../../../permutation-server/web/frontier/fland.mjs';
import { trainCost } from '../../../permutation-server/web/frontier/hud/rulebook.mjs';

const NOW = 1_800_000_000;
const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
function village({ stores = [600, 500, 300, 200, 0, 300, 0, 0], production = PROD, reserve = 0 } = {}) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(v * 1000)), rate: BigInt(production[i] * 1000), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: production.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const obsOf = (raw, extra = {}) => ({ bell: 10, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
  province: { resolvedNext: 9 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })), ...extra });
const mem = (o = {}) => ({ ...freshState({ wallet: 'W', goal: 'village-first', nation: 3 }), ...o });
const memStore = st => ({ state: st, saves: [], save() { this.saves.push(JSON.parse(JSON.stringify(this.state))); } });
const fakeSig = n => `SIG${n}`.padEnd(88, '1');
const NO_ABLATION = { ...PLAN_LIMITS, affordWithinBells: null };

/**
 * A scripted world that EXECUTES a plan with ⑬'s own checkStep each turn (the executor's rule: a wait past
 * maxWaitBells stops the plan): stores grow by production per turn, a sent step pays its cost, a Build adds its
 * production, a Train adds to the reserve. → per step: {note, turn landed | null, waited}. The state of #341's log:
 * a village whose plan reached "Ore copy 3" with Wood production too low to pay for it in 10 turns.
 */
function runPlan(steps, raw0, { turns = 60 } = {}) {
  const stores = raw0.stores.map(s => Number(s.value) / 1000), prod = raw0.production.map(x => Number(x) / 1000);
  let reserve = 0;
  const out = [];
  let i = 0, waited = 0;
  for (let t = 1; t <= turns && i < steps.length; t++) {
    prod.forEach((p, r) => { stores[r] += p / 6; });
    const raw = village({ stores, production: prod, reserve });
    const obs = obsOf(raw, { bell: 10 + t, province: { resolvedNext: 10 + t - 1 } });
    const r = checkStep({ ...steps[i], idx: i }, obs, mem(), { patience: PLAN_LIMITS.maxWaitBells });
    if (r.go) {
      const s = steps[i];
      const cost = s.name === 'Build' ? BUILD_ITEMS[s.fields.item].cost.map(c => Math.floor((c * (2 + (s.expect.copy - 1) ** 2)) / 2)) : s.name === 'Train' ? trainCost(0, s.fields.n, 1) : [];
      cost.forEach((c, r2) => { stores[r2] -= c; });
      if (s.name === 'Build') prod[RESOURCE_ORDER.indexOf(BUILD_ITEMS[s.fields.item].resource)] += BUILD_ITEMS[s.fields.item].perHour;
      if (s.name === 'Train') reserve += s.fields.n;
      if (s.name === 'Muster') reserve -= s.fields.troops;
      out.push({ note: s.note, landed: t, waited }); i++; waited = 0;
    } else if (r.wait) { waited++; if (waited > PLAN_LIMITS.maxWaitBells) { out.push({ note: steps[i].note, landed: null, waited, why: r.wait }); break; } }
    else { out.push({ note: steps[i].note, landed: null, waited, why: r.replan }); break; }
  }
  return out;
}

test('S1 the stall #341 found: the plan before ㉒ holds "Ore copy 3" the village cannot pay for in 10 turns; the new plan leaves it out with what it misses', () => {
  const raw = village();
  const obs = obsOf(raw);
  const before = makePlan(obs, GOALS['village-first'], { limits: NO_ABLATION, mem: mem() });
  const after = makePlan(obs, GOALS['village-first'], { mem: mem() });
  assert.ok(before.steps.some(s => s.note === 'Ore copy 3'), 'the old plan had the unaffordable build');
  assert.ok(!after.steps.some(s => s.note === 'Ore copy 3'), 'the new plan does not');
  const ore3 = after.left.find(l => l.item === 3 && l.copy === 3);
  assert.ok(ore3 && ore3.missing.Wood > 0 && ore3.turns > PLAN_LIMITS.affordWithinBells, JSON.stringify(after.left));
  assert.match(ore3.why, /^Wood \d+ missing: production covers it in \d+ turn\(s\), past 10$/);
  // executed in a scripted world: the old plan stalls (waits past the window on its unaffordable step); every step of the
  // new plan lands within the window after the step before it
  const old = runPlan(before.steps, raw), now = runPlan(after.steps, raw);
  const oldOre3 = old.find(x => x.note === 'Ore copy 3');
  assert.ok(oldOre3 && (oldOre3.landed === null || oldOre3.waited > PLAN_LIMITS.affordWithinBells), `old plan: ${JSON.stringify(old)}`);
  assert.equal(now.length, after.steps.length, `new plan: every step landed ${JSON.stringify(now)}`);
  assert.ok(now.every(x => x.landed !== null && x.waited <= PLAN_LIMITS.affordWithinBells), JSON.stringify(now));
  // RAG@10 as scripts/ai-metrics counts it (steps with index < 10 landed within 10 turns of the plan)
  const rag = r => r.slice(0, 10).filter(x => x.landed !== null && x.landed <= 10).length / Math.min(10, r.length);
  assert.ok(rag(now) >= rag(old), `RAG@10 old ${rag(old)} new ${rag(now)}`);
});

test('S2 nothing affordable → no plan (the missing resources said); a Muster needs the reserve the plan\'s own trainings leave; makePlanSteps keeps its shape', () => {
  // no wood, no wood production: every build and every training is short for good
  const poor = obsOf(village({ stores: [10, 0, 0, 0, 0, 0, 0, 0], production: [40, 0, 20, 15, 0, 0, 5, 0] }));
  const p = makePlan(poor, GOALS['village-first'], { mem: mem() });
  assert.deepEqual(p.steps, []);
  assert.ok(p.left.length >= 9 && p.left.some(l => l.name === 'Muster' && l.missing.spearmen === 100), JSON.stringify(p.left));
  assert.ok(p.left.filter(l => l.name === 'Build').every(l => l.why), 'each left-out build says why');
  assert.deepEqual(makePlanSteps(poor, GOALS['village-first'], { mem: mem() }), []);
  assert.equal(makePlan({ holding: null }, GOALS['village-first']), null);
  // a rich village: nothing is left out (the plan is the one before ㉒)
  const rich = obsOf(village({ stores: [9000, 9000, 9000, 9000, 0, 9000, 0, 0] }));
  assert.deepEqual(makePlan(rich, GOALS['village-first'], { mem: mem() }).steps, makePlan(rich, GOALS['village-first'], { limits: NO_ABLATION, mem: mem() }).steps);
});

test('S3 held candidates carry their missing resources (structured) and production\'s turns; missingOf says "never" for a resource not made', () => {
  const obs = obsOf(village({ stores: [60, 40, 20, 20, 0, 50, 0, 0] }));
  const c = localCandidates(obs, mem({ joined: true, village: null }), {}).candidates;
  const b = c.find(x => x.id === 'build:2');
  assert.ok(b.held && b.short && b.short.Wood > 0 && Number.isInteger(b.coverTurns), JSON.stringify(b));
  const t = c.find(x => x.id === 'train:0');
  assert.ok(t.held && t.short && Object.keys(t.short).length, JSON.stringify(t));
  assert.deepEqual(missingOf({ stores: [{ value: 0, perHour: 0 }] }, [10]), { short: { Food: 10 }, turns: null });
  assert.deepEqual(missingOf({ stores: [{ value: 20, perHour: 6 }] }, [10]), { short: {}, turns: 0 });
});

test('S4 commitments: a promise the village cannot pay by its due turn is refused with what it misses; rule-commit no longer promises it (#341: 9 of 9 misses)', () => {
  // the #341 state: the next build of the plan is far out of reach
  const obs = obsOf(village({ stores: [60, 0, 0, 20, 0, 900, 0, 0], production: [40, 3, 1, 15, 0, 15, 5, 0] }));
  const { candidates } = localCandidates(obs, mem({ joined: true }), {});
  const next = candidates.find(x => x.kind === 'build' && /the next of my plan/.test(x.why));
  assert.ok(next?.short && next.coverTurns > COMMIT_LIMITS.dueTurns, JSON.stringify(next));
  const st = mem();
  const r = take(st, { commit: [{ order: 'Build', target: { item: next.order.fields.item }, dueTurn: 20 }] }, { bell: 10, orders: LOCAL_ORDERS, afford: affordCheck(candidates) });
  assert.equal(r.made.length, 0);
  assert.match(r.refused[0].why, /^short (Wood|Stone) \d+: production covers it in \d+ turn\(s\), after due turn 20$/);
  // without the check (the shape before ㉒) the same promise was taken
  assert.equal(take(mem(), { commit: [{ order: 'Build', target: { item: next.order.fields.item }, dueTurn: 20 }] }, { bell: 10, orders: LOCAL_ORDERS }).made.length, 1);
  // an affordable promise still passes; an order with no priced candidate passes
  const ok = affordCheck([{ order: { name: 'Build', fields: { item: 1 } }, short: { Wood: 5 }, coverTurns: 2 }]);
  assert.equal(ok({ order: 'Build', target: { item: 1 }, dueTurn: 15 }, 10), null);
  assert.equal(ok({ order: 'Harvest', dueTurn: 15 }, 10), null);
  const rc = ruleCommitProvider({ localRule }).decide({ candidates, obs: { ...obs, commitments: [] } });
  assert.deepEqual(rc.commit, [], 'the TEST provider does not promise the unpayable build');
});

const paths = (warnings = []) => Object.freeze({ schema: 'wylls-win-paths/1', on: true, turn: 10, nation: 3,
  paths: [{ id: 'territory', kind: 'hegemony', live: true, summary: { goal: 'hold 2 captured flag keeps for 144 turns each', round: 1, leader: null }, own: { captured: 0, capturedLong: 0, need: 2, turnsToNeed: null } },
    { id: 'science', kind: 'science', live: false, why: 'research was never started in this world (no research record)' },
    { id: 'economy', kind: 'construction', live: false, why: 'not built yet' }, { id: 'exploration', kind: 'exploration', live: false, why: 'not built yet' }, { id: 'diplomacy', kind: 'diplomacy', live: false, why: 'design waits' }],
  warnings, territory: { schema: 'wylls-world-goals-digest/1', on: true, turn: 10, round: 1, need: 2, holdTurns: 144, nation: 3, hasVillage: true, own: null, flags: [], nations: [], achievements: [], warnings: warnings.filter(w => w.path === 'territory'), fog: '' } });

test('P1 every win path each turn: obs.winPaths is the block, obs.worldGoals its territory digest (flag-aware unchanged), one `paths` line a turn', async () => {
  const st = mem(); const lines = []; const seen = [];
  const raw = village({ stores: [3000, 3000, 3000, 3000, 0, 3000, 0, 0], reserve: 200 });
  const w = paths([{ path: 'territory', kind: 'own-flag-contested', p: 1, q: 0, by: 4 }]);
  const provider = { name: 'spy', charges: false, decide: x => { seen.push(x.obs); return localRule(x); } };
  const send = async (order, { onSigned }) => { onSigned(fakeSig(10)); return { outcome: 'landed', signature: fakeSig(10) }; };
  await localStep({ store: memStore({ ...st, goal: 'flag-aware' }), observe: async () => obsOf(raw), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]), goals: { look: async () => w }, provider });
  assert.equal(seen[0].winPaths, w);
  assert.equal(seen[0].worldGoals, w.territory);
  const pl = lines.filter(([s]) => s === 'paths');
  assert.equal(pl.length, 1);
  assert.deepEqual(pl[0][1], { bell: 10, on: true, paths: ['territory:live', 'science:off', 'economy:off', 'exploration:off', 'diplomacy:off'], warnings: ['territory/own-flag-contested'] });
  assert.equal(lines.filter(([s]) => s === 'goals').length, 1, 'the #341 goals line stays');
  assert.equal(lines.find(([s]) => s === 'act')[1].order, 'Muster', 'flag-aware still defends from the territory digest');
  // a goals look that answers the old digest (no paths) is unchanged: no paths line, no winPaths
  const l2 = []; const seen2 = [];
  await localStep({ store: memStore(mem()), observe: async () => obsOf(raw), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => l2.push([s, f]), goals: { look: async () => w.territory }, provider: { ...provider, decide: x => { seen2.push(x.obs); return localRule(x); } } });
  assert.equal(seen2[0].winPaths, undefined);
  assert.equal(l2.filter(([s]) => s === 'paths').length, 0);
});

test('P2 the model\'s prompt: all five paths, warnings with their path, MISSING per held order, open commitments; the system prefix never changes', () => {
  const obs = { ...obsOf(village({ stores: [60, 40, 20, 20, 0, 50, 0, 0] })), winPaths: paths([{ path: 'territory', kind: 'rival-near-need', nation: 1, captured: 1, need: 2 }]), commitments: [{ id: 'c1', order: 'Build', target: { item: 2 }, dueTurn: 15, dueIn: 5 }] };
  const { candidates } = localCandidates(obs, mem({ joined: true }), {});
  const p = buildPrompt({ candidates, obs });
  assert.equal(p.system, SYSTEM);
  for (const id of ['territory', 'science', 'economy', 'exploration', 'diplomacy']) assert.match(p.user, new RegExp(`^- ${id} \\(`, 'm'), id);
  assert.match(p.user, /^- territory \(hegemony\): LIVE — hold 2 captured flag keeps/m);
  assert.match(p.user, /^- science \(science\): not live — research was never started/m);
  assert.match(p.user, /^- \[territory\] rival-near-need nation=1 captured=1 need=2$/m);
  assert.match(p.user, /^- build:2 HELD: .* · MISSING Wood \d+ — production covers it in \d+ turn\(s\)$/m);
  assert.match(p.user, /^- c1: Build \{"item":2\} due turn 15 \(in 5\)$/m);
  // no win paths read: said, never a blank block
  assert.match(buildPrompt({ candidates: [], obs: { bell: 3, worldGoals: { on: false, why: 'the world\'s goals were not read' } } }).user, /^- \(the world's goals were not read this turn: the world's goals were not read\)$/m);
  assert.ok(!/\d{13}|turn \d/.test(SYSTEM), 'nothing variable in the cached prefix');
  assert.deepEqual(ANSWER_SCHEMA.required, ['choice', 'why', 'commit', 'drop']);
});

test('P3 a model provider through the runner: its answer passes the fail-closed boundary; a charging one needs allowModel; usage is logged; the call cap holds', async () => {
  const raw = village({ stores: [3000, 3000, 3000, 3000, 0, 3000, 0, 0] });
  const send = async (order, { onSigned }) => { onSigned(fakeSig(10)); return { outcome: 'landed', signature: fakeSig(10) }; };
  const prompts = [];
  const fake = text => async x => { prompts.push(x); return { text, usage: { inputTokens: 1000, outputTokens: 50, cacheReadTokens: 400 } }; };
  const run = async (provider, extra = {}) => { const lines = []; await localStep({ store: memStore(mem()), observe: async () => ({ ...obsOf(raw), winPaths: undefined }), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]), provider, ...extra }); return lines; };
  // a charging provider without allowModel: refused (wait), no order
  let l = await run(modelProvider({ complete: fake('{"choice":"build:0","why":"food","commit":[],"drop":[]}'), name: 'm', charges: true }));
  assert.equal(l.find(([s]) => s === 'decide')[1].by, 'refused');
  assert.equal(l.filter(([s]) => s === 'act').length, 0);
  // with allowModel: the model's choice is sent; its usage logged as a `model` line
  l = await run(modelProvider({ complete: fake('{"choice":"build:0","why":"food","commit":[],"drop":[]}'), name: 'm', charges: true }), { allowModel: true });
  assert.deepEqual([l.find(([s]) => s === 'act')[1].order, l.find(([s]) => s === 'act')[1].fields.item], ['Build', 0]);
  assert.deepEqual(l.find(([s]) => s === 'model')[1].inputTokens, 1000);
  assert.equal(prompts.at(-1).schema, ANSWER_SCHEMA);
  // a held choice, an unknown id, bad JSON → wait (never a send)
  for (const text of ['{"choice":"muster:0","why":"x","commit":[],"drop":[]}', '{"choice":"nuke","why":"x","commit":[],"drop":[]}', 'I think build']) {
    l = await run(modelProvider({ complete: fake(text), name: 'm', charges: false }));
    assert.equal(l.filter(([s]) => s === 'act').length, 0, text);
  }
  // the cap: the second ask makes no call
  const capped = modelProvider({ complete: fake('{"choice":"wait","why":"x","commit":[],"drop":[]}'), name: 'm', charges: false, maxCalls: 1 });
  const n0 = prompts.length;
  await capped.ask({ candidates: [], obs: {} }); const a = await capped.ask({ candidates: [], obs: {} });
  assert.equal(prompts.length - n0, 1); assert.match(a.why, /call cap 1/);
  // the dry transport: the local rule's choice, the prompt counted, no network
  const dry = modelProvider({ complete: dryComplete(), name: 'dry', charges: false });
  const { candidates } = localCandidates(obsOf(raw), mem({ joined: true }), {});
  const d = await dry.ask({ candidates, obs: obsOf(raw) });
  assert.equal(d.choice, localRule({ candidates }).choice);
  assert.ok(d.usage.estimated && d.usage.inputTokens > 50);
});

test('P3b openai-compat and mock share the prompt, the schema and the call cap; a paid call is not sent', async () => {
  assert.match(SYSTEM, /speak only as a resident/);
  assert.ok(!/\d{13}|turn \d/.test(SYSTEM));
  assert.equal(modelEndpoint('http://127.0.0.1:11434/v1')?.paid, false);
  assert.equal(modelEndpoint('https://api.openai.com/v1')?.paid, true);
  assert.equal(modelEndpoint('http://api.openai.com/v1'), null);
  assert.equal(modelEndpoint('https://user:k@api.openai.com/v1'), null);
  const body = openaiChatBody({ system: SYSTEM, user: 'TURN 1', schema: ANSWER_SCHEMA, model: 'gpt-4o' });
  assert.equal(body.temperature, OPENAI_TEMPERATURE);
  assert.equal(body.messages[0].content, SYSTEM);
  assert.equal(body.response_format.json_schema.schema, ANSWER_SCHEMA);
  let fetched = 0;
  const paid = openaiCompatComplete({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', paid: true, allowPaid: false, fetch: async () => { fetched += 1; throw new Error('network'); } });
  await assert.rejects(() => paid({ system: SYSTEM, user: 'x', schema: ANSWER_SCHEMA }), /allow-paid-model/);
  assert.equal(fetched, 0);
  const calls = [];
  const free = openaiCompatComplete({ baseUrl: 'http://127.0.0.1:9/v1', model: 'local', paid: false, allowPaid: false, fetch: async (_u, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"choice":"wait","why":"w","commit":[],"drop":[]}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1 } }) }; } });
  const r = await free({ system: SYSTEM, user: 'TURN 2', schema: ANSWER_SCHEMA });
  assert.equal(r.text.includes('"choice":"wait"'), true);
  assert.equal(r.usage.inputTokens, 3);
  assert.equal(calls[0].temperature, 0);
  assert.equal(calls[0].model, 'local');
  const mock = modelProvider({ complete: mockComplete(), name: 'mock', charges: false, maxCalls: 2 });
  const cand = [{ id: 'train:0', held: false, score: 1, order: { name: 'Train', fields: {} } }];
  const a = await mock.ask({ candidates: cand, obs: { bell: 4 } });
  assert.equal(a.choice, 'wait');
  assert.equal(a.why, 'save Ore for walls');
  assert.equal(a.commit[0].order, 'Harvest');
  assert.equal(a.commit[0].dueTurn, 6);
  const b = await mock.ask({ candidates: cand, obs: { bell: 5 } });
  assert.equal(b.choice, 'train:0');
  const capped = await mock.ask({ candidates: [], obs: { bell: 6 } });
  assert.match(capped.why, /call cap 2/);
});

test('P4 parseAnswer (the client\'s flags: local-item22-client.test.mjs)', () => {
  assert.deepEqual(parseAnswer('```json\n{"choice":"build:1","why":"w","commit":[{"order":"Build","item":1,"dueTurn":20}],"drop":[]}\n```'), { choice: 'build:1', why: 'w', commit: [{ order: 'Build', dueTurn: 20, target: { item: 1 } }], drop: [] });
  assert.equal(parseAnswer('{"why":"no choice"}').choice, 'wait');
});

test('P6 (Q-I22M-1 a, D-item22-measure-2) the prompt requires the exact order name, and a commitment written that way is kept within 10 turns', async () => {
  // The order names the resident actually accepts (client.mjs --commit-log). The prompt and the answer schema must name each one.
  const orders = [...new Set([...Object.values(ORDER_KINDS), WIDE_HOME_ORDER, 'WideTrain', 'WideMuster', 'WideDepart'])];
  assert.deepEqual([...COMMIT_ORDER_NAMES].sort(), [...orders].sort());
  assert.match(SYSTEM, /"order" must be the exact order name/);
  assert.match(SYSTEM, /never a candidate id/);
  const orderDesc = ANSWER_SCHEMA.properties.commit.items.properties.order.description ?? '';
  assert.match(orderDesc, /exact order name/);
  for (const name of orders) {
    assert.match(SYSTEM, new RegExp(`\\b${name}\\b`), `system prompt names ${name}`);
    assert.match(orderDesc, new RegExp(`\\b${name}\\b`), `schema names ${name}`);
  }
  const bell0 = 10, due = bell0 + COMMIT_LIMITS.dueTurns;
  // Every exact name the prompt lists is accepted. A candidate id, a lower-case kind, and a description are still refused.
  for (const order of orders) {
    const one = take(mem(), { commit: [{ order, dueTurn: due }] }, { bell: bell0, orders });
    assert.deepEqual(one.refused, [], order);
    assert.equal(one.made[0].order, order);
  }
  for (const bad of ['build:2', 'build', 'the next of my plan']) {
    const refused = take(mem(), { commit: [{ order: bad, dueTurn: due }] }, { bell: bell0, orders });
    assert.match(refused.refused[0].why, new RegExp(`^order ${bad.slice(0, 40)} is not one of mine$`), bad);
  }
  // Through the runner, with a fake transport (no network, no key): commit Build by its exact name, then land that Build inside the window.
  const raw = village({ stores: [3000, 3000, 3000, 3000, 0, 3000, 0, 0] });
  const st = mem(); const store = memStore(st); const lines = []; const systems = []; let bell = bell0; let item = null; let buildId = null;
  const complete = async ({ system, candidates }) => {
    systems.push(system);
    const build = (candidates ?? []).find(c => c.order?.name === 'Build' && !c.held && Number.isInteger(c.order.fields?.item));
    if (!build) return { text: JSON.stringify({ choice: 'wait', why: 'no free build', commit: [], drop: [] }) };
    if (item === null) { item = build.order.fields.item; buildId = build.id; }
    const first = systems.length === 1;
    const text = first
      ? { choice: 'wait', why: 'commit the next build by its exact order name', commit: [{ order: 'Build', item, dueTurn: due }], drop: [] }
      : { choice: buildId, why: 'land the build I committed to', commit: [], drop: [] };
    return { text: JSON.stringify(text), usage: { inputTokens: 10, outputTokens: 5 } };
  };
  const step = () => localStep({ store, observe: async () => obsOf(raw, { bell }), send: async (order, { onSigned }) => { onSigned(fakeSig(bell)); return { outcome: 'landed', signature: fakeSig(bell) }; }, follow: async () => 'landed', bellNow: async () => bell, log: (s, f) => lines.push([s, f]), provider: modelProvider({ complete, name: 'm', charges: false }), commits: { orders } });
  const first = await step();
  assert.equal(first.did, 'wait', JSON.stringify(lines.filter(([s]) => s === 'decide' || s === 'commit')));
  assert.equal(systems[0], SYSTEM);
  assert.deepEqual(parseAnswer(JSON.stringify({ choice: 'wait', why: 'w', commit: [{ order: 'Build', item, dueTurn: due }], drop: [] })).commit, [{ order: 'Build', dueTurn: due, target: { item } }]);
  const made = lines.filter(([s, f]) => s === 'commit' && f.what === 'made');
  assert.equal(made.length, 1, JSON.stringify(lines.filter(([s]) => s === 'commit')));
  assert.deepEqual([made[0][1].order, made[0][1].target, made[0][1].dueTurn], ['Build', { item }, due]);
  bell = st.nextDecisionBell;
  assert.ok(bell > bell0 && bell <= due, `the next turn ${bell} is inside the commitment's due window`);
  const second = await step();
  assert.equal(second.did, 'act', JSON.stringify(lines.filter(([s]) => s === 'decide' || s === 'commit')));
  assert.equal(second.order, 'Build');
  const kept = lines.filter(([s, f]) => s === 'commit' && f.what === 'kept');
  assert.equal(kept.length, 1, JSON.stringify(lines.filter(([s]) => s === 'commit')));
  assert.equal(kept[0][1].order, 'Build');
  assert.equal(kept[0][1].lag, bell - bell0);
  assert.ok(kept[0][1].lag <= COMMIT_LIMITS.dueTurns && kept[0][1].stats.keptWithinN === 1);
  assert.equal(lines.filter(([s, f]) => s === 'commit' && f.what === 'refused').length, 0);
});

test('P5 the win-paths block from a judge answer (main\'s: territory only) → the prompt shows territory live and science "not in this world"', () => {
  const answer = { ok: true, kind: 'world-goals', bell: 10, goals: [{ id: 'flag-keeps', live: true }, { id: 'world-first-tech', live: false }],
    flagKeeps: { round: 1, need: 2, holdBells: 144, flags: [], progress: [{ nation: 3, held: 1, captured: 0, capturedLong: 0, reachAt: null }] }, achievements: [] };
  const w = winPathsDigest({ answer, faction: 3, hasVillage: false, seenKeeps: null, bell: 10 });
  const p = buildPrompt({ candidates: [], obs: { bell: 10, faction: 3, winPaths: w } });
  assert.match(p.user, /^- science \(science\): not live — research was never started in this world/m);
  assert.equal(w.paths.length, 5);
});
