// Q-RECS-1 (1) — the unexplored marker in LOCAL (chain) worlds, judged off chain by the launcher's world-goals judge,
// behind the TEST flag `--unexplored-marker local-v1` (play-local.sh `--unexplored-marker`). Owner r0ze 2026-12-04 09:02
// ("all remaining = recommended"): the flag keeps' scale — hold 144 turns, 100 troops, a rim province with no village and
// no flag keep; `--flag-keeps-hold` shortens it. OFF by default: the judge's answer and state are main's.
// KEY-FREE: a fake loopback RPC, no key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fsp } from 'node:fs';
import { encode as base58 } from '../client/src/base58.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount, decodeAccount } from '../client/src/frontier/codec.mjs';
import * as M from '../src/frontier/local-play-marker.mjs';
import * as W from '../src/frontier/local-play-world-goals.mjs';
import { parseConfig } from '../src/frontier/local-play-launcher.mjs';
import { DEMO_EXPLORATION } from '../screens/demoexplore.mjs';
import { ringOf, tileHex, TILE_OFFSETS } from '../../permutation-server/web/frontier/fgeo.mjs';

const SEED = new Uint8Array(32).fill(7);
const SEED_HEX = Buffer.from(SEED).toString('hex');
const ALL_PASSABLE = (1n << 61n) - 1n;
const CENTRE = TILE_OFFSETS.findIndex(o => o.q === 0 && o.r === 0);

/** Every province of rings 0..rings-1, each with a keep on `keepTile` (unheld), villages where `villages` says. */
function world({ rings = 3, villages = [{ p: 1, q: 0, nation: 0, tile: 5 }, { p: -1, q: 0, nation: 1, tile: 5 }], keepTile = CENTRE, extra = {} } = {}) {
  const out = [];
  for (let p = -rings; p <= rings; p++) for (let q = -rings; q <= rings; q++) {
    if (ringOf(p, q) >= rings) continue;
    const vs = villages.filter(v => v.p === p && v.q === q);
    const x = extra[`${p},${q}`] ?? {};
    out.push({ p, q, ring: ringOf(p, q), keepTile, passable: x.passable ?? ALL_PASSABLE, sites: vs.map(v => ({ tile: v.tile, state: 1, faction: v.nation })).concat(x.sites ?? []),
      entries: x.entries ?? [], resolvedNext: x.resolvedNext ?? 1, holder: x.holder ?? 255 });
  }
  return out;
}

const encodeProvince = (x, seasonId) => encodeAccount('Province', {
  SEASON_ID: seasonId, LAYOUT_VERSION: 2, P: x.p, Q: x.q, RING: x.ring, RESOLVED_NEXT: x.resolvedNext, PASSABLE_MASK: x.passable,
  SITES: Array.from({ length: 12 }, (_, i) => x.sites[i]?.tile ?? 0), SITE_COUNT: x.sites.length,
  SITE_MIRROR: Array.from({ length: 12 }, (_, i) => (x.sites[i] ? { STATE: x.sites[i].state, FACTION: x.sites[i].faction } : {})),
  ENTRIES: Array.from({ length: 56 }, (_, i) => (x.entries[i] ? { ID: BigInt(i + 1), STATE: x.entries[i].state ?? 1, TILE: x.entries[i].tile, FACTION: x.entries[i].faction, UNIT: x.entries[i].unit ?? 0, TROOPS: x.entries[i].troops } : {})),
  KEEP: [{ TILE: x.keepTile, HOLDER: x.holder, REQUIRED: 72 }],
}, { profile: 2 });

/** Decode as the judge does (Province account → provinceFacts). */
const factsOf = (provs, seasonId = 11n) => provs.map(x => M.provinceFacts(decodeAccount('Province', encodeProvince(x, seasonId), { seasonId, profile: 2 })));

