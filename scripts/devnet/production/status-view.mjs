#!/usr/bin/env node
// status-view: ONE status for the devnet stack, merged from the files the existing monitors already write
// (v1-ops-prep, pillar 6 item 5; runbook docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md §9). TEMPLATE-grade and
// read-only: it reads files and prints JSON. It starts, stops and signals nothing, reads no key, calls no RPC and
// sends nothing anywhere (an alert hook is the operator's own command, run by systemd, see wylls-alert@.service).
//
//   node scripts/devnet/production/status-view.mjs
//        [--health FILE]       output of `node scripts/devnet/health.mjs --json` (one JSON object; the LAST line of the
//                              file is read, so a health loop may append)
//        [--supervisor FILE]   the AI supervisor's <stateRoot>/supervisor-health.json (#807, wylls-ai-supervisor-health-v1)
//        [--units FILE]        output of `systemctl show --property=Id,LoadState,ActiveState,SubState,Result,NRestarts,UnitFileState wylls-*.service`
//        [--state FILE]        remembers the previous overall level so `changed` is true only on a change
//        [--max-age-s N]       a source older than N s is FAIL (default 1200: two missed 10-min health-loop runs)
//        [--now-ms N]          (tests) the clock
//   exit 0 = OK, 1 = WARN, 2 = FAIL (as health.mjs). A missing source given on the command line is FAIL; a source not
//   given is simply not part of the view.
//
// Output: { schema: "wylls-ops-status-v1", at, overall, changed, previous, sources: {name: {level, at, detail}},
//           alerts: [{level, source, key, detail}] }
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const STATUS_SCHEMA = 'wylls-ops-status-v1';
export const SUPERVISOR_SCHEMA = 'wylls-ai-supervisor-health-v1';
const RANK = { OK: 0, WARN: 1, FAIL: 2 };
const worst = (levels) => levels.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'OK');

/** health.mjs's `at` ("2026-11-24 19:41:00 JST") → unix ms, or NaN. */
export function healthAtMs(at) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) JST$/.exec(String(at ?? ''));
  return m ? Date.parse(`${m[1]}T${m[2]}+09:00`) : NaN;
}

const stale = (atMs, nowMs, maxAgeS) => !Number.isFinite(atMs) || nowMs - atMs > maxAgeS * 1000;

/** health.mjs --json object → { level, at, detail, alerts }. */
export function fromHealth(h, { nowMs, maxAgeS }) {
  const alerts = [];
  if (!h || typeof h !== 'object' || !Array.isArray(h.checks)) {
    return { level: 'FAIL', at: null, detail: 'not a health.mjs --json object', alerts: [{ level: 'FAIL', source: 'health', key: 'health.format', detail: 'unreadable' }] };
  }
  const atMs = healthAtMs(h.at);
  for (const c of h.checks) if (c && (c.level === 'WARN' || c.level === 'FAIL')) alerts.push({ level: c.level, source: 'health', key: String(c.key), detail: String(c.detail ?? '') });
  if (stale(atMs, nowMs, maxAgeS)) alerts.push({ level: 'FAIL', source: 'health', key: 'health.stale', detail: `newest health run ${h.at ?? '?'} is older than ${maxAgeS} s (is health-loop running?)` });
  const level = worst([h.overall?.level ?? 'FAIL', ...alerts.map((a) => a.level)]);
  const n = h.overall?.n ?? {};
  return { level, at: Number.isFinite(atMs) ? new Date(atMs).toISOString() : null, detail: `ok ${n.OK ?? '?'} warn ${n.WARN ?? '?'} fail ${n.FAIL ?? '?'}`, alerts };
}

