// THE OPERATOR'S GATEWAY OF THE SIMULATED WORLD 4, SCRIPTED (launch-lane3, 2026-12-25): what an AI resident talks to in the
// march test (test/frontier-ai-march.test.mjs) and in the play (../w4-play.screen.mjs). It asks of a march what the operator's gateway
// asks and hands it to the world (world.mjs). KEY-FREE: no key is made and nothing signs. A resident's and the payer's
// signatures are fixed stand-ins, so this gateway compares the message byte for byte and no signature (the real
// gateway's flow is test/web-frontier-guest-march.test.mjs's, and the player's in the play).
import assert from 'node:assert/strict';
import { GENESIS_TS, RULESET_HASH, TIP } from './world.mjs';
import { sha256 } from '../../../permutation-server/web/sdk/sha256.mjs';
import { decode, encode } from '../../../permutation-server/web/sdk/base58.mjs';
import { parseTransaction, wireTransaction } from '../../../permutation-server/web/sdk/solana-tx.mjs';
import { accountsFor, buildShape } from '../../../permutation-server/web/frontier/fplay.mjs';
import { localActIntentOf, localActMessage, DEVNET_ACT_NAMES } from '../../../permutation-server/web/frontier/flocalplay-act.mjs';
import { sponsoredActMessage, DEVNET_SPONSORED_ACT_COMMANDS, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_MARCH_COMMANDS, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA } from '../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { localMarchIntent, localMarchMessage } from '../../src/frontier/local-play-march.mjs';
import { DEVNET_INFO_SCHEMA, operatorDay } from '../../../workstreams/13-citizens/resident/devnet/transport.mjs';

export const HOST = 'https://w4.example', GATEWAY = `${HOST}/gw`;
const text = s => new TextEncoder().encode(s);
/** An address that names `s` and belongs to no key. */
export const address = s => encode(sha256(text(s)));
/** 64 bytes that name `who` and the message: no signature, and nothing takes it for one. */
export const standIn = (who, bytes) => Uint8Array.from([...sha256(text(who), bytes), ...sha256(bytes, text(who))]);
/** What the residents' transport.mjs takes for a wallet or a session key, and is none: `address`, and those 64 bytes for a message — without `who` nothing at all, it must not be asked. */
export const noKey = (address, who = null) => ({ address, signMessage: bytes => (who === null ? assert.fail(`${address} is asked for a signature`) : standIn(who, bytes)) });

