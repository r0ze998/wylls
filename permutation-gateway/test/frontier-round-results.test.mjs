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
const DRY = `${FIX}turns-1536-1547`;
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
 * lastFrom; nEntries, resolvedNext), `captures` become transactions in the Province's history, `bell` moves the Clock,
 * `resolvedAll` sets every legacy Province's resolved_next (the keeper caught up; World 3's real ones are 26–90).
 */
function scripted({ keeps = {}, captures = [], bell = null, resolvedAll = null, dir = DRY } = {}) {
  const base = rpcClient({ replay: dir });
  const sigs = new Map(), txs = new Map();
  captures.forEach((c, i) => {
    const a = A.province(c.p, c.q), sig = `scripted${String(i).padStart(3, '0')}`;
    sigs.set(a, [{ signature: sig, slot: 600_000_000 + c.bell, blockTime: GENESIS_TS + c.bell * 600 + 30, err: null }, ...(sigs.get(a) ?? [])].sort((x, y) => y.slot - x.slot));
    txs.set(sig, capTx(c));
  });
  const patch = (pubkey, b64) => {
    if (resolvedAll !== null) { const b = Buffer.from(b64, 'base64'); if (b.length === 4736) { b.writeUInt32LE(resolvedAll, 72); b64 = b.toString('base64'); } }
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
  return Object.assign(call, { stats: base.stats, source: { kind: 'scripted', dir: 'turns-1536-1547' } });
}

/** The scripted war of the round 1502–1513 (World 3's real starting holders: Cinder (2) holds 5,-3 and 2,3; Dunmar (3) 4,-1). */
const WAR = {
  bell: 1520,
  resolvedAll: 1530,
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

test('the real World 3 dry run (turns 1536–1547) replays offline: 14 contestable castles, no capture, every castle province UNRESOLVED → provisional, NO winner named', async () => {
  const read = await readRound({ call: rpcClient({ replay: DRY }), start: 1536, end: 1547 });
  assert.equal(read.season.genesisTs, GENESIS_TS);
  assert.equal(read.season.bellSecs, 600);
  assert.equal(read.bell, 1548);
  assert.equal(read.keeps.filter(k => k.kind === 'legacy').length, 44);
  assert.equal(read.keeps.filter(k => k.kind === 'wide').length, 0, 'no wide land opened in World 3');
  assert.deepEqual(read.members, [{ wallet: RESIDENT, nation: 0, joinBell: 1 }]);
  assert.deepEqual(read.history, {}, 'no keep was ever taken (gen 0): no history read');
  const res = judgeRound(read);
  assert.equal(res.schema, 'wylls-round-results');
  assert.equal(res.v, 1);
  assert.deepEqual(res.rules, { castles: 'contestable', score: 'gained', eligible: 'with-residents', tieBreak: ['captures', 'earliest', 'shared'], decided: 'r0ze 2026-12-07 00:53/00:55 (Q-RR-1..4 (a))' });
  assert.equal(res.read.status, 'provisional', 'the keeper has not resolved World 3 since 11-28');
  assert.equal(res.read.unresolved.length, 14);
  assert.ok(res.read.unresolved.every(u => u.resolvedThrough < 100 && u.hostsOrContest === false));
  assert.ok(res.notes.some(n => /^UNRESOLVED: 14 of 14 castle province\(s\) not resolved through turn 1547/.test(n)));
  assert.equal(res.castles.length, 14);
  assert.deepEqual(res.nations.map(n => n.castlesHeldAtEnd), [2, 3, 3, 2, 2, 2]);
  assert.deepEqual(res.nations.map(n => n.score), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(res.captures, []);
  // provisional: no winner (r0ze 06:19) — Aster (the only nation with a resident, Q-RR-3) is the provisional leader
  assert.deepEqual([res.result.decided, res.result.provisional, res.result.winners, res.result.provisionalLeaders, res.result.reasonCode], [false, true, [], [0], 'provisional']);
  const en = summaryOf(res, 'en'), ja = summaryOf(res, 'ja');
  assert.match(en, /^Provisional leader: Aster \(2 castles at the end, \+0 in the round, 0 capture\(s\); provisional — not a winner yet\)$/m);
  assert.match(ja, /^暫定首位: アステル（終了時の城 2、ラウンド中 \+0、占領 0 件。暫定のため、まだ勝者ではありません）$/m);
  assert.doesNotMatch(en, /Winner/);
  assert.doesNotMatch(ja, /勝者:/);
  assert.match(en, /^Note \(UNRESOLVED\): 14 castle province\(s\) are not resolved through turn 1547/m);
  assert.match(ja, /^注意（未解決）: 城のある地方 14 か所がターン 1547 まで解決されていません/m);
  // the recorded live answer (evidence/round-results/dryrun-1536-1547/results.json) is reproduced byte for byte
  assert.equal(res.digest, JSON.parse(fs.readFileSync(`${FIX}turns-1536-1547.results.json`, 'utf8')).digest);
});

test('every nation eligible and nothing happened: a 6-way 0-gain tie goes through captures → earliest → shared (provisional: shared provisional leaders); with --tie-break none it is reported', async () => {
  const read = await readRound({ call: rpcClient({ replay: DRY }), start: 1536, end: 1547 });
  const res = judgeRound(read, { eligible: 'all' });
  assert.deepEqual([res.result.decided, res.result.shared, res.result.winners, res.result.provisionalLeaders], [false, true, [], [0, 1, 2, 3, 4, 5]]);
  assert.deepEqual(res.result.tieStep.applied.map(a => [a.step, a.kept.length]), [['captures', 6], ['earliest', 6], ['shared', 6]]);
  assert.match(summaryOf(res, 'en'), /^Provisional leaders \(shared\): Aster, Borealis, Cinder, Dunmar, Ember, Fjordal \(provisional — not a winner yet\)$/m);
  assert.match(summaryOf(res, 'ja'), /^暫定首位（同率）: アステル・ボレアリス・シンダー・ダンマール・エンバー・フィヨルダル（暫定。まだ勝者ではありません）$/m);
  assert.match(summaryOf(res, 'en'), /^Tie between Aster, Borealis, Cinder, Dunmar, Ember, Fjordal decided by: most captures in the round → earliest to reach its final count and hold it → shared win$/m);
  const none = judgeRound(read, { eligible: 'all', tieBreak: [] });
  assert.deepEqual([none.result.decided, none.result.tie, none.result.tied, none.result.winners], [false, true, [0, 1, 2, 3, 4, 5], []]);
  assert.match(summaryOf(none, 'en'), /^Tie: Aster, Borealis, Cinder, Dunmar, Ember, Fjordal \(same score; no winner is named\)$/m);
  assert.match(summaryOf(none, 'ja'), /^引き分け: アステル・ボレアリス/m);
  assert.deepEqual(judgeRound(read, { eligible: 'all', score: 'held', tieBreak: [] }).result.tied, [1, 2], 'held: Borealis and Cinder start with 3');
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
});

test('a scripted war on the real reads (keeper caught up): every capture with turn, from, to and the capturing wallet; holders at start and end; gained score', async () => {
  const res = judgeRound(await readRound({ call: scripted(WAR), start: 1502, end: 1513 }));
  assert.equal(res.read.status, 'final');
  assert.deepEqual(res.read.unresolved, []);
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
  assert.deepEqual(res.nations.map(n => n.score), [1, 0, -1, 0, 0, 0], 'gained = end − start');
  assert.deepEqual(res.nations.map(n => n.capturesInRound), [2, 0, 0, 1, 0, 0]);
  assert.deepEqual(res.nations.map(n => n.castlesLostInRound), [1, 0, 1, 1, 0, 0]);
  assert.deepEqual(res.players, [{ wallet: RESIDENT, nation: 0, joinTurn: 1, joinedByEnd: true, captures: 2, nationCastlesAtEnd: 3 }]);
  assert.deepEqual(res.result.winners, [0]);
  assert.equal(judgeRound(await readRound({ call: scripted(WAR), start: 1502, end: 1513 }), { eligible: 'all' }).result.tie, false, 'Aster +1 is alone at the top: no tie step');
  assert.match(summaryOf(res, 'en'), /^Winner: Aster \(3 castles at the end, \+1 in the round, 2 capture\(s\)\)$/m);
  assert.match(summaryOf(res, 'en'), /turn 1505: Aster \(AFyX…88nq\) took castle \(5,-3\) from Cinder/);
  assert.match(summaryOf(res, 'ja'), /ターン 1505: アステル（AFyX…88nq）がシンダーから城 \(5,-3\) を占領/);
  assert.match(summaryOf(res, 'ja'), /^順位（城の増減＝終了時 − 開始時）: アステル \+1（2→3）$/m);
});

test('each tie step decides on the same war (score held, all eligible: Aster and Borealis tie at 3)', async () => {
  const read = await readRound({ call: scripted(WAR), start: 1502, end: 1513 });
  const held = { eligible: 'all', score: 'held' };
  const def = judgeRound(read, held);
  assert.deepEqual([def.result.decided, def.result.tied, def.result.winners, def.result.tieStep.applied.map(a => a.step)], [true, [0, 1], [0], ['captures']], 'default: most captures → Aster (2 vs 0)');
  assert.match(summaryOf(def, 'en'), /^Tie between Aster, Borealis decided by: most captures in the round$/m);
  assert.match(summaryOf(def, 'ja'), /^同点（アステル・ボレアリス）の決め方: ラウンド中の占領数$/m);
  const n = def.nations;
  assert.deepEqual([n[0].finalCountSinceTurn, n[1].finalCountSinceTurn], [1510, 1502], 'Aster reached 3 for good at 1510; Borealis had 3 from the start');
  assert.deepEqual(judgeRound(read, { ...held, tieBreak: ['earliest'] }).result.winners, [1]);
  const shared = judgeRound(read, { ...held, tieBreak: ['shared'] });
  assert.deepEqual([shared.result.winners, shared.result.shared], [[0, 1], true]);
  assert.match(summaryOf(shared, 'en'), /^Winners \(shared\): Aster, Borealis$/m);
  const none = judgeRound(read, { ...held, tieBreak: [] });
  assert.deepEqual([none.result.tie, none.result.tied, none.result.winners], [true, [0, 1], []]);
});

test('breakTie: captures decides; captures tied → earliest decides; both tied → shared win; unknown step refused', () => {
  const ctx = { nations: [{ captures: 2, finalCountSince: 9 }, { captures: 2, finalCountSince: 5 }, { captures: 1, finalCountSince: 1 }, { captures: 2, finalCountSince: 5 }] };
  const steps = ROUND_RULES_DEFAULTS.tieBreak;
  assert.deepEqual(steps, ['captures', 'earliest', 'shared']);
  assert.deepEqual(breakTie([0, 2], ctx, steps), { winners: [0], tie: false, shared: false, applied: [{ step: 'captures', kept: [0] }] });
  assert.deepEqual(breakTie([0, 1], ctx, steps), { winners: [1], tie: false, shared: false, applied: [{ step: 'captures', kept: [0, 1] }, { step: 'earliest', kept: [1] }] });
  assert.deepEqual(breakTie([1, 3], ctx, steps), { winners: [1, 3], tie: false, shared: true, applied: [{ step: 'captures', kept: [1, 3] }, { step: 'earliest', kept: [1, 3] }, { step: 'shared', kept: [1, 3] }] });
  assert.deepEqual(breakTie([0, 1, 2], ctx, []), { winners: [], tie: true, shared: false, tied: [0, 1, 2], applied: [] });
  assert.deepEqual(breakTie([1, 3], ctx, ['captures', 'earliest']).tied, [1, 3]);
  assert.throws(() => breakTie([0, 1], ctx, ['coin-flip']), /unknown tie step/);
  assert.deepEqual(Object.keys(TIE_STEPS), ['captures', 'earliest', 'shared']);
});

test('a keep the account says was taken in the round with no capture record is a problem: provisional, never final', async () => {
  const read = await readRound({ call: scripted({ ...WAR, keeps: { ...WAR.keeps, '5,-1': { holder: 5, since: 1509, gen: 1, lastFrom: 4 } } }), start: 1502, end: 1513 });
  const res = judgeRound(read);
  assert.equal(res.read.status, 'provisional');
  assert.deepEqual(res.read.unresolved, []);
  assert.match(res.castles.find(x => x.key === 'l:5,-1').problems.join(' '), /no capture record of that bell was found/);
  assert.deepEqual([res.result.decided, res.result.winners, res.result.provisionalLeaders], [false, [], [0]], 'a problem: no winner named');
  assert.match(summaryOf(res, 'en'), /log and account disagree/);
});

test('a castle province not resolved through the end is listed as unresolved (with or without hosts): provisional; before the end: in-progress', async () => {
  const quiet = judgeRound(await readRound({ call: scripted({ ...WAR, keeps: { ...WAR.keeps, '4,0': { resolvedNext: 1511 } } }), start: 1502, end: 1513 }));
  assert.equal(quiet.read.status, 'provisional');
  assert.deepEqual(quiet.read.unresolved, [{ castle: 'l:4,0', resolvedThrough: 1510, hostsOrContest: false }]);
  assert.deepEqual(quiet.castles.find(c => c.key === 'l:4,0').unresolvedTurns, 3);
  const busy = judgeRound(await readRound({ call: scripted({ ...WAR, keeps: { ...WAR.keeps, '4,0': { nEntries: 2, resolvedNext: 1511 } } }), start: 1502, end: 1513 }));
  assert.deepEqual(busy.read.unresolved, [{ castle: 'l:4,0', resolvedThrough: 1510, hostsOrContest: true }]);
  const early = judgeRound(await readRound({ call: scripted({ ...WAR, bell: 1512 }), start: 1502, end: 1513 }));
  assert.equal(early.read.status, 'in-progress');
  assert.deepEqual([early.result.decided, early.result.winners, early.result.provisionalLeaders, early.result.reasonCode], [false, [], [0], 'in-progress'], 'in progress: no winner either');
  assert.match(summaryOf(early, 'en'), /^Provisional leader: Aster \(.*; in progress — not a winner yet\)$/m);
  assert.match(summaryOf(early, 'ja'), /^暫定首位: アステル（.*進行中のため、まだ勝者ではありません）$/m);
  assert.match(summaryOf(early, 'en'), /the round is not over yet/);
  assert.deepEqual(quiet.result.provisionalLeaders, [0]);
  assert.deepEqual(quiet.result.winners, []);
});

test('castle sets: wide-flags counts only wide keeps (none in World 3), all counts heartland keeps too', async () => {
  const read = await readRound({ call: rpcClient({ replay: DRY }), start: 1536, end: 1547 });
  const wide = judgeRound(read, { castles: 'wide-flags' });
  assert.equal(wide.castles.length, 0);
  assert.ok(wide.notes.some(x => /no castle under the 'wide-flags' set/.test(x)));
  assert.equal(judgeRound(read, { castles: 'all' }).castles.length, 44);
  assert.equal(isCastle({ kind: 'legacy', heartland: true }, 'contestable'), false);
  assert.equal(isCastle({ kind: 'wide', heartland: false }, 'wide-flags'), true);
});

test('holderAt is pure', () => {
  const caps = [{ bell: 10, from: 2, to: 0 }, { bell: 20, from: 0, to: 3 }];
  assert.equal(holderAt({ holder: 3 }, caps, 9), 2);
  assert.equal(holderAt({ holder: 3 }, caps, 10), 0);
  assert.equal(holderAt({ holder: 3 }, caps, 19), 0);
  assert.equal(holderAt({ holder: 3 }, caps, 25), 3);
  assert.equal(holderAt({ holder: 255 }, [], 5), null);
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

test('the CLI on a recorded fixture: JSON plus EN and JA summaries, no network; the defaults are r0ze\'s', async () => {
  assert.deepEqual(parseArgs(['--start', '1', '--end', '2']).rules, { castles: 'contestable', score: 'gained', eligible: 'with-residents', tieBreak: ['captures', 'earliest', 'shared'] });
  assert.deepEqual(parseArgs(['--start', '1', '--end', '2', '--tie-break', 'none']).rules.tieBreak, []);
  let out = '', err = '';
  const res = await main(['--start', '1536', '--end', '1547', '--replay', DRY, '--summary', 'both'], { stdout: s => { out += s; }, stderr: s => { err += s; }, fetchImpl: () => { throw new Error('network used'); } });
  assert.equal(res.read.status, 'provisional');
  assert.equal(JSON.parse(out.slice(0, out.indexOf('\n}\n') + 2)).digest, res.digest);
  assert.match(out, /War round results — turns 1536–1547 \(12 turns, 2026-12-07 04:21 JST to 2026-12-07 06:21 JST\) \[PROVISIONAL\]/);
  assert.match(out, /【戦争ラウンド結果】ターン 1536–1547/);
  assert.match(err, /round-results: provisional; 5 RPC reads/);
});

test('verify-pr547 F2/F3/F4: the JA summary has no English reason; the RPC URL may not carry a key; bad flags fail before any read', async () => {
  // F2: no eligible nation (nobody joined by the end) → a Japanese reason in the JA summary
  const read = await readRound({ call: rpcClient({ replay: DRY }), start: 1536, end: 1547 });
  const none = judgeRound({ ...read, members: [] });
  assert.equal(none.result.reasonCode, 'no-eligible');
  assert.match(summaryOf(none, 'ja'), /^勝者なし: 勝てる国がありません（終了までに住民が入った国がない）$/m);
  assert.doesNotMatch(summaryOf(none, 'ja'), /no eligible/);
  assert.match(summaryOf(none, 'en'), /^No winner: no eligible nation/m);
  const stillTied = judgeRound(read, { eligible: 'all', tieBreak: ['captures'] });
  assert.equal(stillTied.result.reasonCode, 'still-tied');
  assert.match(summaryOf(stillTied, 'ja'), /^引き分け: /m);
  // F3: keys in the path or query, any query at all, a host that does not name devnet → refused; the error names the host only
  for (const bad of ['https://solana-devnet.g.alchemy.com/v2/AbCdEfGhIjKlMnOpQrStUv12', 'https://api.devnet.solana.com/?key=x', 'https://api.devnet.solana.com/?cluster=devnet',
    'https://evil.example/devnet', 'https://devnetx.example.com', 'https://api.devnet.solana.com/#frag']) {
    let msg = '';
    try { checkRpcUrl(bad); } catch (e) { msg = e.message; }
    assert.ok(msg, `${bad} must be refused`);
    assert.doesNotMatch(msg, /AbCdEf|key=x|\/v2\//, 'the URL (and a key in it) is never echoed');
  }
  for (const ok of ['https://api.devnet.solana.com', 'https://api.devnet.solana.com/', 'https://rpc.devnet.example.org/rpc']) assert.doesNotThrow(() => checkRpcUrl(ok), ok);
  const out = await main(['--start', '1536', '--end', '1547', '--replay', DRY, '--summary', 'none'], { stdout: () => {}, stderr: () => {} });
  assert.deepEqual(out.read.source, { kind: 'replay', dir: 'turns-1536-1547' });
  const live = rpcClient({ url: 'https://api.devnet.solana.com/', fetchImpl: async () => { throw new Error('no'); } });
  assert.deepEqual(live.source, { kind: 'rpc', url: 'https://api.devnet.solana.com' }, 'only the origin is written into the JSON');
  // F4: rejected by parseArgs, before any RPC call
  for (const [flag, v] of [['--castles', 'flags'], ['--score', 'most'], ['--eligible', 'some'], ['--tie-break', 'captures,coin'], ['--gap-ms', 'abc'], ['--rpc', 'https://api.mainnet-beta.solana.com']])
    assert.throws(() => parseArgs(['--start', '1', '--end', '2', flag, v]), new RegExp(flag === '--rpc' ? 'refused' : flag), `${flag} ${v}`);
});
