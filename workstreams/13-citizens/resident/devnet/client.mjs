#!/usr/bin/env node
// ⑬ RESIDENT on DEVNET World 3, OPERATOR-PAID (r0ze 2026-12-07 18:55, item 13: "devnet external residents, operator-funded
// within item-25 style daily caps"). The same brain and runner as the local resident (../local/brain.mjs, runner.mjs
// `localStep`: one decision a turn, a restart-safe journal, never the same transaction twice); only the world differs:
//
//   node workstreams/13-citizens/resident/devnet/client.mjs --gateway https://<host>/gw --herald https://<host> \
//     --key <wallet key file> --session-key <session key file> --dir <abs dir> [--new-key] [--nation 0-5] \
//     [--goal village-first|surplus-use] [--expect-program <id> --expect-season <address>] \
//     [--max-sends-day 48] [--max-sol-day 0.02] [--min-gap-ms 20000] [--cadence-ms 15000] [--rounds 0] \
//     [--archetype expansionist|fortifier|scholar|raider] [--max-inference-usd-day 0] [--narrator-model claude-opus-5-5] \
//     [--marches [--max-marches-day 4]]
//
// What it does, and only that:
//   1. keys: two TEST-only key files of its own (0600; ../../03-composability/…/external-resident/key.mjs): the WALLET
//      (the Join authority; it holds NO SOL and is never funded) and the SESSION key the Join names (signs every act).
//      Only public addresses and signatures leave this process. `--new-key` makes both when their paths are free.
//   2. discovers the world from the gateway (devnet-play info): devnet only; the operator must pay the Join, the first
//      village and the village acts (item25 #554 / #562 / #561), else it does not start (DevnetNotOperatorPaid).
//   3. observes the public herald (`/h/season`, `/h/status`, `/h/me/<own>`, `/h/province/*`), as the page does. Without a
//      village in World 4 it also asks where that world's newcomers begin and whether the world's judge has posted the
//      unexplored marker, and until then it waits outside the world (homes.mjs).
//   4. decides with the local resident's rule brain (no model, no paid API), one decision a turn for as long as the
//      world runs (limits.mjs).
//   5. sends through transport.mjs: only operator-paid orders, inside its OWN daily limits (sends, lamports at the
//      operator's worst-case count, a gap between sends) AND the operator's caps; a cap answer pauses it until the
//      operator's next day. WideClaim, outposts — and marches without `--marches` — are refused before anything is signed.
//      The session key works for 30 days at most: from a week before, the wallet gives the same key a later end, one send
//      of the day's (orderkey.mjs). Should it end all the same, nothing is sent until that has gone through.
//   7. (p2-ai-residents-chronicle, off by default) `--archetype`: a PERSONALITY — weights over the same candidates
//      (../personality.mjs) — and a VOICE: after an order that landed, and now and then about another nation, one line
//      in English and Japanese (`voice` in the log, <dir>/voice.jsonl, <dir>/voice-latest.json; ../narrator.mjs). The
//      line is a template's (no model, no cost) unless `--max-inference-usd-day` is above 0 AND the operator's own
//      Anthropic credentials are in the environment; then a model may write it, inside that day's hard budget
//      (<dir>/inference-budget.json, which the supervisor reads). The voice never sends anything to the chain.
//   8. (launch-lane3, off by default) `--marches`: it also MARCHES (march.mjs) — an army of its own to a castle of its
//      nation under attack, or to one of another nation it is strong enough for — while the world's operator pays marches
//      (`--sponsor-marches`; closed: it plays on without them and asks twice an hour), at most `--max-marches-day` a day.
//   6. HALT: `touch <dir>/HALT` stops it at the next look; SIGINT / SIGTERM stop it. One process per `--dir`: a second
//      one does not start (lock.mjs).
// One JSON line per step on stdout and in <dir>/decisions.jsonl. Never prints key bytes.
import { pathToFileURL } from 'node:url';
import { existsSync, appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createKeyFile, loadKeyFile } from '../../../03-composability/mcp/examples/external-resident/key.mjs';
import { chainSecondsOf } from '../../../03-composability/mcp/examples/external-resident/public.mjs';
import { bellOf } from '../../../../permutation-gateway/src/frontier/local-play-operator-policy.mjs';
import { GOALS } from '../goals.mjs';
import { goalOf } from '../local/winaware.mjs';
import { createObserver } from '../local/observe.mjs';
import { openState, settleIntendedOnOpen } from '../local/journal.mjs';
import { localStep } from '../local/runner.mjs';
import { BRAIN_KIND } from '../local/brain.mjs';
import { MARCH_LIMITS } from '../local/war.mjs';
import { ARCHETYPE_NAMES, archetypeOf } from '../personality.mjs';
import { createInferenceBudget, createNarrator, voiceEvents, MODEL_PRICES, NARRATOR_DEFAULTS } from '../narrator.mjs';
import { BUILD_ITEMS } from '../../../../permutation-server/web/frontier/fland.mjs';
import { discoverDevnet, createDevnetTransport, createBudget, createSigMap, heraldGetJson, WORST_LAMPORTS } from './transport.mjs';
import { createOrderKey, ENDED_LOOK_MS } from './orderkey.mjs';
import { lockFolder } from './lock.mjs';
import { devnetLimits } from './limits.mjs';
import { createDevnetHomes } from './homes.mjs';

