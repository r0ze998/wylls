// world4-research-driver (owner r0ze 2026-12-18 01:00 item 5, Q-W4BLD-1 (b): world 4 plays research from the start):
// world goal ②'s two player acts — ResearchPledge (0xDA op 8) and ResearchApply (0xDC op 16) — on the devnet play path,
// and the research card's read. The page's lane (flocalplay-act.mjs, flocalplay-research.mjs) joined, in this process,
// to the gateway's devnet flow (devnet-play-act.mjs): what the page builds and its wallet signs is what the gateway
// rebuilds for the ONE signer, reads the village of (the first home at its Holding address, a wide village at its
// canonical with-seed address — local-play-act.mjs localActHoldingAt) in the same call as the Citizen, and forwards once.
// The research context (`frontier-devnet-play-research-context-v1`): ONE getMultipleAccounts of [Season, Clock, research
// world, six nations] → the bell and world-research.mjs viewOf, shared for 15 s; the page's fdevnet-research.mjs keeps
// the last good answer and merges it into the goals answer the research card reads.
// A KEY-USING test (scripts/ci/node-key-tests.txt): the wallet is the game's own memory-only test wallet, made here and
// never printed or stored. The RPC is a stand-in: no process, no chain, no network, no devnet.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { submitLocalAct, localActIntentOf, localActMessage as pageMessage, devnetLane, DEVNET_ACT_OPTIONAL,
  DEVNET_ACT_CONTEXT_PATH, DEVNET_ACT_SUBMIT_PATH, DEVNET_ACT_STATUS_PATH } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { readDevnetPlay, devnetIdentityOf, devnetResearchOn } from '../../permutation-server/web/frontier/fdevnetplay.mjs';
import * as DR from '../../permutation-server/web/frontier/fdevnet-research.mjs';
import * as R from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { villageResearchCard, goodResearch } from '../../permutation-server/web/frontier/hud/research.mjs';
import { render as renderGoals } from '../../permutation-server/web/frontier/hud/worldgoals.mjs';
import { sortKeyOf, wideHoldingAddress, WIDE_HOLDING_SIZE, TRAILER } from '../../permutation-server/web/frontier/fwide.mjs';
import { worldIdOf } from '../../permutation-server/web/frontier/map/wide.mjs';
import { createEphemeralWallet } from '../../permutation-server/web/frontier/fephemeral-wallet.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { decode, encode } from '../../permutation-server/web/sdk/base58.mjs';
import { fromHex, utf8 } from '../../permutation-server/web/sdk/bytes.mjs';
import { parseTransaction } from '../../permutation-server/web/sdk/solana-tx.mjs';
import { layoutOf, encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { rulesetFor } from '../../permutation-server/web/sdk/frontier/profile.mjs';
import { createDevnetPlayAct, devnetPlayConfigProblems, DEVNET_ACT_COMMANDS, DEVNET_RESEARCH_ACT_COMMANDS, DEVNET_RESEARCH_CONTEXT_SCHEMA, DEVNET_RESEARCH_CACHE_MS, DEVNET_RESEARCH_STALE_MS, CLOCK_SYSVAR } from '../src/frontier/devnet-play-act.mjs';
import { LocalActError } from '../src/frontier/local-play-act.mjs';
import { RouteError } from '../src/routes/errors.mjs';
import { viewOf } from '../src/frontier/world-research.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

const W = await createEphemeralWallet({ cluster: 'localnet', hostname: '127.0.0.1', localPlay: true });   // (a test wallet; only its key signs)
const PROGRAM = encode(new Uint8Array(32).fill(0x62)), SEASON_ID = '4', A = seasonAddresses(PROGRAM, SEASON_ID);
const HASH = rulesetFor(3), BLOCKHASH = encode(new Uint8Array(32).fill(9)), ORIGIN = 'http://127.0.0.1:41617';
const CITIZEN_AT = A.of('Citizen', { wallet: W.address });
const NATION = 2, HOME = { p: 128, q: -60, site: 3 }, WIDE = { p: '130', q: '-60', site: 4 };
const GENESIS = 1_800_000_000, NOW = GENESIS + 600 * 77 + 30;   // bell 77
const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: SEASON_ID, devnetPlay: true, devnetPlayRulesetHash: HASH, devnetPlayResearch: true };
const PIN = { cluster: 'devnet', programId: PROGRAM, seasonId: SEASON_ID, addresses: { season: A.season } };
const LANE = devnetLane(SEASON_ID, { extra: R.RESEARCH_ACTS });
const SIGNER = Object.freeze({ address: W.address, destroyed: false });
const IDENTITY = devnetIdentityOf({ programId: PROGRAM, seasonAddress: A.season }, W.address);
const H = Object.fromEntries(layoutOf('Holding', 2).fields.map(f => [f.name, f.off]));
const HOLDING_AT = A.of('Holding', HOME), WIDE_AT = wideHoldingAddress(A.season, PROGRAM, BigInt(WIDE.p), BigInt(WIDE.q), WIDE.site);
const RW_AT = R.researchWorldAddress(A.season, PROGRAM), RN_AT = Array.from({ length: 6 }, (_, f) => R.nationResearchAddress(A.season, PROGRAM, f));
const SYSVAR = 'Sysvar1111111111111111111111111111111111111';
const OTHER = encode(new Uint8Array(32).fill(5));

