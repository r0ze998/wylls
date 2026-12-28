// ⑬ devnet resident, OPERATOR-PAID (item13-devnet-residents, r0ze 2026-12-07 18:55). A scripted devnet gateway that
// checks what the resident sends the way the real gateway does (item25 #554 / #561 / #562 route shapes; the sponsored act
// rebuilt with the gateway's OWN local-play-act.mjs builder and compared byte for byte; every signature verified), with
// throwaway in-memory test keys. No network, no chain, no SOL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { generateKeyPairSync, createPublicKey, sign as edSign, verify as edVerify } from 'node:crypto';
import { encode, decode } from '../../../permutation-server/web/sdk/base58.mjs';
import { parseTransaction } from '../../../permutation-server/web/sdk/solana-tx.mjs';
import { seasonAddresses } from '../../../permutation-server/web/frontier/faddr.mjs';
import { sponsoredActMessage } from '../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { localActIntent, localActMessage } from '../../../permutation-gateway/src/frontier/local-play-act.mjs';
import { createDevnetTransport, discoverDevnet, createBudget, createSigMap, worstOf, operatorDay, heraldGetJson, WORST_LAMPORTS, DEVNET_INFO_SCHEMA, OPERATOR_WAIT_MS, RELAY_PENDING_WAIT_MS } from '../resident/devnet/transport.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { openState } from '../resident/local/journal.mjs';
import { main, parseArgs, HARD_LIMITS } from '../resident/devnet/client.mjs';
import { createKeyFile } from '../../03-composability/mcp/examples/external-resident/key.mjs';
import { settled, storesAt } from '../resident/local/brain.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { LOADED_MAX, parseComputeBudgetIx } from '../../../permutation-server/web/sdk/frontier/budgets.mjs';
import { parseAndClassify } from '../../../permutation-gateway/src/frontier/routes/relay.mjs';

const PROGRAM = 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr';
const SEASON_ID = '3';
const SEASON = seasonAddresses(PROGRAM, SEASON_ID).season;
const RULESET = 'e9059c9307189f337b00a4b2166b72a46e1cbbf888068ed1057067546d89de70';
const BLOCKHASH = 'Fqn5ZhFxG2qqm27oiyzaPbeFX8PkR5egY74dQyTJb7mC';
const GW = 'https://devnet.example/gw';
const HERALD = 'https://devnet.example';

function testKey() {
  const { privateKey } = generateKeyPairSync('ed25519');
  const address = encode(createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).subarray(12));
  return { address, signMessage: m => new Uint8Array(edSign(null, Buffer.from(m), privateKey)) };
}
const verifies = (addr, msg, sig) => edVerify(null, Buffer.from(msg), { key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(decode(addr))]), format: 'der', type: 'spki' }, Buffer.from(sig));