const LAMPORTS_PER_SOL = 1_000_000_000;
/** The resident's own ceiling on its limits (a typo cannot make it spend more of the operator's money than this a day). */
export const HARD_LIMITS = Object.freeze({ maxSendsDay: 200, maxSolDay: 0.1, minGapMs: 5_000, maxInferenceUsdDay: 50, maxMarchesDay: MARCH_LIMITS.perDayMax });

const loopbackHttp = x => x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname);
/** An https origin (+ optional path prefix such as /gw), or a loopback http one (an operator's own gateway / herald). */
function baseUrl(s, name) {
  let x; try { x = new URL(s); } catch { throw new Error(`--${name}: a URL`); }
  if (!(x.protocol === 'https:' || loopbackHttp(x)) || x.search || x.hash || x.username || x.password) throw new Error(`--${name}: an https URL, or http on localhost / 127.0.0.1`);
  return `${x.origin}${x.pathname.replace(/\/+$/, '')}`;
}

export function parseArgs(argv) {
  const o = {}, flags = new Set(['new-key', 'marches']), keys = ['gateway', 'herald', 'key', 'session-key', 'dir', 'goal', 'nation', 'cadence-ms', 'rounds', 'max-sends-day', 'max-sol-day', 'min-gap-ms', 'expect-program', 'expect-season', 'archetype', 'max-inference-usd-day', 'narrator-model', 'max-marches-day'];
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]?.startsWith('--') ? argv[i].slice(2) : null;
    if (k && flags.has(k)) { o[k] = true; continue; }
    if (!k || !keys.includes(k) || o[k] !== undefined || argv[i + 1] === undefined) throw new Error(`bad argument ${argv[i]}`);
    o[k] = argv[++i];
  }
  if (!o.gateway) throw new Error('--gateway <the devnet gateway base: https://<host>/gw>');
  if (!o.herald) throw new Error('--herald <the devnet herald base: https://<host>>');
  const gateway = baseUrl(o.gateway, 'gateway'), herald = baseUrl(o.herald, 'herald');
  if (!o.key || !o['session-key']) throw new Error('--key <wallet key file> and --session-key <session key file>');
  if (path.resolve(o.key) === path.resolve(o['session-key'])) throw new Error('--key and --session-key must be two different files');
  if (!o.dir || !path.isAbsolute(o.dir)) throw new Error('--dir <absolute directory> (state, decision log, HALT)');
  const goal = o.goal ?? 'village-first';
  if (!Object.hasOwn(GOALS, goal)) throw new Error(`--goal: one of ${Object.keys(GOALS).join(', ')}`);
  const num = (k, d, lo, hi) => { if (o[k] === undefined) return d; const n = Number(o[k]); if (!/^[0-9]+$/.test(o[k]) || n < lo || n > hi) throw new Error(`--${k}: ${lo}..${hi}`); return n; };
  let maxSolDay = 0.02;
  if (o['max-sol-day'] !== undefined) {
    maxSolDay = Number(o['max-sol-day']);
    if (!/^[0-9]*\.?[0-9]+$/.test(o['max-sol-day']) || !(maxSolDay > 0) || maxSolDay > HARD_LIMITS.maxSolDay) throw new Error(`--max-sol-day: more than 0, at most ${HARD_LIMITS.maxSolDay}`);
  }
  for (const k of ['expect-program', 'expect-season']) if (o[k] !== undefined && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(o[k])) throw new Error(`--${k}: a base58 address`);
  // (p2-ai-residents-chronicle, launch-lane3: all off by default — a parse without them has no new key)
  const extra = {};
  if (o.archetype !== undefined) { if (!archetypeOf(o.archetype)) throw new Error(`--archetype: one of ${ARCHETYPE_NAMES.join(', ')}`); extra.archetype = o.archetype; }
  if (o['max-inference-usd-day'] !== undefined) {
    const usd = Number(o['max-inference-usd-day']);
    if (!/^[0-9]*\.?[0-9]+$/.test(o['max-inference-usd-day']) || !(usd >= 0) || usd > HARD_LIMITS.maxInferenceUsdDay) throw new Error(`--max-inference-usd-day: 0..${HARD_LIMITS.maxInferenceUsdDay}`);
    if (usd > 0 && !extra.archetype) throw new Error('--max-inference-usd-day goes with --archetype (the voice is the only thing a model writes)');
    extra.maxInferenceUsdDay = usd;
  }
  if (o['narrator-model'] !== undefined) {
    if (!Object.hasOwn(MODEL_PRICES, o['narrator-model'])) throw new Error(`--narrator-model: one of ${Object.keys(MODEL_PRICES).join(', ')} (a model with no known price is never called)`);
    extra.narratorModel = o['narrator-model'];
  }
  if (o['max-marches-day'] !== undefined && !o.marches) throw new Error('--max-marches-day goes with --marches');
  if (o.marches) extra.maxMarchesDay = num('max-marches-day', MARCH_LIMITS.perDay, 1, HARD_LIMITS.maxMarchesDay);
  return { ...extra, gateway, herald, key: o.key, sessionKey: o['session-key'], newKey: o['new-key'] === true, dir: o.dir, goal, nation: num('nation', 3, 0, 5),
    cadenceMs: num('cadence-ms', 15_000, 1_000, 3_600_000), rounds: num('rounds', 0, 0, 1e9),
    maxSendsDay: num('max-sends-day', 48, 1, HARD_LIMITS.maxSendsDay), maxLamportsDay: Math.round(maxSolDay * LAMPORTS_PER_SOL), minGapMs: num('min-gap-ms', 20_000, HARD_LIMITS.minGapMs, 3_600_000),
    expect: { program: o['expect-program'] ?? null, season: o['expect-season'] ?? null } };
}

