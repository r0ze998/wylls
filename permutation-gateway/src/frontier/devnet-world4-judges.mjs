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
//   marker       the unexplored marker (local-play-marker.mjs markerStep, the local launcher's judge), on the last ring of the
//                ordinary land, 128, in the one place there where the page sends the newcomers of every nation first (MARKER_LAND),
//                once the first village stands there: the rule then puts it one march from that village. (The wide land beyond is
//                reached by an expedition alone, and each of its Provinces is a flag keep's.) Its land is read from the RPC in one
//                call: the seven Provinces until it is posted, then its own alone.
// The RPC may be the public node, which this world's keeper and herald use too: a look is three or four calls, and what is refused or
// lost is asked again, that piece alone (PACE). So a look may take minutes.
// The answer file keeps the world 3 judge's shape (ruleset wide-flags-v1) and adds world4, research and marker, so the devnet
// page's flag-keeps card reads it as before. The world 3 judge and its answer are untouched.
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeAccount } from '../../client/src/frontier/codec.mjs';
import { FrontierAddresses, R_MAX_HARD } from '../../client/src/frontier/addresses.mjs';
import { decodeNationResearch, decodeResearchWorld, nationResearchAddress, researchWorldAddress, NATIONS } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { answerOf, initialState, observationOf, SITE_STATE_FREE_CITY, stepFlags, WIDE_FLAGS_DEFAULTS } from './wide-flags.mjs';
import { readHerald, DEFAULT_EVERY_MS } from './devnet-world-goals.mjs';
import { retryAfterMs } from './rpc-fallback.mjs';
import { RESEARCH_RULESET, researchStep, viewOf } from './world-research.mjs';
import { LOCAL_MARKER_DEFAULTS, MARKER_RULESET, markerAnswerOf, markerAt, markerStep, provinceFacts, villagesOf } from './local-play-marker.mjs';

export const ARCHIVE_FILE = 'archive-w4.jsonl';
export const ANSWER_FILE = 'answer.json';
export const WORLD4_JUDGES = 'world4-judges-v1';
const LOOPBACK = /^http:\/\/(127\.\d{1,3}\.\d{1,3}\.\d{1,3}|localhost|\[::1\]):\d{2,5}$/;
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

/**
 * How the chain is asked. The public node takes about ten calls of a kind in 10 s from one address, and the keeper and the herald of this
 * world need most of them. What was refused or lost, or whose answer is not whole, is asked again after `againMs` (half as long again each
 * time), never before the time the node names. Each read of a look (the Season, the clock, the research, the marker's land) has `partMs`
 * for that; what is not answered by then fails, and the next look asks for it.
 */
const PACE = Object.freeze({ againMs: 5_000, partMs: 60_000 });

/** Wait `ms`, or until `stop` (an AbortSignal). */
export const pause = (ms, stop = null) => new Promise(res => {
  const done = () => { clearTimeout(t); stop?.removeEventListener('abort', done); res(); };
  const t = setTimeout(done, ms);
  stop?.addEventListener('abort', done);
  if (stop?.aborted) done();
});

/**
 * World 4's marker stands on one of these, and a village counts for it only here: the seven Provinces in the middle of one of ring 128's six
 * sides, as the keeper opens them (`rim_per_wedge` 6). Here the page sends the newcomers of all six nations first (home.mjs planHomes). Its
 * other choices, a tap on the map and anybody's own ticket lead to the five other places where ring 128 has Provinces, 850 tiles away and
 * more: one village there would draw the marker to it for good.
 */
const MARKER_LAND = Array.from({ length: 7 }, (_, i) => [-R_MAX_HARD, 62 + i]);

/**
 * The chain reads of one world: the Season (genesis, seed), the clock bell, the research records, the marker's land. `stop` (an
 * AbortSignal) ends the waiting.
 */