function citizenBytes() { const b = new Uint8Array(384), v = new DataView(b.buffer); b.set(Buffer.from('PSF1CITZ'), 0); v.setBigUint64(8, 4n, true); v.setUint16(16, 2, true); b.set(decode(W.address), 64); b.set(decode(CITIZEN_AT).subarray(0, 8), 208); return b; }
function holdingBytes({ owner = CITIZEN_AT } = {}) {
  const b = new Uint8Array(1280), v = new DataView(b.buffer); b.set(Buffer.from('PSF1HOLD'), 0); v.setBigUint64(8, 4n, true);
  v.setInt16(H.P, HOME.p, true); v.setInt16(H.Q, HOME.q, true); b[H.SITE] = HOME.site; b[H.GEN] = 1; b[H.STATE] = 2; b.set(decode(owner), H.OWNER_CITIZEN); b[H.ORDER] = 1; return b;
}
/** A wide holding (the deployed Holding v2 head under the wide magic and trailer; as web-frontier-wide-research-page's). */
function wideBytes({ owner = CITIZEN_AT } = {}) {
  const stores = Array.from({ length: 8 }, () => ({ VALUE: 100_000n, RATE: 1000n, CAP: 2_000_000n, T0: BigInt(GENESIS), FRAC: 0n }));
  const prefix = encodeAccount('Holding', { SEASON_ID: 4n, SITE: WIDE.site, GEN: 1, OWNER_CITIZEN: decode(owner), TIER: 1, STATE: 2, FACTION: NATION, ORDER: 2,
    STORES: stores, PRODUCTION: stores.map(s => s.RATE), UPKEEP: stores.map(() => 0n) }, { profile: 2 });
  const b = new Uint8Array(WIDE_HOLDING_SIZE), dv = new DataView(b.buffer);
  b.set(prefix, 0); b.set(utf8('PSFXWHL1'), 0); dv.setUint16(16, 3, true); dv.setInt16(64, 0, true); dv.setInt16(66, 0, true);
  dv.setUint16(TRAILER.FAMILY_VERSION, 1, true); b[TRAILER.STATUS] = 1; b[TRAILER.SLOT] = 2;
  b.set(fromHex(worldIdOf(A.season, PROGRAM)), TRAILER.WORLD); b.set(sortKeyOf(BigInt(WIDE.p), BigInt(WIDE.q)), TRAILER.SORT_KEY);
  return b;
}
function seasonBytes({ id = 4n, genesis = GENESIS } = {}) { const b = new Uint8Array(2048), v = new DataView(b.buffer); b.set(Buffer.from('PSF1SEAS'), 0); v.setBigUint64(8, id, true); v.setBigInt64(144, BigInt(genesis), true); return b; }
function clockBytes(unix = NOW) { const b = new Uint8Array(40); new DataView(b.buffer).setBigInt64(32, BigInt(unix), true); return b; }
/** World 4 under V2: era 1, NATION pledged 120 to agriculture (tech 0); nation 0 learned masonry first at bell 50. */
function researchRows() {
  const wb = worldBytes({ era: 1, startBell: 10, first: { 1: 50 }, firstNations: { 1: 1 }, known: { 1: 1 } }); wb[18] = 2;
  const ns = Array.from({ length: 6 }, (_, f) => { const b = nationBytes(f, f === 0 ? { learned: { 1: 50 } } : f === NATION ? { pledged: { 0: 120 } } : {}); b[18] = 2; return b; });
  return { world: wb, nations: ns };
}
const row = (bytes, owner = PROGRAM) => (bytes === null ? null : { owner, executable: false, lamports: 1, data: [Buffer.from(bytes).toString('base64'), 'base64'] });