function fakeChain({ provinces, rings = 3, bell = 10, seasonId = 11n }) {
  const programId = base58(new Uint8Array(32).fill(0x45));
  const A = new FrontierAddresses({ programId, seasonId });
  const accounts = new Map();
  const b64 = b => [Buffer.from(b).toString('base64'), 'base64'];
  accounts.set(A.season, encodeAccount('Season', { SEASON_ID: seasonId, LAYOUT_VERSION: 2, GENESIS_TS: 1_000_000n, BELL_SECS: 600, GENESIS_SEED: SEED, GENESIS_ROUND: 30943232n }, { profile: 2 }));
  const clock = Buffer.alloc(40); clock.writeBigInt64LE(BigInt(1_000_000 + bell * 600 + 5), 32);
  accounts.set(W.CLOCK_SYSVAR, clock);
  const fr = Buffer.alloc(80); fr.writeUInt16LE(rings, 64); accounts.set(A.frontier, fr);
  for (const x of provinces) accounts.set(A.province(x.p, x.q), encodeProvince(x, seasonId));
  const call = async (method, params) => {
    if (method === 'getAccountInfo') { const d = accounts.get(params[0]); return { value: d ? { data: b64(d) } : null }; }
    if (method === 'getMultipleAccounts') return { value: params[0].map(a => (accounts.get(a) ? { data: b64(accounts.get(a)) } : null)) };
    if (method === 'getProgramAccounts') return [];
    if (method === 'getSignaturesForAddress') return [];
    if (method === 'getTransaction') return null;
    throw new Error(`unexpected ${method}`);
  };
  return { programId, call };
}

// ------------------------------------------------------------------------------------------------ pure: the place

test('RM1 the numbers: the flag keeps\' scale (144 turns, 100 troops); --flag-keeps-hold shortens the hold; the demo keeps its own', () => {
  assert.deepEqual({ ...M.LOCAL_MARKER_DEFAULTS }, { holdBells: 144, minTroops: 100 });
  assert.deepEqual({ ...M.markerRulesOf(W.goalRulesOf({})) }, { holdBells: 144, minTroops: 100 });
  assert.deepEqual({ ...M.markerRulesOf(W.goalRulesOf({ hold: '6' })) }, { holdBells: 6, minTroops: 100 });
  assert.equal(DEMO_EXPLORATION.holdBells, 65, 'the walletless demo is unchanged (its two-ring map keeps 65 turns)');
  assert.equal(DEMO_EXPLORATION.minTroops, 100);
});

test('RM2 the place: a rim province (outermost opened ring) with no site in use and no flag keep; the tile is passable, not the keep or a site, nearest the centre', () => {
  const facts = factsOf(world());
  const m = M.chooseLocalMarker({ facts, rings: 3, flags: [], seed: SEED_HEX });
  assert.ok(m);
  assert.equal(ringOf(m.p, m.q), 2, 'the rim of a 3-ring world');
  assert.equal(m.ring, 2);
  assert.notEqual(m.tile, CENTRE, 'not the keep tile (the centre here)');
  assert.equal(Math.abs(TILE_OFFSETS[m.tile].q) + Math.abs(TILE_OFFSETS[m.tile].r) + Math.abs(TILE_OFFSETS[m.tile].q + TILE_OFFSETS[m.tile].r), 2, 'a tile next to the centre');
  assert.deepEqual(m.hex, tileHex(m.p, m.q, m.tile));
  // (deterministic: the same chain, the same marker)
  assert.deepEqual(M.chooseLocalMarker({ facts, rings: 3, flags: [], seed: SEED_HEX }), m);
  // (the design's rule for a map with no centre: of the rim, the least spread between the two nations' distances)
  const spreads = [];
  for (const f of facts.filter(f => ringOf(f.p, f.q) === 2)) { const t = M.markerTileOf(f); const h = tileHex(f.p, f.q, t); spreads.push(Math.abs(M.chooseLocalMarker({ facts: facts.filter(x => ringOf(x.p, x.q) !== 2 || (x.p === f.p && x.q === f.q)), rings: 3, seed: SEED_HEX }).spread)); void h; }
  assert.equal(m.spread, Math.min(...spreads));
  // (a flag keep's province, a province with any site in use, and a non-rim province never hold it)
  const m2 = M.chooseLocalMarker({ facts, rings: 3, flags: [{ p: m.p, q: m.q }], seed: SEED_HEX });
  assert.ok(m2 && !(m2.p === m.p && m2.q === m.q), 'not on a flag keep\'s province');
  const withSite = factsOf(world({ extra: { [`${m.p},${m.q}`]: { sites: [{ tile: 40, state: 5, faction: 255 }] } } }));
  const m3 = M.chooseLocalMarker({ facts: withSite, rings: 3, seed: SEED_HEX });
  assert.ok(m3 && !(m3.p === m.p && m3.q === m.q), 'not on a province with a Free City / outpost / village');
  // (only the keep tile passable: no tile, the province is skipped; nothing passable anywhere on the rim: no marker)
  assert.equal(M.markerTileOf(factsOf(world({ extra: { '0,0': { passable: 1n << BigInt(CENTRE) } } })).find(f => f.p === 0 && f.q === 0)), null);
  const blocked = Object.fromEntries(world().filter(x => x.ring === 2).map(x => [`${x.p},${x.q}`, { passable: 0n }]));
  assert.equal(M.chooseLocalMarker({ facts: factsOf(world({ extra: blocked })), rings: 3, seed: SEED_HEX }), null);
});