export function chainReads({ call, programId, seasonAddress, seasonId, now = Date.now, stop = null, sleep = ms => pause(ms, stop) }) {
  /** One read, asked until `usable(result)` gives a value or its time is over. */
  const ask = async (method, params, usable) => {
    const until = now() + PACE.partMs;
    for (let n = 1; ; n++) {
      if (stop?.aborted) throw new Error('stopped');
      let wait;
      try { return usable(await call(method, params)); } catch (e) {
        // (up to a quarter more, by chance: never at the same beat as the others who were refused)
        wait = Math.max(e.waitMs ?? 0, PACE.againMs * 1.5 ** (n - 1)) * (1 + Math.random() / 4);
        if (e.final || now() + wait > until) throw n > 1 ? new Error(e.message + ', asked ' + n + ' times') : e;
      }
      await sleep(wait);
    }
  };
  const how = { encoding: 'base64', commitment: 'confirmed' };
  // (no answer is never "no such account": only a row that says null is)
  const row = (method, v) => {
    if (v === null) return null;
    if (v?.data?.[1] !== 'base64') throw new Error('rpc ' + method + ': no whole answer');
    return { owner: v.owner, bytes: b64(v.data[0]) };
  };
  const account = a => ask('getAccountInfo', [a, how], r => row('getAccountInfo', r?.value));
  /** At most 100 accounts, all of one moment. */
  const many = list => ask('getMultipleAccounts', [list, how], r => {
    if (!Array.isArray(r?.value) || r.value.length !== list.length) throw new Error('rpc getMultipleAccounts: no whole answer');
    return r.value.map(v => row('getMultipleAccounts', v));
  });
  let season = null;
  const reads = {
    async season() {
      if (season) return season;
      const s = await account(seasonAddress);
      if (!s || s.owner !== programId) throw new Error("the Season account is not this program's");
      const S = decodeAccount('Season', s.bytes, { seasonId: BigInt(seasonId), profile: 2 });
      season = { ts: Number(S.GENESIS_TS), bellSecs: Number(S.BELL_SECS) || 600, seed: Buffer.from(S.GENESIS_SEED).toString('hex') };
      return season;
    },
    async clockBell() {
      const g = await reads.season();
      const c = await account(CLOCK_SYSVAR);
      if (!c || c.bytes.length !== 40) throw new Error('the Clock sysvar did not read');
      const unix = Number(Buffer.from(c.bytes).readBigInt64LE(32));
      return unix < g.ts ? null : Math.floor((unix - g.ts) / g.bellSecs);
    },
    /** {world, nations} or null when research was never started. */
    async research() {
      const at = [researchWorldAddress(seasonAddress, programId), ...Array.from({ length: NATIONS }, (_, f) => nationResearchAddress(seasonAddress, programId, f))];
      const [w, ...ns] = await many(at);
      const world = w && w.owner === programId ? decodeResearchWorld(w.bytes) : null;
      if (!world) return null;
      const nations = ns.map((n, f) => { const d = n && n.owner === programId ? decodeNationResearch(n.bytes) : null; return d && d.nation === f ? d : null; });
      return { world, nations };
    },
    /**
     * {rings (how many are open), provinces (decoded)}: those of MARKER_LAND that are open; once the marker is `posted`, its own alone,
     * for no other counts from then on (markerStep).
     */
    async innerProvinces({ posted = null } = {}) {
      const A = new FrontierAddresses({ programId, seasonId: BigInt(seasonId) }), at = posted ? [[posted.p, posted.q]] : MARKER_LAND;
      const [frontier, ...own] = (await many([A.frontier, ...at.map(([p, q]) => A.province(p, q))])).map(r => (r && r.owner === programId ? r.bytes : null));
      if (!frontier || (posted && !own[0])) throw new Error("the Frontier or the marker's own Province did not read");
      return { rings: frontier[64] | (frontier[65] << 8), provinces: own.filter(Boolean).map(b => decodeAccount('Province', b, { seasonId: BigInt(seasonId), profile: 2 })) };
    },
  };
  return reads;
}

const plain = x => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

/** A settled world first as its history entry: the tech, the bell, the first nations; an empty simulated prize (no rows). */
export const firstEntry = f => ({ kind: 'science', goal: f.key, tech: f.tech, era: f.era, bell: f.bell, nations: [...f.nations], title: 'world-first', prize: { simulated: true, rows: [] } });

export const initialJudges = () => ({ research: null, marker: null });

/** The site of a village that was given up: free again (frontier-abi STATE_RELEASED_FREE). */
const SITE_STATE_RELEASED = 3;
/**
 * A Province as World 4's marker counts it: a neutral town is no use of its site, nor is a village that was given up. The rule leaves out a
 * Province with a site in use, and World 4 opens every Province from ring 4 on with such a town: nothing would be left. (The marker never
 * stands on a site's tile.)
 */
