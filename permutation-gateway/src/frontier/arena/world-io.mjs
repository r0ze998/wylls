// AI General arena, Phase 1: the reads a 戦績カード rests on, over a world's node (JSON-RPC) and its herald — the same
// reader prize-settle.mjs gives achievements.mjs's Deriver (`account`, `transaction`, `signatures`, `keep`), and the
// keep Provinces of the world (the opened rings of the Frontier record). Reads only: nothing is signed or sent.
import { fromBase64 } from '../../../client/src/bytes.mjs';
import { ringOf } from '../../../client/src/frontier/addresses.mjs';
import { decodeAccount } from '../../../client/src/frontier/codec.mjs';

/** A JSON-RPC caller over `url` (`fetch` injectable): `(method, params) → result` or throws. */
export function rpcCaller(url, f = globalThis.fetch) {
  let id = 0;
  return async (method, params) => {
    const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
    const j = await r.json();
    if (j.error) throw new Error(`${method}: ${j.error.message ?? JSON.stringify(j.error)}`);
    return j.result;
  };
}

/** The Deriver's reader over `rpc` (rpcCaller) and the herald's public keep files. */
export function worldIo({ rpc, heraldUrl = null, fetch: f = globalThis.fetch }) {
  return {
    account: async address => { const r = await rpc('getAccountInfo', [address, { encoding: 'base64', commitment: 'confirmed' }]); return r?.value ? fromBase64(r.value.data[0]) : null; },
    transaction: async sig => { const t = await rpc('getTransaction', [sig, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]); return t ? { err: t.meta?.err ?? null, slot: t.slot, logs: t.meta?.logMessages ?? [] } : null; },
    signatures: async (address, limit) => (await rpc('getSignaturesForAddress', [address, { limit }]) ?? []).map(s => s.signature),
    keep: async (p, q) => { if (!heraldUrl) return null; const r = await f(`${String(heraldUrl).replace(/\/+$/, '')}/h/keep/${p},${q}.json`); return r.ok ? r.json() : null; },
  };
}

/** Every opened keep Province of the world: `[{address, province}]` (prize-settle.mjs keepProvinces, without the funds). */
export async function keepProvincesOf({ io, addresses, profile = 2 }) {
  const fr = await io.account(addresses.frontier);
  if (!fr) return [];
  const rings = fr[64] | (fr[65] << 8), out = [];
  for (let p = -rings; p <= rings; p++) for (let q = -rings; q <= rings; q++) {
    if (ringOf(p, q) >= rings) continue;
    const address = addresses.province(p, q), data = await io.account(address);
    if (!data) continue;
    const province = decodeAccount('Province', data, { seasonId: addresses.seasonId, profile });
    if (Number(province.KEEP[0].TILE) !== 0xff) out.push({ address, province });
  }
  return out;
}
