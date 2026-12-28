// Wylls (M1) relay — free, sponsored player
// transactions for one season of the `permutation-frontier` program
// (contract §8.3). No money: the relay pool pays fees, the Citizen's rent at
// Join, the Holding-rent escrow at FileTicket and the Depart escrow, all
// test SOL, within per-citizen quotas.
//
//   node src/frontier/server.mjs --program <id> --season <n>
//        [--rpc http://127.0.0.1:41010]         the chain (frontier-localnet in the local stack)
//        [--port 41030 --public-port 41033]     operator and public listeners (both 127.0.0.1;
//                                               M1 ports only: 41000–41999, never a reserved one)
//        [--herald-peer 127.0.0.1]              the herald's loopback address (its X-Forwarded-For is trusted)
//        [--public-proxy xff|none]              what faces the browsers in front of the herald: a TLS proxy that sets
//                                               X-Forwarded-For to the client's address, or the herald itself;
//                                               required off localnet without --dev (fix-gw-highs, audit M-2)
//        [--herald http://127.0.0.1:41040]      published in GET /f/season
//        [--keeper http://127.0.0.1:41050 --keeper-token-file F]   the keeper link (/f/reveal, /f/nudge)
//        [--pool-size 150 --master-seed-file F] the relay pool (pool_id "relay"; < 150 only with --dev)
//        [--gate-key-file F]                    the join-gate keypair (playtest preset; invites)
//        [--prize-program ID --prize-mint M]    the season's test-asset prize pool (x402 entry: routes/prize.mjs)
//        [--faucet-key-file F --faucet-amount N] the test mint's authority: POST /f/faucet (localnet only)
//        [--invite-secret-file F --state-file F --min-pool-sol 1 --dev]
//        [--agent-wallet --agent-custody-key-file F --agent-keys-dir D --agent-state-file F
//         --agent-inference-price N --agent-game-prices-file F --agent-reconcile-ms N]
//                                               the agent wallet (docs/agent-wallet/DESIGN.md): operator-held test
//                                               custody of the prize mint's test USDC, off by default, localnet only
//        [--agent-runner --agent-tick-ms N --agent-llm URL]   the in-process runner for agents in auto mode
//        [--resident-turns-dir D]               one action per resident per bell (resident-turns.mjs): the lease
//                                               directory; default `resident-turns/` next to --state-file. Always on.
//        [--rpc-fallback URL[,URL]]             READS ONLY (get* methods) on a transport failure of the URL before;
//                                               a transaction is never sent to a fallback, and the reads that
//                                               settle a send (status, history, height, blockhash) stay on --rpc
//                                               (rpc-fallback.mjs PRIMARY_ONLY_READS)
//        [--data-dir D]                         default directory of --state-file, --invite-secret-file,
//                                               --master-seed-file, the agent files and operator-token
//                                               (absent: .local/frontier in the source tree)
//        [--operator-token-file F]              the operator token from a file (a systemd LoadCredential=)
//   Every flag also as FRONTIER_* (config.mjs); the operator token from
//   FRONTIER_OPERATOR_TOKEN, else --operator-token-file / FRONTIER_OPERATOR_TOKEN_FILE, else (PS_OPERATOR_TOKEN or)
//   <data-dir or .local/frontier>/operator-token (created on first use).
//
// The relay starts no chain and sends no transaction of its own; it only
// co-signs what players built, after the checks in routes/relay.mjs.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Connection } from '@solana/web3.js';
import { loadOrCreateKeypairSync } from '../../client/src/keys.mjs';
import { createStateStore, operatorToken } from '../config.mjs';
import { createResidentTurns } from './resident-turns.mjs';
import { Custody } from './agent/custody.mjs';
import { lockStateFile } from './agent/lock.mjs';
import { attachAgentWallet } from './agent/gateway.mjs';
import { AgentKeyring } from './agent/keyring.mjs';
import { AgentObserver, AgentScheduler, llmDecider, ruleDecider } from './agent/runner.mjs';
import { createLlm } from '../../citizens/mind/llm.mjs';
import { createFrontierApps, everyMinute } from './app.mjs';
import { readFallbackFetch, fallbackLogger, rpcHealthOf, timedFetch } from './rpc-fallback.mjs';
import { FRONTIER_DIR, OPERATOR_TOKEN_FILE, existingKeypair, loadFrontierConfig, persistInitialRelayState, requireExistingRelayFiles, runIdentity, sameRun, secretFile,
  validateAgentDepositSends, validateRelayRecords } from './config.mjs';
import { InviteBook } from './invites.mjs';
import { KeeperLink } from './keeperlink.mjs';
import { PayerPool, RELAY_POOL_ID } from './payers.mjs';

const listen = (server, port, host) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, host, () => { server.off('error', reject); resolve(server.address().port); });
});

