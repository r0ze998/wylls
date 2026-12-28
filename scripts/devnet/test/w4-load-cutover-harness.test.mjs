// p2-w4-load-cutover-harness-1223: the World 4 load / soak harness, the RPC failover drill and the zero-VPS cut-over
// dry run (scripts/devnet/load/). KEY-FREE and loopback only: every server binds 127.0.0.1 on an ephemeral port, no
// devnet / mainnet call, no key, nothing written outside a temp dir the code under test removes itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadGatewayCode, publicRouteLimits, REPO_ROOT, rpcFallback } from '../load/gateway-code.mjs';
import { allowedPort, createClock, createLeakScanner, createRpcNode, createStore, closeClients, DEVNET_GENESIS, httpText, MAINNET_GENESIS, percentiles, prng, rpcCall } from '../load/mock-world.mjs';
import { MAX_AGENTS, MIN_AGENTS, parseArgs as soakArgs, plan, renderMarkdown as soakMarkdown, runSoak, SOAK_SCHEMA } from '../load/soak-harness.mjs';
import { cutOver, DRILL_SCHEMA, FAULTS, genesisGate, parseArgs as drillArgs, renderMarkdown as drillMarkdown, runDrill } from '../load/rpc-failover-drill.mjs';
import { CUTOVER_STEPS, DRYRUN_SCHEMA, INJECTIONS, LIVE_W4_GATEWAY_FLAGS, OVERLAY_WORLD4, overlayNeeded, parseArgs as dryArgs, planProblems, renderMarkdown as dryMarkdown, runbookStartOrder, runDryRun, startOrderProblems, verifyPins } from '../load/vps-cutover-dryrun.mjs';

const LOAD = path.join(REPO_ROOT, 'scripts/devnet/load');
const failedIds = s => s.checks.filter(c => c.ok === false || c.status === 'FAIL').map(c => c.id);

test('the loader runs the gateway\'s own source: sponsor book, limiter, client address, error answers', async () => {
  const gw = await loadGatewayCode();
  assert.deepEqual(gw.sources.map(s => s.file), ['permutation-gateway/src/frontier/join-sponsor.mjs', 'permutation-gateway/src/frontier/address-tags.mjs', 'permutation-gateway/src/guards.mjs', 'permutation-gateway/src/routes/errors.mjs', 'permutation-gateway/src/frontier/rpc-fallback.mjs']);
  for (const s of gw.sources) assert.match(s.sha256, /^[0-9a-f]{64}$/);
  // the defaults the soak relies on are read from the code, not written here twice
  assert.deepEqual({ ...gw.SPONSOR_JOIN_DEFAULTS }, { perWallet: 1, perIp: 3, perGuest: 1, requireGuest: false, dayOffsetMinutes: 540 });
  assert.equal(gw.addressBucket('2001:db8:44:1::9'), '2001:db8:44:1::/64');
  assert.equal(gw.addressBucket('::ffff:203.0.113.7'), '203.0.113.7');
  // a limiter 429 carries Retry-After; a sponsor-cap 429 carries retryAt in the body and NO Retry-After header
  const clock = createClock();
  const limiter = new gw.RateLimiter({ now: clock.now });
  limiter.check('k', { burst: 1, perSecond: 0.5 });
  let e1 = null; try { limiter.check('k', { burst: 1, perSecond: 0.5 }); } catch (e) { e1 = e; }
  assert.ok(e1 instanceof gw.RouteError);
  assert.deepEqual(gw.errorResponse(e1), { status: 429, body: { error: 'too many requests; slow down', code: 'RateLimited' }, log: false, headers: { 'Retry-After': '2' } });
  const book = new gw.JoinSponsorBook({ limits: gw.sponsorJoinLimits({ sponsorJoin: true }), store: createStore(), now: clock.now, log() {} });
  book.reserve({ wallet: 'SIMWALLET001', ip: '203.0.113.7', worstLamports: 1 }).commit();
  let e2 = null; try { book.reserve({ wallet: 'SIMWALLET001', ip: '203.0.113.7', worstLamports: 1 }); } catch (e) { e2 = e; }
  const r = gw.errorResponse(e2);
  assert.equal(r.status, 429); assert.equal(r.body.code, 'SponsorWalletLimit'); assert.ok(Number.isInteger(r.body.retryAt)); assert.equal(r.headers, undefined);
  // the client address is the LAST X-Forwarded-For entry of a loopback peer: a client's own entry cannot choose it
  assert.equal(gw.clientIp({ socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '198.18.0.1, 203.0.113.7' } }, { trustProxy: true }), '203.0.113.7');
  assert.equal(gw.clientIp({ socket: { remoteAddress: '198.51.100.1' }, headers: { 'x-forwarded-for': '203.0.113.7' } }, { trustProxy: true }), '198.51.100.1');
});

