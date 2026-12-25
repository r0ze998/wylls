// The READ side of the war-round results (round-results.mjs): everything the judge needs, read from a PUBLIC devnet
// RPC with no key, no signature and no write (r0ze 2026-12-07 00:17, inbox 2026-12-07-0017-r0ze-round-results-script.md).
//
//   rpc        `rpcClient({url})`: JSON-RPC over https to a host that names devnet (mainnet / testnet refused), an
//              allow-list of READ methods only (the readonly-guard's list; sendTransaction & co. are refused before any
//              request), the cluster's genesis hash checked against devnet's before the first read, a gap between calls
//              and a back-off on 429 / 503 (the public RPC allows ≈ 10 calls per method per 10 s). `--record DIR` keeps
//              every exchange (fixtures), `--replay DIR` answers from them with no network at all.
//   snapshot   the Season (genesis, bell length), the Clock (the chain's bell now), every legacy Province and every wide
//              Province of the season (two getProgramAccounts), every Citizen (one more): the keeps, who holds them, since
//              when, their capture generation and per-nation capture counters, the provinces' resolved bells.
//   captures   a LEGACY keep capture is a CONQUEST record (PS2 kind 82, event KEEP_TAKEN: bell, from, to, the donor host)
//              and a KEEP record (kind 84: the new generation) in the log of the resolve transaction that took it
//              (achievements.mjs reads the same records). Only keeps whose capture generation is not 0 and whose
//              `since_bell` is at or after the round's start can have been taken since the start, so only their
//              Province's transaction history is read, newest first, back to the round's first bell's time. A WIDE keep's
//              resolve logs digests only (PSW1 `WIDE_RESOLVE`): its capture is read from the account (holder, since,
//              gen, last_taken_from, and the territory captor record), so only its LAST capture is known (flagged).
//
// Nothing here opens a key file, signs or sends; the only network is the one RPC URL given.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { encode as base58 } from '../../client/src/base58.mjs';
import { FrontierAddresses } from '../../client/src/frontier/addresses.mjs';
import { decodeAccount } from '../../client/src/frontier/codec.mjs';
import { coordOfSortKey, decodeWideHoldingBytes, wideHoldingAddress } from '../../../permutation-server/web/frontier/fwide.mjs';
import { wideProvinceAddress } from '../../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { ringPosition } from '../../../permutation-server/web/frontier/map/wide.mjs';
import { conquestEvents, Deriver, KEEP_SITE, KEEP_TAKEN, recordsOf } from './achievements.mjs';
import { chainReader } from './local-play-world-goals.mjs';
import { FIRST_WIDE_RING, readWideProvince, WP } from './wide-flags.mjs';