/**
 * The public listener's limits (v1-ops-gaps-3, D-verify-pr818-2). The WHOLE request (head + body) within 30 s, the
 * head alone within 10 s (as the herald for a remote peer and the public MCP), checked every second.
 *
 * Why both are set: Node's check (src/node_http_parser.cc `ConnectionsList::Expired`, Node 20 and 23) SWAPS the two
 * when `headersTimeout` > `requestTimeout`. Until v1-ops-gaps-3 only `requestTimeout` (15 s) was set, after
 * construction, so `headersTimeout` kept its default 60 s: the head was cut at 15 s, but a request whose head was
 * complete and whose body stalled was cut only after 60 s (reports/v1-ops-gaps-3.md, evidence probe-node-*.log). With
 * `headersTimeout` ≤ `requestTimeout` Node's own `requestTimeout` is the body-read deadline: 408 and the socket closed.
 *
 * 30 s for the whole request: the largest body is 64 KiB (FRONTIER_MAX_BODY_BYTES), which still arrives at ~20 kbit/s
 * (a GPRS-class mobile link; real bodies are a signed transaction of ≤ 1,232 bytes or a ≤ 16 KiB prepare request).
 * Behind the herald's `/gw` (production) the herald reads the whole body first and sends it on loopback in one write,
 * so the client's speed never reaches this limit there; it bounds a directly exposed public port.
 */
export const PUBLIC_REQUEST_TIMEOUT_MS = 30_000;
/** The head (request line + headers) within this; ≤ PUBLIC_REQUEST_TIMEOUT_MS (see above). */
export const PUBLIC_HEADERS_TIMEOUT_MS = 10_000;
/**
 * (v1-ops-gaps-2) How often Node checks both limits. Node only checks requestTimeout / headersTimeout every
 * `connectionsCheckingInterval` (default 30 s), so a 15 s limit closed a half-sent request after 15–45 s (21.4 s
 * measured, reports/v1-herald-harden.md); every second makes it the limit + ≤ 1 s. As the public MCP (#814).
 */
export const PUBLIC_CHECK_INTERVAL_MS = 1_000;

/**
 * The public listener (not yet listening): the limits above; nothing else changed. `headersTimeoutMs` is capped at
 * `requestTimeoutMs` (a larger one would make Node swap them: see PUBLIC_REQUEST_TIMEOUT_MS).
 */
export function createPublicServer(handler, { requestTimeoutMs = PUBLIC_REQUEST_TIMEOUT_MS, headersTimeoutMs = PUBLIC_HEADERS_TIMEOUT_MS,
  checkIntervalMs = PUBLIC_CHECK_INTERVAL_MS } = {}) {
  return http.createServer({ connectionsCheckingInterval: checkIntervalMs, requestTimeout: requestTimeoutMs,
    headersTimeout: Math.min(headersTimeoutMs, requestTimeoutMs) }, handler);
}

/** Build and start the relay; returns `{ctx, servers, ports, close()}`. */
/**
 * The relay's Connection: `new Connection(cfg.rpc, 'confirmed')` whose every call gives up after a while (timedFetch);
 * with --rpc-fallback, reads that fail in transport on one URL are asked of the next (rpc-fallback.mjs), every write goes
 * to cfg.rpc only.
 * (p1-vps-migration-blockers) The URL list has one health object per cfg (rpcHealthOf): a circuit breaker per URL,
 * counters for GET /f/operator/rpc and, with --cluster devnet, a genesis check of each fallback before its first read.
 */
export function relayConnection(cfg, { log = console.log, fetch: f } = {}) {
  const timed = timedFetch(f);
  return new Connection(cfg.rpc, { commitment: 'confirmed', fetch: !cfg.rpcFallback?.length ? timed
    : readFallbackFetch({ urls: [cfg.rpc, ...cfg.rpcFallback], fetch: timed, onFallback: fallbackLogger(log), health: rpcHealthOf(cfg, { log }) }) });
}

