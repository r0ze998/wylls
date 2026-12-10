// A scripted world for the AI General arena tests (test/frontier-arena-*.test.mjs): the achievements.mjs fixture's
// records — Citizen / Holding / Province accounts, CONQUEST and TRANSIT_SETTLED log records — for ONE General `gen`
// (nation 0) that captured the keep of (4,-1) at bell 228 and reinforces it with 394 troops. Plus a JSON-RPC + herald
// stand-in over the same records (`fetch`), so the command line's reads are exercised without a node. No key, no chain.
import { randomBytes } from 'node:crypto';
import { encode, decode } from '../../../permutation-server/web/sdk/base58.mjs';
import { concat, toBase64, u32le, u64le } from '../../client/src/bytes.mjs';
import { FrontierAddresses, hostId } from '../../client/src/frontier/addresses.mjs';
import { encodeAccount } from '../../client/src/frontier/codec.mjs';
import { Deriver, KEEP_SITE, KEEP_TAKEN } from '../../src/frontier/achievements.mjs';

export const SEASON_ID = 7n;
const log = body => `Program data: UFMy ${toBase64(body)}`;
const i32 = v => u32le(v < 0 ? v + 2 ** 32 : v);
function conquest({ p, q, bell, donor, holder, troops = 400 }) {
  const ev = new Uint8Array(56); ev.set([KEEP_SITE, KEEP_TAKEN, holder, 5], 0);
  return concat([1, 82], u32le(bell), i32(p), i32(q), u32le(bell), [1], ev, new Uint8Array(32), [holder, 255, 0], u32le(troops), u64le(donor), [0], new Uint8Array(14), [0]);
}
const settled = ({ host, bell, troops }) => concat([1, 34], u32le(bell), u64le(host), [1, 0], u32le(troops), new Uint8Array(8 * 8 + 64), [0]);

export function arenaWorld({ program = encode(randomBytes(32)) } = {}) {
  const A = new FrontierAddresses({ programId: program, seasonId: SEASON_ID });
  const accounts = new Map(), txs = new Map(), history = new Map(), keeps = new Map();
  const io = { account: async a => accounts.get(a) ?? null, transaction: async s => txs.get(s) ?? null, signatures: async a => history.get(a) ?? [], keep: async (p, q) => keeps.get(`${p},${q}`) ?? null };
  const member = (p, q, site, faction) => {
    const wallet = encode(randomBytes(32)), citizen = A.citizen(wallet);
    accounts.set(citizen, encodeAccount('Citizen', { SEASON_ID, WALLET: decode(wallet), FACTION: faction }, { profile: 2 }));
    accounts.set(A.holding(p, q, site), encodeAccount('Holding', { SEASON_ID, P: p, Q: q, SITE: site, GEN: 0, OWNER_CITIZEN: decode(citizen) }, { profile: 2 }));
    return { wallet, citizen, host: seq => hostId(p, q, site, 0, seq), holding: A.holding(p, q, site) };
  };
  const gen = member(3, 0, 2, 0);
  txs.set('sigCap', { err: null, slot: 1, logs: [log(conquest({ p: 4, q: -1, bell: 228, donor: gen.host(0), holder: 0 }))] });
  txs.set('sigArr', { err: null, slot: 1, logs: [log(settled({ host: gen.host(1), bell: 161, troops: 394_395 }))] });
  history.set(gen.holding, ['sigArr']);
  keeps.set('4,-1', { captures: [{ bell: 228, from: 5, to: 0, donor: String(gen.host(0)), sig: 'sigCap' }] });
  accounts.set(A.province(4, -1), encodeAccount('Province', { SEASON_ID, P: 4, Q: -1, N_ENTRIES: 1,
    KEEP: [{ TILE: 10, HOLDER: 0, CONTENDER: 255, TROOPS: 500, SINCE_BELL: 229 }],
    ENTRIES: [{}, { ID: gen.host(1), FACTION: 0, TILE: 10, STATE: 1, TROOPS: 394_395 }] }, { profile: 2 }));
  // the Frontier record: five rings opened (bytes 64–65), so (4,-1) is read
  const fr = new Uint8Array(80); fr[64] = 5; accounts.set(A.frontier, fr);
  const deriver = () => new Deriver({ io, addresses: A, profile: 2 });
  /** A JSON-RPC node + herald stand-in over the same records: `fetch(url, init)`. */
  const fetch = async (url, init = {}) => {
    const reply = (v, status = 200) => ({ ok: status === 200, status, json: async () => v });
    const u = new URL(url);
    if (u.pathname.startsWith('/h/keep/')) { const k = keeps.get(decodeURIComponent(u.pathname.slice(8, -5))); return k ? reply(k) : reply({}, 404); }
    const { id, method, params } = JSON.parse(init.body);
    const ok = result => reply({ jsonrpc: '2.0', id, result });
    if (method === 'getAccountInfo') { const b = accounts.get(params[0]); return ok({ context: { slot: 9 }, value: b ? { data: [toBase64(b), 'base64'], owner: program } : null }); }
    if (method === 'getTransaction') { const t = txs.get(params[0]); return ok(t ? { slot: t.slot, meta: { err: t.err, logMessages: t.logs } } : null); }
    if (method === 'getSignaturesForAddress') return ok((history.get(params[0]) ?? []).map(signature => ({ signature })));
    return reply({ jsonrpc: '2.0', id, error: { message: `no ${method}` } });
  };
  return { program, A, accounts, txs, keeps, gen, io, deriver, fetch };
}

/**
 * (Q-AIM-17) A passed smoke match for a test: a card of the General's CURRENT version marked as checked (tier A, one
 * action) — what `ai-general.mjs smoke-pass` records after re-checking a real card against the world's node.
 */
export async function passSmoke(reg, id, now = 0) {
  const { buildCard } = await import('../../src/frontier/arena/record.mjs');
  const { recordSmoke } = await import('../../src/frontier/arena/generals.mjs');
  const g = reg.generals?.[id];
  if (!g) return null;
  const card = buildCard({ general: g, match: { world: `smoke-${id}-v${g.version}`, nation: 0, smoke: true }, fairPlay: { acts: 1, timeouts: 0, noContext: 0, capped: 0, timeoutShare: 0, flagged: false } });
  return recordSmoke(reg, id, { ...card, tier: 'A', checks: { idOk: true, lines: card.lines.map(() => ({ ok: true, problems: [] })) } }, { now });
}
/** passSmoke, then admit (the order an operator runs them in). */
export async function admitAfterSmoke(reg, id, opts) {
  const { admitGeneral } = await import('../../src/frontier/arena/generals.mjs');
  await passSmoke(reg, id, opts?.now ?? 0);
  return admitGeneral(reg, id, opts);
}
