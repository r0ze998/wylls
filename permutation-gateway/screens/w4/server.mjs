// THE SIMULATED WORLD 4 BEHIND THE REAL PAGE (launch-lane3, 2026-12-26): one HTTP server on 127.0.0.1 with
//   /frontier/…  the game page as it is in this repository, under the page's own CSP;
//   /h/…         the herald's files, from the simulated world (world.mjs);
//   /gw/f/…      the gateway's REAL operator-paid routes (src/frontier/devnet-play-act.mjs over routes/devnet-play.mjs, with
//                the operator's daily book) over a stand-in for the RPC, whose chain is the simulated world. So a player's
//                march is checked as on devnet: the message byte for byte, the session key's signature, the tip, the caps.
//                POST /f/relay, the way a player's key gets a later end (SetSession), reads the transaction, checks its
//                signature and its blockhash and counts it with the relay's own code too (src/frontier/routes/relay.mjs);
//                its own quota per Citizen, its memory of copies and its wait for an earlier send are not part of this;
//   /session.mjs is served with one line more: the page asks there whether the answer is the payer's signature of the very
//                message it sent, and the stand-in's bytes are none.
//   /start       an empty page of the same origin, where the play lets the page's own code make its browser key.
// Stand-ins: the chain and the keeper (world.mjs), and the pool payer's co-signature (no key here: 64 bytes of a hash).
// Nothing leaves this machine. `forward(secs)` moves the world's clock; between two calls it runs with the wall clock.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createW4, GENESIS_TS, TURN_SECS, RULESET_HASH, TIP } from './world.mjs';
import { address } from './operator.mjs';
import { WEB_ROOT, CSP } from '../server.mjs';
import { parseTransaction } from '../../../permutation-server/web/sdk/solana-tx.mjs';
import { createDevnetPlayAct } from '../../src/frontier/devnet-play-act.mjs';
import { JoinSponsorBook, sponsorJoinLimits } from '../../src/frontier/join-sponsor.mjs';
import { devnetPlayRoutes } from '../../src/frontier/routes/devnet-play.mjs';
import { parseAndClassify, refusePublicRelayOutsideCap, withActSponsor } from '../../src/frontier/routes/relay.mjs';
import { checkRelayShape, drainGuard, feeOf } from '../../src/frontier/shapes.mjs';
import { ChainView, simulateWatching } from '../../src/frontier/chain.mjs';
import { wireTransaction } from '../../client/src/solana-tx.mjs';
import { errorResponse } from '../../src/routes/errors.mjs';
import { BlockhashBook } from '../../src/send.mjs';
import { ReplayCache } from '../../src/guards.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const PAYER_LAMPORTS = 2_000_000_000;
/** What a transaction takes from its payer: its signatures, and a march also the tip, the march fee and the seal's bond. */
const costOf = ({ name, tx }) => 5_000 * tx.header.numRequiredSignatures + (name === 'Depart' ? TIP + 10_000 + 20_000 : 0);
/** The stand-in payer's "signature" of a message: 64 bytes that name it, made without a key. */
const cosign = (_a, m) => createHash('sha512').update(Buffer.from(m)).digest();
/** /session.mjs, whose `verify` knows those bytes of `payer`, and nothing else more. */
function withStandIn(source, payer) {
  const at = 'export async function verify(publicKey, message, signature) {\n  try {\n', parts = source.split(at);
  if (parts.length !== 2) throw new Error('session.mjs: `verify` is written in another way now');
  return parts.join(`${at}    if (publicKey === '${payer}') { const h = new Uint8Array(await crypto.subtle.digest('SHA-512', Uint8Array.from(message))); return signature.length === 64 && h.every((x, i) => x === signature[i]); }\n`);
}