/** The public devnet's genesis hash (scripts/devnet/readonly-guard.mjs DEVNET_GENESIS). */
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
/** The default RPC: the free public devnet endpoint (no key, no account). */
export const DEFAULT_RPC = 'https://api.devnet.solana.com';
/** World 3 (devnet, live since 2026-11-26): the program and the on-chain season id. */
export const WORLD3 = Object.freeze({ programId: 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr', seasonId: '3' });
/** The READ methods this reader calls (a subset of the readonly-guard's allow-list). Anything else is refused locally. */
export const READ_METHODS = Object.freeze(['getGenesisHash', 'getAccountInfo', 'getMultipleAccounts', 'getProgramAccounts', 'getSignaturesForAddress', 'getTransaction']);
/** Wide Province / legacy Province magics and the offsets of the v2 Province fields read here (frontier-abi v2/layout/province.rs). */
export const PROVINCE_MAGIC = 'PSF1PROV';
export const OFF = Object.freeze({ N_ENTRIES: 120, KEEPS_TAKEN_BY: 4644, WIDE_SORT_KEY: WP.TRAILER + 36, WIDE_CAPTOR: WP.TRAILER + 104 });
export const NO_FACTION = 255;
const KEEP_FLAG_HEARTLAND = 1;

/**
 * Refuses an RPC URL that could carry a credential or reach anything but a public devnet RPC: https only; the HOST must
 * name devnet (not only the path) and not mainnet / testnet; no user:password, no query, no fragment, and no path
 * segment that looks like a key (20+ letters, digits, '-' or '_'). Errors name the host only, never the URL.
 */
export function checkRpcUrl(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error('--rpc: not a URL'); }
  const host = u.hostname;
  if (u.protocol !== 'https:') throw new Error(`--rpc ${host}: https only`);
  if (/mainnet|testnet/i.test(`${host}${u.pathname}`) || host === 'api.solana.com') throw new Error(`--rpc ${host}: refused (not devnet)`);
  if (!/(^|[.-])devnet([.-]|$)/i.test(host)) throw new Error(`--rpc ${host}: the host must name devnet`);
  if (u.username || u.password || u.search || u.hash || u.pathname.split('/').some(seg => /^[A-Za-z0-9_-]{20,}$/.test(seg)))
    throw new Error(`--rpc ${host}: no credentials, query or key-like path in the URL (this tool uses a public RPC only)`);
  return u;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const exchangeKey = (method, params) => createHash('sha256').update(JSON.stringify([method, params])).digest('hex').slice(0, 24);

/**
 * A read-only JSON-RPC caller `call(method, params) → result`. Exactly one of `url` (live) or `replay` (a directory of
 * recorded exchanges) is used. `record`: a directory to write each live exchange to (`<method>-<hash>.json`).
 * `slim`: getTransaction results are recorded as `{slot, blockTime, meta: {err, logMessages}}` (all this reader uses).
 */
export function rpcClient({ url = null, replay = null, record = null, gapMs = 350, retries = 8, fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const stats = { calls: 0, byMethod: {}, retries: 0 };
  let genesisChecked = false, last = 0;
  if (replay) {
    const dir = replay;
    const call = async (method, params) => {
      if (!READ_METHODS.includes(method)) throw new Error(`refused: ${method} is not a read method`);
      const f = path.join(dir, `${method}-${exchangeKey(method, params)}.json`);
      let j;
      try { j = JSON.parse(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : gunzipSync(fs.readFileSync(`${f}.gz`)).toString('utf8')); } catch { throw Object.assign(new Error(`replay: no recorded ${method} ${JSON.stringify(params).slice(0, 120)}`), { code: 'NotRecorded' }); }
      stats.calls += 1; stats.byMethod[method] = (stats.byMethod[method] ?? 0) + 1;
      return j.result;
    };
    return Object.assign(call, { stats, source: { kind: 'replay', dir: path.basename(dir) } });
  }
  checkRpcUrl(url);
  if (record) fs.mkdirSync(record, { recursive: true });
  const raw = async (method, params) => {
    for (let attempt = 0; ; attempt++) {
      const wait = last + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      let r, j = null;
      try {
        r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(60_000) });
        if (r.status !== 429 && r.status < 500) j = await r.json();
      } catch (e) { if (attempt >= retries) throw e; }
      if (j && !j.error) return j.result;
      if (j?.error && !/429|rate|Too many/i.test(`${j.error.code} ${j.error.message}`)) throw new Error(`rpc ${method}: ${j.error.message ?? j.error.code}`);
      if (attempt >= retries) throw new Error(`rpc ${method}: HTTP ${r?.status ?? 'error'} after ${retries} retries`);
      stats.retries += 1;
      const ra = Number(r?.headers?.get?.('retry-after'));
      const back = Number.isFinite(ra) && ra > 0 ? ra * 1000 : Math.min(30_000, 1000 * 2 ** attempt);
      log(`rpc ${method}: ${r?.status ?? 'network error'}, waiting ${back} ms`);
      await sleep(back);
    }
  };
  const call = async (method, params) => {
    if (!READ_METHODS.includes(method)) throw new Error(`refused: ${method} is not a read method`);
    if (!genesisChecked && method !== 'getGenesisHash') {
      const g = await call('getGenesisHash', []);
      if (g !== DEVNET_GENESIS) throw new Error(`the RPC's genesis ${g} is not devnet's: refused`);
      genesisChecked = true;
    }
    let result = await raw(method, params);
    if (method === 'getTransaction' && result) result = { slot: result.slot, blockTime: result.blockTime ?? null, meta: { err: result.meta?.err ?? null, logMessages: result.meta?.logMessages ?? [] } };
    stats.calls += 1; stats.byMethod[method] = (stats.byMethod[method] ?? 0) + 1;
    if (record) fs.writeFileSync(path.join(record, `${method}-${exchangeKey(method, params)}.json`), `${JSON.stringify({ method, params, result })}\n`);
    return result;
  };
  return Object.assign(call, { stats, source: { kind: 'rpc', url: new URL(url).origin } });
}

const bytesOfRow = row => Uint8Array.from(Buffer.from(row.account.data[0], 'base64'));
const seasonBytes = id => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(id)); return base58(b); };