test('RM2b one long march first (the demo\'s walkSteps 24): with one village every rim province ties on spread — the nearest to 24 tiles wins, never the farthest (live run 12-04 posted it 49 tiles away)', () => {
  assert.equal(M.MARKER_WALK_STEPS, 24);
  const facts = factsOf(world({ rings: 5, villages: [{ p: 2, q: 0, nation: 3, tile: 57 }] }));
  const m = M.chooseLocalMarker({ facts, rings: 5, seed: SEED_HEX });
  const v = tileHex(2, 0, 57);
  const d = h => (Math.abs(h.q - v.q) + Math.abs(h.r - v.r) + Math.abs(h.q + h.r - v.q - v.r)) / 2;
  const all = facts.filter(f => ringOf(f.p, f.q) === 4 && !(f.p === 2 && f.q === 0)).map(f => d(tileHex(f.p, f.q, M.markerTileOf(f))));
  assert.equal(Math.abs(d(m.hex) - 24), Math.min(...all.map(x => Math.abs(x - 24))));
  assert.ok(d(m.hex) <= 32, 'within one march');
  assert.ok(d(m.hex) < Math.max(...all), 'not the farthest');
});

test('RM3 posted with the first village (as the demo posts with the player\'s first village): no village, no marker', () => {
  const r = M.markerStep(null, { facts: factsOf(world({ villages: [] })), rings: 3, flags: [], seed: SEED_HEX, postedBell: 5 });
  assert.equal(r.state.posted, null);
  assert.deepEqual(M.markerAnswerOf(r.state).posted, null);
  const r2 = M.markerStep(r.state, { facts: factsOf(world()), rings: 3, flags: [], seed: SEED_HEX, postedBell: 9 });
  assert.equal(r2.state.posted.postedBell, 9);
  assert.equal(r2.state.posted.holdBells, 144);
  assert.equal(r2.state.posted.minTroops, 100);
  assert.equal(r2.state.posted.ruleset, 'unexplored-marker-local-v1');
});

// ------------------------------------------------------------------------------------------------ pure: the hold

