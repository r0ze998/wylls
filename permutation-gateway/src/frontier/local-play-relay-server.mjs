// LOCAL-PLAY ONLY: the loopback HTTP listener of local-play-relay.mjs, meant
// to sit behind the herald's `/gw/*` (`frontier-herald … --relay 127.0.0.1:PORT`).
//
//   node permutation-gateway/src/frontier/local-play-relay-server.mjs --local-play \
//     --listen-port <41000-41999> --rpc http://127.0.0.1:<runner RPC> \
//     --program <[0x45;32] base58> --season <Season PDA> --wallet <player public key> \
//     --ruleset-hash <RULESET_HASH_V3 hex> --prepare-bin <abs path of frontier-experimental-expedition-depart-prepare> \
//     --cu-limit <n> --loaded-limit <n> [--preview-bin <abs path of frontier-original-expedition-preview>]
//     [--resident-bin <abs path of frontier-experimental-expedition-prepare>]
//     [--conquest-bin <abs path of the conquest prepare CLI>]   (refused at start while the dispatch kind is unpinned)
//     [--resident-turns <abs dir>]   a RESIDENT's relay: one action per bell for its wallet's Citizen on every send
//                                    route (local-play-turns.mjs; the launcher gives it to operator residents' relays)
//     [--no-wide-orders]             (verify-pr163, needs --resident-turns) an EXTERNAL resident's relay in a wide world:
//                                    none of the wide land's orders — the wide claim 0xD9 and a wide village's
//                                    Train/Muster/Depart are refused (LocalActWideOrderRefused, before anything is read)
//                                    and the expedition routes (depart, reveal, expedition preview, Return/Dissolve) are
//                                    not served (404); /f/local-play/info, the six orders, FileTicket and the ordinary
//                                    (legacy-disk) march stay as for the page. (external-wide-orders: the launcher no
//                                    longer passes it — an external resident plays the wide land as an operator
//                                    resident does, under the same one action per turn; kept as a relay option)
//
// Binds 127.0.0.1 only, answers loopback peers only (Host = this listener's own address, no Origin: no DNS
// rebinding), bodies ≤ 16 KiB of JSON.
// Holds no key. Prints one public line when listening.
import http from 'node:http';
import { selectLocalLane, COEXIST_LANE } from '../../../permutation-server/web/frontier/flocalplay-lane.mjs';
import path from 'node:path';
import { openSync, fstatSync, readSync, closeSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createLocalPlayRelay, errorAnswer, LOCAL_PLAY_REFUSED_PORT, ROUTES } from './local-play-relay.mjs';
import { createLocalPlayReveal, REVEAL_ROUTES } from './local-play-reveal.mjs';
import { createLocalPlayPreview, ExpeditionPreviewError, LOCAL_PLAY_PREVIEW_ROUTE } from './local-play-preview.mjs';
import { createLocalPlayResident, ExpeditionPrepareError, RESIDENT_ROUTES } from './local-play-resident.mjs';
import { createLocalPlayConquest, ConquestPrepareError, CONQUEST_ROUTES } from './local-play-conquest.mjs';
import { CONQUEST_ORDERS_ROUTE } from './local-play-conquest-orders.mjs';
import { createLocalPlayAct, LocalActError, LOCAL_ACT_ROUTES } from './local-play-act.mjs';
import { createLocalPlayMarch, LocalMarchError, LOCAL_MARCH_ROUTES } from './local-play-march.mjs';
import { residentTurnsFromArgs } from './local-play-turns.mjs';
import { createRelayArenaGate, readArenaCaps } from './arena/relay-caps.mjs';

export const MAX_BODY = 16 * 1024;

const json = (res, status, body) => {
  const b = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': b.length, 'cache-control': 'no-store' });
  res.end(b);
};

function readJson(req) {
  return new Promise((resolve, reject) => {
    // Past the limit nothing more is kept (bounded memory); the 413 is answered
    // when the request ends, so the client always receives it.
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
    req.on('end', () => {
      if (size > MAX_BODY) return reject(Object.assign(new Error('too large'), { status: 413, body: true }));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(Object.assign(new Error('invalid JSON'), { status: 400, body: true })); }
    });
    req.on('error', reject);
  });
}