/** A keep's fields as this reader uses them (legacy and wide alike). */
function keepOf({ kind, p, q, ring, address, k, resolvedNext, nEntries, keepsTakenBy, heartland }) {
  return {
    key: `${p},${q}`, kind, p: String(p), q: String(q), ring: Number(ring), address, tile: k.tile, holder: k.holder === NO_FACTION ? null : k.holder,
    since: k.since, gen: k.gen, lastFrom: k.lastFrom === NO_FACTION ? null : k.lastFrom, troops: k.troops, contender: k.contender === NO_FACTION ? null : k.contender,
    heartland, resolvedNext, nEntries, keepsTakenBy,
  };
}

const ktbOf = b => Array.from({ length: 6 }, (_, f) => b[OFF.KEEPS_TAKEN_BY + 2 * f] | (b[OFF.KEEPS_TAKEN_BY + 2 * f + 1] << 8));

/** The wide captor record (frontier-abi world_index/land.rs `captor_of`): `{home: {p, q}, site, gen, keepGen}` or null. */
export function captorOf(b) {
  const o = OFF.WIDE_CAPTOR;
  if (b[o] !== 1) return null;
  try {
    const { p, q } = coordOfSortKey(b.slice(o + 1, o + 18));
    return { home: { p: String(p), q: String(q) }, site: b[o + 18], gen: b[o + 19], keepGen: Buffer.from(b.subarray(o + 20, o + 24)).readUInt32LE(0) };
  } catch { return null; }
}

/**
 * One read of the world → `{season, bell, keeps, members, warnings}` (no history yet). `call`: an rpcClient.
 * Every account is checked against the address it must have (a forged copy at another address is left out).
 */
export async function readSnapshot({ call, programId = WORLD3.programId, seasonId = WORLD3.seasonId }) {
  const R = chainReader({ call, programId, seasonId: BigInt(seasonId) });
  const A = R.addresses;
  const g = await R.season();
  const bell = await R.bell();
  const profile = R.profile;
  const warnings = [];
  const keeps = [];
  const legacy = await call('getProgramAccounts', [programId, { encoding: 'base64', commitment: 'confirmed', filters: [{ memcmp: { offset: 0, bytes: base58(Buffer.from(PROVINCE_MAGIC)) } }, { memcmp: { offset: 8, bytes: seasonBytes(seasonId) } }] }]);
  for (const row of legacy ?? []) {
    let P;
    try { P = decodeAccount('Province', bytesOfRow(row), { seasonId: BigInt(seasonId), profile }); } catch { warnings.push(`legacy Province ${row.pubkey} does not decode: left out`); continue; }
    const [p, q] = [Number(P.P), Number(P.Q)];
    if (A.province(p, q) !== row.pubkey) { warnings.push(`Province ${row.pubkey} is not at (${p},${q})'s address: left out`); continue; }
    const K = P.KEEP[0];
    if (Number(K.TILE) === 0xff) continue;
    const b = bytesOfRow(row);
    keeps.push(keepOf({ kind: 'legacy', p, q, ring: P.RING, address: row.pubkey, resolvedNext: Number(P.RESOLVED_NEXT), nEntries: Number(P.N_ENTRIES), keepsTakenBy: ktbOf(b), heartland: (Number(K.FLAGS) & KEEP_FLAG_HEARTLAND) !== 0,
      k: { tile: Number(K.TILE), holder: Number(K.HOLDER), since: Number(K.SINCE_BELL), gen: Number(K.GEN), lastFrom: Number(K.LAST_TAKEN_FROM), troops: Number(K.TROOPS), contender: Number(K.CONTENDER) } }));
  }
  const wide = await call('getProgramAccounts', [programId, { encoding: 'base64', commitment: 'confirmed', filters: [{ dataSize: WP.SIZE }, { memcmp: { offset: 0, bytes: base58(Buffer.from(WP.MAGIC)) } }, { memcmp: { offset: 8, bytes: seasonBytes(seasonId) } }] }]);
  for (const row of wide ?? []) {
    const b = bytesOfRow(row);
    let w, p, q;
    try {
      w = readWideProvince(b, { seasonId: String(seasonId) });
      ({ p, q } = coordOfSortKey(b.slice(OFF.WIDE_SORT_KEY, OFF.WIDE_SORT_KEY + 17)));
    } catch (e) { warnings.push(`wide Province ${row.pubkey}: ${e.code ?? e.message}: left out`); continue; }
    if (wideProvinceAddress(A.season, programId, p, q) !== row.pubkey) { warnings.push(`wide Province ${row.pubkey} is not at (${p},${q})'s address: left out`); continue; }
    if (!w.keep) continue;
    const k = { ...w.keep, contender: b[WP.KEEP + 2] };
    const ring = Number(ringPosition(p, q).ring);
    if (ring < FIRST_WIDE_RING) { warnings.push(`wide Province ${row.pubkey} inside the legacy disk: left out`); continue; }
    keeps.push({ ...keepOf({ kind: 'wide', p, q, ring, address: row.pubkey, k, resolvedNext: w.resolvedNext, nEntries: b[OFF.N_ENTRIES], keepsTakenBy: ktbOf(b), heartland: (k.flags & KEEP_FLAG_HEARTLAND) !== 0 }), captor: captorOf(b) });
  }
  keeps.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'legacy' ? -1 : 1) || cmpBig(a.p, b.p) || cmpBig(a.q, b.q));
  const members = await R.members();
  return {
    season: { programId, seasonId: String(seasonId), seasonAddress: A.season, genesisTs: g.ts, bellSecs: g.bellSecs, profile },
    bell, keeps, members, warnings, reader: R,
  };
}
const cmpBig = (a, b) => { const x = BigInt(a), y = BigInt(b); return x === y ? 0 : x < y ? -1 : 1; };