/** The scripted gateway: `fetch` for globalThis; `seen` what arrived; `opts` its switches. */
function scriptedGateway(opts = {}) {
  const pool = testKey(), payer2 = testKey();
  const seen = { joins: [], relays: [], acts: [], contexts: 0, tx: [] };
  const o = { join: true, village: true, acts: true, actRefusal: null, joinRefusal: null, ...opts };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const cosign = (wire, payer) => { const t = parseTransaction(wire); return encode(payer.signMessage(t.message)); };
  const fetch = async (url, init = {}) => {
    const u = new URL(url), p = u.pathname, method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    if (p === '/h/status') return json(200, { live: [1, 1_800_000_000] });
    if (!p.startsWith('/gw/')) return json(404, { code: 'NotFound' });
    const g = p.slice(3);
    if (g === '/f/devnet-play/act/context' && body?.schema === DEVNET_INFO_SCHEMA) {
      return json(200, { schema: DEVNET_INFO_SCHEMA, cluster: 'devnet', program: PROGRAM, season: SEASON, season_id: SEASON_ID, ruleset_hash: RULESET,
        commands: ['Join', 'PlaceHome', 'Harvest', 'Build', 'Train', 'Muster', 'FileTicket', 'WideClaim'],
        join: { sponsored: o.join, route: o.join ? 'POST /f/join' : 'act' }, ...(o.village ? { first_village: { sponsored: true, route: 'POST /f/relay' } } : {}),
        actions: o.acts ? { sponsored: true, route: 'POST /f/devnet-play/act/sponsored', commands: ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim'], fee: '10000' } : { sponsored: false, route: 'act', commands: [] } });
    }
    if (g === '/f/devnet-play/act/context' && body?.schema === 'frontier-devnet-play-act-sponsored-context-v1') {
      seen.contexts++;
      return json(200, { wallet: body.wallet, blockhash: { hash: BLOCKHASH, last_valid_block_height: '100', context_slot: '5' }, fee_payer: payer2.address, fee: '10000' });
    }
    if (g === '/f/sponsor/join') return json(200, { on: true, day: '2026-12-07', resetsAt: 1, available: true, requireGuest: false });
    if (g === '/f/relay' && method === 'GET') return json(200, { feePayer: pool.address, blockhash: BLOCKHASH, lastValidBlockHeight: 100, programId: PROGRAM, quota: { left: 20 } });
    if ((g === '/f/join' || g === '/f/relay') && method === 'POST') {
      // (relay-pending-backoff: the gateway's 503 RelayPending, `pendingOther` times naming another send's signature,
      //  `pendingOurs` naming this very transaction's fee payer signature — its own submission record failed)
      if (o.pendingOther > 0) { o.pendingOther--; seen.pending = (seen.pending ?? 0) + 1; return json(503, { code: 'RelayPending', error: 'a prior relay send has no finalized outcome; new writes are paused', signature: encode(testKey().signMessage(Buffer.from('another tx'))) }); }
      if (o.pendingOurs) { const wire = Buffer.from(body.tx, 'base64'); (g === '/f/join' ? seen.joins : seen.relays).push({ t: parseTransaction(wire), body }); return json(503, { code: 'RelayPending', error: 'cannot durably record relay submission', signature: cosign(wire, pool) }); }
      if (g === '/f/join' && o.joinRefusal) return json(o.joinRefusal.status, { code: o.joinRefusal.code, error: 'refused', ...(o.joinRefusal.retryAt ? { retryAt: o.joinRefusal.retryAt } : {}) });
      const wire = Buffer.from(body.tx, 'base64'), t = parseTransaction(wire);
      (g === '/f/join' ? seen.joins : seen.relays).push({ t, body });
      const signature = cosign(wire, pool);
      return json(200, { signature });
    }
    if (g === '/f/devnet-play/act/sponsored') {
      if (o.actRefusal) return json(o.actRefusal.status, { code: o.actRefusal.code, error: 'refused', ...(o.actRefusal.retryAt ? { retryAt: o.actRefusal.retryAt } : {}) });
      const wire = Buffer.from(body.transaction_b64, 'base64'), t = parseTransaction(wire);
      // (the real gateway's steps 2–3: two signers, the pool payer first, the session ≠ wallet, the REBUILT message byte for byte, the session's signature)
      assert.equal(t.signers.length, 2); assert.equal(t.signers[0], payer2.address); assert.notEqual(t.signers[1], body.wallet);
      const pins = { program: PROGRAM, season: SEASON, seasonId: SEASON_ID, wallet: body.wallet, rulesetHash: RULESET };
      const intent = localActIntent({ name: body.name, subject: body.subject, fields: body.fields }, { wallet: body.wallet, outpost: false, wideVillage: true });
      const expected = sponsoredActMessage(localActMessage(intent, pins, t.recentBlockhash).message, { programId: PROGRAM, wallet: body.wallet, session: t.signers[1], feePayer: payer2.address });
      assert.deepEqual(Buffer.from(t.message), Buffer.from(expected), 'the act is the gateway\'s own rebuild, byte for byte');
      assert.ok(verifies(t.signers[1], t.message, t.signatures[1]), 'the session key signed');
      seen.acts.push({ t, body });
      return json(200, { status: 'submitted', name: body.name, signature: cosign(wire, payer2), sponsored: true });
    }
    if (g.startsWith('/f/tx/')) { seen.tx.push(g.slice(6)); return json(200, { state: o.txState ?? 'landed', slot: 9 }); }
    return json(404, { code: 'NotFound', error: g });
  };
  return { fetch, seen, pool, payer2, o };
}

const tmp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'ws13-devnet-')); return { d, done: () => rmSync(d, { recursive: true, force: true }) }; };
async function withFetch(fake, work) { const old = globalThis.fetch; globalThis.fetch = fake; try { return await work(); } finally { globalThis.fetch = old; } }
async function transportFor(gw, dir, { budget = null, holding = false } = {}) {
  const wallet = testKey(), session = testKey();
  const world = await discoverDevnet({ gateway: GW, wallet: wallet.address });
  const log = [];
  const t = createDevnetTransport({ gateway: GW, world, wallet, session, budget: budget ?? createBudget({ dir, minGapMs: 0 }), sigs: createSigMap(dir), hasHolding: () => holding,
    log: (step, x) => log.push({ step, ...x }), followTries: 1, followEveryMs: 0 });
  return { t, wallet, session, world, log };
}
const signedLog = () => { const sigs = []; return { sigs, onSigned: async s => { sigs.push(s); } }; };

