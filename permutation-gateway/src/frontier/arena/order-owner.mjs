// AI General arena, F-D2 (verify-703-delta; r0ze 2026-12-18 Q-R703-3 (a) → manager brief fix-703-fd): whose order is
// this? A General's relay is pinned to ONE wallet (its play key: actor, payer and sole signer — the ⑤B relay "holds no
// key"), and every submit route it serves carries that wallet's signed transaction in `transaction_b64`
// (depart / reveal / resident / conquest / act / march). Before the arena gate counts anything for a submit
// (the 20 s staleness window, the 40-a-day allowance, the "flagged for timeouts" share), it asks this: is the body a
// well-formed transaction whose FIRST account key (the fee payer, the first signer) is the relay's wallet and whose
// first signature verifies over the message with that key? Anything else — no body, unsigned, garbage, another
// wallet's signature, a signature that does not verify — is not this General's order: refused, never counted, never
// written to its event log. The route's own checks still run after this (the message's contents, the pins, replay):
// this is the smallest thing the gate needs, not a substitute for the route.
//
// Pure and key-free: reads the wire, verifies one ed25519 signature with node:crypto, keeps nothing.
import { createHash, createPublicKey, verify as edVerify } from 'node:crypto';
import { decode } from '../../../../permutation-server/web/sdk/base58.mjs';

/** The largest Solana packet (bytes) and its base64 length bound (as the relay routes have it). */
export const ORDER_WIRE_MAX = 1232, ORDER_B64_MAX = 1700;

const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
const shortvec = (b, o) => {
  let n = 0, s = 0;
  for (let i = 0; i < 3; i++) {
    if (o >= b.length) return null;
    const x = b[o++]; n |= (x & 0x7f) << s; s += 7;
    if (!(x & 0x80)) return [n, o];
  }
  return null;
};

/** A wallet (base58) → its ed25519 KeyObject, or null when it is not a 32-byte key. */
export function walletKeyOf(wallet) {
  try {
    const raw = decode(String(wallet));
    if (raw.length !== 32) return null;
    return { raw: Buffer.from(raw), key: createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(raw)]), format: 'der', type: 'spki' }) };
  } catch { return null; }
}

/**
 * `body` (a submit route's parsed JSON) and the relay's `wallet` (base58, or the result of walletKeyOf) →
 * `{ok: true, digest}` (sha256 hex of the signed message: the order's name for replay) or `{ok: false, why}`.
 * Legacy and versioned (v0) messages are both read: the header is after the version byte when its top bit is set.
 */
export function orderOwnerOf(body, wallet) {
  const w = typeof wallet === 'string' ? walletKeyOf(wallet) : wallet;
  if (!w) return { ok: false, why: 'no-wallet' };
  const b64 = body?.transaction_b64;
  if (typeof b64 !== 'string' || !b64 || b64.length > ORDER_B64_MAX) return { ok: false, why: 'no-transaction' };
  const wire = Buffer.from(b64, 'base64');
  if (wire.toString('base64') !== b64 || wire.length > ORDER_WIRE_MAX) return { ok: false, why: 'not-base64' };
  const sv = shortvec(wire, 0);
  if (!sv) return { ok: false, why: 'malformed' };
  const [count, at] = sv;
  if (count < 1 || count > 19 || wire.length < at + 64 * count + 4) return { ok: false, why: 'malformed' };
  const signature = wire.subarray(at, at + 64), message = wire.subarray(at + 64 * count);
  const h = message[0] & 0x80 ? 1 : 0;   // (a versioned message: one version byte before the header)
  if (h && (message[0] & 0x7f) !== 0) return { ok: false, why: 'malformed' };
  if (message.length < h + 3 + 1 + 32 || message[h] !== count) return { ok: false, why: 'malformed' };
  const keys = shortvec(message, h + 3);
  if (!keys || keys[0] < count || message.length < keys[1] + 32) return { ok: false, why: 'malformed' };
  if (!message.subarray(keys[1], keys[1] + 32).equals(w.raw)) return { ok: false, why: 'other-signer' };
  let good = false;
  try { good = edVerify(null, message, w.key, signature); } catch { good = false; }
  if (!good) return { ok: false, why: 'bad-signature' };
  return { ok: true, digest: createHash('sha256').update(message).digest('hex') };
}
