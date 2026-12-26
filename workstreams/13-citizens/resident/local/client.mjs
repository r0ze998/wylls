#!/usr/bin/env node
// ⑬ RESIDENT as an EXTERNAL AI RESIDENT of a local-play TEST world (2026-11-22; ⑤ option B path, #57/#142).
//
//   node workstreams/13-citizens/resident/local/client.mjs --launcher http://localhost:41550 --key <file> --dir <abs dir> \
//     [--new-key] [--goal village-first|surplus-use|flag-aware (flag-aware: with --goals)] [--nation 0-5] [--mcp http://127.0.0.1:<port>/mcp] [--cadence-ms 3000] [--rounds 0]
//     [--plan --runexec <runexec binary> [--plan-db <abs sqlite>] [--plan-steps 12]]
//     [--goals --goals-url <launcher>/goals-world/<world proxy port>/goals/state]   (an external resident needs both:
//       without --goals-url the judge is asked under the resident's own proxy port, where the launcher serves none —
//       one `warn` line and a stderr line at the start say so, goalsUrlProblem)
//     [--commit-log [--provider rule-commit]] [--provider dry-model|mock|claude|claude-code|openai-compat [--model <id>] [--effort low] [--max-calls 150]]
//     [--base-url <http://127.0.0.1:port/v1 | https://host/v1> (openai-compat)] [--mock-script <abs json>]
//     [--allow-paid-model (with --provider claude, or a remote --provider openai-compat)]
//     [--allow-subscription-model (with --provider claude-code)]
//
// (item ㉒) --goals now pushes EVERY win path (permutation-gateway local-play-win-paths.mjs: territory live; science once
// the judge has research, PR #375; economy/exploration said "not in local worlds: walletless demo only", diplomacy "not
// built"), a `paths` log line per turn.
// (recs-res2-mcp2, r0ze 2026-12-02, Q-RES2-1..5 recommended options) With --goals in a world that judges science the
// resident PLEDGES its idle Science to its nation's nearest open technology (ResearchPledge, the page's own; brain.mjs
// researchCandidate; under --plan on a turn the plan's step only waits). A plan stands aside for its builds (plan.mjs
// buildFirst: no Train that spends what a left-out Build is missing while a host already guards; the Food building
// first when Food is what is missing). Under --plan the plan's steps ARE the commitments (--commit-log says so once;
// a provider's own are not taken).
// --provider dry-model: the model's prompt and answer path without a model (the local rule's choice; counts the prompt,
// no network, no charge). --provider mock: the same path with a scripted answer (no network, no charge; a promise it
// does not keep, so a dry run has a quotable line). --provider claude: a REAL model through the Anthropic SDK — PAID,
// refused without --allow-paid-model; run only with r0ze's OK (inbox *-item22-measure-OK.md). --provider claude-code:
// a REAL model through the `claude` CLI on the owner's Claude Code login (no API key), only with
// --allow-subscription-model. --provider openai-compat:
// the same SYSTEM, buildPrompt, ANSWER_SCHEMA and --max-calls, POSTed to an OpenAI-compatible /v1/chat/completions.
// A loopback --base-url is the free local server (no --allow-paid-model). Any other host is https and PAID: refused
// without --allow-paid-model. The key is OPENAI_API_KEY or WYLLS_MODEL_API_KEY in the environment, never an argument.
// Temperature is 0 for every openai-compat model. --max-calls caps the calls of one process (the same cap for all).
//
// (civbench-impl, all off by default) --goals: the world's goals as this resident's page shows them (the launcher's
// judge under its fog: permutation-gateway local-play-goals-digest.mjs) are put on every turn's observation and logged as
// a `goals` line once per turn (--goals-url: the judge under the WORLD's proxy port — the launcher does not serve it under
// an external resident's own proxy; without it, under the resident's proxy port). --goal flag-aware (needs --goals, owner Q-CB-3 b): village-first plus defend/prepare
// weights from the digest's warnings (winaware.mjs). --commit-log (owner Q-CB-4): an injected provider's commitments are
// recorded and checked against landed orders (commit.mjs), in the log and the state only (not on the page). A missed
// promise may be quoted in a draft for X (r0ze 2026-12-06); this process does not post. --provider rule-commit is a
// TEST stand-in for a model (the local rule's choice + one commitment to its plan's next build; no network, no charge).
//
// --plan: multi-turn plans run by workstream 04's plan store (executor.mjs; `runexec plan …`, its SQLite in
// <dir>/plans.sqlite unless --plan-db): once the village exists, the resident makes a plan of its own orders and
// sends one step per turn, restart-safe; a refusal or a changed world remakes the plan.
//
// The operator admits the resident's PUBLIC address (`scripts/play-local.sh --external <address>`); this process holds
// its own TEST key (examples/external-resident/key.mjs: 0600, test_only) and goes through the reference resident's
// own path (agent.mjs discoverWorld + sendOrder: the launcher's page start route, the page's own submitLocalAct /
// followLocalAct on its own world proxy). Only the mind is ⑬'s: brain.mjs (goals, limits) with journal.mjs (memory,
// restart-safe, one action per turn) over observe.mjs (its own public records). No model, no paid API, no network
// beyond loopback. The decision log: one JSON line per step on stdout and in <dir>/decisions.jsonl.
// Stop: SIGINT/SIGTERM, or the operator's halt file <dir>/HALT (a pause: results of earlier orders are still read).
import { pathToFileURL } from 'node:url';
import { existsSync, appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createKeyFile, loadKeyFile } from '../../../03-composability/mcp/examples/external-resident/key.mjs';
import { walletShaped, getJson, chainSecondsOf, pagePost } from '../../../03-composability/mcp/examples/external-resident/public.mjs';
import { discoverWorld, sendOrder } from '../../../03-composability/mcp/examples/external-resident/agent.mjs';
import { connectMcp } from '../../../03-composability/mcp/examples/external-resident/mcp-client.mjs';
import { followLocalAct, LOCAL_ACT_CONTEXT_PATH } from '../../../../permutation-server/web/frontier/flocalplay-act.mjs';
import { localDepartStatus, postLocalDepart, LOCAL_DEPART_STATUS_PATH, LOCAL_DEPART_STATUS_SCHEMA } from '../../../../permutation-server/web/frontier/flocalplay-depart.mjs';
import { fromBase64 } from '../../../../permutation-server/web/sdk/bytes.mjs';
import { createWideEyes, EXPEDITION } from './wide.mjs';
import { createTerritoryEyes } from './territory.mjs';
import { parseTransaction } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { encode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { bellOf } from '../../../../permutation-gateway/src/frontier/local-play-operator-policy.mjs';
import { GOALS } from '../goals.mjs';
import { LOCAL_GOAL_NAMES, goalOf } from './winaware.mjs';
import { ruleCommitProvider } from './commit.mjs';
import { modelProvider, dryComplete, mockComplete, anthropicComplete, openaiCompatComplete, modelEndpoint } from './model.mjs';
import { claudeCodeComplete } from './claude-code.mjs';
import { goalsUrlFor } from '../../../../permutation-gateway/src/frontier/local-play-goals-digest.mjs';
import { readGoals } from '../../../../permutation-gateway/src/frontier/local-play-operator-goals.mjs';
import { createWinPathsEyes } from '../../../../permutation-gateway/src/frontier/local-play-win-paths.mjs';
import { createObserver } from './observe.mjs';
import { openState, settleIntendedOnOpen } from './journal.mjs';
import { localStep } from './runner.mjs';
import { BRAIN_KIND, ORDER_KINDS, WIDE_HOME_ORDER, localRule } from './brain.mjs';
import { createPlanExecutor } from './executor.mjs';
import { PLAN_LIMITS } from './plan.mjs';
import { coexistWorld } from './caravan.mjs';
import { createPlansClient } from '../../../04-execution/clients/plans.mjs';
import { randomBytes } from 'node:crypto';

const loopback = u => { try { const x = new URL(u); return x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname); } catch { return false; } };

