// test-gaps-61 (2026-12-09): the wide march seal fails CLOSED, key-free (lazy-budget #627 moved the BLS12-381 sealing
// code into a dynamic chunk: controller.mjs `seal: async req => (await import('./seal-wide.mjs')).sealWide(req)`).
// The tests that held these paths — web-frontier-local-play-depart, -local-play-reveal, -devnet-depart — are KEY tests
// (scripts/ci/node-key-tests.txt: they make a WebCrypto wallet), so CI's key-free jobs never ran them, and these breaks
// passed every CI list:
//   - a seal that answers nothing (the chunk's module evaluated to no answer) went on to the relay as a TypeError
//     instead of the coded refusal; a seal whose public bytes are the wrong size was not refused (publicSealOk dropped);
//   - commitWide took any array-like as the 136-byte plain;
//   - a held reveal record whose seal root (or ct hash) does not match its commit was offered for a Reveal.
// Everything here runs BEFORE any signature: the page is a fixed wallet ADDRESS (no key is made), the seal is a stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seasonAddresses, hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { encode, decode as fromB58 } from '../../permutation-server/web/sdk/base58.mjs';
import { encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { OUTBOUND_POP, openOutbound, editOutbound, inspectOutboundContext } from '../../permutation-server/web/frontier/fexpedition-compose.mjs';
import * as LD from '../../permutation-server/web/frontier/flocalplay-depart.mjs';
import * as LR from '../../permutation-server/web/frontier/flocalplay-reveal.mjs';
import { commitWide } from '../../permutation-server/web/frontier/seal-wide-commit.mjs';
import { sha256 } from '../../permutation-server/web/sdk/sha256.mjs';
import { toHex } from '../../permutation-server/web/sdk/bytes.mjs';

const PROGRAM = encode(new Uint8Array(32).fill(94)), A = seasonAddresses(PROGRAM, '1');
const PIN = { programId: PROGRAM, cluster: 'localnet', seasonId: '1', addresses: A };
const HOST = hostId({ p: 128, q: 0, site: 3, gen: 1, seq: 0 }).toString();
const WALLET = encode(new Uint8Array(32).fill(41)), RELAY = 'http://127.0.0.1:41866';
const acct = (kind, values) => decode(kind, encodeAccount(kind, { SEASON_ID: 1n, ...values }));
const SEASON = decode('Season', Buffer.from(JSON.parse(readFileSync(new URL('fixtures/frontier/season.json', import.meta.url), 'utf8')).bytes_b64, 'base64'));
const SEAL_INPUT = { clock: { genesisTs: 1, drand: { genesis: 1, period: 3 } }, drand: { publicKey: 'aa', period: 3, genesis: 1 }, seasonPkHash: 'bb', seasonNetwork: 0, cluster: 'localnet' };

/** A local-play page with a reviewed, observed boundary draft (web-frontier-local-play-depart's page(), without a key). */
async function page() {
  const OWNER = A.of('Citizen', { wallet: WALLET });
  const h = acct('Holding', { P: 128, Q: 0, SITE: 3, GEN: 1, TILE: 60, STATE: 2, FACTION: 0, TIER: 1, HOST_SEQ: 1, OWNER_CITIZEN: fromB58(OWNER), RESERVE: [400, 0, 0, 0, 0, 0, 100, 0] });
  const province = acct('Province', { P: 128, Q: 0, RESOLVED_NEXT: 42, SITE_COUNT: 1, SITES: Uint8Array.of(60, ...new Array(11).fill(0)), PASSABLE_MASK: (1n << 61n) - 1n,
    SITE_MIRROR: [{ STATE: 1, GEN: 1, FACTION: 0, TIER: 1 }, ...Array.from({ length: 11 }, () => ({ STATE: 0 }))],
    ENTRIES: [{ ID: BigInt(HOST), FACTION: 0, UNIT: 0, TILE: 60, STATE: 1, TROOPS: 600000, STAMINA_VALUE: 120, STAMINA_BELL: 42 }] });
  const fs = { mode: 'play', sample: null, proto: null, season: { ...SEASON, seasonId: 1n, programVersion: 18436, rulesetHash: new Uint8Array(32).fill(1) },
    wallet: { address: WALLET }, resident: null, session: null, meStatus: 'ready', meAnswered: true,
    localPlay: { address: WALLET, programId: PROGRAM, cluster: 'localnet', seasonId: '1', seasonAddress: A.season },
    citizen: acct('Citizen', { WALLET: fromB58(WALLET), FACTION: 0, FLAGS: 5, TICKET_BELL: 0xffffffff, HOLDING: [{ P: 128, Q: 0, SITE: 3, GEN: 1 }, { GEN: 255 }, { GEN: 255 }] }), holdings: [h], activeHolding: 0,
    selected: { kind: 'tile', p: 128, q: 0, idx: 60 }, hand: { host: HOST, pop: OUTBOUND_POP }, nowBell: 42, chain: { now: () => 1000 }, provinces: new Map([['128,0', { province }]]),
    view: { lod: 'tile', fog: true }, land: { stage: 'final' }, marches: [], book: [], orders: [], compose: null };
  const ctx = { pin: PIN, relay: RELAY, source: {} };
  openOutbound(fs, ctx); editOutbound(fs, ctx, 'step', '0'); editOutbound(fs, ctx, 'arriveBell', '44');
  assert.equal(fs.expeditionCompose.status, 'review');
  await inspectOutboundContext(fs, { context: () => ctx,
    snapshot: async source => ({ status: 'read', source, lands: [], season: fs.season, holdingBytes: null, clock: { unixTimestamp: 1000n }, contextSlot: '7', digest: 'ab'.repeat(32), coherent: true, contentConsistent: true }),
    judge: () => ({ ok: true, code: null }), evaluate: () => ({ ok: true, code: null, min: 44, max: 47, travelSecs: 120, wearBps: 0, stepIndex: null }) });
  assert.equal(fs.expeditionCompose.contextCheck?.status, 'read');
  return { fs, ctx };
}
/** runLocalDepart with `seal`; every POST and every signer request is recorded (none may happen). */
async function run(seal) {
  const p = await page(), log = { posts: [], signers: 0, seals: 0 };
  const state = await LD.runLocalDepart(p.fs, { allowed: () => ({ ok: true, relay: RELAY }), context: () => p.ctx, sealInput: () => SEAL_INPUT,
    seal: async req => { log.seals++; return seal(req); }, signer: () => { log.signers++; return null; },
    post: async (origin, path, body) => { log.posts.push(path); throw new Error('no POST may happen'); }, changed: () => {}, requestId: 'tg61' });
  return { state, log, reveals: LD.localDepartReveals(p.fs) };
}
const okSeal = (over = {}) => ({ ok: true, seal: new Uint8Array(264).fill(0xa7), commit: new Uint8Array(32).fill(1), ctHash: new Uint8Array(32), sealRoot: new Uint8Array(32), round: 9,
  reveal: { plain: new Uint8Array(136).fill(3), salt: new Uint8Array(32).fill(4) }, ...over });

test('the seal chunk fails to load (the dynamic import rejects): the run ends unsent, nothing posted, no reveal kept', async () => {
  const chunkFailed = () => { throw Object.assign(new TypeError('Failed to fetch dynamically imported module: chunk-ABC.mjs'), {}); };
  const { state, log, reveals } = await run(chunkFailed);
  assert.equal(log.seals, 1);
  assert.equal(state.status, 'error'); assert.equal(state.sent, false); assert.equal(state.busy, false);
  assert.equal(state.error, 'LocalDepartFailed');
  assert.deepEqual(log.posts, []); assert.equal(log.signers, 0);
  assert.equal(reveals.length, 0, 'no seal, no reveal record');
});

test('a seal that answers nothing, or not ok: the coded LocalDepartSealFailed (not a TypeError further on), unsent', async () => {
  for (const answer of [undefined, null, {}, { ok: false }, { ok: 0 }]) {
    const { state, log, reveals } = await run(() => answer);
    assert.equal(state.status, 'error', JSON.stringify(answer)); assert.equal(state.sent, false);
    assert.equal(state.error, 'LocalDepartSealFailed', JSON.stringify(answer));
    assert.deepEqual(log.posts, []); assert.equal(log.signers, 0); assert.equal(reveals.length, 0);
  }
  const coded = await run(() => ({ ok: false, code: 'SealBeaconMismatch' }));
  assert.equal(coded.state.error, 'SealBeaconMismatch', 'the seal\'s own code is kept');
});

test('a seal whose public bytes are the wrong size is refused before anything is kept or posted (publicSealOk)', async () => {
  for (const over of [{ commit: new Uint8Array(31) }, { commit: new Uint8Array(33) }, { seal: new Uint8Array(263) }, { seal: new Uint8Array(265) }]) {
    const { state, log, reveals } = await run(() => okSeal(over));
    assert.equal(state.error, 'LocalDepartSealFailed', Object.keys(over)[0] + ' ' + Object.values(over)[0].length);
    assert.deepEqual(log.posts, []); assert.equal(reveals.length, 0);
  }
});

test('control: an honest seal goes on (its reveal kept, the prepare asked for) — the harness reaches past the seal step', async () => {
  const { state, log, reveals } = await run(() => okSeal());
  assert.deepEqual(log.posts, [LD.LOCAL_DEPART_PREPARE_PATH]);
  assert.equal(reveals.length, 1);
  assert.equal(state.sent, false);
});

test('commitWide takes 136 + 32 bytes as Uint8Array or lowercase hex only (no array-like, no other length)', () => {
  const plain = new Uint8Array(136).fill(5), salt = new Uint8Array(32).fill(6);
  const want = sha256('PS-FRONTIER-MARCH-WIDE-v1', plain, salt);
  assert.deepEqual([...commitWide(plain, salt)], [...want]);
  for (const [p, s] of [[[...plain], salt], [plain, [...salt]], [{ length: 136 }, salt], [null, salt], [plain, undefined], [new Uint16Array(136), salt]]) {
    assert.throws(() => commitWide(p, s), e => e.code === 'PlainLength' || e.code === 'SaltLength', String(p?.constructor?.name ?? p));
  }
  assert.throws(() => commitWide(toHex(new Uint8Array(136).fill(0xab)).toUpperCase(), salt), e => e.code === 'PlainLength', 'uppercase hex is not the page\'s form');
});

test('a held reveal record is offered for a Reveal only when its commit AND its seal root match (localRevealRecordProblem)', () => {
  const plain = new Uint8Array(136).fill(7), salt = new Uint8Array(32).fill(8), ctHash = new Uint8Array(32).fill(9);
  const commit = commitWide(plain, salt), sealRoot = sha256(commit, ctHash);
  const good = { signature: 'sig', plain, salt, ctHash, sealRoot, commit: toHex(commit), holding: encode(new Uint8Array(32).fill(3)), transitSlot: 1 };
  assert.equal(LR.localRevealRecordProblem(good), null);
  const flip = b => { const c = Uint8Array.from(b); c[0] ^= 1; return c; };
  assert.equal(LR.localRevealRecordProblem({ ...good, sealRoot: flip(sealRoot) }), 'RevealSealMismatch', 'seal root of another seal');
  assert.equal(LR.localRevealRecordProblem({ ...good, ctHash: flip(ctHash) }), 'RevealSealMismatch', 'ct hash of another seal');
  assert.equal(LR.localRevealRecordProblem({ ...good, commit: toHex(flip(commit)) }), 'RevealSealMismatch', 'commit of another plain');
  assert.equal(LR.localRevealRecordProblem({ ...good, salt: flip(salt) }), 'RevealSealMismatch', 'another salt');
  assert.equal(LR.localRevealRecordProblem({ ...good, ctHash: null }), 'RevealSealIncomplete', 'no ct hash');
  assert.equal(LR.localRevealRecordProblem({ ...good, sealRoot: new Uint8Array(31) }), 'RevealSealIncomplete');
  assert.equal(LR.localRevealRecordProblem({ ...good, signature: null }), 'RevealSealMissing');
});

// ---- the devnet page's departure (fdevnet-depart.mjs prepareDevnetDepart): the same seal step, the connected wallet's
// address only (no key: the wallet signs in a later press), a stand-in encrypted book that records what it is asked to keep
import * as DD from '../../permutation-server/web/frontier/fdevnet-depart.mjs';
async function devnetPage() {
  const W = encode(new Uint8Array(32).fill(52)), DPIN = { ...PIN, cluster: 'devnet' }, OWNER = A.of('Citizen', { wallet: W });
  const p = await page();
  const h = acct('Holding', { P: 128, Q: 0, SITE: 3, GEN: 1, TILE: 60, STATE: 2, FACTION: 0, TIER: 1, HOST_SEQ: 1, OWNER_CITIZEN: fromB58(OWNER), RESERVE: [400, 0, 0, 0, 0, 0, 100, 0] });
  Object.assign(p.fs, { wallet: { address: W }, localPlay: null, holdings: [h], citizen: acct('Citizen', { WALLET: fromB58(W), FACTION: 0, FLAGS: 5, TICKET_BELL: 0xffffffff, HOLDING: [{ P: 128, Q: 0, SITE: 3, GEN: 1 }, { GEN: 255 }, { GEN: 255 }] }),
    expeditionCompose: null, compose: null });
  p.ctx = { pin: DPIN, relay: RELAY, source: {} };
  openOutbound(p.fs, p.ctx); editOutbound(p.fs, p.ctx, 'step', '0'); editOutbound(p.fs, p.ctx, 'arriveBell', '44');
  assert.equal(p.fs.expeditionCompose.status, 'review', p.fs.expeditionCompose.error);
  return { ...p, W };
}
async function devnetRun(seal) {
  const p = await devnetPage(), kept = [], posts = [];
  const state = await DD.prepareDevnetDepart(p.fs, { allowed: () => ({ ok: true, relay: RELAY }), context: () => p.ctx, sealInput: () => ({}), seal,
    book: async () => ({ wallet: p.W, storage: { set: (k, v) => kept.push(k), get: () => null }, flush: async () => {} }), wallet: () => p.W,
    post: async (o, path) => { posts.push(path); throw new Error('no POST may happen'); }, changed: () => {}, requestId: 'tg61d' });
  return { state, kept, posts };
}

test('devnet: a failed seal chunk, an empty or wrong-size seal ends unsent with nothing kept in the book and nothing posted', async () => {
  const thrown = await devnetRun(() => { throw new TypeError('Failed to fetch dynamically imported module'); });
  assert.equal(thrown.state.status, 'error'); assert.equal(thrown.state.error, 'DevnetDepartFailed');
  assert.deepEqual(thrown.kept, []); assert.deepEqual(thrown.posts, []);
  for (const answer of [undefined, null, { ok: false }, okSeal({ commit: new Uint8Array(31) }), okSeal({ seal: new Uint8Array(263) })]) {
    const r = await devnetRun(async () => answer);
    assert.equal(r.state.status, 'error', JSON.stringify(answer)?.slice(0, 40));
    assert.equal(r.state.error, 'DevnetDepartSealFailed', JSON.stringify(answer)?.slice(0, 40));
    assert.deepEqual(r.kept, [], 'no reveal kept'); assert.deepEqual(r.posts, []);
  }
  // (and an honest seal goes on to keep its reveal and ask the gateway for the context: the harness reaches past the seal)
  const ok = await devnetRun(async () => okSeal());
  assert.equal(ok.kept.length, 1); assert.deepEqual(ok.posts, [DD.DEVNET_DEPART_CONTEXT_PATH]);
});

test('demo/check.mjs: the BLS12-381 check needs BOTH no eager copy AND at least one dynamic chunk (a bundle with no sealing code at all must fail it)', () => {
  // (the check runs only in the demo bundle job on a built tree; dropping either half passed every CI list. Without the
  //  second half a bundle that lost seal-wide.mjs altogether — no march could be sealed — would pass the budget check)
  const chk = readFileSync(new URL('../demo/check.mjs', import.meta.url), 'utf8');
  assert.match(chk, /const BLS_TAG = 'BLS12381G2_XMD:SHA-256_SSWU_RO_';/);
  assert.match(chk, /check\(eagerBls\.length === 0 && lazyBls\.length >= 1, `the BLS12-381 code is in a dynamic chunk, not first-load/);
  assert.match(chk, /for \(const f of eager\) if \(await has\(f\)\) eagerBls\.push\(f\);/);
  assert.match(chk, /for \(const f of chunks\) if \(!eager\.has\(f\) && await has\(f\)\) lazyBls\.push\(f\);/);
  // and the tag really is the sealing code's (so the check finds it where it is)
  const noble = readFileSync(new URL('../../permutation-server/web/sdk/vendor/noble/curves/bls12-381.mjs', import.meta.url), 'utf8');
  assert.ok(noble.includes('BLS12381G2_XMD:SHA-256_SSWU_RO_'));
});
