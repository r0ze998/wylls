// The WIDE march seal's commitment alone (seal-wide.mjs re-exports both names):
//
//   commit = sha256("PS-FRONTIER-MARCH-WIDE-v1" ‖ plain136 ‖ salt)
//
// A Reveal check needs only this hash. Kept apart from seal-wide.mjs so a page that checks a reveal does not load the
// BLS12-381 pairing code (sdk/vendor/noble) that sealing needs: the page bundle keeps that code in a chunk loaded when
// a march is sealed (controller.mjs imports seal-wide.mjs dynamically). (lazy-budget)
import { sha256 } from '../sdk/sha256.mjs';
import { WIDE_PLAIN_LEN } from './fexpedition-seal.mjs';

export const DOMAIN_MARCH_WIDE = 'PS-FRONTIER-MARCH-WIDE-v1';

const fail = (code, msg = code) => { throw Object.assign(new Error(msg), { code }); };
const asBytes = (x, n, code) => {
  const b = typeof x === 'string'
    ? (/^([0-9a-f]{2})*$/.test(x) ? Uint8Array.from(x.match(/../g) ?? [], v => parseInt(v, 16)) : fail(code))
    : x instanceof Uint8Array ? Uint8Array.from(x) : fail(code);
  if (n !== undefined && b.length !== n) fail(code);
  return b;
};

/** commit = sha256("PS-FRONTIER-MARCH-WIDE-v1" ‖ plain136 ‖ salt). */
export function commitWide(plain, salt) {
  return sha256(DOMAIN_MARCH_WIDE, asBytes(plain, WIDE_PLAIN_LEN, 'PlainLength'), asBytes(salt, 32, 'SaltLength'));
}