export function parseArgs(argv) {
  const o = {}, flags = new Set(['new-key', 'plan', 'goals', 'commit-log', 'allow-paid-model', 'allow-subscription-model']), keys = ['launcher', 'key', 'dir', 'goal', 'nation', 'mcp', 'cadence-ms', 'rounds', 'admit-wait-ms', 'runexec', 'plan-db', 'plan-steps', 'provider', 'goals-url', 'model', 'effort', 'max-calls', 'base-url', 'mock-script'];
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]?.startsWith('--') ? argv[i].slice(2) : null;
    if (k && flags.has(k)) { o[k] = true; continue; }
    if (!k || !keys.includes(k) || o[k] !== undefined || argv[i + 1] === undefined) throw new Error(`bad argument ${argv[i]}`);
    o[k] = argv[++i];
  }
  if (!loopback(o.launcher ?? '') || new URL(o.launcher).pathname !== '/') throw new Error('--launcher: the launcher\'s loopback origin');
  if (o.mcp !== undefined && (!loopback(o.mcp) || !o.mcp.endsWith('/mcp'))) throw new Error('--mcp: a loopback MCP resource (http://127.0.0.1:<port>/mcp)');
  if (!o.key) throw new Error('--key <file>');
  if (!o.dir || !path.isAbsolute(o.dir)) throw new Error('--dir <absolute directory> (state, decision log, HALT)');
  const goal = o.goal ?? 'village-first';
  if (!Object.hasOwn(GOALS, goal) && !(o.goals && LOCAL_GOAL_NAMES.includes(goal))) throw new Error(o.goals || !LOCAL_GOAL_NAMES.includes(goal) ? `--goal: one of ${(o.goals ? LOCAL_GOAL_NAMES : Object.keys(GOALS)).join(', ')}` : `--goal ${goal} needs --goals (it weighs the world's goals)`);
  if (o['goals-url'] !== undefined && !o.goals) throw new Error('--goals-url goes with --goals');
  if (o['goals-url'] !== undefined) { let u = null; try { u = new URL(o['goals-url']); } catch { u = null; } if (!u || u.origin !== new URL(o.launcher).origin || !/^\/goals-world\/\d{5}\/goals\/state$/.test(u.pathname) || u.search || u.hash) throw new Error('--goals-url: <launcher>/goals-world/<world proxy port>/goals/state'); }
  // (item ㉒: `dry-model` = the model's prompt and answer path with no model (no network, no charge: counts the prompt);
  //  `mock` = the same path, scripted, still no charge; `claude` = a real model, PAID — only with --allow-paid-model;
  //  `claude-code` = a real model through the `claude` CLI on the owner's own Claude Code login (no API key: the child's
  //  ANTHROPIC_API_KEY is removed; Q-I22-3) — only with --allow-subscription-model (r0ze 12/18 item 1);
  //  `openai-compat` = the same prompt and schema. Loopback is free. A remote host is PAID and needs the same flag.)
  const MODELISH = ['dry-model', 'mock', 'claude', 'claude-code', 'openai-compat'];
  if (o.provider !== undefined && !['rule-commit', ...MODELISH].includes(o.provider)) throw new Error('--provider: rule-commit | dry-model | mock | claude | claude-code | openai-compat');
  if (o.provider === 'rule-commit' && !o['commit-log']) throw new Error('--provider rule-commit goes with --commit-log');
  let endpoint = null;
  if (o.provider === 'openai-compat') {
    if (!o['base-url']) throw new Error('--provider openai-compat needs --base-url');
    endpoint = modelEndpoint(o['base-url']);
    if (!endpoint) throw new Error('--base-url: http://127.0.0.1:<port>/v1 or https://host/v1 (no userinfo, no query)');
    if (!o.model) throw new Error('--model: the id shared by every resident');
    if (!/^[A-Za-z0-9_.:/-]{1,80}$/.test(o.model)) throw new Error('--model: letters, digits and . _ : / - only');
    if (o.effort !== undefined) throw new Error('--effort is only for --provider claude');
    if (endpoint.paid && !o['allow-paid-model']) throw new Error('--provider openai-compat to a remote host calls a paid API: it needs --allow-paid-model (owner OK first)');
    if (!endpoint.paid && o['allow-paid-model']) throw new Error('--allow-paid-model is for a remote paid host; a loopback --base-url is the free local provider');
  }
  if (o.provider === 'claude' && !o['allow-paid-model']) throw new Error('--provider claude calls a paid API: it needs --allow-paid-model (owner OK first)');
  if (o['allow-paid-model'] && o.provider !== 'claude' && !(o.provider === 'openai-compat' && endpoint?.paid)) throw new Error('--allow-paid-model goes with --provider claude or a remote --provider openai-compat');
  if (o.provider === 'claude-code' && !o['allow-subscription-model']) throw new Error('--provider claude-code uses the owner\'s Claude Code subscription: it needs --allow-subscription-model (owner OK first)');
  if (o['allow-subscription-model'] && o.provider !== 'claude-code') throw new Error('--allow-subscription-model goes with --provider claude-code');
  if ((o.model !== undefined || o.effort !== undefined || o['max-calls'] !== undefined) && !MODELISH.includes(o.provider)) throw new Error('--model / --effort / --max-calls go with --provider dry-model | mock | claude | claude-code | openai-compat');
  if (o.provider === 'mock' && (o.model !== undefined || o.effort !== undefined)) throw new Error('--model / --effort are not used with --provider mock');
  if (o['mock-script'] !== undefined && o.provider !== 'mock') throw new Error('--mock-script goes with --provider mock');
  if (o['mock-script'] !== undefined && !path.isAbsolute(o['mock-script'])) throw new Error('--mock-script: an absolute path');
  if (o['base-url'] !== undefined && o.provider !== 'openai-compat') throw new Error('--base-url goes with --provider openai-compat');
  if (['dry-model', 'claude', 'claude-code'].includes(o.provider) && o.model !== undefined && !/^claude-[a-z0-9-]+$/.test(o.model)) throw new Error('--model: a Claude model id');
  if (o.effort !== undefined && !['low', 'medium', 'high', 'xhigh', 'max'].includes(o.effort)) throw new Error('--effort: low | medium | high | xhigh | max');
  const num = (k, d, lo, hi) => { if (o[k] === undefined) return d; const n = Number(o[k]); if (!/^[0-9]+$/.test(o[k]) || n < lo || n > hi) throw new Error(`--${k}`); return n; };
  if (o.plan && (!o.runexec || !path.isAbsolute(o.runexec))) throw new Error('--plan needs --runexec <absolute path of the runexec binary>');
  if (!o.plan && (o.runexec || o['plan-db'] || o['plan-steps'])) throw new Error('--runexec / --plan-db / --plan-steps go with --plan');
  if (o['plan-db'] !== undefined && !path.isAbsolute(o['plan-db'])) throw new Error('--plan-db: an absolute path');
  return { plan: o.plan === true, runexec: o.runexec ?? null, planDb: o['plan-db'] ?? (o.plan ? path.join(o.dir, 'plans.sqlite') : null), planSteps: num('plan-steps', PLAN_LIMITS.steps, 4, 64),
    launcher: new URL(o.launcher).origin, key: o.key, newKey: o['new-key'] === true, dir: o.dir, goal, nation: num('nation', 3, 0, 5), mcp: o.mcp ?? null,
    cadenceMs: num('cadence-ms', 3000, 200, 600000), rounds: num('rounds', 0, 0, 1e9), admitWaitMs: num('admit-wait-ms', 600000, 0, 864e5),
    ...(o.goals ? { goals: true } : {}), ...(o['goals-url'] ? { goalsUrl: new URL(o['goals-url']).href } : {}), ...(o['commit-log'] ? { commitLog: true } : {}), ...(o.provider ? { provider: o.provider } : {}),
    ...(['dry-model', 'claude', 'claude-code'].includes(o.provider) ? { model: o.model ?? 'claude-opus-5-5', effort: o.effort ?? 'low', maxCalls: num('max-calls', 150, 1, 2000) } : {}),
    ...(o.provider === 'mock' ? { maxCalls: num('max-calls', 150, 1, 2000), ...(o['mock-script'] ? { mockScript: o['mock-script'] } : {}) } : {}),
    ...(o.provider === 'openai-compat' ? { model: o.model, baseUrl: endpoint.baseUrl, loopbackModel: endpoint.loopback, maxCalls: num('max-calls', 150, 1, 2000) } : {}),
    ...(o['allow-paid-model'] ? { allowPaidModel: true } : {}), ...(o['allow-subscription-model'] ? { allowSubscriptionModel: true } : {}) };
}

