#!/usr/bin/env node
// soak-harness: simulated multi-agent load on a loopback mock of the World 4 gateway, herald and RPC cluster
// (p2-w4-load-cutover-harness-1223). KEY-FREE, loopback only, no devnet / mainnet call, no file written unless --out.
//
//   node scripts/devnet/load/soak-harness.mjs [--agents 18] [--seed 4] [--soak-ms 1500] [--out DIR] [--json]
//                                             [--fixed-ports]      (41860-41863 instead of ephemeral ports)
//   exit 0 = every check passed, 1 = a check failed, 2 = bad arguments
//
// What is real: the caps and limits are the gateway's own code (gateway-code.mjs loads JoinSponsorBook, RateLimiter,
// addressBucket, clientIp and the RPC read fallback from permutation-gateway/src). What is not: transactions, keys,
// signatures and the chain (mock-world.mjs header). The limits used are SIMULATION sizes chosen so that every cap is
// reached with 12-24 agents; they are not a proposal for the live world (the per-wallet / per-network / per-guest
// Join limits are the gateway's defaults).
//
// 12-24 agents (people with a device guest key, and external AI agents without one) in fixed groups:
//   nat     4 people behind ONE IPv4 address            → the per-network cap (3) admits 3 of them
//   v6      4 AI agents inside ONE IPv6 /64              → one network bucket, 3 admitted
//   pair    2 wallets on ONE device (same guest key)     → the per-guest cap (1) admits 1
//   unlucky 1 agent whose Join always fails simulation   → its reservations are given back, nothing counted
//   single  the rest, each on its own address
//
// Phases (the harness clock is frozen except in `soak`, so every count below is exact, not statistical):
//   reads      every agent bursts past the per-address read limit; 429 + Retry-After; a forged X-Forwarded-For
//              does not buy a new bucket; after the stated wait the next read is answered
//   joins      everyone sends its Join twice at the same moment (unlucky: once)  (wallet / network / guest caps)
//   villages   every joined agent sends its first village twice at once         (one village per wallet; no draw here)
//   newcomers  N more wallets from N more addresses compete for the last 6 units (daily count cap, retryAt)
//   acts       every joined agent sends 8 fee-paid acts at once                 (per wallet 6, per network 15, daily)
//   restart    the gateway restarts on its state file                           (caps survive, nothing in flight)
//   rollover   one second before retryAt: still refused; at retryAt: admitted   (retryAt is true)
//   day2       N new wallets join and place a village                           (daily SOL cap; no second village for who has one)
//   soak       everyone reads, acts and joins at random on a running clock, with a 429 storm on the primary RPC in
//              the middle (reads fall over, sends never do)                     (invariants only)
//   audit      what clients got, what the RPC was sent and what the book says must agree, per operator day
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadGatewayCode, publicRouteLimits } from './gateway-code.mjs';
import { closeClients, createClock, createLeakScanner, createMockGateway, createMockHerald, createRpcCluster, createStore, exchange, percentiles, prng, SIM_ACT_FEE } from './mock-world.mjs';

export const SOAK_SCHEMA = 'wylls-w4-soak-v1';
export const MIN_AGENTS = 12, MAX_AGENTS = 24;
/** Units left for the newcomers' wave (see the SOL arithmetic in `plan`). */
const NEWCOMER_UNITS = 6;
const ACTS_PER_WALLET = 6, ACTS_PER_NETWORK = 15, ACTS_SENT = 8;
const ROUTES = Object.freeze({ view: 'GET /f/sponsor/join', season: 'GET /f/season', join: 'POST /f/join', village: 'POST /f/relay', act: 'POST /f/devnet-play/act/sponsored' });