const sign = async wire => {
  const account = (await W.wallet.features['standard:connect'].connect()).accounts[0];
  const [out] = await W.wallet.features['solana:signTransaction'].signTransaction({ account, transaction: wire });
  return out.signedTransaction;
};
function joined({ cfgOver = {}, holding = row(holdingBytes()), wide = row(wideBytes()), season = row(seasonBytes()), clock = row(clockBytes(), SYSVAR), research = researchRows(), rows = null, clockMs = { t: 1_000 } } = {}) {
  const rpc = [], sent = [], asked = [];
  const accounts = new Map([[CITIZEN_AT, row(citizenBytes())], [HOLDING_AT, holding], [WIDE_AT, wide], [A.season, season], [CLOCK_SYSVAR, clock],
    [RW_AT, research?.world ? row(research.world) : null], ...RN_AT.map((a, f) => [a, research?.nations?.[f] ? row(research.nations[f]) : null])]);
  const flow = createDevnetPlayAct({ cfg: { ...cfg, ...cfgOver }, now: () => clockMs.t, rpc: async (method, params) => {
    rpc.push(method);
    if (method === 'getLatestBlockhash') return { result: { context: { slot: 90 }, value: { blockhash: BLOCKHASH, lastValidBlockHeight: 300 } } };
    if (method === 'getMultipleAccounts') {
      asked.push(params[0]);
      return { result: { context: { slot: 91 }, value: (rows ? rows(params[0]) : null) ?? params[0].map(a => accounts.get(a) ?? null) } };
    }
    if (method === 'sendTransaction') { sent.push(params[0]); return { result: encode(Buffer.from(params[0], 'base64').subarray(1, 65)) }; }
    if (method === 'getSignatureStatuses') return { result: { context: { slot: 95 }, value: [{ slot: 93, confirmationStatus: 'confirmed', err: null }] } };
    return { error: { code: -1 } };
  } });
  const posts = [];
  const post = async (origin, path, body) => {
    posts.push([origin, path, body]);
    const step = { [DEVNET_ACT_CONTEXT_PATH]: 'context', [DEVNET_ACT_SUBMIT_PATH]: 'submit', [DEVNET_ACT_STATUS_PATH]: 'status' }[path];
    try { return JSON.parse(JSON.stringify(await flow[step](JSON.parse(JSON.stringify(body))))); }
    // (launch lane 2: "the RPC gave no answer" is a RouteError, so that it can say when to try again; the page gets its code and status as any refusal's)
    catch (e) { if (e instanceof LocalActError || e instanceof RouteError) throw Object.assign(new Error('refused'), { code: e.code, refused: true, status: e.status }); throw e; }
  };
  const deps = (over = {}) => ({ allowed: () => ({ ok: true, relay: ORIGIN }), identity: () => IDENTITY, rulesetHash: () => HASH, signer: () => SIGNER, post, lane: LANE, sign, ...over });
  return { flow, rpc, sent, posts, post, deps, asked, clockMs };
}
const pledge = (village = { holding: HOME }) => ({ name: R.RESEARCH_PLEDGE, v: { ...village, nation: NATION }, fields: { tech: 0, amount: 50 } });
const apply = (village = { holding: HOME }) => ({ name: R.RESEARCH_APPLY, v: { ...village, nation: NATION }, fields: {} });
const ctxBody = (nation = NATION) => ({ schema: DEVNET_RESEARCH_CONTEXT_SCHEMA, nation });

