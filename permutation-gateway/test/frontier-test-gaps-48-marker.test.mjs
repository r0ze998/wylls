// test-gaps-48 (#478 recs1-marker, owner Q-RECS-1 (1)(3)): the local unexplored marker (launcher TEST flag
// `--unexplored-marker local-v1`) — deliberate breaks of local-play-marker.mjs, its world-goals wiring and the win-paths
// exploration adapter that frontier-local-play-marker / -win-paths-marker did not catch (evidence/test-gaps-48):
// the rules' TEST hold (only a positive whole number), the draw (sha256 over the seed, p then q), the 12th site, a keep
// tile of 0xff, empty roster slots, which sites are villages, the tile order (nearest the centre, then the lower index),
// unused site slots as taken tiles, the rank order (one long march, then spread, then the farther, then the draw), a host
// with 0 troops or of no nation, a cursor that did not move, the answer's recent lines and nation index, the flag keeps
// of the posted round, the genesis seed, another world's kept state, the posted minTroops; and the warnings' edges.
// Nothing asserts Q-RECS1M-2/3 or Q-V478-1 beyond the merged behaviour, nor what open PR #482 (marker display) changes.
// KEY-FREE: a fake in-process RPC (no socket), no key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { encode as base58 } from '../client/src/base58.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount, decodeAccount } from '../client/src/frontier/codec.mjs';
import * as M from '../src/frontier/local-play-marker.mjs';
import * as W from '../src/frontier/local-play-world-goals.mjs';
import { winPathsDigest, MARKER_SOON_TURNS } from '../src/frontier/local-play-win-paths.mjs';
import { ringOf, tileHex, hexDistance, TILE_OFFSETS } from '../../permutation-server/web/frontier/fgeo.mjs';

const SEED = new Uint8Array(32).fill(7);
const SEED_HEX = Buffer.from(SEED).toString('hex');
const ALL_PASSABLE = (1n << 61n) - 1n;
const CENTRE = TILE_OFFSETS.findIndex(o => o.q === 0 && o.r === 0);
const RING1 = TILE_OFFSETS.map((o, i) => [i, hexDistance(0, 0, o.q, o.r)]).filter(([, d]) => d === 1).map(([i]) => i).sort((a, b) => a - b);