/**
 * Serve `relay` on 127.0.0.1:`port` (0 only for tests). Resolves `{server, port, close}`.
 * `reveal` (local-play-reveal.mjs, over the same pins): its three routes are served beside the Depart ones; without
 * it they are not there (404), as before. `preview` (local-play-preview.mjs): the boundary card's read-only
 * `POST /f/expedition/preview`, likewise only when given; a client that goes away cancels its one-shot read, and
 * closing the listener closes it. `resident` (local-play-resident.mjs): the return's two player-signed steps
 * (prepare, submit, status), likewise only when given and closed with the listener.
 */
// `arena` (ai-marketplace-p1, `--arena-caps`): an AI General arena relay's fair-play gate (arena/relay-caps.mjs
// createRelayArenaGate) — asked once the body is read, before a route runs; its refusal is answered here and the route
// never runs; a passed submit's count is settled by the route's answer (F-D2).
export function serveLocalPlayRelay(relay, port, { reveal = null, preview = null, resident = null, conquest = null, act = null, march = null, depart = true, arena = null } = {}) {
  if (port !== 0 && (!(port >= 41_000 && port <= 41_999) || port === LOCAL_PLAY_REFUSED_PORT)) throw new Error('listen port must be 41000-41999 and not 41970');
  const handlers = {
    [ROUTES.info]: async () => relay.info(),
    // (`depart: false` — verify-pr163, `--no-wide-orders`: the expedition's Depart is not served; info stays)
    ...(depart !== false ? {
      [ROUTES.prepare]: async (body, signal) => relay.prepare(body, { signal }),
      [ROUTES.submit]: async body => relay.submit(body),
      [ROUTES.status]: async body => relay.status(body),
    } : {}),
    ...(reveal ? {
      [REVEAL_ROUTES.context]: async body => reveal.context(body),
      [REVEAL_ROUTES.submit]: async body => reveal.submit(body),
      [REVEAL_ROUTES.status]: async body => reveal.status(body),
    } : {}),
    ...(preview ? { [LOCAL_PLAY_PREVIEW_ROUTE]: async (body, signal) => preview.inspect(body, { signal }) } : {}),
    ...(resident ? {
      [RESIDENT_ROUTES.prepare]: async (body, signal) => resident.prepare(body, { signal }),
      [RESIDENT_ROUTES.submit]: async body => resident.submit(body),
      [RESIDENT_ROUTES.status]: async body => resident.status(body),
    } : {}),
    // (local-play-conquest.mjs: the one player-signed conquest step; only when given, and it cannot be built unpinned)
    ...(conquest ? {
      [CONQUEST_ROUTES.prepare]: async (body, signal) => conquest.prepare(body, { signal }),
      [CONQUEST_ROUTES.submit]: async body => conquest.submit(body),
      [CONQUEST_ROUTES.status]: async body => conquest.status(body),
      // (the read-only reservation read, local-play-conquest-orders.mjs: it exists only inside this conquest block, so
      //  it is closed exactly while the three routes above are; it signs and sends nothing)
      [CONQUEST_ORDERS_ROUTE]: async body => conquest.orders(body),
    } : {}),
    // (local-play-act.mjs: the six page-signed economy commands; only when given — without it these are 404, as before)
    ...(act ? {
      [LOCAL_ACT_ROUTES.context]: async body => act.context(body),
      [LOCAL_ACT_ROUTES.submit]: async body => act.submit(body),
      [LOCAL_ACT_ROUTES.status]: async body => act.status(body),
    } : {}),
    // (local-play-march.mjs: the ordinary march's one page-signed Depart; only when given — it is given ONLY for the test-only trial with a
    //  pinned instance (marchFromArgs). No Reveal route: the world's keeper reveals from the public round)
    ...(march ? {
      [LOCAL_MARCH_ROUTES.capability]: async body => march.capability(body),
      [LOCAL_MARCH_ROUTES.submit]: async body => march.submit(body),
      [LOCAL_MARCH_ROUTES.status]: async body => march.status(body),
    } : {}),
  };
  const server = http.createServer(async (req, res) => {
    const peer = req.socket.remoteAddress;
    if (peer !== '127.0.0.1' && peer !== '::ffff:127.0.0.1') return json(res, 403, { error: 'loopback only', code: 'LocalPlayLoopbackOnly' });
    // (security-audit 2026-11-22, DNS rebinding) A page whose name was re-pointed at 127.0.0.1 reaches this port
    // with ITS OWN name in Host, and a browser always sends Origin on a cross-origin POST. Every legitimate caller —
    // the world herald's /gw (Host: 127.0.0.1:PORT), the launcher's world proxy, Node clients — names this listener
    // by address and sends no Origin. Anything else is refused before a route runs.
    const own = server.address()?.port;
    if (req.headers.origin !== undefined || ![`127.0.0.1:${own}`, `localhost:${own}`].includes(String(req.headers.host ?? '').toLowerCase())) {
      return json(res, 403, { error: 'host or origin not allowed', code: 'LocalPlayHostNotAllowed' });
    }
    const key = `${req.method} ${(req.url ?? '').split('?')[0]}`;
    const handle = handlers[key];
    if (!handle) return json(res, 404, { error: 'not found', code: 'NotFound' });
    // (F-D2, fix-703-fd: an arena relay's gate is asked AFTER the body is read — a submit is counted only when it is
    //  this relay wallet's own signed order — and its count is settled by the route's answer: kept on 2xx, given back
    //  on any refusal. Before F-D2 the count was taken on arrival, so any local process could spend or flag it.)
    let ticket = null;
    try {
      const body = req.method === 'POST' ? await readJson(req) : undefined;
      if (arena && req.method === 'POST') {
        const stop = arena.before((req.url ?? '').split('?')[0], body);
        if (stop?.status) return json(res, stop.status, { error: stop.detail, code: stop.error, ...(stop.retryAt ? { retryAt: stop.retryAt } : {}) });
        ticket = stop?.ticket ?? null;
      }
      // A client that goes away before the answer: the response closes
      // without having ended. (A request body completing is not a disconnect.)
      const ac = new AbortController(); res.on('close', () => { if (!res.writableEnded) ac.abort(); });
      const out = await handle(body, ac.signal);
      if (ticket) { arena.settle(ticket, true); ticket = null; }
      json(res, 200, out);
    } catch (e) {
      if (ticket) { arena.settle(ticket, false); ticket = null; }
      // (the preview's own errors carry their own status and code, and nothing of the binary's path or output)
      if (e instanceof ExpeditionPreviewError || e instanceof ExpeditionPrepareError || e instanceof ConquestPrepareError) return json(res, e.status, { error: e.message, code: e.code });
      // (the economy routes' own refusals: their status and code, and for a send the runner refused, its signature)
      if (e instanceof LocalActError || e instanceof LocalMarchError) return json(res, e.status, { error: e.message, code: e.code, ...(e.detail ? { detail: e.detail } : {}) });
      // (only the body reader's own two errors: a route's refusal with the same status keeps its own code)
      if (e?.body === true && (e.status === 413 || e.status === 400)) return json(res, e.status, { error: e.message, code: e.status === 413 ? 'BodyTooLarge' : 'InvalidJson' });
      const a = errorAnswer(e); json(res, a.status, a.body);
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port, close: () => new Promise(r => { act?.close(); march?.close(); /* (first: a submit still inside an await must find the relay closed before it could send) */ relay.close(); preview?.close(); resident?.close(); conquest?.close(); server.close(() => r()); }) }));
  });
}