/** The agents and the limits for `n` agents, with what each phase must admit (plain arithmetic, no gateway code). */
export function plan(n, gw) {
  if (!Number.isInteger(n) || n < MIN_AGENTS || n > MAX_AGENTS) throw new Error(`--agents must be ${MIN_AGENTS}-${MAX_AGENTS}`);
  const id = (p, i) => `SIM${p}${String(i).padStart(3, '0')}`;
  const agents = [];
  const add = (group, kind, ip, guest) => agents.push({ i: agents.length, group, kind, ip, wallet: id('WALLET', agents.length), guest });
  for (let i = 0; i < 4; i++) add('nat', 'person', '203.0.113.7', id('GUESTnat', i));
  for (let i = 0; i < 4; i++) add('v6', 'ai', `2001:db8:44:1::${i + 1}`, undefined);
  for (let i = 0; i < 2; i++) add('pair', 'person', `198.51.100.${10 + i}`, id('GUESTpair', 0));
  add('unlucky', 'ai', '198.51.100.99', undefined);
  for (let i = 0; agents.length < n; i++) add('single', i % 2 ? 'ai' : 'person', `198.51.100.${100 + i}`, i % 2 ? undefined : id('GUESTone', i));
  const singles = n - 11;
  const d = gw.SPONSOR_JOIN_DEFAULTS, J = gw.DEVNET_WORST.join, V = gw.DEVNET_WORST.village;
  const joins = Math.min(4, d.perIp) + Math.min(4, d.perIp) + d.perGuest + singles;
  const actCapacity = singles * ACTS_PER_WALLET + ACTS_PER_WALLET + 2 * Math.min(3 * ACTS_PER_WALLET, ACTS_PER_NETWORK);
  const actsDaily = actCapacity - 4;
  const dailyCount = 2 * joins + NEWCOMER_UNITS;
  // day 1 at the reserved worst case, + 2 Joins of slack (the unlucky agent's reservation while it is held)
  const dailyLamports = (joins + NEWCOMER_UNITS + 2) * J + joins * V + actsDaily * SIM_ACT_FEE;
  const day2Joined = n * (J - 5_000);
  const day2VillagesBySol = Math.floor((dailyLamports - day2Joined) / V), day2VillagesByCount = dailyCount - n;
  if (!(day2VillagesBySol < day2VillagesByCount && day2VillagesBySol < n)) throw new Error('plan: the day-2 SOL cap would not be the first to bind');
  const cfg = { sponsorJoin: true, sponsorFirstVillage: true, sponsorActs: true, cluster: 'devnet',
    sponsorJoinDailyCount: dailyCount, sponsorJoinDailySol: dailyLamports / gw.LAMPORTS_PER_SOL,
    sponsorActsDailyCount: actsDaily, sponsorActsPerWallet: ACTS_PER_WALLET, sponsorActsPerIp: ACTS_PER_NETWORK };
  return { agents, cfg, expect: { joins, villages: joins, newcomers: NEWCOMER_UNITS, dailyCount, dailyLamports, actCapacity, actsDaily, day2Joins: n, day2Villages: day2VillagesBySol, day2VillagesByCount } };
}