test('DR1 Join goes through POST /f/join: the wallet signs, the pool pays, the Join names the resident\'s OWN session key (not the wallet)', async () => {
  const w = tmp(); const gw = scriptedGateway();
  try {
    await withFetch(gw.fetch, async () => {
      const { t, wallet, session } = await transportFor(gw, w.d);
      const s = signedLog();
      const r = await t.send({ name: 'Join', v: { faction: 2 }, fields: { faction: 2, session_expiry: 1_802_000_000n } }, s);
      assert.equal(r.outcome, 'landed');
      assert.equal(gw.seen.joins.length, 1);
      const { t: tx } = gw.seen.joins[0];
      assert.equal(tx.signers[0], gw.pool.address, 'the operator\'s pool payer is the fee payer');
      assert.ok(tx.signers.includes(wallet.address), 'the wallet signs the Join');
      assert.ok(verifies(wallet.address, tx.message, tx.signatures[tx.signers.indexOf(wallet.address)]));
      assert.ok(Buffer.from(tx.message).includes(Buffer.from(decode(session.address))), 'the session key is the Join\'s data');
      assert.equal(s.sigs.length, 1, 'one signature handed to the journal before the submit');
      assert.equal(gw.seen.tx.length, 1, 'followed by the TRANSACTION signature (the pool payer\'s), not the provisional id');
      assert.notEqual(gw.seen.tx[0], s.sigs[0]);
      assert.equal(await t.follow(s.sigs[0]), 'landed', 'follow reads through the provisional id map');
    });
  } finally { w.done(); }
});

test('DR2 the first village (PlaceHome) goes through POST /f/relay signed by the wallet as actor; once the resident holds a village, another is never sent', async () => {
  const w = tmp(); const gw = scriptedGateway();
  try {
    await withFetch(gw.fetch, async () => {
      const { t, wallet } = await transportFor(gw, w.d);
      const one = { p: 2, q: 0, site: 3 };
      const r = await t.send({ name: 'PlaceHome', v: { holding: one, faction: 2 }, fields: { ...one } }, signedLog());
      assert.equal(r.outcome, 'landed');
      assert.equal(gw.seen.relays.length, 1);
      assert.ok(gw.seen.relays[0].t.signers.includes(wallet.address));
      const second = await transportFor(gw, w.d, { holding: true });
      const r2 = await second.t.send({ name: 'PlaceHome', v: { holding: one, faction: 2 }, fields: { ...one } }, signedLog());
      assert.equal(r2.outcome, 'refused'); assert.equal(r2.code, 'ResidentNotOperatorPaid'); assert.equal(r2.holdNotSent, true);
      assert.equal(gw.seen.relays.length, 1, 'nothing sent for a second village');
    });
  } finally { w.done(); }
});

test('DR3 a village act goes on the two-signer route: the gateway\'s own rebuild matches byte for byte and the SESSION key signs (Harvest, Build, Train)', async () => {
  const w = tmp(); const gw = scriptedGateway();
  try {
    await withFetch(gw.fetch, async () => {
      const { t } = await transportFor(gw, w.d, { holding: true });
      const h = { p: 2, q: 0, site: 3 };
      for (const order of [{ name: 'Harvest', v: { holding: h }, fields: {} }, { name: 'Build', v: { holding: h, item: 3 }, fields: { item: 3 } }, { name: 'Train', v: { holding: h }, fields: { unit: 0, n: 100 } }]) {
        const r = await t.send(order, signedLog());
        assert.equal(r.outcome, 'landed', order.name);
      }
      assert.equal(gw.seen.acts.length, 3); assert.equal(gw.seen.contexts, 3);
    });
  } finally { w.done(); }
});

test('DR4 orders the operator does not pay on devnet (marches, WideClaim, a command the gateway does not list) are refused before anything is built or signed', async () => {
  const w = tmp(); const gw = scriptedGateway();
  try {
    await withFetch(gw.fetch, async () => {
      const { t } = await transportFor(gw, w.d, { holding: true });
      for (const name of ['Depart', 'ExpeditionDepart', 'WideClaim', 'FileOutpost', 'SetSession', 'WideTrain']) {
        const s = signedLog();
        const r = await t.send({ name, v: {}, fields: {} }, s);
        assert.equal(r.outcome, 'refused', name); assert.equal(r.code, 'ResidentNotOperatorPaid', name); assert.equal(s.sigs.length, 0, `${name}: nothing signed`);
      }
      assert.equal(gw.seen.acts.length + gw.seen.relays.length + gw.seen.contexts, 0);
    });
  } finally { w.done(); }
});