const FLAGS = { '--rpc': 'rpc', '--program': 'program', '--season': 'season', '--wallet': 'wallet', '--ruleset-hash': 'rulesetHash',
  '--prepare-bin': 'prepareBin', '--cu-limit': 'cuLimit', '--loaded-limit': 'loadedLimit', '--listen-port': 'port' };
const OPTIONAL = { '--preview-bin': 'previewBin', '--resident-bin': 'residentBin', '--conquest-bin': 'conquestBin', '--conquest-capability': 'conquestCapability',
  '--runner-instance': 'runnerInstance', '--economy': 'economy', '--march-trial': 'marchTrial', '--resident-turns': 'residentTurns',
  // (ai-marketplace-p1, owner Q-V703-1 (b): an AI General arena relay's fair-play caps — arena/relay-caps.mjs)
  '--arena-caps': 'arenaCaps' };
/** `--march-trial local-march-trial-v1` (TEST-ONLY; needs `--economy`): the march capability answers `trial: true`. */
export const MARCH_TRIAL_MODE = 'local-march-trial-v1';
/**
 * `--economy page-signed-v1` (optional; off unless given, in exactly these words): serve the three routes of the
 * page-signed economy commands (local-play-act.mjs: Join, PlaceHome, Harvest, Build, Train, Muster — the relay's one
 * wallet as fee payer and actor, the stated intent rebuilt and compared, the real accounts read, ONE send). Without
 * the flag the routes are not there (404), as before, and the page says "local play is reads only". Any other value
 * refuses the start. It needs no binary: the message is built by the page with the game's own builder and checked here.
 */