const delay = (ms, signal) => new Promise(r => { const t = setTimeout(r, ms); signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
const plain = v => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)));

/**
 * (fix-sweep5-code, docs-sweep-5 code finding 3) `--goals` asked once at the start: does the judge answer at `goalsUrl`?
 * The launcher serves the judge under the WORLD's proxy port only (local-play-world-goals.mjs), never under an external
 * resident's own proxy, so `--goals` without `--goals-url` read nothing there and said nothing: no warnings, no win
 * paths, no research pledge, and a `goals` line `on: false` that looks like a world without goals. → null when the judge
 * answers, else `{url, explicit, why, fix}` for one `warn` line (the run goes on as before: the judge may come later).
 * `read`: readGoals (loopback judge URL only → the answer or null). Reads only.
 */
export async function goalsUrlProblem({ goalsUrl, explicit = false, launcher, read = readGoals }) {
  if (typeof goalsUrl === 'string' && await read(goalsUrl)) return null;
  const want = `${String(launcher).replace(/\/$/, '')}/goals-world/<world proxy port>/goals/state`;
  return { url: goalsUrl ?? null, explicit,
    why: explicit ? 'the world\'s goals judge did not answer at --goals-url: this resident sees no goals (no warnings, no win paths, no research) until it does'
      : 'the world\'s goals judge did not answer under this resident\'s own proxy port (the launcher serves it under the WORLD\'s proxy port only): --goals sees no goals (no warnings, no win paths, no research)',
    fix: explicit ? `check the port in --goals-url (${want}) and that the launcher judges the world's goals (not --no-world-goals)`
      : `add --goals-url ${want} (play-local.sh: the world port + 2; with its defaults http://localhost:41920/goals-world/41926/goals/state)` };
}