test('DR6 an operator cap answer (429 SponsorActDailySol, retryAt) pauses the resident until then; nothing more is sent', async () => {
  const w = tmp(); const gw = scriptedGateway({ actRefusal: { status: 429, code: 'SponsorActDailySol', retryAt: Math.floor(Date.now() / 1000) + 3600 } });
  try {
    await withFetch(gw.fetch, async () => {
      const budget = createBudget({ dir: w.d, minGapMs: 0 });
      const { t, log } = await transportFor(gw, w.d, { budget, holding: true });
      const r = await t.send({ name: 'Harvest', v: { holding: { p: 2, q: 0, site: 3 } }, fields: {} }, signedLog());
      assert.equal(r.outcome, 'refused'); assert.equal(r.code, 'SponsorActDailySol');
      assert.ok(log.some(l => l.step === 'budget' && l.what === 'paused'));
      const r2 = await t.send({ name: 'Harvest', v: { holding: { p: 2, q: 0, site: 3 } }, fields: {} }, signedLog());
      assert.equal(r2.code, 'ResidentBudget'); assert.match(r2.detail, /operator's cap/);
      assert.equal(gw.seen.contexts, 1, 'the second one was never built');
    });
  } finally { w.done(); }
});

test('DR7 "never paid for this wallet" answers stop the resident (it never falls back to paying from its own wallet)', async () => {
  const w = tmp(); const gw = scriptedGateway({ actRefusal: { status: 403, code: 'SponsorActSessionExpired' } });
  try {
    await withFetch(gw.fetch, async () => {
      const { t } = await transportFor(gw, w.d, { holding: true });
      const r = await t.send({ name: 'Harvest', v: { holding: { p: 2, q: 0, site: 3 } }, fields: {} }, signedLog());
      assert.equal(r.code, 'SponsorActSessionExpired'); assert.match(r.stop, /never pays from its own wallet/);
    });
  } finally { w.done(); }
});

test('DR11 the client end to end against the scripted gateway: Join, first village, a village act — the wallet is never funded; keys never printed; HALT stops it', async () => {
  const w = tmp(); const gw = scriptedGateway();
  try {
    const key = path.join(w.d, 'wallet.json'), sk = path.join(w.d, 'session.json'), dir = path.join(w.d, 'run');
    createKeyFile(key); createKeyFile(sk);
    const NOW = 1_800_000_000;
    let bell = 10, joined = false, holding = false;
    const village = () => ({ p: 2, q: 0, site: 3, tile: 7 });
    const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
    const raw = { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
      stores: [500, 500, 300, 200, 0, 200, 0, 0].map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(PROD[i] * 1000), cap: 2_000_000n, t0: BigInt(NOW), frac: 0n })),
      production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
    // (the herald's view, as observe.mjs answers it: the scripted world moves when the gateway saw the send)
    const createObserver = () => async () => {
      joined = gw.seen.joins.length > 0; holding = gw.seen.relays.length > 0;
      return { bell, nowSecs: NOW, genesisTs: NOW - bell * 600, seasonId: SEASON_ID, programVersion: 3, joined, faction: joined ? 2 : null,
        ...(joined && !holding ? { homes: [village()] } : {}), ...(holding ? { holding: village(), province: { resolvedNext: bell - 1 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(x => ({ resource: x.resource, value: x.value, perHour: x.perHour, cap: x.cap })) } : {}) };
    };
    const lines = [];
    const stop = new AbortController();
    const code = await withFetch(gw.fetch, () => main(['--gateway', GW, '--herald', HERALD, '--key', key, '--session-key', sk, '--dir', dir, '--nation', '2', '--rounds', '6', '--cadence-ms', '1000', '--min-gap-ms', '5000'],
      { print: s => { lines.push(JSON.parse(s)); if (lines.at(-1).step === 'decide') bell += 1; }, deps: { createObserver, stop, followTries: 1, now: (() => { let t = Date.now(); return () => (t += 10_000); })() } }));
    assert.equal(code, 0, JSON.stringify(lines.slice(0, 4)));
    const start = lines.find(l => l.step === 'start');
    assert.equal(start.walletFunded, false);
    assert.notEqual(start.wallet, start.session);
    assert.ok(gw.seen.joins.length === 1, 'one Join');
    assert.ok(gw.seen.relays.length === 1, 'one first village');
    assert.ok(gw.seen.acts.length >= 1, `a village act on the sponsored route: ${JSON.stringify(lines.filter(l => l.step === 'decide').map(l => l.choice))}`);
    const text = readFileSync(path.join(dir, 'decisions.jsonl'), 'utf8');
    for (const f of [key, sk]) assert.ok(!text.includes(JSON.parse(readFileSync(f, 'utf8')).pkcs8_b64), 'no key bytes in the log');
    assert.ok(existsSync(path.join(dir, 'devnet-budget.json')));
    writeFileSync(path.join(dir, 'HALT'), '');
    const code2 = await withFetch(gw.fetch, () => main(['--gateway', GW, '--herald', HERALD, '--key', key, '--session-key', sk, '--dir', dir, '--nation', '2', '--rounds', '3', '--cadence-ms', '1000'],
      { print: s => lines.push(JSON.parse(s)), deps: { createObserver, stop: new AbortController() } }));
    assert.equal(code2, 0);
    assert.equal(lines.at(-2).why, 'halted-by-operator');
  } finally { w.done(); }
});

