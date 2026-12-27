#!/usr/bin/env node
// The runnable starter bot: reads a Wylls world over its public MCP endpoint, prints what it sees and what it would
// do. No dependency (Node >= 20), no key, no account: by default it only READS.
//
//   node bot.mjs --url <MCP_URL> --once                      one look at the world
//   node bot.mjs --url <MCP_URL> --mode advisor --nation 2   ranked priorities for one nation, every turn
//   node bot.mjs --url <MCP_URL> --mode play --dry-run       what it would order, without ordering
//   node play.mjs --url <MCP_URL>                            play, through the player's own local bridge (play.mjs)
//
// The loop of one tick is `tick()` below: read (strategy.readPlan) → picture (strategy.overview) → advice
// (strategy.advise) → and only in play mode on a server that offers the play loop: status → options → choose → act.
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { createMcpClient, McpError } from './mcp-client.mjs';
import { capabilities, readPlan, overview, inspectTargets, advise, choose, againIn } from './strategy.mjs';

export const MODES = Object.freeze(['observe', 'advisor', 'play']);
export const DEFAULT_INTERVAL_MS = 600_000;   // one turn of the world is 10 minutes
export const MIN_INTERVAL_MS = 5_000;
export const KEY_ENV = 'WYLLS_MCP_KEY';

export const HELP = `Wylls external AI starter bot (no dependency, Node >= 20)

Usage: node bot.mjs --url <MCP_URL> [options]

  --url <MCP_URL>       the world's public MCP address; a bare origin means its /public/mcp
  --mode <mode>         observe (default): print the world
                        advisor: also print ranked priorities and look closer at hot tiles
                        play:    also pick one offered order per turn, when the server offers
                                 play tools; otherwise it says so and runs as advisor
  --dry-run             play mode: print the order it would ask for, and ask for nothing
  --nation <0-5>        the nation to advise (default: the top priority of every nation)
  --once                one tick, then exit (exit code 1 when the world could not be read)
  --interval-ms <n>     wait between ticks (default ${DEFAULT_INTERVAL_MS}: one turn; minimum ${MIN_INTERVAL_MS})
  --max-ticks <n>       stop after n ticks
  --timeout-ms <n>      per request (default 15000)
  --json                one JSON line per tick instead of text
  --help                this text

Environment:
  ${KEY_ENV}         an API key from the world's operator, if the server asks for one (sent as a
                        Bearer header, over https or to this machine only; never printed)

Everything is read-only unless you choose --mode play without --dry-run on a server that
offers play tools. Test network: no money value.`;

/** → `{opts}` | `{help: true}` | `{error}`. */
export function parseArgs(argv) {
  const o = { url: null, mode: 'observe', dryRun: false, once: false, json: false, nation: null, intervalMs: DEFAULT_INTERVAL_MS, maxTicks: null, timeoutMs: 15_000 };
  const whole = (v, min, max) => (/^\d{1,12}$/.test(v ?? '') && Number(v) >= min && Number(v) <= max ? Number(v) : null);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => argv[++i];
    if (a === '--help' || a === '-h') return { help: true };
    else if (a === '--once') o.once = true;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--json') o.json = true;
    else if (a === '--url') { o.url = next(); if (!o.url) return { error: '--url needs an address' }; }
    else if (a === '--mode') { o.mode = next(); if (!MODES.includes(o.mode)) return { error: `--mode must be one of ${MODES.join(', ')}` }; }
    else if (a === '--nation') { o.nation = whole(next(), 0, 5); if (o.nation === null) return { error: '--nation must be a number from 0 to 5' }; }
    else if (a === '--interval-ms') { o.intervalMs = whole(next(), MIN_INTERVAL_MS, 86_400_000); if (o.intervalMs === null) return { error: `--interval-ms must be a whole number from ${MIN_INTERVAL_MS} to 86400000` }; }
    else if (a === '--max-ticks') { o.maxTicks = whole(next(), 1, 1_000_000); if (o.maxTicks === null) return { error: '--max-ticks must be a whole number from 1' }; }
    else if (a === '--timeout-ms') { o.timeoutMs = whole(next(), 100, 600_000); if (o.timeoutMs === null) return { error: '--timeout-ms must be a whole number from 100 to 600000' }; }
    else return { error: `unknown option ${String(a).slice(0, 40)}` };
  }
  if (!o.url) return { error: '--url <MCP_URL> is required' };
  if (o.dryRun && o.mode !== 'play') return { error: '--dry-run goes with --mode play' };
  return { opts: o };
}