const nobodyLives = s => s.state === SITE_STATE_FREE_CITY || s.state === SITE_STATE_RELEASED;
const townsAside = f => ({ ...f, sites: f.sites.map(s => (nobodyLives(s) ? { ...s, state: 0 } : s)) });
/** Of the facts read, those of the marker's land. (A record of before 2026-12-27 holds the heartland.) */
const markerLandOf = facts => facts.filter(f => MARKER_LAND.some(([p, q]) => f.p === p && f.q === q));
const ITS_LAND = 'its ' + MARKER_LAND.length + ' Provinces, ' + MARKER_LAND[0] + ' to ' + MARKER_LAND.at(-1);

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
    // (not before all of its land is open and the first village stands there. The rule takes the Province that is nearest to one long march
    //  from a village, so that village has it within reach. One that is founded there later may be farther away. Once it is posted only its
    //  own Province counts, wherever that is.)
    const posted = state.marker?.posted, land = posted ? r.facts : markerLandOf(r.facts), facts = posted || land.length === MARKER_LAND.length ? land.map(townsAside) : [];
    state.marker = markerStep(state.marker, { facts, rings: R_MAX_HARD + 1, flags, seed: r.seed, postedBell }, LOCAL_MARKER_DEFAULTS).state;
    marker = { rules: { holdBells: LOCAL_MARKER_DEFAULTS.holdBells, minTroops: LOCAL_MARKER_DEFAULTS.minTroops }, ruleset: MARKER_RULESET, ...markerAnswerOf(state.marker) };
    if (!state.marker.posted) marker.why = 'it is posted on ring ' + R_MAX_HARD + ', once the first village stands on ' + ITS_LAND;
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

/**
 * Add a line to the record, which is `bytes` long as this judge knows it, and say how long it is then. A full disk takes what fits of a line,
 * and then refuses: such a piece, with no line break at its end, is no line (wholeLines), and it is cut off before the next one is added.
 * Any other change is somebody else's. Then nothing is added: two judges that count on side by side leave a record that no start can use.
 */
async function addLine(file, line, bytes) {
  const f = await open(file, 'a+');
  try {
    const { size } = await f.stat(), more = Buffer.alloc(Math.max(0, size - bytes));
    if (more.length) await f.read(more, 0, more.length, bytes);
    if (size < bytes || more.includes(10)) throw Object.assign(new Error('somebody else has changed ' + file + ' since the last look, a second judge most likely. This one ends; its next start goes on from what is there'), { final: true });
    if (more.length) await f.truncate(bytes);
    await f.appendFile(line);
    return bytes + Buffer.byteLength(line);
  } finally { await f.close(); }
}

async function writeAtomic(file, text) {
  const tmp = file + '.' + process.pid + '.tmp';
  await writeFile(tmp, text);
  await rename(tmp, file);
}

/** The whole lines of a file, one at a time, each with the length of the file up to its end. What follows the last line break is no line. */
async function* wholeLines(file) {
  let begun = [], bytes = 0;
  for await (const piece of createReadStream(file)) {
    let from = 0;
    for (let to; (to = piece.indexOf(10, from)) >= 0; from = to + 1) {
      const line = Buffer.concat([...begun, piece.subarray(from, to)]);
      begun = [];
      bytes += line.length + 1;
      yield { line: line.toString(), bytes };
    }
    begun.push(piece.subarray(from));
  }
}

/** The end of a start: what is wrong with the record, and where it says what to do. One line, and of a damaged one only what a log can show. */
const noStart = (what, why) => new Error('the judge does not start: ' + what + ' (' + why.replace(/[^ -~]+/g, '?')
  + '). Do not delete the record, the marker is in it. What to do: docs/frontier/devnet/WORLD4-JUDGES.md, "When the judge does not start"');

/**
 * Replay the archive alone and rebuild the served answer (anyone can check the judge this way). It is read line by line, and only what the lines
 * come to is kept: with the wide land open a look is a line of 43 KB. No such file: no look was taken yet. Whatever else does not read is an error
 * that says where: a judge that began anew instead would forget the marker, and might post it elsewhere.
 * The marker stands where the record says first, whatever the rule would choose today: when that is not what the lines came to, the reading
 * begins again with `marker` there. So every look from its posting on counts, also one of a judge that names nothing.
 */
export async function replayArchive(file, marker = null) {
  let n = 0, bytes = 0, season = null, flags = null, judges = { ...initialJudges(), marker }, served = null, named = marker;
  const take = l => {
    if (l.n !== n + 1) throw new Error('it is look ' + l.n + (l.n <= n ? ': did two judges write here at the same time?' : ''));
    if (JSON.stringify(l.season) !== JSON.stringify(season ??= l.season)) throw new Error('it is of another world');
    flags = stepFlags(flags ?? initialState(l.rules ?? WIDE_FLAGS_DEFAULTS), l.flags).state;
    if (l.marker) named ??= markerAt(l.marker);
    const s = stepJudges(judges, l.reading);
    judges = s.state;
    served = { research: l.reading.research || !served ? s.research : served.research, marker: Array.isArray(l.reading.facts) || !served ? s.marker : served.marker };
    n += 1;
  };
  try {
    for await (const l of wholeLines(file)) {
      try { take(JSON.parse(l.line)); } catch (e) { throw noStart('line ' + (n + 1) + ' of ' + file + ' cannot be used', e.message); }
      if (named && !marker && JSON.stringify(judges.marker?.posted) !== JSON.stringify(named.posted)) return replayArchive(file, named);
      bytes = l.bytes;
    }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e.code ? noStart(file + ' cannot be read', e.message) : e;
  }
  return { answer: season ? world4Answer(flags, season, served) : null, season, n, bytes, flags, judges, served };
}