export const ECONOMY_MODE = 'page-signed-v1';
/**
 * `--runner-instance <64 lowercase hex>` (optional): the instance id of the ONE runner this relay serves, as that
 * runner stated it on its own metadata line and the launcher handed it on. With it, a sent transaction can be settled
 * as "did not take effect" by that very runner's own not-found past the message's validity (local-play-relay.mjs).
 * Without it — a runner that states none — everything works as before and nothing is ever settled that way. A value
 * that is not exactly 64 lowercase hex (or is all zeros) refuses the start: a wrong id is never ignored.
 */
export const RUNNER_INSTANCE_RE = /^[0-9a-f]{64}$/;
export const CONQUEST_CAPABILITY_MAX_BYTES = 4096;
/**
 * The world capability of this start (`--conquest-capability <absolute path>`): one small JSON object, read ONCE at
 * start. It is only read here; whether it is this relay's world is decided by createLocalPlayConquest
 * (`conquestCapabilityProblems` against the relay's own program, Season and runner), and it opens nothing while an
 * opening condition is not established. Throws on anything but a readable, bounded JSON object.
 */
/**
 * At most `limit + 1` bytes of a regular file, through ONE descriptor: the kind of file is asked of that descriptor
 * (not of the path, so nothing can be swapped between a check and the read), and the read itself stops at the bound,
 * however large the file is or grows. Throws when it is not a regular file or cannot be read.
 */
export function readBounded(file, limit) {
  const fd = openSync(file, 'r');
  try {
    if (!fstatSync(fd).isFile()) throw new Error('not a regular file');
    const buffer = Buffer.alloc(limit + 1); let size = 0;
    for (;;) { const n = readSync(fd, buffer, size, buffer.length - size, null); if (n <= 0) break; size += n; if (size === buffer.length) break; }
    return buffer.subarray(0, size);
  } finally { closeSync(fd); }
}
export function readConquestCapability(file, read = readBounded) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || file.includes('\0')) throw new Error('--conquest-capability must be an absolute path');
  let bytes; try { bytes = read(file, CONQUEST_CAPABILITY_MAX_BYTES); } catch { throw new Error('--conquest-capability cannot be read'); }
  if (!(bytes?.length > 0) || bytes.length > CONQUEST_CAPABILITY_MAX_BYTES) throw new Error('--conquest-capability must be a small JSON file');
  let value; try { value = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { throw new Error('--conquest-capability is not JSON'); }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('--conquest-capability must be a JSON object');
  return value;
}
/** The command line: `--local-play` and each flag exactly once; `--preview-bin` and `--resident-bin` may each be left out (then that route is not served). */
export function parseArgs(argv) {
  const cfg = {}; let localPlay = false, coexist = false, noWideOrders = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--local-play') { if (localPlay) throw new Error('--local-play twice'); localPlay = true; continue; }
    // (verify-pr163: an external resident's relay in a wide world — no wide-land orders; see the header)
    if (argv[i] === '--no-wide-orders') { if (noWideOrders) throw new Error('--no-wide-orders twice'); noWideOrders = true; continue; }
    // (TEST-ONLY: the ②+⑨+⑩ coexist lane — the launcher's `--coexist`; the relay's ruleset pin is then RULESET_HASH_V4)
    if (argv[i] === '--coexist') { if (coexist) throw new Error('--coexist twice'); coexist = true; continue; }
    const k = FLAGS[argv[i]] ?? OPTIONAL[argv[i]];
    if (!k || i + 1 >= argv.length || Object.hasOwn(cfg, k)) throw new Error(`bad argument ${argv[i]}`);
    cfg[k] = argv[++i];
  }
  if (Object.values(FLAGS).some(k => !Object.hasOwn(cfg, k))) throw new Error('every flag is required: ' + Object.keys(FLAGS).join(' '));
  const port = Number(cfg.port); delete cfg.port;
  const previewBin = cfg.previewBin ?? null; delete cfg.previewBin;   // (apart from the relay's closed configuration)
  const residentBin = cfg.residentBin ?? null; delete cfg.residentBin;
  const conquestBin = cfg.conquestBin ?? null; delete cfg.conquestBin;
  const conquestCapability = cfg.conquestCapability ?? null; delete cfg.conquestCapability;
  // (a capability is the conquest route's and nothing else's: without the route it is refused, not ignored)
  if (conquestCapability !== null && conquestBin === null) throw new Error('--conquest-capability needs --conquest-bin');
  if (conquestCapability !== null && !path.isAbsolute(conquestCapability)) throw new Error('--conquest-capability must be an absolute path');
  const runnerInstance = cfg.runnerInstance ?? null; delete cfg.runnerInstance;   // (apart from the relay's closed configuration, like the binaries)
  if (runnerInstance !== null && (!RUNNER_INSTANCE_RE.test(runnerInstance) || /^0{64}$/.test(runnerInstance))) throw new Error('--runner-instance must be 64 lowercase hex');
  const economyWord = cfg.economy ?? null; delete cfg.economy;   // (apart from the relay's closed configuration)
  if (economyWord !== null && economyWord !== ECONOMY_MODE) throw new Error(`--economy must be ${ECONOMY_MODE}`);
  const trialWord = cfg.marchTrial ?? null; delete cfg.marchTrial;   // (apart from the relay's closed configuration)
  if (trialWord !== null && trialWord !== MARCH_TRIAL_MODE) throw new Error(`--march-trial must be ${MARCH_TRIAL_MODE}`);
  if (trialWord !== null && economyWord === null) throw new Error('--march-trial needs --economy');
  const residentTurns = cfg.residentTurns ?? null; delete cfg.residentTurns;   // (apart from the relay's closed configuration)
  const arenaCaps = cfg.arenaCaps ?? null; delete cfg.arenaCaps;   // (apart from the relay's closed configuration)
  if (arenaCaps !== null && (!path.isAbsolute(arenaCaps) || arenaCaps.includes('\0'))) throw new Error('--arena-caps must be an absolute path');
  if (residentTurns !== null && (!path.isAbsolute(residentTurns) || residentTurns.includes('\0'))) throw new Error('--resident-turns must be an absolute path');
  if (noWideOrders && residentTurns === null) throw new Error('--no-wide-orders needs --resident-turns (a resident\'s relay)');
  if (noWideOrders && conquestBin !== null) throw new Error('--no-wide-orders is not accepted with --conquest-bin');
  if (String(port) !== String(Number.parseInt(port, 10))) throw new Error('--listen-port');
  return { port, cfg: { localPlay, ...cfg }, previewBin, residentBin, conquestBin, conquestCapability, runnerInstance, economy: economyWord !== null, marchTrial: trialWord !== null, ...(residentTurns === null ? {} : { residentTurns }), ...(coexist ? { coexist: true } : {}), ...(noWideOrders ? { noWideOrders: true } : {}), ...(arenaCaps === null ? {} : { arenaCaps }) };
}

