// world4-judges (owner r0ze 2026-12-18 01:00 item 5, Q-W4B-7 (a): win paths judged off chain from the chain's records —
// flag keeps, science, the marker; economy and council once they exist locally; manager decision Q-W4RD-2, inbox
// 2026-12-18-0403: a devnet research judge for world 4). WORLD 4's off-chain devnet judges. No program change, no key,
// no signature, no on-chain write, no money.
//
//   node src/frontier/devnet-world4-judges.mjs --herald http://127.0.0.1:H --rpc URL [--rpc FALLBACK_URL …] --dir D
//        [--program <world 4 program id>]   refuse a herald of another program (a world 3 herald is refused)
//        [--every-ms 300000] [--once]
//        [--cluster devnet]                 (p1-vps-migration-blockers; the VPS unit passes it) every --rpc URL is asked
//                                           getGenesisHash before its first read and is never read again when it is
//                                           another chain (mainnet-beta, testnet, …); an --rpc host naming mainnet or
//                                           testnet is refused at start. A later --rpc with an EMPTY value is "no
//                                           fallback" (the unit's ${WYLLS_RPC_FALLBACK} may be empty).
//   node src/frontier/devnet-world4-judges.mjs --replay D/archive-w4.jsonl [--print]
//
// Reads, all read only:
//   flag keeps   the herald's wide pages on loopback, exactly as the world 3 judge (devnet-world-goals.mjs readHerald,
//                wide-flags.mjs wide-flags-v1: the neutral wide keeps and Free Cities held 24 h, Q-PT-7 (b)). World 4 keeps
//                world 3's WideSetRules keep holder NeutralTerritoryV1, so the same rule judges its flag keeps.
//   science      the chain's research records (the world's PSFXWRW1 and the six nations' PSFXWRN1, one getMultipleAccounts)
//                and the Season (its genesis seed, for the marker), read from --rpc; judged by the local launcher's research
//                judge (world-research.mjs researchStep: world firsts settled once their bell closed, the science path, the
//                chronicle lines). A world first is recorded as a title and chronicle line only: its history entry carries an
//                empty SIMULATED prize (rows []), so no prize row is ever shown (real money off; titles and chronicle have
//                no win or prize effect).
//   marker       the unexplored marker (local-play-marker.mjs markerStep, the local launcher's judge): the captured wide
//                Provinces the herald already holds, decoded as Provinces, plus the inner Provinces read from the RPC (`chainReads`:
//                nothing while the outermost ring has none; the whole land, of one moment, to post it; then its own Province alone).
// The RPC may be the public node, which this world's keeper and herald use too: few calls, seconds apart, and what is refused or lost
// is asked again, that piece alone (PACE). A look may take minutes.
// The answer file keeps the world 3 judge's shape (ruleset wide-flags-v1) and adds world4, research and marker, so the devnet
// page's flag-keeps card reads it as before. The world 3 judge and its answer are untouched.
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeAccount } from '../../client/src/frontier/codec.mjs';
import { FrontierAddresses, R_MAX_HARD, ringOf } from '../../client/src/frontier/addresses.mjs';
import { decodeNationResearch, decodeResearchWorld, nationResearchAddress, researchWorldAddress, NATIONS } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { answerOf, initialState, observationOf, replay, stepFlags, readWideProvince, WIDE_FLAGS_DEFAULTS } from './wide-flags.mjs';
import { readHerald, DEFAULT_EVERY_MS } from './devnet-world-goals.mjs';
import { retryAfterMs } from './rpc-fallback.mjs';
import { RESEARCH_RULESET, researchStep, viewOf } from './world-research.mjs';
import { LOCAL_MARKER_DEFAULTS, MARKER_RULESET, markerAnswerOf, markerStep, provinceFacts } from './local-play-marker.mjs';

export const ARCHIVE_FILE = 'archive-w4.jsonl';
export const ANSWER_FILE = 'answer.json';
export const WORLD4_JUDGES = 'world4-judges-v1';
const LOOPBACK = /^http:\/\/(127\.\d{1,3}\.\d{1,3}\.\d{1,3}|localhost|\[::1\]):\d{2,5}$/;
const PROVINCE_BYTES = 4736;
const CLOCK_SYSVAR = 'SysvarC1ock11111111111111111111111111111111';

