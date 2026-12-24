// world4-judges: world 4's off-chain devnet judges (devnet-world4-judges.mjs). Synthetic wide Province bytes and research
// records; no chain, no herald process, no key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { WP } from '../src/frontier/wide-flags.mjs';
import { ARCHIVE_FILE, ANSWER_FILE, firstEntry, openJudge, parseArgs, provinceOfWide, replayArchive, rpcCaller, stepJudges, WORLD4_JUDGES } from '../src/frontier/devnet-world4-judges.mjs';
import { servableGoals } from '../src/frontier/routes/world-goals.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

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

test('a captured wide Province reads as the Province it carries', () => {
  const d = provinceOfWide(province({ resolvedNext: 77, p: 140, q: -3, sites: [{ state: 1, faction: 3, tile: 5 }] }), { seasonId: SEASON });
  assert.equal(Number(d.P), 140);
  assert.equal(Number(d.Q), -3);
  assert.equal(Number(d.RESOLVED_NEXT), 77);
  assert.equal(Number(d.SITE_MIRROR[0].STATE), 1);
  assert.throws(() => provinceOfWide(province(), { seasonId: '3' }));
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