test('the route limits come from app.mjs / routes/devnet-play.mjs as they are today', () => {
  assert.deepEqual(publicRouteLimits(), { 'GET /f/season': { burst: 20, perSecond: 2 }, 'GET /f/sponsor/join': { burst: 20, perSecond: 1 }, 'POST /f/join': { burst: 10, perSecond: 0.2 },
    'POST /f/relay': { burst: 40, perSecond: 2 }, 'POST /f/devnet-play/act/sponsored': { burst: 40, perSecond: 2 } });
});

test('ports: ephemeral or 41860-41869 only; 41920 and its range are refused before a socket opens', async () => {
  assert.equal(allowedPort(0), 0); assert.equal(allowedPort(41860), 41860); assert.equal(allowedPort('41869'), 41869);
  for (const p of [41920, 41859, 41870, 41989, 80, -1, 1.5, 'x']) assert.throws(() => allowedPort(p), /refused/);
  await assert.rejects(createRpcNode({ name: 'n', port: 41920 }), /port 41920 refused/);
});

test('small parts: frozen clock, prng, percentiles, leak scanner, rpcCall errors never carry a URL', async () => {
  const c = createClock({ startMs: 1000 });
  assert.equal(c.now(), 1000); c.jump(500); assert.equal(c.now(), 1500); assert.throws(() => c.jump(-1));
  const a = prng(7), b = prng(7); assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.deepEqual(percentiles([5, 1, 3, 2, 4]), { n: 5, p50: 3, p95: 5, p99: 5, max: 5 });
  assert.deepEqual(percentiles([]), { n: 0, p50: null, p95: null, p99: null, max: null });
  const leak = createLeakScanner([{ name: 'planted', value: 'CANARY-abcdef' }, { name: 'short', value: 'abc' }]);
  leak.scan('clean', 'nothing here'); leak.scan('dirty', { x: 'has CANARY-abcdef inside' });
  assert.deepEqual(leak.hits, [{ where: 'dirty', canary: 'planted' }]);
  assert.ok(!JSON.stringify(leak.summary()).includes('CANARY-abcdef'), 'the summary names a canary, never prints it');
  const node = await createRpcNode({ name: 'n', secretPath: '/v2/CANARY-path-123456' });
  try {
    assert.equal((await rpcCall()(node.url, 'getGenesisHash')).result, DEVNET_GENESIS);
    assert.equal((await httpText(node.url, { method: 'POST', body: '{}' })).headers['keep-alive'], undefined, 'no mock server ends an idle connection: a request on its way into it would be lost');
    const call = rpcCall({ timeoutMs: 150 });
    for (const mode of ['429', '502', 'not-json', 'reset', 'timeout']) {
      node.setFault(mode);
      await assert.rejects(call(node.url, 'getSlot'), e => e.transport === true && !/CANARY|127\.0\.0\.1/.test(e.message), mode);
    }
    node.setFault('ok');
    assert.equal((await rpcCall()(node.url.replace('CANARY-path-123456', 'wrong'), 'getSlot').catch(e => e)).status, 401, 'the path is the provider key');
  } finally { await node.close(); closeClients(); }
});