export function parseArgs(argv) {
  const o = { herald: null, rpc: null, dir: null, program: null, everyMs: DEFAULT_EVERY_MS, once: false, replay: null, print: false, cluster: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--once') o.once = true;
    else if (a === '--print') o.print = true;
    else if (a === '--herald') o.herald = String(argv[++i] ?? '').replace(/\/+$/, '');
    else if (a === '--rpc') {
      const u = String(argv[++i] ?? '').replace(/\/+$/, '');
      if (u === '' && o.rpcs?.length) continue; // an empty FALLBACK value: no fallback (never the first --rpc)
      o.rpcs = [...(o.rpcs ?? []), u]; o.rpc ??= u;
    }
    else if (a === '--cluster') o.cluster = argv[++i];
    else if (a === '--dir') o.dir = argv[++i];
    else if (a === '--program') o.program = argv[++i];
    else if (a === '--replay') o.replay = argv[++i];
    else if (a === '--every-ms') o.everyMs = Number(argv[++i]);
    else throw new Error('unknown argument ' + a);
  }
  if (o.replay) return o;
  if (!o.herald || !LOOPBACK.test(o.herald)) throw new Error('--herald must be the herald on loopback (http://127.0.0.1:PORT)');
  if (!o.rpc || !/^https?:\/\//.test(o.rpc)) throw new Error('--rpc must be the RPC URL the research records and the Season are read from');
  // v1-ops-prep: a repeated --rpc is a fallback list (primary first), tried in order on a transport failure
  // (verify-pr809) the value is never printed: a mistyped provider URL may still carry its API key
  o.rpcs.forEach((u, k) => { if (!/^https?:\/\//.test(u)) throw new Error('--rpc #' + (k + 1) + ': every --rpc must be an http(s) URL'); });
  if (new Set(o.rpcs).size !== o.rpcs.length) throw new Error('--rpc: the same URL is given twice');
  if (o.cluster !== null && o.cluster !== 'devnet') throw new Error('--cluster: only devnet is known here (omit it for a local chain)');
  if (o.cluster === 'devnet') o.rpcs.forEach((u, k) => {
    let host = ''; try { host = new URL(u).hostname.toLowerCase(); } catch { throw new Error('--rpc #' + (k + 1) + ' is not a URL'); }
    if (/mainnet|testnet/.test(host)) throw new Error('--rpc #' + (k + 1) + ': its host names another cluster; devnet only');
  });
  if (!o.dir) throw new Error('--dir is required');
  if (!Number.isInteger(o.everyMs) || o.everyMs < 10_000) throw new Error('--every-ms must be an integer >= 10000');
  return o;
}

const b64 = s => Uint8Array.from(Buffer.from(s, 'base64'));
/** The longest `Retry-After` believed. */
const LONGEST_WAIT_MS = 120_000;
/** JSON-RPC errors that say the request itself is wrong (parse error, invalid request, unknown method, invalid params). */
const WRONG_REQUEST = new Set([-32700, -32600, -32601, -32602]);

/**
 * A JSON-RPC caller that only ever reads (a method not starting with "get" is refused before it is sent).
 * `urls`: one URL or a list (primary first; v1-ops-prep RPC failover). The next URL is tried only on a TRANSPORT
 * failure of the one before — the request throws (refused, reset, 20 s timeout), an HTTP status that is not 2xx
 * (429 / 5xx), or a body that is not JSON. A JSON-RPC `error` answer is the node's answer to the read and is not
 * retried elsewhere. Safe because every call is a read (nothing can be sent twice). The error names the HTTP status
 * of each URL but never the URL itself (a provider URL may carry an API key).
 * A URL that refuses and names a time (`Retry-After`) is not asked before it, so meanwhile the next one answers at once. The
 * error says how long no URL can be asked (`waitMs`), and `final` when asking again changes nothing (chainReads `ask`).
 */
/** Devnet's genesis hash (scripts/devnet/health.mjs DEVNET_GENESIS; rpc-fallback.mjs CLUSTER_GENESIS.devnet). */
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
/**
 * (p1-vps-migration-blockers) `expectGenesis` (--cluster devnet → DEVNET_GENESIS): each URL is asked `getGenesisHash`
 * before its first read. Another hash REFUSES the URL for the life of the process (`log` says so once, by position);
 * a URL that cannot be asked now is skipped for this read and asked again at the next one. So a read never comes from
 * another cluster, whichever URL the failover reaches.
 */
export const rpcCaller = (urls, fetchImpl = globalThis.fetch, { expectGenesis = null, log = () => {}, now = Date.now } = {}) => {
  const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
  if (!list.length) throw new Error('rpcCaller needs at least one URL');
  const chain = list.map(() => (expectGenesis === null ? true : null)); // true verified, false refused, null not asked yet
  const shut = list.map(() => 0); // not asked before this time
  const refused = (k, r) => {
    const t = now(), ms = retryAfterMs(r.headers?.get?.('retry-after'), t);
    if (ms !== null) shut[k] = t + Math.min(LONGEST_WAIT_MS, ms);
    return 'HTTP ' + r.status;
  };
  const post = (url, method, params) => fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20_000) });
  const why = e => (e?.name === 'TimeoutError' ? 'timeout' : e?.name === 'SyntaxError' ? 'not JSON' : 'unreachable');
  /** null = usable; else why this URL is not asked for this read. */
  const chainProblem = async k => {
    if (chain[k] === false) return 'refused (another cluster)';
    if (shut[k] > now()) return 'asks to wait';
    if (chain[k] === true) return null;
    try {
      const r = await post(list[k], 'getGenesisHash', []);
      if (r.ok === false) return refused(k, r) + ' (genesis check)';
      const g = (await r.json())?.result;
      if (typeof g !== 'string') return 'no genesis hash';
      if (g === expectGenesis) { chain[k] = true; return null; }
    } catch (e) { return why(e) + ' (genesis check)'; }
    chain[k] = false;
    log('rpc #' + (k + 1) + ': REFUSED for the life of this process: its genesis hash is not the expected cluster; fix --rpc');
    return 'refused (another cluster)';
  };
  return async (method, params) => {
    if (!/^get/.test(method)) throw new Error('the judge only reads (' + method + ' refused)');
    const fails = [];
    for (let k = 0; k < list.length; k++) {
      let j;
      const bad = await chainProblem(k);
      if (bad) { fails.push('rpc #' + (k + 1) + ' ' + bad); continue; }
      try {
        const r = await post(list[k], method, params);
        if (r.ok === false) { fails.push('rpc #' + (k + 1) + ' ' + refused(k, r)); continue; }
        j = await r.json();
      } catch (e) { fails.push('rpc #' + (k + 1) + ' ' + why(e)); continue; }
      if (j?.error) throw Object.assign(new Error('rpc ' + method + ': ' + (j.error.message ?? j.error.code)), { final: WRONG_REQUEST.has(j.error.code) });
      return j?.result;
    }
    const open = Math.min(...list.map((_, k) => (chain[k] === false ? Infinity : shut[k])));
    throw Object.assign(new Error('rpc ' + method + ': every RPC failed (' + fails.join('; ') + ')'), { final: open === Infinity, waitMs: Math.max(0, open - now()) });
  };
};

/** A captured wide Province's bytes (4,864 B: the Province and a 128-byte trailer) as the Province it carries. */
export function provinceOfWide(bytes, { seasonId } = {}) {
  readWideProvince(bytes, { seasonId });
  const p = Uint8Array.from(bytes.subarray(0, PROVINCE_BYTES));
  p.set(Buffer.from('PSF1PROV', 'latin1'), 0);
  return decodeAccount('Province', p, { seasonId: BigInt(seasonId), profile: 2 });
}

/**
 * How the chain is asked. The public node takes about 40 calls of a kind in 10 s from one address, and the keeper and the herald of this
 * world need most of them: so one call at a time and `gapMs` between two. A piece that was refused or lost, or whose answer is not whole,
 * is asked again after `againMs` (half as long again each time, at most `maxAgainMs`), never before the time the node names. A part of a
 * look (the clock, the research, the Season) has `partMs` for that, the marker's land `landMs`; what is not answered by then fails.
 */
export const PACE = Object.freeze({ gapMs: 2_000, againMs: 5_000, maxAgainMs: 30_000, partMs: 60_000, landMs: 240_000 });
/**
 * The pause after a look that took `took` ms: the next one begins `everyMs` after this one began. But when the land did not read and the
 * marker is not posted yet (`again`), soon: ring 128 is the outermost with Provinces for about a quarter of an hour only.
 */
export const pauseAfter = ({ took, everyMs, again }) => (again ? 30_000 : Math.max(10_000, everyMs - took));

/** Wait `ms`, or until `stop` (an AbortSignal). */
export const pause = (ms, stop = null) => new Promise(res => {
  const done = () => { clearTimeout(t); stop?.removeEventListener('abort', done); res(); };
  const t = setTimeout(done, ms);
  stop?.addEventListener('abort', done);
  if (stop?.aborted) done();
});

/**
 * The chain reads of one world: the Season (genesis, seed), the clock bell, the research records, the inner Provinces. `stop` (an
 * AbortSignal) ends the waiting.
 */
export function chainReads({ call, programId, seasonAddress, seasonId, now = Date.now, stop = null, sleep = ms => pause(ms, stop), pace = {} }) {
  const P = { ...PACE, ...pace };
  let next = 0; // the next call goes no earlier
  const again = n => Math.min(P.maxAgainMs, P.againMs * 1.5 ** (n - 1)); // the pause after the n-th failure in a row
  /** One read, asked until `usable(result)` gives a value or the time `until` is over. */
  const ask = async (until, method, params, usable) => {
    for (let n = 1; ; n++) {
      if (next > until) throw new Error('rpc ' + method + ': not asked, no time is left for the pause before it');
      while (next > now() && !stop?.aborted) await sleep(next - now());
      if (stop?.aborted) throw new Error('stopped');
      try {
        const v = usable(await call(method, params));
        next = now() + P.gapMs;
        return v;
      } catch (e) {
        // (up to a quarter more, by chance: never at the same beat as the others who were refused)
        next = now() + (e.final ? P.gapMs : Math.max(e.waitMs ?? 0, again(n)) * (1 + Math.random() / 4));
        if (!e.final && next <= until) continue;
        throw n > 1 ? new Error(e.message + ', asked ' + n + ' times') : e;
      }
    }
  };
  const how = { encoding: 'base64', commitment: 'confirmed' };
  // (no answer is never "no such account": only a row that says null is)
  const row = (method, v) => {
    if (v === null) return null;
    if (v?.data?.[1] !== 'base64') throw new Error('rpc ' + method + ': no whole answer');
    return { owner: v.owner, bytes: b64(v.data[0]) };
  };
  const account = (until, a) => ask(until, 'getAccountInfo', [a, how], r => row('getAccountInfo', r?.value));
  const many = async (until, list) => {
    const out = [], m = 'getMultipleAccounts';
    for (let i = 0; i < list.length; i += 100) {
      const part = list.slice(i, i + 100);
      out.push(...await ask(until, m, [part, how], r => {
        if (!Array.isArray(r?.value) || r.value.length !== part.length) throw new Error('rpc ' + m + ': no whole answer');
        return r.value.map(v => row(m, v));
      }));
    }
    return out;
  };
  const ours = r => (r && r.owner === programId ? r.bytes : null);
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const A = new FrontierAddresses({ programId, seasonId: BigInt(seasonId) });
  const accountsAt = async (until, at) => (await many(until, at.map(([p, q]) => A.province(p, q)))).map(ours);
  const provinceOf = b => { try { return b && decodeAccount('Province', b, { seasonId: BigInt(seasonId), profile: 2 }); } catch { return null; } };
  const land = new Map(); // ring → the Provinces found there, [p, q]: kept from look to look (none is ever closed)
  let season = null;
  const reads = {
    async season() {
      if (season) return season;
      const s = await account(now() + P.partMs, seasonAddress);
      if (!s || s.owner !== programId) throw new Error("the Season account is not this program's");
      const S = decodeAccount('Season', s.bytes, { seasonId: BigInt(seasonId), profile: 2 });
      season = { ts: Number(S.GENESIS_TS), bellSecs: Number(S.BELL_SECS) || 600, seed: Buffer.from(S.GENESIS_SEED).toString('hex') };
      return season;
    },
    async clockBell() {
      const g = await reads.season();
      const c = await account(now() + P.partMs, CLOCK_SYSVAR);
      if (!c || c.bytes.length !== 40) throw new Error('the Clock sysvar did not read');
      const unix = Number(Buffer.from(c.bytes).readBigInt64LE(32));
      return unix < g.ts ? null : Math.floor((unix - g.ts) / g.bellSecs);
    },
    /** {world, nations} or null when research was never started. */
    async research() {
      const at = [researchWorldAddress(seasonAddress, programId), ...Array.from({ length: NATIONS }, (_, f) => nationResearchAddress(seasonAddress, programId, f))];
      const [w, ...ns] = await many(now() + P.partMs, at);
      const world = w && w.owner === programId ? decodeResearchWorld(w.bytes) : null;
      if (!world) return null;
      const nations = ns.map((n, f) => { const d = n && n.owner === programId ? decodeNationResearch(n.bytes) : null; return d && d.nation === f ? d : null; });
      return { world, nations };
    },
    /**
     * What the marker's judge needs of the inner land → {rings, provinces (decoded)}. `wideRim`: the outermost ring of the wide land the
     * herald holds (-1: none); `posted`: the marker, once it is.
     *
     * Not posted: it is chosen among the Provinces of the world's outermost ring, ONCE, from the whole land. While that ring has no
     * Province nothing can be chosen, so nothing more is read. Else every ring's own record says how many Provinces it has, and a ring
     * that has more than are known is searched. As many as its record said are exactly those of that moment (none is ever closed): then
     * the land is taken. More have opened since, fewer are not at this node yet: then all is asked once more. So it is the land of one
     * moment, and what a node does not have is never "no Province".
     * Posted: only its own Province counts from then on (markerStep); one in the wide land is the herald's.
     */
    async innerProvinces({ posted = null, wideRim = -1 } = {}) {
      const until = now() + P.landMs;
      if (posted) {
        const own = posted.ring > R_MAX_HARD ? [] : (await accountsAt(until, [[posted.p, posted.q]])).map(provinceOf);
        if (own.includes(null)) throw new Error("the marker's own Province did not read");
        return { rings: 0, provinces: own };
      }
      /** One round: the land, or what it lacks. */
      const round = async () => {
        // (one call for the Frontier and the first 99 rings: all of it while the world catches up)
        const records = Array.from({ length: R_MAX_HARD + 1 }, (_, d) => A.ringSeed(d));
        const [fr, ...first] = (await many(until, [A.frontier, ...records.slice(0, 99)])).map(ours);
        if (!fr) return 'the Frontier account did not read';
        const rings = u16(fr, 64), seeds = [...first, ...(await many(until, records.slice(99, rings))).map(ours)].slice(0, rings);
        if (seeds.includes(null)) return 'ring ' + seeds.indexOf(null) + ' is open and its record did not read';
        const counts = seeds.map(b => u16(b, 72));
        if (wideRim < rings && !(counts[rings - 1] > 0)) return { rings, provinces: [] };
        const known = d => land.get(d) ?? [], changed = counts.flatMap((n, d) => (n === known(d).length ? [] : [d])), all = [];
        for (const d of changed) for (let p = -d; p <= d; p++) for (let q = -d; q <= d; q++) if (ringOf(p, q) === d) all.push([p, q]);
        const there = await accountsAt(until, all);
        for (const d of changed) land.set(d, all.filter(([p, q], i) => there[i] && ringOf(p, q) === d));
        const odd = changed.find(d => known(d).length !== counts[d]);
        if (odd !== undefined) return 'ring ' + odd + ' has ' + counts[odd] + ' Provinces by its record and ' + known(odd).length + ' were found';
        const at = counts.flatMap((_, d) => known(d)), provinces = (await accountsAt(until, at)).map(provinceOf);
        return provinces.includes(null) ? 'Province ' + at[provinces.indexOf(null)] + ' did not read' : { rings, provinces };
      };
      let lacks = '';
      for (let n = 1; next < until; n++) {
        const r = await round().catch(e => { throw lacks ? new Error(lacks + '; ' + e.message) : e; });
        if (typeof r !== 'string') return r;
        lacks = r;
        next = now() + again(n);
      }
      throw new Error(lacks || 'no time was left to read the land');
    },
  };
  return reads;
}

const plain = x => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

/** A settled world first as its history entry: the tech, the bell, the first nations; an empty simulated prize (no rows). */
export const firstEntry = f => ({ kind: 'science', goal: f.key, tech: f.tech, era: f.era, bell: f.bell, nations: [...f.nations], title: 'world-first', prize: { simulated: true, rows: [] } });

export const initialJudges = () => ({ research: null, marker: null });

/**
 * One step of the research and marker judges over their kept state and one reading. Pure (no clock, no network).
 * r = {bell, clockBell, research: {world, nations} | null, researchRead, facts, rings, seed, wideFlags}.
 */
export function stepJudges(st, r) {
  const state = { research: st?.research ?? null, marker: st?.marker ?? null };
  let research = null;
  if (r.research) {
    const bell = Number.isSafeInteger(r.clockBell) ? r.clockBell : r.bell;
    const s = researchStep(state.research, { ...r.research, switchBell: null }, { bell });
    const history = [...(state.research?.history ?? []), ...s.fresh.map(firstEntry)].sort((a, b) => a.bell - b.bell || a.tech - b.tech);
    state.research = { history };
    research = {
      ruleset: RESEARCH_RULESET, posting: s.posting, firsts: s.firsts, problems: s.problems,
      ...(s.path ? { path: s.path } : {}), ...(s.chronicle?.length ? { chronicle: s.chronicle } : {}),
      view: viewOf(r.research.world, r.research.nations, null, { bell: r.bell }), viewer: null, history,
      prizeRows: 'hidden',
    };
  }
  let marker = null;
  if (r.seed && Array.isArray(r.facts)) {
    const flags = (r.wideFlags ?? []).map(f => ({ p: Number(f.p), q: Number(f.q) }));
    // (`bell` comes from the wide land; before that is open, the turn the land read is resolved to)
    const postedBell = r.bell ?? Math.max(0, ...r.facts.map(f => f.resolvedNext - 1));
    state.marker = markerStep(state.marker, { facts: r.facts, rings: r.rings, flags, seed: r.seed, postedBell }, LOCAL_MARKER_DEFAULTS).state;
    marker = { rules: { holdBells: LOCAL_MARKER_DEFAULTS.holdBells, minTroops: LOCAL_MARKER_DEFAULTS.minTroops }, ruleset: MARKER_RULESET, ...markerAnswerOf(state.marker) };
  }
  return { state, research: plain(research), marker: plain(marker) };
}

/** The served answer: the wide flag keeps' answer plus world 4's research and marker. */
export function world4Answer(flagState, season, { research, marker }) {
  const a = answerOf(flagState, { seasonId: season.seasonId, programId: season.programId, seasonAddress: season.seasonAddress });
  const goals = [
    { id: 'flag-keeps', kind: 'hegemony', live: true },
    { id: 'world-first-tech', kind: 'science', live: !!research },
    { id: 'unexplored-mark', kind: 'exploration', live: !!marker },
    { id: 'great-work', kind: 'economy', live: false, built: false },
    { id: 'council', kind: 'council', live: false, built: false },
  ];
  return { ...a, goals, world4: { judges: WORLD4_JUDGES, research: !!research, marker: !!marker, economy: 'not-built', council: 'not-built' }, research: research ?? null, ...(marker ? { marker } : {}) };
}

async function writeAtomic(file, text) {
  const tmp = file + '.' + process.pid + '.tmp';
  await writeFile(tmp, text);
  await rename(tmp, file);
}

const readLines = async file => { try { return (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };

/** Replay the archive alone and rebuild the served answer (anyone can check the judge this way). */
export async function replayArchive(file) {
  const lines = await readLines(file);
  lines.forEach((l, i) => { if (l.n !== i + 1) throw new Error('archive line ' + (i + 1) + ' says n=' + l.n); });
  const season = lines[0]?.season ?? null;
  if (lines.some(l => JSON.stringify(l.season) !== JSON.stringify(season))) throw new Error('the archive mixes seasons');
  const flags = replay(lines.map(l => l.flags), lines[0]?.rules ?? WIDE_FLAGS_DEFAULTS);
  let judges = initialJudges(), last = { research: null, marker: null }, served = null;
  for (const l of lines) {
    const s = stepJudges(judges, l.reading);
    judges = s.state;
    last = s;
    served = { research: l.reading.research || !served ? s.research : served.research, marker: Array.isArray(l.reading.facts) || !served ? s.marker : served.marker };
  }
  void last;
  return { answer: season ? world4Answer(flags, season, served ?? { research: null, marker: null }) : null, season, lines, flags, judges };
}

/** The judge over a state directory. deps: heraldRead, reads ({season, clockBell, research}), inner (chainReads innerProvinces). */
export async function openJudge({ herald, dir, program = null, deps = {}, log = () => {}, now = () => new Date().toISOString() }) {
  await mkdir(dir, { recursive: true });
  const archive = path.join(dir, ARCHIVE_FILE), answerFile = path.join(dir, ANSWER_FILE);
  const kept = await replayArchive(archive);
  let flagState = kept.lines.length ? kept.flags : initialState(WIDE_FLAGS_DEFAULTS), judges = kept.judges, season = kept.season, n = kept.lines.length;
  let lastServed = kept.lines.length ? { research: kept.answer.research, marker: kept.answer.marker ?? null } : null;
  return {
    async tick() {
      const h = await (deps.heraldRead ?? readHerald)(herald);
      if (program && h.season.programId !== program) throw new Error('the herald serves program ' + h.season.programId + ', not ' + program);
      if (season && (season.seasonId !== h.season.seasonId || season.programId !== h.season.programId || season.world !== h.season.world)) throw new Error('the herald now serves another world');
      season ??= h.season;
      const obs = observationOf(h.entries, { seasonId: season.seasonId, world: season.world });
      const fs = stepFlags(flagState, obs);
      const reading = { bell: fs.state.bell, clockBell: null, research: null, facts: null, rings: null, seed: null, wideFlags: Object.values(fs.state.flags ?? {}).map(f => ({ p: f.p, q: f.q })) };
      const errors = {};
      try { reading.clockBell = await deps.reads.clockBell(); } catch (e) { errors.clock = String(e?.message ?? e).slice(0, 160); }
      try { reading.research = await deps.reads.research(); } catch (e) { errors.research = String(e?.message ?? e).slice(0, 160); }
      try {
        const g = await deps.reads.season();
        const wide = [];
        for (const e of h.entries ?? []) {
          const cap = e?.wide?.capture;
          if (!e || e.state !== 'open' || !cap || typeof cap.bytes_b64 !== 'string') continue;
          try { wide.push(provinceOfWide(Buffer.from(cap.bytes_b64, 'base64'), { seasonId: season.seasonId })); } catch { /* refused as the flag judge refuses it */ }
        }
        const posted = judges.marker?.posted ?? null;
        const inner = await deps.inner({ posted, wideRim: Math.max(-1, ...wide.map(w => ringOf(Number(w.P), Number(w.Q)))) });
        // (posted: its own Province alone, also in the archive, which would else grow by the whole land with every look)
        const facts = [...inner.provinces, ...wide].map(provinceFacts).filter(f => !posted || (f.p === posted.p && f.q === posted.q));
        // (the rim: the outermost ring among the Provinces read, once the wide land is opened its outer ring)
        const rings = Math.max(inner.rings, 0, ...facts.map(f => ringOf(f.p, f.q) + 1));
        Object.assign(reading, { facts, rings, seed: g.seed });
      } catch (e) { errors.marker = String(e?.message ?? e).slice(0, 160); }
      const stepped = stepJudges(judges, reading);
      judges = stepped.state;
      // (a read that failed keeps what was served last rather than dropping it)
      const served = {
        research: reading.research || !lastServed ? stepped.research : lastServed.research,
        marker: Array.isArray(reading.facts) || !lastServed ? stepped.marker : lastServed.marker,
      };
      n += 1;
      // (a land that no marker was chosen from is not kept, every look would add all of it: a replay comes to the same answer without)
      const recorded = reading.facts && !judges.marker?.posted ? { ...reading, facts: [] } : reading;
      await appendFile(archive, JSON.stringify({ n, season, rules: WIDE_FLAGS_DEFAULTS, readAt: now(), flags: obs, reading: plain(recorded), ...(Object.keys(errors).length ? { errors } : {}) }) + '\n');
      flagState = fs.state;
      lastServed = served;
      const answer = world4Answer(flagState, season, served);
      await writeAtomic(answerFile, JSON.stringify(answer));
      for (const [k, v] of Object.entries(errors)) log('world 4 judges: ' + k + ' read failed: ' + v);
      return { answer, events: fs.events, land: reading.facts && { rings: reading.rings, provinces: reading.facts.length, rim: reading.facts.filter(f => ringOf(f.p, f.q) === reading.rings - 1).length }, again: !reading.facts && !judges.marker?.posted };
    },
  };
}

/** The marker in the log: where it stands, or what the land it could stand on was like (`land`, null when that did not read). */
export function markerText(m, land) {
  if (!m) return 'none';
  if (m.posted) return 'posted at ' + m.posted.p + ',' + m.posted.q + ' (ring ' + m.posted.ring + ', turn ' + m.posted.postedBell + ')';
  if (!land) return 'not posted';
  return 'not posted (ring ' + (land.rings - 1) + ' is the outermost, ' + (land.rim ? 'none of its ' + land.rim + ' Provinces is free)' : 'no Province there)');
}

async function main(argv) {
  const o = parseArgs(argv);
  if (o.replay) {
    const r = await replayArchive(o.replay);
    console.log(o.print ? JSON.stringify(r.answer, null, 2) : 'replayed ' + r.lines.length + ' readings: bell ' + r.answer?.bell + ', research firsts ' + (r.answer?.research?.history?.length ?? 0));
    return;
  }
  const call = rpcCaller(o.rpcs ?? [o.rpc], globalThis.fetch, { expectGenesis: o.cluster === 'devnet' ? DEVNET_GENESIS : null, log: m => console.error(m) });
  const stop = new AbortController();
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop.abort());
  let reads = null;
  const ready = async () => {
    if (reads) return reads;
    const h = await readHerald(o.herald);
    if (!h.season.seasonAddress) throw new Error('the herald names no Season address');
    reads = chainReads({ call, programId: h.season.programId, seasonAddress: h.season.seasonAddress, seasonId: h.season.seasonId, stop: stop.signal });
    return reads;
  };
  const judge = await openJudge({
    herald: o.herald, dir: o.dir, program: o.program, log: m => console.log(m),
    deps: {
      reads: {
        season: async () => (await ready()).season(),
        clockBell: async () => (await ready()).clockBell(),
        research: async () => (await ready()).research(),
      },
      inner: async want => (await ready()).innerProvinces(want),
    },
  });
  for (;;) {
    const began = Date.now();
    let soon = false;
    try {
      const { answer: a, land, again } = await judge.tick();
      soon = again;
      console.log('world 4 judges: bell ' + a.bell + ', ' + a.wideFlags.flags.length + ' flags, ' + a.achievements.length + ' flag achievements, research firsts ' + (a.research?.history?.length ?? 0) + ', marker ' + markerText(a.marker, land));
    } catch (e) { console.error('world 4 judges: ' + e.message); }
    if (o.once || stop.signal.aborted) return;
    await pause(pauseAfter({ took: Date.now() - began, everyMs: o.everyMs, again: soon }), stop.signal);
    if (stop.signal.aborted) return;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