/**
 * The economy routes of a start, from the parsed command line: none unless `--economy page-signed-v1` was given;
 * otherwise `createLocalPlayAct` over the relay's own configuration, with the one runner instance when there is one.
 * `create` is for tests.
 */
export function actFromArgs({ cfg, economy = false, runnerInstance = null, turns = null, noWideOrders = false }, { create = createLocalPlayAct } = {}) {
  if (economy !== true) return null;
  return create({ cfg, ...(runnerInstance === null ? {} : { runnerInstance }), ...(turns === null ? {} : { turns }), ...(noWideOrders === true ? { noWideOrders: true } : {}) });
}

/**
 * The ordinary march's routes of a start: ONLY with `--economy page-signed-v1`, `--march-trial local-march-trial-v1` and
 * `--runner-instance`; never otherwise (default closed). `create` is for tests.
 */
export function marchFromArgs({ cfg, economy = false, runnerInstance = null, marchTrial = false, turns = null }, { create = createLocalPlayMarch } = {}) {
  // DEFAULT CLOSED: the economy flag alone serves no march. Only the test-only trial word, with the economy routes and
  // a pinned runner instance, builds it (createLocalPlayMarch refuses anything less as well).
  if (economy !== true || marchTrial !== true || runnerInstance === null) return null;
  return create({ cfg, runnerInstance, trial: true, ...(turns === null ? {} : { turns }) });
}

