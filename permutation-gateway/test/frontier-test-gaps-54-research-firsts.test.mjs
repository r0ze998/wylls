// test-gaps-54: the breaks of #520 (fix-b3-firsts — a world first is settled only after its bell has closed, so every
// same-bell tie nation is in it) that left every key-free suite green. The judge (src/frontier/local-play-world-goals.mjs
// + world-research.mjs) runs here over a fake RPC: Season, Clock, Province, Citizen and research accounts in the game's
// own byte layouts, and the PSR1 pledge receipts as `Program data:` log lines. No chain, no key, no port, seeded.
//
//   1. the clock is read BEFORE the research reading (a clock read after it would close a bell the reading is older than);
//   2. the tie's settle: each tie nation's receipts come from that nation's own record, points per citizen up to the
//      first's bell, the simulated prize split per nation (operator / external AI, too-recent members, the returned part),
//      the attested facts and their hash;
//   3. several firsts closing in one reading settle in bell order (then the lower tech), each vault less what the
//      earlier ones paid; a settled entry is never rewritten by a later reading;
//   4. the settled firsts are kept in the world's file: a restart does not settle again, another world's file is not adopted;
//   5. researchStep: a bell that is not a whole number settles nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { encode as base58, decode as unbase58 } from '../client/src/base58.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount } from '../client/src/frontier/codec.mjs';
import * as W from '../src/frontier/local-play-world-goals.mjs';
import * as J from '../src/frontier/world-research.mjs';
import { nationResearchAddress, researchWorldAddress, decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

const SEED = new Uint8Array(32).fill(7);
const wallet = n => base58(new Uint8Array(32).fill(n));
const keep = (p, q, holder) => ({ p, q, ring: (Math.abs(p) + Math.abs(q) + Math.abs(p + q)) / 2, holder, since: 0, heartland: false, troops: 100, tile: 1, contender: 255 });
const KEEPS = [keep(1, 0, 0), keep(2, 0, 0), keep(0, 1, 1), keep(0, 2, 1), keep(-1, 0, 2), keep(-2, 0, 2)];
const person = (n, nation, joinBell = 0) => ({ wallet: wallet(n), n, nation, joinBell });
const sha256 = s => createHash('sha256').update(s).digest('hex');

/**
 * A fake chain. `firsts`: {tech: {bell, nations: [..]}} (the world record and the nations' own records agree).
 * `pledges`: [{nation, by (citizen fill byte), tech, amount, bell}] — one transaction each on the pledging nation's record.
 * `clockAfterReading`: the bell the Clock shows once the research records were read (default: unchanged).
 */
function fakeChain({ bell, clockAfterReading = bell, firsts = {}, era = 1, citizens = [], pledges = [], seasonId = 11n, programFill = 0x45 }) {
  const programId = base58(new Uint8Array(32).fill(programFill));
  const A = new FrontierAddresses({ programId, seasonId });
  const accounts = new Map();
  const b64 = b => [Buffer.from(b).toString('base64'), 'base64'];
  accounts.set(A.season, encodeAccount('Season', { SEASON_ID: seasonId, LAYOUT_VERSION: 2, GENESIS_TS: 1_000_000n, BELL_SECS: 600, GENESIS_SEED: SEED, GENESIS_ROUND: 30943232n }, { profile: 2 }));
  const clockAt = b => { const c = Buffer.alloc(40); c.writeBigInt64LE(BigInt(1_000_000 + b * 600 + 5), 32); return c; };
  const fr = Buffer.alloc(80); fr.writeUInt16LE(5, 64); accounts.set(A.frontier, fr);
  for (const x of KEEPS) accounts.set(A.province(x.p, x.q), encodeAccount('Province', { SEASON_ID: seasonId, LAYOUT_VERSION: 2, P: x.p, Q: x.q, RING: x.ring, KEEP: [{ TILE: x.tile, HOLDER: x.holder, SINCE_BELL: x.since, FLAGS: 0, CONTENDER: x.contender, TROOPS: x.troops, REQUIRED: 72 }] }, { profile: 2 }));
  const mask = ns => ns.reduce((m, n) => m | (1 << n), 0);
  const worldAt = researchWorldAddress(A.season, programId), nationAt = f => nationResearchAddress(A.season, programId, f);
  accounts.set(worldAt, worldBytes({ era, first: Object.fromEntries(Object.entries(firsts).map(([t, f]) => [t, f.bell])), firstNations: Object.fromEntries(Object.entries(firsts).map(([t, f]) => [t, mask(f.nations)])), known: Object.fromEntries(Object.entries(firsts).map(([t, f]) => [t, mask(f.nations)])) }));
  for (let f = 0; f < 6; f++) accounts.set(nationAt(f), nationBytes(f, { learned: Object.fromEntries(Object.entries(firsts).filter(([, x]) => x.nations.includes(f)).map(([t, x]) => [t, x.bell])) }));
  const cits = citizens.map(c => ({ pubkey: A.citizen(c.wallet), account: { data: b64(encodeAccount('Citizen', { SEASON_ID: seasonId, LAYOUT_VERSION: 2, WALLET: Array.from(Buffer.from(new Uint8Array(32).fill(c.n))), FACTION: c.nation, JOIN_BELL: c.joinBell }, { profile: 2 })) } }));
  // the PSR1 receipt of a pledge (flocalplay-research.mjs decodeResearchReceipt: 'PSR1' ‖ 57 bytes)
  const txs = new Map(), sigsOf = new Map();
  pledges.forEach((p, i) => {
    const body = new Uint8Array(57), dv = new DataView(body.buffer);
    body[0] = 1; body[1] = p.tech; body[2] = p.nation; dv.setUint32(4, p.bell, true);
    body.set(unbase58(A.citizen(wallet(p.by))), 8); dv.setUint32(40, p.amount, true);
    const sig = `sig-${i}`;
    txs.set(sig, { slot: 100 + i, meta: { err: null, logMessages: ['Program log: pledge', `Program data: ${Buffer.from('PSR1').toString('base64')} ${Buffer.from(body).toString('base64')}`] } });
    const at = nationAt(p.nation);
    sigsOf.set(at, [...(sigsOf.get(at) ?? []), { signature: sig, err: null }]);
  });
  const calls = [];
  let readingDone = false;
  const call = async (method, params) => {
    calls.push([method, method === 'getMultipleAccounts' ? params[0][0] : params[0]]);
    if (method === 'getAccountInfo') {
      if (params[0] === W.CLOCK_SYSVAR) return { value: { data: b64(clockAt(readingDone ? clockAfterReading : bell)) } };
      const d = accounts.get(params[0]); return { value: d ? { data: b64(d) } : null };
    }
    if (method === 'getMultipleAccounts') { if (params[0][0] === worldAt) readingDone = true; return { value: params[0].map(a => (accounts.get(a) ? { data: b64(accounts.get(a)) } : null)) }; }
    if (method === 'getProgramAccounts') return cits;
    if (method === 'getSignaturesForAddress') return [...(sigsOf.get(params[0]) ?? [])].reverse(); // newest first, as the RPC answers
    if (method === 'getTransaction') return txs.get(params[0]) ?? null;
    throw new Error(`unexpected ${method}`);
  };
  return { programId, A, call, calls, worldAt, nationAt };
}

async function judge(t, first, { files = {} } = {}) {
  const dir = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-tg54-')));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(files)) await fsp.writeFile(path.join(dir, name), JSON.stringify(body));
  const box = { chain: first };
  const meta = { program: first.programId, season_id: 11, rpc_url: 'http://127.0.0.1:41999' };
  const deps = { noTimer: true, call: (...a) => box.chain.call(...a), fetch: async () => ({ ok: false }) };
  const open = () => W.openWorldGoals({ dir, meta, heraldPort: 41649, rules: W.goalRulesOf({ hold: '20', need: '2', member: '0' }), deps });
  const g = await open();
  t.after(() => g.stop());
  return { dir, box, g, open, meta };
}
const history = g => g.answer().research.history;

// ---------------------------------------------------------------- 1. the clock is read before the research reading
test('the clock bell is the one read BEFORE the research reading: a bell that turns during the reading is not closed by it', async t => {
  const people = [1, 2, 4, 5].map(n => person(20 + n, n));
  // Clock: bell 158. The reading (two tie nations so far). Only then the clock turns to 159: a learn stamped 158 can
  // have landed between the reading and that later clock, so this reading cannot settle the first.
  const { box, g } = await judge(t, fakeChain({ bell: 158, clockAfterReading: 159, firsts: { 0: { bell: 158, nations: [1, 4] } }, citizens: people }));
  await g.tick();
  assert.deepEqual(g.answer().research.firsts.map(f => [f.tech, f.bell, f.nations]), [[0, 158, [1, 4]]]);
  assert.deepEqual(history(g), [], 'the reading may be older than the end of bell 158: nothing is settled');
  assert.equal(g.answer().bell, 158, 'the judged bell is the clock read first');
  const calls = box.chain.calls;
  const clock = calls.findIndex(c => c[0] === 'getAccountInfo' && c[1] === W.CLOCK_SYSVAR), reading = calls.findIndex(c => c[0] === 'getMultipleAccounts' && c[1] === box.chain.worldAt);
  assert.ok(clock >= 0 && reading > clock, 'Clock first, then the research records');
  assert.equal(calls.filter(c => c[1] === W.CLOCK_SYSVAR).length, 1, 'one clock read per judging');
  // the next judging: the clock is 159 from the start, and the reading holds the whole tie
  box.chain = fakeChain({ bell: 159, firsts: { 0: { bell: 158, nations: [1, 2, 4, 5] } }, citizens: people });
  await g.tick();
  assert.deepEqual(history(g).map(h => [h.tech, h.bell, h.nations]), [[0, 158, [1, 2, 4, 5]]]);
});

// ---------------------------------------------------------------- 2. the settle of a tie
test('a three-nation tie: receipts from each tie nation\'s own record, points up to the first\'s bell, the prize split per nation', async t => {
  // nation 1: w21 (200 + 109 science → 30 points), w22 (95 → 9 points; its 500 at bell 159 is after the first), w27 joined too late
  // nation 4: w24 (300 → 30), w28 (no pledge, a member just long enough), w26 an operator AI (100 → 10 points, no money)
  // nation 5: w25 only, an external AI — nobody to pay, the nation's part goes back
  // nation 2: w23, not in the tie (counts as a person for the vault only)
  const M = J.RESEARCH_DEFAULTS.memberBells;
  assert.equal(M, 144);
  const people = [person(21, 1), person(22, 1), person(27, 1, 158 - M + 1), person(24, 4), person(28, 4, 158 - M), person(26, 4), person(25, 5), person(23, 2)];
  const pledges = [
    { nation: 1, by: 21, tech: 0, amount: 200, bell: 150 }, { nation: 1, by: 22, tech: 0, amount: 95, bell: 157 }, { nation: 1, by: 21, tech: 0, amount: 109, bell: 158 },
    { nation: 1, by: 22, tech: 0, amount: 500, bell: 159 }, { nation: 1, by: 21, tech: 1, amount: 400, bell: 150 },
    { nation: 4, by: 24, tech: 0, amount: 300, bell: 158 }, { nation: 4, by: 26, tech: 0, amount: 100, bell: 158 },
    { nation: 5, by: 25, tech: 0, amount: 50, bell: 158 },
    { nation: 2, by: 23, tech: 0, amount: 290, bell: 158 }, // a nation that did not reach it: its record is not even read
  ];
  const chain = fakeChain({ bell: 159, firsts: { 0: { bell: 158, nations: [1, 4, 5] } }, citizens: people, pledges });
  const { g } = await judge(t, chain, { files: { 'operators.json': { wallets: [wallet(26)] }, 'externals.json': { wallets: [wallet(25)] } } });
  await g.tick();
  const [h, ...rest] = history(g);
  assert.equal(rest.length, 0);
  assert.deepEqual([h.kind, h.goal, h.tech, h.era, h.bell, h.nations], ['science', 'agriculture', 0, 1, 158, [1, 4, 5]]);
  // the receipts were asked of the three tie nations' records, and of no other
  assert.deepEqual(chain.calls.filter(c => c[0] === 'getSignaturesForAddress').map(c => c[1]), [1, 4, 5].map(chain.nationAt));
  // the ledger: science summed per citizen up to bell 158, ÷ 10 rounded down; the operator AI earns points
  const ledger = Object.fromEntries(h.ledger.map(l => [l.wallet, [l.nation, l.science, l.points, l.operator]]));
  assert.deepEqual(ledger, { [wallet(21)]: [1, 309, 30, false], [wallet(22)]: [1, 95, 9, false], [wallet(24)]: [4, 300, 30, false], [wallet(26)]: [4, 100, 10, true], [wallet(25)]: [5, 50, 5, false] });
  assert.deepEqual(h.ledger.find(l => l.wallet === wallet(21)).lines, [{ kind: 'pledge', tech: 0, amount: 200, bell: 150 }, { kind: 'pledge', tech: 0, amount: 109, bell: 158 }], 'oldest first');
  // the simulated vault: 6 persons (not the operator, not the external AI) × 25 × 80 % × 20 % = 24; era 1 pays 5 % = 1.2; three nations, 0.4 each
  const P = h.prize;
  assert.deepEqual([P.simulated, P.people, P.payoutBps, P.vaultBefore, P.payout, P.nationPart], [true, 6, 500, '24000000', '1200000', '400000']);
  const rows = Object.fromEntries(P.rows.map(r => [r.wallet, [r.nation, r.kind, r.points, r.eligible, r.why, r.mode, r.amount]]));
  assert.deepEqual(rows, {
    [wallet(21)]: [1, 'person', 30, true, null, 'points', '307692'], // floor(400000 × 30 / 39)
    [wallet(22)]: [1, 'person', 9, true, null, 'points', '92307'],
    [wallet(27)]: [1, 'person', 0, false, 'member-too-recent', 'points', '0'], // a member for 143 bells at bell 158
    [wallet(24)]: [4, 'person', 30, true, null, 'points', '400000'],
    [wallet(28)]: [4, 'person', 0, true, null, 'points', '0'], // a member for exactly 144 bells: eligible, no points
    [wallet(26)]: [4, 'operator-ai', 10, false, 'operator-ai', 'points', '0'],
    [wallet(25)]: [5, 'external-ai', 5, false, 'external-ai-legal-review', 'none', '0'],
  });
  assert.equal(P.rows.find(r => r.wallet === wallet(21)).amountText, '0.307692');
  assert.deepEqual([P.paid, P.returned, P.vaultAfter], ['799999', '400001', '23200001'], 'what nobody was paid stays in the vault');
  // the attested facts: every tie nation, the first\'s bell; the hash covers them
  assert.deepEqual(h.attest, { kind: 'science', goalId: 0, nations: [1, 4, 5], bell: 158,
    evidenceHash: sha256(JSON.stringify({ kind: 'science', ruleset: 'research-v1', tech: 0, era: 1, bell: 158, nations: [1, 4, 5] })) });
});

// ---------------------------------------------------------------- 3. several firsts, order, the vault's chain
test('firsts closing together settle in bell order, then the lower tech, each vault less what the earlier paid; a settled entry is never rewritten', async t => {
  const people = [person(30, 0), person(31, 1), person(32, 2)];
  // tech 1 at 340 (nation 2), techs 2 and 3 at 345 (nations 0, 1), tech 0 at 350 (nation 1); tech 4 (era 2) at 360 by nation 2
  const firsts = { 0: { bell: 350, nations: [1] }, 1: { bell: 340, nations: [2] }, 2: { bell: 345, nations: [0] }, 3: { bell: 345, nations: [1] }, 4: { bell: 360, nations: [2] } };
  const { box, g } = await judge(t, fakeChain({ bell: 360, era: 2, firsts, citizens: people }));
  await g.tick();
  let hist = history(g);
  assert.deepEqual(hist.map(h => [h.tech, h.bell]), [[1, 340], [2, 345], [3, 345], [0, 350]], 'bell 360 is open: tech 4 waits; the others in bell order, a same bell by tech');
  // 3 persons: 12 test USDC in the science vault; each era-1 first pays 5 % of what is left (one eligible member: all of it)
  let vault = 12_000_000n;
  for (const h of hist) {
    assert.equal(h.prize.vaultBefore, String(vault), `tech ${h.tech}: the vault less what the earlier firsts paid`);
    assert.equal(h.prize.payoutBps, 500);
    assert.equal(h.prize.paid, String(vault * 500n / 10_000n));
    assert.equal(h.prize.vaultAfter, String(vault - BigInt(h.prize.paid)));
    vault -= BigInt(h.prize.paid);
  }
  assert.deepEqual(hist.map(h => h.prize.paid), ['600000', '570000', '541500', '514425']);
  const before = JSON.stringify(hist);
  // the next bell: tech 4 closes — era 2 pays 10 % of the vault as it is now
  box.chain = fakeChain({ bell: 361, era: 2, firsts, citizens: people });
  await g.tick();
  hist = history(g);
  assert.equal(hist.length, 5);
  assert.equal(JSON.stringify(hist.slice(0, 4)), before, 'the settled entries are byte for byte what they were');
  assert.deepEqual([hist[4].tech, hist[4].era, hist[4].bell, hist[4].prize.payoutBps, hist[4].prize.vaultBefore, hist[4].prize.payout], [4, 2, 360, 1000, String(vault), String(vault / 10n)]);
  assert.equal(hist[4].prize.vaultBefore, '9774075');
  assert.equal(hist[4].attest.evidenceHash, sha256(JSON.stringify({ kind: 'science', ruleset: 'research-v1', tech: 4, era: 2, bell: 360, nations: [2] })), 'the hash names this tech');
  assert.equal(new Set(hist.map(h => h.attest.evidenceHash)).size, 5, 'five firsts, five hashes');
});

// ---------------------------------------------------------------- 4. the kept state
test('the settled firsts are kept in the world\'s file: a restart reads them back and settles nothing again', async t => {
  const people = [person(21, 1), person(24, 4)];
  const mk = bell => fakeChain({ bell, firsts: { 0: { bell: 158, nations: [1, 4] } }, citizens: people, pledges: [{ nation: 1, by: 21, tech: 0, amount: 100, bell: 158 }] });
  const { dir, box, g, open } = await judge(t, mk(159));
  await g.tick();
  const settled = history(g);
  assert.equal(settled.length, 1);
  const kept = JSON.parse(await fsp.readFile(path.join(dir, W.WORLD_GOALS_FILE ?? 'world-goals.json'), 'utf8'));
  assert.deepEqual(kept.research, { history: settled }, 'the file holds the research history');
  assert.deepEqual(kept.world, { program: box.chain.programId, seasonId: '11' });
  g.stop();
  // a new start of the same world, some bells later
  box.chain = mk(170);
  const g2 = await open();
  t.after(() => g2.stop());
  await g2.tick();
  assert.deepEqual(history(g2), settled, 'the same entry, read back');
  assert.deepEqual(box.chain.calls.filter(c => c[0] === 'getSignaturesForAddress'), [], 'nothing was settled again: no receipt was read');
});

test('another world\'s kept file is not adopted: its settled firsts are not this world\'s', async t => {
  const people = [person(21, 1)];
  const chain = fakeChain({ bell: 159, firsts: { 0: { bell: 158, nations: [1] } }, citizens: people });
  const foreign = { kind: 'science', goal: 'agriculture', tech: 0, era: 1, bell: 3, nations: [5], prize: { paid: '777' } };
  for (const world of [{ program: base58(new Uint8Array(32).fill(0x46)), seasonId: '11' }, { program: chain.programId, seasonId: '12' }]) {
    const { g } = await judge(t, chain, { files: { 'world-goals.json': { v: 1, kind: 'world-goals', world, research: { history: [foreign] } } } });
    await g.tick();
    const hist = history(g);
    assert.deepEqual(hist.map(h => [h.tech, h.bell, h.nations]), [[0, 158, [1]]], `the file of ${JSON.stringify(world)} is another world's`);
    assert.equal(hist[0].prize.vaultBefore, '4000000', 'and what that world paid is not taken from this vault');
  }
});

// ---------------------------------------------------------------- 5. researchStep's bell
test('researchStep: only a whole-number clock bell closes anything; the order of the fresh firsts', () => {
  const read = (world, nations) => ({ world: decodeResearchWorld(worldBytes(world)), nations: Array.from({ length: 6 }, (_, f) => decodeNationResearch(nationBytes(f, nations[f] ?? {}))) });
  const r = read({ first: { 0: 9, 1: 4, 2: 6, 3: 6 }, firstNations: { 0: 1, 1: 1, 2: 1, 3: 2 }, known: { 0: 1, 1: 1, 2: 1, 3: 2 } }, { 0: { learned: { 0: 9, 1: 4, 2: 6 } }, 1: { learned: { 3: 6 } } });
  for (const bell of [undefined, null, '10', 10.5, NaN, Infinity, {}, [10], 2 ** 53]) assert.deepEqual(J.researchStep(null, r, { bell }).fresh, [], `bell ${String(bell)}`);
  assert.deepEqual(J.researchStep(null, r, {}).fresh, []);
  assert.deepEqual(J.researchStep(null, r, { bell: 10 }).fresh.map(f => [f.tech, f.bell]), [[1, 4], [2, 6], [3, 6], [0, 9]], 'by bell, then by tech');
  assert.deepEqual(J.researchStep(null, r, { bell: 9 }).fresh.map(f => f.tech), [1, 2, 3], 'bell 9 is open');
  assert.deepEqual(J.researchStep(null, r, { bell: 5 }).fresh.map(f => f.tech), [1]);
  assert.deepEqual(J.researchStep(null, r, { bell: 4 }).fresh, []);
  assert.deepEqual(J.researchStep(null, r, { bell: 0 }).fresh, []);
  // the kept state is handed back as it is; a settled tech is never fresh again, whatever the bell
  const st = { history: [{ tech: 2 }] };
  const s = J.researchStep(st, r, { bell: 10 });
  assert.equal(s.state, st);
  assert.deepEqual(s.fresh.map(f => f.tech), [1, 3, 0]);
});