const failure = e => (e instanceof McpError ? { code: e.code, message: e.message, ...(e.retryAfterSecs ? { retryAfterSecs: e.retryAfterSecs } : {}) } : { code: 'Failed', message: String(e?.message ?? e).slice(0, 200) });
/** Failures that end a tick at once: asking the next tool would fail the same way. */
const STOPS = new Set(['QuotaExceeded', 'NotAllowed', 'Network', 'Timeout', 'BadUrl']);

/**
 * One tick. `client`: createMcpClient(...). `caps`: strategy.capabilities(tools). → the tick's report (plain JSON).
 * Never throws for a failed read: the report says what was missing (`ok: false` when nothing could be read).
 */
export async function tick({ client, caps, opts, first = true }) {
  const mode = { asked: opts.mode, ran: opts.mode };
  const report = { ok: true, mode };
  const read = async (tool, args, o) => { try { return await client.callTool(tool, args, o); } catch (e) { return { ok: false, error: failure(e) }; } };

  // ---- 1. read
  const reads = {};
  let stopped = null;
  for (const step of readPlan(caps, { first })) {
    reads[step.key] = stopped ? { ok: false, error: { code: 'Skipped', message: `not asked after ${stopped}` } } : await read(step.tool, step.args);
    if (!reads[step.key].ok && STOPS.has(reads[step.key].error?.code)) stopped ??= reads[step.key].error.code;
  }
  // ---- 2. picture
  const view = overview(reads);
  Object.assign(report, { world: view.world, ranking: view.ranking, wars: view.wars, alliances: view.alliances, sieges: view.sieges, keeps: view.keeps, missing: view.missing });
  const failed = Object.values(reads);
  if (!failed.length || failed.every(r => !r.ok)) {
    report.ok = false;
    report.error = failed.find(r => !r.ok)?.error ?? { code: 'NoReadTools', message: 'the server lists none of the read tools this bot knows' };
    return report;
  }
  if (opts.mode === 'observe') return report;

  // ---- 3. play tools: which kind does the server offer?
  if (opts.mode === 'play' && caps.play !== 'loop') {
    mode.ran = 'advisor';
    mode.why = caps.play === 'forward'
      ? 'this server only forwards orders already made by a player\'s own key; this kit holds no key, so it advises instead (to play: play.mjs, see the README: "Playing")'
      : 'this server is read-only (it lists no play tools), so the bot advises instead';
  }
  // ---- 4. advice (a closer look at the hottest tiles first)
  const inspections = [];
  for (const t of stopped ? [] : inspectTargets(view, caps, { max: 3, nation: opts.nation })) inspections.push({ ...t, ...(await read(t.tool, t.args)) });
  report.advice = advise(view, { nation: opts.nation, inspections });
  if (mode.ran !== 'play') return report;

  // ---- 5. play: status → options → choose → (dry-run: stop here) → act
  const play = report.play = { dryRun: opts.dryRun, sent: false };
  const status = await read('play_status', {});
  if (status.ok) {
    const you = status.value?.you ?? {};
    play.you = { nation: Number.isInteger(you.nation) ? you.nation : null, entered: you.entered === true, village: !!you.village };
    // (advise the nation this player belongs to, unless --nation said otherwise)
    if (opts.nation === null && play.you.nation !== null) report.advice = advise(view, { nation: play.you.nation, inspections });
  }
  const options = await read('play_options', {});
  if (!options.ok) { play.error = options.error; return report; }
  play.offered = (Array.isArray(options.value?.options) ? options.value.options : []).slice(0, 50).map(o => ({ id: String(o?.id ?? '').slice(0, 64), kind: String(o?.kind ?? '').slice(0, 24), held: !!o?.held }));
  const picked = choose(options.value, report.advice);
  Object.assign(play, { choice: picked.choice, why: picked.why, ...(picked.againSecs ? { againSecs: picked.againSecs } : {}) });
  if (picked.choice === null) return report;
  if (opts.dryRun) { play.wouldAsk = { tool: 'play_act', arguments: { choice: picked.choice } }; return report; }
  // (an order: never repeated by the client after it may have reached the server)
  const acted = await read('play_act', { choice: picked.choice }, { idempotent: false });
  if (!acted.ok) { play.error = acted.error; return report; }
  const v = acted.value ?? {};
  // (`null`: no answer came back, so it may have been sent)
  Object.assign(play, { sent: v.sent === null ? null : v.sent === true, ...(v.dryRun === true ? { rehearsed: true } : {}), did: String(v.did ?? '').slice(0, 24), outcome: v.outcome === undefined ? null : String(v.outcome).slice(0, 40), ...(v.why ? { result: String(v.why).slice(0, 200) } : {}), ...(againIn(v) === null ? {} : { againSecs: againIn(v) }) });
  return report;
}

