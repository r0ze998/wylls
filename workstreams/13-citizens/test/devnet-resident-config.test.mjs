// ⑬ devnet resident, OPERATOR-PAID (item13-devnet-residents, r0ze 2026-12-07 18:55): the KEY-FREE half — the resident's
// own daily limits, the operator's worst-case counts, its arguments, the herald pin and discovery's refusals. No key is
// made or used (addresses are fixed strings); no network. The signing half: devnet-resident.test.mjs (key tests list).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { seasonAddresses } from '../../../permutation-server/web/frontier/faddr.mjs';
import { discoverDevnet, createBudget, worstOf, operatorDay, heraldGetJson, WORST_LAMPORTS, DEVNET_INFO_SCHEMA } from '../resident/devnet/transport.mjs';
import { parseArgs, HARD_LIMITS } from '../resident/devnet/client.mjs';
import * as p2Brain from '../resident/local/brain.mjs';
import { freshState as p2FreshState } from '../resident/local/journal.mjs';
import { GOALS as P2_GOALS } from '../resident/goals.mjs';
import { ARCHETYPES, ARCHETYPE_NAMES, archetypeOf, goalWith } from '../resident/personality.mjs';
import { RESOURCE_ORDER as P2_RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { BUILD_ITEMS as P2_BUILD_ITEMS } from '../../../permutation-server/web/frontier/fland.mjs';

const PROGRAM = 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr';
const SEASON_ID = '3';
const SEASON = seasonAddresses(PROGRAM, SEASON_ID).season;
const RULESET = 'e9059c9307189f337b00a4b2166b72a46e1cbbf888068ed1057067546d89de70';
const GW = 'https://devnet.example/gw';
const HERALD = 'https://devnet.example';
const WALLET = '9kXiwoRXKDA6DJc2KfatzFyPJyYTzNB6CQAduzqb9zmU';
const tmp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'ws13-devnet-')); return { d, done: () => rmSync(d, { recursive: true, force: true }) }; };
async function withFetch(fake, work) { const old = globalThis.fetch; globalThis.fetch = fake; try { return await work(); } finally { globalThis.fetch = old; } }
/** The devnet-play info and sponsor view only (discovery reads nothing else). */
function infoGateway(o = {}) {
  o = { join: true, village: true, acts: true, ...o };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  return async (url, init = {}) => {
    const g = new URL(url).pathname.slice(3), body = init.body ? JSON.parse(init.body) : null;
    if (g === '/f/devnet-play/act/context' && body?.schema === DEVNET_INFO_SCHEMA) {
      return json(200, { schema: DEVNET_INFO_SCHEMA, cluster: o.cluster ?? 'devnet', program: PROGRAM, season: SEASON, season_id: SEASON_ID, ruleset_hash: RULESET, commands: ['Join', 'PlaceHome', 'Harvest'],
        join: { sponsored: o.join }, ...(o.village ? { first_village: { sponsored: true } } : {}),
        actions: o.acts ? { sponsored: true, commands: ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim'] } : { sponsored: false, commands: [] } });
    }
    if (g === '/f/sponsor/join') return json(200, { on: true, available: true });
    return json(404, { code: 'NotFound' });
  };
}

test('DR5 the resident\'s OWN daily limits: sends, lamports (operator worst case) and the gap; kept across a restart; the day is the operator\'s (JST)', () => {
  const w = tmp();
  try {
    let now = Date.UTC(2026, 11, 7, 10, 0, 0);
    const b = createBudget({ dir: w.d, maxSends: 3, maxLamports: WORST_LAMPORTS.Join + WORST_LAMPORTS.village + WORST_LAMPORTS.act, minGapMs: 1000, now: () => now });
    assert.equal(b.check(WORST_LAMPORTS.Join), null); b.spend(WORST_LAMPORTS.Join);
    assert.match(b.check(WORST_LAMPORTS.village).why, /gap/); now += 1000;
    b.spend(WORST_LAMPORTS.village); now += 1000;
    b.spend(WORST_LAMPORTS.act); now += 1000;
    assert.match(b.check(WORST_LAMPORTS.act).why, /3 operator-paid sends/);
    const again = createBudget({ dir: w.d, maxSends: 10, maxLamports: WORST_LAMPORTS.Join + WORST_LAMPORTS.village + WORST_LAMPORTS.act, minGapMs: 1000, now: () => now });
    assert.match(again.check(WORST_LAMPORTS.act).why, /lamports/, 'a restart keeps the day\'s count');
    now = operatorDay(now).endsAtMs;   // JST midnight
    assert.equal(again.check(WORST_LAMPORTS.act), null, 'the next operator day starts afresh');
    assert.equal(new Date(operatorDay(Date.UTC(2026, 11, 7, 14, 59)).endsAtMs).toISOString(), '2026-12-07T15:00:00.000Z');
  } finally { w.done(); }
});

test('DR8 discovery refuses a gateway whose operator does not pay the whole start, another program, or another cluster', async () => {
  for (const [opts, want] of [[{ join: false }, /Join/], [{ village: false }, /first village/], [{ acts: false }, /village acts/]]) {
    await withFetch(infoGateway(opts), async () => {
      await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET }), e => e.code === 'DevnetNotOperatorPaid' && want.test(e.message));
    });
  }
  await withFetch(infoGateway(), async () => {
    await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET, expect: { program: SEASON } }), e => e.code === 'DevnetGatewayWrong');
    await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET, expect: { season: PROGRAM } }), e => e.code === 'DevnetGatewayWrong');
    const ok = await discoverDevnet({ gateway: GW, wallet: WALLET, expect: { program: PROGRAM, season: SEASON } });
    assert.deepEqual([...ok.acts], ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim']);
  });
  for (const cluster of ['mainnet-beta', 'testnet', 'localnet']) {
    await withFetch(infoGateway({ cluster }), async () => {
      await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET }), e => e.code === 'DevnetGatewayWrong', cluster);
    });
  }
});

