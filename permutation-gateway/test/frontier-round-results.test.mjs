// War-round results (src/frontier/round-results.mjs + round-results-read.mjs, scripts/round-results.mjs), key-free and
// offline: the RPC answers are REAL devnet World 3 reads recorded once (test/fixtures/round-results-world3/README.md),
// replayed with no network. Captures are scripted ON TOP of the real reads (World 3 has had none): the keep fields of
// real Province bytes are patched and the resolve transactions carry CONQUEST/KEEP records built as the program logs
// them (frontier-abi v2 log kinds 82/84), the capturing host belonging to World 3's real resident.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { concat, toBase64, u32le, u64le } from '../client/src/bytes.mjs';
import { FrontierAddresses, hostId } from '../client/src/frontier/addresses.mjs';
import { checkRpcUrl, DEVNET_GENESIS, readRound, rpcClient, WORLD3 } from '../src/frontier/round-results-read.mjs';
import { breakTie, holderAt, isCastle, judgeRound, ROUND_RULES_DEFAULTS, summaryOf, TIE_STEPS } from '../src/frontier/round-results.mjs';
import { main, parseArgs } from '../scripts/round-results.mjs';

const FIX = new URL('./fixtures/round-results-world3/', import.meta.url).pathname;
const DRY = `${FIX}turns-1502-1513`;
const HIST = `${FIX}turns-48-59-history`;
const A = new FrontierAddresses({ programId: WORLD3.programId, seasonId: 3n });
/** World 3's one resident (public chain data): Aster (nation 0), village (2,0) site 10 gen 1. */
const RESIDENT = 'AFyXebSzrh1Lbbin2db45veLXwv588APAui4sxHr88nq';
const RESIDENT_HOST = seq => hostId(2, 0, 10, 1, seq);
const GENESIS_TS = 1795663260;

const i32 = v => u32le(v < 0 ? v + 2 ** 32 : v);
const log = body => `Program data: UFMy ${toBase64(body)}`;
/** CONQUEST (82) with a KEEP_TAKEN event (site 0xFE, code 9, faction = to, progress = from). */
const conquest = ({ p, q, bell, to, from, donor, troops = 60 }) => {
  const ev = new Uint8Array(56);
  ev.set([0xfe, 9, to, from], 0);
  return concat([1, 82], u32le(bell), i32(p), i32(q), u32le(bell), [1], ev, new Uint8Array(32), [to, 255, 0], u32le(troops), u64le(donor), [0], new Uint8Array(14), [0]);
};
/** KEEP (84) cause TAKEN: holder, from, troops, consolidated_until, gen. */
const keepRec = ({ p, q, bell, to, from, gen, troops = 60 }) => concat([1, 84], u32le(bell), i32(p), i32(q), [1, to, from], u32le(troops), u32le(bell + 6), u32le(gen));
const capTx = c => ({ slot: 600_000_000 + c.bell, blockTime: GENESIS_TS + c.bell * 600 + 30, meta: { err: null, logMessages: ['Program GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr invoke [1]', log(conquest(c)), log(keepRec(c)), 'Program GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr success'] } });

/**
 * The recorded World 3 reads with a scripted war on top: `keeps` patch Province keep fields (holder, since, gen,
 * lastFrom; nEntries, resolvedNext), `captures` become transactions in the Province's history, `bell` moves the Clock.
 */