test('DR14 (p2-ai-residents-chronicle) --archetype: a personality and a chronicle voice; template lines and no model call by default; a model only inside --max-inference-usd-day', async () => {
  // arguments: off by default (a parse without them has no new key), refused when wrong
  const base = ['--gateway', GW, '--herald', HERALD, '--key', '/tmp/a.json', '--session-key', '/tmp/b.json', '--dir', '/tmp/r'];
  const off = parseArgs(base);
  assert.ok(!('archetype' in off) && !('maxInferenceUsdDay' in off) && !('narratorModel' in off));
  assert.deepEqual([parseArgs([...base, '--archetype', 'raider']).archetype, parseArgs([...base, '--archetype', 'scholar', '--max-inference-usd-day', '0.25']).maxInferenceUsdDay], ['raider', 0.25]);
  assert.throws(() => parseArgs([...base, '--archetype', 'berserker']), /--archetype: one of expansionist, fortifier, scholar, raider/);
  assert.throws(() => parseArgs([...base, '--max-inference-usd-day', '0.25']), /goes with --archetype/);
  assert.throws(() => parseArgs([...base, '--archetype', 'raider', '--max-inference-usd-day', String(HARD_LIMITS.maxInferenceUsdDay + 1)]), /--max-inference-usd-day: 0\.\./);
  assert.throws(() => parseArgs([...base, '--archetype', 'raider', '--max-inference-usd-day', '-1']), /--max-inference-usd-day/);
  assert.throws(() => parseArgs([...base, '--archetype', 'raider', '--narrator-model', 'gpt-9']), /a model with no known price is never called/);
  assert.equal(parseArgs([...base, '--archetype', 'raider', '--narrator-model', 'claude-haiku-5-5']).narratorModel, 'claude-haiku-5-5');

  const NOW = 1_800_000_000, PROD = [40, 30, 20, 15, 0, 15, 5, 0];
  const raw = { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: [2000, 2000, 1500, 1500, 0, 1500, 0, 0].map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(PROD[i] * 1000), cap: 2_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  async function run({ extra = [], narratorComplete = undefined, env = {} } = {}) {
    const w = tmp(); const gw = scriptedGateway();
    try {
      const key = path.join(w.d, 'wallet.json'), sk = path.join(w.d, 'session.json'), dir = path.join(w.d, 'run');
      createKeyFile(key); createKeyFile(sk);
      let bell = 10;
      const createObserver = () => async () => {
        const joined = gw.seen.joins.length > 0, holding = gw.seen.relays.length > 0;
        return { bell, nowSecs: NOW, genesisTs: NOW - bell * 600, seasonId: SEASON_ID, programVersion: 3, joined, faction: joined ? 2 : null,
          ...(joined && !holding ? { homes: [{ p: 2, q: 0, site: 3, tile: 7 }] } : {}), ...(holding ? { holding: { p: 2, q: 0, site: 3, tile: 7 }, province: { resolvedNext: bell - 1 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(x => ({ resource: x.resource, value: x.value, perHour: x.perHour, cap: x.cap })) } : {}) };
      };
      const lines = [];
      const code = await withFetch(gw.fetch, () => main(['--gateway', GW, '--herald', HERALD, '--key', key, '--session-key', sk, '--dir', dir, '--nation', '2', '--rounds', '6', '--cadence-ms', '1000', '--min-gap-ms', '5000', ...extra],
        { print: s => { lines.push(JSON.parse(s)); if (lines.at(-1).step === 'decide') bell += 1; }, deps: { createObserver, stop: new AbortController(), followTries: 1, env, ...(narratorComplete ? { narratorComplete } : {}), now: (() => { let t = Date.now(); return () => (t += 10_000); })() } }));
      assert.equal(code, 0, JSON.stringify(lines.slice(0, 4)));
      const read = f => (existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f), 'utf8') : null);
      return { lines, gw, state: JSON.parse(read('state.json')), voiceLog: read('voice.jsonl'), latest: read('voice-latest.json'), budget: read('inference-budget.json'), keyBytes: [key, sk].map(f => JSON.parse(readFileSync(f, 'utf8')).pkcs8_b64), log: read('decisions.jsonl') };
    } finally { w.done(); }
  }
  // 1. no archetype: no voice, no new file, no new state field
  const plain = await run();
  assert.equal(plain.lines.filter(l => l.step === 'voice').length, 0);
  assert.deepEqual([plain.voiceLog, plain.latest, plain.budget], [null, null, null]);
  assert.ok(!('archetype' in plain.state));
  // 2. an archetype with the default budget (0): template lines, in both languages, and no model is called — even with a
  //    transport at hand and credentials in the environment
  let calls = 0;
  const model = async () => { calls++; return { text: JSON.stringify({ en: 'Cinder moves.', ja: 'シンダーが動いた。' }), usage: { inputTokens: 200, outputTokens: 40 } }; };
  const free = await run({ extra: ['--archetype', 'raider'], narratorComplete: model, env: { ANTHROPIC_API_KEY: 'unused-test-value' } });
  const on = free.lines.find(l => l.step === 'voice' && l.what === 'on');
  assert.equal(on.archetype, 'raider');
  assert.equal(on.inferenceToday.maxUsdDay, 0);
  const said = free.lines.filter(l => l.step === 'voice' && l.en);
  assert.ok(said.length >= 2, `lines were said: ${JSON.stringify(free.lines.filter(l => l.step === 'voice'))}`);
  assert.ok(said.every(l => l.by === 'template' && l.usd === 0 && l.ja && /Cinder/.test(l.en)), JSON.stringify(said));
  assert.equal(calls, 0, 'budget 0: the model is never called');
  assert.equal(free.budget, null, 'no inference file without a budget');
  assert.equal(free.state.archetype, 'raider');
  assert.ok(said.some(l => l.kind === 'stance'), 'a line about another nation');
  assert.ok(said.some(l => ['join', 'home', 'build', 'train', 'muster'].includes(l.kind)), 'a line about its own order');
  assert.equal(JSON.parse(free.latest).en, said.at(-1).en);
  for (const k of free.keyBytes) assert.ok(!free.log.includes(k) && !free.voiceLog.includes(k), 'no key bytes in the voice');
  for (const l of said) assert.doesNotMatch(`${l.en} ${l.ja}`, /wallet|connect|sign-up/i);
  // the personality decides: with idle stock a raider trains where the default builds
  const choices = r => r.lines.filter(l => l.step === 'decide' && l.choice !== 'wait').map(l => l.choice);
  assert.ok(choices(free).includes('train:0') && !choices(plain).includes('train:0'), `${JSON.stringify(choices(free))} vs ${JSON.stringify(choices(plain))}`);
  // 3. a budget above 0 and a transport: the model writes, and the day's spend stays under the cap
  calls = 0;
  const paid = await run({ extra: ['--archetype', 'raider', '--max-inference-usd-day', '0.06'], narratorComplete: model });
  const paidSaid = paid.lines.filter(l => l.step === 'voice' && l.en);
  assert.ok(calls >= 1 && paidSaid.some(l => l.by === 'model' && l.en === 'Cinder moves.'));
  assert.ok(JSON.parse(paid.budget).usd < 0.06);
  assert.ok(paidSaid.every(l => l.inferenceToday.usd < 0.06));
  // 4. a budget above 0 but no credentials in the environment and no transport: template, nothing loaded, nothing called
  const noKey = await run({ extra: ['--archetype', 'scholar', '--max-inference-usd-day', '0.06'], env: {} });
  assert.match(noKey.lines.find(l => l.step === 'voice' && l.what === 'on').modelOff, /no model credentials/);
  assert.ok(noKey.lines.filter(l => l.step === 'voice' && l.en).every(l => l.by === 'template'));
});