/** supervisor-health.json (#807) → { level, at, detail, alerts }. */
export function fromSupervisor(s, { nowMs, maxAgeS }) {
  const alerts = [];
  const add = (level, key, detail) => alerts.push({ level, source: 'ai-supervisor', key, detail });
  if (!s || s.schema !== SUPERVISOR_SCHEMA || typeof s.fleet !== 'object' || !Array.isArray(s.residents)) {
    add('FAIL', 'supervisor.format', `not a ${SUPERVISOR_SCHEMA} file`);
    return { level: 'FAIL', at: null, detail: 'unreadable', alerts };
  }
  const atMs = Date.parse(s.updatedAt);
  const f = s.fleet;
  if (stale(atMs, nowMs, maxAgeS)) add('FAIL', 'supervisor.stale', `updatedAt ${s.updatedAt ?? '?'} is older than ${maxAgeS} s (the supervisor writes it every tick)`);
  const gone = s.residents.filter((r) => r.state === 'halted_fatal').map((r) => `${r.id}: ${r.lastReason ?? '?'}`).join(', ');
  if ((f.haltedFatal ?? 0) > 0) add('FAIL', 'supervisor.halted', `${f.haltedFatal} resident(s) gave up and need a person${gone && ` (${gone})`}`);
  if (f.fleetCapHit) add('WARN', 'supervisor.fleetCap', `fleet spend cap hit (${f.fleetCapHit}); residents resume at ${s.operatorDayEndsAt ?? 'the next operator day'}`);
  if ((f.backingOff ?? 0) > 0) add('WARN', 'supervisor.backoff', `${f.backingOff} resident(s) backing off after exits`);
  for (const r of s.residents) {
    if ((r.consecutiveFailures ?? 0) >= 3) add('WARN', `resident.${r.id}`, `${r.consecutiveFailures} failures in a row (last exit ${r.lastExitCode ?? '?'}: ${r.lastReason ?? '?'})`);
  }
  const sol = Number(f.totalSolToday);
  const cap = Number(f.maxTotalSolDay);
  if (Number.isFinite(sol) && Number.isFinite(cap) && cap > 0 && sol >= 0.8 * cap && !f.fleetCapHit) add('WARN', 'supervisor.spend', `devnet spend ${sol} SOL is ≥ 80 % of the day's ${cap} SOL cap`);
  const level = worst(alerts.map((a) => a.level));
  return { level, at: Number.isFinite(atMs) ? new Date(atMs).toISOString() : null, detail: `running ${f.running ?? '?'}/${f.totalResidents ?? '?'}, paused ${f.pausedCap ?? 0}, halted ${f.haltedFatal ?? 0}${f.haltedOperator > 0 ? `, stopped by a person ${f.haltedOperator}` : ''}, ${f.totalSendsToday ?? '?'} sends today`, alerts };
}

/** `systemctl show --property=Id,ActiveState,SubState,Result,NRestarts …` text → [{Id, ActiveState, …}]. */
export function parseSystemctlShow(text) {
  return String(text).split(/\n\s*\n/).map((block) => Object.fromEntries(block.split('\n').map((l) => /^([A-Za-z]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]))).filter((u) => u.Id);
}

/** A person took this unit out of use (`systemctl disable --now`): it does not run, it did not fail, and no restart brings it back. */
export const switchedOff = (u) => u.UnitFileState === 'disabled' && u.ActiveState === 'inactive' && u.Result === 'success';
/** systemd unit states → { level, detail, alerts }. A .timer-driven oneshot is fine inactive with Result=success. A unit that is not
 *  installed, or that a person switched off, is named, not judged: the list holds the judge of both worlds, a server has one
 *  (world-watch.mjs, whose report is --health, knows which it needs). */