export async function startFrontierRelay(cfg, { log = console.log, connection = relayConnection(cfg, { log }) } = {}) {
  requireExistingRelayFiles(cfg);
  const store = createStateStore(cfg.stateFile);
  const savedState = store.load();
  store.state ??= {};
  if (savedState !== null) {
    if (!sameRun(savedState.runIdentity, cfg)) throw new Error('relay state belongs to another run or has no run identity');
    // A normal restart must not fill missing signed-send journals with an
    // empty object and forget transactions that might already have landed.
    validateRelayRecords(savedState, { prize: !!cfg.prizeProgram });
  }
  const createSecrets = savedState === null && !cfg.requireExistingState;
  const masterSeed = secretFile(cfg.masterSeedFile, { create: createSecrets });
  const inviteSecret = secretFile(cfg.inviteSecretFile, { create: createSecrets });
  if (savedState !== null) {
    const hash = bytes => createHash('sha256').update(bytes).digest('hex');
    if (savedState.runIdentity.masterSeedSha256 !== hash(masterSeed)
        || savedState.runIdentity.inviteSecretSha256 !== hash(inviteSecret)) {
      throw new Error('relay state and saved secrets disagree; refusing resume');
    }
  }
  const pool = new PayerPool({ masterSeed, n: cfg.poolSize, poolId: RELAY_POOL_ID, dev: cfg.dev, minLamports: cfg.minPayerLamports });
  const gateKey = cfg.gateKeyFile ? (!createSecrets ? existingKeypair(cfg.gateKeyFile, 'join gate key') : loadOrCreateKeypairSync(cfg.gateKeyFile)) : null;
  const faucetKey = cfg.prizeProgram && cfg.faucetKeyFile ? (!createSecrets ? existingKeypair(cfg.faucetKeyFile, 'faucet key') : loadOrCreateKeypairSync(cfg.faucetKeyFile)) : null;
  if (savedState !== null && (savedState.runIdentity.gate !== (gateKey?.publicKey.toBase58() ?? null)
      || savedState.runIdentity.faucet !== (faucetKey?.publicKey.toBase58() ?? null))) {
    throw new Error('relay state and saved keys disagree; refusing resume');
  }
  cfg.prizeLedgerFile ??= cfg.prizeProgram ? path.join(path.dirname(cfg.stateFile), 'prize-ledger.json') : null;
  const invites = new InviteBook({ secret: inviteSecret, seasonId: cfg.seasonId, store });
  const keeper = cfg.keeperUrl ? new KeeperLink({ url: cfg.keeperUrl, tokenFile: cfg.keeperTokenFile }) : null;
  const apps = createFrontierApps({ cfg, connection, pool, keeper, invites, gateKey, faucetKey, store, log });
  // One action per resident per bell (Q16-2): the lease every sponsored resident write takes (routes/relay.mjs).
  apps.ctx.residentTurns = createResidentTurns({ dir: path.resolve(cfg.residentTurnsDir ?? path.join(path.dirname(cfg.stateFile), 'resident-turns')) });
  // Persist an empty first-run ledger before listening, so a later resume can
  // distinguish a never-used quota/invite/faucet book from a lost file. Do
  // this before an agent wallet can begin any background reconciliation.
  if (savedState === null) {
    persistInitialRelayState(store, cfg, {
      masterSeed, inviteSecret,
      gate: gateKey?.publicKey.toBase58() ?? null,
      faucet: faucetKey?.publicKey.toBase58() ?? null,
    });
  }
  const agents = cfg.agentWallet ? startAgentWallet(cfg, apps.ctx, { connection, pool, log }) : null;
  const operator = http.createServer(apps.operator);
  const pub = cfg.publicPort ? createPublicServer(apps.public) : null;
  const ports = { operator: await listen(operator, cfg.port, '127.0.0.1') };
  if (pub) ports.public = await listen(pub, cfg.publicPort, cfg.publicHost);
  // (only now: a gateway started a second time by mistake gets no ports, and must not write the running one's file)
  const tidy = everyMinute(apps.ctx), minute = () => { try { tidy(); } catch (e) { log(`frontier relay: the state file could not be written: ${e.message}`); } };
  minute();
  const minutes = setInterval(minute, 60_000);
  minutes.unref();
  log(`frontier relay: program ${cfg.programId} season ${cfg.seasonId} (${apps.ctx.addresses.season}); pool ${pool.size} payers; `
    + `operator 127.0.0.1:${ports.operator}${pub ? `, public ${cfg.publicHost}:${ports.public}` : ''}${gateKey ? `; join gate ${gateKey.publicKey.toBase58()}` : ''}`);
  const close = () => { clearInterval(minutes); agents?.stop(); apps.ctx.expeditionPreview?.close(); apps.ctx.expeditionPrepare?.close(); apps.ctx.expeditionDepartPrepare?.close(); return Promise.all([operator, pub].filter(Boolean).map(s => new Promise(r => s.close(r)))); };
  return { ctx: apps.ctx, servers: { operator, public: pub }, ports, close, agents };
}

/**
 * The agent wallet over the relay's context: its own state file, the
 * custody keypair (created on first use, mode 0600), the agent keyring,
 * the prices, a reconcile timer and (--agent-runner) the scheduler.
 * Returns `{gateway, scheduler, stop()}`.
 */