test('the real sponsor book under 400 interleaved reservations: exact caps, nothing held, fail closed', async () => {
  const gw = await loadGatewayCode();
  const clock = createClock(), store = createStore(), rand = prng(11);
  const limits = gw.sponsorJoinLimits({ sponsorJoin: true, sponsorFirstVillage: true, sponsorActs: true, cluster: 'devnet', sponsorJoinDailyCount: 30, sponsorJoinDailySol: 1, sponsorActsDailyCount: 50, sponsorActsPerWallet: 4, sponsorActsPerIp: 9 });
  const book = new gw.JoinSponsorBook({ limits, store, now: clock.now, log() {} });
  const tick = () => new Promise(r => setTimeout(r, Math.floor(rand() * 3)));
  const codes = {};
  const attempt = async (reserve, fail) => {
    let t; try { t = reserve(); } catch (e) { codes[e.code] = (codes[e.code] ?? 0) + 1; return false; }
    await tick();
    if (fail) { t.release(); return false; }
    t.commit(); await tick(); t.settle(1000); return true;
  };
  // 40 wallets on 10 networks (4 each), every Join sent 5 times at once; every 7th wallet's Joins all fail simulation
  const wave = order => Promise.all(order.map(i => { const w = i % 40; return attempt(() => book.reserve({ kind: 'join', wallet: `SIMWALLET${w}`, ip: `203.0.113.${w % 10}`, worstLamports: gw.DEVNET_WORST.join }), w % 7 === 0); }));
  const all = Array.from({ length: 200 }, (_, i) => i);
  const joins = await wave(all);
  const s1 = book.snapshot();
  assert.equal(joins.filter(Boolean).length, s1.used.count);
  assert.ok(s1.used.count <= 30 && s1.used.wallets === s1.used.count, 'one Join per wallet, never above the daily count');
  assert.deepEqual(s1.inFlight, { count: 0, lamports: 0 });
  // F-3 (doc): a reservation counts against the caps WHILE it is held. Here the first 30 reservations of the instant
  // take the day's 30 units; 5 of them fail simulation and give theirs back, but the 170 that came meanwhile were
  // already told SponsorDailyCount (retryAt = the operator's midnight) although 5 units are free again. No cap is ever
  // exceeded (the safe direction for money), and nothing is lost: sent again, wallets with room are admitted.
  assert.deepEqual([s1.used.count, codes.SponsorDailyCount, s1.left.count], [25, 170, 5]);
  await wave([...all].reverse());
  assert.equal(book.snapshot().used.count, 30, '10 networks × per-network 3 = 30 = the daily count: exactly full after one more round');
  assert.deepEqual(book.snapshot().inFlight, { count: 0, lamports: 0 });
  for (const n of Object.values(store.state.sponsorJoin.ips)) assert.ok(n <= 3);
  assert.ok(!JSON.stringify(store.state).includes('203.0.113.'), 'no client address in the state, only its day tag');
  // acts: 10 citizens on 2 networks, 20 acts each at once → per wallet 4, per network 9, so 18 in all
  const acts = await Promise.all(Array.from({ length: 200 }, (_, i) => attempt(() => book.reserveAct({ wallet: `SIMWALLET${i % 10}`, ip: `198.51.100.${i % 2}`, worstLamports: 10_000 }), false)));
  const s2 = book.snapshot();
  assert.equal(acts.filter(Boolean).length, 18); assert.equal(s2.acts.used.count, 18); assert.equal(s2.acts.inFlight.count, 0);
  assert.deepEqual(codes, { SponsorDailyCount: 360, SponsorIpLimit: 5, SponsorActIpLimit: 182 }, 'reservations are taken in one instant here, so the refusals are exact');
  // the day's count is full: a first village is refused by the shared count; a failed state write refuses the commit
  assert.throws(() => book.reserve({ kind: 'village', wallet: 'SIMWALLET1', ip: '203.0.113.1', worstLamports: 1 }), e => e.code === 'SponsorVillageDailyCount' && e.status === 429);
  clock.jump(86_400_000);
  const t = book.reserve({ kind: 'join', wallet: 'SIMWALLETnext', ip: '203.0.113.200', worstLamports: 1 });
  store.failNext = 1;
  assert.throws(() => t.commit(), e => e.code === 'SponsorBookUnavailable' && e.status === 503);
  t.release();
  assert.deepEqual([book.snapshot().used.count, book.snapshot().inFlight.count], [0, 0], 'nothing counted when the book could not be written');
});

test('plan: 12-24 agents, fixed groups, and the day-2 SOL cap binds before the count for every size', async () => {
  const gw = await loadGatewayCode();
  for (let n = MIN_AGENTS; n <= MAX_AGENTS; n++) {
    const p = plan(n, gw);
    assert.equal(p.agents.length, n);
    assert.deepEqual(['nat', 'v6', 'pair', 'unlucky'].map(g => p.agents.filter(a => a.group === g).length), [4, 4, 2, 1]);
    assert.equal(new Set(p.agents.map(a => a.wallet)).size, n);
    assert.ok(p.agents.some(a => a.kind === 'person') && p.agents.some(a => a.kind === 'ai'));
    assert.equal(p.expect.joins, n - 4);
    assert.ok(p.expect.day2Villages < p.expect.day2VillagesByCount && p.expect.day2Villages < n);
    assert.deepEqual(gw.sponsorJoinConfigProblems(p.cfg), [], 'the gateway accepts the simulated options');
  }
  for (const n of [11, 25, 12.5, NaN]) assert.throws(() => plan(n, gw), /--agents must be 12-24/);
});