test('the gateway lists both research acts (keeper settles and applies); the page takes them only both together', async () => {
  for (const a of R.RESEARCH_ACTS) { assert.ok(DEVNET_RESEARCH_ACT_COMMANDS.includes(a), a); assert.ok(!DEVNET_ACT_COMMANDS.includes(a), a); assert.ok(DEVNET_ACT_OPTIONAL.includes(a), a); }
  const h = joined(), info = h.flow.info();
  assert.deepEqual(info.research, { commands: ['ResearchPledge', 'ResearchApply'], settle: 'keeper', apply: 'keeper' });
  const dp = await readDevnetPlay({ origin: ORIGIN, pin: PIN, rulesetHash: HASH, post: h.post });
  assert.equal(devnetResearchOn(dp), true);
  assert.ok(R.RESEARCH_ACTS.every(a => dp.lane.names.includes(a)));
  for (const drop of [R.RESEARCH_ACTS, [R.RESEARCH_PLEDGE], [R.RESEARCH_APPLY]]) {
    const old = await readDevnetPlay({ origin: ORIGIN, pin: PIN, rulesetHash: HASH, post: async () => ({ ...info, commands: info.commands.filter(n => !drop.includes(n)) }) });
    assert.ok(old, 'devnet play stays on'); assert.equal(devnetResearchOn(old), false, `without ${drop}`);
    assert.ok(R.RESEARCH_ACTS.every(a => !old.lane.names.includes(a)));
  }
});

test('pledge and apply, from the first home and from a wide village: one wallet signature, rebuilt byte for byte; the gateway reads the Citizen and THAT village in one call; ONE send', async () => {
  for (const [o, at] of [[pledge(), HOLDING_AT], [apply(), HOLDING_AT], [pledge({ wide: WIDE }), WIDE_AT], [apply({ wide: WIDE }), WIDE_AT]]) {
    const h = joined();
    const r = await submitLocalAct(o, h.deps());
    const what = `${o.name} ${o.v.wide ? 'wide' : 'home'}`;
    assert.equal(r.ok, true, `${what}: ${r.code}`); assert.equal(r.feePayer, W.address);
    assert.deepEqual(h.rpc, ['getLatestBlockhash', 'getMultipleAccounts', 'sendTransaction'], what);
    assert.deepEqual(h.asked[0], [CITIZEN_AT, at], `${what}: the Citizen and the village, nothing else`);
    const tx = parseTransaction(Buffer.from(h.sent[0], 'base64'));
    assert.deepEqual(tx.signers, [W.address]);
    const intent = localActIntentOf(o.name, o.v, o.fields, W.address);
    assert.deepEqual([...tx.message], [...pageMessage(intent, IDENTITY, HASH, BLOCKHASH, LANE)]);
    const ix = tx.instructions.find(i => i.programId === PROGRAM);
    assert.deepEqual([...ix.data.slice(0, 4)], o.name === R.RESEARCH_PLEDGE ? [0xda, 0xff, 0x01, 0x08] : [0xdc, 0xff, 0x01, 0x10]);
    const keys = ix.keys.map(k => k.pubkey);
    assert.ok(keys.includes(at) && keys.includes(A.season) && keys.includes(RW_AT) && keys.includes(RN_AT[NATION]), `${what}: the devnet Season's records`);
    assert.ok(!tx.accountKeys.includes(seasonAddresses(PROGRAM, '11').season), 'the devnet Season, never local play\'s 11');
  }
});