// (the fixture of frontier-local-play-marker.test.mjs: every province of rings 0..rings-1, a keep on `keepTile`)
function world({ rings = 3, villages = [{ p: 1, q: 0, nation: 0, tile: 5 }, { p: -1, q: 0, nation: 1, tile: 5 }], keepTile = CENTRE, extra = {} } = {}) {
  const out = [];
  for (let p = -rings; p <= rings; p++) for (let q = -rings; q <= rings; q++) {
    if (ringOf(p, q) >= rings) continue;
    const vs = villages.filter(v => v.p === p && v.q === q);
    const x = extra[`${p},${q}`] ?? {};
    out.push({ p, q, ring: ringOf(p, q), keepTile: x.keepTile ?? keepTile, passable: x.passable ?? ALL_PASSABLE, sites: vs.map(v => ({ tile: v.tile, state: 1, faction: v.nation })).concat(x.sites ?? []),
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
const decode = (x, seasonId = 11n) => decodeAccount('Province', encodeProvince(x, seasonId), { seasonId, profile: 2 });
const factsOf = provs => provs.map(x => M.provinceFacts(decode(x)));

function fakeChain({ provinces, rings = 3, bell = 10, seasonId = 11n, programByte = 0x45 }) {
  const programId = base58(new Uint8Array(32).fill(programByte));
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
const tmpDir = async () => fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-tg48-')));

// ------------------------------------------------------------------------------------------------ rules, draw, facts

test('TG48-M1 the TEST hold reaches the marker only as a positive whole number; anything else keeps 144', () => {
  for (const bad of [null, undefined, {}, { holdBells: 0 }, { holdBells: -6 }, { holdBells: 6.5 }, { holdBells: '6' }, { holdBells: NaN }]) assert.deepEqual({ ...M.markerRulesOf(bad) }, { holdBells: 144, minTroops: 100 }, JSON.stringify(bad));
  assert.deepEqual({ ...M.markerRulesOf({ holdBells: 1 }) }, { holdBells: 1, minTroops: 100 });
  assert.ok(Object.isFrozen(M.markerRulesOf({ holdBells: 9 })));
});

test('TG48-M2 the draw: sha256(seed ‖ "wylls-unexplored-marker" ‖ p as i32 LE ‖ q as i32 LE), hex', () => {
  const want = (p, q) => { const b = Buffer.alloc(8); b.writeInt32LE(p, 0); b.writeInt32LE(q, 4); return createHash('sha256').update(Buffer.concat([Buffer.from(SEED_HEX, 'hex'), Buffer.from('wylls-unexplored-marker'), b])).digest('hex'); };
  for (const [p, q] of [[2, -1], [-1, 2], [0, -2], [-3, 3]]) assert.equal(M.markerRank(SEED_HEX, p, q), want(p, q), `${p},${q}`);
  assert.notEqual(M.markerRank(SEED_HEX, 2, -1), M.markerRank(SEED_HEX, -1, 2), 'p and q are not interchangeable');
});

test('TG48-M3 provinceFacts: all 12 sites, no keep tile for 0xff, no empty roster slots', () => {
  const sites = Array.from({ length: 12 }, (_, i) => ({ tile: 40 + i, state: i === 11 ? 1 : 0, faction: i === 11 ? 4 : 255 }));
  const f = M.provinceFacts(decode({ p: 2, q: 0, ring: 2, keepTile: 0xff, passable: ALL_PASSABLE, sites, entries: [{ tile: 7, faction: 3, troops: 5_000 }], resolvedNext: 9, holder: 255 }));
  assert.equal(f.sites.length, 12);
  assert.deepEqual(f.sites[11], { tile: 51, state: 1, faction: 4 });
  assert.equal(f.keepTile, null, 'a keep tile of 0xff is no keep');
  assert.deepEqual(f.entries, [{ tile: 7, state: 1, faction: 3, unit: 0, troops: 5_000 }], 'the 55 empty slots are left out');
  // (the 12th site, a village, is seen as one)
  assert.deepEqual(M.villagesOf([f]).map(v => [v.nation, v.p, v.q]), [[4, 2, 0]]);
});

test('TG48-M4 a village is a Holding site (state 1) of a nation — not a Free City / outpost, not a site of no nation', () => {
  const at = (state, faction) => factsOf(world({ villages: [], extra: { '1,0': { sites: [{ tile: 5, state, faction }] } } }));
  assert.equal(M.villagesOf(at(1, 2)).length, 1);
  assert.equal(M.villagesOf(at(5, 2)).length, 0, 'state 5 of a nation');
  assert.equal(M.villagesOf(at(2, 2)).length, 0, 'state 2 of a nation');
  assert.equal(M.villagesOf(at(1, 255)).length, 0, 'faction 255');
  assert.equal(M.villagesOf(at(1, 6)).length, 0, 'faction 6 (only 0..5 are nations)');
  // (so no marker is posted before a real village)
  assert.equal(M.chooseLocalMarker({ facts: at(5, 2), rings: 3, seed: SEED_HEX }), null);
});

// ------------------------------------------------------------------------------------------------ the place

test('TG48-M5 the tile: nearest the centre, then the LOWER index; an unused site slot is a taken tile too', () => {
  const f = factsOf(world())[0];
  assert.equal(M.markerTileOf(f), RING1[0], 'keep on the centre: the lowest ring-1 tile');
  assert.equal(M.markerTileOf({ ...f, keepTile: RING1[3] }), CENTRE, 'centre free: the centre');
  // (a site slot on the lowest ring-1 tile, even unused (state 0), is not the marker tile)
  assert.equal(M.markerTileOf({ ...f, sites: [{ tile: RING1[0], state: 0, faction: 255 }] }), RING1[1]);
  assert.equal(M.markerTileOf({ ...f, sites: [{ tile: RING1[0], state: 0, faction: 255 }, { tile: RING1[1], state: 0, faction: 255 }] }), RING1[2]);
});

/** Rim (ring 4) facts with one village of nation 3 at (2,0) tile 57, as RM2b of the merged suite. */
const rim5 = () => factsOf(world({ rings: 5, villages: [{ p: 2, q: 0, nation: 3, tile: 57 }] }));
const near = (facts, m, nations = null) => { const vs = M.villagesOf(facts).filter(v => !nations || nations.includes(v.nation)); return Math.min(...vs.map(v => hexDistance(v.hex.q, v.hex.r, m.hex.q, m.hex.r))); };

test('TG48-M6 the order: one long march first; on equal |d − 24| the FARTHER; on an equal distance too, the draw (smaller hash)', () => {
  const facts = rim5();
  const rim = facts.filter(f => ringOf(f.p, f.q) === 4);
  const cands = rim.map(f => { const t = M.markerTileOf(f), hex = tileHex(f.p, f.q, t); return { p: f.p, q: f.q, d: near(facts, { hex }), rank: M.markerRank(SEED_HEX, f.p, f.q) }; });
  const m = M.chooseLocalMarker({ facts, rings: 5, seed: SEED_HEX });
  const best = Math.min(...cands.map(c => Math.abs(c.d - 24)));
  const tied = cands.filter(c => Math.abs(c.d - 24) === best);
  const far = Math.max(...tied.map(c => c.d));
  const top = tied.filter(c => c.d === far).sort((a, b) => (a.rank < b.rank ? -1 : 1))[0];
  assert.deepEqual([m.p, m.q], [top.p, top.q]);
  // drop every candidate but two at the same |d − 24| on either side (d = 24 − x and 24 + x): the farther wins
  const lo = cands.find(c => c.d < 24 && cands.some(o => o.d === 48 - c.d)), hi = lo && cands.find(o => o.d === 48 - lo.d);
  assert.ok(lo && hi, 'fixture: d = 24 − x and 24 + x on the rim (20 and 28 here)');
  const keep2 = new Set([`${lo.p},${lo.q}`, `${hi.p},${hi.q}`]);
  const two = M.chooseLocalMarker({ facts: facts.filter(f => ringOf(f.p, f.q) !== 4 || keep2.has(`${f.p},${f.q}`)), rings: 5, seed: SEED_HEX });
  assert.deepEqual([two.p, two.q], [hi.p, hi.q], `d ${lo.d} vs ${hi.d}: the farther`);
  // two at the very same distance: the smaller hash
  const same = cands.filter(c => cands.some(o => o !== c && o.d === c.d));
  assert.ok(same.length >= 2, 'fixture: two rim provinces at one distance');
  const pair = same.filter(c => c.d === same[0].d).slice(0, 2), keep = new Set(pair.map(c => `${c.p},${c.q}`));
  const pick = M.chooseLocalMarker({ facts: facts.filter(f => ringOf(f.p, f.q) !== 4 || keep.has(`${f.p},${f.q}`)), rings: 5, seed: SEED_HEX });
  const win = [...pair].sort((a, b) => (a.rank < b.rank ? -1 : 1))[0];
  assert.deepEqual([pick.p, pick.q], [win.p, win.q]);
});

test('TG48-M7 two nations, equal |d − 24|: the smaller spread between the nations\' distances first', () => {
  const facts = factsOf(world({ rings: 5, villages: [{ p: 2, q: 0, nation: 3, tile: 57 }, { p: -2, q: 0, nation: 1, tile: 57 }] }));
  const rim = facts.filter(f => ringOf(f.p, f.q) === 4).map(f => { const t = M.markerTileOf(f), hex = tileHex(f.p, f.q, t); const d = [3, 1].map(n => near(facts, { hex }, [n])); return { p: f.p, q: f.q, walk: Math.abs(Math.min(...d) - 24), spread: Math.max(...d) - Math.min(...d) }; });
  // find two with the same walk and different spreads
  let pair = null;
  for (const a of rim) for (const b of rim) if (!pair && a.walk === b.walk && a.spread < b.spread) pair = [a, b];
  assert.ok(pair, 'fixture: a pair with equal walk and different spread');
  const keep = new Set(pair.map(c => `${c.p},${c.q}`));
  const m = M.chooseLocalMarker({ facts: facts.filter(f => ringOf(f.p, f.q) !== 4 || keep.has(`${f.p},${f.q}`)), rings: 5, seed: SEED_HEX });
  assert.deepEqual([m.p, m.q, m.spread], [pair[0].p, pair[0].q, pair[0].spread]);
});

// ------------------------------------------------------------------------------------------------ the hold

function posted0(rules = M.LOCAL_MARKER_DEFAULTS) {
  const st = M.markerStep(null, { facts: factsOf(world()), rings: 3, flags: [], seed: SEED_HEX, postedBell: 0 }, rules).state;
  const { p, q, tile } = st.posted;
  const at = (rn, entries) => factsOf(world({ extra: { [`${p},${q}`]: { resolvedNext: rn, entries: entries.map(e => ({ tile, ...e })) } } }));
  const step = (s, rn, entries) => M.markerStep(s, { facts: at(rn, entries), rings: 3, flags: [], seed: SEED_HEX, postedBell: rn - 1 }, rules).state;
  return { st, step };
}

test('TG48-M8 a 0-troop entry or a host of no nation on the tile neither holds it nor blocks a nation\'s hold', () => {
  const { st, step } = posted0();
  const host = { faction: 2, troops: 100_000 };
  for (const [what, other] of [['a 0-troop entry of another nation', { faction: 4, troops: 0 }], ['a host of faction 255', { faction: 255, troops: 500_000 }], ['a host of faction 6', { faction: 6, troops: 500_000 }]]) {
    const s = step(st, 5, [host, other]);
    assert.equal(s.ex.holder, 2, what);
    assert.equal(s.ex.since, 4, what);
  }
  assert.equal(step(st, 5, [{ faction: 255, troops: 500_000 }]).ex.holder, null, 'faction 255 alone holds nothing');
  // (standingOn itself lists only hosts of a nation with troops: whole troops, rounded down)
  const f = { entries: [{ tile: 9, state: 1, faction: 2, unit: 0, troops: 100_999 }, { tile: 9, state: 1, faction: 4, unit: 0, troops: 0 }, { tile: 9, state: 1, faction: 255, unit: 0, troops: 500_000 },
    { tile: 9, state: 1, faction: 6, unit: 0, troops: 500_000 }, { tile: 9, state: 1, faction: 1, unit: 7, troops: 500_000 }, { tile: 9, state: 3, faction: 1, unit: 0, troops: 500_000 }, { tile: 8, state: 1, faction: 1, unit: 0, troops: 500_000 }] };
  assert.deepEqual(M.standingOn(f, 9), [{ nation: 2, troops: 100 }]);
});

test('TG48-M9 a cursor that did not move is not judged again — a host that arrives before the turn resolves counts from the NEXT resolved turn', () => {
  const { st, step } = posted0();
  const a = step(st, 12, []);           // resolved turn 11 judged: empty
  const b = step(a, 12, [{ faction: 1, troops: 100_000 }]);   // same cursor, the host already there
  assert.equal(b.judgedBell, 11);
  assert.equal(b.ex.holder, null, 'turn 11 was judged empty; not judged again');
  const c = step(b, 13, [{ faction: 1, troops: 100_000 }]);
  assert.deepEqual([c.ex.holder, c.ex.since, c.judgedBell], [1, 12, 12]);
});

test('TG48-M10 the answer: the last 6 lines of the marker log; nations carry their index', () => {
  const { st, step } = posted0();
  let s = st;
  // planted / lost 4 times over: 8 log lines
  for (let i = 0; i < 8; i++) s = step(s, 2 + i, i % 2 === 0 ? [{ faction: i % 3, troops: 100_000 }] : []);
  assert.ok(s.ex.log.length >= 7, `fixture: ${s.ex.log.length} lines`);
  const a = M.markerAnswerOf(s);
  assert.equal(a.recent.length, 6);
  assert.deepEqual(a.recent, s.ex.log.slice(-6));
  assert.deepEqual(a.nations.map(n => n.nation), [0, 1, 2, 3, 4, 5]);
});

// ------------------------------------------------------------------------------------------------ the launcher's judge

async function judge({ marker = M.markerRulesOf({ holdBells: 20 }), provinces, bell = 10, dir = null, programByte = 0x45 } = {}) {
  const d = dir ?? await tmpDir();
  const chain = fakeChain({ provinces, bell, programByte });
  const meta = { program: chain.programId, season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
  const g = await W.openWorldGoals({ dir: d, meta, heraldPort: 41851, rules: W.goalRulesOf({ hold: '20' }), marker, deps: { noTimer: true, call: chain.call, fetch: async () => ({ ok: false }), now: () => 1 } });
  await g.tick(); g.stop();
  return { a: g.answer(), dir: d };
}

test('TG48-W1 the judge posts the marker off the posted round\'s flag keeps, ranks it by the genesis seed, and answers the posted minTroops', async () => {
  const m0 = M.chooseLocalMarker({ facts: factsOf(world()), rings: 3, seed: SEED_HEX });
  // the keep of the would-be marker province held by Cinder (2): it becomes Cinder's flag keep of round 1
  const provinces = world({ extra: { [`${m0.p},${m0.q}`]: { holder: 2 } } });
  const { a, dir } = await judge({ provinces, marker: Object.freeze({ holdBells: 20, minTroops: 300 }) });
  assert.ok(a.flagKeeps.flags.some(f => f.p === m0.p && f.q === m0.q), `fixture: ${m0.p},${m0.q} is a flag keep: ${JSON.stringify(a.flagKeeps.flags)}`);
  assert.ok(a.marker.posted, 'posted');
  assert.ok(!(a.marker.posted.p === m0.p && a.marker.posted.q === m0.q), 'never on a flag keep of the posted round');
  assert.equal(a.marker.posted.rank, M.markerRank(SEED_HEX, a.marker.posted.p, a.marker.posted.q), 'the draw over the Season\'s genesis seed');
  assert.deepEqual(a.marker.rules, { holdBells: 20, minTroops: 300 });
  assert.equal(a.marker.posted.minTroops, 300);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('TG48-W2 a kept marker of ANOTHER world (other program) is not resumed', async () => {
  const dir = await tmpDir();
  const m0 = M.chooseLocalMarker({ facts: factsOf(world()), rings: 3, seed: SEED_HEX });
  const hold = world({ extra: { [`${m0.p},${m0.q}`]: { resolvedNext: 11, entries: [{ tile: m0.tile, faction: 4, troops: 150_000 }] } } });
  const first = await judge({ provinces: hold, dir });
  assert.equal(first.a.marker.holder, 4, 'fixture: the first world holds it');
  const other = await judge({ provinces: world(), dir, programByte: 0x46 });
  assert.equal(other.a.marker.holder, null, 'a new world starts with no holder');
  assert.equal(other.a.marker.since, null);
  assert.equal(other.a.marker.posted.postedBell, 10);
  await fsp.rm(dir, { recursive: true, force: true });
});

// ------------------------------------------------------------------------------------------------ the warnings

const base = marker => ({ ok: true, v: 1, kind: 'world-goals', bell: 100, goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'unexplored-mark', kind: 'exploration', live: true }],
  flagKeeps: { round: 1, postedBell: 10, need: 2, holdBells: 144, flags: [], progress: [] }, achievements: [], marker });
const POSTED = { ruleset: 'unexplored-marker-local-v1', postedBell: 10, holdBells: 144, minTroops: 100, p: 2, q: 0, tile: 25, hex: { q: 18, r: -8 }, ring: 2, spread: 1, distances: { 0: 9, 1: 10 }, rank: 'ab' };
const mk = (o = {}) => ({ rules: { holdBells: 144, minTroops: 100 }, ruleset: 'unexplored-marker-local-v1', posted: POSTED, judgedBell: 100, holder: null, since: null, held: 0, left: null, founded: null, nations: [], recent: [], ...o });
const ex = (marker, faction = 3) => { const w = winPathsDigest({ answer: base(marker), faction, bell: 100 }); return { w, p: w.paths.find(p => p.id === 'exploration') }; };

test('TG48-P1 "founds soon" is ≤ 12 turns: 12 warns, 13 does not', () => {
  assert.equal(MARKER_SOON_TURNS, 12);
  assert.deepEqual(ex(mk({ holder: 1, held: 132, left: 12 })).w.warnings.map(x => x.kind), ['marker-rival-holds', 'marker-founds-soon']);
  assert.deepEqual(ex(mk({ holder: 1, held: 131, left: 13 })).w.warnings.map(x => x.kind), ['marker-rival-holds']);
});

test('TG48-P2 founded together with a rival: no "founded by a rival" warning; the founders list keeps nations only', () => {
  const both = ex(mk({ founded: { bell: 99, nations: [1, 3] } }));
  assert.deepEqual(both.w.warnings, []);
  assert.equal(both.p.own.founded, true);
  const odd = ex(mk({ founded: { bell: 99, nations: [1, 9] } }));
  assert.deepEqual(odd.w.warnings.map(x => x.by), [[1]]);
  assert.deepEqual(odd.p.summary.founded, { bell: 99, nations: [1] });
});

test('TG48-P3 a rival\'s hold is not "mine": own held 0, own turnsLeft null; nobody holding → summary held 0; a non-nation holder is nobody', () => {
  const r = ex(mk({ holder: 1, held: 60, left: 84 }));
  assert.deepEqual({ ...r.p.own }, { holding: false, held: 0, turnsLeft: null, founded: false });
  assert.equal(r.p.summary.held, 60);
  const none = ex(mk({ holder: null, held: 7, left: null }));
  assert.equal(none.p.summary.held, 0);
  const odd = ex(mk({ holder: 255, held: 7, left: 3 }));
  assert.equal(odd.p.summary.holder, null);
  assert.equal(odd.p.summary.leader, null);
  assert.deepEqual(odd.w.warnings, []);
});

test('TG48-P4 the goal words carry the marker\'s own numbers; the summary\'s posted turn is the posting\'s', () => {
  const r = ex(mk({ rules: { holdBells: 6, minTroops: 300 }, judgedBell: 77 }));
  assert.equal(r.p.summary.goal, 'hold a host of at least 300 troops alone on the unexplored marker for 6 turns');
  assert.equal(r.p.summary.postedTurn, 10);
});