function scripted({ keeps = {}, captures = [], bell = null, dir = DRY } = {}) {
  const base = rpcClient({ replay: dir });
  const sigs = new Map(), txs = new Map();
  captures.forEach((c, i) => {
    const a = A.province(c.p, c.q), sig = `scripted${String(i).padStart(3, '0')}`;
    sigs.set(a, [{ signature: sig, slot: 600_000_000 + c.bell, blockTime: GENESIS_TS + c.bell * 600 + 30, err: null }, ...(sigs.get(a) ?? [])].sort((x, y) => y.slot - x.slot));
    txs.set(sig, capTx(c));
  });
  const patch = (pubkey, b64) => {
    const k = Object.entries(keeps).find(([key]) => { const [p, q] = key.split(',').map(Number); return A.province(p, q) === pubkey; });
    if (!k) return b64;
    const b = Buffer.from(b64, 'base64'), f = k[1], K = 4480;
    if (f.holder !== undefined) b[K + 1] = f.holder;
    if (f.since !== undefined) b.writeUInt32LE(f.since, K + 12);
    if (f.gen !== undefined) b.writeUInt32LE(f.gen, K + 24);
    if (f.lastFrom !== undefined) b[K + 28] = f.lastFrom;
    if (f.nEntries !== undefined) b[120] = f.nEntries;
    if (f.resolvedNext !== undefined) b.writeUInt32LE(f.resolvedNext, 72);
    return b.toString('base64');
  };
  const call = async (method, params) => {
    if (method === 'getSignaturesForAddress') return params[1]?.before ? [] : (sigs.get(params[0]) ?? []);
    if (method === 'getTransaction') return txs.get(params[0]) ?? null;
    const r = await base(method, params);
    if (method === 'getProgramAccounts') return r.map(row => ({ ...row, account: { ...row.account, data: [patch(row.pubkey, row.account.data[0]), 'base64'] } }));
    if (method === 'getAccountInfo' && params[0] === 'SysvarC1ock11111111111111111111111111111111' && bell !== null && r?.value) {
      const b = Buffer.from(r.value.data[0], 'base64');
      b.writeBigInt64LE(BigInt(GENESIS_TS + bell * 600 + 5), 32);
      return { ...r, value: { ...r.value, data: [b.toString('base64'), 'base64'] } };
    }
    return r;
  };
  return Object.assign(call, { stats: base.stats, source: { kind: 'scripted', dir: 'turns-1502-1513' } });
}

/** The scripted war of the round 1502–1513 (World 3's real starting holders: Cinder (2) holds 5,-3 and 2,3; Dunmar (3) 4,-1). */
const WAR = {
  bell: 1520,
  keeps: {
    '5,-3': { holder: 0, since: 1506, gen: 1, lastFrom: 2 },            // Aster took it from Cinder at 1505
    '4,-1': { holder: 3, since: 1511, gen: 2, lastFrom: 0 },            // Aster took it at 1507, Dunmar took it back at 1510
    '2,3': { holder: 1, since: 1516, gen: 1, lastFrom: 2 },             // Borealis took it at 1515, after the end
  },
  captures: [
    { p: 5, q: -3, bell: 1505, to: 0, from: 2, gen: 1, donor: RESIDENT_HOST(1) },
    { p: 4, q: -1, bell: 1507, to: 0, from: 3, gen: 1, donor: RESIDENT_HOST(2) },
    { p: 4, q: -1, bell: 1510, to: 3, from: 0, gen: 2, donor: 0n },
    { p: 2, q: 3, bell: 1515, to: 1, from: 2, gen: 1, donor: 0n },
  ],
};

test('the real World 3 dry run (turns 1502–1513) replays offline: 14 contestable castles, no capture, Aster the only nation with a resident', async () => {
  const call = rpcClient({ replay: DRY });
  const read = await readRound({ call, start: 1502, end: 1513 });
  assert.equal(read.season.genesisTs, GENESIS_TS);
  assert.equal(read.season.bellSecs, 600);
  assert.equal(read.bell, 1514);
  assert.equal(read.keeps.filter(k => k.kind === 'legacy').length, 44);
  assert.equal(read.keeps.filter(k => k.kind === 'wide').length, 0, 'no wide land opened in World 3');
  assert.deepEqual(read.members, [{ wallet: RESIDENT, nation: 0, joinBell: 1 }]);
  assert.deepEqual(read.history, {}, 'no keep was ever taken (gen 0): no history read');
  const res = judgeRound(read);
  assert.equal(res.schema, 'wylls-round-results');
  assert.equal(res.v, 1);
  assert.equal(res.read.status, 'final');
  assert.equal(res.castles.length, 14);
  assert.deepEqual(res.nations.map(n => n.castlesHeldAtEnd), [2, 3, 3, 2, 2, 2]);
  assert.deepEqual(res.captures, []);
  assert.deepEqual(res.result.winners, [0]);
  // the recorded live answer (evidence/round-results/dryrun-1502-1513/results.json) is reproduced byte for byte
  assert.equal(res.digest, JSON.parse(fs.readFileSync(`${FIX}turns-1502-1513.results.json`, 'utf8')).digest);
});