export function startAgentWallet(cfg, ctx, { connection, pool, log = console.log }) {
  const store = createStateStore(cfg.agentStateFile ?? path.join(path.dirname(cfg.stateFile), 'agent-wallet.json'));
  // One writer per state file: a second relay process on it could spend the same balance twice (lock.mjs).
  const lock = lockStateFile(store.file);
  process.once('exit', () => lock.release());
  let savedState;
  try {
    savedState = store.load();
    if (savedState !== null) {
      if (!sameRun(savedState.runIdentity, cfg)) throw new Error('agent wallet state belongs to another run or has no run identity');
      validateAgentDepositSends(savedState.agentWallet);
    }
  } catch (e) {
    lock.release();
    throw e;
  }
  // (only now: locked, so nobody is writing one, and the file is there, whole and this run's. Without it a copy may be the last there is.)
  if (savedState !== null) store.dropLeftCopies();
  store.state ??= {};
  let custodyKey;
  try {
    custodyKey = savedState !== null || cfg.requireExistingState
      ? existingKeypair(cfg.agentCustodyKeyFile, 'agent custody key') : loadOrCreateKeypairSync(cfg.agentCustodyKeyFile);
    if (savedState !== null && savedState.runIdentity.custody !== custodyKey.publicKey.toBase58()) {
      throw new Error('agent wallet state and custody key disagree; refusing resume');
    }
  } catch (e) {
    lock.release();
    throw e;
  }
  // Localnet (the only cluster the config allows) reports no token balances; anywhere else they are required.
  // The in-process local chain keeps every transaction, so a missing one past its lifetime never landed; any other
  // node must prove its history covers the transaction before a sent withdrawal or hold is given back (fate.mjs).
  const fullHistory = cfg.cluster === 'localnet';
  const custody = new Custody({ connection, keypair: custodyKey, mint: cfg.prizeMint, pool, blockhashes: ctx.blockhashes, strictBalances: cfg.cluster !== 'localnet', fullHistory });
  const game = cfg.agentGamePricesFile ? JSON.parse(readFileSync(cfg.agentGamePricesFile, 'utf8')) : {};
  const gateway = attachAgentWallet(ctx, { store, keyring: new AgentKeyring({ dir: cfg.agentKeysDir }), custody, prices: { inference: String(cfg.agentInferencePrice), game }, unresolvedReleaseMs: cfg.agentUnresolvedReleaseMs ?? null, fullHistory, log });
  if (savedState === null) {
    store.state.runIdentity = { ...runIdentity(cfg), custody: custodyKey.publicKey.toBase58() };
    store.save();
  }
  const reconcile = setInterval(() => gateway.reconcile().catch(e => log(`agent wallet: reconcile failed: ${e.message}`)), cfg.agentReconcileMs);
  reconcile.unref();
  gateway.reconcile().catch(e => log(`agent wallet: reconcile at start failed: ${e.message}`));
  let scheduler = null;
  if (cfg.agentRunner) {
    const decider = cfg.agentLlmUrl ? llmDecider({ llm: createLlm({ url: cfg.agentLlmUrl, alias: cfg.agentLlmAlias ?? undefined }), strictSchema: cfg.agentLlmStrictSchema === true }) : ruleDecider();
    // The observer reads the herald (public records): without a herald URL every tick asks (the old behaviour).
    const observer = cfg.heraldUrl ? new AgentObserver({ heraldUrl: cfg.heraldUrl }) : null;
    scheduler = new AgentScheduler({ gateway, decider, tickMs: cfg.agentTickMs, observer, minCallGapMs: cfg.agentMinCallGapMs, ownerCallGapMs: cfg.agentOwnerCallGapMs, maxCallsPerDay: cfg.agentMaxCallsPerDay, log });
    scheduler.start();
    gateway.runner = { tickMs: cfg.agentTickMs, decider: decider.name, free: decider.free === true, schema: cfg.agentLlmUrl ? (cfg.agentLlmStrictSchema === true ? 'strict' : 'loose') : null, eventDriven: !!observer, minCallGapMs: cfg.agentMinCallGapMs, ownerCallGapMs: cfg.agentOwnerCallGapMs, maxCallsPerDay: cfg.agentMaxCallsPerDay, stats: scheduler.stats };
  }
  log(`agent wallet: custody ${custody.authority} (token account ${custody.account}, mint ${custody.mint}); ${gateway.ledger.agents().length} agent(s); `
    + `inference ${gateway.prices.inference}/call, ${Object.keys(game).length} priced game action(s); state ${store.file}`
    + (scheduler ? `; runner every ${cfg.agentTickMs} ms (${scheduler.decider.name})` : ''));
  return { gateway, scheduler, stop() { clearInterval(reconcile); scheduler?.stop(); lock.release(); } };
}

async function main() {
  const cfg = loadFrontierConfig(process.argv.slice(2), process.env);
  cfg.operatorToken ??= operatorToken({ file: path.join(cfg.dataDir ?? FRONTIER_DIR, OPERATOR_TOKEN_FILE) });
  const relay = await startFrontierRelay(cfg);
  const stop = () => relay.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => {
    console.error(e.message);
    process.exit(1);
  });
}