/**
 * The legacy keep captures of one Province from its transaction history, newest first back to `fromTs` (unix):
 * `{captures: [{bell, from, to, donor, garrison, gen, signature, slot}], txs, complete}`. `complete`: the walk reached
 * a transaction older than `fromTs` or the account's first transaction (nothing of the window is missing).
 */
export async function legacyCapturesOf({ call, address, p, q, fromTs, pageLimit = 1000, maxTxs = 5000 }) {
  const captures = [];
  let before = null, txs = 0, complete = false;
  for (;;) {
    const sigs = (await call('getSignaturesForAddress', [address, { limit: pageLimit, commitment: 'confirmed', ...(before ? { before } : {}) }])) ?? [];
    for (const s of sigs) {
      if (s.blockTime !== null && s.blockTime !== undefined && s.blockTime < fromTs) { complete = true; break; }
      if (s.err) continue;
      if (++txs > maxTxs) throw new Error(`more than ${maxTxs} transactions on ${p},${q} in the window: refused (the reader's maxTxs limit; read a shorter window or right after the round)`);
      const t = await call('getTransaction', [s.signature, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }]);
      if (!t || t.meta?.err) continue;
      const recs = recordsOf(t.meta?.logMessages ?? []);
      recs.forEach((r, i) => {
        if (r.name !== 'CONQUEST' || r.p !== p || r.q !== q) return;
        const ev = conquestEvents(r).find(e => e.site === KEEP_SITE && e.code === KEEP_TAKEN);
        if (!ev) return;
        const k = recs.slice(i + 1).find(x => x.name === 'KEEP' && x.p === p && x.q === q && x.holder === ev.faction && x.from === ev.progress);
        captures.push({ bell: r.bell, from: ev.progress === NO_FACTION ? null : ev.progress, to: ev.faction, donor: String(r.donor_host_id), garrison: r.keep_troops, gen: k ? k.gen : null, signature: s.signature, slot: t.slot });
      });
    }
    if (complete || sigs.length < pageLimit) { complete = true; break; }
    before = sigs.at(-1).signature;
  }
  // (one capture per (bell): a record read twice — the same transaction in two pages — is one capture)
  const seen = new Set();
  const out = captures.filter(c => { const k = `${c.bell}:${c.to}:${c.from}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a.bell - b.bell || a.slot - b.slot);
  return { captures: out, txs, complete };
}

/** The owner `{wallet, citizen, nation}` of a wide captor's home village (wide Holding or legacy Holding), or null. */
async function ownerOfCaptor({ call, A, programId, seasonId, profile, captor }) {
  const { p, q } = captor.home;
  const ring = Number(ringPosition(BigInt(p), BigInt(q)).ring);
  const acct = async a => { const v = (await call('getAccountInfo', [a, { encoding: 'base64', commitment: 'confirmed' }]))?.value; return v ? Uint8Array.from(Buffer.from(v.data[0], 'base64')) : null; };
  try {
    let citizen;
    if (ring >= FIRST_WIDE_RING) {
      const h = decodeWideHoldingBytes(await acct(wideHoldingAddress(A.season, programId, BigInt(p), BigInt(q), captor.site)));
      if (h.identity.generation !== captor.gen) return null;
      citizen = base58(h.identity.ownerCitizenBytes);
    } else {
      const H = decodeAccount('Holding', await acct(A.holding(Number(p), Number(q), captor.site)), { seasonId: BigInt(seasonId), profile });
      if (Number(H.GEN) !== captor.gen) return null;
      citizen = base58(H.OWNER_CITIZEN);
    }
    const C = decodeAccount('Citizen', await acct(citizen), { seasonId: BigInt(seasonId), profile });
    const wallet = base58(C.WALLET);
    return A.citizen(wallet) === citizen ? { wallet, citizen, nation: Number(C.FACTION) } : null;
  } catch { return null; }
}

/**
 * Everything the judge needs for a round `[start, end]` → `{season, bell, keeps, members, history, warnings, reads}`.
 * `history[key]`: `{captures, source: 'conquest-log' | 'account', complete, scanned}` for every keep that may have
 * changed hands since `start`; keeps not listed were not taken at or after `start` (their capture generation is 0 or
 * their last capture is older than the round). `scanAll`: read every non-heartland legacy keep's history even when the
 * account says it was not taken (an audit of the account against the log; also how the fixtures were recorded).
 */
export async function readRound({ call, programId = WORLD3.programId, seasonId = WORLD3.seasonId, start, end, scanAll = false, log = () => {} }) {
  const snap = await readSnapshot({ call, programId, seasonId });
  const { season } = snap;
  const A = snap.reader.addresses;
  // (one turn early: a capture at start − 1 resolved inside that turn still leaves since = start, permutation-rules keep.rs take: since = b + 1)
  const fromTs = season.genesisTs + Math.max(0, start - 1) * season.bellSecs;
  const history = {};
  const deriver = new Deriver({ io: snap.reader.io, addresses: A, profile: season.profile });
  for (const k of snap.keeps) {
    if (k.heartland) continue;
    if (k.kind === 'legacy') {
      const maybe = k.gen > 0 && k.since >= start;
      if (!maybe && !scanAll) continue;
      log(`history of ${k.key} (gen ${k.gen}, since ${k.since})`);
      const h = await legacyCapturesOf({ call, address: k.address, p: Number(k.p), q: Number(k.q), fromTs });
      for (const c of h.captures) {
        const o = c.donor !== '0' ? await deriver.ownerOfHost(BigInt(c.donor)) : null;
        c.captor = o ? { wallet: o.wallet, citizen: o.citizen, nation: o.nation } : null;
      }
      history[k.key] = { source: 'conquest-log', complete: h.complete, scanned: h.txs, captures: h.captures };
    } else if (k.gen > 0 && k.since >= start) {
      // (a wide keep: only its last capture, from the account; `since` = the capture's bell + 1)
      const owner = k.captor && k.captor.keepGen === k.gen ? await ownerOfCaptor({ call, A, programId, seasonId, profile: season.profile, captor: k.captor }) : null;
      history[k.key] = { source: 'account', complete: false, scanned: 0,
        captures: [{ bell: k.since - 1, from: k.lastFrom, to: k.holder, donor: null, garrison: k.troops, gen: k.gen, signature: null, slot: null, captor: owner }] };
    }
  }
  delete snap.reader;
  return { ...snap, start, end, history, reads: { ...call.stats, source: call.source } };
}