let soak12 = null;
test('soak, 12 agents: every cap holds exactly under concurrency, 429s say when to come back, zero leaks', async () => {
  const s = soak12 = await runSoak({ agents: 12, seed: 4, soakMs: 200 });
  assert.deepEqual(failedIds(s), []);
  assert.equal(s.schema, SOAK_SCHEMA); assert.equal(s.verdict, 'PASS');
  assert.ok(s.checks.length >= 45, `${s.checks.length} checks`);
  const phase = n => s.phases.find(p => p.name === n);
  assert.deepEqual(phase('joins').statuses, { 200: 8, 400: 1, 429: 14 });
  assert.equal(phase('joins').codes.SponsorIpLimit + phase('joins').codes.SponsorWalletLimit + phase('joins').codes.SponsorGuestLimit, 14);
  assert.deepEqual(phase('newcomers').statuses, { 200: 6, 429: 6 });
  assert.deepEqual(phase('newcomers').codes, { SponsorDailyCount: 6 });
  assert.equal(phase('acts').statuses[200], s.expect.actsDaily - 1);
  assert.equal(phase('acts').statuses[502], 1);
  assert.equal(phase('day2').codes.SponsorVillageDailySol, 12 - s.expect.day2Villages);
  // backpressure: every limiter 429 has the header; a sponsor-cap 429 has retryAt in the body and (today) no header
  const b = s.backpressure;
  assert.ok(b.rateLimiter429 > 100); assert.equal(b.withRetryAfterHeader, b.rateLimiter429);
  assert.equal(b.sponsorCap429WithRetryAtBody + b.onceEverRefusals, b.sponsorCap429);
  assert.equal(b.sponsorCap429WithRetryAfterHeader, 0, 'if this changes the gateway now sends Retry-After on sponsor caps: update D-…-2 in the doc');
  assert.deepEqual([s.leaks.leaks, s.leaks.canaries.length], [0, 5]);
  assert.ok(s.leaks.textsScanned > 500);
  // sends: the primary only
  assert.deepEqual([s.rpc.fallback1.sends, s.rpc.fallback1.simulations], [0, 0]);
  // (81 sends without the timed part; what that adds depends on how much this machine gets done in 200 ms)
  assert.ok(s.rpc.primary.sends >= 81 && s.gateway.fallbackSwitches >= 1 && s.gateway.starts === 2);
  for (const r of ['all']) assert.ok(s.latencyMs[r].p50 > 0 && s.latencyMs[r].p95 >= s.latencyMs[r].p50);
  for (const r of ['GET /f/sponsor/join', 'POST /f/join', 'POST /f/relay', 'POST /f/devnet-play/act/sponsored', 'GET /h/season']) assert.ok(s.latencyMs.byRoute[r].n > 0, r);
  const text = JSON.stringify(s) + soakMarkdown(s);
  assert.ok(!/CANARY-(rpc-key|operator|relay|keeper)-[a-z0-9-]*[0-9a-f]{8}/.test(text), 'the summary carries no planted secret');
  assert.match(soakMarkdown(s), /^# World 4 soak \(mock, loopback\) — PASS/);
  assert.ok(s.notReal.length >= 4);
});

test('soak, 24 agents and a second run: same exact counts for a seed (frozen-clock phases are deterministic)', async () => {
  const big = await runSoak({ agents: 24, seed: 9, soakMs: 0 });
  assert.deepEqual(failedIds(big), []);
  assert.equal(big.people + big.aiAgents, 24);
  assert.deepEqual(big.phases.find(p => p.name === 'joins').statuses, { 200: 20, 400: 1, 429: 26 });
  const again = await runSoak({ agents: 12, seed: 4, soakMs: 0 });
  const exact = s => s.phases.filter(p => p.name !== 'soak' && p.name !== 'audit').map(p => [p.name, p.requests, p.statuses, p.codes]);
  assert.deepEqual(exact(again), exact(soak12), 'only the running-clock soak phase may differ between runs');
});

test('the audit can fail: a lifted per-network cap and a logged RPC URL are both caught', async () => {
  const lifted = await runSoak({ agents: 12, soakMs: 0, sabotage: 'network-cap' });
  assert.equal(lifted.verdict, 'FAIL');
  const ids = failedIds(lifted);
  for (const want of ['joins.admitted', 'joins.nat-group', 'joins.v6-group', 'audit.2026-12-23.caps-held']) assert.ok(ids.includes(want), `${want} in ${ids.join(', ')}`);
  const leaky = await runSoak({ agents: 12, soakMs: 0, sabotage: 'leak' });
  assert.deepEqual(failedIds(leaky), ['audit.zero-secret-leaks']);
  assert.deepEqual(leaky.leaks.where, ['rpc URL path (primary) in a log line']);
  await assert.rejects(runSoak({ sabotage: 'x' }), /unknown sabotage/);
});

test('RPC failover drill: five faults × two code paths, sends never fall over, genesis gate, finding F-1', async () => {
  const s = await runDrill({ timeoutMs: 100 });
  assert.deepEqual(failedIds(s), []);
  assert.equal(s.schema, DRILL_SCHEMA); assert.equal(s.verdict, 'PASS');
  assert.deepEqual(s.faults, ['429', 'timeout', '502', 'not-json', 'reset']); assert.deepEqual([...FAULTS], s.faults);
  assert.equal(s.scenarios.length, 5);
  for (const f of FAULTS) for (const id of ['reads-answered-by-the-secondary', 'cut-over-is-immediate', 'settling-reads-fail-on-the-primary-and-never-fall-over', 'sends-and-simulations-never-reach-a-fallback',
    'each-send-reached-the-primary-exactly-once', 'a-batch-of-reads-falls-over', 'the-primary-is-asked-first-again-once-it-is-back']) assert.ok(s.checks.some(c => c.id === `${f}.${id}` && c.ok), `${f}.${id}`);
  assert.ok(s.cutoverMs['429'].p50 < 1000, 'a 429 with Retry-After 10 does not delay the read');
  assert.deepEqual(s.primaryOnlyReads, [...rpcFallback.PRIMARY_ONLY_READS]);
  assert.equal(s.productionTimeoutMs, 20_000);
  // F-1 is a GAP while rpc-fallback.mjs has no genesis guard (main today); it closes itself when the gateway gains one
  assert.deepEqual(s.findings.map(f => [f.id, f.gap]), [['F-1', typeof rpcFallback.createRpcHealth !== 'function']]);
  assert.equal(s.leaks.leaks, 0);
  assert.match(drillMarkdown(s), /^# World 4 RPC failover drill \(mock, loopback\) — PASS/);
});

test('a busy machine is no fault of an RPC node: the drill says the same while this process stands still again and again, longer than a hanging node is given', async () => {
  let t; const again = () => { t = setTimeout(() => { for (const end = performance.now() + 30; performance.now() < end;); again(); }, 30); }; again();
  let s; try { s = await runDrill({ timeoutMs: 20 }); } finally { clearTimeout(t); }
  assert.deepEqual(s.checks.filter(c => !c.ok), []); assert.equal(s.verdict, 'PASS');
});

test('the drill still fails for what is wrong: one code path that waits, a time limit that is used up before the fallback is asked; and it takes production\'s own timeout', async () => {
  const five = (n) => Array(5).fill(n), ok = (rpc, fetch, fault, timeoutMs = 120) => cutOver({ rpc, fetch }, { fault, timeoutMs }).ok;
  assert.equal(ok(five(2), five(3), '429'), true); assert.equal(ok([2, 2, 2, 2, 4_000], five(3), '429'), true, 'a single slow one is this machine');
  assert.equal(ok(five(2), five(5_000), '429'), false, 'every fetch waits'); assert.equal(ok(five(5_000), five(2), '429'), false, 'every rpc waits'); assert.equal(ok([2, 2, 2, 2, 10_000], five(2), '429'), false, 'one waited for the Retry-After');
  assert.equal(ok(five(20_010), five(20_020), 'timeout', 20_000), true, 'the 20 s of production'); assert.equal(ok(five(20_010), five(90_000), 'timeout', 20_000), false);
  // one time limit for the whole call in place of one for each URL: a primary that hangs uses it up
  const oneLimit = { ...rpcFallback, readFallbackFetch: (o) => { const f = rpcFallback.readFallbackFetch(o); return (url, init) => f(url, { ...init, signal: init.signal ?? AbortSignal.timeout(o.timeoutMs) }); } };
  await assert.rejects(runDrill({ timeoutMs: 50, fallback: oneLimit }), /rpc #3: timeout/);
});

test('genesisGate: devnet passes; mainnet, testnet and an unreadable URL are refused by position, never by URL', async () => {
  const [ok, bad] = await Promise.all([createRpcNode({ name: 'a', secretPath: '/CANARY-gate-aaaa' }), createRpcNode({ name: 'b', genesis: MAINNET_GENESIS, secretPath: '/CANARY-gate-bbbb' })]);
  try {
    const call = rpcCall();
    assert.equal((await genesisGate([ok.url], { call })).ok, true);
    const g = await genesisGate([ok.url, bad.url], { call });
    assert.equal(g.ok, false);
    assert.deepEqual(g.urls.map(u => [u.at, u.cluster, u.ok]), [['rpc #1', 'devnet', true], ['rpc #2', 'mainnet-beta', false]]);
    assert.ok(!/CANARY|127\.0\.0\.1/.test(JSON.stringify(g)));
    ok.setFault('502');
    assert.deepEqual((await genesisGate([ok.url], { call })).urls.map(u => [u.cluster, u.ok]), [['unknown', false]]);
    assert.equal((await genesisGate([], { call })).ok, false, 'no URL is not a pass');
  } finally { await Promise.all([ok.close(), bad.close()]); closeClients(); }
});

test('cut-over dry run: the shipped World 4 templates are GO; without the sponsor flags NO-GO on parity only; the overlay adds no flag twice', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-w4-harness-test-'));
  try {
    // p2-vps-gateway-sponsor-parity-1223: env/world4/gateway.env.example carries the live gateway's switches and caps
    const go = await runDryRun({ tmpRoot });
    assert.equal(go.schema, DRYRUN_SCHEMA); assert.deepEqual(failedIds(go), []);
    assert.equal(go.verdict, 'GO'); assert.deepEqual(go.counts, { PASS: 28, FAIL: 0, WARN: 0, INFO: 3 });
    assert.equal(go.overlay, null); assert.equal(go.overlayApplied, false);
    // a gateway.env whose sponsor line is empty (the generic template's "off") is the old finding: NO-GO on parity only
    const off = await runDryRun({ inject: 'sponsor-flags-off', tmpRoot });
    assert.equal(off.verdict, 'NO-GO');
    assert.deepEqual(failedIds(off), ['parity.gateway-switches-of-live-world4', 'parity.sponsor-caps-of-live-world4']);
    assert.match(off.blockers[0], /--sponsor-join is on the live World 4 gateway and absent.*--sponsor-first-village .*--sponsor-acts /);
    assert.ok(!off.blockers[0].includes('--devnet-play is on') && !off.blockers[0].includes('--devnet-play-research is on'), '--devnet-play is in the unit, --devnet-play-research in GATEWAY_EXTRA_ARGS');
    assert.match(off.blockers[1], /--sponsor-join-daily-count \(absent\) \(live: 60\).*--sponsor-acts-per-ip \(absent\) \(live: 400\)/);
    // --overlay world4 on templates that already carry the flags: the same GO, nothing appended
    const over = await runDryRun({ overlay: 'world4', tmpRoot, keep: true });
    assert.equal(over.verdict, 'GO'); assert.deepEqual(over.counts, go.counts); assert.equal(over.overlayApplied, false);
    assert.match(over.checks[0].detail, /overlay world4 adds nothing/);
    const stagedUnit = fs.readFileSync(path.join(over.staging, 'etc/systemd/system/wylls-gateway.service'), 'utf8');
    const stagedEnv = fs.readFileSync(path.join(over.staging, 'etc/wylls/gateway.env'), 'utf8');
    assert.equal(stagedUnit, fs.readFileSync(path.join(REPO_ROOT, 'scripts/devnet/production/systemd/wylls-gateway.service'), 'utf8'), 'the staged unit is the shipped one');
    assert.equal(stagedEnv, fs.readFileSync(path.join(REPO_ROOT, 'scripts/devnet/production/env/world4/gateway.env.example'), 'utf8'), 'the staged gateway.env is the shipped World 4 one');
    for (const f of [...LIVE_W4_GATEWAY_FLAGS.switches.filter(x => x !== '--devnet-play'), ...Object.keys(LIVE_W4_GATEWAY_FLAGS.caps)]) assert.equal(stagedEnv.split('\n').filter(l => !l.startsWith('#')).join(' ').split(/\s|=/).filter(w => w === f).length, 1, `${f} once`);
    assert.ok(!/^SPONSOR_/m.test(stagedEnv));
    fs.rmSync(over.staging, { recursive: true, force: true });
    assert.ok(go.findings.every(f => f.id === 'F-2') && go.findings.length <= 1, 'F-2 (no World 4 judges unit) until the templates ship one');
    assert.match(go.checks.find(c => c.id === 'parity.sponsor-budget-arithmetic').detail, /300000000 lamports = 30 full onboardings .* count cap 60 = 30 onboardings/);
    assert.match(go.checks.find(c => c.id === 'state.without-the-state-file-the-caps-reset').detail, /gives the same wallet a second free Join/);
    assert.match(go.checks.find(c => c.id === 'config.start-order').detail, /^herald → keeper → world-goals → gateway → mcp-public → ai-supervisor → tunnel → status\.timer( → backup\.timer)?$/);
    assert.match(dryMarkdown(go), /^# World 4 VPS cut-over dry run \(zero VPS\) — GO/);
    assert.ok(go.notReal.some(x => /not permission to cut over/.test(x)));
    assert.deepEqual(fs.readdirSync(tmpRoot), [], 'the staging directories are removed');
    const kept = await runDryRun({ overlay: 'world4', tmpRoot, keep: true });
    assert.ok(kept.staging.startsWith(tmpRoot) && fs.existsSync(path.join(kept.staging, 'etc/wylls/world.env')), '--keep leaves the tree and names it');
    assert.equal(fs.statSync(path.join(kept.staging, 'etc/wylls/credentials/keeper.seed')).mode & 0o777, 0o400);
  } finally { fs.rmSync(tmpRoot, { recursive: true, force: true }); }
  // the overlay still has work only where a command line lacks a live switch or cap
  const live = ['--devnet-play', '--devnet-play-research', '--sponsor-join', '--sponsor-first-village', '--sponsor-acts', ...Object.entries(LIVE_W4_GATEWAY_FLAGS.caps).flat()];
  assert.equal(overlayNeeded(live), false);
  assert.equal(overlayNeeded(live.filter(w => w !== '--sponsor-acts')), true);
  assert.equal(overlayNeeded(live.map(w => (w === '2000' ? '100' : w))), true);
  assert.equal(overlayNeeded(['--devnet-play']), true);
  // the overlay's values are the live gateway's, and the live caps are the ones SPONSORED-JOIN-RUNBOOK §5 proposes
  assert.deepEqual(Object.values(OVERLAY_WORLD4.env), Object.values(LIVE_W4_GATEWAY_FLAGS.caps));
  assert.match(fs.readFileSync(path.join(REPO_ROOT, 'docs/frontier/devnet/SPONSORED-JOIN-RUNBOOK.md'), 'utf8'), /--sponsor-first-village --sponsor-join-daily-count 60 --sponsor-join-daily-sol 0\.3/);
});

test('cut-over dry run: each of the 20 injected faults is NO-GO on its own check', async () => {
  assert.equal(Object.keys(INJECTIONS).length, 20);
  for (const [name, want] of Object.entries(INJECTIONS)) {
    const s = await runDryRun({ overlay: 'world4', inject: name });
    assert.equal(s.verdict, 'NO-GO', name);
    assert.ok(failedIds(s).includes(want), `${name}: ${want} in ${failedIds(s).join(', ')}`);
    if (name === 'misspelt-rpc-name') assert.deepEqual(failedIds(s), [want, 'config.rpc-urls-reach-the-gateway'], 'and the program would not get that address');
  }
  await assert.rejects(runDryRun({ inject: 'nope' }), /unknown injection/);
});

test('cut-over parts: pin check, the §11 order model, the start order against After=', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-w4-harness-test-'));
  try {
    assert.deepEqual(verifyPins(d), ['no SHA256SUMS']);
    fs.writeFileSync(path.join(d, 'a'), 'hello\n');
    const sum = '5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03';
    fs.writeFileSync(path.join(d, 'SHA256SUMS'), `${sum}  a\n`); assert.deepEqual(verifyPins(d), []);
    fs.writeFileSync(path.join(d, 'SHA256SUMS'), `${sum}  a\n${sum}  missing\nnot a line\n${sum}  ../a\n`);
    assert.deepEqual(verifyPins(d), ['missing: missing', 'a malformed SHA256SUMS line', '../a: outside the release']);
    fs.writeFileSync(path.join(d, 'a'), 'changed\n'); fs.writeFileSync(path.join(d, 'SHA256SUMS'), `${sum}  a\n`); assert.deepEqual(verifyPins(d), ['a: FAILED']);
    fs.writeFileSync(path.join(d, 'SHA256SUMS'), ''); assert.deepEqual(verifyPins(d), ['SHA256SUMS is empty']);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
  assert.deepEqual(planProblems(CUTOVER_STEPS), []);
  const [vpsFirst, macStop, backup, copy, keeper, gateway, tunnel] = CUTOVER_STEPS;
  assert.match(planProblems([vpsFirst, keeper, macStop, backup, copy, gateway, tunnel]).join('; '), /VPS keeper starts before its seed.*two keepers on the same seed/);
  assert.match(planProblems([vpsFirst, backup, macStop, copy, keeper, gateway, tunnel]).join('; '), /backed up while the Mac keeper still writes it/);
  assert.match(planProblems([vpsFirst, macStop, copy, backup, keeper, gateway, tunnel]).join('; '), /copied before the journal backup/);
  assert.match(planProblems([vpsFirst, macStop, backup, copy, tunnel, keeper, gateway]).join('; '), /tunnel opens before herald, keeper and gateway run/);
  assert.deepEqual(runbookStartOrder('x\nStart order: `a → b → c.timer`\n(`systemctl …`)'), ['a', 'b', 'c.timer']);
  assert.deepEqual(runbookStartOrder('nothing'), []);
  const unit = after => ({ sections: { Unit: { After: [after] }, Service: {} } });
  const units = { 'wylls-a.service': unit('network-online.target'), 'wylls-b.service': unit('network-online.target wylls-a.service'), 'wylls-alert@.service': unit('') };
  assert.deepEqual(startOrderProblems(['a', 'b'], units), []);
  assert.deepEqual(startOrderProblems(['b', 'a'], units), ['b is started before a, but its unit says After=a']);
  assert.deepEqual(startOrderProblems(['b'], units), ['a is not in the start order', 'b starts after a, which is not in the start order']);
  // an alternative for the same place (Conflicts=) takes the place of the unit it replaces
  const alt = { ...units, 'wylls-a2.service': { sections: { Unit: { After: ['network-online.target'], Conflicts: ['wylls-a.service'] }, Service: {} } } };
  assert.deepEqual(startOrderProblems(['a', 'b'], alt), []);
  assert.deepEqual(startOrderProblems(['b'], alt).filter(x => x.startsWith('a2')), ['a2 is not in the start order']);
});

test('command lines: arguments are checked, exit codes are 0 / 1 / 2, --out writes JSON + markdown', () => {
  assert.deepEqual(soakArgs([]), { agents: 18, seed: 4, soakMs: 1500, out: null, json: false, fixedPorts: false });
  for (const bad of [['--agents', '11'], ['--agents', '25'], ['--seed', '-1'], ['--soak-ms', '700000'], ['--nope'], ['--agents']]) assert.throws(() => soakArgs(bad));
  assert.deepEqual(drillArgs(['--timeout-ms', '200', '--json']), { timeoutMs: 200, out: null, json: true });
  for (const bad of [['--timeout-ms', '10'], ['--x']]) assert.throws(() => drillArgs(bad));
  assert.deepEqual(dryArgs(['--overlay', 'world4', '--inject', 'two-keepers']), { overlay: 'world4', inject: 'two-keepers', out: null, json: false, keep: false });
  for (const bad of [['--overlay', 'world3'], ['--inject', 'nope'], ['--y']]) assert.throws(() => dryArgs(bad));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-w4-harness-test-'));
  const node = (file, ...args) => spawnSync(process.execPath, [path.join(LOAD, file), ...args], { encoding: 'utf8', timeout: 60_000 });
  try {
    const go = node('vps-cutover-dryrun.mjs', '--overlay', 'world4', '--out', out);
    assert.equal(go.status, 0, go.stderr); assert.match(go.stdout, /— GO\n/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'vps-cutover-dryrun-world4.json'), 'utf8')).verdict, 'GO');
    assert.ok(fs.existsSync(path.join(out, 'vps-cutover-dryrun-world4.md')));
    const plain = node('vps-cutover-dryrun.mjs');
    assert.equal(plain.status, 0, 'the shipped templates are GO'); assert.match(plain.stdout, /— GO\n\nOverlay: none \(templates as shipped\)/);
    assert.equal(node('vps-cutover-dryrun.mjs', '--inject', 'sponsor-flags-off').status, 1, 'NO-GO exits 1');
    const bad = node('soak-harness.mjs', '--agents', '99');
    assert.equal(bad.status, 2); assert.match(bad.stderr, /--agents must be 12-24/);
    const drill = node('rpc-failover-drill.mjs', '--json', '--timeout-ms', '100', '--out', out);
    assert.equal(drill.status, 0, drill.stderr); assert.equal(JSON.parse(drill.stdout).verdict, 'PASS');
    assert.ok(fs.existsSync(path.join(out, 'rpc-failover-drill.md')));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});

test('the harness files name no key API and bind nothing but loopback', () => {
  const files = fs.readdirSync(LOAD).filter(f => f.endsWith('.mjs')).sort();
  assert.deepEqual(files, ['gateway-code.mjs', 'mock-world.mjs', 'rpc-failover-drill.mjs', 'soak-harness.mjs', 'v1-launch-preflight.mjs', 'vps-cutover-dryrun.mjs']);
  for (const f of files) {
    const src = fs.readFileSync(path.join(LOAD, f), 'utf8');
    assert.ok(!/0\.0\.0\.0|\[::\]|api\.(devnet|mainnet-beta|testnet)\.solana\.com(?!')/.test(src.replace(/'https:\/\/api\.mainnet-beta\.solana\.com'/g, '')), `${f}: no public bind, no live RPC host`);
    for (const line of src.split('\n').filter(l => l.includes('.listen('))) assert.ok(line.includes("'127.0.0.1'"), `${f}: ${line.trim()}`);
  }
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'docs/frontier/devnet/WORLD4-LOAD-CUTOVER-HARNESS.md')));
});