/** Step the marker over resolved bells; `standing(bell)` → entries on the marker tile. */
function holdRun({ rules = M.LOCAL_MARKER_DEFAULTS, bells, standing }) {
  const base = factsOf(world());
  let st = M.markerStep(null, { facts: base, rings: 3, flags: [], seed: SEED_HEX, postedBell: 0 }, rules).state;
  const { p, q, tile } = st.posted;
  const log = [];
  for (const b of bells) {
    const facts = factsOf(world({ extra: { [`${p},${q}`]: { resolvedNext: b + 1, entries: standing(b).map(e => ({ tile, ...e })) } } }));
    const r = M.markerStep(st, { facts, rings: 3, flags: [], seed: SEED_HEX, postedBell: b }, rules);
    st = r.state;
    if (r.founded) log.push(r.founded);
  }
  return { st, log, posted: { p, q, tile } };
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test('RM4 holdable: 100 troops of one nation alone on the tile plant the claim; 144 resolved turns in a row found it — not a turn earlier', () => {
  const { st, log } = holdRun({ bells: range(1, 150), standing: b => (b >= 3 ? [{ faction: 2, troops: 100_000 }] : []) });
  assert.deepEqual(log.map(x => [x.bell, x.nations]), [[3 + 144, [2]]]);
  const a = M.markerAnswerOf(st);
  assert.deepEqual(a.founded, { bell: 147, nations: [2] });
  assert.equal(a.holder, 2);
  assert.equal(a.nations[2].planted, 1);
  const early = holdRun({ bells: range(1, 146), standing: b => (b >= 3 ? [{ faction: 2, troops: 100_000 }] : []) });
  assert.equal(early.log.length, 0);
  assert.equal(M.markerAnswerOf(early.st).held, 143);
  assert.equal(M.markerAnswerOf(early.st).left, 1);
});

test('RM5 not held: 99 troops; a rival host on the tile; a settler; another tile of the province; leaving resets the count', () => {
  assert.equal(holdRun({ bells: range(1, 160), standing: () => [{ faction: 2, troops: 99_999 }] }).st.ex.holder, null, '99.999 troops are 99');
  assert.equal(holdRun({ bells: range(1, 160), standing: () => [{ faction: 2, troops: 500_000 }, { faction: 3, troops: 1_000 }] }).log.length, 0, 'a rival there: nobody holds it');
  assert.equal(holdRun({ bells: range(1, 160), standing: () => [{ faction: 2, troops: 500_000, unit: 7 }] }).log.length, 0, 'a settler is not a host');
  assert.equal(holdRun({ bells: range(1, 160), standing: () => [{ faction: 2, troops: 500_000, state: 3 }] }).log.length, 0, 'a departed entry is not standing');
  // (two hosts of ONE nation add up, as the demo's judge)
  assert.equal(holdRun({ bells: range(1, 150), standing: () => [{ faction: 4, troops: 60_000 }, { faction: 4, troops: 40_000 }] }).log.length, 1);
  // (left at turn 100, back at 101: the count starts again)
  const r = holdRun({ bells: range(1, 250), standing: b => (b === 100 ? [] : [{ faction: 1, troops: 100_000 }]) });
  assert.deepEqual(r.log.map(x => x.bell), [101 + 144]);
  assert.deepEqual(r.st.ex.log.filter(x => x.kind === 'lost').map(x => [x.bell, x.nation, x.held]), [[100, 1, 99]]);
  // (taken by another nation: the new holder counts from its own first turn)
  const t = holdRun({ bells: range(1, 260), standing: b => (b < 50 ? [{ faction: 1, troops: 100_000 }] : [{ faction: 5, troops: 300_000 }]) });
  assert.deepEqual(t.log.map(x => [x.bell, x.nations]), [[50 + 144, [5]]]);
});

test('RM6 the clock: only RESOLVED turns count (the province cursor), a skipped sample keeps the hold; a posted marker keeps its posting\'s numbers', () => {
  // (samples at every 10th turn only: the hold runs from the first sample that saw it)
  const r = holdRun({ bells: range(1, 40).map(i => i * 10), standing: () => [{ faction: 0, troops: 100_000 }] });
  assert.deepEqual(r.log.map(x => x.bell), [160], 'first seen at 10, founded at the first sample ≥ 10 + 144');
  // (a cursor that does not move is not judged again; an older cursor is ignored)
  const base = holdRun({ bells: [5, 6], standing: () => [{ faction: 0, troops: 100_000 }] });
  const { p, q, tile } = base.posted;
  const facts = factsOf(world({ extra: { [`${p},${q}`]: { resolvedNext: 6, entries: [] } } }));
  assert.equal(M.markerStep(base.st, { facts, rings: 3, flags: [], seed: SEED_HEX, postedBell: 99 }).state, base.st, 'an older cursor: nothing judged');
  void tile;
  // (TEST hold 6, then a restart with the default rules: the posted 6 stays)
  const short = holdRun({ rules: M.markerRulesOf({ holdBells: 6 }), bells: range(1, 3), standing: () => [{ faction: 3, troops: 100_000 }] });
  let st = short.st;
  for (const b of range(4, 10)) {
    const f = factsOf(world({ extra: { [`${short.posted.p},${short.posted.q}`]: { resolvedNext: b + 1, entries: [{ tile: short.posted.tile, faction: 3, troops: 100_000 }] } } }));
    st = M.markerStep(st, { facts: f, rings: 3, flags: [], seed: SEED_HEX, postedBell: b }, M.LOCAL_MARKER_DEFAULTS).state;
  }
  assert.deepEqual(M.markerAnswerOf(st).founded, { bell: 7, nations: [3] });
});

// ------------------------------------------------------------------------------------------------ the launcher's judge

async function judgeRun({ marker, steps }) {
  const dir = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-marker-')));
  let chain = fakeChain({ provinces: world(), bell: 10 });
  const meta = { program: chain.programId, season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
  const deps = { noTimer: true, call: (...a) => chain.call(...a), fetch: async () => ({ ok: false }), now: () => 1 };
  const rules = W.goalRulesOf({ hold: '20' });
  const g = await W.openWorldGoals({ dir, meta, heraldPort: 41851, rules, ...(marker ? { marker: M.markerRulesOf(rules) } : {}), deps });
  const answers = [], files = [];
  for (const s of steps) {
    chain = fakeChain({ provinces: s.provinces, bell: s.bell });
    await g.tick();
    answers.push(JSON.stringify(g.answer()));
    files.push(await fsp.readFile(path.join(dir, W.WORLD_GOALS_FILE), 'utf8'));
  }
  g.stop();
  await fsp.rm(dir, { recursive: true, force: true });
  return { answers, files };
}

test('RM7 OFF (no --unexplored-marker): no `marker` key in the answer or the state file, the goal not live — the same bytes whatever stands on the rim', async () => {
  const facts = factsOf(world());
  const m = M.chooseLocalMarker({ facts, rings: 3, seed: SEED_HEX });
  const on = { [`${m.p},${m.q}`]: { resolvedNext: 12, entries: [{ tile: m.tile, faction: 2, troops: 100_000 }] } };
  const a = await judgeRun({ marker: false, steps: [{ bell: 10, provinces: world() }, { bell: 12, provinces: world({ extra: on }) }] });
  const b = await judgeRun({ marker: false, steps: [{ bell: 10, provinces: world() }, { bell: 12, provinces: world() }] });
  for (const s of [...a.answers, ...a.files]) assert.doesNotMatch(s, /marker/);
  assert.deepEqual(a.answers, b.answers, 'a host on the would-be marker changes nothing while the flag is off');
  assert.deepEqual(a.files, b.files);
  assert.equal(JSON.parse(a.answers[0]).goals.find(g => g.id === 'unexplored-mark').live, false);
  assert.deepEqual(Object.keys(JSON.parse(a.answers[0])), ['ok', 'v', 'kind', 'ruleset', 'testOnly', 'season', 'effects', 'bell', 'error', 'rules', 'goals', 'research', 'flagKeeps', 'achievements']);
});

test('RM8 ON: the marker is posted with the stated numbers, held, judged — and kept across a restart of the judge', async () => {
  const facts = factsOf(world());
  const m = M.chooseLocalMarker({ facts, rings: 3, seed: SEED_HEX });
  const at = (rn, entries) => world({ extra: { [`${m.p},${m.q}`]: { resolvedNext: rn, entries: entries.map(e => ({ tile: m.tile, ...e })) } } });
  const hold = [{ faction: 2, troops: 100_000 }];
  const r = await judgeRun({ marker: true, steps: [{ bell: 10, provinces: at(10, []) }, { bell: 12, provinces: at(12, hold) }, { bell: 25, provinces: at(25, hold) }, { bell: 32, provinces: at(32, hold) }] });
  const [a0, a1, a2, a3] = r.answers.map(s => JSON.parse(s));
  assert.equal(a0.goals.find(g => g.id === 'unexplored-mark').live, true);
  assert.deepEqual(a0.marker.rules, { holdBells: 20, minTroops: 100 }, '--flag-keeps-hold 20 shortens the marker too');
  assert.deepEqual([a0.marker.posted.p, a0.marker.posted.q, a0.marker.posted.tile, a0.marker.posted.ring], [m.p, m.q, m.tile, 2]);
  assert.equal(a0.marker.holder, null);
  assert.equal(a1.marker.holder, 2); assert.equal(a1.marker.since, 11); assert.equal(a1.marker.left, 20);
  assert.equal(a2.marker.held, 13); assert.equal(a2.marker.founded, null);
  assert.deepEqual(a3.marker.founded, { bell: 31, nations: [2] });
  assert.deepEqual(a3.effects, { money: 'none', chain: 'none' });
  const file = JSON.parse(r.files[3]);
  assert.deepEqual(file.marker.history, [{ bell: 31, nations: [2], marker: { p: m.p, q: m.q, tile: m.tile } }]);
  // (the flag keeps' own part of the answer is the same as with the flag off)
  const off = await judgeRun({ marker: false, steps: [{ bell: 10, provinces: at(10, []) }, { bell: 12, provinces: at(12, hold) }, { bell: 25, provinces: at(25, hold) }, { bell: 32, provinces: at(32, hold) }] });
  const strip = s => { const j = JSON.parse(s); delete j.marker; j.goals = j.goals.map(g => (g.id === 'unexplored-mark' ? { ...g, live: false } : g)); return JSON.stringify(j); };
  assert.deepEqual(r.answers.map(strip), off.answers);
});

test('RM9 the kept state: a judge reopened on the same world resumes the marker; reopened without the flag it neither reads nor writes it', async () => {
  const dir = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-marker-')));
  const facts = factsOf(world());
  const m = M.chooseLocalMarker({ facts, rings: 3, seed: SEED_HEX });
  const at = rn => world({ extra: { [`${m.p},${m.q}`]: { resolvedNext: rn, entries: [{ tile: m.tile, faction: 4, troops: 150_000 }] } } });
  let chain = fakeChain({ provinces: at(10), bell: 10 });
  const meta = { program: chain.programId, season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
  const deps = { noTimer: true, call: (...a) => chain.call(...a), fetch: async () => ({ ok: false }) };
  const marker = M.markerRulesOf({ holdBells: 144 });
  const g1 = await W.openWorldGoals({ dir, meta, heraldPort: 41851, marker, deps });
  await g1.tick();
  chain = fakeChain({ provinces: at(12), bell: 12 });
  await g1.tick(); g1.stop();
  chain = fakeChain({ provinces: at(60), bell: 60 });
  const g2 = await W.openWorldGoals({ dir, meta, heraldPort: 41851, marker, deps });
  await g2.tick(); g2.stop();
  assert.equal(g2.answer().marker.since, 11, 'the hold that began before the restart goes on (posted at turn 10, first resolved turn judged 11)');
  assert.equal(g2.answer().marker.held, 48);
  const g3 = await W.openWorldGoals({ dir, meta, heraldPort: 41851, deps });
  await g3.tick(); g3.stop();
  assert.equal(g3.answer().marker, undefined);
  assert.doesNotMatch(await fsp.readFile(path.join(dir, W.WORLD_GOALS_FILE), 'utf8'), /marker/);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('RM10 launcher: --unexplored-marker in its one word and only with --world-goals; its hold follows --flag-keeps-hold', async t => {
  // (the frontier-world-goals-launcher.test.mjs fixture: a fake root; parseConfig binds nothing)
  const tmp = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-marker-argv-')));
  t.after(() => fsp.rm(tmp, { recursive: true, force: true }));
  const bin = path.join(tmp, 'bin'); await fsp.writeFile(bin, 'x');
  await fsp.mkdir(path.join(tmp, 'permutation-server/web'), { recursive: true });
  await fsp.mkdir(path.join(tmp, 'permutation-gateway/src/frontier'), { recursive: true });
  await fsp.writeFile(path.join(tmp, 'permutation-gateway/src/frontier/local-play-relay-server.mjs'), '');
  const base = ['--root', tmp, '--data', path.join(tmp, 'data'), '--runner', bin, '--herald', bin, '--depart', bin, '--preview', bin, '--resident', bin, '--artifact', bin, '--artifact-sha', 'cd'.repeat(32), '--port', '41860', '--world-port', '41864'];
  const plain = await parseConfig(base);
  assert.equal(plain.unexploredMarker, undefined);
  const goals = await parseConfig([...base, '--world-goals', 'flag-keeps-v2']);
  assert.equal(goals.unexploredMarker, undefined, 'the world goals alone: no marker (OFF by default)');
  const on = await parseConfig([...base, '--world-goals', 'flag-keeps-v2', '--unexplored-marker', 'local-v1']);
  assert.deepEqual({ ...on.unexploredMarker }, { holdBells: 144, minTroops: 100 });
  const short = await parseConfig([...base, '--world-goals', 'flag-keeps-v2', '--flag-keeps-hold', '8', '--unexplored-marker', 'local-v1']);
  assert.deepEqual({ ...short.unexploredMarker }, { holdBells: 8, minTroops: 100 });
  const shortOff = await parseConfig([...base, '--world-goals', 'flag-keeps-v2', '--flag-keeps-hold', '8']);
  assert.equal(shortOff.unexploredMarker, undefined, '--flag-keeps-hold alone never turns the marker on');
  await assert.rejects(parseConfig([...base, '--unexplored-marker', 'local-v1']), { code: 'InvalidUnexploredMarker' });
  await assert.rejects(parseConfig([...base, '--world-goals', 'flag-keeps-v2', '--unexplored-marker', 'yes']), { code: 'InvalidUnexploredMarker' });
});