const delay = (ms, signal) => new Promise(r => { const t = setTimeout(r, ms); signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
const plain = v => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)));
const keyOf = (file, make) => (make && !existsSync(file) ? createKeyFile(file) : loadKeyFile(file));

export async function main(argv = process.argv.slice(2), { print = s => process.stdout.write(`${s}\n`), deps = {} } = {}) {
  let o; try { o = parseArgs(argv); } catch (e) { process.stderr.write(`ws13 devnet resident: ${e.message}\n`); return 64; }
  mkdirSync(o.dir, { recursive: true, mode: 0o700 });
  const logFile = path.join(o.dir, 'decisions.jsonl');
  const stop = deps.stop ?? new AbortController();
  if (!deps.stop) for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => stop.abort(s));
  const out = (step, extra = {}) => { const line = JSON.stringify(plain({ at: new Date().toISOString(), step, ...extra })); print(line); appendFileSync(logFile, `${line}\n`); };
  // (one process per folder: before a key is made or anything of the folder is read)
  let lock;
  try { lock = await lockFolder(o.dir, { onLost: () => stop.abort('another process holds this folder now') }); } catch (e) { out('lock', { outcome: 'refused', code: e.code ?? null, why: e.message }); return 2; }
  try { return await play(o, { out, stop, deps }); } finally { lock.release(); }
}