/** → `{url, world, clock, forward(secs), to(turn, into), marches, requests, close()}`; `marches: false`: the operator pays no march; `ordersADay`: how many orders of everybody it pays; `behind`: for so many ms after the chain took an order, the herald's record of a player and of a province is still the one from before it. */
export async function startW4({ turn, into = 400, seed = 'w4', marches = true, ordersADay = null, behind = 0, prize = false, sinceStart = () => Date.now() / 1000 } = {}) {
  const began = sinceStart(), clock = { base: GENESIS_TS + TURN_SECS * turn + into, get t() { return this.base + sinceStart() - began; } };
  const world = await createW4({ seed, now: () => clock.t });
  world.settle();
  const payer = address('the operator\'s pool payer'), requests = [], landed = new Map(), flags = { cluster: 'devnet', sponsorJoin: true, sponsorFirstVillage: true, sponsorActs: true, sponsorMarches: marches, ...(prize ? { prizeProgram: address('a program with a prize') } : {}) };
  let hashes = 0;
  const slot = () => world.herald('/h/status').json.live[0], height = () => 1_000_000 + Math.floor((clock.t - GENESIS_TS) * 2.5);
  // (the real herald reads the chain a moment after the relay has its answer: `behind`)
  const told = new Set(), stale = { until: 0, was: new Map() };
  const holdHerald = () => { if (!behind) return; if (Date.now() >= stale.until) stale.was = new Map([...told].map(p => [p, JSON.stringify(world.herald(p)?.json ?? null)])); stale.until = Date.now() + behind; };
  const rpc = async (method, params) => {
    const at = value => ({ result: { context: { slot: slot() }, value } });
    if (method === 'getLatestBlockhash') return at({ blockhash: address(`blockhash ${++hashes}`), lastValidBlockHeight: height() + 150 });
    if (method === 'getMultipleAccounts') return at(params[0].map(a => world.account(a)));
    if (method === 'getAccountInfo') return at(world.account(params[0]));
    if (method === 'getBalance') return at(PAYER_LAMPORTS);
    if (method === 'getMinimumBalanceForRentExemption') return { result: (params[0] + 128) * 6960 };
    if (method === 'isBlockhashValid') return at(true);
    if (method === 'getBlockHeight') return { result: height() };
    if (method === 'getSlot') return { result: slot() };
    if (method === 'simulateTransaction') { const r = world.dry(Buffer.from(params[0], 'base64')); return at({ err: r.err ?? null, logs: [], accounts: [{ lamports: PAYER_LAMPORTS - costOf(r.x) }] }); }
    if (method === 'sendTransaction') { holdHerald(); const r = world.submit(Buffer.from(params[0], 'base64')); landed.set(r.signature, { slot: r.slot, err: r.err ?? null }); return { result: r.signature }; }
    if (method === 'getSignatureStatuses') return at(params[0].map(s => (landed.has(s) ? { ...landed.get(s), confirmationStatus: 'finalized' } : null)));
    return { error: { code: -32601, message: `the simulated chain has no ${method}` } };
  };
  const book = new JoinSponsorBook({ limits: sponsorJoinLimits({ ...flags, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1, sponsorJoinPerWallet: 1, sponsorJoinPerIp: 3, sponsorJoinPerGuest: 1, sponsorActsDailyCount: ordersADay }), store: { state: {}, save() {} }, now: () => clock.t * 1000, log: () => {} });
  const flow = createDevnetPlayAct({ cfg: { ...flags, rpc: 'https://rpc.devnet.example', programId: world.program, seasonId: world.seasonId, devnetPlay: true, devnetPlayRulesetHash: RULESET_HASH }, rpc, now: () => clock.t * 1000,
    sponsor: { book, payers: { draw: () => payer, has: a => a === payer, cosign } } });

  const b64 = bytes => Buffer.from(bytes).toString('base64');
  const connection = {
    getAccountInfo: async k => { const a = world.account(k.toBase58()); return a && { data: Buffer.from(a.data[0], 'base64') }; },
    simulateTransaction: async tx => { const r = world.dry(Buffer.from(tx.serialize())); return { value: { err: r.err ?? null, logs: [], accounts: [{ lamports: PAYER_LAMPORTS - costOf(r.x) }] } }; },
    getLatestBlockhash: async () => (await rpc('getLatestBlockhash')).result.value };
  const ms = () => clock.t * 1000;
  const relay = { cfg: flags, programId: world.program, joinSponsor: book, store: { state: {}, save() {} }, relayed: new ReplayCache({ now: ms }), blockhashes: new BlockhashBook(connection, { now: ms }),
    chain: new ChainView({ connection, addresses: { season: world.address, seasonId: world.seasonId }, now: ms }) };
  /** POST /f/relay: the relay's own reading and rules, then the stand-in's signature in place of the payer's. */
  async function relayed(req, body) {
    const { tx, shape } = await parseAndClassify(relay, body);
    refusePublicRelayOutsideCap(relay, req);
    return withActSponsor(relay, req, { tx, shape }, async ({ beforeSend, onSent }) => {
      checkRelayShape(shape, { pool: { has: a => a === payer }, addresses: { season: world.address } });
      const signed = wireTransaction(tx.message, [cosign(payer, tx.message), ...tx.signatures.slice(1)]), { post } = await simulateWatching(connection, signed, [payer], world.program);
      const moved = drainGuard({ pre: PAYER_LAMPORTS, post: post[0], fee: feeOf(shape), allowance: 0n });
      beforeSend();
      const { result: signature } = await rpc('sendTransaction', [b64(signed)]);
      onSent({ signature, moved });
      return { ok: true, signature };
    });
  }

  async function gateway(method, path, body) {
    const req = { surface: 'public', ip: '203.0.113.7', json: async () => body };
    if (method === 'POST' && path === '/f/relay') return relayed(req, body);
    if (method === 'GET' && path === '/f/relay') return { ok: true, feePayer: payer, ...await relay.blockhashes.latest(), programId: world.program, quota: { left: 38, resetsAt: Math.floor(clock.t) + 3600, lamportsLeft: '400000000' } };
    if (method === 'GET' && path === '/f/quota') return { ok: true, left: 38, resetsAt: Math.floor(clock.t) + 3600, lamportsLeft: '400000000' };
    if (method === 'GET' && path === '/f/sponsor/join') return { on: true, available: true, firstVillage: { on: true, available: true } };
    if (method === 'GET' && path.startsWith('/f/tx/')) { const s = landed.get(decodeURIComponent(path.slice(6))); return s ? { state: s.err ? 'failed' : 'landed', slot: s.slot } : { state: 'pending', slot: null }; }
    const route = devnetPlayRoutes[`${method} ${path}`];
    return route ? (await route({ devnetPlay: flow }, req)).body : undefined;
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1'), path = url.pathname;
    const end = (status, body, type = 'application/json', more = {}) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...more }); res.end(body); requests.push({ method: req.method, path: path + url.search, status, at: clock.t }); };
    const json = (status, body) => end(status, JSON.stringify(body));
    try {
      if (path === '/favicon.ico' || path === '/coop/config') return end(204);
      if (path === '/start') return end(200, '<!doctype html><meta charset="utf-8"><title>WYLLS</title>', TYPES['.html'], { 'Content-Security-Policy': CSP });
      if (/^\/h\/(me|province)\//.test(path)) { told.add(path); if (Date.now() < stale.until && stale.was.has(path) && stale.was.get(path) !== 'null') return end(200, stale.was.get(path)); }
      if (path.startsWith('/h/')) { const r = world.herald(path, url.search); return !r ? json(404, { code: 'NotFound' }) : r.json ? json(200, r.json) : end(200, r.bytes, 'application/octet-stream'); }
      if (path.startsWith('/gw/')) {
        const parts = []; for await (const c of req) parts.push(c);
        try { const r = await gateway(req.method, path.slice(3), parts.length ? JSON.parse(Buffer.concat(parts).toString()) : null); return r === undefined ? json(404, { code: 'NotFound' }) : json(200, r); }
        catch (e) { const r = errorResponse(e); return json(r.status, r.body); }
      }
      const file = normalize(join(WEB_ROOT, decodeURIComponent(path === '/' || path === '/frontier/' ? '/frontier/index.html' : path)));
      if (!file.startsWith(WEB_ROOT)) return json(403, { code: 'Forbidden' });
      const read = await readFile(file).catch(() => null), body = read && path === '/session.mjs' ? withStandIn(read.toString(), payer) : read, type = TYPES[extname(file)] ?? 'application/octet-stream';
      return body ? end(200, body, type, type.startsWith('text/html') ? { 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer' } : {}) : json(404, { code: 'NotFound' });
    } catch (e) { return json(500, { code: 'SimulatedWorldError', error: String(e?.stack ?? e) }); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const forward = secs => { if (!(secs >= 0)) throw new Error('the world\'s clock goes forward only'); clock.base += secs; world.settle(); };
  return { url: `http://127.0.0.1:${server.address().port}`, world, clock, flow, book, requests, forward,
    clockAt: (n, into = 0) => GENESIS_TS + TURN_SECS * n + into, to: (n, into = 400) => forward(Math.max(0, GENESIS_TS + TURN_SECS * n + into - clock.t)),
    sentBy: wallet => world.sent.filter(x => x.wallet === wallet), readTx: b64 => parseTransaction(Buffer.from(b64, 'base64')),
    close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }) };
}
