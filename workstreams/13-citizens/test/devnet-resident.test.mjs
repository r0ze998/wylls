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
import { createDevnetTransport, discoverDevnet, createBudget, createSigMap, worstOf, operatorDay, WORST_LAMPORTS, DEVNET_INFO_SCHEMA } from '../resident/devnet/transport.mjs';
import { main, parseArgs, HARD_LIMITS } from '../resident/devnet/client.mjs';
import { createKeyFile } from '../../03-composability/mcp/examples/external-resident/key.mjs';
import { settled, storesAt } from '../resident/local/brain.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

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

test('DR5 the resident\'s OWN daily limits: sends, lamports (operator worst case) and the gap; kept across a restart; the day is the operator\'s (JST)', () => {
  const w = tmp();
  try {
    let now = Date.UTC(2026, 11, 7, 10, 0, 0);
    const b = createBudget({ dir: w.d, maxSends: 3, maxLamports: WORST_LAMPORTS.Join + WORST_LAMPORTS.village + WORST_LAMPORTS.act, minGapMs: 1000, now: () => now });
    assert.equal(b.check(WORST_LAMPORTS.Join), null); b.spend(WORST_LAMPORTS.Join);
    assert.match(b.check(WORST_LAMPORTS.village).why, /gap/); now += 1000;
    b.spend(WORST_LAMPORTS.village); now += 1000;
    b.spend(WORST_LAMPORTS.act); now += 1000;
    assert.match(b.check(WORST_LAMPORTS.act).why, /3 operator-paid sends/);
    const again = createBudget({ dir: w.d, maxSends: 10, maxLamports: WORST_LAMPORTS.Join + WORST_LAMPORTS.village + WORST_LAMPORTS.act, minGapMs: 1000, now: () => now });
    assert.match(again.check(WORST_LAMPORTS.act).why, /lamports/, 'a restart keeps the day\'s count');
    now = operatorDay(now).endsAtMs;   // JST midnight
    assert.equal(again.check(WORST_LAMPORTS.act), null, 'the next operator day starts afresh');
    assert.equal(new Date(operatorDay(Date.UTC(2026, 11, 7, 14, 59)).endsAtMs).toISOString(), '2026-12-07T15:00:00.000Z');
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

test('DR8 discovery refuses a gateway whose operator does not pay the whole start, another program, or another cluster', async () => {
  for (const [opts, want] of [[{ join: false }, /Join/], [{ village: false }, /first village/], [{ acts: false }, /village acts/]]) {
    const gw = scriptedGateway(opts);
    await withFetch(gw.fetch, async () => {
      await assert.rejects(discoverDevnet({ gateway: GW, wallet: testKey().address }), e => e.code === 'DevnetNotOperatorPaid' && want.test(e.message));
    });
  }
  const gw = scriptedGateway();
  await withFetch(gw.fetch, async () => {
    await assert.rejects(discoverDevnet({ gateway: GW, wallet: testKey().address, expect: { program: SEASON } }), e => e.code === 'DevnetGatewayWrong');
    const ok = await discoverDevnet({ gateway: GW, wallet: testKey().address, expect: { program: PROGRAM, season: SEASON } });
    assert.deepEqual([...ok.acts], ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim']);
  });
});

test('DR9 worstOf: the operator\'s worst-case count per order; null for what the operator does not pay', () => {
  assert.equal(worstOf({ name: 'Join' }), 2_610_960);
  assert.equal(worstOf({ name: 'PlaceHome' }), 7_162_640);
  assert.equal(worstOf({ name: 'FileTicket' }, { holding: true }), null);
  assert.equal(worstOf({ name: 'Muster' }), 10_000);
  assert.equal(worstOf({ name: 'Depart' }), null);
});

test('DR10 the client\'s arguments: https or loopback only, two different key files, its own hard ceilings', () => {
  const base = ['--gateway', GW, '--herald', HERALD, '--key', '/tmp/a.json', '--session-key', '/tmp/b.json', '--dir', '/tmp/ws13-dr10'];
  const o = parseArgs(base);
  assert.equal(o.maxSendsDay, 48); assert.equal(o.maxLamportsDay, 20_000_000); assert.equal(o.minGapMs, 20_000);
  assert.equal(parseArgs([...base.slice(0, 2), '--herald', 'http://127.0.0.1:41591/', ...base.slice(4)]).herald, 'http://127.0.0.1:41591');
  assert.throws(() => parseArgs(['--gateway', 'http://devnet.example/gw', ...base.slice(2)]), /https/);
  assert.throws(() => parseArgs([...base.slice(0, 6), '--session-key', '/tmp/a.json', ...base.slice(8)]), /two different files/);
  assert.throws(() => parseArgs([...base, '--max-sol-day', String(HARD_LIMITS.maxSolDay + 0.01)]), /at most/);
  assert.throws(() => parseArgs([...base, '--max-sends-day', '201']), /1\.\.200/);
  assert.throws(() => parseArgs([...base, '--min-gap-ms', '100']), /5000/);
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
