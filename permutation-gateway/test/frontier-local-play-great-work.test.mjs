// paths-local-economy — the GREAT WORK (item ㉑ economy) in LOCAL (chain) worlds, judged off chain by the launcher's
// world-goals judge, behind the TEST flag `--great-work local-v1` (play-local.sh `--great-work`, only with `--coexist`).
// Owner r0ze 2026-12-05 08:55 Q-I21-4 (a): marker → economy → council, local first. OFF by default: the judge's answer
// and state are main's. The haul is the coexist lane's own ② caravans into an S1 Vault on the nation's posted site.
// KEY-FREE: a fake loopback RPC, no key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fsp } from 'node:fs';
import { encode as base58 } from '../client/src/base58.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount, decodeAccount } from '../client/src/frontier/codec.mjs';
import * as G from '../src/frontier/local-play-great-work.mjs';
import * as M from '../src/frontier/local-play-marker.mjs';
import * as W from '../src/frontier/local-play-world-goals.mjs';
import { winPathsDigest, pathsLine, WORK_WARN_SHARES } from '../src/frontier/local-play-win-paths.mjs';
import { parseConfig } from '../src/frontier/local-play-launcher.mjs';
import { DEMO_ECONOMY } from '../screens/demoeconomy.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { ringOf, TILE_OFFSETS } from '../../permutation-server/web/frontier/fgeo.mjs';

const SEED = new Uint8Array(32).fill(7);
const SEED_HEX = Buffer.from(SEED).toString('hex');
const ALL_PASSABLE = (1n << 61n) - 1n;
const CENTRE = TILE_OFFSETS.findIndex(o => o.q === 0 && o.r === 0);
const centreDist = t => { const o = TILE_OFFSETS[t]; return (Math.abs(o.q) + Math.abs(o.r) + Math.abs(o.q + o.r)) / 2; };

/** Every province of rings 0..rings-1, a keep on `keepTile`, villages where `villages` says (as the marker test's world). */
function world({ rings = 2, villages = [{ p: 1, q: 0, nation: 0, tile: 5 }, { p: 1, q: 0, nation: 0, tile: 9 }, { p: 0, q: 1, nation: 0, tile: 5 }, { p: -1, q: 0, nation: 3, tile: 5 }], keepTile = CENTRE, extra = {} } = {}) {
  const out = [];
  for (let p = -rings; p <= rings; p++) for (let q = -rings; q <= rings; q++) {
    if (ringOf(p, q) >= rings) continue;
    const vs = villages.filter(v => v.p === p && v.q === q);
    const x = extra[`${p},${q}`] ?? {};
    out.push({ p, q, ring: ringOf(p, q), keepTile, passable: x.passable ?? ALL_PASSABLE, sites: vs.map(v => ({ tile: v.tile, state: 1, faction: v.nation })).concat(x.sites ?? []), camp: x.camp ?? null, resolvedNext: 1 });
  }
  return out;
}
const encodeProvince = (x, seasonId) => encodeAccount('Province', {
  SEASON_ID: seasonId, LAYOUT_VERSION: 2, P: x.p, Q: x.q, RING: x.ring, RESOLVED_NEXT: x.resolvedNext, PASSABLE_MASK: x.passable,
  SITES: Array.from({ length: 12 }, (_, i) => x.sites[i]?.tile ?? 0), SITE_COUNT: x.sites.length,
  SITE_MIRROR: Array.from({ length: 12 }, (_, i) => (x.sites[i] ? { STATE: x.sites[i].state, FACTION: x.sites[i].faction } : {})),
  KEEP: [{ TILE: x.keepTile, HOLDER: 255, REQUIRED: 72 }],
  ...(x.camp !== null ? { CAMP: [{ TILE: x.camp, STATE: 1, TROOPS: 50 }] } : {}),
}, { profile: 2 });
const campOf = p => { const c = Array.isArray(p.CAMP) ? p.CAMP[0] : p.CAMP; return c && Number(c.STATE) === 1 ? Number(c.TILE) : null; };
const factsOf = (provs, seasonId = 11n) => provs.map(x => { const d = decodeAccount('Province', encodeProvince(x, seasonId), { seasonId, profile: 2 }); return { ...M.provinceFacts(d), campTile: campOf(d) }; });
/** A Vault account's bytes: whole units of [wood, stone, gold] into STORES[1], [2], [5] (milli). */
const encodeVault = ({ p, q, tile, faction, stock = [0, 0, 0], state = 1 }, seasonId) => {
  const stores = Array(8).fill(0n); stores[1] = BigInt(stock[0]) * 1000n; stores[2] = BigInt(stock[1]) * 1000n; stores[5] = BigInt(stock[2]) * 1000n;
  return encodeAccount('Vault', { SEASON_ID: seasonId, LAYOUT_VERSION: 2, P: p, Q: q, TILE: tile, STATE: state, FACTION: faction, GEN: 1, STORES: stores, CAP: 5_000_000n }, { profile: 2 });
};
const vaultsOf = (list, seasonId = 11n) => new Map(list.map(v => { const f = G.vaultFacts(decodeAccount('Vault', encodeVault(v, seasonId), { seasonId, profile: 2 })); return [`${f.p},${f.q},${f.tile}`, f]; }));