const N = n => (n === null || n === undefined ? 'nobody' : `Nation ${n}`);
/** The report as text lines (numbers and fixed words only: nothing a player wrote is printed as-is). */
export function render(r) {
  const L = [];
  const w = r.world ?? {};
  L.push(`world ${w.id ?? '?'} (${w.cluster ?? '?'}) — turn ${w.turn ?? '?'} — mode ${r.mode.ran}${r.mode.asked !== r.mode.ran ? ` (asked: ${r.mode.asked})` : ''}`);
  if (r.mode.why) L.push(`  note: ${r.mode.why}`);
  if (!r.ok) { L.push(`  could not read the world: ${r.error.code} — ${r.error.message}`); return L; }
  for (const m of r.missing ?? []) L.push(`  missing: ${m.read} (${m.code})`);
  if (r.ranking.length) {
    L.push('  standings:');
    for (const x of r.ranking) L.push(`    ${x.rank}. ${N(x.nation)}  index ${Math.round(x.index)}  provinces ${x.provinces}  villages ${x.holdings}  members ${x.members}`);
  }
  L.push(`  wars: ${r.wars.length ? r.wars.map(x => `${x.a}–${x.b}`).join(' ') : 'none'}${r.alliances.length ? `   allies: ${r.alliances.map(x => `${x.a}–${x.b}`).join(' ')}` : ''}`);
  L.push(`  sieges: ${r.sieges.length}   contested keeps: ${r.keeps.length}`);
  const a = r.advice;
  if (a) {
    for (const h of a.hotspots.slice(0, 5)) L.push(`  hot: ${h.kind} at ${h.p},${h.q}${h.site !== undefined ? ` site ${h.site}` : ''} — ${N(h.attacker)} on ${N(h.defender)}, ${h.pct} %`);
    for (const i of a.inspections) L.push(`  looked: ${i.tool} ${JSON.stringify(i.args)} → ${i.found ? JSON.stringify(i.found) : i.code}`);
    if (a.priorities) { L.push(`  priorities for ${N(a.nation)}:`); for (const p of a.priorities) L.push(`    ${p.rank}. ${p.action} → ${p.target}: ${p.why}`); }
    for (const p of a.perNation ?? []) L.push(`  ${N(p.nation)}: ${p.top.action} → ${p.top.target}`);
  }
  const p = r.play;
  if (p) {
    if (p.error) L.push(`  play: ${p.error.code} — ${p.error.message}`);
    else if (p.choice === null) L.push(`  play: nothing asked — ${p.why}`);
    else if (p.dryRun) L.push(`  play (dry run): would ask for ${p.choice} — ${p.why}`);
    else if (p.rehearsed && !p.sent) L.push(`  play: asked for ${p.choice} — checked, not sent: the server is in dry-run mode`);
    // (a refusal's code — the leading word of the bridge's answer, e.g. SessionCap — is shown; its free text is not)
    else L.push(`  play: asked for ${p.choice} — ${p.sent === null ? 'no answer: it may have been sent, and is not asked for again' : p.sent ? 'sent' : 'not sent'}${p.outcome ? ` (${p.outcome})` : ''}${p.sent === false && /^[A-Za-z][A-Za-z0-9]{1,39}:/.test(p.result ?? '') ? ` — ${p.result.slice(0, p.result.indexOf(':'))}` : ''}`);
  }
  return L;
}