test('DR12 the relay out of money (503 OperatorLowFunds, as live on the empty devnet pool 2026-12-07): nothing sent, the send is given back to the resident\'s budget, and it waits before the next one', async () => {
  const w = tmp(); const gw = scriptedGateway({ joinRefusal: { status: 503, code: 'OperatorLowFunds' } });
  try {
    await withFetch(gw.fetch, async () => {
      const budget = createBudget({ dir: w.d, minGapMs: 0 });
      const { t, log } = await transportFor(gw, w.d, { budget });
      const r = await t.send({ name: 'Join', v: { faction: 2 }, fields: { faction: 2, session_expiry: 1_802_000_000n } }, signedLog());
      assert.equal(r.outcome, 'refused'); assert.equal(r.code, 'OperatorLowFunds'); assert.equal(r.notSent, true);
      assert.equal(budget.view().sends, 0); assert.equal(budget.view().lamports, 0);
      assert.ok(log.some(l => l.step === 'budget' && l.code === 'OperatorLowFunds'));
      const wait = budget.check(WORST_LAMPORTS.act);
      assert.ok(wait && wait.untilMs - Date.now() > OPERATOR_WAIT_MS - 60_000, 'paused for the operator wait');
      assert.equal(gw.seen.tx.length, 0, 'never followed: nothing was sent');
    });
  } finally { w.done(); }
});


test('DR-LL devnet-relay-loaded-limit: Join / PlaceHome / FileTicket go out at 64 MiB (LOADED_MAX), and the real gateway classifier on devnet accepts them', async () => {
  const w = tmp(); const gw = scriptedGateway();
  const ctx = { programId: PROGRAM, cfg: { cluster: 'devnet' }, chain: { season: async () => ({ RULESET_HASH: RULESET }) } };
  const loaded = t => t.instructions.map(parseComputeBudgetIx).find(b => b?.kind === 'loaded').value;
  try {
    await withFetch(gw.fetch, async () => {
      const a = await transportFor(gw, w.d);
      assert.equal((await a.t.send({ name: 'Join', v: { faction: 2 }, fields: { faction: 2, session_expiry: 1_802_000_000n } }, signedLog())).outcome, 'landed');
      assert.equal((await a.t.send({ name: 'PlaceHome', v: { holding: { p: 2, q: 0, site: 3 }, faction: 2 }, fields: { p: 2, q: 0, site: 3 } }, signedLog())).outcome, 'landed');
      const b = await transportFor(gw, w.d);
      const sites = [{ p: 68, q: 60, site: 1 }];
      assert.equal((await b.t.send({ name: 'FileTicket', v: { sites }, fields: { sites } }, signedLog())).outcome, 'landed');
    });
    const sent = [...gw.seen.joins, ...gw.seen.relays];
    assert.equal(sent.length, 3);
    for (const { t, body } of sent) {
      assert.equal(loaded(t), LOADED_MAX, 'the resident asks for 64 MiB on devnet');
      const { shape } = await parseAndClassify(ctx, body);
      assert.ok(['Join', 'PlaceHome', 'FileTicket'].includes(shape.name), shape.name);
      // the same transaction at the release L(kind) is what failed on World 4; the devnet gateway refuses it before simulating
      await assert.rejects(parseAndClassify({ ...ctx, cfg: { cluster: 'mainnet-beta' } }, body), e => e.code === 'RelayRejected');
    }
  } finally { w.done(); }
});