test('refused before any send: another\'s village (first home and wide), no village; a gateway without research is not asked at all', async () => {
  for (const [over, o, code] of [[{ holding: row(holdingBytes({ owner: OTHER })) }, pledge(), 'LocalActNotYourVillage'],
    [{ wide: row(wideBytes({ owner: OTHER })) }, pledge({ wide: WIDE }), 'LocalActNotYourVillage'],
    [{ wide: row(wideBytes({ owner: OTHER })) }, apply({ wide: WIDE }), 'LocalActNotYourVillage'],
    [{ holding: null }, apply(), 'LocalActHolding'], [{ wide: null }, pledge({ wide: WIDE }), 'LocalActHolding']]) {
    const h = joined(over);
    const r = await submitLocalAct(o, h.deps());
    assert.equal(r.ok, false, code); assert.equal(r.code, code, JSON.stringify(r)); assert.equal(h.sent.length, 0, `${code}: nothing sent`);
  }
  const h = joined();
  const r = await submitLocalAct(pledge(), h.deps({ lane: devnetLane(SEASON_ID) }));
  assert.equal(r.code, 'LocalActNotAllowed'); assert.equal(h.posts.length, 0);
});

test('the research context: one read of Season, Clock, world and six nations → the bell and the asking nation\'s view; null before research starts', async () => {
  const h = joined();
  const a = await h.flow.context(ctxBody());
  assert.deepEqual(h.asked[0], [A.season, CLOCK_SYSVAR, RW_AT, ...RN_AT]);
  assert.equal(a.schema, DEVNET_RESEARCH_CONTEXT_SCHEMA); assert.equal(a.context_slot, '91'); assert.equal(a.bell, 77);
  const rr = researchRows();
  const want = viewOf(R.decodeResearchWorld(rr.world), rr.nations.map(b => R.decodeNationResearch(b)), NATION, { bell: 77 });
  assert.deepEqual(a.research, JSON.parse(JSON.stringify({ view: want, history: [] })));
  assert.equal(a.research.view.rule, 2); assert.equal(a.research.view.techs[0].mine.pledged, 120);
  assert.equal(goodResearch(a.research), true, 'the page\'s shape check takes it (history [])');
  const spectator = await h.flow.context(ctxBody(null));
  assert.equal(spectator.research.view.techs.some(t => t.mine), false, 'a spectator: no nation\'s totals');
  // research not started (no world record, or lamports sent to its address): null; before genesis the bell is 0
  for (const over of [{ research: null }, { research: { ...researchRows(), world: null } }]) {
    const n = await joined(over).flow.context(ctxBody());
    assert.equal(n.research, null); assert.equal(n.bell, 77);
  }
  const h2 = joined({ research: null }); h2.flow;
  const pre = await joined({ research: null, clock: row(clockBytes(GENESIS - 5), SYSVAR) }).flow.context(ctxBody());
  assert.equal(pre.bell, 0);
  const sys = joined({ rows: keys => keys.map(k => (k === RW_AT ? row(new Uint8Array(0), '11111111111111111111111111111111') : k === A.season ? row(seasonBytes()) : k === CLOCK_SYSVAR ? row(clockBytes(), SYSVAR) : null)) });
  assert.equal((await sys.flow.context(ctxBody())).research, null);
  for (const bad of [{ schema: DEVNET_RESEARCH_CONTEXT_SCHEMA }, ctxBody(6), ctxBody(-1), ctxBody('2'), { ...ctxBody(), wallet: W.address }]) {
    await assert.rejects(h.flow.context(bad), e => e.code === 'LocalActInvalid', JSON.stringify(bad));
  }
});

test('the research context is one RPC read per 15 s for every asker; a failed read is not kept', async () => {
  const h = joined();
  await h.flow.context(ctxBody()); await h.flow.context(ctxBody(0)); await h.flow.context(ctxBody(null));
  await Promise.all([h.flow.context(ctxBody(1)), h.flow.context(ctxBody(3))]);
  assert.equal(h.asked.length, 1, 'one read shared');
  h.clockMs.t += DEVNET_RESEARCH_CACHE_MS - 1; await h.flow.context(ctxBody()); assert.equal(h.asked.length, 1);
  h.clockMs.t += 1; await h.flow.context(ctxBody()); assert.equal(h.asked.length, 2, 'read again after 15 s');
  // a failed read: refused, and the next asker reads again
  let bad = true;
  const f = joined({ rows: keys => (bad ? keys.slice(1) : keys.map(() => null)) });
  await assert.rejects(f.flow.context(ctxBody()), e => e.code === 'LocalActRpcUnavailable');
  bad = false;
  await assert.rejects(f.flow.context(ctxBody()), e => e.code === 'LocalActRpcUnavailable', 'no Season: unusable');
  assert.equal(f.asked.length, 2, 'the failure was not cached');
});