/** The CLI. → the exit code (0 ok, 1 the world could not be read, 2 usage). Everything it touches can be injected. */
export async function main(argv, { out = s => process.stdout.write(`${s}\n`), err = s => process.stderr.write(`${s}\n`), env = process.env,
  fetch: f, sleep = (ms, signal) => new Promise(r => { const t = setTimeout(r, ms); signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); }), signal = null } = {}) {
  const parsed = parseArgs(argv);
  if (parsed.help) { out(HELP); return 0; }
  if (parsed.error) { err(`${parsed.error}\n\n${HELP}`); return 2; }
  const opts = parsed.opts;
  let client, caps;
  try {
    client = createMcpClient({ url: opts.url, token: env[KEY_ENV] || null, timeoutMs: opts.timeoutMs, ...(f ? { fetch: f } : {}) });
    const server = await client.initialize();
    caps = capabilities(await client.listTools());
    if (!opts.json) out(`server: ${String(server.serverInfo?.name ?? '?').slice(0, 60)} (MCP ${server.protocolVersion}) — ${caps.reads.length} read tools, play tools: ${caps.play === 'loop' ? 'yes' : caps.play === 'forward' ? 'forward only' : 'none'}`);
  } catch (e) {
    const x = failure(e);
    err(`could not open the MCP session at ${client?.endpoint ?? 'the given address'}: ${x.code} — ${x.message}`);
    return e instanceof McpError && e.code === 'BadUrl' ? 2 : 1;
  }
  let last = null, soon = 0;
  for (let n = 0; !signal?.aborted; n++) {
    last = await tick({ client, caps, opts, first: n === 0 });
    if (opts.json) out(JSON.stringify({ at: new Date().toISOString(), tick: n + 1, ...last }));
    else for (const line of render(last)) out(line);
    if (opts.once || (opts.maxTicks !== null && n + 1 >= opts.maxTicks)) break;
    if (!last.ok && (last.error?.code === 'QuotaExceeded' || last.error?.code === 'NotAllowed')) { err(`stopping: ${last.error.code} — ${last.error.message}`); break; }
    // (stopped during the tick: an abort that has already happened would not end the wait)
    if (signal?.aborted) break;
    // (something comes within this turn, the first village after an entry or an army that can leave: the next look comes sooner, and the turns after it are looked at from there on.
    //  Of several such looks in a row each one waits twice as long as the one before, so that a server that says "soon" all day is not asked all day)
    const again = last.play?.againSecs ?? null;
    soon = again === null ? 0 : soon + 1;
    await sleep(Math.min(opts.intervalMs, again === null ? Infinity : Math.max(again, 15 * 2 ** soon) * 1000), signal);
  }
  return last?.ok ? 0 : 1;
}

const direct = (() => { try { return realpathSync(process.argv[1] ?? '') === fileURLToPath(import.meta.url); } catch { return false; } })();
if (direct) {
  const stop = new AbortController();
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => stop.abort());
  process.exitCode = await main(process.argv.slice(2), { signal: stop.signal });
}