test('the same castles with every nation eligible: a 2-way tie (Borealis, Cinder at 3) is REPORTED, no winner named (Q-RR-1)', async () => {
  const res = judgeRound(await readRound({ call: rpcClient({ replay: DRY }), start: 1502, end: 1513 }), { eligible: 'all' });
  assert.equal(res.result.decided, false);
  assert.equal(res.result.tie, true);
  assert.deepEqual(res.result.tied, [1, 2]);
  assert.deepEqual(res.result.winners, []);
  assert.match(res.result.reason, /Q-RR-1/);
  assert.match(summaryOf(res, 'en'), /^Tie: Borealis, Cinder \(same score; the tie rule is not decided, so no winner is named\)$/m);
  assert.match(summaryOf(res, 'ja'), /^引き分け: ボレアリス・シンダー/m);
  assert.doesNotMatch(summaryOf(res, 'en'), /Winner/);
});

test('the real CONQUEST records of World 3 turns 48–59 are read (14 histories, complete) and agree with the accounts: 0 captures, no problem', async () => {
  const read = await readRound({ call: rpcClient({ replay: HIST }), start: 48, end: 59, scanAll: true });
  const h = Object.values(read.history);
  assert.equal(h.length, 14);
  assert.ok(h.every(x => x.source === 'conquest-log' && x.complete));
  assert.ok(h.reduce((s, x) => s + x.scanned, 0) >= 20, 'real resolve transactions were read');
  const res = judgeRound(read);
  assert.equal(res.captures.length, 0);
  assert.ok(res.castles.every(c => !c.problems && c.evidence === 'conquest-log'));
  assert.equal(res.read.status, 'final');
});

test('a scripted war on the real reads: every capture in the round with turn, from, to and the capturing wallet; holders at start and end', async () => {
  const read = await readRound({ call: scripted(WAR), start: 1502, end: 1513 });
  const res = judgeRound(read);
  assert.equal(res.read.status, 'final');
  assert.deepEqual(res.captures.map(c => [c.turn, `${c.p},${c.q}`, c.from, c.to, c.captor?.wallet ?? null]), [
    [1505, '5,-3', 2, 0, RESIDENT],
    [1507, '4,-1', 3, 0, RESIDENT],
    [1510, '4,-1', 0, 3, null],
  ], 'the capture at 1515 is after the end: not listed');
  const c = Object.fromEntries(res.castles.map(x => [x.key, x]));
  assert.deepEqual([c['l:5,-3'].holderAtStart, c['l:5,-3'].holderAtEnd], [2, 0]);
  assert.deepEqual([c['l:4,-1'].holderAtStart, c['l:4,-1'].holderAtEnd, c['l:4,-1'].capturesInRound], [3, 3, 2]);
  assert.deepEqual([c['l:2,3'].holderAtStart, c['l:2,3'].holderAtEnd, c['l:2,3'].holderNow], [2, 2, 1], 'taken after the end: Cinder held it at the end');
  assert.deepEqual(res.nations.map(n => n.castlesHeldAtEnd), [3, 3, 2, 2, 2, 2]);
  assert.deepEqual(res.nations.map(n => n.capturesInRound), [2, 0, 0, 1, 0, 0]);
  assert.deepEqual(res.nations.map(n => n.castlesLostInRound), [1, 0, 1, 1, 0, 0]);
  assert.deepEqual(res.players, [{ wallet: RESIDENT, nation: 0, joinTurn: 1, joinedByEnd: true, captures: 2, nationCastlesAtEnd: 3 }]);
  assert.deepEqual(res.result.winners, [0], 'only Aster has a resident (with-residents)');
  assert.match(summaryOf(res, 'en'), /turn 1505: Aster \(AFyX…88nq\) took castle \(5,-3\) from Cinder/);
  assert.match(summaryOf(res, 'ja'), /ターン 1505: アステル（AFyX…88nq）がシンダーから城 \(5,-3\) を占領/);
});