function fakeChain({ provinces, vaults = [], rings = 2, bell = 10, seasonId = 11n }) {
  const programId = base58(new Uint8Array(32).fill(0x45));
  const A = new FrontierAddresses({ programId, seasonId });
  const S = seasonAddresses(programId, seasonId);
  const accounts = new Map();
  const b64 = b => [Buffer.from(b).toString('base64'), 'base64'];
  accounts.set(A.season, encodeAccount('Season', { SEASON_ID: seasonId, LAYOUT_VERSION: 2, GENESIS_TS: 1_000_000n, BELL_SECS: 600, GENESIS_SEED: SEED, GENESIS_ROUND: 30943232n }, { profile: 2 }));
  const clock = Buffer.alloc(40); clock.writeBigInt64LE(BigInt(1_000_000 + bell * 600 + 5), 32);
  accounts.set(W.CLOCK_SYSVAR, clock);
  const fr = Buffer.alloc(80); fr.writeUInt16LE(rings, 64); accounts.set(A.frontier, fr);
  for (const x of provinces) accounts.set(A.province(x.p, x.q), encodeProvince(x, seasonId));
  for (const v of vaults) accounts.set(S.of('Vault', v), encodeVault(v, seasonId));
  const reads = [];
  const call = async (method, params) => {
    if (method === 'getAccountInfo') { const d = accounts.get(params[0]); return { value: d ? { data: b64(d) } : null }; }
    if (method === 'getMultipleAccounts') { reads.push(...params[0]); return { value: params[0].map(a => (accounts.get(a) ? { data: b64(accounts.get(a)) } : null)) }; }
    if (method === 'getProgramAccounts' || method === 'getSignaturesForAddress') return [];
    if (method === 'getTransaction') return null;
    throw new Error(`unexpected ${method}`);
  };
  return { programId, call, reads, vaultAt: v => S.of('Vault', v) };
}

