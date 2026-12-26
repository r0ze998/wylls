// world4-judges: world 4's off-chain devnet judges (devnet-world4-judges.mjs). Synthetic wide Province bytes and research
// records; no chain, no herald process, no key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { WP } from '../src/frontier/wide-flags.mjs';
import { ARCHIVE_FILE, ANSWER_FILE, chainReads, firstEntry, openJudge, parseArgs, replayArchive, rpcCaller, stepJudges, WORLD4_JUDGES } from '../src/frontier/devnet-world4-judges.mjs';
import { servableGoals } from '../src/frontier/routes/world-goals.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';
import { FrontierAddresses, ringOf } from '../client/src/frontier/addresses.mjs';
import { decodeAccount, encodeAccount } from '../client/src/frontier/codec.mjs';
import { chooseLocalMarker, provinceFacts } from '../src/frontier/local-play-marker.mjs';

const SEASON = '4';
const WORLD = 'ab'.repeat(32);
const NEUTRAL = 0xff;

function province({ resolvedNext = 1, keep = { tile: 30, holder: NEUTRAL, since: 0 }, sites = [], p = 0, q = 0 } = {}) {
  const b = new Uint8Array(WP.SIZE), v = new DataView(b.buffer);
  b.set(Buffer.from(WP.MAGIC, 'latin1'), 0);
  v.setBigUint64(WP.SEASON_ID, BigInt(SEASON), true);
  v.setUint16(WP.LAYOUT_VERSION, 3, true);
  v.setInt16(64, p, true); v.setInt16(66, q, true);
  v.setUint32(WP.RESOLVED_NEXT, resolvedNext, true);
  v.setUint16(WP.TRAILER + WP.T_FAMILY, 1, true);
  b[WP.TRAILER + WP.T_STATUS] = 1;
  b[WP.TRAILER + WP.T_READY] = 15;
  b.set(Buffer.from(WORLD, 'hex'), WP.TRAILER + WP.T_WORLD);
  const k = WP.KEEP;
  b[k + WP.K_TILE] = keep.tile; b[k + WP.K_HOLDER] = keep.holder;
  v.setUint32(k + WP.K_SINCE, keep.since, true); b[k + WP.K_LAST_FROM] = NEUTRAL;
  b[WP.SITE_COUNT] = sites.length;
  sites.forEach((s, i) => { b[WP.SITES + i] = s.tile ?? i; const o = WP.SITE_MIRROR + i * WP.SITE_SIZE; b[o] = s.state; b[o + 1] = s.faction ?? NEUTRAL; });
  return b;
}
const entry = (p, q, bytes) => ({ p: String(p), q: String(q), ring: '140', state: 'open', wide: { capture: { slot: '1', bytes_b64: Buffer.from(bytes).toString('base64') } } });
const research = (w, ns) => ({ world: decodeResearchWorld(worldBytes(w)), nations: Array.from({ length: 6 }, (_, f) => decodeNationResearch(nationBytes(f, ns[f] ?? {}))) });
const FIRST = research({ first: { 1: 5 }, firstNations: { 1: 0b10100 }, known: { 1: 0b10110 } }, { 2: { learned: { 1: 5 } }, 4: { learned: { 1: 5 } }, 1: { learned: { 1: 9 } } });

test('arguments: loopback herald, an RPC, a dir; replay needs none', () => {
  assert.throws(() => parseArgs(['--herald', 'https://example.org', '--rpc', 'http://127.0.0.1:1', '--dir', 'x']), /loopback/);
  assert.throws(() => parseArgs(['--herald', 'http://127.0.0.1:41640', '--dir', 'x']), /--rpc/);
  assert.equal(parseArgs(['--replay', 'a.jsonl', '--print']).print, true);
  assert.equal(parseArgs(['--herald', 'http://127.0.0.1:41640/', '--rpc', 'http://127.0.0.1:41641', '--dir', 'x', '--program', 'P']).program, 'P');
});

test('the RPC caller refuses anything but a read before sending it', async () => {
  let sent = 0;
  const call = rpcCaller('http://127.0.0.1:1', async () => { sent++; return { json: async () => ({ result: 1 }) }; });
  await assert.rejects(call('sendTransaction', []), /only reads/);
  assert.equal(sent, 0);
  assert.equal(await call('getAccountInfo', []), 1);
});