// (p2-w4-console-noise-cleanup, 2026-12-23: World 4's page logged 503s at load with nobody joined — this read, failing
//  whenever the public RPC throttled the gateway. `rows` → null: the harness's own accounts, i.e. a good read.)
test('a research read the RPC refuses is bridged by the LAST GOOD answer for DEVNET_RESEARCH_STALE_MS — never longer, never from nothing, never for an order', async () => {
  assert.equal(DEVNET_RESEARCH_STALE_MS, 120_000, 'two minutes: the page asks once a minute, a turn is ten');
  let down = false;
  const h = joined({ rows: keys => (down ? keys.slice(1) : null) });
  const good = await h.flow.context(ctxBody());
  assert.equal(good.context_slot, '91'); assert.equal(h.asked.length, 1);
  down = true;
  h.clockMs.t += DEVNET_RESEARCH_CACHE_MS;                       // (the shared read is over: the next ask reads, and fails)
  const bridged = await h.flow.context(ctxBody());
  assert.equal(h.asked.length, 2, 'the RPC WAS asked again: nothing is hidden from it');
  assert.deepEqual(bridged, good, 'the last good answer, with the slot and the turn it was read at');
  assert.deepEqual((await h.flow.context(ctxBody(null))).research.view.techs.some(t => t.mine), false, 'per asker, as a fresh read: a spectator gets no nation\'s totals');
  // just inside the window it still stands; at the window the failure is answered as before
  h.clockMs.t = 1_000 + DEVNET_RESEARCH_STALE_MS - 1;
  assert.deepEqual(await h.flow.context(ctxBody()), good);
  h.clockMs.t = 1_000 + DEVNET_RESEARCH_STALE_MS;
  await assert.rejects(h.flow.context(ctxBody()), e => e.code === 'LocalActRpcUnavailable' && e.status === 503, 'too old: the real failure');
  // a good read again is served and becomes the new last good
  down = false;
  assert.equal((await h.flow.context(ctxBody())).context_slot, '91');
  // never from nothing: a gateway that has had no good read answers the failure
  let cold = true;
  const c = joined({ rows: keys => (cold ? keys.slice(1) : null) });
  await assert.rejects(c.flow.context(ctxBody()), e => e.code === 'LocalActRpcUnavailable');
  // never another refusal: a malformed ask is refused though a good answer is held
  await assert.rejects(h.flow.context(ctxBody(6)), e => e.code === 'LocalActInvalid');
  // never an order: with the RPC's account reads down, a pledge is refused before any send, as before
  down = true;
  const r = await submitLocalAct(pledge(), h.deps());
  assert.equal(r.ok, false); assert.equal(r.code, 'LocalActRpcUnavailable'); assert.equal(h.sent.length, 0);
});

test('the gateway\'s info names its optional feeds from its own configuration: no prize pool → feeds.prize false', () => {
  assert.deepEqual(joined().flow.info().feeds, { prize: false });
  assert.deepEqual(joined({ cfgOver: { prizeProgram: PROGRAM } }).flow.info().feeds, { prize: true });
});

test('the research context refuses unusable rows: no Season, another Season id, a Clock not the sysvar\'s, a missing or misplaced nation record', async () => {
  const rr = researchRows();
  const swapped = [...rr.nations]; swapped[1] = rr.nations[2]; swapped[2] = rr.nations[1];
  for (const [name, over] of [['no Season', { season: null }], ['Season of another program', { season: row(seasonBytes(), OTHER) }], ['another Season id', { season: row(seasonBytes({ id: 3n })) }],
    ['no Clock', { clock: null }], ['Clock of another owner', { clock: row(clockBytes(), PROGRAM) }], ['short Clock', { clock: row(new Uint8Array(32), SYSVAR) }],
    ['a nation record absent', { research: { ...rr, nations: rr.nations.map((b, f) => (f === 4 ? null : b)) } }], ['nation records swapped', { research: { ...rr, nations: swapped } }],
    ['a broken world record', { research: { ...rr, world: new Uint8Array(100) } }], ['rows of the wrong length', { rows: keys => keys.slice(2) }]]) {
    await assert.rejects(joined(over).flow.context(ctxBody()), e => e.code === 'LocalActRpcUnavailable', name);
  }
});