/** The judge over a state directory. deps: heraldRead, reads ({season, clockBell, research}), inner (chainReads innerProvinces). */
export async function openJudge({ herald, dir, program = null, deps = {}, log = () => {}, now = () => new Date().toISOString() }) {
  await mkdir(dir, { recursive: true });
  const archive = path.join(dir, ARCHIVE_FILE), answerFile = path.join(dir, ANSWER_FILE);
  const kept = await replayArchive(archive);
  let { season, n, bytes, judges, served: lastServed } = kept, flagState = kept.flags ?? initialState(WIDE_FLAGS_DEFAULTS);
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
        const { rings, provinces } = await deps.inner({ posted: judges.marker?.posted ?? null });
        Object.assign(reading, { facts: provinces.map(provinceFacts), rings, seed: g.seed });
      } catch (e) { errors.marker = String(e?.message ?? e).slice(0, 160); }
      const stepped = stepJudges(judges, reading);
      // (a read that failed keeps what was served last rather than dropping it)
      const served = {
        research: reading.research || !lastServed ? stepped.research : lastServed.research,
        marker: Array.isArray(reading.facts) || !lastServed ? stepped.marker : lastServed.marker,
      };
      // (a land that no marker was chosen from is not kept, every look would add all of it: a replay comes to the same answer without.
      //  From the look that posts the marker on every line names it: its place must not hang on the one line that has the land it was chosen
      //  from, nor on the rule of the day)
      const recorded = reading.facts && !stepped.state.marker?.posted ? { ...reading, facts: [] } : reading;
      bytes = await addLine(archive, JSON.stringify({ n: n + 1, season, rules: WIDE_FLAGS_DEFAULTS, readAt: now(), flags: obs, reading: plain(recorded), ...(stepped.state.marker?.posted ? { marker: stepped.state.marker.posted } : {}), ...(Object.keys(errors).length ? { errors } : {}) }) + '\n', bytes);
      // (only what the record has counts: a look that could not be written is taken again whole)
      n += 1;
      judges = stepped.state;
      flagState = fs.state;
      lastServed = served;
      const answer = world4Answer(flagState, season, served);
      await writeAtomic(answerFile, JSON.stringify(answer));
      for (const [k, v] of Object.entries(errors)) log('world 4 judges: ' + k + ' read failed: ' + v);
      return { answer, events: fs.events, land: reading.facts && { rings: reading.rings, open: reading.facts.length, villages: villagesOf(reading.facts).length } };
    },
  };
}

/** The marker in the log: where it stands, or what it waits for (`land`, null when that did not read). */
export function markerText(m, land) {
  if (!m) return 'none';
  if (m.posted) return 'posted at ' + m.posted.p + ',' + m.posted.q + ' (ring ' + m.posted.ring + ', turn ' + m.posted.postedBell + ')';
  if (!land) return 'not posted';
  if (land.rings <= R_MAX_HARD) return 'not posted (' + land.rings + ' rings are open, it waits for ring ' + R_MAX_HARD + ')';
  return 'not posted (' + (land.open < MARKER_LAND.length ? 'only ' + land.open + ' of ' + ITS_LAND + ', are open' : !land.villages ? 'no village yet on ' + ITS_LAND : 'none of ' + ITS_LAND + ', is free') + ')';
}

async function main(argv) {
  const o = parseArgs(argv);
  if (o.replay) {
    const r = await replayArchive(o.replay);
    console.log(o.print ? JSON.stringify(r.answer, null, 2) : 'replayed ' + r.n + ' readings: bell ' + r.answer?.bell + ', research firsts ' + (r.answer?.research?.history?.length ?? 0) + ', marker ' + markerText(r.answer?.marker));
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
    try {
      const { answer: a, land } = await judge.tick();
      console.log('world 4 judges: bell ' + a.bell + ', ' + a.wideFlags.flags.length + ' flags, ' + a.achievements.length + ' flag achievements, research firsts ' + (a.research?.history?.length ?? 0) + ', marker ' + markerText(a.marker, land));
    } catch (e) {
      console.error('world 4 judges: ' + e.message);
      if (e.final) { process.exitCode = 1; return; }
    }
    if (o.once || stop.signal.aborted) return;
    // (what the look took is taken off the pause: the next one begins when it would have)
    await pause(Math.max(10_000, o.everyMs - (Date.now() - began)), stop.signal);
    if (stop.signal.aborted) return;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