export function fromUnits(all) {
  const alerts = [], units = all.filter((u) => u.LoadState !== 'not-found' && !switchedOff(u)), named = (what, is) => { const ids = all.filter(is).map((u) => u.Id); return ids.length ? `; ${what}: ${ids.join(', ')}` : ''; };
  if (!units.length) alerts.push({ level: 'FAIL', source: 'systemd', key: 'units', detail: 'none of the units is installed and in use here' });
  for (const u of units) {
    const add = (level, detail) => alerts.push({ level, source: 'systemd', key: u.Id, detail });
    const oneshotOk = u.ActiveState === 'inactive' && u.Result === 'success' && /^wylls-(status|alert@)/.test(u.Id);
    if (u.Result === 'start-limit-hit') add('FAIL', 'start limit hit: crash loop stopped, needs a person');
    else if (u.ActiveState === 'failed') add('FAIL', `failed (${u.Result ?? '?'})`);
    else if (u.ActiveState !== 'active' && !oneshotOk) add('FAIL', `${u.ActiveState}/${u.SubState ?? '?'}`);
    else if (Number(u.NRestarts) > 0) add('WARN', `${u.NRestarts} restart(s) since the unit was started`);
  }
  const level = worst(alerts.map((a) => a.level));
  return { level, at: null, detail: `${units.length} unit(s), ${alerts.length} not OK${named('not installed', (u) => u.LoadState === 'not-found')}${named('switched off', switchedOff)}`, alerts };
}

/** Merge the sources. `prev` = the previous overall level (or null). */
export function merge(sources, { nowMs, prev = null }) {
  const alerts = Object.values(sources).flatMap((s) => s.alerts);
  const overall = worst(Object.values(sources).map((s) => s.level));
  const view = Object.fromEntries(Object.entries(sources).map(([k, s]) => [k, { level: s.level, at: s.at, detail: s.detail }]));
  return { schema: STATUS_SCHEMA, at: new Date(nowMs).toISOString(), overall, changed: prev !== overall, previous: prev, sources: view, alerts };
}

const lastJsonLine = (text) => JSON.parse(String(text).trim().split('\n').filter(Boolean).pop() ?? 'null');

export function parseArgs(argv) {
  const o = { health: null, supervisor: null, units: null, state: null, maxAgeS: 1200, nowMs: Date.now() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => { const x = argv[++i]; if (x === undefined) throw new Error(`${a} needs a value`); return x; };
    if (a === '--health') o.health = v();
    else if (a === '--supervisor') o.supervisor = v();
    else if (a === '--units') o.units = v();
    else if (a === '--state') o.state = v();
    else if (a === '--max-age-s') o.maxAgeS = Number(v());
    else if (a === '--now-ms') o.nowMs = Number(v());
    else throw new Error(`unknown argument ${a}`);
  }
  if (!(o.maxAgeS > 0)) throw new Error('--max-age-s must be > 0');
  if (!o.health && !o.supervisor && !o.units) throw new Error('give at least one of --health, --supervisor, --units');
  return o;
}

export function run(o, read = (f) => fs.readFileSync(f, 'utf8')) {
  const sources = {};
  const ctx = { nowMs: o.nowMs, maxAgeS: o.maxAgeS };
  const load = (name, file, fn) => {
    let text;
    try { text = read(file); } catch (e) {
      sources[name] = { level: 'FAIL', at: null, detail: `cannot read ${file}`, alerts: [{ level: 'FAIL', source: name, key: `${name}.missing`, detail: e.code ?? e.message }] };
      return;
    }
    try { sources[name] = fn(text); } catch (e) {
      sources[name] = { level: 'FAIL', at: null, detail: `bad ${file}`, alerts: [{ level: 'FAIL', source: name, key: `${name}.format`, detail: e.message }] };
    }
  };
  if (o.health) load('health', o.health, (t) => fromHealth(lastJsonLine(t), ctx));
  if (o.supervisor) load('ai-supervisor', o.supervisor, (t) => fromSupervisor(JSON.parse(t), ctx));
  if (o.units) load('systemd', o.units, (t) => fromUnits(parseSystemctlShow(t)));
  let prev = null;
  if (o.state) { try { prev = JSON.parse(read(o.state)).overall ?? null; } catch { prev = null; } }
  return merge(sources, { nowMs: o.nowMs, prev });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`status-view: ${e.message}`); process.exit(2); }
  const r = run(o);
  if (o.state) {
    const tmp = `${o.state}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify({ overall: r.overall, at: r.at }) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, o.state);
  }
  console.log(JSON.stringify(r));
  process.exit(RANK[r.overall]);
}