test('DR9 worstOf: the operator\'s worst-case count per order; null for what the operator does not pay', () => {
  assert.equal(worstOf({ name: 'Join' }), 2_610_960);
  assert.equal(worstOf({ name: 'PlaceHome' }), 7_162_640);
  assert.equal(worstOf({ name: 'FileTicket' }, { holding: true }), null);
  assert.equal(worstOf({ name: 'Muster' }), 10_000);
  assert.equal(worstOf({ name: 'Depart' }), null);
});

test('DR10 the client\'s arguments: https or loopback only, two different key files, its own hard ceilings', () => {
  const base = ['--gateway', GW, '--herald', HERALD, '--key', '/tmp/a.json', '--session-key', '/tmp/b.json', '--dir', '/tmp/ws13-dr10'];
  const o = parseArgs(base);
  assert.equal(o.maxSendsDay, 48); assert.equal(o.maxLamportsDay, 20_000_000); assert.equal(o.minGapMs, 20_000);
  assert.equal(parseArgs([...base.slice(0, 2), '--herald', 'http://127.0.0.1:41591/', ...base.slice(4)]).herald, 'http://127.0.0.1:41591');
  assert.throws(() => parseArgs(['--gateway', 'http://devnet.example/gw', ...base.slice(2)]), /https/);
  assert.throws(() => parseArgs([...base.slice(0, 6), '--session-key', '/tmp/a.json', ...base.slice(8)]), /two different files/);
  assert.throws(() => parseArgs([...base, '--max-sol-day', String(HARD_LIMITS.maxSolDay + 0.01)]), /at most/);
  assert.throws(() => parseArgs([...base, '--max-sends-day', '201']), /1\.\.200/);
  assert.throws(() => parseArgs([...base, '--min-gap-ms', '100']), /5000/);
});

test('DR13 the herald reads are pinned to the ONE herald base given (https or loopback): another origin or a look-alike prefix is refused', async () => {
  const calls = [];
  const get = heraldGetJson('https://devnet.example', { fetch: async u => { calls.push(u); return new Response('{"ok":1}', { status: 200 }); } });
  assert.deepEqual(await get('https://devnet.example/h/status'), { ok: 1 });
  await assert.rejects(get('https://evil.example/h/status'), /not this resident's herald/);
  await assert.rejects(get('https://devnet.example.evil/h/status'), /not this resident's herald/);
  assert.equal(calls.length, 1);
});

// ---- p2-ai-residents-chronicle (2026-12-23): personalities over the brain's own candidates (resident/personality.mjs).
// (the pure half — the weights on a candidate list, the voice and its hard inference budget — is in
//  scripts/devnet/test/ai-residents-voice.test.mjs; the client end to end in devnet-resident.test.mjs DR14)
const P2_NOW = 1_800_000_000, P2_PROD = [40, 30, 20, 15, 0, 15, 5, 0];
function p2Village({ stores = [2000, 2000, 1500, 1500, 0, 1500, 0, 0], reserve = 200 } = {}) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: P2_NOW,
    stores: stores.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(P2_PROD[i] * 1000), cap: 2_000_000n, t0: BigInt(P2_NOW), frac: 0n })),
    production: P2_PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const obsOf = (raw, extra = {}) => ({ bell: 10, nowSecs: P2_NOW, genesisTs: P2_NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
  province: { resolvedNext: 9 }, settled: p2Brain.settled(raw, P2_NOW), stores: p2Brain.storesAt(raw, P2_NOW, P2_RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })), ...extra });