// relay-pending-backoff (World 4, 2026-12-20 turn 45): w4-nation-3/4 sent Join ~2 s after nation-0's landed and got 503
// RelayPending — nothing of theirs was sent — and the runner held Join until turn 61 as a refusal.
const JOIN = { name: 'Join', v: { faction: 2 }, fields: { faction: 2, session_expiry: 1_802_000_000n } };

test('RP1 RelayPending naming ANOTHER send: not sent, no hold, the budget gives the send back and waits a short while (not 30 min)', async () => {
  const w = tmp(); const gw = scriptedGateway({ pendingOther: 1 });
  try {
    await withFetch(gw.fetch, async () => {
      const budget = createBudget({ dir: w.d, minGapMs: 0 });
      const { t, log } = await transportFor(gw, w.d, { budget });
      const r = await t.send(JOIN, signedLog());
      assert.equal(r.outcome, 'refused'); assert.equal(r.code, 'RelayPending'); assert.equal(r.passing, true); assert.equal(r.notSent, true);
      assert.equal(budget.view().sends, 0, 'the send is given back');
      const wait = budget.check(WORST_LAMPORTS.Join);
      assert.ok(wait && wait.untilMs - Date.now() <= RELAY_PENDING_WAIT_MS && wait.untilMs - Date.now() > RELAY_PENDING_WAIT_MS - 5_000, 'a short wait, not the operator wait');
      assert.ok(log.some(l => l.step === 'budget' && l.code === 'RelayPending'));
      assert.equal(gw.seen.joins.length, 0); assert.equal(gw.seen.tx.length, 0, 'never followed: nothing was sent');
      assert.equal(await t.follow(r.signature), null);
    });
  } finally { w.done(); }
});

test('RP2 RelayPending naming OUR transaction (the gateway signed and may have sent it): unknown, followed by that signature, never "not sent"', async () => {
  const w = tmp(); const gw = scriptedGateway({ pendingOurs: true });
  try {
    await withFetch(gw.fetch, async () => {
      const budget = createBudget({ dir: w.d, minGapMs: 0 });
      const { t } = await transportFor(gw, w.d, { budget });
      const r = await t.send(JOIN, signedLog());
      assert.equal(r.outcome, 'unknown'); assert.equal(r.code, 'RelayPending'); assert.equal(r.passing, undefined); assert.equal(r.notSent, undefined);
      assert.equal(budget.view().sends, 1, 'the send stays counted');
      assert.equal(budget.check(WORST_LAMPORTS.Join), null, 'no RelayPending pause for our own send');
      const { t: tx } = gw.seen.joins[0];
      assert.ok(verifies(gw.pool.address, tx.message, decode(r.txSignature)), 'the named signature is the pool payer\'s of our message');
      assert.equal(await t.follow(r.signature), 'landed', 'followed through the provisional → transaction map');
    });
  } finally { w.done(); }
});

test('RP3 RelayPending without a named signature keeps the old answer (refused, no passing): only a proof makes it "not sent"', async () => {
  const w = tmp(); const gw = scriptedGateway({ joinRefusal: { status: 503, code: 'RelayPending' } });
  try {
    await withFetch(gw.fetch, async () => {
      const { t } = await transportFor(gw, w.d);
      const r = await t.send(JOIN, signedLog());
      assert.equal(r.outcome, 'refused'); assert.equal(r.code, 'RelayPending'); assert.equal(r.passing, undefined);
    });
  } finally { w.done(); }
});