async function judgeRun({ greatWork, steps, dir: keep = null }) {
  const dir = keep ?? await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-gw-')));
  let chain = fakeChain({ provinces: world(), bell: 10 });
  const meta = { program: chain.programId, season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
  const deps = { noTimer: true, call: (...a) => chain.call(...a), fetch: async () => ({ ok: false }), now: () => 1 };
  const g = await W.openWorldGoals({ dir, meta, heraldPort: 41851, rules: W.goalRulesOf({}), ...(greatWork ? { greatWork } : {}), deps });
  const answers = [], files = [], reads = [];
  for (const s of steps) {
    chain = fakeChain({ provinces: s.provinces ?? world(), vaults: s.vaults ?? [], bell: s.bell });
    await g.tick();
    answers.push(JSON.stringify(g.answer()));
    files.push(await fsp.readFile(path.join(dir, W.WORLD_GOALS_FILE), 'utf8'));
    reads.push(chain.reads);
  }
  g.stop();
  if (!keep) await fsp.rm(dir, { recursive: true, force: true });
  return { answers, files, reads };
}

// ------------------------------------------------------------------------------------------------ pure

test('GW1 the numbers: 2,000 / 1,500 / 500 (design 01\'s 4 : 3 : 1), inside one Vault\'s cap; --great-work-cost (TEST) W,S,G each 1..5000; the demo keeps its own', () => {
  assert.deepEqual([...G.LOCAL_GREAT_WORK_DEFAULTS.cost], [2000, 1500, 500]);
  assert.ok(G.LOCAL_GREAT_WORK_DEFAULTS.cost.every(c => c <= G.VAULT_CAP_UNITS), 'one Vault can hold the whole work (VAULT_CAP 5,000 of each)');
  assert.deepEqual(G.GREAT_WORK_MATERIALS.map(m => [m.res, m.key]), [[1, 'wood'], [2, 'stone'], [5, 'gold']]);
  assert.equal(G.greatWorkRulesOf(undefined), G.LOCAL_GREAT_WORK_DEFAULTS);
  assert.deepEqual([...G.greatWorkRulesOf('30,20,10').cost], [30, 20, 10]);
  assert.deepEqual([...G.greatWorkRulesOf('5000,1,1').cost], [5000, 1, 1]);
  for (const bad of ['', '1,2', '1,2,3,4', '0,1,1', '5001,1,1', '1.5,1,1', '-1,1,1', 'a,b,c', '1, 2,3']) assert.throws(() => G.greatWorkRulesOf(bad), { code: 'InvalidGreatWorkCost' }, bad);
  assert.deepEqual([...DEMO_ECONOMY.cost], [700, 525, 175], 'the walletless demo is unchanged');
});

test('GW2 the site: the province with most of the nation\'s villages; a passable tile that is not the keep, a site slot or a present camp, nearest the centre; one per nation; none without a village', () => {
  const facts = factsOf(world());
  const s0 = G.chooseSite({ facts, seed: SEED_HEX }, 0);
  assert.deepEqual([s0.nation, s0.p, s0.q, s0.villages], [0, 1, 0, 2], 'nation 0: two villages in (1,0), one in (0,1) → (1,0)');
  assert.notEqual(s0.tile, CENTRE, 'never the keep tile');
  assert.ok(![5, 9].includes(s0.tile), 'never a site slot');
  assert.equal(centreDist(s0.tile), 1, 'next to the centre (the keep holds the centre)');
  const s3 = G.chooseSite({ facts, seed: SEED_HEX }, 3);
  assert.deepEqual([s3.p, s3.q], [-1, 0]);
  assert.equal(G.chooseSite({ facts, seed: SEED_HEX }, 1), null, 'no village, no site');
  // a camp on that tile moves the site (BuildVault refuses a present camp's tile)
  const withCamp = factsOf(world({ extra: { '1,0': { camp: s0.tile } } }));
  const s0c = G.chooseSite({ facts: withCamp, seed: SEED_HEX }, 0);
  assert.equal(s0c.p, 1); assert.notEqual(s0c.tile, s0.tile);
  // a tie on village count → the sha256 draw, stable for one seed and different for another
  const tie = factsOf(world({ villages: [{ p: 1, q: 0, nation: 2, tile: 5 }, { p: -1, q: 1, nation: 2, tile: 5 }] }));
  const a = G.chooseSite({ facts: tie, seed: SEED_HEX }, 2);
  const want = [[1, 0], [-1, 1]].sort((x, y) => (G.siteRank(SEED_HEX, 2, ...x) < G.siteRank(SEED_HEX, 2, ...y) ? -1 : 1))[0];
  assert.deepEqual([a.p, a.q], want);
  assert.match(G.siteRank(SEED_HEX, 2, 1, 0), /^[0-9a-f]{64}$/);
  assert.notEqual(G.siteRank(SEED_HEX, 2, 1, 0), G.siteRank(SEED_HEX, 3, 1, 0), 'the draw names the nation');
});

test('GW3 the work: only a LIVE Vault of the site\'s nation ON the site tile counts — a rival\'s storehouse there, another tile, a closed one count nothing', () => {
  const site = { nation: 0, p: 1, q: 0, tile: 12 };
  const v = list => vaultsOf(list).get('1,0,12') ?? null;
  assert.deepEqual(G.siteReading(site, null), { built: false, counted: false, faction: null, stock: [0, 0, 0] });
  assert.deepEqual(G.siteReading(site, v([{ p: 1, q: 0, tile: 12, faction: 0, stock: [10, 20, 3] }])), { built: true, counted: true, faction: 0, stock: [10, 20, 3] });
  assert.deepEqual(G.siteReading(site, v([{ p: 1, q: 0, tile: 12, faction: 4, stock: [9999, 9, 9] }])), { built: true, counted: false, faction: 4, stock: [0, 0, 0] }, 'a rival\'s (or a seized) storehouse on the site counts for nobody');
  assert.deepEqual(G.siteReading(site, v([{ p: 1, q: 0, tile: 12, faction: 0, stock: [5, 5, 5], state: 0 }])).built, false);
  assert.equal(G.shareOfStock([2000, 1500, 500], [2000, 1500, 0]), 3500 / 4000);
  assert.equal(G.shareOfStock([2000, 1500, 500], [4000, 0, 0]), 0.5, 'a material counts only up to its cost');
});

test('GW4 the step: sites posted with each nation\'s first village; the first reading whose Vault holds the cost completes it; same reading ties; the race then ends; seizure is logged; a posted cost survives other rules', () => {
  const facts = factsOf(world());
  const seed = SEED_HEX, cost = G.greatWorkRulesOf('100,60,20');
  let r = G.greatWorkStep(null, { facts: factsOf(world({ villages: [] })), vaults: new Map(), seed, bell: 3 }, cost);
  assert.deepEqual(r.state.sites, []);
  r = G.greatWorkStep(r.state, { facts, vaults: new Map(), seed, bell: 4 }, cost);
  assert.deepEqual(r.state.sites.map(s => [s.nation, s.p, s.q, s.postedBell]), [[0, 1, 0, 4], [3, -1, 0, 4]]);
  const [s0, s3] = r.state.sites;
  const V = (s, faction, stock) => ({ p: s.p, q: s.q, tile: s.tile, faction, stock });
  r = G.greatWorkStep(r.state, { facts, vaults: vaultsOf([V(s0, 0, [50, 60, 20]), V(s3, 3, [100, 60, 19])]), seed, bell: 6 }, cost);
  assert.equal(r.completed, null);
  assert.deepEqual(r.state.progress.map(x => [x.nation, x.share, x.done]), [[0, 0.722, false], [3, 0.994, false]]);
  assert.deepEqual(r.state.log.filter(x => x.kind === 'built').map(x => x.nation), [0, 3]);
  // the next reading: both full → a tie at bell 9
  const full = G.greatWorkStep(r.state, { facts, vaults: vaultsOf([V(s0, 0, [100, 60, 20]), V(s3, 3, [120, 61, 20])]), seed, bell: 9 }, cost);
  assert.deepEqual(full.completed, { bell: 9, nations: [0, 3] });
  // after the completion nothing more is judged (one completion ends the race)
  const after = G.greatWorkStep(full.state, { facts, vaults: new Map(), seed, bell: 12 }, cost);
  assert.equal(after.completed, null); assert.deepEqual(after.state.completed, { bell: 9, nations: [0, 3] }); assert.deepEqual(after.state.progress, full.state.progress);
  // seized: nation 3's storehouse taken by nation 0 → counts for nobody, logged
  const seized = G.greatWorkStep(r.state, { facts, vaults: vaultsOf([V(s0, 0, [50, 60, 20]), V(s3, 0, [100, 60, 19])]), seed, bell: 7 }, cost);
  assert.deepEqual(seized.state.progress.find(x => x.nation === 3), { nation: 3, built: true, counted: false, holder: 0, stock: [0, 0, 0], share: 0, done: false });
  assert.deepEqual(seized.state.log.at(-1), { bell: 7, kind: 'seized', nation: 3, by: 0, share: 0.994 });
  // a restart with another TEST cost: the posted cost stays
  const other = G.greatWorkStep(r.state, { facts, vaults: vaultsOf([V(s0, 0, [100, 60, 20])]), seed, bell: 8 }, G.LOCAL_GREAT_WORK_DEFAULTS);
  assert.deepEqual(other.state.cost, [100, 60, 20]); assert.deepEqual(other.completed, { bell: 8, nations: [0] });
  // the answer
  const a = G.greatWorkAnswerOf(full.state, cost);
  assert.deepEqual(a.completed, { bell: 9, nations: [0, 3] });
  assert.deepEqual(a.sites.map(s => [s.nation, s.built, s.counted, s.lack]), [[0, true, true, [0, 0, 0]], [3, true, true, [0, 0, 0]]]);
  assert.equal(G.greatWorkAnswerOf(null).why, 'no village yet');
});

// ------------------------------------------------------------------------------------------------ the judge

test('GW5 OFF (no --great-work): no `greatWork` key in the answer or the state file, the goal not live, no Vault read — whatever stands on the would-be site', async () => {
  const facts = factsOf(world());
  const s0 = G.chooseSite({ facts, seed: SEED_HEX }, 0);
  const a = await judgeRun({ steps: [{ bell: 10 }, { bell: 12, vaults: [{ p: s0.p, q: s0.q, tile: s0.tile, faction: 0, stock: [5000, 5000, 5000] }] }] });
  const b = await judgeRun({ steps: [{ bell: 10 }, { bell: 12 }] });
  for (const s of [...a.answers, ...a.files]) assert.doesNotMatch(s, /greatWork|great-work/);
  assert.deepEqual(a.answers, b.answers); assert.deepEqual(a.files, b.files);
  assert.equal(JSON.parse(a.answers[0]).goals.find(g => g.id === 'wonder').live, false);
  assert.deepEqual(Object.keys(JSON.parse(a.answers[0])), ['ok', 'v', 'kind', 'ruleset', 'testOnly', 'season', 'effects', 'bell', 'error', 'rules', 'goals', 'research', 'flagKeeps', 'achievements']);
  const vaultAddr = fakeChain({ provinces: world() }).vaultAt(s0);
  assert.ok(!a.reads.flat().includes(vaultAddr), 'the Vault is never read while off');
});

test('GW6 ON: sites posted, the site Vault read by address, the work completed by the coexist caravans\' goods — and kept across a restart of the judge', async () => {
  const facts = factsOf(world());
  const s0 = G.chooseSite({ facts, seed: SEED_HEX }, 0), s3 = G.chooseSite({ facts, seed: SEED_HEX }, 3);
  const dir = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-gw-keep-')));
  const gw = G.greatWorkRulesOf('100,60,20');
  const at = (s, faction, stock) => ({ p: s.p, q: s.q, tile: s.tile, faction, stock });
  const r = await judgeRun({ greatWork: gw, dir, steps: [{ bell: 10 }, { bell: 12, vaults: [at(s0, 0, [40, 0, 0])] }, { bell: 14, vaults: [at(s0, 0, [100, 60, 10]), at(s3, 3, [1, 1, 1])] }] });
  const [a0, a1, a2] = r.answers.map(s => JSON.parse(s));
  assert.equal(a0.goals.find(g => g.id === 'wonder').live, true);
  assert.deepEqual(a0.greatWork.rules, { cost: [100, 60, 20] });
  assert.deepEqual(a0.greatWork.sites.map(s => [s.nation, s.p, s.q, s.tile, s.built]), [[0, s0.p, s0.q, s0.tile, false], [3, s3.p, s3.q, s3.tile, false]]);
  assert.deepEqual([a1.greatWork.sites[0].built, a1.greatWork.sites[0].stock, a1.greatWork.sites[0].share], [true, [40, 0, 0], 0.222]);
  assert.equal(a2.greatWork.completed, null); assert.deepEqual(a2.greatWork.sites[0].lack, [0, 0, 10]);
  assert.deepEqual(a2.effects, { money: 'none', chain: 'none' });
  assert.ok(r.reads[1].includes(fakeChain({ provinces: world() }).vaultAt(s0)), 'read by the Vault\'s own address');
  // a restart: the judge resumes the kept sites; the next reading completes it
  let chain = fakeChain({ provinces: world(), vaults: [at(s0, 0, [100, 60, 20])], bell: 20 });
  const meta = { program: chain.programId, season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
  const deps = { noTimer: true, call: (...x) => chain.call(...x), fetch: async () => ({ ok: false }) };
  const g2 = await W.openWorldGoals({ dir, meta, heraldPort: 41851, greatWork: G.LOCAL_GREAT_WORK_DEFAULTS, deps });
  await g2.tick(); g2.stop();
  const a3 = g2.answer();
  assert.deepEqual(a3.greatWork.completed, { bell: 20, nations: [0] }, 'judged by the posted cost (100/60/20), not the restart\'s defaults');
  assert.deepEqual(a3.greatWork.sites.map(s => s.postedBell), [10, 10]);
  // reopened without the flag: neither reads nor writes it
  const g3 = await W.openWorldGoals({ dir, meta, heraldPort: 41851, deps });
  await g3.tick(); g3.stop();
  assert.equal(g3.answer().greatWork, undefined);
  assert.doesNotMatch(await fsp.readFile(path.join(dir, W.WORLD_GOALS_FILE), 'utf8'), /greatWork/);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('GW7 ON leaves the rest of the answer alone: stripped of `greatWork` (and the goal\'s live bit) it is the OFF answer, byte for byte', async () => {
  const facts = factsOf(world());
  const s0 = G.chooseSite({ facts, seed: SEED_HEX }, 0);
  const steps = [{ bell: 10 }, { bell: 12, vaults: [{ p: s0.p, q: s0.q, tile: s0.tile, faction: 0, stock: [2000, 1500, 500] }] }];
  const on = await judgeRun({ greatWork: G.LOCAL_GREAT_WORK_DEFAULTS, steps });
  const off = await judgeRun({ steps });
  const strip = s => { const j = JSON.parse(s); delete j.greatWork; j.goals = j.goals.map(g => (g.id === 'wonder' ? { ...g, live: false } : g)); return JSON.stringify(j); };
  assert.deepEqual(on.answers.map(strip), off.answers);
  assert.deepEqual(JSON.parse(on.answers[1]).greatWork.completed, { bell: 12, nations: [0] });
});

// ------------------------------------------------------------------------------------------------ the launcher

test('GW8 launcher: --great-work in its one word, only with --world-goals AND --coexist; --great-work-cost only with it', async t => {
  const tmp = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-gw-argv-')));
  t.after(() => fsp.rm(tmp, { recursive: true, force: true }));
  const bin = path.join(tmp, 'bin'); await fsp.writeFile(bin, 'x');
  await fsp.mkdir(path.join(tmp, 'permutation-server/web'), { recursive: true });
  await fsp.mkdir(path.join(tmp, 'permutation-gateway/src/frontier'), { recursive: true });
  await fsp.writeFile(path.join(tmp, 'permutation-gateway/src/frontier/local-play-relay-server.mjs'), '');
  const base = ['--root', tmp, '--data', path.join(tmp, 'data'), '--runner', bin, '--herald', bin, '--depart', bin, '--preview', bin, '--resident', bin, '--artifact', bin, '--artifact-sha', 'cd'.repeat(32), '--port', '41860', '--world-port', '41864'];
  const coexist = [...base, '--world-preset', 'local-natural-v1', '--natural-runner', bin, '--economy', 'page-signed-v1', '--coexist', 'local-coexist-v1'];
  const goals = ['--world-goals', 'flag-keeps-v2'];
  assert.equal((await parseConfig([...coexist, ...goals])).greatWork, undefined, 'OFF by default, also in a coexist world');
  assert.deepEqual([...(await parseConfig([...coexist, ...goals, '--great-work', 'local-v1'])).greatWork.cost], [2000, 1500, 500]);
  assert.deepEqual([...(await parseConfig([...coexist, ...goals, '--great-work', 'local-v1', '--great-work-cost', '30,20,10'])).greatWork.cost], [30, 20, 10]);
  await assert.rejects(parseConfig([...coexist, '--great-work', 'local-v1']), { code: 'InvalidGreatWork' });
  await assert.rejects(parseConfig([...coexist, ...goals, '--great-work', 'yes']), { code: 'InvalidGreatWork' });
  await assert.rejects(parseConfig([...base, ...goals, '--great-work', 'local-v1']), { code: 'GreatWorkNeedsCoexist' });
  await assert.rejects(parseConfig([...coexist, ...goals, '--great-work-cost', '1,1,1']), { code: 'InvalidGreatWorkCost' });
  await assert.rejects(parseConfig([...coexist, ...goals, '--great-work', 'local-v1', '--great-work-cost', '0,1,1']), { code: 'InvalidGreatWorkCost' });
});

// ------------------------------------------------------------------------------------------------ the residents

const answerWith = greatWork => ({ ok: true, kind: 'world-goals', goals: [{ id: 'wonder', live: !!greatWork }], ...(greatWork ? { greatWork } : {}) });
const site = (nation, share, extra = {}) => ({ nation, p: nation, q: 1, tile: 12, built: true, counted: true, holder: nation, stock: [0, 0, 0], lack: [10, 10, 10], share, ...extra });

test('GW9 residents: economy path off without --great-work (main\'s words); live with it — own site, store, lack, leader; watch-and-warn only', () => {
  const off = winPathsDigest({ answer: answerWith(null), faction: 0 });
  assert.deepEqual(off.paths.find(p => p.id === 'economy'), { id: 'economy', kind: 'construction', live: false, why: 'not judged in this world yet, not in local worlds: the great work (wood, stone and gold hauled to your nation\'s site by caravan) is in the walletless demo only (#382)' });
  const w = { cost: [2000, 1500, 500], sites: [site(0, 0.25, { stock: [1000, 0, 0], lack: [1000, 1500, 500] }), site(2, 0.5)], completed: null };
  const on = winPathsDigest({ answer: answerWith(w), faction: 0 });
  const e = on.paths.find(p => p.id === 'economy');
  assert.equal(e.live, true);
  assert.match(e.summary.goal, /haul 2000 wood, 1500 stone and 500 gold by caravan/);
  assert.deepEqual(e.own, { site: { p: 0, q: 1, tile: 12 }, built: true, counted: true, stock: [1000, 0, 0], lack: [1000, 1500, 500], share: 0.25, completed: false });
  assert.deepEqual(e.summary.leader, { nation: 2, share: 0.5 });
  assert.deepEqual(on.warnings.filter(x => x.path === 'economy'), []);
  assert.deepEqual(pathsLine(on).paths, ['territory:off', 'science:off', 'economy:live', 'exploration:off', 'diplomacy:off']);
  // a nation with no site yet
  assert.deepEqual(winPathsDigest({ answer: answerWith(w), faction: 5 }).paths.find(p => p.id === 'economy').own, { site: null });
});

test('GW10 residents\' warnings: a rival at 75 % / 90 % (the demo\'s two), the own site seized, a rival completed — computed, never by the model', () => {
  assert.deepEqual([...WORK_WARN_SHARES], [0.75, 0.9]);
  const warn = (w, f = 0) => winPathsDigest({ answer: answerWith({ cost: [1, 1, 1], completed: null, ...w }), faction: f }).warnings.filter(x => x.path === 'economy').map(x => ({ ...x }));
  assert.deepEqual(warn({ sites: [site(0, 0.1), site(1, 0.74)] }), []);
  assert.deepEqual(warn({ sites: [site(0, 0.1), site(1, 0.75)] }), [{ path: 'economy', kind: 'work-rival-near', by: 1, share: 0.75, level: 0.75, at: { p: 1, q: 1, tile: 12 } }]);
  assert.equal(warn({ sites: [site(0, 0.1), site(1, 0.95)] })[0].level, 0.9);
  assert.deepEqual(warn({ sites: [site(0, 0, { counted: false, holder: 4 })] }), [{ path: 'economy', kind: 'work-site-seized', by: 4, at: { p: 0, q: 1, tile: 12 } }]);
  assert.deepEqual(warn({ sites: [site(0, 0.4), site(3, 1)], completed: { bell: 77, nations: [3] } }), [{ path: 'economy', kind: 'work-completed-rival', by: [3], bell: 77 }]);
  assert.deepEqual(warn({ sites: [site(0, 1)], completed: { bell: 77, nations: [0] } }), [], 'its own completion is no warning');
});

test('GW11 the resident model\'s prompt names the site, the store, the leader, the warning and the completion (resident/local/model.mjs buildPrompt)', async () => {
  const { buildPrompt } = await import('../../workstreams/13-citizens/resident/local/model.mjs');
  const w = { cost: [2000, 1500, 500], sites: [site(0, 0.25, { stock: [1000, 0, 0], lack: [1000, 1500, 500] }), site(2, 0.8)], completed: null };
  const user = buildPrompt({ candidates: [], obs: { bell: 40, faction: 0, winPaths: winPathsDigest({ answer: answerWith(w), faction: 0, bell: 40 }) } }).user;
  assert.match(user, /- economy \(construction\): LIVE — haul 2000 wood, 1500 stone and 500 gold by caravan into a storehouse on your nation's great-work site, first · leader: nation 2 \(80% done\) · mine: site at province 0,1 tile 12, 25% done \(lacks wood 1000, stone 1500, gold 500\)/);
  assert.match(user, /- \[economy\] work-rival-near by=2 share=0\.8 level=0\.75/);
  const none = buildPrompt({ candidates: [], obs: { bell: 40, faction: 0, winPaths: winPathsDigest({ answer: answerWith({ ...w, sites: [site(0, 0, { built: false, counted: false, holder: null })] }), faction: 0 }) } }).user;
  assert.match(none, /mine: site at province 0,1 tile 12, no storehouse there yet/);
  const done = buildPrompt({ candidates: [], obs: { bell: 90, faction: 0, winPaths: winPathsDigest({ answer: answerWith({ ...w, completed: { bell: 88, nations: [2] } }), faction: 0 }) } }).user;
  assert.match(done, / · completed by nation 2 at turn 88/);
  assert.match(done, /- \[economy\] work-completed-rival by=\[2\] bell=88/);
  const off = buildPrompt({ candidates: [], obs: { bell: 40, faction: 0, winPaths: winPathsDigest({ answer: answerWith(null), faction: 0 }) } }).user;
  assert.match(off, /- economy \(construction\): not live — not judged in this world yet, not in local worlds/);
});