test('the tie step is pluggable: none → tie; captures → Aster; earliest → Borealis; shared → both', async () => {
  const read = await readRound({ call: scripted(WAR), start: 1502, end: 1513 });
  const none = judgeRound(read, { eligible: 'all' });
  assert.deepEqual([none.result.tie, none.result.tied, none.result.winners], [true, [0, 1], []]);
  const byCaptures = judgeRound(read, { eligible: 'all', tieBreak: ['captures'] });
  assert.deepEqual([byCaptures.result.decided, byCaptures.result.winners], [true, [0]]);
  const n = byCaptures.nations;
  assert.deepEqual([n[0].finalCountSinceTurn, n[1].finalCountSinceTurn], [1510, 1502], 'Aster reached 3 for good at 1510; Borealis had 3 from the start');
  assert.deepEqual(judgeRound(read, { eligible: 'all', tieBreak: ['earliest'] }).result.winners, [1]);
  const shared = judgeRound(read, { eligible: 'all', tieBreak: ['shared'] });
  assert.deepEqual([shared.result.winners, shared.result.shared], [[0, 1], true]);
  assert.match(summaryOf(shared, 'en'), /^Winners \(shared\): Aster, Borealis$/m);
  // score 'gained': Aster +1, everyone else ≤ 0
  assert.deepEqual(judgeRound(read, { eligible: 'all', score: 'gained' }).nations.map(x => x.score), [1, 0, -1, 0, 0, 0]);
});

test('a keep the account says was taken in the round with no capture record is a problem: the result is provisional, never final', async () => {
  const read = await readRound({ call: scripted({ ...WAR, keeps: { ...WAR.keeps, '5,-1': { holder: 5, since: 1509, gen: 1, lastFrom: 4 } } }), start: 1502, end: 1513 });
  const res = judgeRound(read);
  assert.equal(res.read.status, 'provisional');
  const c = res.castles.find(x => x.key === 'l:5,-1');
  assert.match(c.problems.join(' '), /no capture record of that bell was found/);
});

test('a castle province not resolved through the end with hosts on it is pending: provisional; before the end: in-progress', async () => {
  const pend = judgeRound(await readRound({ call: scripted({ ...WAR, keeps: { ...WAR.keeps, '4,0': { nEntries: 2, resolvedNext: 1511 } } }), start: 1502, end: 1513 }));
  assert.equal(pend.read.status, 'provisional');
  assert.deepEqual(pend.castles.filter(c => c.pending).map(c => c.key), ['l:4,0']);
  const early = judgeRound(await readRound({ call: scripted({ ...WAR, bell: 1512 }), start: 1502, end: 1513 }));
  assert.equal(early.read.status, 'in-progress');
  assert.match(summaryOf(early, 'en'), /the round is not over yet/);
});

test('castle sets: wide-flags counts only wide keeps (none in World 3: no eligible score above 0), all counts heartland keeps too', async () => {
  const read = await readRound({ call: rpcClient({ replay: DRY }), start: 1502, end: 1513 });
  const wide = judgeRound(read, { castles: 'wide-flags' });
  assert.equal(wide.castles.length, 0);
  assert.ok(wide.notes.some(x => /no castle under the 'wide-flags' set/.test(x)));
  assert.equal(judgeRound(read, { castles: 'all' }).castles.length, 44);
  assert.equal(isCastle({ kind: 'legacy', heartland: true }, 'contestable'), false);
  assert.equal(isCastle({ kind: 'wide', heartland: false }, 'wide-flags'), true);
});