const mem = (o = {}) => ({ ...p2FreshState({ wallet: 'W', goal: 'village-first', nation: 3 }), ...o });
const village = p2Village;
const { localCandidates, localRule } = p2Brain;
const choiceOf = (obs, m) => localRule(localCandidates(obs, m)).choice;
const resourceOfChoice = id => (id.startsWith('build:') ? P2_BUILD_ITEMS[Number(id.slice(6))].resource : id);

test('DR15 (p2) four archetypes, four different decisions on the same village; no archetype decides as before', () => {
  const rich = obsOf(village());
  const plain = localCandidates(rich, mem());
  assert.match(localRule(plain).choice, /^build:/, 'the default builds its plan');
  const by = Object.fromEntries(ARCHETYPE_NAMES.map(a => [a, choiceOf(rich, mem({ archetype: a }))]));
  assert.deepEqual(ARCHETYPE_NAMES, ['expansionist', 'fortifier', 'scholar', 'raider']);
  assert.equal(new Set(Object.values(by)).size, 4, `four different choices: ${JSON.stringify(by)}`);
  assert.equal(by.fortifier, 'muster:0', 'a fortifier forms its guard first');
  assert.equal(by.raider, 'train:0', 'a raider trains before it builds');
  assert.equal(resourceOfChoice(by.scholar), 'Gold', 'a scholar builds for gold first');
  assert.match(by.expansionist, /^build:/, 'an expansionist grows its economy');
  assert.notEqual(resourceOfChoice(by.expansionist), 'Gold');
  // off by default: no archetype, null and an unknown name leave every candidate as it was
  for (const off of [undefined, null, '', 'berserker']) assert.deepEqual(localCandidates(rich, mem(off === undefined ? {} : { archetype: off })), plain, `archetype ${JSON.stringify(off)}`);
  assert.equal(goalWith(P2_GOALS['village-first'], null), P2_GOALS['village-first'], 'the same goal object without an archetype');
  assert.equal(archetypeOf('berserker'), null);
  // the log says which weights were applied
  assert.ok(localCandidates(rich, mem({ archetype: 'raider' })).why.some(w => /^raider weights: .*train/.test(w)));
});

test('DR16 (p2) the same archetype is steady (pure), holds its own horizon and reserve, and never changes the owner\'s goal weights', () => {
  const rich = obsOf(village());
  for (const a of ARCHETYPE_NAMES) {
    assert.deepEqual(localCandidates(rich, mem({ archetype: a })), localCandidates(rich, mem({ archetype: a })), a);
    const g = goalWith(P2_GOALS['surplus-use'], a);
    assert.deepEqual([g.growth, g.use], [P2_GOALS['surplus-use'].growth, P2_GOALS['surplus-use'].use], `${a}: growth / use stay the goal's`);
    assert.equal(typeof ARCHETYPES[a].words, 'string');
    assert.ok(Object.isFrozen(ARCHETYPES[a]) && Object.isFrozen(ARCHETYPES[a].weights));
  }
  assert.equal(goalWith(P2_GOALS['village-first'], 'expansionist').planDepth, 3);
  assert.ok(goalWith(P2_GOALS['village-first'], 'fortifier').reserve > P2_GOALS['village-first'].reserve, 'a fortifier keeps a deeper reserve');
  assert.ok(goalWith(P2_GOALS['village-first'], 'raider').reserve < P2_GOALS['village-first'].reserve, 'a raider a thinner one');
  assert.equal(P2_GOALS['village-first'].planDepth, 2, 'the goal itself is not changed');
  // the plan follows: an expansionist plans three builds ahead
  assert.equal(localCandidates(rich, mem({ archetype: 'expansionist' })).assessment.plan.length, 3);
  assert.equal(localCandidates(rich, mem()).assessment.plan.length, 2);
});