export async function main(argv = process.argv.slice(2), { print = s => process.stdout.write(`${s}\n`) } = {}) {
  let o; try { o = parseArgs(argv); } catch (e) { process.stderr.write(`ws13 local resident: ${e.message}\n`); return 64; }
  if (o.provider === 'openai-compat' && !o.loopbackModel && !process.env.OPENAI_API_KEY && !process.env.WYLLS_MODEL_API_KEY) {
    process.stderr.write('ws13 local resident: a remote openai-compat provider needs OPENAI_API_KEY or WYLLS_MODEL_API_KEY in the environment (not on the command line)\n');
    return 64;
  }
  mkdirSync(o.dir, { recursive: true, mode: 0o700 });
  const logFile = path.join(o.dir, 'decisions.jsonl');
  const stop = new AbortController();
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => stop.abort(s));
  const out = (step, extra = {}) => { const line = JSON.stringify(plain({ at: new Date().toISOString(), step, ...extra })); print(line); appendFileSync(logFile, `${line}\n`); };
  let key;
  try { key = o.newKey && !existsSync(o.key) ? createKeyFile(o.key) : loadKeyFile(o.key); } catch (e) { out('key', { outcome: 'refused', why: e.message }); return 2; }
  let store;
  try { store = openState({ dir: o.dir, wallet: key.address, goal: o.goal, nation: o.nation }); } catch (e) { out('state', { outcome: 'refused', why: e.message }); return 2; }
  const settledOnOpen = settleIntendedOnOpen(store.state); store.save();
  out('start', { brain: BRAIN_KIND, wallet: key.address, goal: o.goal, goalWords: goalOf(o.goal).words, nation: o.nation, ...(o.goals ? { goals: 'on' } : {}), ...(o.commitLog ? { commitLog: 'on', provider: o.provider ?? null } : {}), decisions: store.state.decisions, acted: store.state.acted, restartSettled: settledOnOpen, openLines: Object.values(store.state.journal).filter(l => ['signed', 'sent', 'unknown'].includes(l.state)).length });
  const found = await discoverWorld({ launcher: o.launcher, wallet: key.address, admitWaitMs: o.admitWaitMs, signal: stop.signal, out });
  if (!found) return 3;
  const { herald, info, identity } = found;
  let mcp = null;
  if (o.mcp) {
    try { mcp = await connectMcp(o.mcp, key); const c = await mcp.call('get_connection'); out('mcp', { outcome: 'connected', tools: mcp.tools.map(t => t.name), scopes: c.value?.scopes ?? null, write: c.value?.write ?? null }); }
    catch (e) { out('mcp', { outcome: 'failed', why: String(e?.message ?? e).slice(0, 200) }); mcp = null; }
  }
  const signer = walletShaped(key);
  // (external-wide: a local wide-land world — the launcher's start answer says so as it says so to the page)
  const wide = !!found.world?.wideLand;
  if (wide) out('world', { what: 'wide-land', scale: found.world.wideLand.scale ?? null, firstVillage: 'outward, a rim site by request (FileTicket) past the heartland, as the page' });
  // (Q4 a, r0ze 2026-12-07: a local --coexist world — read from the Season's ruleset hash, as the page chooses its lane —
  //  lets a plan haul the resident's own goods to its own storehouse — built by the plan when it has none, Q-I4C-1 a:
  //  BuildVault, then SendCaravan, then SettleCaravan on arrival)
  const coexist = coexistWorld(info?.rulesetHash);
  if (coexist) out('world', { what: 'coexist', caravans: o.plan ? 'my own village → my own storehouse in its province (plan steps BuildVault when I have none there and a store is near its cap, SendCaravan, SettleCaravan; what would overflow my stores)' : 'none (caravans are plan steps: --plan)' });
  const observeRaw = createObserver({ base: herald, wallet: key.address, wide, identity, coexist });
  // (external-wide-orders: the wide land's own orders — wide.mjs — read through its own world proxy with the launcher's
  //  Origin, as its page posts: the herald's public reads and its own relay's read-only wide read)
  const originFetch = (url, init = {}) => globalThis.fetch(url, { ...init, headers: { ...(init.headers ?? {}), origin: o.launcher } });
  const wideRead = async addresses => {
    const j = await pagePost(o.launcher)(herald, LOCAL_ACT_CONTEXT_PATH, { schema: 'frontier-local-play-act-wide-read-v1', addresses });
    if (!Array.isArray(j?.accounts) || j.accounts.length !== addresses.length) throw Object.assign(new Error('WideReadUnavailable'), { code: 'WideReadUnavailable' });
    return j.accounts.map(a => (a ? fromBase64(a.data_b64) : null));
  };
  const wideEyes = wide ? createWideEyes({ herald, identity, wideTargets: found.world.wideLand.targets ?? [], read: wideRead, fetch: originFetch, getJson }) : null;
  if (wideEyes) out('world', { what: 'wide-orders', targets: (found.world.wideLand.targets ?? []).length, orders: 'WideClaim, WideTrain/WideMuster/WideDepart, Expedition (the page\'s own; one action per turn)' });
  // (ws13-territory: its own land and the tiles it could claim, in a wide world — the herald's captures and its own relay's
  //  read-only account read; whether the world plays player territory is read from the land itself)
  const territoryEyes = wide ? createTerritoryEyes({ herald, identity, read: wideRead, getJson }) : null;
  if (territoryEyes) out('world', { what: 'territory', orders: 'TerritoryClaim (a single tile: the site of my next village first, then growth at my own pace; one claim a turn, one action a turn)' });
  let lastObs = null;
  const observe = async () => { const x = await observeRaw(); if (!x.unreadable) lastObs = x; return x; };
  // the signing step: the page's own signer, and the signature saved (onSigned) before submitLocalAct's one submit
  // (an Expedition goes on the page's depart route: prepare (a read; the province's settle waited out), ONE signature —
  //  saved by onSigned before the one submit —, submit, status; a refusal before the signature is held as a refusal)
  const sendExpedition = async (order, { onSigned }) => {
    const x = await wideEyes.sendExpedition(order.plan, { signer, onSigned });
    if (x.ok) return { outcome: 'landed', code: null, signature: x.signature, detail: null };
    if (x.step === 'failed') return { outcome: 'failed', code: String(x.code ?? 'Failed').slice(0, 64), signature: x.signature ?? null, detail: null };
    if (x.signature) return { outcome: 'unknown', code: x.code ?? null, signature: x.signature, detail: null };
    return { outcome: 'refused', code: String(x.code ?? 'ExpeditionNotPrepared').slice(0, 64), signature: null, detail: `the depart route at ${x.step}${x.looks ? ` (${x.looks} look(s))` : ''}`, holdNotSent: true };
  };
  const send = async (order, opts) => (order.name === EXPEDITION ? sendExpedition(order, opts) : sendLocal(order, opts));
  const sendLocal = async (order, { onSigned }) => sendOrder(order, { herald, info, identity, signer, launcher: o.launcher, signal: stop.signal,
    sign: async unsigned => {
      const account = (await signer.wallet.features['standard:connect'].connect()).accounts[0];
      const [res] = await signer.wallet.features['solana:signTransaction'].signTransaction({ account, transaction: unsigned });
      await onSigned(encode(parseTransaction(Uint8Array.from(res.signedTransaction)).signatures[0]));   // (a throw: nothing is submitted)
      return res.signedTransaction;
    } });
  const post = pagePost(o.launcher);
  const followDepart = async sig => {
    let st = null;
    try { st = localDepartStatus(await postLocalDepart(herald, LOCAL_DEPART_STATUS_PATH, { schema: LOCAL_DEPART_STATUS_SCHEMA, signature: sig }, { fetch: originFetch }), sig); } catch { return null; }
    return ['confirmed', 'finalized'].includes(st?.status) ? 'landed' : st?.status === 'failed' ? 'failed' : 'pending';
  };
  const follow = async (sig, order = null) => {
    if (order === EXPEDITION) return followDepart(sig);
    const f = await followLocalAct(sig, { origin: herald, still: () => !stop.signal.aborted, post, tries: 2, every: 500 }); return f.state ?? null;
  };
  const bellNow = async () => bellOf(lastObs?.genesisTs, chainSecondsOf(await getJson(`${herald}/h/status`)));
  const halted = () => existsSync(path.join(o.dir, 'HALT'));
  const plan = o.plan ? createPlanExecutor({ plans: createPlansClient({ bin: o.runexec, db: o.planDb }), owner: key.address, holder: `ws13-${process.pid}-${randomBytes(4).toString('hex')}`,
    goal: goalOf(o.goal), goalName: o.goal, limits: { ...PLAN_LIMITS, steps: o.planSteps }, log: out }) : null;
  if (plan) out('plan', { what: 'executor', store: o.planDb, holder: plan.holder, steps: o.planSteps, by: 'workstream 04 runexec plan' });
  // (civbench-impl --goals: the launcher's judge of THIS world — its loopback URL from the launcher's origin and the
  //  world proxy's port, as the page's localGoalsBase — and the page's public keep reads; reads only)
  const goalsUrl = o.goalsUrl ?? goalsUrlFor(o.launcher, herald);
  // (item ㉒: every win path, the territory digest inside it as before)
  const goalsEyes = o.goals ? createWinPathsEyes({ herald, goalsUrl }) : null;
  const goals = goalsEyes ? { look: obs => goalsEyes.look({ wallet: key.address, faction: obs.joined ? obs.faction : null, villages: obs.holding && Number.isInteger(obs.holding.tile) ? [{ p: obs.holding.p, q: obs.holding.q, tile: obs.holding.tile, tier: 0 }] : [], bell: obs.bell }) } : null;
  if (goals) {
    const bad = await goalsUrlProblem({ goalsUrl, explicit: o.goalsUrl !== undefined, launcher: o.launcher });
    if (bad) { out('warn', { what: 'goals-url', ...bad }); process.stderr.write(`ws13 local resident: WARNING --goals: ${bad.why}. ${bad.fix}\n`); }
  }
  if (goals) out('world', { what: 'goals-eyes', url: goalsUrl, paths: 'every win path (territory, science, economy, exploration, diplomacy)', fog: 'the page card\'s: public posting before a village; flag keeps in sight live' });
  const commits = o.commitLog ? { orders: [...new Set([...Object.values(ORDER_KINDS), WIDE_HOME_ORDER, 'WideTrain', 'WideMuster', 'WideDepart'])] } : null;
  let mockScript = null;
  if (o.mockScript) {
    try { mockScript = JSON.parse(readFileSync(o.mockScript, 'utf8')); } catch (e) { process.stderr.write(`ws13 local resident: --mock-script: ${e.message}\n`); return 64; }
    if (!Array.isArray(mockScript)) { process.stderr.write('ws13 local resident: --mock-script: a JSON array of answers\n'); return 64; }
  }
  const provider = o.provider === 'rule-commit' ? ruleCommitProvider({ localRule })
    : o.provider === 'dry-model' ? modelProvider({ complete: dryComplete(), name: `ws13-dry-model (no model, no charge; prompt for ${o.model})`, charges: false, maxCalls: o.maxCalls })
      : o.provider === 'mock' ? modelProvider({ complete: mockComplete(mockScript ?? undefined), name: 'ws13-mock (no model, no charge)', charges: false, maxCalls: o.maxCalls })
      : o.provider === 'claude' && o.allowPaidModel ? modelProvider({ complete: await anthropicComplete({ model: o.model, effort: o.effort }), name: `ws13-model ${o.model} effort ${o.effort}`, charges: true, maxCalls: o.maxCalls })
        : o.provider === 'claude-code' && o.allowSubscriptionModel ? modelProvider({ complete: claudeCodeComplete({ model: o.model, effort: o.effort, cwd: o.dir }), name: `ws13-model ${o.model} effort ${o.effort} via claude CLI (subscription, no API key)`, charges: true, maxCalls: o.maxCalls })
          : o.provider === 'openai-compat' ? modelProvider({ complete: openaiCompatComplete({ baseUrl: o.baseUrl, model: o.model, paid: !o.loopbackModel, allowPaid: o.allowPaidModel === true, apiKey: process.env.WYLLS_MODEL_API_KEY || process.env.OPENAI_API_KEY || '' }), name: `ws13-openai-compat ${o.model}${o.loopbackModel ? ' (loopback, no charge)' : ''}`, charges: !o.loopbackModel, maxCalls: o.maxCalls }) : null;
  if (provider?.ask) out('model', { what: 'provider', name: provider.name, charges: provider.charges, maxCalls: o.maxCalls });
  let misses = 0, quietSince = null, round = 0;
  for (; !stop.signal.aborted && (o.rounds === 0 || round < o.rounds); round++) {
    let r;
    try { r = await localStep({ store, observe, send, follow, bellNow, halted, log: out, plan, wide: wideEyes, territory: territoryEyes, ...(goals ? { goals } : {}), ...(commits ? { commits } : {}), ...(provider ? { provider } : {}), allowModel: o.allowPaidModel === true || o.allowSubscriptionModel === true }); } catch (e) { r = { did: 'error' }; out('error', { why: String(e?.stack ?? e).slice(0, 400) }); }
    // (a Claude usage limit: say the exact message and stop this resident at once — owner t369u, no retry, no other model)
    if (provider?.limited?.()) { out('model', { what: 'limit', message: provider.limited() }); out('stop', { why: 'usage-limit' }); break; }
    if (r.did === 'unreadable' || r.did === 'error') { if (++misses >= 20) { out('stop', { why: 'world-gone' }); break; } } else misses = 0;
    // (quiet steps — asleep or blocked — are logged once per turn, not every round)
    if (r.did === 'blocked' || r.did === 'asleep') { if (quietSince !== r.bell) { quietSince = r.bell; out('quiet', { bell: r.bell, did: r.did, why: r.why ?? `asleep until turn ${r.until}` }); } }
    if (mcp && lastObs?.holding && round % 10 === 0 && mcp.tools.some(t => t.name === 'get_territory_status')) {
      try { const v = await mcp.call('get_territory_status'); const t = v.value ?? {}; out('mcp', { tool: 'get_territory_status', round, isError: v.isError, on: t.on ?? null, ...(t.own ? { tiles: t.own.tiles, nextClaimOre: t.own.nextClaimOre, upkeepFoodPerHour: t.own.upkeepFoodPerHour, unpaid: t.own.unpaid, canAskNow: t.claim?.canAskNow ?? null, provinces: (t.provinces ?? []).length } : { why: t.why ?? t.error?.message ?? null }) }); }
      catch (e) { out('mcp', { tool: 'get_territory_status', round, outcome: 'failed', why: String(e?.message ?? e).slice(0, 120) }); }
    }
    if (mcp && lastObs?.holding && round % 10 === 0) {
      try { const v = await mcp.call('get_village_status'); out('mcp', { tool: 'get_village_status', round, isError: v.isError, stores: (v.value?.village?.stores ?? []).slice(0, 6).map(s => `${s.resource}:${s.have}`) }); }
      catch (e) { out('mcp', { tool: 'get_village_status', round, outcome: 'failed', why: String(e?.message ?? e).slice(0, 120) }); }
    }
    await delay(o.cadenceMs, stop.signal);
  }
  await mcp?.close().catch(() => {});
  if (provider?.ask) out('model', { what: 'totals', ...provider.calls() });
  const st = store.state;
  out('stopped', { why: String(stop.signal.reason ?? 'done'), wallet: key.address, decisions: st.decisions, acted: st.acted, lines: Object.fromEntries(Object.entries(st.journal).map(([k, l]) => [k, `${l.order}:${l.state}`])) });
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