/** `over` (changed by a test): `marches`, `perWallet`, `perDay`, `refuse(body)` and `context(body)` (the read before a send) → `{status, code, headers?, …}`, `lose`: 'after' | 'before' the send, `goals`: the judge's answer (null: no such route). */
export function operatorOf(w, clock) {
  const over = { marches: true, perWallet: 20, perDay: 200, refuse: null, context: null, lose: null, goals: null }, payer = address('the operator\'s pool payer'), seen = { info: 0, contexts: 0, goals: 0, marches: [], tx: [], herald: [] }, used = new Set(), landed = new Map();
  let n = 0;
  const height = () => 1_000_000 + Math.floor((clock.t - GENESIS_TS) * 2.5), day = () => operatorDay(clock.t * 1000);
  const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } }), no = (status, code, { headers, ...more } = {}) => json(status, { code, error: code, ...more }, headers);
  const counted = (d, wallet = null) => seen.marches.filter(m => m.taken && m.day === d && (wallet === null || m.wallet === wallet)).length;
  function march(body) {
    if (!over.marches) return no(403, 'SponsorMarchOff');
    const wire = Buffer.from(body.transaction_b64, 'base64'), tx = parseTransaction(wire), row = { wallet: body.wallet, body, tx, turn: w.turn(), at: clock.t, day: day().day, taken: false };
    seen.marches.push(row);
    assert.deepEqual(Object.keys(body).sort(), ['fields', 'name', 'schema', 'subject', 'transaction_b64', 'wallet']); assert.equal(body.schema, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA);
    assert.ok(wire.length <= 1232); assert.equal(tx.header.numRequiredSignatures, 2);
    const [fee, session] = tx.accountKeys;
    assert.equal(fee, payer, 'the operator\'s payer pays the fee'); assert.notEqual(session, body.wallet, 'the wallet never signs a march');
    // (the gateway's own rebuild of the message, byte for byte)
    const walletMessage = localMarchMessage(localMarchIntent({ name: body.name, subject: body.subject, fields: body.fields }), { program: w.program, season: w.address, seasonId: w.seasonId, wallet: body.wallet, rulesetHash: RULESET_HASH }, tx.recentBlockhash);
    assert.deepEqual(Buffer.from(tx.message), Buffer.from(sponsoredActMessage(walletMessage, { programId: w.program, wallet: body.wallet, session, feePayer: payer })));
    assert.deepEqual(Buffer.from(tx.signatures[0]), Buffer.alloc(64), 'the payer\'s signature is left to the operator');
    const refused = over.refuse?.(body);
    if (refused) { const { status, code, ...more } = refused; return no(status, code, more); }
    if (body.fields.tip !== String(TIP)) return no(403, 'SponsorMarchTip', { detail: { tip_min: String(TIP) } });
    if (counted(row.day, body.wallet) >= over.perWallet) return no(429, 'SponsorMarchWalletLimit', { retryAt: day().endsAtMs / 1000 });
    if (counted(row.day) >= over.perDay) return no(429, 'SponsorMarchDailyCount', { retryAt: day().endsAtMs / 1000 });
    const id = encode(sha256(tx.message));
    if (used.has(id)) return no(409, 'LocalMarchMessageUsed');
    const dry = w.dry(wire);
    if (dry.err) return no(422, 'LocalActRejected', { detail: { err: dry.err } });
    used.add(id); row.taken = true;
    if (over.lose === 'before') throw new TypeError('fetch failed');
    const signed = wireTransaction(tx.message, { [payer]: standIn('payer', tx.message), [session]: tx.signatures[1] }), r = w.submit(signed);
    row.signature = r.signature; landed.set(r.signature, r.err ? 'failed' : 'landed');
    if (over.lose === 'after') throw new TypeError('fetch failed');
    const root = Buffer.from(sha256(Buffer.from(body.fields.commit, 'hex'), sha256(Buffer.from(body.fields.seal, 'hex')))).toString('hex');
    return json(200, { status: 'submitted', name: 'Depart', signature: r.signature, sponsored: true, ct_hash: Buffer.from(sha256(Buffer.from(body.fields.seal, 'hex'))).toString('hex'), seal_root: root });
  }
  const nextHash = () => address(`blockhash ${++n}`);
  async function fetch(url, init = {}) {
    const u = new URL(String(url)), p = u.pathname;
    assert.equal(u.origin, HOST, `${u.origin}: nothing outside the simulated world is asked`);
    if (!p.startsWith('/gw/')) { seen.herald.push(p); const r = w.herald(p, u.search); return r ? (r.json ? json(200, r.json) : new Response(r.bytes)) : no(404, 'NotFound'); }
    const body = init.body ? JSON.parse(init.body) : null, g = p.slice(3);
    if (g === '/f/devnet-play/act/context' && body?.schema === DEVNET_INFO_SCHEMA) {
      seen.info++;
      return json(200, { schema: DEVNET_INFO_SCHEMA, cluster: 'devnet', program: w.program, season: w.address, season_id: w.seasonId, ruleset_hash: RULESET_HASH, commands: [...DEVNET_ACT_NAMES], join: { sponsored: true }, first_village: { sponsored: true },
        actions: { sponsored: true, commands: [...DEVNET_SPONSORED_ACT_COMMANDS] }, marches: over.marches ? { sponsored: true, commands: [...DEVNET_SPONSORED_MARCH_COMMANDS], tip: 'minimum' } : { sponsored: false, commands: [] } });
    }
    if (g === '/f/devnet-play/act/context' && body?.schema === DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA) {
      seen.contexts++;
      const refused = over.context?.(body);
      if (refused) { const { status, code, ...more } = refused; return no(status, code, more); }
      return json(200, { wallet: body.wallet, blockhash: { hash: nextHash(), last_valid_block_height: String(height() + 150), context_slot: String(w.herald('/h/status').json.live[0]) }, fee_payer: payer, fee: '10000' });
    }
    if (g === '/f/devnet-play/march/sponsored' && init.method === 'POST') return march(body);
    if (g.startsWith('/f/tx/')) { const s = decodeURIComponent(g.slice(6)); seen.tx.push(s); return json(200, { state: landed.get(s) ?? 'pending', slot: 9 }); }
    if (g === '/f/sponsor/join') return json(200, { on: true, available: true });
    if (g === '/f/goals/state') { seen.goals++; return over.goals ? json(200, over.goals) : no(404, 'NotFound'); }
    return no(404, 'NotFound');
  }
  return { over, seen, payer, nextHash, fetch };
}

/** How a resident's other orders (Build, Train, …) reach the world without a signature: → `act(order, {onSigned}, world)` of resident.mjs. */
export function actsOf({ w, op, name, wallet, session, acts = [] }) {
  return async (order, { onSigned }, world) => {
    const intent = localActIntentOf(order.name, order.v, order.fields, wallet.address);
    const message = sponsoredActMessage(localActMessage(intent, world.identity, RULESET_HASH, op.nextHash(), world.lane), { programId: w.program, wallet: wallet.address, session: session.address, feePayer: op.payer });
    const own = standIn(name, message);
    await onSigned(encode(own));
    const r = w.submit(wireTransaction(message, { [op.payer]: standIn('payer', message), [session.address]: own }));
    acts.push({ name: order.name, turn: r.turn, code: r.code });
    return { outcome: r.err ? 'failed' : 'landed', code: r.code, signature: encode(own), detail: null };
  };
}

/** How a resident's order key gets a later end in the world without a signature: the SetSession of the page's own builder. → `renew(end)` of resident.mjs. */
export function renewalOf({ w, op, name, wallet, session, asked = [] }) {
  return async end => {
    const { message } = buildShape({ programId: w.program, name: 'SetSession', accounts: accountsFor('SetSession', { addresses: w.A, wallet: wallet.address, profile: 2 }), fields: { session: decode(session.address), expiry: BigInt(end) }, feePayer: op.payer, blockhash: op.nextHash(), profile: 2 });
    const r = w.submit(wireTransaction(message, { [op.payer]: standIn('payer', message), [wallet.address]: standIn(name, message) }));
    asked.push({ turn: r.turn, end, code: r.code });
    return { outcome: r.err ? 'failed' : 'landed', code: r.code, detail: null };
  };
}