test('DR17 (p2) a weight never lifts a hold, and a poor village does not train or muster whatever its personality', () => {
  const poor = obsOf(village({ stores: [10, 10, 10, 10, 0, 10, 0, 0], reserve: 0 }));
  for (const a of ARCHETYPE_NAMES) {
    const c = localCandidates(poor, mem({ archetype: a }));
    for (const id of ['train:0', 'muster:0']) assert.ok(c.candidates.find(x => x.id === id).held, `${a}: ${id} stays held`);
    const before = localCandidates(poor, mem());
    assert.deepEqual(c.candidates.map(x => [x.id, !!x.held]), before.candidates.map(x => [x.id, !!x.held]), `${a}: the same candidates, the same holds`);
    assert.notEqual(localRule(c).choice, 'train:0');
    assert.notEqual(localRule(c).choice, 'muster:0');
  }
});

test('DR18 (p2) the client\'s new arguments: off by default, its own ceiling on the inference budget, only a model with a known price', () => {
  const base = ['--gateway', 'https://devnet.example/gw', '--herald', 'https://devnet.example', '--key', '/tmp/a.json', '--session-key', '/tmp/b.json', '--dir', '/tmp/r'];
  const off = parseArgs(base);
  assert.ok(!('archetype' in off) && !('maxInferenceUsdDay' in off) && !('narratorModel' in off), 'a parse without them has no new key');
  for (const a of ARCHETYPE_NAMES) assert.equal(parseArgs([...base, '--archetype', a]).archetype, a);
  assert.equal(parseArgs([...base, '--archetype', 'scholar', '--max-inference-usd-day', '0.25']).maxInferenceUsdDay, 0.25);
  assert.equal(parseArgs([...base, '--archetype', 'scholar', '--max-inference-usd-day', '0']).maxInferenceUsdDay, 0);
  assert.throws(() => parseArgs([...base, '--archetype', 'berserker']), /--archetype: one of expansionist, fortifier, scholar, raider/);
  assert.throws(() => parseArgs([...base, '--max-inference-usd-day', '0.25']), /goes with --archetype/);
  assert.throws(() => parseArgs([...base, '--archetype', 'raider', '--max-inference-usd-day', String(HARD_LIMITS.maxInferenceUsdDay + 1)]), /--max-inference-usd-day: 0\.\./);
  for (const bad of ['-1', 'abc', '1e3', '']) assert.throws(() => parseArgs([...base, '--archetype', 'raider', '--max-inference-usd-day', bad]), /--max-inference-usd-day|bad argument/, bad);
  assert.throws(() => parseArgs([...base, '--archetype', 'raider', '--narrator-model', 'gpt-9']), /a model with no known price is never called/);
  assert.equal(parseArgs([...base, '--archetype', 'raider', '--narrator-model', 'claude-haiku-5-5']).narratorModel, 'claude-haiku-5-5');
  assert.equal(HARD_LIMITS.maxInferenceUsdDay, 50);
});

test('DR19 (launch-lane3) --marches: off by default, 4 marches a day of its own, never more than 10, its number only with the switch', () => {
  const base = ['--gateway', 'https://devnet.example/gw', '--herald', 'https://devnet.example', '--key', '/tmp/a.json', '--session-key', '/tmp/b.json', '--dir', '/tmp/r'];
  assert.ok(!('maxMarchesDay' in parseArgs(base)), 'a parse without it has no new key: the resident marches nowhere');
  assert.equal(parseArgs([...base, '--marches']).maxMarchesDay, 4);
  for (const n of [1, 10]) assert.equal(parseArgs([...base, '--marches', '--max-marches-day', String(n)]).maxMarchesDay, n);
  for (const bad of ['0', '11', '-1', '2.5', 'abc', '']) assert.throws(() => parseArgs([...base, '--marches', '--max-marches-day', bad]), /--max-marches-day|bad argument/, bad);
  assert.throws(() => parseArgs([...base, '--max-marches-day', '4']), /goes with --marches/);
  assert.equal(HARD_LIMITS.maxMarchesDay, 10);
  // (the operator's side stays as it was for every resident without the switch: a march is not an order it pays)
  assert.equal(WORST_LAMPORTS.Depart, undefined);
});