test('v1-ops-prep: a repeated --rpc is a fallback list, primary first; bad or duplicate entries are refused', () => {
  const base = ['--herald', 'http://127.0.0.1:41640', '--dir', 'x'];
  const o = parseArgs([...base, '--rpc', 'https://primary.example/', '--rpc', 'https://api.devnet.solana.com']);
  assert.equal(o.rpc, 'https://primary.example');
  assert.deepEqual(o.rpcs, ['https://primary.example', 'https://api.devnet.solana.com']);
  assert.deepEqual(parseArgs([...base, '--rpc', 'http://127.0.0.1:41641']).rpcs, ['http://127.0.0.1:41641']);
  assert.throws(() => parseArgs([...base, '--rpc', 'https://a.example', '--rpc', 'ftp://b.example']), /every --rpc must be an http/);
  // (verify-pr809) a mistyped fallback is named by its position, never printed (its key would reach the journal)
  const typo = (() => { try { parseArgs([...base, '--rpc', 'https://a.example', '--rpc', 'ttps://p.example/?api-key=SECRETISH']); } catch (e) { return e.message; } return ''; })();
  assert.match(typo, /--rpc #2: every --rpc must be an http/);
  assert.doesNotMatch(typo, /SECRETISH|p\.example/);
  assert.throws(() => parseArgs([...base, '--rpc', 'https://a.example', '--rpc', 'https://a.example/']), /twice/);
});

test('v1-ops-prep: the RPC caller falls over to the next URL on a transport failure only, and never names a URL', async () => {
  const seen = [];
  const answers = {
    'https://down.example/?api-key=SECRETISH': () => { throw new TypeError('fetch failed'); },
    'https://busy.example': () => ({ ok: false, status: 429, json: async () => ({}) }),
    'https://garbled.example': () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } }),
    'https://good.example': () => ({ ok: true, status: 200, json: async () => ({ result: 42 }) }),
    'https://refuses.example': () => ({ ok: true, status: 200, json: async () => ({ error: { code: -32602, message: 'invalid param' } }) }),
  };
  const fake = async (url) => { seen.push(url); return answers[url](); };
  const call = rpcCaller(['https://down.example/?api-key=SECRETISH', 'https://busy.example', 'https://garbled.example', 'https://good.example'], fake);
  assert.equal(await call('getSlot', []), 42);
  assert.deepEqual(seen, ['https://down.example/?api-key=SECRETISH', 'https://busy.example', 'https://garbled.example', 'https://good.example']);
  // a JSON-RPC error is the node's answer: not retried on the next URL
  seen.length = 0;
  await assert.rejects(rpcCaller(['https://refuses.example', 'https://good.example'], fake)('getAccountInfo', []), /invalid param/);
  assert.deepEqual(seen, ['https://refuses.example']);
  // all down: one error naming each failure by position and status, never the URL (a key may sit in it)
  const err = await rpcCaller(['https://down.example/?api-key=SECRETISH', 'https://busy.example'], fake)('getSlot', []).catch((e) => e);
  assert.match(err.message, /every RPC failed \(rpc #1 unreachable; rpc #2 HTTP 429\)/);
  assert.doesNotMatch(err.message, /SECRETISH|example/);
  // a write is still refused before any URL is tried
  seen.length = 0;
  await assert.rejects(rpcCaller(['https://good.example'], fake)('sendTransaction', []), /only reads/);
  assert.equal(seen.length, 0);
});

test('science: a world first is settled once its bell closed, as a title with an empty simulated prize; not while its bell is open', () => {
  const open = stepJudges(null, { bell: 5, clockBell: 5, research: FIRST });
  assert.deepEqual(open.research.history, []);
  const closed = stepJudges(open.state, { bell: 6, clockBell: 6, research: FIRST });
  assert.equal(closed.research.history.length, 1);
  const h = closed.research.history[0];
  assert.deepEqual([h.tech, h.bell, h.nations], [1, 5, [2, 4]]);
  assert.deepEqual(h.prize, { simulated: true, rows: [] });
  assert.ok(closed.research.chronicle.some(c => c.what === 'first' && c.tech === 1));
  assert.ok(closed.research.view.techs.every(t => !('mine' in t)), 'spectator view: no nation totals');
  // settled once: the next reading does not add it again
  const again = stepJudges(closed.state, { bell: 9, clockBell: 9, research: FIRST });
  assert.equal(again.research.history.length, 1);
  // research not started: no research part
  assert.equal(stepJudges(null, { bell: 3, clockBell: 3, research: null }).research, null);
  assert.deepEqual(firstEntry({ key: 'masonry', tech: 1, era: 1, bell: 5, nations: [2] }).prize.rows, []);
});