test('the page: the research read every minute and after a landed act; the merge into the goals answer; the cards render with it; elsewhere unchanged', async () => {
  const h = joined();
  const dp = await readDevnetPlay({ origin: ORIGIN, pin: PIN, rulesetHash: HASH, post: h.post });
  const goals = { read: 'ok', goals: { ruleset: 'wide-flags-v1', bell: 70, keeps: [] } };
  assert.equal(DR.withDevnetResearch(goals), goals, 'not installed: the answer itself');
  assert.equal(DR.installDevnetResearch({ dp: { ...dp, lane: devnetLane(SEASON_ID) }, post: h.post }), null, 'a lane without research: nothing installed');
  const timers = { q: [], setTimeout(f, ms) { this.q.push({ f, ms }); return this.q.length; }, clearTimeout() {} };
  let me = NATION, changed = 0, ms = 0;
  const run = DR.installDevnetResearch({ dp, nation: () => me, post: h.post, timers, clock: () => ms, changed: () => { changed++; } });
  try {
    await new Promise(r => setImmediate(r));
    assert.equal(changed, 1); assert.deepEqual(h.posts.at(-1).slice(1), [DEVNET_ACT_CONTEXT_PATH, { schema: DR.DEVNET_RESEARCH_CONTEXT_SCHEMA, nation: NATION }]);
    assert.equal(DR.DEVNET_RESEARCH_CONTEXT_SCHEMA, DEVNET_RESEARCH_CONTEXT_SCHEMA);
    assert.equal(timers.q.at(-1).ms, DR.DEVNET_RESEARCH_EVERY_MS);
    const m = DR.withDevnetResearch(goals);
    assert.equal(m.read, 'ok'); assert.equal(m.goals.ruleset, 'wide-flags-v1', 'the judge answer kept'); assert.equal(m.goals.bell, 77);
    assert.equal(m.goals.research.view.techs[0].mine.pledged, 120);
    assert.deepEqual(DR.withDevnetResearch(null).goals.research, m.goals.research, 'no judge answer: research alone');
    // the village card renders on devnet with it
    const FS = { citizen: { faction: NATION }, wallet: { address: W.address }, ui: {}, pin: { cluster: 'devnet' }, mode: 'play' };
    const card = String(villageResearchCard(FS, { ...HOME, faction: NATION }, { science: 40, answer: m }));
    assert.match(card, /data-act="research-arm"/); assert.match(card, /data-amount="40"/);
    assert.equal(String(villageResearchCard(FS, { ...HOME, faction: NATION }, { science: 40, answer: goals })), '', 'without the merge: no card (the devnet judge has no research)');
    // the devnet goals card: the planned card as before, and the research part under it
    const plain = String(renderGoals({ ...FS, citizen: null }, null));
    const withR = String(renderGoals(FS, null));
    assert.ok(withR.startsWith(plain), 'the planned card itself unchanged');
    assert.match(withR, /data-devnet-research="1"/); assert.match(withR, /class="goal-research"/);
    // after a landed act: read now, and once more past the shared read
    const n0 = h.posts.length;
    DR.afterResearchAct();
    await new Promise(r => setImmediate(r));
    assert.equal(h.posts.length, n0 + 1); assert.equal(timers.q.at(-1).ms, DR.DEVNET_RESEARCH_AFTER_MS);
    // another nation now (joined elsewhere, another wallet): nothing of the old nation's totals; read again (at most every 5 s)
    me = 4; ms += 4_999;
    const n1 = h.posts.length;
    assert.equal(DR.withDevnetResearch(goals), goals);
    await new Promise(r => setImmediate(r));
    assert.equal(h.posts.length, n1, 'not within 5 s of the last read');
    ms += 1;
    assert.equal(DR.withDevnetResearch(goals), goals);
    await new Promise(r => setImmediate(r));
    assert.equal(h.posts.at(-1)[2].nation, 4);
    assert.equal(DR.withDevnetResearch(goals).goals.research.view.techs[0].mine.pledged, 0);
    // a bad answer keeps the last good one
    assert.equal(DR.devnetResearchAnswerOf({ schema: DEVNET_RESEARCH_CONTEXT_SCHEMA, context_slot: '9', bell: 3, research: { view: {}, history: [] } }, 1), null);
    assert.equal(DR.devnetResearchAnswerOf({ schema: DEVNET_RESEARCH_CONTEXT_SCHEMA, context_slot: '9', bell: 3, research: null }, 1).research, null);
  } finally { run.stop(); }
  assert.equal(DR.withDevnetResearch(goals), goals, 'stopped: the answer itself again');
  DR.afterResearchAct();   // (no-op when not installed: local play)
});