async function play(o, { out, stop, deps }) {
  let wallet, session;
  try { wallet = keyOf(o.key, o.newKey); session = keyOf(o.sessionKey, o.newKey); } catch (e) { out('key', { outcome: 'refused', why: e.message }); return 2; }
  if (wallet.address === session.address) { out('key', { outcome: 'refused', why: 'the session key is the wallet' }); return 2; }
  let world;
  try { world = await discoverDevnet({ gateway: o.gateway, wallet: wallet.address, expect: o.expect, fetch: deps.fetch }); }
  catch (e) { out('discover', { outcome: 'refused', code: e.code ?? null, why: String(e.message ?? e).slice(0, 300) }); return 3; }
  out('discover', { outcome: 'devnet', program: world.identity.programId, season: world.identity.seasonAddress, seasonId: world.lane.seasonId, operatorPays: { join: true, firstVillage: true, acts: world.acts },
    sponsorToday: world.sponsorView ? { available: world.sponsorView.available ?? null, resetsAt: world.sponsorView.resetsAt ?? null } : null });
  let store;
  try { store = openState({ dir: o.dir, wallet: wallet.address, goal: o.goal, nation: o.nation }); } catch (e) { out('state', { outcome: 'refused', why: e.message }); return 2; }
  const settledOnOpen = settleIntendedOnOpen(store.state); store.save();
  const budget = createBudget({ dir: o.dir, maxSends: o.maxSendsDay, maxLamports: o.maxLamportsDay, minGapMs: o.minGapMs, now: deps.now });
  // (p2-ai-residents-chronicle: the personality is the operator's setting of THIS run — set or cleared at every start)
  if (o.archetype) store.state.archetype = o.archetype; else delete store.state.archetype;
  store.save();
  let narrator = null;
  if (o.archetype) {
    const inference = createInferenceBudget({ dir: o.dir, maxUsdDay: o.maxInferenceUsdDay ?? 0, now: deps.now });
    const model = o.narratorModel ?? NARRATOR_DEFAULTS.model;
    let complete = deps.narratorComplete ?? null, modelWhy = complete ? null : 'budget is 0';
    if (!complete && inference.maxUsdDay > 0) {
      // (no credentials in the environment: the template voice, and nothing is loaded or called)
      if (!(deps.env ?? process.env).ANTHROPIC_API_KEY && !(deps.env ?? process.env).ANTHROPIC_AUTH_TOKEN) modelWhy = 'no model credentials in the environment';
      else {
        try { const { anthropicComplete } = await import('../local/model.mjs'); complete = await anthropicComplete({ model, effort: NARRATOR_DEFAULTS.effort, maxTokens: NARRATOR_DEFAULTS.maxTokens }); modelWhy = null; }
        catch (e) { modelWhy = `the model client could not be loaded: ${String(e?.message ?? e).slice(0, 120)}`; }
      }
    }
    narrator = createNarrator({ id: wallet.address, nation: o.nation, archetype: o.archetype, budget: inference, complete, model, dir: o.dir, now: deps.now });
    out('voice', { what: 'on', archetype: o.archetype, archetypeWords: archetypeOf(o.archetype).words, writer: complete ? `model ${model} inside the budget, else template` : 'template', modelOff: modelWhy, inferenceToday: inference.view() });
  }
  out('start', { brain: BRAIN_KIND, wallet: wallet.address, session: session.address, walletFunded: false, goal: o.goal, goalWords: goalOf(o.goal).words, nation: o.nation,
    limits: budget.limits, budgetToday: budget.view(), restartSettled: settledOnOpen });
  let lastObs = null, marches = null;
  if (o.maxMarchesDay !== undefined) {
    // (loaded only for a resident that marches; its file belongs to this wallet and this world, or it does not start)
    try { marches = (await import('./march.mjs')).createDevnetMarches({ herald: o.herald, gateway: o.gateway, world, wallet, session, dir: o.dir, perDay: o.maxMarchesDay, log: out, now: deps.now, fetch: deps.fetch, deps: deps.marches }); }
    catch (e) { out('march', { what: 'refused', why: String(e?.message ?? e).slice(0, 300) }); return 2; }
    out('march', { what: 'on', ...marches.view(), why: marches.view().paidNow ? 'the operator pays marches in this world' : 'the operator pays no march in this world now: it plays on without, and asks again' });
  }
  const getJson = heraldGetJson(o.herald);
  const firstHome = createDevnetHomes({ herald: o.herald, gateway: o.gateway, world, wallet: wallet.address, nation: o.nation, log: out, now: deps.now, fetch: deps.fetch });
  const observeRaw = (deps.createObserver ?? createObserver)({ base: o.herald, wallet: wallet.address, wide: false, identity: world.identity, war: marches !== null, firstHome, orderKey: true, deps: { getJson } });
  const observe = async () => { const x = await observeRaw(); if (!x.unreadable) lastObs = x; return x; };
  let stopWhy = null;
  const transport = createDevnetTransport({ gateway: o.gateway, world, wallet, session, budget, sigs: createSigMap(o.dir), hasHolding: () => !!lastObs?.holding, hasRent: () => lastObs?.deposit === true, marches, log: out, fetch: deps.fetch,
    ...(deps.followTries !== undefined ? { followTries: deps.followTries, followEveryMs: 0 } : {}), ...(deps.relayPendingWaitMs !== undefined ? { relayPendingWaitMs: deps.relayPendingWaitMs } : {}) });
  const orderKey = createOrderKey({ session: session.address, observe, seen: () => lastObs, renew: transport.renewKey, log: out, now: deps.now }), guarded = orderKey.guard(transport.send);
  const send = async (order, opts) => { const r = await guarded(order, opts); if (r.stop) stopWhy = r.stop; if (r.code) out('send', { order: order.name, outcome: r.outcome, code: r.code, detail: r.detail ?? null }); return firstHome.heard(r); };
  const bellNow = async () => bellOf(lastObs?.genesisTs, chainSecondsOf(await getJson(`${o.herald}/h/status`)));
  const halted = () => existsSync(path.join(o.dir, 'HALT'));
  const limits = devnetLimits(o.maxSendsDay);
  let misses = 0, quietSince = null, pausedSaid = null, round = 0;
  // (the voice: what the last decision was, so a landed order can be told; a line never blocks or stops the play)
  let lastDecide = null;
  const heard = (step, extra) => { if (step === 'decide') lastDecide = extra; out(step, extra); };
  const speak = async r => {
    try {
      // (p3-ai-residents-diplomacy-polish: with a diplomatic memory in the state — runner.mjs keeps it — the order's line
      //  may carry its context, and news of the memory is told at once as that turn's stance line; no memory: as before)
      const st = store.state, f = lastDecide?.fields ?? {}, stanceWas = st.voiceStanceBell;
      const events = voiceEvents(narrator, st, r, { fields: f, resource: BUILD_ITEMS[f.item]?.resource ?? null, archetype: o.archetype });
      if (st.voiceStanceBell !== stanceWas) store.save();
      for (const e of events) { const line = await narrator.say(e); if (line) out('voice', { bell: line.bell, kind: line.kind, by: line.by, en: line.en, ja: line.ja, usd: line.usd, why: line.why, inferenceToday: narrator.budget() }); }
    } catch (e) { out('voice', { what: 'error', why: String(e?.message ?? e).slice(0, 200) }); }
  };
  for (; !stop.signal.aborted && (o.rounds === 0 || round < o.rounds); round++) {
    if (halted()) { out('stop', { why: 'halted-by-operator' }); break; }
    const wait = budget.check(WORST_LAMPORTS.act);
    if (wait && wait.untilMs - Date.now() > o.cadenceMs) {
      if (pausedSaid !== wait.why) { pausedSaid = wait.why; out('budget', { what: 'waiting', until: new Date(wait.untilMs).toISOString(), why: wait.why, today: budget.view() }); }
      await delay(Math.min(wait.untilMs - Date.now(), 600_000), stop.signal); continue;
    }
    // (relay-pending-backoff: a wait shorter than the cadence — the min gap after a send the relay answered without
    //  sending — is waited out here, not met inside the send, where ResidentBudget would hold the order as a refusal)
    if (wait && wait.untilMs > Date.now()) { await delay(wait.untilMs - Date.now(), stop.signal); continue; }
    if (!await orderKey.keep()) { if (orderKey.over()) await delay(ENDED_LOOK_MS, stop.signal); continue; }
    let r;
    try { r = await localStep({ store, observe, send, follow: (sig, name) => transport.follow(sig, name), bellNow, halted, log: narrator ? heard : out, limits, war: marches }); } catch (e) { r = { did: 'error' }; out('error', { why: String(e?.stack ?? e).slice(0, 400) }); }
    if (narrator) await speak(r);
    if (stopWhy) { out('stop', { why: stopWhy }); break; }
    if (r.did === 'unreadable' || r.did === 'error') { if (++misses >= 20) { out('stop', { why: 'world-gone' }); break; } } else misses = 0;
    if (r.did === 'halted') break;
    if (r.did === 'blocked' || r.did === 'asleep' || r.did === 'war-wait') { if (quietSince !== r.bell) { quietSince = r.bell; out('quiet', { bell: r.bell, did: r.did, why: r.why ?? `asleep until turn ${r.until}` }); } }
    await delay(o.cadenceMs, stop.signal);
  }
  const st = store.state;
  out('stopped', { why: String(stop.signal.reason ?? stopWhy ?? 'done'), wallet: wallet.address, decisions: st.decisions, acted: st.acted, budgetToday: budget.view(),
    lines: Object.fromEntries(Object.entries(st.journal).map(([k, l]) => [k, `${l.order}:${l.state}`])) });
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