test('RP4 the runner: a passing RelayPending leaves the turn open and holds nothing; the next look sends the Join and it lands', async () => {
  const w = tmp(); const gw = scriptedGateway({ pendingOther: 1 });
  try {
    await withFetch(gw.fetch, async () => {
      const { t } = await transportFor(gw, w.d, { budget: createBudget({ dir: w.d, minGapMs: 0 }) });
      const store = openState({ dir: path.join(w.d, 'st'), wallet: 'W', goal: 'village-first', nation: 2 });
      const NOW = 1_800_000_000, bell = 45;
      const observe = async () => ({ bell, nowSecs: NOW, genesisTs: NOW - bell * 600, seasonId: SEASON_ID, programVersion: 3, joined: gw.seen.joins.length > 0, faction: gw.seen.joins.length ? 2 : null });
      const step = () => localStep({ store, observe, send: (o, x) => t.send(o, x), follow: s => t.follow(s), bellNow: async () => bell, halted: () => false, log: () => {} });
      const a = await step();
      assert.equal(a.outcome, 'not-sent', JSON.stringify(a));
      assert.deepEqual(store.state.failures ?? {}, {}, 'no failure counted for Join');
      assert.equal(store.state.nextDecisionBell, bell, 'asked again in the same turn');
      // (the client loop waits the short pause out before its next look: here the budget pause is lifted by a new budget)
      const t2 = (await transportFor(gw, w.d, { budget: createBudget({ dir: null, minGapMs: 0 }) })).t;
      const b = await localStep({ store, observe, send: (o, x) => t2.send(o, x), follow: s => t2.follow(s), bellNow: async () => bell, halted: () => false, log: () => {} });
      assert.equal(gw.seen.pending, 1);
      assert.equal(gw.seen.joins.length, 1, JSON.stringify(b));
      assert.equal(b.outcome, 'landed');
    });
  } finally { w.done(); }
});

test('RP5 the client end to end: RelayPending on the first Join, then the min gap shorter than two cadences — the Join is asked again in the same turn and lands, with no failure hold and no ResidentBudget refusal', async () => {
  const w = tmp(); const gw = scriptedGateway({ pendingOther: 1 });
  try {
    const key = path.join(w.d, 'wallet.json'), sk = path.join(w.d, 'session.json'), dir = path.join(w.d, 'run');
    createKeyFile(key); createKeyFile(sk);
    const NOW = 1_800_000_000, bell = 45;
    const createObserver = () => async () => ({ bell, nowSecs: NOW, genesisTs: NOW - bell * 600, seasonId: SEASON_ID, programVersion: 3, joined: gw.seen.joins.length > 0, faction: gw.seen.joins.length ? 2 : null });
    const lines = [];
    // (gap 5 s, cadence 3 s: the look after the refusal comes with 2 s of the gap left — before this fix it was sent into
    //  ResidentBudget, a refusal that held Join for 4 turns)
    const code = await withFetch(gw.fetch, () => main(['--gateway', GW, '--herald', HERALD, '--key', key, '--session-key', sk, '--dir', dir, '--nation', '2', '--rounds', '4', '--cadence-ms', '3000', '--min-gap-ms', '5000'],
      { print: s => lines.push(JSON.parse(s)), deps: { createObserver, stop: new AbortController(), followTries: 1, relayPendingWaitMs: 200 } }));
    assert.equal(code, 0);
    const sends = lines.filter(l => l.step === 'send').map(l => l.code);
    assert.deepEqual(sends, ['RelayPending'], JSON.stringify(sends));
    const acts = lines.filter(l => l.step === 'act').map(l => `${l.order}:${l.outcome}`);
    assert.deepEqual(acts, ['Join:not-sent', 'Join:landed'], JSON.stringify(lines.filter(l => ['act', 'send', 'quiet', 'budget'].includes(l.step))));
    assert.equal(gw.seen.joins.length, 1);
    const st = JSON.parse(readFileSync(path.join(dir, 'state.json'), 'utf8'));
    assert.deepEqual(st.failures ?? {}, {}, 'no failure counted');
  } finally { w.done(); }
});

test('Q-RPB-4 ★(a): OperatorLowFunds, RateLimited, and daily-cap refusals pause transport budget and set passing=true so runner adds no extra failure hold', async () => {
  for (const code of ['OperatorLowFunds', 'RateLimited', 'SponsorDailyCount']) {
    const w = tmp();
    const gw = scriptedGateway();
    const origFetch = gw.fetch;
    gw.fetch = async (url, opts) => {
      if (String(url).endsWith('/f/join')) return new Response(JSON.stringify({ code, error: code, ...(code === 'SponsorDailyCount' ? { retryAt: Math.floor(Date.now() / 1000) + 3600 } : {}) }), { status: code === 'SponsorDailyCount' ? 429 : 503, headers: { 'content-type': 'application/json' } });
      return origFetch(url, opts);
    };
    try {
      await withFetch(gw.fetch, async () => {
        const budget = createBudget({ dir: w.d, minGapMs: 0 });
        const { t } = await transportFor(gw, w.d, { budget });
        const res = await t.send(JOIN, signedLog());
        assert.equal(res.outcome, 'refused', code);
        assert.equal(res.code, code);
        assert.equal(res.passing, true, code + ' must set passing=true so runner adds no failure hold');
        assert.ok(budget.view().pausedUntilMs > Date.now(), code + ' must pause transport budget');
      });
    } finally { w.done(); }
  }
});