test('a world without research (the context reads no world record): no card, the goals answer untouched', async () => {
  const h = joined({ research: null });
  const dp = await readDevnetPlay({ origin: ORIGIN, pin: PIN, rulesetHash: HASH, post: h.post });
  const run = DR.installDevnetResearch({ dp, nation: () => NATION, post: h.post, timers: { setTimeout: () => 1, clearTimeout() {} } });
  try {
    await new Promise(r => setImmediate(r));
    const goals = { read: 'ok', goals: { bell: 1 } };
    assert.equal(DR.withDevnetResearch(goals), goals);
    assert.doesNotMatch(String(renderGoals({ citizen: { faction: NATION }, ui: {}, pin: { cluster: 'devnet' }, mode: 'play' }, null)), /devnet-research/);
  } finally { run.stop(); }
});

test('without --devnet-play-research (world 3\'s gateway): no research act listed or taken, no research read — one config flag, off by default', async () => {
  const h = joined({ cfgOver: { devnetPlayResearch: false } });
  const info = h.flow.info();
  assert.deepEqual(info.commands, [...DEVNET_ACT_COMMANDS]);
  assert.equal(info.research, undefined);
  assert.ok(R.RESEARCH_ACTS.every(a => !info.commands.includes(a)));
  const dp = await readDevnetPlay({ origin: ORIGIN, pin: PIN, rulesetHash: HASH, post: h.post });
  assert.ok(dp, 'devnet play stays on');
  assert.equal(devnetResearchOn(dp), false);
  // (a page that sends one anyway — its own lane says yes — is refused before anything is read)
  const r = await submitLocalAct(pledge(), h.deps());
  assert.equal(r.ok, false); assert.equal(r.code, 'LocalActNotAllowed', JSON.stringify(r));
  await assert.rejects(h.flow.context(ctxBody()), e => e.code === 'LocalActNotAllowed');
  assert.deepEqual(h.asked, [], 'no account read');
  assert.equal(h.sent.length, 0);
  assert.deepEqual(devnetPlayConfigProblems({ devnetPlayResearch: true }), ['--devnet-play-research needs --devnet-play']);
  assert.deepEqual(devnetPlayConfigProblems({ ...cfg, devnetPlayResearch: false }), []);
  assert.deepEqual(devnetPlayConfigProblems(cfg), []);
});

test('the research store names the same route and lane test as the transport (it imports neither, so the cards stay key-free)', async () => {
  const DR = await import('../../permutation-server/web/frontier/fdevnet-research.mjs');
  const { DEVNET_ACT_CONTEXT_PATH: P } = await import('../../permutation-server/web/frontier/flocalplay-act.mjs');
  assert.equal(DR.DEVNET_RESEARCH_CONTEXT_PATH, P);
  assert.equal(DR.installDevnetResearch({ dp: { relay: ORIGIN, lane: LANE } }), null, 'no transport handed in: nothing installed');
  const src = readFileSync(new URL('../../permutation-server/web/frontier/fdevnet-research.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['./hud/research.mjs']);
});
