// world4-judges: world 4's off-chain devnet judges (devnet-world4-judges.mjs). Synthetic wide Province bytes and research
// records; no chain, no herald process, no key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdir, mkdtemp, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { WP } from '../src/frontier/wide-flags.mjs';
import { ARCHIVE_FILE, ANSWER_FILE, chainReads, firstEntry, markerText, openJudge, parseArgs, pause, replayArchive, rpcCaller, stepJudges, WORLD4_JUDGES } from '../src/frontier/devnet-world4-judges.mjs';
import { servableGoals } from '../src/frontier/routes/world-goals.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { decodeAccount, encodeAccount } from '../client/src/frontier/codec.mjs';
import { chooseLocalMarker, provinceFacts } from '../src/frontier/local-play-marker.mjs';
import { homeNation, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';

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
// World 4's marker stands in one place of ring 128, on the seven Provinces where the page sends the newcomers of every nation first. They
// are here as World 4's own program made them (fixtures/world4-marker-land.json); the villages and hosts on them are the tests'. The node
// is made up: it answers what the chain holds at that moment of a made-up clock, and `faults` says what it refuses or loses instead.
const PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes';
const A = new FrontierAddresses({ programId: PROGRAM, seasonId: BigInt(SEASON) });
const GENESIS = 1_797_735_468;
const CLOCK = 'SysvarC1ock11111111111111111111111111111111';
const LAND = JSON.parse(await readFile(new URL('./fixtures/world4-marker-land.json', import.meta.url), 'utf8'));
const SEVEN = Object.keys(LAND.provinces), pq = k => k.split(',').map(Number), addressOf = k => A.province(...pq(k));
const PLACE = { placement: 2, heartlandMaxRing: LAND.heartlandMaxRing, genesisSeed: Uint8Array.from(Buffer.from(LAND.genesisSeed, 'hex')) };
const nationOf = k => homeNation(...pq(k), PLACE);
/** One of the seven, resolved up to `turn`, with the villages `homes` ({at, site, nation}) and the hosts `standing` ({at, tile, nation, troops}). */
function provinceAt(k, { turn = 1300, homes = [], standing = [] } = {}) {
  const d = decodeAccount('Province', gunzipSync(Buffer.from(LAND.provinces[k], 'base64')), { seasonId: BigInt(SEASON), profile: 2 });
  d.RESOLVED_NEXT = turn;
  for (const h of homes.filter(h => h.at === k)) Object.assign(d.SITE_MIRROR[h.site], { STATE: 1, FACTION: h.nation });
  standing.filter(h => h.at === k).forEach((h, i) => Object.assign(d.ENTRIES[i], { STATE: 1, FACTION: h.nation, UNIT: 1, TILE: h.tile, TROOPS: h.troops * 1000 }));
  return d;
}
const factsAt = more => SEVEN.map(k => provinceFacts(provinceAt(k, more)));
const sitesIn = (k, state) => provinceFacts(provinceAt(k)).sites.flatMap((s, i) => (s.state === state ? [i] : []));
/** A first village on the n-th free site of one of the seven, of the nation that begins there. */
const homeAt = (k, n = 0) => ({ at: k, site: sitesIn(k, 0)[n], nation: nationOf(k) });
const HOME = homeAt('-128,65');
/** What the chain holds: `rings` opened, and `open` of the seven. */
function chainOf({ rings = 129, open = SEVEN, turn = 1300, ...more } = {}) {
  const m = new Map(), put = (key, bytes, owner = PROGRAM) => m.set(key, { owner, data: [Buffer.from(bytes).toString('base64'), 'base64'] });
  const clock = Buffer.alloc(40); clock.writeBigInt64LE(BigInt(GENESIS + turn * 600 + 5), 32); put(CLOCK, clock, 'Sysvar1111111111111111111111111111111111111');
  put(A.season, encodeAccount('Season', { SEASON_ID: BigInt(SEASON), GENESIS_TS: BigInt(GENESIS), BELL_SECS: 600, GENESIS_SEED: PLACE.genesisSeed }, { profile: 2 }));
  put(A.frontier, encodeAccount('Frontier', { SEASON_ID: BigInt(SEASON), RINGS_OPENED: rings }, { profile: 2 }));
  for (const k of open) put(addressOf(k), encodeAccount('Province', provinceAt(k, { turn, ...more }), { profile: 2 }));
  return m;
}
/** `chain()` → what the node holds now; `faults(call)` → what the call gets instead, or null. */
function madeUpNode(chain, faults = () => null) {
  let ms = GENESIS * 1000;
  const asked = [], reply = (status, body, headers = {}) => ({ ok: status === 200, status, headers: new Headers(headers), json: async () => (typeof body === 'string' ? JSON.parse(body) : body) });
  return {
    asked, now: () => ms, sleep: async w => { ms += w; },
    async fetch(url, init) {
      const { method, params } = JSON.parse(init.body), call = { method, keys: [params[0]].flat(), at: ms };
      asked.push(call);
      ms += 300;
      const fault = faults(call);
      if (fault) return fault(reply, ms, call.keys);
      const rows = call.keys.map(k => chain().get(k) ?? null);
      return reply(200, { jsonrpc: '2.0', id: 1, result: { context: { slot: 1 }, value: method === 'getMultipleAccounts' ? rows : rows[0] } });
    },
  };
}
/** The judge as `main` puts it together, on that node and a herald that holds `entries()` → one look, with what it asked and what the log says. */
async function judgeOn(n, dir, { entries = () => [], log = () => {} } = {}) {
  const reads = chainReads({ call: rpcCaller(['https://node.example/?api-key=SECRETISH'], n.fetch, { now: n.now }), programId: PROGRAM, seasonAddress: A.season, seasonId: SEASON, now: n.now, sleep: n.sleep });
  const heraldRead = async () => ({ season: { seasonId: SEASON, programId: PROGRAM, seasonAddress: A.season, world: WORLD }, entries: entries() });
  // (the time in letters that take more than one byte: the judge knows its record's length)
  const judge = await openJudge({ herald: 'http://127.0.0.1:41640', dir, program: PROGRAM, log, now: () => 'いま', deps: { heraldRead, reads, inner: want => reads.innerProvinces(want) } });
  return async () => { const from = n.asked.length, { answer, land } = await judge.tick(); return { answer, marker: answer.marker, says: markerText(answer.marker, land), asked: n.asked.slice(from) }; };
}
const inDir = async f => { const dir = await mkdtemp(path.join(os.tmpdir(), 'w4j-')); try { return await f(dir); } finally { await rm(dir, { recursive: true, force: true }); } };
const linesOf = async dir => (await readFile(path.join(dir, ARCHIVE_FILE), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l));
/** Steps on foot from one tile to another over the tiles `open` ('q,r'). */
function steps(open, from, to) {
  const key = h => `${h.q},${h.r}`, seen = new Set([key(from)]);
  for (let n = 0, edge = [from]; edge.length; n++) {
    if (edge.some(h => key(h) === key(to))) return n;
    edge = edge.flatMap(h => [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].map(([q, r]) => ({ q: h.q + q, r: h.r + r }))).filter(h => open.has(key(h)) && !seen.has(key(h)) && seen.add(key(h)));
  }
  return Infinity;
}

test('the marker: a look is three calls, and the marker is posted once the first village stands on its land', () => inDir(async dir => {
  let world = chainOf();
  const look = await judgeOn(madeUpNode(() => world), dir), first = await look();
  assert.deepEqual([first.marker.posted, first.marker.why], [null, 'it is posted on ring 128, once the first village stands on its 7 Provinces, -128,62 to -128,68']);
  assert.equal(first.says, 'not posted (no village yet on its 7 Provinces, -128,62 to -128,68)');
  assert.deepEqual(first.asked.map(x => x.keys.length), [1, 1, 7, 8], 'the Season (the first time), the clock, the research records, the land');
  assert.deepEqual(first.asked[3].keys, [A.frontier, ...SEVEN.map(addressOf)]);
  world = chainOf({ homes: [HOME] });
  const posted = await look(), { p, q, tile, ring, postedBell } = posted.marker.posted;
  assert.deepEqual([p, q, tile, ring, postedBell], [-128, 68, 30, 128, 1299]);
  assert.equal(posted.says, 'posted at -128,68 (ring 128, turn 1299)');
  assert.equal(posted.asked.length, 3);
  const next = await look();
  assert.deepEqual(next.asked.map(x => x.keys.length), [1, 7, 2]);
  assert.deepEqual(next.asked[2].keys, [A.frontier, addressOf('-128,68')], 'then only its own Province');
  assert.deepEqual(next.marker.posted, posted.marker.posted);
  // (the record keeps the land only with the look that posts the marker, and tells the same)
  assert.deepEqual((await linesOf(dir)).map(l => l.reading.facts.length), [0, 7, 1]);
  assert.deepEqual((await linesOf(dir)).map(l => l.marker ?? null), [null, posted.marker.posted, posted.marker.posted], 'from the look that posts it on every line names its place');
  assert.deepEqual((await replayArchive(path.join(dir, ARCHIVE_FILE))).answer, next.answer);
}));

test('the marker: wherever on its land the first village stands, it is one march away, on a tile that is no site and no keep', () => {
  const made = factsAt({}), open = new Set(made.flatMap(f => f.passable.map(t => tileHex(f.p, f.q, t)).map(h => `${h.q},${h.r}`)));
  // (the program opens each of them with a neutral town. To the rule alone that is a site in use, and it finds no place)
  assert.deepEqual(made.map(f => f.sites.filter(s => s.state === 5).length), Array(7).fill(1));
  assert.equal(chooseLocalMarker({ facts: factsAt({ homes: [HOME] }), rings: 129, seed: LAND.genesisSeed }), null);
  let places = 0;
  for (const k of SEVEN) for (let n = 0; n < sitesIn(k, 0).length; n++, places++) {
    const home = homeAt(k, n), { posted } = stepJudges(null, { bell: null, facts: factsAt({ homes: [home] }), rings: 129, seed: LAND.genesisSeed }).marker;
    const its = made.find(f => f.p === posted.p && f.q === posted.q), way = steps(open, tileHex(...pq(k), made.find(f => `${f.p},${f.q}` === k).sites[home.site].tile), posted.hex);
    assert.ok(way >= 20 && way <= 32, `from site ${home.site} of ${k} to ${posted.p},${posted.q}: ${way} steps`);
    assert.ok(its.passable.includes(posted.tile) && posted.tile !== its.keepTile && its.sites.every(s => s.tile !== posted.tile), `tile ${posted.tile} of ${posted.p},${posted.q}`);
  }
  assert.equal(places, 77);
  // (a town that stands on the very tile keeps the marker off it)
  const facts = factsAt({ homes: [HOME] }), choose = f => stepJudges(null, { bell: null, facts: f, rings: 129, seed: LAND.genesisSeed }).marker.posted, one = choose(facts);
  const other = choose(facts.map(f => (f.p === one.p && f.q === one.q ? { ...f, sites: f.sites.map(s => (s.state === 5 ? { ...s, tile: one.tile } : s)) } : f)));
  assert.ok(other && `${other.p},${other.q},${other.tile}` !== `${one.p},${one.q},${one.tile}`);
  // (a village that was given up leaves a free site behind, state 3: nobody lives there)
  assert.deepEqual(choose(facts.map(f => (f.p === one.p && f.q === one.q ? { ...f, sites: f.sites.map((s, i) => (i === sitesIn(`${one.p},${one.q}`, 0)[0] ? { ...s, state: 3 } : s)) } : f))), one);
});

/** A full disk: of the next line that is added to the record 40 characters go in, then the disk refuses. */
async function fullDisk(t, dir) {
  const h = await open(path.join(dir, ARCHIVE_FILE), 'a'), handle = Object.getPrototypeOf(h);
  await h.close();
  t.mock.method(handle, 'appendFile', async function (line) { await this.write(line.slice(0, 40)); throw new Error('ENOSPC: no space left on device, write'); }, { times: 1 });
}
test('the marker: a look whose line a full disk cut off does not count, it is taken again whole, and a restart knows the marker', t => inDir(async dir => {
  let world = chainOf();
  const n = madeUpNode(() => world), look = await judgeOn(n, dir);
  await look();
  world = chainOf({ homes: [HOME] });
  await fullDisk(t, dir);
  await assert.rejects(look(), /ENOSPC/);
  const { posted } = (await look()).marker;
  assert.equal(posted.q, 68);
  await fullDisk(t, dir);
  await assert.rejects(look(), /ENOSPC/);
  world = chainOf({ homes: [HOME, homeAt('-128,68')] }); // (whoever chose now would choose another place)
  assert.deepEqual((await (await judgeOn(n, dir))()).marker.posted, posted);
  assert.deepEqual((await linesOf(dir)).map(l => [l.n, l.reading.facts.length]), [[1, 0], [2, 7], [3, 1]]);
}));

/** A record of two looks: the marker is posted with the second. → its file, its lines, the place. */
async function twoLooks(dir) {
  let world = chainOf();
  const look = await judgeOn(madeUpNode(() => world), dir), file = path.join(dir, ARCHIVE_FILE);
  await look();
  world = chainOf({ homes: [HOME] });
  const { posted } = (await look()).marker;
  return { file, posted, lines: (await readFile(file, 'utf8')).trimEnd().split('\n') };
}
test('the record: a start reads its lines once and keeps what they come to, never the lines, however long it is', () => inDir(async dir => {
  const { file, posted, lines } = await twoLooks(dir), last = JSON.parse(lines[1]), h = await open(file, 'a'), LOOKS = 2500;   // (100 MB)
  for (let n = 3; n <= LOOKS; n++) await h.appendFile(`${JSON.stringify({ ...last, n, readAt: 'T'.repeat(40_000) })}\n`);
  await h.close();
  const peak = () => process.resourceUsage().maxRSS / 1024, before = peak(), { open: real } = fs, opened = [];
  fs.open = (at, ...more) => { opened.push(at); return real(at, ...more); };
  let r; try { r = await replayArchive(file); } finally { fs.open = real; }
  const more = Math.round(peak() - before);
  assert.deepEqual([r.n, r.answer.marker.posted, opened], [LOOKS, posted, [file]]);
  const size = Math.round((await stat(file)).size / 2 ** 20);
  assert.ok(more < size, `a record of ${size} MB took ${more} MB of memory`);
}));

test('the record: only a file that is not there means that the judge has not looked yet; whatever does not read ends the start, says where and what to do, and changes nothing', () => inDir(async root => {
  const { lines: [a, b] } = await twoLooks(root), HOW = 'When the judge does not start', c = b.replace('{"n":2,', '{"n":3,');
  assert.ok((await readFile(new URL('../../docs/frontier/devnet/WORLD4-JUDGES.md', import.meta.url), 'utf8')).includes(`\n## ${HOW}\n`), 'the document has the chapter that the judge names');
  const start = async (name, text) => {
    const dir = path.join(root, name), file = path.join(dir, ARCHIVE_FILE), world = chainOf({ homes: [HOME] });
    await mkdir(dir);
    if (text === null) await mkdir(file); else if (text !== undefined) await writeFile(file, text);
    const n = madeUpNode(() => world), before = text === undefined ? null : (await stat(file)).mtimeMs;
    let why = null; try { await (await judgeOn(n, dir))(); } catch (e) { why = e.message; }
    if (why === null) return (await linesOf(dir)).map(l => l.n);
    assert.ok(why.startsWith('the judge does not start: ') && why.includes(file) && why.includes(HOW) && !/[^ -~]/.test(why), why);
    assert.deepEqual([n.asked.length, (await stat(file)).mtimeMs, text === null ? null : await readFile(file, 'utf8')], [0, before, text], 'nothing was asked and nothing was changed');
    return why;
  };
  assert.deepEqual(await start('not there'), [1]);
  assert.deepEqual(await start('empty', ''), [1]);
  assert.deepEqual(await start('half a line at the end', `${a}\n${b}\n${c.slice(0, 900)}`), [1, 2, 3]);
  assert.deepEqual(await start('nothing but half a line', a.slice(0, 200)), [1]);
  assert.match(await start('not a file', null), /cannot be read \(EISDIR/);
  assert.match(await start('damaged in the middle', `${a}\n${b.slice(0, 900)}\n${c}\n`), /line 2 of .* cannot be used \(/);
  assert.match(await start('damaged at the end, with its line break', `${a}\n${b}\n${c.slice(0, 900)}\n`), /line 3 of /);
  assert.match(await start('half a line that another one was added to', `${a}\n${b.slice(0, 900)}${b}\n${c}\n`), /line 2 of /);
  assert.match(await start('zeros, as a power cut leaves them', `${a}\n${'\0'.repeat(4096)}\n${c}\n`), /line 2 of /);
  assert.match(await start('no look at all', `${a}\nnull\n`), /line 2 of /);
  assert.match(await start('a look without its reading', `${a}\n${JSON.stringify({ ...JSON.parse(b), reading: undefined })}\n`), /line 2 of /);
  assert.match(await start('two judges wrote', `${a}\n${b}\n${b}\n${c}\n`), /line 3 of .* \(it is look 2: did two judges write here at the same time\?\)/);
  assert.match(await start('a look is missing', `${a}\n${c}\n`), /line 2 of .* \(it is look 3/);
  assert.match(await start('another world', `${a}\n${b.replace(`"world":"${WORLD}"`, `"world":"${'cd'.repeat(32)}"`)}\n`), /line 2 of .* \(it is of another world\)/);
}));

test('the record: whichever of its lines has to be left out, the marker stays where it was posted; without the line that posted it, it is judged on as before', () => inDir(async dir => {
  let world = chainOf();
  const n = madeUpNode(() => world), look = await judgeOn(n, dir), file = path.join(dir, ARCHIVE_FILE);
  await look();
  world = chainOf({ homes: [HOME] });
  const { posted } = (await look()).marker, standing = [{ at: `${posted.p},${posted.q}`, tile: posted.tile, nation: 2, troops: 150 }], homes = [HOME, homeAt('-128,68'), homeAt('-128,62')];
  for (const turn of [1302, 1400, 1301 + 144 + 1]) { world = chainOf({ homes, standing, turn }); await look(); }
  const { answer } = await replayArchive(file), lines = (await readFile(file, 'utf8')).trimEnd().split('\n');
  assert.deepEqual([lines.length, answer.marker.posted, answer.marker.founded], [5, posted, { bell: 1301 + 144, nations: [2] }]);
  // (as WORLD4-JUDGES.md says: without the line, and numbered anew)
  const without = async k => { await writeFile(`${file}.less`, lines.filter((_, i) => i !== k).map((l, i) => `${l.replace(/"n":\d+/, `"n":${i + 1}`)}\n`).join('')); return (await replayArchive(`${file}.less`)).answer.marker; };
  for (const k of lines.keys()) assert.deepEqual((await without(k)).posted, posted, `without line ${k + 1}`);
  assert.deepEqual(await without(1), answer.marker);
  const anew = (await (await judgeOn(n, path.join(dir, 'anew')))()).marker.posted;
  assert.notDeepEqual([anew.q, anew.tile], [posted.q, posted.tile], 'whoever chose now would choose another place');
}));

test('the record: the marker stands where the record says first, and every look from its posting on counts there, whatever the rule would choose today', () => inDir(async dir => {
  const { file, posted, lines } = await twoLooks(dir), [one, two] = lines.map(l => JSON.parse(l)), { postedBell, tile } = posted;
  // (where the rule would put it today; and where a judge had put it whose rule was another one: on another of the seven, on a Province that is none of them)
  for (const at of [`${posted.p},${posted.q}`, '-128,62', '-128,61']) {
    const [p, q] = pq(at), there = { ...posted, p, q, hex: tileHex(p, q, tile) }, real = SEVEN.includes(at) ? at : '-128,62';
    const own = turn => ({ ...provinceFacts(provinceAt(real, { turn, standing: [{ at: real, tile, nation: 2, troops: 150 }] })), p, q }), all = turn => [...factsAt({ turn, homes: [HOME] }).filter(f => f.q !== q), own(turn)];
    // (every line from the posting on names it; or the first two of them are of the judge of 24 December, which keeps all of the land and names nothing)
    for (const nameless of [0, 2]) {
      const looks = [postedBell, postedBell + 2, postedBell + 100, postedBell + 144].map((bell, i) => ({ ...two, marker: i < nameless ? undefined : i < 3 ? there : { ...there, q: 68 }, reading: { ...two.reading, facts: i < 2 ? all(bell + 1) : [own(bell + 1)] } }));
      await writeFile(file, [one, ...looks].map((l, i) => `${JSON.stringify({ ...l, n: i + 1 })}\n`).join(''));
      const { marker } = (await replayArchive(file)).answer;
      assert.deepEqual([marker.posted, marker.founded], [there, { bell: postedBell + 144, nations: [2] }], `at ${at}, ${nameless} lines that do not name it`);
    }
    const world = chainOf(), look = await judgeOn(madeUpNode(() => world), dir), { marker, asked } = await look();
    assert.deepEqual([marker.posted, asked.at(-1).keys, (await linesOf(dir)).at(-1).marker], [there, [A.frontier, addressOf(at)], there], 'and the judge goes on there');
  }
}));

test('the record: a judge whose record another one has written to, or somebody has cut or taken away, adds nothing and ends', () => inDir(async dir => {
  const world = chainOf({ homes: [HOME] }), n = madeUpNode(() => world), one = await judgeOn(n, dir), two = await judgeOn(n, dir), file = path.join(dir, ARCHIVE_FILE);
  const ends = async look => { let e = null; try { await look(); } catch (x) { e = x; } return e?.final === true && /somebody else/.test(e.message); };
  await one();
  assert.equal(await ends(two), true);
  const three = await judgeOn(n, dir);
  await three();
  assert.equal(await ends(one), true);
  assert.deepEqual((await linesOf(dir)).map(l => l.n), [1, 2]);
  await rename(file, `${file}.away`);
  assert.equal(await ends(three), true);
  assert.equal(await readFile(file, 'utf8'), '');
}));

test('the marker: its land is where the page sends the newcomers of every nation first, and a village anywhere else does not count', async () => {
  // (the page's order, home.mjs outwardCandidates: the farthest ring first, then the least P, then the least Q; one place in each Province)
  const page = await readFile(new URL('../../permutation-server/web/frontier/home.mjs', import.meta.url), 'utf8');
  assert.ok(page.includes('return out.sort((a, b) => b.ring - a.ring || a.p - b.p || a.q - b.q);'), 'the page puts the first places in another order now: look at MARKER_LAND of devnet-world4-judges.mjs');
  const keys = [0, 1, 2, 3, 4, 5].map(nation => LAND.opened.filter(at => homeNation(...at, PLACE) === nation).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 3).map(String));
  assert.ok(keys.every(([one]) => SEVEN.includes(one)), `the first places: ${keys.map(([one]) => one).join(' ')}`);
  // (but the page's third choice is another place for every nation; and anybody may open a Province and ask for a village there: next to
  //  this land, or on a nearer ring)
  const elsewhere = [...keys.map(x => x[2]), '-128,61', '-128,69', '-127,64', '2,0'];
  assert.ok(elsewhere.every(k => !SEVEN.includes(k)));
  const at = (k, homes) => ({ ...provinceFacts(provinceAt('-128,65', { homes })), p: pq(k)[0], q: pq(k)[1] });
  const step = facts => stepJudges(null, { bell: null, facts, rings: 129, seed: LAND.genesisSeed }).marker.posted, want = step(factsAt({ homes: [HOME] }));
  for (const k of elsewhere) {
    assert.equal(step([...factsAt({}), at(k, [HOME])]), null, `a village on ${k}`);
    assert.deepEqual(step([...factsAt({ homes: [HOME] }), at(k, [HOME])]), want, `a village on ${k} too`);
  }
});

test('the marker: while it waits the log says for what', () => inDir(async dir => {
  const all = SEVEN.map(k => homeAt(k)), cases = [
    [{ rings: 16, open: [] }, '16 rings are open, it waits for ring 128'],
    [{ rings: 128, open: [] }, '128 rings are open, it waits for ring 128'],
    [{ open: SEVEN.slice(0, 3), homes: all }, 'only 3 of its 7 Provinces, -128,62 to -128,68, are open'],
    [{ homes: all }, 'none of its 7 Provinces, -128,62 to -128,68, is free'],
  ];
  for (const [i, [state, why]] of cases.entries()) {
    const world = chainOf(state), { marker, says, asked } = await (await judgeOn(madeUpNode(() => world), path.join(dir, String(i))))();
    assert.deepEqual([marker.posted, says, asked.length], [null, `not posted (${why})`, 4]);
  }
  assert.deepEqual([markerText({ posted: null }, null), markerText(null, null)], ['not posted', 'none']);
}));

test('the marker: a refused, lost or broken answer is asked again, that call alone, and not before the time the node names', () => inDir(async dir => {
  const world = chainOf({ homes: [HOME] }), broken = [
    [17, r => r(429, {}, { 'Retry-After': '17' })],
    [17, (r, now) => r(429, {}, { 'Retry-After': new Date(now + 18_000).toUTCString() })],
    [5, () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); }],
    [5, r => r(503, {})],
    [5, r => r(200, '<html>busy</html>')],
    [5, r => r(200, { result: {} })],
    [5, r => r(200, { result: { value: [] } })],
    [5, (r, _, keys) => r(200, { result: { value: keys.length > 1 ? keys.map((k, i) => (i ? world.get(k) ?? null : { lamports: 1 })) : { lamports: 1 } } })],
    [5, r => r(200, { error: { code: -32005, message: 'Node is behind by 151 slots' } })],
  ];
  for (const [i, [least, fault]] of broken.entries()) {
    // (the first try of every call goes wrong)
    const tried = new Set(), n = madeUpNode(() => world, ({ keys }) => (tried.has(String(keys)) ? null : (tried.add(String(keys)), fault)));
    const { marker, asked } = await (await judgeOn(n, path.join(dir, String(i))))();
    assert.equal(marker.posted?.q, 68, `answer ${i}`);
    assert.equal(asked.length, 8, `answer ${i}`);
    for (let c = 0; c < 8; c += 2) {
      const waited = (asked[c + 1].at - asked[c].at - 300) / 1000;
      assert.deepEqual(asked[c + 1].keys, asked[c].keys);
      assert.ok(waited >= least && waited <= least * 1.25 + 1.3, `answer ${i}: waited ${waited} s`);
    }
  }
}));

test('the marker: a Province or a Frontier the node does not have yet costs a look, never a wrong choice', () => inDir(async dir => {
  const whole = chainOf({ homes: [HOME] }), said = [];
  for (const [i, key] of [...SEVEN.map(addressOf), A.frontier].entries()) {
    let world = new Map(whole); world.delete(key);
    const look = await judgeOn(madeUpNode(() => world), path.join(dir, String(i)), { log: m => said.push(m) });
    assert.equal((await look()).marker?.posted ?? null, null);
    // (somebody sent SOL to its address before the Province was made)
    world.set(key, { owner: '11111111111111111111111111111111', data: ['', 'base64'] });
    assert.equal((await look()).marker?.posted ?? null, null);
    world = whole;
    assert.equal((await look()).marker.posted.q, 68);
    // (nor does the marker go once its own Province is not there)
    world = new Map(whole); world.delete(addressOf('-128,68'));
    assert.equal((await look()).marker.posted.q, 68);
  }
  assert.deepEqual([...new Set(said)], ["world 4 judges: marker read failed: the Frontier or the marker's own Province did not read"]);
  assert.equal(said.length, 10);
}));

test('the marker: posted, it stays where it is, also when its town is taken and a village is founded beside it; it is held and founded, and the archive alone tells the same', () => inDir(async dir => {
  let world = chainOf({ homes: [HOME] }), entries = [];
  const n = madeUpNode(() => world);
  let look = await judgeOn(n, dir, { entries: () => entries });
  const { posted } = (await look()).marker, its = `${posted.p},${posted.q}`;
  const homes = [HOME, { at: its, site: sitesIn(its, 5)[0], nation: 3 }, homeAt(its), homeAt('-128,62')], standing = [{ at: its, tile: posted.tile, nation: 2, troops: 150 }];
  world = chainOf({ homes, standing, turn: 1302 });
  const planted = (await look()).marker;
  assert.deepEqual([planted.posted, planted.holder, planted.since], [posted, 2, 1301]);
  // (the wide land opens, and the judge is started anew on the same directory)
  entries = [entry(129, 0, province({ resolvedNext: 1400, p: 129 }))];
  look = await judgeOn(n, dir, { entries: () => entries });
  world = chainOf({ homes, standing, turn: 1400 });
  const later = (await look()).marker;
  assert.deepEqual([later.posted, later.holder, later.since], [posted, 2, 1301]);
  world = chainOf({ homes, standing, turn: 1301 + 144 + 1 });
  const { answer } = await look();
  assert.deepEqual([answer.marker.posted, answer.marker.founded], [posted, { bell: 1301 + 144, nations: [2] }]);
  assert.deepEqual((await replayArchive(path.join(dir, ARCHIVE_FILE))).answer, answer);
}));

test('the marker: it stands on ordinary land, also when the wide land is open before the first village stands there', () => inDir(async dir => {
  const world = chainOf({ homes: [HOME] }), wide = [[129, 0], [128, 1], [130, 1], [0, -131]].map(([p, q]) => entry(p, q, province({ resolvedNext: 1300, p, q, sites: [{ state: 5 }] })));
  const { answer } = await (await judgeOn(madeUpNode(() => world), dir, { entries: () => wide }))();
  assert.deepEqual([answer.marker.posted?.q, answer.marker.posted?.ring, answer.marker.posted?.postedBell], [68, 128, 1299]);
  assert.equal(answer.wideFlags.flags.length, 8, 'the wide land is judged for its flags as before: the keep and the town of each');
}));

test('the marker: a node that refuses everything costs a look three minutes and few calls; what was served stays, in the archive too, and no line names a URL', () => inDir(async root => { for (const homes of [[], [HOME]]) {
  let closed = null;
  const dir = path.join(root, String(homes.length)), world = chainOf({ homes }), said = [], n = madeUpNode(() => world, () => closed), look = await judgeOn(n, dir, { log: m => said.push(m) }), first = await look();
  assert.equal(!!first.marker.posted, !!homes.length);
  for (const [most, fault] of [[15, r => r(429, {}, { 'Retry-After': '10' })], [15, r => r(503, {})], [1, r => r(429, {}, { 'Retry-After': '120' })]]) {
    closed = fault;
    const from = n.now(), { marker, asked } = await look();
    assert.deepEqual(marker, first.marker);
    assert.deepEqual((await replayArchive(path.join(dir, ARCHIVE_FILE))).answer.marker, marker);
    assert.ok(n.now() - from <= 185_000, `${(n.now() - from) / 1000} s`);
    assert.ok(asked.length <= most, `${asked.length} calls: the pauses grow`);
    n.sleep(120_000);
  }
  const read = { clock: 'getAccountInfo', research: 'getMultipleAccounts', marker: 'getMultipleAccounts' }, kinds = Object.keys(read);
  said.slice(0, 6).forEach((m, i) => assert.match(m, new RegExp(`^world 4 judges: ${kinds[i % 3]} read failed: rpc ${read[kinds[i % 3]]}: every RPC failed \\(rpc #1 HTTP (429|503)\\), asked \\d times$`)));
  assert.deepEqual(said.slice(6), kinds.map((k, i) => `world 4 judges: ${k} read failed: rpc ${read[k]}: every RPC failed (rpc #1 ${i ? 'asks to wait' : 'HTTP 429'})`));
  for (const m of said) assert.doesNotMatch(m, /SECRETISH|example/);
} }));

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

test('the chain reads: a request the node calls wrong is not asked again; a stop ends the look at once', async () => {
  const wrong = madeUpNode(() => new Map(), () => r => r(200, { error: { code: -32602, message: 'invalid param' } }));
  const readsOn = (n, more = {}) => chainReads({ call: rpcCaller('https://node.example', n.fetch, { now: n.now }), programId: PROGRAM, seasonAddress: A.season, seasonId: SEASON, now: n.now, sleep: n.sleep, ...more });
  await assert.rejects(readsOn(wrong).research(), /invalid param/);
  assert.equal(wrong.asked.length, 1);
  const stop = new AbortController(), busy = madeUpNode(() => new Map(), () => r => r(429, {}, { 'Retry-After': '10' })), stopping = readsOn(busy, { stop: stop.signal, sleep: async () => stop.abort() });
  await assert.rejects(stopping.research(), /stopped/);
  await assert.rejects(stopping.innerProvinces(), /stopped/);
  assert.equal(busy.asked.length, 1);
  const twice = await Promise.all([0, 1].map(async () => { let first = true; const n = madeUpNode(() => new Map(), () => (first ? (first = false, r => r(429, {}, { 'Retry-After': '10' })) : null)); await readsOn(n).research(); return n.asked[1].at; }));
  assert.notEqual(twice[0], twice[1], 'two that were refused together do not come back together');
  const from = Date.now(), later = new AbortController();
  setTimeout(() => later.abort(), 20);
  await Promise.all([pause(600_000, stop.signal), pause(600_000, later.signal), pause(20)]);
  assert.ok(Date.now() - from < 60_000);
});