export function parseArgs(argv) {
  const o = { agents: 18, seed: 4, soakMs: 1500, out: null, json: false, fixedPorts: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => { if (i + 1 >= argv.length) throw new Error(`${k} needs a value`); return argv[++i]; };
    if (k === '--agents') o.agents = Number(v());
    else if (k === '--seed') o.seed = Number(v());
    else if (k === '--soak-ms') o.soakMs = Number(v());
    else if (k === '--out') o.out = v();
    else if (k === '--json') o.json = true;
    else if (k === '--fixed-ports') o.fixedPorts = true;
    else throw new Error(`unknown argument ${k}`);
  }
  if (!Number.isInteger(o.agents) || o.agents < MIN_AGENTS || o.agents > MAX_AGENTS) throw new Error(`--agents must be ${MIN_AGENTS}-${MAX_AGENTS}`);
  if (!Number.isInteger(o.seed) || o.seed < 0) throw new Error('--seed must be a non-negative integer');
  if (!(o.soakMs >= 0 && o.soakMs <= 600_000)) throw new Error('--soak-ms must be 0-600000');
  return o;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Run the whole scenario; → the summary (`verdict` PASS / FAIL). Starts and stops every server it uses. */
export async function runSoak({ agents: n = 18, seed = 4, soakMs = 1500, fixedPorts = false, sabotage = null } = {}) {
  // `sabotage` (tests only) proves the audit can fail: 'network-cap' runs the gateway's book with the per-network cap
  // lifted while the audit keeps the planned cap; 'leak' makes the mock gateway log its primary RPC URL.
  if (![null, 'network-cap', 'leak'].includes(sabotage)) throw new Error(`unknown sabotage ${sabotage}`);
  const gw = await loadGatewayCode();
  const routeLimits = publicRouteLimits();
  const { agents, cfg, expect } = plan(n, gw);
  const problems = gw.sponsorJoinConfigProblems(cfg);
  if (problems.length) throw new Error(`plan: the gateway refuses the simulated sponsor options: ${problems.join('; ')}`);
  const limits = gw.sponsorJoinLimits(cfg);
  const rand = prng(seed);
  const clock = createClock();
  const logs = [];
  const log = line => logs.push(line);
  const world = { cluster: 'devnet', program: 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes', season: 4 };
  const secrets = { operatorToken: 'CANARY-operator-token-51c0ffee77', masterSeed: 'CANARY-relay-master-seed-0badf00d42', keeperToken: 'CANARY-keeper-token-7e57ab1e99' };
  const ports = fixedPorts ? { herald: 41860, gateway: 41861, rpc: [41862, 41863] } : { herald: 0, gateway: 0, rpc: [] };
  const cluster = await createRpcCluster({ fallbacks: 1, latency: () => Math.floor(rand() * 4), ports: ports.rpc });
  const store = createStore();
  const gateway = await createMockGateway({ gw, limits: sabotage === 'network-cap' ? Object.freeze({ ...limits, perIp: 99 }) : limits, routeLimits, clock, rpcUrls: cluster.urls, store, world, secrets, log, port: ports.gateway });
  const herald = await createMockHerald({ gateway, world, log, port: ports.herald });
  if (sabotage === 'leak') log(`gateway: debug rpc ${cluster.urls[0]}`);
  const day = () => gw.operatorDay(clock.now(), limits.dayOffsetMinutes).day;
  const ledger = [], checks = [], phases = [], latency = {};
  const everyIp = new Set(agents.map(a => a.ip));
  const leak = createLeakScanner([...cluster.nodes.map(x => ({ name: `rpc URL path (${x.name})`, value: new URL(x.url).pathname })),
    ...Object.entries(secrets).map(([name, value]) => ({ name, value }))]);
  const check = (id, ok, detail = {}) => checks.push({ id, ok: !!ok, ...detail });
  const eq = (id, actual, expected, note) => check(id, actual === expected, { expected, actual, ...(note ? { note } : {}) });
  let phase = 'setup', seq = 0;

  /** One request of `who` through the herald's /gw; recorded in the ledger. */
  const send = async (who, routeKey, { body, forgedXff } = {}) => {
    const [method, p] = routeKey.split(' ');
    const r = await exchange(`${herald.url}/gw${p}`, { method, headers: { 'X-Sim-Peer': who.ip, ...(forgedXff ? { 'X-Forwarded-For': forgedXff } : {}) }, body: method === 'POST' ? { ...body, n: ++seq } : undefined });
    (latency[routeKey] ??= []).push(r.ms);
    leak.scan(`a ${r.status} answer of ${routeKey}`, r.text + JSON.stringify(r.headers));
    const entry = { phase, day: day(), route: routeKey, wallet: body?.wallet ?? null, ip: who.ip, bucket: gw.addressBucket(who.ip), guest: body?.guest ?? null,
      status: r.status, code: r.body?.code ?? null, retryAfter: r.headers['retry-after'] ?? null, retryAt: r.body?.retryAt ?? null };
    ledger.push(entry);
    return { ...r, entry };
  };
  const read = async p => { const r = await exchange(`${herald.url}${p}`); (latency[`GET ${p}`] ??= []).push(r.ms); leak.scan(`an answer of GET ${p}`, r.text); return r; };
  const begin = name => { phase = name; phases.push({ name, from: ledger.length, day: day() }); };
  const of = (name, f = () => true) => ledger.filter(e => e.phase === name && f(e));
  const ok = e => e.status === 200;
  const joinBody = a => ({ wallet: a.wallet, ...(a.guest ? { guest: a.guest } : {}) });
  const fresh = (prefix, i) => { const ip = `192.0.2.${prefix === 'NEW' ? i + 1 : 100 + i}`; everyIp.add(ip); return { i, group: prefix, kind: 'person', ip, wallet: `SIM${prefix}WALLET${String(i).padStart(3, '0')}`, guest: undefined }; };

  let summary;
  try {
    // ---- reads: the per-address read limit, Retry-After, and a forged X-Forwarded-For -------------------------------
    begin('reads');
    const view = routeLimits[ROUTES.view];
    await Promise.all(agents.flatMap(a => [read('/h/season'), read('/h/status'), send(a, ROUTES.season), send(a, ROUTES.season), send(a, ROUTES.season),
      ...Array.from({ length: view.burst + 5 }, () => send(a, ROUTES.view))]));
    const buckets = [...new Set(agents.map(a => gw.addressBucket(a.ip)))];
    const views = of('reads', e => e.route === ROUTES.view);
    eq('reads.each-network-gets-exactly-the-burst', buckets.every(b => views.filter(e => e.bucket === b && ok(e)).length === view.burst), true, `${buckets.length} networks, burst ${view.burst}`);
    eq('reads.over-the-burst-is-429', views.filter(e => e.status === 429).length, agents.length * (view.burst + 5) - buckets.length * view.burst);
    eq('reads.every-limiter-429-has-retry-after', views.filter(e => e.status === 429).every(e => e.code === 'RateLimited' && /^[1-9][0-9]*$/.test(e.retryAfter ?? '')), true);
    eq('reads.season-reads-all-answered', of('reads', e => e.route === ROUTES.season).every(ok), true);
    const forged = await Promise.all(Array.from({ length: 5 }, (_, i) => send(agents[0], ROUTES.view, { forgedXff: `198.18.0.${i + 1}` })));
    eq('reads.forged-x-forwarded-for-buys-no-bucket', forged.every(r => r.status === 429), true);
    const wait = Math.max(...views.filter(e => e.status === 429).map(e => Number(e.retryAfter)));
    clock.jump(wait * 1000);
    const again = await Promise.all(buckets.map(b => send(agents.find(a => gw.addressBucket(a.ip) === b), ROUTES.view)));
    eq('reads.after-retry-after-the-read-is-answered', again.every(r => r.status === 200 && r.body?.on === true), true, `waited ${wait} s (harness clock)`);

    // ---- joins ---------------------------------------------------------------------------------------------------
    begin('joins');
    // (the unlucky agent sends ONE Join: whether a second one meets the first one's reservation or its release is a
    //  race, and every count in this phase is meant to be exact; see finding F-3 in the doc for that race)
    await Promise.all(agents.flatMap(a => (a.group === 'unlucky' ? [0] : [0, 1]).map(() => send(a, ROUTES.join, { body: { ...joinBody(a), ...(a.group === 'unlucky' ? { simFail: true } : {}) } }))));
    const joined = new Set(of('joins', ok).map(e => e.wallet));
    eq('joins.admitted', joined.size, expect.joins);
    eq('joins.one-per-wallet', of('joins', ok).length, joined.size);
    for (const g of ['nat', 'v6', 'pair', 'unlucky']) {
      eq(`joins.${g}-group`, agents.filter(a => a.group === g && joined.has(a.wallet)).length, { nat: 3, v6: 3, pair: 1, unlucky: 0 }[g]);
    }
    eq('joins.unlucky-reservations-given-back', gateway.book.snapshot().inFlight.count, 0);
    const J = agents.filter(a => joined.has(a.wallet));

    // ---- first villages --------------------------------------------------------------------------------------------
    begin('villages');
    await Promise.all(J.flatMap(a => [0, 1].map(() => send(a, ROUTES.village, { body: joinBody(a) }))));
    eq('villages.admitted', of('villages', ok).length, expect.villages);
    eq('villages.second-request-refused-as-used', of('villages', e => !ok(e)).every(e => e.status === 429 && ['SponsorVillageUsed', 'SponsorVillageGuestUsed'].includes(e.code)), true);
    const notJoined = agents.find(a => a.group === 'nat' && !joined.has(a.wallet)) ?? agents.find(a => a.group === 'unlucky');
    const stray = await send(notJoined, ROUTES.village, { body: joinBody(notJoined) });
    eq('villages.not-a-citizen-is-refused-and-not-counted', [stray.status === 400 || stray.status === 429, gateway.book.snapshot().used.count, gateway.book.snapshot().inFlight.count].join(), [true, expect.joins + expect.villages, 0].join(), `answer ${stray.status} ${stray.body?.code}`);

    // ---- newcomers: the daily count cap ----------------------------------------------------------------------------
    begin('newcomers');
    const wave2 = Array.from({ length: n }, (_, i) => fresh('NEW', i));
    await Promise.all(wave2.map(a => send(a, ROUTES.join, { body: joinBody(a) })));
    eq('newcomers.admitted', of('newcomers', ok).length, expect.newcomers);
    const full = of('newcomers', e => !ok(e));
    eq('newcomers.refused-with-SponsorDailyCount-and-retryAt', full.every(e => e.status === 429 && e.code === 'SponsorDailyCount' && Number.isInteger(e.retryAt)), true, `${full.length} refused`);
    eq('newcomers.the-day-is-exactly-full', gateway.book.snapshot().used.count, expect.dailyCount);
    const retryAt = full[0].retryAt;

    // ---- acts ------------------------------------------------------------------------------------------------------
    begin('acts');
    const unlucky = agents.find(a => a.group === 'unlucky');
    const noCitizen = await send(unlucky, ROUTES.act, { body: { wallet: unlucky.wallet } });
    eq('acts.not-a-citizen-is-refused-and-given-back', [noCitizen.status, gateway.book.snapshot().acts.used.count, gateway.book.snapshot().acts.inFlight.count].join(), '400,0,0');
    const lost = await send(J.at(-1), ROUTES.act, { body: { wallet: J.at(-1).wallet, ambiguous: true } });
    eq('acts.an-unanswered-send-is-502-and-stays-counted', [lost.status, lost.body?.code, gateway.book.snapshot().acts.used.count].join(), '502,RelayOutcomeUnknown,1');
    await Promise.all(J.flatMap(a => Array.from({ length: ACTS_SENT }, () => send(a, ROUTES.act, { body: { wallet: a.wallet } }))));
    eq('acts.admitted', of('acts', ok).length, expect.actsDaily - 1, 'the daily act cap, minus the one unanswered send that stays counted');
    eq('acts.book-count-is-the-daily-cap', gateway.book.snapshot().acts.used.count, expect.actsDaily);
    eq('acts.refusals-are-caps-with-retryAt', of('acts', e => e.status === 429).every(e => ['SponsorActDailyCount', 'SponsorActWalletLimit', 'SponsorActIpLimit'].includes(e.code) && Number.isInteger(e.retryAt)), true);
    eq('acts.no-SOL-refusal-on-day-1', ledger.filter(e => /DailySol$/.test(e.code ?? '')).length, 0);
    const day1 = { day: day(), sends: cluster.primary.stats.sends.length, book: gateway.book.snapshot() };

    // ---- restart ---------------------------------------------------------------------------------------------------
    begin('restart');
    await gateway.restart();
    const after = gateway.book.snapshot();
    eq('restart.book-read-back-from-the-state-file', [after.used.count, after.acts.used.count, after.used.villageWalletsEver, after.inFlight.count].join(), [expect.dailyCount, expect.actsDaily, expect.villages, 0].join());
    const repeat = await send(J[0], ROUTES.join, { body: joinBody(J[0]) });
    eq('restart.caps-still-refuse', [repeat.status, /^Sponsor/.test(repeat.body?.code ?? '')].join(), '429,true', `answer ${repeat.body?.code}`);
    const viewNow = await send(J[0], ROUTES.view);
    eq('restart.public-view-says-not-available', viewNow.body?.available, false);

    // ---- rollover --------------------------------------------------------------------------------------------------
    begin('rollover');
    const wave3 = Array.from({ length: n }, (_, i) => fresh('DAY2', i));
    clock.jump(retryAt * 1000 - 1000 - clock.now());
    const early = await send(wave3[0], ROUTES.join, { body: joinBody(wave3[0]) });
    eq('rollover.one-second-before-retryAt-still-refused', [early.status, early.body?.code].join(), '429,SponsorDailyCount');
    clock.jump(1000);
    const onTime = await send(wave3[0], ROUTES.join, { body: joinBody(wave3[0]) });
    eq('rollover.at-retryAt-admitted', onTime.status, 200);
    eq('rollover.a-new-operator-day', day() !== day1.day, true, `${day1.day} → ${day()}`);

    // ---- day 2: the daily SOL cap; who has a village gets no second one --------------------------------------------
    begin('day2');
    const usedAgain = await send(J[0], ROUTES.village, { body: joinBody(J[0]) });
    eq('day2.village-once-ever-across-days', [usedAgain.status, usedAgain.body?.code, usedAgain.body?.retryAt === undefined].join(), '429,SponsorVillageUsed,true');
    const rejoin = await send(J[0], ROUTES.join, { body: joinBody(J[0]) });
    eq('day2.a-citizen-cannot-join-twice-and-is-not-counted', [rejoin.status, rejoin.body?.code, gateway.book.snapshot().used.count].join(), '400,RelayRejected,1');
    await Promise.all(wave3.slice(1).map(a => send(a, ROUTES.join, { body: joinBody(a) })));
    eq('day2.joins-admitted', of('day2', e => e.route === ROUTES.join && ok(e)).length + 1, expect.day2Joins);
    await Promise.all(wave3.map(a => send(a, ROUTES.village, { body: joinBody(a) })));
    const v2 = of('day2', e => e.route === ROUTES.village && e.wallet.startsWith('SIMDAY2'));
    eq('day2.villages-admitted-until-the-SOL-cap', v2.filter(ok).length, expect.day2Villages, `the count cap alone would have admitted ${expect.day2VillagesByCount}`);
    eq('day2.refused-with-SponsorVillageDailySol-and-retryAt', v2.filter(e => !ok(e)).every(e => e.status === 429 && e.code === 'SponsorVillageDailySol' && Number.isInteger(e.retryAt)), true);

    // ---- soak: a running clock, random agents, a 429 storm on the primary RPC in the middle -------------------------
    begin('soak');
    const before = { fallbackReads: cluster.nodes[1].stats.calls.getAccountInfo ?? 0 };
    let stormReads = 0;
    if (soakMs > 0) {
      clock.setScale(1);
      const until = Date.now() + soakMs;
      const storm = (async () => {
        await sleep(soakMs * 0.4);
        cluster.primary.setFault('429', ['getAccountInfo']);
        // one read inside the storm from an address of its own (a full bucket), so the storm is never empty
        const r = await send(fresh('STORM', 150), ROUTES.season);
        stormReads = r.status === 200 && r.body?.servedBy === 'fallback1' ? 1 : 0;
        await sleep(soakMs * 0.3);
        cluster.primary.setFault('ok');
      })();
      const everyone = [...J, ...wave3];
      let extra = 0;
      await Promise.all(everyone.map(async a => {
        while (Date.now() < until) {
          const x = rand();
          let r;
          if (x < 0.25) r = await read('/h/status');
          else if (x < 0.5) r = await send(a, x < 0.4 ? ROUTES.season : ROUTES.view);
          else if (x < 0.85) r = await send(a, ROUTES.act, { body: { wallet: a.wallet } });
          else { const w = { ...a, wallet: `SIMSOAKWALLET${String(++extra).padStart(4, '0')}`, guest: undefined }; r = await send(w, ROUTES.join, { body: joinBody(w) }); }
          const back = Number(r.headers?.['retry-after'] ?? r.entry?.retryAfter ?? 0);
          await sleep(Math.min(back > 0 ? back * 1000 : Math.floor(rand() * 8), Math.max(0, until - Date.now())));
        }
      }));
      await storm;
      clock.setScale(0);
    }
    const soak = of('soak');
    eq('soak.no-unexpected-status', soak.filter(e => ![200, 400, 429].includes(e.status)).length, 0, `${soak.length} requests`);
    eq('soak.reads-fell-over-to-the-fallback-during-the-storm', soakMs > 0 ? (cluster.nodes[1].stats.calls.getAccountInfo ?? 0) - before.fallbackReads >= 1 && stormReads === 1 : true, true);

    // ---- audit: clients, RPC and book agree; no cap was ever exceeded -----------------------------------------------
    begin('audit');
    const sends = cluster.primary.stats.sends;
    const final = gateway.book.snapshot();
    eq('audit.nothing-in-flight-at-the-end', [final.inFlight.count, final.inFlight.lamports, final.acts.inFlight.count].join(), '0,0,0');
    eq('audit.a-fallback-rpc-never-got-a-send-or-a-simulation', cluster.nodes.slice(1).every(x => x.stats.sends.length === 0 && x.stats.simulations === 0 && !x.stats.calls.sendTransaction), true);
    const admits = ledger.filter(ok), kindOf = { [ROUTES.join]: 'join', [ROUTES.village]: 'village', [ROUTES.act]: 'act' };
    // what the operator paid for: every 200, and the send whose answer never came (it landed; the book keeps it)
    const paid = ledger.filter(e => kindOf[e.route] && (ok(e) || e.code === 'RelayOutcomeUnknown'));
    eq('audit.every-200-is-one-send-on-the-primary', sends.length, paid.length, `${admits.filter(e => kindOf[e.route]).length} answered 200 + ${gateway.counts.unknownOutcome} unanswered send(s) that stay counted`);
    const days = [...new Set(ledger.map(e => e.day))];
    const tally = (list, key) => { const m = new Map(); for (const e of list) if (e[key] !== null && e[key] !== undefined) m.set(e[key], (m.get(e[key]) ?? 0) + 1); return Math.max(0, ...m.values()); };
    const worst = {};
    for (const d of days) {
      const of1 = k => paid.filter(e => e.day === d && kindOf[e.route] === k);
      const j = of1('join'), v = of1('village'), a = of1('act');
      const lamports = j.length * (gw.DEVNET_WORST.join - 5_000) + v.length * gw.DEVNET_WORST.village + a.length * SIM_ACT_FEE;
      const w = { joinsPerWallet: tally(j, 'wallet'), joinsPerNetwork: tally(j, 'bucket'), joinsPerGuest: tally(j, 'guest'), villagesPerNetwork: tally(v, 'bucket'),
        joinsAndVillages: j.length + v.length, acts: a.length, actsPerWallet: tally(a, 'wallet'), actsPerNetwork: tally(a, 'bucket'), lamports };
      worst[d] = w;
      check(`audit.${d}.caps-held`, w.joinsPerWallet <= limits.perWallet && w.joinsPerNetwork <= limits.perIp && w.joinsPerGuest <= limits.perGuest && w.villagesPerNetwork <= limits.perIp
        && w.joinsAndVillages <= limits.dailyCount && w.acts <= limits.acts.dailyCount && w.actsPerWallet <= limits.acts.perWallet && w.actsPerNetwork <= limits.acts.perIp && w.lamports <= limits.dailyLamports,
      { actual: w, expected: { joinsPerWallet: limits.perWallet, joinsPerNetwork: limits.perIp, joinsPerGuest: limits.perGuest, villagesPerNetwork: limits.perIp, joinsAndVillages: limits.dailyCount,
        acts: limits.acts.dailyCount, actsPerWallet: limits.acts.perWallet, actsPerNetwork: limits.acts.perIp, lamports: limits.dailyLamports }, note: 'actual = the most any one key got that operator day; expected = its cap' });
    }
    const villagesEver = paid.filter(e => kindOf[e.route] === 'village');
    eq('audit.village-once-per-wallet-and-per-guest-ever', [tally(villagesEver, 'wallet'), tally(villagesEver, 'guest')].join(), '1,1');
    eq('audit.day1-book-equals-clients', [day1.book.used.count, day1.book.acts.used.count].join(), [worst[day1.day].joinsAndVillages, worst[day1.day].acts].join());
    eq('audit.day2-book-equals-clients', [final.used.count, final.acts.used.count, final.used.lamports + final.acts.used.lamports].join(), [worst[final.day].joinsAndVillages, worst[final.day].acts, worst[final.day].lamports].join());
    const by = k => { const m = {}; for (const s of sends) m[s[k]] = (m[s[k]] ?? 0) + 1; return m; };
    eq('audit.rpc-sends-by-kind-equal-clients', JSON.stringify(by('kind')), JSON.stringify({ join: paid.filter(e => kindOf[e.route] === 'join').length, village: villagesEver.length, act: paid.filter(e => kindOf[e.route] === 'act').length }));
    const all429 = ledger.filter(e => e.status === 429);
    const never = ['SponsorVillageUsed', 'SponsorVillageGuestUsed'];
    eq('audit.every-429-says-when-to-come-back', all429.filter(e => !never.includes(e.code) && !(e.code === 'RateLimited' ? Number(e.retryAfter) >= 1 : Number.isInteger(e.retryAt))).length, 0, 'Retry-After header (rate limiter) or retryAt in the body (sponsor caps); a first village already used has no "later"');
    eq('audit.no-5xx-except-the-injected-unanswered-send', ledger.filter(e => e.status >= 500).length, 1);
    eq('audit.the-gateway-logged-no-bug', logs.filter(l => l.includes('BUG')).length, 0);
    // leaks: answers were scanned as they came; now the logs and the state file, for secrets AND raw client addresses
    for (const l of logs) leak.scan('a log line', l);
    leak.scan('the gateway state file', store.disk ?? '');
    const addressHits = [...everyIp].filter(ip => logs.some(l => l.includes(ip)) || (store.disk ?? '').includes(ip));
    eq('audit.zero-secret-leaks', leak.hits.length, 0, `${leak.summary().textsScanned} texts scanned for ${leak.summary().canaries.length} planted secrets`);
    eq('audit.no-client-address-in-logs-or-state', addressHits.length, 0, `${everyIp.size} addresses; the book stores a per-day hash tag only`);
    eq('audit.rpc-urls-are-redacted-in-logs', logs.some(l => /rpc #1 http:\/\/127\.0\.0\.1:\d+\/…/.test(l)), true);

    const s429 = all429.filter(e => e.code !== 'RateLimited');
    const count = (list, k) => { const m = {}; for (const e of list) m[e[k] ?? 'none'] = (m[e[k] ?? 'none'] ?? 0) + 1; return m; };
    for (const [i, p] of phases.entries()) { const part = ledger.slice(p.from, phases[i + 1]?.from ?? ledger.length); Object.assign(p, { requests: part.length, statuses: count(part, 'status'), codes: count(part.filter(e => e.code), 'code') }); delete p.from; }
    summary = {
      schema: SOAK_SCHEMA, verdict: checks.every(c => c.ok) ? 'PASS' : 'FAIL', agents: n, seed, soakMs, ...(sabotage ? { sabotage } : {}),
      people: agents.filter(a => a.kind === 'person').length, aiAgents: agents.filter(a => a.kind === 'ai').length,
      requests: ledger.length + (latency['GET /h/season']?.length ?? 0) + (latency['GET /h/status']?.length ?? 0),
      limits: { join: { dailyCount: limits.dailyCount, dailyLamports: limits.dailyLamports, perWallet: limits.perWallet, perNetwork: limits.perIp, perGuest: limits.perGuest }, acts: { ...limits.acts }, routes: routeLimits },
      expect, phases,
      latencyMs: { all: percentiles(Object.values(latency).flat()), byRoute: Object.fromEntries(Object.entries(latency).map(([k, v]) => [k, percentiles(v)])) },
      backpressure: { rateLimiter429: all429.length - s429.length, withRetryAfterHeader: all429.filter(e => e.code === 'RateLimited' && e.retryAfter).length,
        sponsorCap429: s429.length, sponsorCap429WithRetryAtBody: s429.filter(e => Number.isInteger(e.retryAt)).length, sponsorCap429WithRetryAfterHeader: s429.filter(e => e.retryAfter).length,
        onceEverRefusals: s429.filter(e => never.includes(e.code)).length },
      rpc: Object.fromEntries(cluster.nodes.map(x => [x.name, { sends: x.stats.sends.length, simulations: x.stats.simulations, http: x.stats.http }])),
      gateway: { starts: gateway.starts, byStatus: gateway.counts.byStatus, byCode: gateway.counts.byCode, fallbackSwitches: gateway.fallbackEvents.length },
      leaks: leak.summary(), perDay: worst, checks, gatewaySources: gw.sources,
      notReal: ['no transaction, signature or key: a "transaction" is a JSON note, so the wallet-signature check, the replay barrier (409 Duplicate), the guest-key proof, the drain guard and the per-citizen game-day quota are not exercised',
        'the herald and the RPC nodes are Node.js mocks on loopback: the Rust herald\'s own read limit and a real provider\'s behaviour are not exercised',
        'latency is loopback + mock latency (0-3 ms per RPC answer): it shows the cap code adds no queueing, not what devnet will answer',
        'the limits are simulation sizes (except per-wallet / per-network / per-guest Join = the gateway defaults)'],
    };
  } finally {
    await Promise.all([herald.close(), gateway.close(), cluster.close()]);
    closeClients();
  }
  return summary;
}

/** The summary as markdown (what --out writes beside the JSON). */
export function renderMarkdown(s) {
  const L = [];
  L.push(`# World 4 soak (mock, loopback) — ${s.verdict}`, '');
  L.push(`${s.agents} agents (${s.people} people, ${s.aiAgents} AI), seed ${s.seed}, ${s.requests} requests, soak ${s.soakMs} ms. ${s.checks.filter(c => c.ok).length}/${s.checks.length} checks passed.`, '');
  L.push('| Route | n | p50 ms | p95 ms | p99 ms | max ms |', '|---|---:|---:|---:|---:|---:|');
  for (const [k, v] of [['all', s.latencyMs.all], ...Object.entries(s.latencyMs.byRoute)]) L.push(`| ${k} | ${v.n} | ${v.p50} | ${v.p95} | ${v.p99} | ${v.max} |`);
  L.push('', '| Phase | Day | Requests | Statuses | Refusal codes |', '|---|---|---:|---|---|');
  for (const p of s.phases) L.push(`| ${p.name} | ${p.day} | ${p.requests} | ${Object.entries(p.statuses).map(([k, v]) => `${k}×${v}`).join(' ')} | ${Object.entries(p.codes).map(([k, v]) => `${k}×${v}`).join(' ') || '—'} |`);
  const b = s.backpressure;
  L.push('', `Backpressure: ${b.rateLimiter429} rate-limiter 429s, ${b.withRetryAfterHeader} with a Retry-After header; ${b.sponsorCap429} sponsor-cap 429s, ${b.sponsorCap429WithRetryAtBody} with \`retryAt\` in the body, ${b.sponsorCap429WithRetryAfterHeader} with a Retry-After header, ${b.onceEverRefusals} "already used, once ever" (no later).`);
  L.push(`Leaks: ${s.leaks.leaks} (${s.leaks.textsScanned} texts, ${s.leaks.bytesScanned} bytes scanned for ${s.leaks.canaries.length} planted secrets).`, '');
  L.push('| Check | Result | Expected | Actual |', '|---|---|---|---|');
  const cell = v => (v === undefined ? '' : typeof v === 'object' ? `\`${JSON.stringify(v)}\`` : String(v));
  for (const c of s.checks) L.push(`| ${c.id}${c.note ? ` (${c.note})` : ''} | ${c.ok ? 'ok' : '**FAIL**'} | ${cell(c.expected)} | ${cell(c.actual)} |`);
  L.push('', 'Not real in this run:', ...s.notReal.map(x => `- ${x}`), '', 'Gateway source that ran:', ...s.gatewaySources.map(x => `- \`${x.file}\` sha256 \`${x.sha256}\``), '');
  return L.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`soak-harness: ${e.message}`); process.exit(2); }
  const s = await runSoak(o);
  if (o.out) {
    fs.mkdirSync(o.out, { recursive: true });
    fs.writeFileSync(path.join(o.out, 'soak-summary.json'), `${JSON.stringify(s, null, 2)}\n`);
    fs.writeFileSync(path.join(o.out, 'soak-summary.md'), renderMarkdown(s));
  }
  console.log(o.json ? JSON.stringify(s, null, 2) : renderMarkdown(s));
  process.exit(s.verdict === 'PASS' ? 0 : 1);
}
