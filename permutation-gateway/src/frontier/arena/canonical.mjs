// AI General arena (Phase 1, local TEST worlds only): the one canonical form every digest of the arena is taken over.
// Canonical JSON = keys sorted at every depth, no whitespace, no undefined; the digest is SHA-256 of its UTF-8 bytes in
// lowercase hex. The hall page (permutation-server/web/hall/hall.mjs) repeats this exact function with Web Crypto, so a
// reader re-computes every ID it is shown (test/frontier-arena-hall-export.test.mjs holds the two equal).
import { createHash } from 'node:crypto';

export function canonical(v) {
  if (v === null || typeof v === 'number' || typeof v === 'boolean') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('canonical: non-finite number');
    return JSON.stringify(v);
  }
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'bigint') return JSON.stringify(String(v));
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (typeof v === 'object') {
    return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  throw new Error(`canonical: ${typeof v} is not JSON`);
}

export const digestHex = v => createHash('sha256').update(canonical(v), 'utf8').digest('hex');

/** Crockford base32 of the first `n` characters' worth of a hex digest (IDs people read and type: no I, L, O, U). */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function shortId(hex, n = 12) {
  let bits = '';
  for (const c of hex) bits += parseInt(c, 16).toString(2).padStart(4, '0');
  let out = '';
  for (let i = 0; i + 5 <= bits.length && out.length < n; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