test('the judge: flag keeps from the herald, research and marker from the reads; the archive alone replays to the served answer; another program refused', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'w4j-'));
  try {
    const reads = [
      [entry(140, 0, province({ resolvedNext: 6, p: 140 })), entry(141, 0, province({ resolvedNext: 6, p: 141 }))],
      [entry(140, 0, province({ resolvedNext: 150, p: 140, keep: { tile: 30, holder: 2, since: 101 } })), entry(141, 0, province({ resolvedNext: 150, p: 141 }))],
      [entry(140, 0, province({ resolvedNext: 250, p: 140, keep: { tile: 30, holder: 2, since: 101 } })), entry(141, 0, province({ resolvedNext: 250, p: 141 }))],
    ];
    let i = 0, programId = 'W4Prog';
    const heraldRead = async () => ({ season: { seasonId: SEASON, programId, seasonAddress: 'Seas4', world: WORLD }, entries: reads[Math.min(i, reads.length - 1)] });
    const deps = {
      heraldRead,
      reads: { clockBell: async () => 300, research: async () => FIRST, season: async () => ({ seed: 'cd'.repeat(32) }) },
      inner: async () => ({ rings: 3, provinces: [] }),
    };
    const judge = await openJudge({ herald: 'http://127.0.0.1:41640', dir, program: 'W4Prog', deps, now: () => 'T' });
    let a;
    for (; i < reads.length; i++) a = (await judge.tick()).answer;
    assert.equal(a.ruleset, 'wide-flags-v1');
    assert.equal(a.world4.judges, WORLD4_JUDGES);
    assert.deepEqual([a.world4.economy, a.world4.council], ['not-built', 'not-built']);
    assert.equal(a.research.history.length, 1);
    assert.ok(a.marker && typeof a.marker === 'object');
    assert.ok(servableGoals(a, SEASON), 'the relay serves it for this season');
    assert.deepEqual(a.achievements.map(x => [x.p, x.nation, x.bell]), [['140', 2, 245]]);
    const replayed = (await replayArchive(path.join(dir, ARCHIVE_FILE))).answer;
    assert.deepEqual(replayed, a, 'the archive alone gives the served answer');
    assert.deepEqual(JSON.parse(await readFile(path.join(dir, ANSWER_FILE), 'utf8')), a);
    // a world 3 herald is refused when the program is pinned
    programId = 'W3Prog';
    await assert.rejects(judge.tick(), /not W4Prog/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// ---- p1-vps-migration-blockers: --cluster devnet (genesis guard) and an empty fallback value ----
test('--cluster devnet: every URL is asked its genesis hash before its first read; another cluster is never read; hosts naming mainnet/testnet are refused', async () => {
  const { DEVNET_GENESIS } = await import('../src/frontier/devnet-world4-judges.mjs');
  const MAINNET = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
  const seen = [];
  let primaryUp = false;
  const fake = async (url, init) => {
    const m = JSON.parse(init.body).method;
    seen.push(`${new URL(url).hostname.split('.')[0]} ${m}`);
    if (url.startsWith('https://primary.')) { if (!primaryUp) throw new TypeError('fetch failed'); return { ok: true, status: 200, json: async () => ({ result: m === 'getGenesisHash' ? DEVNET_GENESIS : 'p' }) }; }
    if (url.startsWith('https://wrong.')) return { ok: true, status: 200, json: async () => ({ result: m === 'getGenesisHash' ? MAINNET : 'WRONG-CHAIN' }) };
    return { ok: true, status: 200, json: async () => ({ result: m === 'getGenesisHash' ? DEVNET_GENESIS : 'f' }) };
  };
  const lines = [];
  const call = rpcCaller(['https://primary.example/KEY-SECRETISH', 'https://wrong.example/KEY-SECRETISH', 'https://fallback.example'], fake, { expectGenesis: DEVNET_GENESIS, log: (m) => lines.push(m) });
  assert.equal(await call('getSlot', []), 'f');
  assert.deepEqual(seen, ['primary getGenesisHash', 'wrong getGenesisHash', 'fallback getGenesisHash', 'fallback getSlot'], 'no read reaches the other chain');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^rpc #2: REFUSED for the life of this process/);
  assert.doesNotMatch(lines[0], /SECRETISH|example/);
  seen.length = 0; primaryUp = true;
  assert.equal(await call('getSlot', []), 'p');
  assert.equal(await call('getSlot', []), 'p');
  assert.deepEqual(seen, ['primary getGenesisHash', 'primary getSlot', 'primary getSlot'], 'the genesis is asked once per URL');
  seen.length = 0; primaryUp = false;
  assert.equal(await call('getSlot', []), 'f');
  assert.deepEqual(seen, ['primary getSlot', 'fallback getSlot'], 'the refused URL is skipped without a call');
  // only wrong-chain URLs: the read fails, naming positions
  const err = await rpcCaller(['https://wrong.example/KEY-SECRETISH'], fake, { expectGenesis: DEVNET_GENESIS })('getSlot', []).catch((e) => e);
  assert.match(err.message, /every RPC failed \(rpc #1 refused \(another cluster\)\)/);
  // parseArgs
  const base = ['--herald', 'http://127.0.0.1:41240', '--dir', '/tmp/x'];
  assert.equal(parseArgs([...base, '--rpc', 'https://a.example', '--cluster', 'devnet']).cluster, 'devnet');
  assert.equal(parseArgs([...base, '--rpc', 'https://a.example']).cluster, null);
  assert.throws(() => parseArgs([...base, '--rpc', 'https://a.example', '--cluster', 'mainnet-beta']), /only devnet/);
  assert.throws(() => parseArgs([...base, '--rpc', 'https://a.example', '--rpc', 'https://api.mainnet-beta.solana.com', '--cluster', 'devnet']), /--rpc #2: its host names another cluster/);
  assert.throws(() => parseArgs([...base, '--rpc', 'https://api.testnet.solana.com', '--cluster', 'devnet']), /--rpc #1: its host names another cluster/);
  // an empty FALLBACK value (the unit's ${WYLLS_RPC_FALLBACK} left empty) is "no fallback"; an empty first --rpc is still refused
  assert.deepEqual(parseArgs([...base, '--rpc', 'https://a.example', '--rpc', '']).rpcs, ['https://a.example']);
  assert.throws(() => parseArgs([...base, '--rpc', '']), /--rpc must be the RPC URL/);
});

// ---- launch lane 1 (2026-12-27): the marker's land, asked of a node that takes few calls ----------------------------
// The keeper opens World 4 ring by ring. Ring 128 gets its 42 Provinces, and about a quarter of an hour later the wide land opens; only
// in between does the judge's rule put the marker on ordinary land, and it is put once. The node here is made up: it answers what the
// world holds at that moment of a made-up clock, takes `most` calls of a kind in 10 s (what the keeper and the herald leave over) and
// refuses the others as the public node does, with 429 and `Retry-After: 10`.
const PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes';
const A = new FrontierAddresses({ programId: PROGRAM, seasonId: BigInt(SEASON) });
const GENESIS = 1_797_735_468;
const CLOCK = 'SysvarC1ock11111111111111111111111111111111';
const SYSVAR = 'Sysvar1111111111111111111111111111111111111';
const ringAt = d => { const out = []; for (let p = -d; p <= d; p++) for (let q = -d; q <= d; q++) if (ringOf(p, q) === d) out.push([p, q]); return out; };
const HEART = [0, 1, 2, 3].flatMap(ringAt);
/** 42 Provinces of ring 128, seven in the middle of each of its six sides, as the keeper opens them. */
const RIM = Array.from({ length: 6 }, (_, side) => Array.from({ length: 7 }, (_, i) => { let at = [128 - 61 - i, 61 + i]; for (let k = 0; k < side; k++) at = [-at[1], at[0] + at[1]]; return at; })).flat();
/** As World 4 opens its land: from ring 4 on every Province has a town of no nation (state 5), here on its middle tile, 30. */
const sitesOf = (nation, ring) => Array.from({ length: 12 }, (_, i) => (nation && i === 0 ? { STATE: 1, FACTION: nation } : { STATE: ring >= 4 && i === 1 ? 5 : 0, FACTION: NEUTRAL }));
const provinceBytes = ([p, q], { turn, entries = [], taken }) => encodeAccount('Province', {
  SEASON_ID: BigInt(SEASON), P: p, Q: q, RING: ringOf(p, q), RESOLVED_NEXT: turn, PASSABLE_MASK: (1n << 61n) - 1n, SITE_COUNT: 2, SITES: Uint8Array.from({ length: 12 }, (_, i) => (i === 1 ? 30 : 5 + i)),
  SITE_MIRROR: sitesOf(p === 2 && q === 0 ? 4 : taken?.has(`${p},${q}`) ? 2 : null, ringOf(p, q)), KEEP: [{ TILE: 0xff }], ENTRIES: entries }, { profile: 2 });
/** What the chain holds: `rings` opened, the Provinces `open`, everything resolved up to `turn`; a village of nation 4 in (2, 0), and one of nation 2 in each of `taken`. */
function chainOf({ rings, open, turn, standing = {}, taken }) {
  const m = new Map(), put = (key, bytes, owner = PROGRAM) => m.set(key, { owner, data: [Buffer.from(bytes).toString('base64'), 'base64'] });
  const clock = Buffer.alloc(40); clock.writeBigInt64LE(BigInt(GENESIS + turn * 600 + 5), 32); put(CLOCK, clock, SYSVAR);
  put(A.season, encodeAccount('Season', { SEASON_ID: BigInt(SEASON), GENESIS_TS: BigInt(GENESIS), BELL_SECS: 600, GENESIS_SEED: new Uint8Array(32).fill(0xcd) }, { profile: 2 }));
  put(A.frontier, encodeAccount('Frontier', { SEASON_ID: BigInt(SEASON), RINGS_OPENED: rings }, { profile: 2 }));
  for (let d = 0; d < rings; d++) put(A.ringSeed(d), encodeAccount('RingSeed', { SEASON_ID: BigInt(SEASON), D: d, STATUS: 2, PROVINCES_CREATED: open.filter(([p, q]) => ringOf(p, q) === d).length }, { profile: 2 }));
  for (const at of open) put(A.province(...at), provinceBytes(at, { turn, entries: standing[String(at)], taken }));
  return m;
}
/** The marker the rule picks from a whole land, had it no neutral towns. */
const noTowns = f => ({ ...f, sites: f.sites.map(s => ({ ...s, state: s.state === 5 ? 0 : s.state })) });
const choiceOf = ({ rings, open, turn, taken }) => chooseLocalMarker({ facts: open.map(at => noTowns(provinceFacts(decodeAccount('Province', provinceBytes(at, { turn, taken }), { seasonId: BigInt(SEASON), profile: 2 })))), rings, flags: [], seed: 'cd'.repeat(32) });
/** A Province of the wide land as the herald holds it. */
const wideEntry = ([p, q], state) => { const b = province({ p, q }); b.set(provinceBytes([p, q], state).subarray(64), 64); return entry(p, q, b); };

/** `chain(ms)` → what the node holds then; `faults(call, n)` → what it answers instead (or null); n counts the calls for several accounts. */
function madeUpNode(chain, { most = 10, trip = 300, faults = () => null } = {}) {
  const t0 = GENESIS * 1000, asked = [];
  let ms = t0, several = 0;
  const reply = (status, body, headers = {}) => ({ ok: status === 200, status, headers: new Headers(headers), json: async () => (typeof body === 'string' ? JSON.parse(body) : body) });
  return {
    asked, now: () => ms, sleep: async w => { ms += w; }, since: () => ms - t0,
    async fetch(url, init) {
      const { method, params } = JSON.parse(init.body), at = ms, keys = [params[0]].flat();
      const recent = asked.filter(x => x.method === method && x.ok && at - x.at < 10_000).length;
      const call = { url, method, keys, at, ok: true };
      asked.push(call);
      ms += trip;
      if (keys.length > 100) return reply(200, { error: { code: -32602, message: 'Too many inputs provided; max 100' } });
      const fault = faults(call, method === 'getMultipleAccounts' ? ++several : 0);
      if (fault) { call.ok = false; return fault(reply, () => ms, call); }
      if (recent >= most) { call.ok = false; return reply(429, { error: { code: 429, message: 'Too many requests for a specific RPC call' } }, { 'Retry-After': '10' }); }
      const rows = keys.map(k => chain(at - t0).get(k) ?? null);
      return reply(200, { jsonrpc: '2.0', id: 1, result: { context: { slot: 1 }, value: method === 'getMultipleAccounts' ? rows : rows[0] } });
    },
  };
}
/** The judge as `main` puts it together, on that node and a herald that holds `entries()`. */
async function judgeOn(n, dir, { entries = () => [], log = () => {} } = {}) {
  const reads = chainReads({ call: rpcCaller(['https://node.example/?api-key=SECRETISH'], n.fetch, { now: n.now }), programId: PROGRAM, seasonAddress: A.season, seasonId: SEASON, now: n.now, sleep: n.sleep });
  const heraldRead = async () => ({ season: { seasonId: SEASON, programId: PROGRAM, seasonAddress: A.season, world: WORLD }, entries: entries() });
  return openJudge({ herald: 'http://127.0.0.1:41640', dir, program: PROGRAM, log, now: () => 'T', deps: { heraldRead, reads, inner: want => reads.innerProvinces(want) } });
}
const inDir = async f => { const dir = await mkdtemp(path.join(os.tmpdir(), 'w4j-')); try { return await f(dir); } finally { await rm(dir, { recursive: true, force: true }); } };
const linesOf = async dir => (await readFile(path.join(dir, ARCHIVE_FILE), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l));
/** The most calls of a kind the node was asked within any 10 s. */
const densest = asked => Math.max(...asked.map(a => asked.filter(b => b.method === a.method && b.at >= a.at && b.at < a.at + 10_000).length));
/** Ring 128 is open, and the first village stands there. */
const OPENED = { rings: 129, open: [...HEART, ...RIM], turn: 1300, taken: new Set([String(RIM[3])]) };

test('the marker: with a village on ring 128 a node that takes 10 calls of a kind in 10 s is enough, and the marker is posted there', () => inDir(async dir => {
  const n = madeUpNode(() => world); const world = chainOf(OPENED);
  const { answer } = await (await judgeOn(n, dir)).tick();
  const want = choiceOf(OPENED);
  assert.equal(want.ring, 128);
  assert.notEqual(want.tile, 30, 'the town has the middle tile');
  assert.deepEqual([answer.marker?.posted?.p, answer.marker?.posted?.q, answer.marker?.posted?.tile, answer.marker?.posted?.ring], [want.p, want.q, want.tile, 128]);
  assert.equal(answer.marker.posted.postedBell, OPENED.turn - 1, 'posted at the turn the land was resolved to, not at turn 0');
  assert.ok(n.asked.length <= 20, `${n.asked.length} calls`);
  assert.ok(n.asked.every(x => x.ok), 'nothing was refused');
  assert.ok(densest(n.asked) <= 5, `${densest(n.asked)} calls of a kind within 10 s`);
}));

test('the marker: while the world catches up a look asks next to nothing, and nobody draws the marker to a nearer ring', () => inDir(async dir => {
  // (anybody may open a Province: here one on the ring that is the outermost for half an hour, with a village on it)
  const state = { rings: 40, open: [...HEART, ...ringAt(4), [39, 0]], turn: 500, taken: new Set(['39,0']) };
  const n = madeUpNode(() => world); const world = chainOf(state);
  const judge = await judgeOn(n, dir);
  const { answer } = await judge.tick();
  assert.equal(answer.marker.posted, null);
  assert.equal(n.asked.filter(x => x.method === 'getMultipleAccounts').length, 2, 'the research records and the rings');
  const before = n.asked.length;
  await judge.tick();
  assert.equal(n.asked.length - before, 3, 'the clock, the research records, the rings');
  assert.ok(densest(n.asked) <= 5);
  assert.deepEqual((await linesOf(dir)).map(l => l.errors), [undefined, undefined]);
}));

test('the marker: it waits for the first village on ring 128, and then stands one march from it, on whichever side that is', () => inDir(async dir => {
  const { markerText } = await import('../src/frontier/devnet-world4-judges.mjs');
  for (let side = 0; side < 6; side++) {
    const home = RIM[side * 7 + 3], said = [], n = madeUpNode(() => world), judge = await judgeOn(n, path.join(dir, String(side)));
    let world = chainOf({ ...OPENED, taken: undefined });
    const look = async () => { const { answer, land } = await judge.tick(); said.push(markerText(answer.marker, land)); return answer.marker; };
    assert.deepEqual([(await look()).posted, (await look()).why], [null, 'it is posted once the first village stands on ring 128, the edge of the world']);
    assert.deepEqual(said, Array(2).fill('not posted (ring 128 has 42 Provinces and no village yet)'));
    world = chainOf({ ...OPENED, taken: new Set([String(home)]) });
    const { posted } = await look();
    // (a march is at most 32 steps)
    assert.ok(posted.ring === 128 && posted.distances[2] >= 20 && posted.distances[2] <= 32, `the first village at ${home}, the marker at ${posted.p},${posted.q}, ${posted.distances[2]} tiles from it`);
  }
}));

test('the marker: while no Province of ring 128 is free the next looks are short, and one that opens later is found', () => inDir(async dir => {
  const { markerText } = await import('../src/frontier/devnet-world4-judges.mjs');
  const taken = new Set(RIM.map(String)), n = madeUpNode(() => world), judge = await judgeOn(n, dir); let world = chainOf({ ...OPENED, taken });
  const looks = [];
  const said = [], look = async () => { const before = n.asked.length, { answer, land } = await judge.tick(); looks.push(n.asked.length - before); said.push(markerText(answer.marker, land)); return answer.marker.posted; };
  assert.deepEqual([await look(), await look()], [null, null]);
  world = chainOf({ ...OPENED, open: [...OPENED.open, [0, 128]], taken });
  const posted = await look();
  assert.deepEqual([posted?.p, posted?.q], [0, 128]);
  assert.deepEqual(said, [...Array(2).fill('not posted (none of the 42 Provinces of ring 128 is free)'), 'posted at 0,128 (ring 128, turn 1299)']);
  assert.equal(markerText({ posted: null }, { rings: 16, edge: 0, settled: 0 }), 'not posted (16 rings are open, it waits for ring 128)');
  assert.deepEqual([markerText({ posted: null }, null), markerText(null, null)], ['not posted', 'none']);
  // (a look in between: the clock, the research records, the rings in two, the Provinces)
  assert.ok(looks[0] > 14 && looks[1] === 5 && looks[2] <= 5 + 8 + 3, `${looks} calls`);
  // (the record holds the land the marker was chosen from, and not the whole land with every look before; it tells the same)
  const kept = await replayArchive(path.join(dir, 'archive-w4.jsonl'));
  assert.deepEqual(kept.lines.map(l => l.reading.facts.length), [0, 0, OPENED.open.length + 1]);
  assert.deepEqual(kept.answer.marker.posted, posted);
}));

test('the marker: a refused, lost or broken answer is asked again, that piece alone, and not before the time the node names', () => inDir(async dir => {
  const world = chainOf(OPENED);
  const smooth = madeUpNode(() => world);
  await (await judgeOn(smooth, path.join(dir, 'smooth'))).tick();
  const kinds = [
    r => r(429, {}, { 'Retry-After': '17' }),
    (r, now) => r(429, {}, { 'Retry-After': new Date(now() + 18_000).toUTCString() }),
    () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); },
    r => r(503, {}),
    r => r(200, '<html>busy</html>'),
    r => r(200, { result: {} }),
    r => r(200, { result: { value: [] } }),
    (r, _, { keys }) => r(200, { result: { value: keys.map((k, i) => (i ? world.get(k) ?? null : { lamports: 1 })) } }),
    r => r(200, { error: { code: -32005, message: 'Node is behind by 151 slots' } }),
  ];
  // (every second call goes wrong, each in its own way)
  const n = madeUpNode(() => world, { faults: (_, i) => (i % 2 ? kinds[(i - 1) / 2] ?? null : null) });
  const { answer } = await (await judgeOn(n, path.join(dir, 'rough'))).tick();
  const want = choiceOf(OPENED);
  assert.deepEqual([answer.marker?.posted?.p, answer.marker?.posted?.q], [want.p, want.q]);
  assert.equal(n.asked.filter(x => !x.ok).length, kinds.length);
  const waits = n.asked.flatMap((x, i) => (x.ok ? [] : [(n.asked[i + 1].at - x.at - 300) / 1000]));
  assert.ok(waits.every((w, i) => (i < 2 ? w >= 16.5 && w <= 24 : w >= 5 && w <= 7)), `waited ${waits} s`);
  n.asked.forEach((x, i) => { if (!x.ok) assert.deepEqual(n.asked[i + 1].keys, x.keys, 'the same piece again'); });
  assert.deepEqual(n.asked.filter(x => x.ok).map(x => x.keys), smooth.asked.map(x => x.keys), 'and nothing else twice');
}));

test('the marker: a look is of one moment, and a row that is missing is not "no Province"', () => inDir(async dir => {
  // (the keeper opens ring 128 while the look goes on: 12 of its Provinces at first, all 42 some seconds later)
  const early = { ...OPENED, open: [...HEART, ...RIM.slice(0, 12)] }, worlds = [chainOf(early), chainOf(OPENED)];
  for (const after of [1_000, 7_000, 12_000, 18_000, 24_000, 30_000, 36_000]) {
    const at = path.join(dir, String(after)), n = madeUpNode(ms => worlds[ms < after ? 0 : 1], { most: 40 });
    const { answer } = await (await judgeOn(n, at)).tick();
    const seen = (await linesOf(at))[0].reading.facts.map(f => `${f.p},${f.q}`).sort();
    const whole = [early, OPENED].find(w => JSON.stringify(w.open.map(String).sort()) === JSON.stringify(seen));
    assert.ok(whole, `opened after ${after} ms: a land of ${seen.length} Provinces never was`);
    assert.deepEqual([answer.marker.posted.p, answer.marker.posted.q], [choiceOf(whole).p, choiceOf(whole).q]);
  }
  // (a node that is behind the others does not have the best Province yet, or ring 128, or the ring of nation 4's village, or the Frontier)
  const best = choiceOf(OPENED), lacking = { province: A.province(best.p, best.q), edge: A.ringSeed(128), ring: A.ringSeed(2), frontier: A.frontier };
  for (const [what, key] of Object.entries(lacking)) {
    const late = new Map(worlds[1]); late.delete(key);
    const n = madeUpNode(ms => (ms < 60_000 ? late : worlds[1]), { most: 40 });
    const { answer } = await (await judgeOn(n, path.join(dir, what))).tick();
    assert.deepEqual([answer.marker.posted?.p, answer.marker.posted?.q, answer.marker.posted?.distances], [best.p, best.q, best.distances], what);
  }
  // (or answers without it when the whole land is read at last)
  let once = 0;
  const gap = madeUpNode(() => worlds[1], { most: 40, faults: ({ keys }) => (keys.includes(A.province(0, 0)) && keys.includes(lacking.province) && !once++ ? r => r(200, { result: { value: keys.map(k => (k === lacking.province ? null : worlds[1].get(k) ?? null)) } }) : null) });
  assert.equal((await (await judgeOn(gap, path.join(dir, 'gap'))).tick()).answer.marker.posted?.p, best.p);
  assert.equal(once, 2);
  // (what stays away is named, costs few calls, and nothing is posted meanwhile)
  const never = new Map(worlds[1]), said = []; never.delete(lacking.province);
  const n = madeUpNode(() => never), judge = await judgeOn(n, path.join(dir, 'never'), { log: m => said.push(m) });
  await judge.tick();
  assert.match(said.join('\n'), /^world 4 judges: marker read failed: ring 128 has 42 Provinces by its record and 41 were found[^\n]*$/);
  assert.ok(n.asked.length <= 90 && n.since() <= 300_000, `${n.asked.length} calls in ${n.since() / 1000} s`);
  assert.equal((await linesOf(path.join(dir, 'never')))[0].reading.facts, null);
}));

test('the marker: once posted only its own Province is asked; it is held, founded, stays when the wide land opens, and the archive alone tells the same', () => inDir(async dir => {
  const { p, q, tile } = choiceOf(OPENED), host = { STATE: 1, FACTION: 2, UNIT: 1, TILE: tile, TROOPS: 150_000 };
  let world = chainOf(OPENED), entries = [];
  const n = madeUpNode(() => world);
  let judge = await judgeOn(n, dir, { entries: () => entries });
  await judge.tick();
  const look = async turn => {
    world = chainOf({ ...OPENED, turn, standing: { [String([p, q])]: [host] } });
    const before = n.asked.length, { answer } = await judge.tick();
    return { answer, asked: n.asked.slice(before) };
  };
  const planted = await look(1302);
  assert.deepEqual([planted.answer.marker.holder, planted.answer.marker.since], [2, 1301]);
  assert.deepEqual(planted.asked.at(-1).keys, [A.province(p, q)]);
  assert.equal(planted.asked.length, 3, 'the clock, the research records, that Province');
  entries = [wideEntry([129, 0], { turn: 1400 })];
  judge = await judgeOn(n, dir, { entries: () => entries });   // (started anew on the same directory)
  const later = await look(1400);
  assert.deepEqual([later.answer.marker.posted.ring, later.answer.marker.since], [128, 1301]);
  assert.deepEqual(later.asked.at(-1).keys, [A.province(p, q)]);
  const { answer } = await look(1301 + 144 + 1);
  assert.deepEqual(answer.marker.founded, { bell: 1301 + 144, nations: [2] });
  assert.deepEqual((await replayArchive(path.join(dir, ARCHIVE_FILE))).answer, answer);
  const kept = (await linesOf(dir)).map(l => l.reading.facts.length);
  assert.deepEqual(kept, [OPENED.open.length, 1, 1, 1], 'the whole land once, then its own Province');
}));

test('the marker: it stands on ordinary land, also when the wide land is open before the first village stands on ring 128', () => inDir(async dir => {
  const world = chainOf(OPENED), want = choiceOf(OPENED), n = madeUpNode(() => world);
  const wide = [[129, 0], [128, 1], [130, 1], [0, -131]].map(at => wideEntry(at, OPENED));
  const { answer } = await (await judgeOn(n, dir, { entries: () => wide })).tick();
  assert.deepEqual([answer.marker.posted?.p, answer.marker.posted?.q, answer.marker.posted?.ring, answer.marker.posted?.postedBell], [want.p, want.q, 128, OPENED.turn - 1]);
  // (the wide land is judged for its flags as before: the town of each of the four)
  assert.equal(answer.wideFlags.flags.length, 4);
}));

test('the marker: a node that refuses everything costs a look its time and no more; what was served stays, and no line names a URL', () => inDir(async dir => {
  let closed = null;
  const world = chainOf(OPENED), said = [], n = madeUpNode(() => world, { faults: () => closed });
  const judge = await judgeOn(n, dir, { log: m => said.push(m) });
  const first = (await judge.tick()).answer;
  for (closed of [r => r(429, {}, { 'Retry-After': '10' }), r => r(503, {}), r => r(429, {}, { 'Retry-After': '120' })]) {
    const from = n.since(), before = n.asked.length, { answer } = await judge.tick();
    assert.deepEqual(answer.marker, first.marker);
    assert.ok(n.since() - from <= 390_000, `${(n.since() - from) / 1000} s`);
    assert.ok(n.asked.length - before <= 28, `${n.asked.length - before} calls: the pauses grow`);
  }
  assert.equal(said.length, 9);
  for (const m of said.slice(0, 6)) assert.match(m, /^world 4 judges: (clock|research|marker) read failed: rpc get(AccountInfo|MultipleAccounts): every RPC failed \(rpc #1 .*\), asked \d+ times$/);
  assert.deepEqual(said.slice(6), ['clock read failed: rpc getAccountInfo: every RPC failed (rpc #1 HTTP 429)', 'research read failed: rpc getMultipleAccounts: not asked, no time is left for the pause before it', 'marker read failed: rpc getMultipleAccounts: every RPC failed (rpc #1 HTTP 429)'].map(x => 'world 4 judges: ' + x));
  for (const m of said) assert.doesNotMatch(m, /SECRETISH|example/);
}));

test('the RPC caller: a URL that names a time is left alone until then, the next one answers, and then it comes first again', async () => {
  let ms = 1_000_000, busy = true;
  const seen = [];
  const fake = async url => {
    seen.push(new URL(url).hostname.split('.')[0]);
    if (busy && url.startsWith('https://first.')) return { ok: false, status: 429, headers: new Headers({ 'retry-after': '30' }), json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ result: 1 }) };
  };
  const call = rpcCaller(['https://first.example', 'https://second.example'], fake, { now: () => ms });
  await call('getSlot', []); ms += 5_000; await call('getSlot', []);
  assert.deepEqual(seen, ['first', 'second', 'second']);
  busy = false; ms += 26_000; await call('getSlot', []);
  assert.equal(seen.at(-1), 'first');
  // alone, it says how long nothing can be asked; an hour is not believed
  const alone = rpcCaller('https://first.example', async () => ({ ok: false, status: 429, headers: new Headers({ 'retry-after': '3600' }), json: async () => ({}) }), { now: () => ms });
  assert.equal((await alone('getSlot', []).catch(e => e)).waitMs, 120_000);
});

test('the chain reads: a request the node calls wrong is not asked again; a stop ends the waiting at once', async () => {
  const wrong = madeUpNode(() => new Map(), { faults: () => r => r(200, { error: { code: -32602, message: 'invalid param' } }) });
  const readsOn = (n, more = {}) => chainReads({ call: rpcCaller('https://node.example', n.fetch, { now: n.now }), programId: PROGRAM, seasonAddress: A.season, seasonId: SEASON, now: n.now, sleep: n.sleep, ...more });
  await assert.rejects(readsOn(wrong).research(), /invalid param/);
  assert.equal(wrong.asked.length, 1);
  const stop = new AbortController(), busy = madeUpNode(() => new Map(), { faults: () => r => r(429, {}, { 'Retry-After': '10' }) });
  await assert.rejects(readsOn(busy, { stop: stop.signal, sleep: async () => stop.abort() }).research(), /stopped/);
  assert.equal(busy.asked.length, 1);
  const twice = await Promise.all([0, 1].map(async () => { const n = madeUpNode(() => new Map(), { faults: (_, i) => (i === 1 ? r => r(429, {}, { 'Retry-After': '10' }) : null) }); await readsOn(n).research(); return n.asked[1].at; }));
  assert.notEqual(twice[0], twice[1], 'two that were refused together do not come back together');
  const { pause } = await import('../src/frontier/devnet-world4-judges.mjs'), from = Date.now(), later = new AbortController();
  setTimeout(() => later.abort(), 20);
  await Promise.all([pause(600_000, stop.signal), pause(600_000, later.signal), pause(20)]);
  assert.ok(Date.now() - from < 60_000);
});