/**
 * The conquest routes of a start, from the parsed command line: none without `--conquest-bin`; otherwise the
 * capability file is read once (when given) and handed, with the relay's own configuration, to
 * createLocalPlayConquest, which holds it to the relay's pins and to the opening conditions. Every failure throws:
 * a relay asked for the route does not start without it (fail closed), it never starts with a looser one.
 *
 * What a capability is: a statement the launcher wrote for THIS start from values it checked. It is not signed and
 * proves nothing by itself; that it is this start's is the launcher's responsibility. The relay only refuses one
 * that does not name its own program, Season and runner, and then serves nothing but that capability's city.
 */
export function conquestFromArgs({ cfg, conquestBin, conquestCapability, runnerInstance = null, turns = null }, { read = readBounded, create = createLocalPlayConquest } = {}) {
  if (conquestBin === null || conquestBin === undefined) {
    if (conquestCapability !== null && conquestCapability !== undefined) throw new Error('--conquest-capability needs --conquest-bin');
    return null;
  }
  const capability = conquestCapability === null || conquestCapability === undefined ? null : readConquestCapability(conquestCapability, read);
  // (the runner instance is handed on only when one was given: the call is the same as before for a runner that states none)
  return create({ cfg, conquestBin, capability, ...(runnerInstance === null ? {} : { runnerInstance }), ...(turns === null ? {} : { turns }) });
}

/**
 * The relays of a start, from the parsed command line: the depart relay, the resident (return) relay when its binary
 * was given, and the conquest routes (`conquestFromArgs`). The ONE runner instance of the command line, when there is
 * one, goes to all three alike — they send to the same runner. `make` is for tests.
 */
export function relaysFromArgs({ cfg, residentBin = null, conquestBin = null, conquestCapability = null, runnerInstance = null, turns = null },
  { relay = createLocalPlayRelay, resident = createLocalPlayResident, conquest = conquestFromArgs } = {}) {
  const pinned = { ...(runnerInstance === null ? {} : { runnerInstance }), ...(turns === null ? {} : { turns }) };
  return { relay: relay({ cfg, ...pinned }), resident: residentBin === null ? null : resident({ cfg, residentBin, ...pinned }),
    conquest: conquest({ cfg, conquestBin, conquestCapability, runnerInstance, ...(turns === null ? {} : { turns }) }) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const { port, cfg, previewBin, residentBin, conquestBin, conquestCapability, runnerInstance, economy, marchTrial, residentTurns, coexist, noWideOrders = false, arenaCaps = null } = parseArgs(process.argv.slice(2));
    // (TEST-ONLY coexist lane: selected before anything is built, so every pin of this process follows it)
    if (coexist === true) selectLocalLane(COEXIST_LANE);
    // (a resident's relay: one action per bell on every send route — the same lease for all of them)
    const turns = residentTurnsFromArgs(residentTurns);
    // (the three relays that SEND: depart, resident, conquest — with the one runner instance when the command line
    //  gives one. The conquest routes throw while an opening condition is not established: asking does not open them)
    // (`--no-wide-orders`, verify-pr163: no Return/Dissolve relay, no Reveal, no expedition preview, no Depart route)
    const { relay, resident, conquest } = relaysFromArgs({ cfg, residentBin: noWideOrders ? null : residentBin, conquestBin, conquestCapability, runnerInstance, turns });
    // (the Reveal routes over the same pins: the same wallet, program, Season and loopback runner)
    const reveal = noWideOrders ? null : createLocalPlayReveal({ cfg });
    const preview = previewBin === null || noWideOrders ? null : createLocalPlayPreview({ cfg, previewBin });
    // (the page-signed economy commands: only when the command line asks for them in words)
    const act = actFromArgs({ cfg, economy, runnerInstance, turns, noWideOrders });
    const march = marchFromArgs({ cfg, economy, runnerInstance, marchTrial, turns });
    // (ai-marketplace-p1: an arena relay's caps — read once at start; a malformed file refuses the start)
    const arena = arenaCaps === null ? null : createRelayArenaGate(readArenaCaps(arenaCaps), { wallet: cfg.wallet });
    const s = await serveLocalPlayRelay(relay, port, { reveal, preview, resident, conquest, act, march, depart: !noWideOrders, arena });
    console.log(JSON.stringify({ schema: 'frontier-local-play-relay-v1', listen: `127.0.0.1:${s.port}`, ...relay.info() }));
    const stop = () => s.close().then(() => process.exit(0));
    process.on('SIGINT', stop); process.on('SIGTERM', stop);
  } catch (e) {
    console.error('local-play relay: ' + e.message);
    process.exit(2);
  }
}