test('holderAt and breakTie are pure', () => {
  const caps = [{ bell: 10, from: 2, to: 0 }, { bell: 20, from: 0, to: 3 }];
  assert.equal(holderAt({ holder: 3 }, caps, 9), 2);
  assert.equal(holderAt({ holder: 3 }, caps, 10), 0);
  assert.equal(holderAt({ holder: 3 }, caps, 19), 0);
  assert.equal(holderAt({ holder: 3 }, caps, 25), 3);
  assert.equal(holderAt({ holder: 255 }, [], 5), null);
  const ctx = { nations: [{ captures: 2, finalCountSince: 9 }, { captures: 2, finalCountSince: 5 }, { captures: 1, finalCountSince: 1 }] };
  assert.deepEqual(breakTie([0, 1, 2], ctx, []), { winners: [], tie: true, shared: false, tied: [0, 1, 2], applied: [] });
  assert.deepEqual(breakTie([0, 1, 2], ctx, ['captures']).tied, [0, 1]);
  assert.deepEqual(breakTie([0, 1, 2], ctx, ['captures', 'earliest']).winners, [1]);
  assert.throws(() => breakTie([0, 1], ctx, ['coin-flip']), /unknown tie step/);
  assert.deepEqual(Object.keys(TIE_STEPS), ['captures', 'earliest', 'shared']);
  assert.deepEqual(ROUND_RULES_DEFAULTS.tieBreak, [], 'the default decides no tie (Q-RR-1)');
});

test('read only: devnet https only, no credentials, read methods only, the genesis hash checked before any read', async () => {
  for (const bad of ['https://api.mainnet-beta.solana.com', 'https://api.testnet.solana.com', 'http://api.devnet.solana.com', 'https://example.com/rpc', 'https://devnet.helius-rpc.com/?api-key=x', 'https://u:p@api.devnet.solana.com'])
    assert.throws(() => checkRpcUrl(bad), /refused|https only|devnet|credentials/, bad);
  assert.doesNotThrow(() => checkRpcUrl('https://api.devnet.solana.com'));
  const asked = [];
  const fake = genesis => async (url, init) => { const b = JSON.parse(init.body); asked.push(b.method); return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: b.method === 'getGenesisHash' ? genesis : { value: null } }), { status: 200 }); };
  const call = rpcClient({ url: 'https://api.devnet.solana.com', fetchImpl: fake(DEVNET_GENESIS), gapMs: 0 });
  for (const m of ['sendTransaction', 'simulateTransaction', 'requestAirdrop', 'sendRawTransaction'])
    await assert.rejects(call(m, []), /not a read method/);
  assert.deepEqual(asked, [], 'a refused method never reaches the network');
  await call('getAccountInfo', ['x', {}]);
  assert.deepEqual(asked, ['getGenesisHash', 'getAccountInfo']);
  const other = rpcClient({ url: 'https://api.devnet.solana.com', fetchImpl: fake('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'), gapMs: 0 });
  await assert.rejects(other('getAccountInfo', ['x', {}]), /not devnet's/);
  for (const a of ['--final', '--keypair', '--send', '--mainnet']) assert.throws(() => parseArgs(['--start', '1', '--end', '2', a, 'x']), /refused/);
  assert.throws(() => parseArgs(['--start', '5', '--end', '4']), /--end must be/);
});

test('the CLI on a recorded fixture: JSON plus EN and JA summaries, no network', async () => {
  let out = '', err = '';
  const res = await main(['--start', '1502', '--end', '1513', '--replay', DRY, '--summary', 'both'], { stdout: s => { out += s; }, stderr: s => { err += s; }, fetchImpl: () => { throw new Error('network used'); } });
  assert.equal(res.read.status, 'final');
  assert.equal(JSON.parse(out.slice(0, out.indexOf('\n}\n') + 2)).digest, res.digest);
  assert.match(out, /War round results — turns 1502–1513 \(12 turns, 2026-12-06 22:41 JST to 2026-12-07 00:41 JST\) \[FINAL\]/);
  assert.match(out, /【戦争ラウンド結果】ターン 1502–1513/);
  assert.match(err, /round-results: final; 5 RPC reads/);
});
