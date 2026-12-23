#!/usr/bin/env node
// health: a READ-ONLY health check of the live devnet stack on the operator's Mac
// (reports/devnet-deploy-2.md: season driver, gateway, herald, keeper A, Cloudflare
// quick tunnel, join check). Prints one line per check:
//
//   2026-11-24 19:41:00 JST OK   herald.lag        herald live slot 525…  rpc 525…  lag 3 slots
//
// and a last line `overall OK|WARN|FAIL (ok N warn N fail N)`. Exit 0 = all OK,
// 1 = at least one WARN, 2 = at least one FAIL.
//
// What it does NOT do, ever: stop, signal or start a process; write any file of
// the stack; read a key, keeper.seed or keeper.token; send a transaction. Keeper
// A's /v1/status needs the bearer token, so keeper A is checked by "the port
// answers 401 without a token" plus its log, and by `keeper.landed`: its journal
// read with `sqlite3 -readonly` (newest landed write vs the RPC slot, or the herald
// live slot without RPC; WARN > 7,500 slots ≈ 30 min, FAIL > 22,500 ≈ 90 min at devnet's ≈ 0.24 s/slot;
// keeper-stall-investigate, 11-26 21:04 → 11-27 nothing landed), and by `keeper.resolve`: the provinces'
// resolved_next must keep advancing (keeper-skip-fix, D-keeper-w3-2). Devnet RPC (owner approval B5): only
// getGenesisHash / getSlot / getBalance / getAccountInfo / getProgramAccounts (Province resolved_next, a 4-byte
// slice, once per run), only to
// https://api.devnet.solana.com (never mainnet), one call per --rpc-gap-ms
// (default 1100), the genesis hash checked before any other call.
//
// usage: node scripts/devnet/health.mjs [--no-rpc] [--no-public] [--json]
//          [--state FILE] [--report FILE] [--log-lines N] [--run-dir DIR] [--logs DIR]
//          [--restart-warn-min N]
//          [--rpc-gap-ms N (>= 1000, default 1100)] [--timeline] [--no-world-yet]
//          [--slot-s S (seconds a slot, for herald.lag's ≈ seconds; default 0.4)] [--goals-dir DIR]
//          [--profile FILE] [--season ADDRESS] [--create-at UNIX]
//          [--host mac|linux] [--units FILE] [--public-host HOST] [--keeper-journal FILE]
//          [--rpc-url-env NAME [--rpc-header-file FILE] [--rpc-fallback-public]]
//   --rpc-url-env NAME  (v1-ops-gaps-2 G-6, owner Q-OPS-3 (a); runbook §13) read the DEDICATED primary devnet RPC
//                  instead of the public endpoint: its URL is taken from the environment variable NAME (e.g.
//                  WYLLS_RPC_PRIMARY from /etc/wylls/credentials/rpc.env), never from the command line, and never
//                  printed (lines say "dedicated RPC from NAME"). The same read-only methods, pacing and genesis check
//                  first; the URL must be https, without user:pass, its host never naming mainnet or testnet; a
//                  missing / bad value is a config error (exit 2), never a silent fall back to the public endpoint.
//                  A redirect from the dedicated RPC is not followed (a failed call, v1-ops-gaps-3). With --no-rpc only
//                  the NAME's spelling is checked (nothing is read, so the variable's value is not looked at).
//                  Absent (the default): https://api.devnet.solana.com exactly as before.
//   --rpc-header-file FILE  (with --rpc-url-env only) one `Name: value` line sent with every call to the dedicated RPC
//                  (a header-auth provider, as the herald's / keeper's --rpc-header-file); never printed.
//   --rpc-fallback-public  (p1-vps-migration-blockers; with --rpc-url-env only) when a read of the dedicated primary
//                  fails in transport (unreachable, timeout, a non-2xx answer such as 429 / 5xx, a redirect, not JSON;
//                  never on a JSON-RPC error, which is an answer, and never after a wrong genesis hash), the rest of
//                  this run reads the public endpoint https://api.devnet.solana.com instead: its genesis hash is
//                  checked first, the primary's header is not sent to it, and the run says so in one WARN line
//                  (`rpc.failover`, naming the variable and the kind of failure, never the URL). The fallback is that
//                  one fixed devnet URL (owner approval B5), so it can never be another cluster. The next run asks the
//                  primary again (one failed read per timer run is the whole cost of a dead primary). Absent: a failed
//                  primary is the `rpc` WARN and nothing else is read, as before.
//   --host linux   (v1-ops-gaps G-5; runbook §9) the systemd VPS: the default `mac` is unchanged. In linux mode the
//                  processes are the wylls-*.service units (LINUX_UNITS: `systemctl show`, or --units FILE with its
//                  output), not `ps` patterns; no caffeinate; the world counts as set up (no season-driver / join-check
//                  logs: those are the Mac's setup steps); the public host is --public-host (a named tunnel has no
//                  log line to compare with); disk is `df -Pk /`; logs are journald (one `log.journald` line);
//                  keeper.landed reads --keeper-journal only (the keeper's state dir is 0700, not readable by the
//                  status user: without the flag the line says "not checked"); the world-goals dir defaults to
//                  /var/lib/wylls/world-goals; --run-dir / --logs are read only when given. RPC is as on the Mac.
//   --profile FILE the devnet profile naming the world to check (default: devnet-new-world-profile.json beside this
//                  file = the live world 3). Read from it: programId, operator.seasonId / seasonAddress (the Season PDA)
//                  and the service ports (services.herald.listen, services.relay.port / publicPort,
//                  services.keeperA.api). Nothing about the world is pinned in this file (scripts-ops-fix: it used to
//                  pin season 2 and its CreateSeason time long after season 2 was aborted). A missing or bad profile
//                  is an error (exit 2), never a silent fallback.
//   --season ADDRESS  check this Season account instead of the profile's operator.seasonAddress
//   --create-at UNIX  the CreateSeason time to quote before the chain was read (default: t_create_min as read from
//                  the chain, remembered in --state; the chain's value always wins once read)
//   --goals-dir DIR  the world-goals judge's state dir when the judge is not running (default: the running judge's
//                  --dir, else the highest <run-dir>/world-goals-<n>)
//   --state FILE   remember the first time each milestone was seen (CreateSeason,
//                  Seeded, Running, keeper start, WideSetRules, join check) across runs
//                  and each process's PID, so a restart is seen as "the PID of the
//                  previous run is gone"
//   --restart-warn-min N  how long a restart stays a WARN, in minutes [30]
//   --report FILE  keep an `ALERT …` line at the top of FILE while/after a check fails
//   --timeline     print the milestone timeline from --state and exit
//   --no-world-yet world creation is postponed on purpose (see below)
//
// "World creation postponed / no world yet" (owner decision 2026-11-24 12:07: the
// scheduled CreateSeason is not sent; the driver was stopped by hand). The mode is on
// with --no-world-yet, or while one of these marker files exists (read-only; the first
// line is shown as the reason; delete the file to return to the default checks):
//   <run-dir>/world-postponed     or     <logs>/devnet-create-postponed
// In this mode, and only in it:
//   - one extra line `world.creation` says so (OK);
//   - season driver not running = OK. Driver RUNNING = FAIL (it would send
//     CreateSeason); gateway starter / join check may be running or not (both only wait);
//   - gateway, keeper A: not expected (as before a world exists);
//   - season.phase: an Announced world past its CreateSeason time is OK and says
//     "creation postponed", with the two on-chain deadlines: AbortSeason returns the
//     creation bond only before the genesis round time (t_create_min + ≈11 min), and
//     CreateSeason can land until t_create_min + 7 days (after that: WARN, a new
//     AnnounceSeason is needed). Aborted is OK ("no world yet");
//   - the authority's balance is judged by its plain thresholds (CreateSeason's need
//     is only quoted);
//   - --state keeps `postponed: {since, src, reason}` and --timeline prints
//     "world creation POSTPONED" instead of the scheduled time.
// If the chain or the driver log shows the world was created after all, the marker is
// stale: `world.creation` is a WARN and every check runs as by default.
// Herald, tunnel, caffeinate, the public page, balances, disk and logs are checked as
// always. Without the flag and the marker nothing changes.
//
// World-goals judge (PTWG-6), only once <run-dir>/run-world-goals.sh exists (before that: OK "not installed"):
// proc.world-goals-supervisor / proc.world-goals wanted; goals.judge = the newest read in <dir>/archive.jsonl
// (its mtime) WARN > 15 min, FAIL > 30 min (3 / 6 reads at the judge's 5-min --every-ms); goals.gateway = the
// gateway's /f/goals/state serves answer.json's read (WARN otherwise; 404 = no --world-goals-file); log.world-goals.
//
// Processes are matched by command pattern only; no PID is written in this file.
// A wanted process that is not running is a FAIL. "restarted" is a WARN only:
//   with --state    on the run that finds a different PID than the previous run did,
//                   and after that until the new process is N minutes old; then OK
//                   with its current PID and uptime. A process the state file has
//                   not seen before is OK (a first start is not a restart).
//   without --state while the process is younger than N minutes (there is no previous
//                   run to compare with, so a first start shows the same WARN).
// Optional overrides, read-only, in <run-dir>/health-procs.json (absent = none):
//   { "restartWarnMin": 30,
//     "procs": { "proc.herald": { "pid": 12345 },
//                "proc.keeper": { "pidfile": "keeper-a/keeper.pid" } } }
// A key with an expected PID (given, or read from the pidfile, path relative to
// --run-dir) is OK only with that PID at any age and a WARN with any other; a
// bad file or entry is one `proc.overrides` WARN line and is otherwise ignored.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const DEVNET_RPC = 'https://api.devnet.solana.com';
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
export const RPC_METHODS = Object.freeze(['getGenesisHash', 'getSlot', 'getBalance', 'getAccountInfo', 'getProgramAccounts']);
/** Hosts a dedicated RPC URL may never name (as the gateway's devnet play rule): devnet only. */
const REFUSED_RPC_HOSTS = ['mainnet', 'testnet'];
const configError = (msg) => Object.assign(new Error(msg), { code: 'HEALTH_CONFIG' });
/** A failed call that never got a JSON-RPC answer (the only kind --rpc-fallback-public moves on from). */
const transportError = (msg) => Object.assign(new Error(msg), { transport: true });

/**
 * (G-6) Problems with a dedicated RPC URL (empty when fine). Never quotes the URL (a provider key may be in its path
 * or query): only what is wrong with it.
 */
export function dedicatedRpcProblems(url) {
  let u;
  try { u = new URL(String(url)); } catch { return ['not a URL']; }
  const out = [];
  if (u.protocol !== 'https:') out.push('https only');
  if (u.username || u.password) out.push('no user:pass in the URL');
  const host = u.hostname.toLowerCase();
  for (const bad of REFUSED_RPC_HOSTS) if (host.includes(bad)) out.push(`its host names ${bad}; devnet only`);
  return out;
}

/** (G-6) One `Name: value` header line (a header-auth RPC provider); the value is never printed. */
export function parseRpcHeader(text) {
  const lines = String(text ?? '').replace(/\r?\n$/, '').split(/\r?\n/);
  if (lines.length !== 1) return { error: 'one `Name: value` line' };
  const m = /^([A-Za-z0-9-]+):[ \t]*(\S(?:.*\S)?)[ \t]*$/.exec(lines[0]);
  if (!m) return { error: 'one `Name: value` line' };
  if (['host', 'content-type', 'content-length', 'connection', 'transfer-encoding'].includes(m[1].toLowerCase())) return { error: `header ${m[1]} is not allowed` };
  return { name: m[1], value: m[2] };
}

/**
 * (G-6) The RPC health.mjs reads: null = the public endpoint (DEVNET_RPC, the default); with `--rpc-url-env NAME` the
 * dedicated primary `{url, label, headers}` from `env[NAME]` (+ `--rpc-header-file`). Throws a config error (exit 2)
 * that names the variable / file, never the URL or the header value.
 */
export function rpcEndpointOf(o, { env = process.env, readFile = (p) => fs.readFileSync(p, 'utf8') } = {}) {
  if (o.rpcUrlEnv == null) {
    if (o.rpcHeaderFile != null) throw configError('--rpc-header-file needs --rpc-url-env (the public endpoint takes no header)');
    if (o.rpcFallbackPublic) throw configError('--rpc-fallback-public needs --rpc-url-env (without it the public endpoint is already what is read)');
    return null;
  }
  const name = o.rpcUrlEnv;
  const url = env[name];
  if (url == null || url === '') throw configError(`--rpc-url-env ${name}: the variable is not set (or empty)`);
  const bad = dedicatedRpcProblems(url);
  if (bad.length) throw configError(`--rpc-url-env ${name}: ${bad.join('; ')}`);
  const headers = {};
  if (o.rpcHeaderFile != null) {
    let text;
    try { text = readFile(o.rpcHeaderFile); } catch { throw configError(`--rpc-header-file ${o.rpcHeaderFile}: cannot be read`); }
    const h = parseRpcHeader(text);
    if (h.error) throw configError(`--rpc-header-file ${o.rpcHeaderFile}: ${h.error}`);
    headers[h.name] = h.value;
  }
  return { url, label: `dedicated RPC from ${name}`, headers };
}

// The operator's wallets, public addresses only (reports/devnet-deploy-2.md). Thresholds in SOL: below warn = WARN,
// below fail = FAIL. The program, the season and the ports are the profile's (loadWorld).
export const DEPLOY = Object.freeze({
  wallets: [
    { name: 'deployer', address: 'DdnUv5yCGirFwtpWiN5PzYZfmEEFnasdxT6mfKRpFQuP', warn: 5, fail: 1 },
    { name: 'authority', address: '7sVNs9v5E3Euv5A2aeZEwmzABwc6zhDHskzqo8jz9CbA', warn: 0.02, fail: 0.005, preCreateNeed: 56.13 },
    { name: 'funder-1', address: 'DuEwqvmqj5wBxPcBbCDpfGWeHRvwzQCUCKoiG3NC8xhE', warn: 1, fail: 0.2 },
    { name: 'funder-2', address: '4c1L2BL9ht2s2rSPbPk98mkRDusCSMVSKr66QxaHDj73', warn: 1, fail: 0.2 },
    { name: 'funder-3', address: 'F9yDQanc9QeAEySSyj7Tfk6L13xJ8MSasbUynUpwCBz4', warn: 1, fail: 0.2 },
    { name: 'funder-4', address: '4sfN5RNbj49qhna6CHgeZjZ7M2EtCNdEtsiR7cPbES8N', warn: 1, fail: 0.2 },
  ],
});

/** The profile health.mjs reads without --profile: the live world (scripts/devnet/devnet-new-world-profile.json). */
export const DEFAULT_PROFILE = new URL('./devnet-new-world-profile.json', import.meta.url);
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const portOf = (v) => { const m = /:(\d+)$/.exec(String(v ?? '')); return m ? Number(m[1]) : null; };

/**
 * The world to check, from a devnet profile (parsed JSON) and the overrides → {program, seasonId, season, ports,
 * createAt, src}. Throws on anything missing or not devnet: a health check of the wrong world must not run quietly.
 */
export function worldFrom(profile, { season, createAt, src = 'profile' } = {}) {
  const bad = [];
  if (profile?.cluster !== 'devnet') bad.push(`cluster ${profile?.cluster} (devnet only)`);
  if (!B58.test(String(profile?.programId))) bad.push('programId is not an address');
  const id = profile?.operator?.seasonId;
  if (!Number.isInteger(id) || id < 1) bad.push('operator.seasonId missing');
  const addr = season ?? profile?.operator?.seasonAddress;
  if (!B58.test(String(addr))) bad.push(season ? `--season ${season} is not an address` : 'operator.seasonAddress missing (the Season PDA of operator.seasonId; or pass --season)');
  const s = profile?.services ?? {};
  const ports = { herald: portOf(s.herald?.listen), gateway: Number(s.relay?.port) || null, gatewayPublic: Number(s.relay?.publicPort) || null, keeper: portOf(s.keeperA?.api) };
  for (const [k, v] of Object.entries(ports)) if (!(Number.isInteger(v) && v > 0 && v < 65536)) bad.push(`services: no ${k} port`);
  // (test-gaps-23, verify-scriptsops F3: two services on one port would make one process answer for both checks)
  const pk = Object.keys(ports);
  for (const [i, k] of pk.entries()) { const j = pk.findIndex((o) => ports[o] === ports[k]); if (ports[k] && j < i) bad.push(`services: the ${k} port ${ports[k]} is also the ${pk[j]} port`); }
  if (createAt != null && !(Number.isInteger(createAt) && createAt > 0)) bad.push(`--create-at ${createAt} is not a unix time`);
  if (bad.length) throw Object.assign(new Error(`${src}: ${bad.join('; ')}`), { code: 'HEALTH_CONFIG' });
  return Object.freeze({ program: profile.programId, seasonId: id, season: addr, ports: Object.freeze(ports), createAt: createAt ?? null, src });
}

/** Read a profile file (default DEFAULT_PROFILE) and apply the overrides (worldFrom). */
export function loadWorld({ profile, season, createAt } = {}, readFile = (p) => fs.readFileSync(p, 'utf8')) {
  const file = profile ?? DEFAULT_PROFILE;
  const name = file instanceof URL ? file.pathname : file;
  let json;
  try { json = JSON.parse(readFile(file)); } catch (e) { throw Object.assign(new Error(`profile ${name}: ${e.message}`), { code: 'HEALTH_CONFIG' }); }
  return worldFrom(json, { season, createAt, src: `profile ${path.basename(name)}` });
}
let defaultWorldCache = null;
/** The default profile's world, read once (pure helpers below use its ports when no world is passed). */
export const defaultWorld = () => (defaultWorldCache ??= loadWorld());
const reEsc = (n) => String(n).replace(/[^0-9]/g, '');

export const STATUS_NAMES = ['Announced', 'Created', 'Seeded', 'Running', 'Ended', 'Closed', 'Aborted'];
const LAMPORTS = 1e9;

// ---------- pure helpers (tested) ----------

/** Season account bytes → {status, statusName, genesisTs, tCreateMin, endBell, bellSecs} (frontier-abi layout/world.rs). */
export function decodeSeason(buf, now = Math.floor(Date.now() / 1000)) {
  if (!buf || buf.length < 65) return null;
  const magic = buf.subarray(0, 8).toString('latin1');
  const stored = buf[64];
  // CloseSeason shrinks the account to a 128-byte tombstone (layout/world.rs TOMBSTONE_SIZE): status only
  if (buf.length < 376) return { magic, stored, status: stored, statusName: STATUS_NAMES[stored] ?? 'Unknown', bellSecs: null, genesisTs: null, endBell: null, tCreateMin: null, size: buf.length };
  const genesisTs = Number(buf.readBigInt64LE(144));
  // Seeded with now >= genesis_ts is Running (never stored)
  const status = stored === 2 && now >= genesisTs ? 3 : stored;
  return {
    magic, stored, status, statusName: STATUS_NAMES[status] ?? 'Unknown',
    bellSecs: buf.readUInt32LE(140), genesisTs, endBell: buf.readUInt32LE(164),
    tCreateMin: Number(buf.readBigInt64LE(368)), size: buf.length,
  };
}

/** Level from a value and {warn, fail} lower bounds. */
export function lowerBound(v, { warn, fail }) {
  if (v < fail) return 'FAIL';
  if (v < warn) return 'WARN';
  return 'OK';
}

/**
 * keeper.landed (keeper-stall-investigate): how long ago keeper A's newest write LANDED, from its journal (read-only).
 * `/v1/status` needs the token, and the keeper log has no per-tick lines, so neither showed that nothing had landed
 * for 14 h (11-26 21:04 → 11-27 11:04, FAIL 0 all the while). Slots, not minutes: devnet ran ≈ 0.24 s a slot then.
 * `j` = {maxLanded, maxSent, sent} (null fields when the journal has no such row).
 * `slots` = {rpc, herald}: the age is measured against the RPC slot (fix-health-landed: 11-27 15:47–16:40 the herald's
 * live slot froze, herald.lag FAILed, and keeper.landed still said "OK ≈30 min" because it aged against the frozen
 * herald slot). The herald-based age is reported next to it. Without an RPC slot (--no-rpc, RPC failed) it falls back to
 * the herald slot and says so. A bare number is taken as the herald slot (the #281 call shape).
 */
export const KEEPER_LANDED_SLOTS = Object.freeze({ warn: 7_500, fail: 22_500 });
export function keeperLandedCheck(j, slots) {
  const { rpc = null, herald = null } = typeof slots === 'number' ? { herald: slots } : (slots ?? {});
  const rpcOk = Number.isFinite(rpc);
  const heraldOk = Number.isFinite(herald);
  if (!j) return { level: 'WARN', detail: 'keeper journal not readable' };
  if (!rpcOk && !heraldOk) return { level: 'WARN', detail: `no rpc or herald live slot to compare; newest landed slot ${j.maxLanded ?? 'none'}` };
  const ref = rpcOk ? rpc : herald;
  const src = rpcOk ? 'rpc slot' : 'herald slot; rpc unavailable';
  const ago = (s, at = ref) => (s == null ? null : at - s);
  const landedAgo = ago(j.maxLanded);
  const sentAgo = ago(j.maxSent);
  const min = (n) => `≈${Math.round((n * 0.24) / 60)} min`;
  let level = 'OK';
  if (landedAgo == null || landedAgo > KEEPER_LANDED_SLOTS.fail) level = 'FAIL';
  else if (landedAgo > KEEPER_LANDED_SLOTS.warn) level = 'WARN';
  let landed = landedAgo == null ? `no landed write (${src})` : `newest landed write ${landedAgo} slots ago (${min(landedAgo)}, ${src})`;
  if (rpcOk && landedAgo != null) landed += heraldOk ? `, herald-based ${ago(j.maxLanded, herald)} slots` : ', no herald live slot';
  const sent = sentAgo == null ? 'no write sent' : `newest send ${sentAgo} slots ago (${min(sentAgo)})`;
  return { level, detail: `${landed}; ${sent}; ${j.sent ?? '?'} sends unresolved` };
}

/**
 * Reads {maxLanded, maxSent, sent} from the keeper journal with the sqlite3 CLI, read-only (null if unreadable).
 * A WAL reader never blocks the keeper's writes. While the keeper runs, its `-shm` exists and `mode=ro` reads in place.
 * When the keeper is stopped (a clean close removes `-wal` and `-shm`), macOS's /usr/bin/sqlite3 (3.54 "aapl") refuses
 * a read-only open of a WAL database ("unable to open database file", verify-pr281); with neither file present nothing
 * has the journal open and nothing is unflushed, so it is read again with `immutable=1` (no lock, no -shm).
 */
export function readKeeperJournal(file, run = (args) => execFileSync('sqlite3', args, { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'pipe'] })) {
  if (!fs.existsSync(file)) return null;
  const q = "SELECT (SELECT max(landed_slot) FROM attempts WHERE status = 'landed'), (SELECT max(sent_slot) FROM attempts), (SELECT count(*) FROM attempts WHERE status = 'sent');";
  const read = (uri) => {
    const [l, s, n] = run(['-readonly', '-separator', ' ', uri, q]).replace(/\r?\n$/, '').split(' ');
    const num = (x) => (x === '' || x == null ? null : Number(x));
    return { maxLanded: num(l), maxSent: num(s), sent: num(n) };
  };
  try { return read(`file:${file}?mode=ro`); } catch { /* below */ }
  try {
    if (fs.existsSync(`${file}-wal`) || fs.existsSync(`${file}-shm`)) return null;
    return read(`file:${file}?mode=ro&immutable=1`);
  } catch { return null; }
}

/**
 * keeper.resolve (keeper-skip-fix, D-keeper-w3-2): do the world's provinces get resolved? keeper.landed said OK for 9
 * days (11-28 → 12-07) while no World 3 province was resolved: any landed write (archive, payer care) counted. This reads
 * every Province's `resolved_next` (one getProgramAccounts, 4-byte slice) and compares the sum with the previous run's.
 * `rns` = resolved_next of each province, `chainBell` = the bell now, `prev` = the previous run's record
 * {sum, advancedAt} (unix s), `now` unix s. → {level, detail, rec}. Not advancing for `stallMin.warn`/`fail` minutes
 * while some province is more than `KEEPER_RESOLVE.caughtUpBells` behind is WARN/FAIL; so is a province more than
 * `behindBells` behind whatever the trend. Nothing to resolve (all within `caughtUpBells`) is OK.
 */
export const KEEPER_RESOLVE = Object.freeze({ caughtUpBells: 6, behindBells: { warn: 24, fail: 144 }, stallMin: { warn: 20, fail: 60 } });
export function keeperResolveCheck(rns, chainBell, prev, now) {
  if (!Array.isArray(rns) || rns.length === 0) return { level: 'WARN', detail: 'no Province of this world found', rec: prev ?? null };
  if (!Number.isFinite(chainBell)) return { level: 'WARN', detail: `${rns.length} provinces; no chain bell to compare`, rec: prev ?? null };
  const sum = rns.reduce((a, b) => a + b, 0);
  const min = Math.min(...rns);
  const max = Math.max(...rns);
  const gap = chainBell - min;
  const known = prev && Number.isFinite(prev.sum) && Number.isFinite(prev.advancedAt);
  const advanced = known && sum > prev.sum;
  const advancedAt = !known || advanced ? now : prev.advancedAt;
  const rec = { sum, min, max, chainBell, advancedAt };
  const head = `${rns.length} provinces resolved_next ${min}..${max}, chain bell ${chainBell}, furthest behind ${gap} bells`;
  if (gap <= KEEPER_RESOLVE.caughtUpBells) return { level: 'OK', detail: `${head}; all caught up`, rec };
  const stalled = Math.round((now - advancedAt) / 60);
  const trend = !known ? 'no previous run to compare' : advanced ? `advanced ${sum - prev.sum} province-bells since the last run` : `NOT advanced for ${stalled} min`;
  let level = 'OK';
  if (known && !advanced && stalled >= KEEPER_RESOLVE.stallMin.fail) level = 'FAIL';
  else if (gap > KEEPER_RESOLVE.behindBells.fail) level = 'FAIL';
  else if ((known && !advanced && stalled >= KEEPER_RESOLVE.stallMin.warn) || gap > KEEPER_RESOLVE.behindBells.warn) level = 'WARN';
  return { level, detail: `${head}; ${trend}`, rec };
}

/** Province `resolved_next` values of season `seasonId` (one read-only getProgramAccounts; PSF1PROV magic, u32 at 72). */
export async function readResolvedNext(rpc, program, seasonId) {
  const id = Buffer.alloc(8);
  id.writeBigUInt64LE(BigInt(seasonId));
  const r = await rpc.call('getProgramAccounts', [program, {
    encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 72, length: 4 },
    filters: [{ memcmp: { offset: 0, bytes: Buffer.from('PSF1PROV').toString('base64'), encoding: 'base64' } },
      { memcmp: { offset: 8, bytes: id.toString('base64'), encoding: 'base64' } }],
  }]);
  return (r ?? []).map((a) => Buffer.from(a.account.data[0], 'base64').readUInt32LE(0));
}

/** A slot (or slot count) for a note: the number, or "?" when it is not a finite number (never "NaN"). */
export const slotText = (x) => (Number.isFinite(x) ? String(x) : '?');

/** Herald lag in slots → level (≈0.4 s a slot: 150 ≈ 1 min, 1500 ≈ 10 min). */
export function lagLevel(lag) {
  if (!Number.isFinite(lag)) return 'FAIL';
  if (lag > 1500) return 'FAIL';
  if (lag > 150) return 'WARN';
  return 'OK';
}

/** Seconds a slot for herald.lag's "≈ N s" (devnet measured 0.240 on 11-27; `--slot-s` gives a measured value). */
export const SLOT_S_DEFAULT = 0.4;

/**
 * herald-pull-chunk: herald.lag from /h/status. A herald that reports `ingest.backlog` (listed − archived) reads its
 * Clock on its own timer, so `live` stays current while it catches up: a backlog > 0 is "behind, progressing" (WARN)
 * when `ingest.lastArchivedSlot` advanced since the previous run (--state), "behind, not progressing" (FAIL) when it
 * did not, and WARN when there is no previous run to compare or lastArchivedSlot went below the previous run's (a new
 * or rebuilt archive). With a backlog the level is the WORSE of that progress rule and lagLevel(live-slot lag)
 * (Q-TG7-1 = b, r0ze 2026-11-29 15:03): the Clock is read on its own timer, so a live slot far behind during a
 * catch-up is a frozen Clock, not the catch-up, and it FAILs as it did before #288. A lag that is not a finite number
 * (no RPC slot: --no-rpc or the RPC read failed; or no live slot) leaves the progress rule alone, as before — runChecks
 * does not judge the live lag without an RPC slot either. No backlog (0, "unknown", or an older herald without
 * the field): the live-slot lag in slots decides, as before. → {level, note}
 * A slot that is not a finite number (missing, null, a string) prints "?" (fix-health-nan, D-test-gaps-7-1).
 */
const LEVEL_RANK = Object.freeze({ OK: 0, WARN: 1, FAIL: 2 });
function backlogProgress({ backlog, lastArchived, prevArchived }) {
  if (!Number.isFinite(prevArchived)) return { level: 'WARN', note: `behind: backlog ${backlog} txs, archived through slot ${slotText(lastArchived)} (no previous run to compare)` };
  // verify-pr288: a lastArchivedSlot below the last run's is a new or rebuilt archive catching up (a fresh --data
  // dir), not a stuck one: WARN once; the next run compares against this value, so a stuck rebuild still FAILs.
  if (Number.isFinite(lastArchived) && lastArchived < prevArchived) return { level: 'WARN', note: `behind: backlog ${backlog} txs, archived through slot ${lastArchived}, below the last run's ${prevArchived} (a new or rebuilt archive?)` };
  if (Number.isFinite(lastArchived) && lastArchived > prevArchived) return { level: 'WARN', note: `behind, progressing: backlog ${backlog} txs, archived through slot ${lastArchived} (+${lastArchived - prevArchived} slots since the last run)` };
  return { level: 'FAIL', note: `behind, NOT progressing: backlog ${backlog} txs, archived through slot ${slotText(lastArchived)} (same as the last run)` };
}
export function heraldLag({ lag, backlog, lastArchived, prevArchived }) {
  if (Number.isFinite(backlog) && backlog > 0) {
    const p = backlogProgress({ backlog, lastArchived, prevArchived });
    if (!Number.isFinite(lag)) return p;
    const live = lagLevel(lag);
    if (LEVEL_RANK[live] <= LEVEL_RANK[p.level]) return p;
    return { level: live, note: `${p.note}; but the live slot is ${lag} slots behind (${live} > ${lag > 1500 ? 1500 : 150}: the herald's Clock is not keeping up)` };
  }
  return { level: lagLevel(lag), note: null };
}

/**
 * PTWG-6: the world-goals judge (permutation-gateway/src/frontier/devnet-world-goals.mjs, supervised by
 * <run-dir>/run-world-goals.sh; reports/ptwg6-prep.md F-2). It reads the herald on loopback every `--every-ms`
 * (5 min in run-world-goals.sh and the judge's DEFAULT_EVERY_MS) and appends one line to `<dir>/archive.jsonl` per
 * read that WORKED (a failed read appends nothing; the supervisor restarts an exited judge after 30 s). `answer.json`
 * is rewritten on every start as well, so its mtime is no proof of a read: the archive's mtime is. When the judge
 * stops, the gateway keeps serving the last answer (HTTP 200) and the page cannot tell — hence this check.
 * WARN when the newest read is older than 3 intervals (15 min at 5 min), FAIL older than 6 (30 min): one missed read
 * (a herald restart, rehearsed: "fetch failed" then the next read works) leaves at most 2 intervals (10 min), and
 * the 10-minute health loop then sees it at most once WARN-free. The interval is the running judge's own
 * `--every-ms` when ps shows it, else 5 min.
 */
export const JUDGE_SCRIPT = 'run-world-goals.sh';
export const JUDGE_EVERY_MS_DEFAULT = 300_000;
export const JUDGE_STALE_READS = Object.freeze({ warn: 3, fail: 6 });
const JUDGE_RE = /^(?:\S*\/)?node(?:\s+-\S+)*\s+(?:\S*\/)?permutation-gateway\/src\/frontier\/devnet-world-goals\.mjs(?:\s|$)/;

/** The judge's `--dir` / `--every-ms` from its command line (null fields when absent). */
export function judgeArgs(cmd) {
  const dir = /\s--dir\s+(\S+)/.exec(cmd ?? '')?.[1] ?? null;
  const ev = Number(/\s--every-ms\s+(\d+)/.exec(cmd ?? '')?.[1]);
  return { dir: dir && path.isAbsolute(dir) ? dir : null, everyMs: Number.isSafeInteger(ev) && ev >= 10_000 ? ev : null };
}

/**
 * goals.judge → {level, detail}. `installed`: <run-dir>/run-world-goals.sh exists (runbook step 1; rollback 1 moves
 * it aside). `dir`: the judge's state dir or null; `archiveMtime`: archive.jsonl's mtime in unix seconds or null;
 * `answer`: answer.json parsed (or null); `everyMs`: the judge's interval.
 */
export function judgeCheck({ installed, dir, archiveMtime, answer, now, everyMs = JUDGE_EVERY_MS_DEFAULT, archive = 'archive.jsonl' }) {
  if (!installed) return { level: 'OK', detail: `not installed (no <run-dir>/${JUDGE_SCRIPT})` };
  if (!dir) return { level: 'FAIL', detail: `${JUDGE_SCRIPT} is installed but no world-goals-<n> state dir was found (judge --dir, --goals-dir, <run-dir>/world-goals-*)` };
  const iv = everyMs / 60_000;
  const lim = `WARN > ${JUDGE_STALE_READS.warn * iv} min, FAIL > ${JUDGE_STALE_READS.fail * iv} min at one read every ${iv} min`;
  if (!Number.isFinite(archiveMtime)) return { level: 'FAIL', detail: `${dir}: no ${archive} (the judge has never read the herald) (${lim})` };
  const ageS = now - archiveMtime;
  const ageMin = Math.max(0, Math.round(ageS / 60));
  const a = answer && typeof answer === 'object' ? answer : null;
  const ans = a ? `answer bell ${a.bell ?? '?'}, ${a.judge?.observations ?? '?'} reads, ${Array.isArray(a.wideFlags?.flags) ? a.wideFlags.flags.length : '?'} flags, ${Array.isArray(a.achievements) ? a.achievements.length : '?'} achievements` : 'answer.json not readable';
  let level = 'OK';
  if (ageS > JUDGE_STALE_READS.fail * everyMs / 1000) level = 'FAIL';
  else if (ageS > JUDGE_STALE_READS.warn * everyMs / 1000) level = 'WARN';
  if (level === 'OK' && !a) level = 'WARN';
  const stale = ageS > JUDGE_STALE_READS.warn * everyMs / 1000 ? ' — the gateway keeps serving this old answer and the page cannot tell' : '';
  return { level, detail: `newest read ${ageMin} min ago (${path.basename(dir)}/${archive}); ${ans} (${lim})${stale}` };
}

/**
 * goals.gateway → {level, detail}: what the gateway's public /f/goals/state serves (loopback, no RPC: the route only
 * reads the answer file) vs the judge's answer.json. 200 with the same `judge.observations` = OK; an older one = WARN
 * (the gateway re-reads the file only when its size or mtime changed); 404 = the gateway runs without
 * --world-goals-file (the page shows "planned"; rollback 3a) = WARN; 409 / anything else = WARN.
 */
export function goalsGatewayCheck(g, answer) {
  if (!g) return { level: 'WARN', detail: 'no answer from the gateway' };
  const fileObs = answer?.judge?.observations;
  if (g.status === 404) return { level: 'WARN', detail: 'GET /f/goals/state HTTP 404: the gateway runs without --world-goals-file (the page shows the goals as planned)' };
  if (g.status !== 200 || !g.body || g.body.kind !== 'world-goals') return { level: 'WARN', detail: `GET /f/goals/state HTTP ${g.status} ${g.body?.code ?? String(g.text ?? '').slice(0, 80)}` };
  const gwObs = g.body.judge?.observations;
  if (Number.isFinite(fileObs) && gwObs !== fileObs) return { level: 'WARN', detail: `GET /f/goals/state serves read ${gwObs ?? '?'}, answer.json is read ${fileObs}: the gateway serves an older answer` };
  return { level: 'OK', detail: `GET /f/goals/state HTTP 200, read ${gwObs ?? '?'}, bell ${g.body.bell ?? '?'}${Number.isFinite(fileObs) ? ' (= answer.json)' : ''} (${g.ms} ms)` };
}

export const LOG_PATTERNS = Object.freeze({
  fatal: /\bSTOP:|\bpanicked\b|\bpanic\b/,
  restart: /\bexited rc=|\bkeeper exited\b/,
  error: /\b(ERR|ERROR|error|Error|failed|FAIL)\b|\b429\b|Too Many Requests|rate.?limit/,
});

/** Counts of the last `n` lines of a log text. */
export function scanLog(text, n = 500) {
  const lines = text.split('\n').filter((l) => l.length > 0).slice(-n);
  const c = { lines: lines.length, fatal: 0, restart: 0, error: 0, lastFatal: null, lastError: null };
  for (const l of lines) {
    if (LOG_PATTERNS.fatal.test(l)) { c.fatal++; c.lastFatal = l; }
    if (LOG_PATTERNS.restart.test(l)) c.restart++;
    if (LOG_PATTERNS.error.test(l)) { c.error++; c.lastError = l; }
  }
  return c;
}

/** Level of a log scan: fatal → FAIL; restarts or > 10 % error lines → WARN. */
export function logLevel(c) {
  if (c.fatal > 0) return 'FAIL';
  if (c.restart > 0 || (c.lines > 0 && c.error / c.lines > 0.1)) return 'WARN';
  return 'OK';
}

/** Milestones the season driver / gateway starter / join check write to their logs, with their own timestamps. */
export const MILESTONES = Object.freeze([
  { key: 'driverCreateRun', file: 'devnet-season-driver.log', re: /operator run \(create\)/ },
  { key: 'createLanded', file: 'devnet-season-driver.log', re: /operator exit (3|0)$/ },
  { key: 'keeperStarted', file: 'devnet-season-driver.log', re: /keeper supervisor started/ },
  { key: 'gatewayStarted', file: 'devnet-season-driver.log', re: /rulesetHash [0-9a-f]{64}; starting gateway/ },
  { key: 'setupComplete', file: 'devnet-season-driver.log', re: /setup complete/ },
  { key: 'driverStop', file: 'devnet-season-driver.log', re: /STOP:/ },
  { key: 'joinCheckStart', file: 'devnet-join-check.log', re: /setup complete seen/ },
  { key: 'joinCheckDone', file: 'devnet-join-check.log', re: /join driver exit/ },
  { key: 'keeperFirstStart', file: 'devnet-keeper-a.log', re: /supervisor start pid/ },
]);

/** First line matching each milestone → {key: {at, line}} (the line's leading `YYYY-MM-DD HH:MM:SS ZZZ`). */
export function milestonesFrom(texts) {
  const out = {};
  for (const m of MILESTONES) {
    const t = texts[m.file];
    if (!t) continue;
    const line = t.split('\n').find((l) => m.re.test(l));
    if (!line) continue;
    const ts = line.match(/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d [A-Z]{2,5})/);
    out[m.key] = { at: ts ? ts[1] : null, line: line.slice(0, 200) };
  }
  return out;
}

/** Marker files that turn the "world creation postponed" mode on: [dir option, file name]. */
export const POSTPONED_MARKERS = Object.freeze([['runDir', 'world-postponed'], ['logs', 'devnet-create-postponed']]);

/**
 * "World creation postponed / no world yet": on with o.noWorldYet (--no-world-yet) or while a marker file exists.
 * `readFile(path)` returns the text or null. → null (default checks) or {src, reason} (reason: the marker's first line).
 */
export function postponedFrom(o, readFile) {
  for (const [opt, name] of POSTPONED_MARKERS) {
    if (!o[opt]) continue;
    const t = readFile(path.join(o[opt], name));
    if (t == null) continue;
    const reason = t.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? '';
    return { src: `marker ${opt === 'runDir' ? '<run-dir>' : '<logs>'}/${name}`, reason: reason.slice(0, 160) };
  }
  if (o.noWorldYet) return { src: '--no-world-yet', reason: '' };
  return null;
}

/** The marker is stale once the driver log shows a CreateSeason run: the world exists (or is being made). */
export function postponedStale(ms) {
  return Boolean(ms.driverCreateRun || ms.createLanded || ms.keeperStarted || ms.setupComplete);
}

/** CreateSeason must land within 7 days of t_create_min (frontier-abi presets::CREATE_WINDOW_SECS). */
export const CREATE_WINDOW_SECS = 7 * 86400;
const QUICKNET = Object.freeze({ genesis: 1692803367, period: 3 }); // permutation-rules frontier::clash::QUICKNET
/**
 * Until when the authority's AbortSeason returns the creation bond of a season still Announced (after it the bond is
 * burned): the genesis round time, round_time(first_round_from(t_create_min + 600 + 60)) (proc/season.rs abort_season,
 * genesis_round_time; SEED_LEAD_SECS 600, SEED_MARGIN_SECS 60).
 */
export function bondRefundDeadline(tCreateMin) {
  const t = tCreateMin + 600 + 60;
  if (t <= QUICKNET.genesis) return QUICKNET.genesis;
  return QUICKNET.genesis + Math.ceil((t - QUICKNET.genesis) / QUICKNET.period) * QUICKNET.period;
}

/** The last *.trycloudflare.com name in the tunnel log. */
export function tunnelHost(text) {
  const all = [...text.matchAll(/https:\/\/([a-z0-9-]+\.trycloudflare\.com)/g)];
  return all.length ? all[all.length - 1][1] : null;
}

/**
 * A shell script run as `[/path/]zsh|bash|sh [-flags] [path/]NAME.sh [args]`. Every pattern is anchored to the
 * program being run, so a line that only mentions the name (`pgrep -f run-herald.sh`, the season driver's own
 * `pgrep -f "frontier-keeper --config …"`, `tail -f …`, an editor) is not taken for the process.
 */
const shRe = (name) => new RegExp(`^(?:\\S*\\/)?(?:ba|z|da|k)?sh(?:\\s+-\\S+)*\\s+(?:\\S*\\/)?${name}\\.sh(?:\\s|$)`);

/**
 * Processes the stack should have now, given what the logs say happened. Matched by command pattern only:
 * no PID is written here (a planned restart changes the PID; see procCheck for what counts as "restarted").
 */
export function expectedProcs(ms, joinDone, postponed = null, goals = false, ports = defaultWorld().ports) {
  const P = { herald: reEsc(ports.herald), gateway: reEsc(ports.gateway) };
  const setup = Boolean(ms.setupComplete);
  const stop = Boolean(ms.driverStop);
  // creation postponed: nothing that makes or waits for the world is wanted; the driver must not run at all
  const pp = Boolean(postponed);
  const off = 'world creation postponed';
  return [
    { key: 'proc.season-driver', re: shRe('season-driver'), want: !setup && !stop && !pp,
      gone: setup ? 'finished (setup complete)' : pp ? `not running — expected: ${off}` : 'STOPPED (see driver log)',
      ...(pp && !setup ? { forbid: `RUNNING although ${off}: it would send CreateSeason — stop it, or remove the marker / flag if creation is on again` } : {}) },
    { key: 'proc.gateway-starter', re: shRe('gateway-starter'), want: !ms.gatewayStarted && !pp, gone: ms.gatewayStarted ? 'finished (gateway started)' : `not running — not needed: ${off}` },
    { key: 'proc.gateway-supervisor', re: shRe('run-gateway'), want: Boolean(ms.gatewayStarted), notYet: pp ? `not expected: ${off}` : 'not yet (starts once the herald has a rulesetHash, after CreateSeason)' },
    { key: 'proc.gateway', re: new RegExp(String.raw`^(?:\S*\/)?node(?:\s+-\S+)*\s+(?:\S*\/)?permutation-gateway\/src\/frontier\/server\.mjs\s.*--port ${P.gateway}(?!\d)`), want: Boolean(ms.gatewayStarted), notYet: pp ? `not expected: ${off}` : 'not yet' },
    { key: 'proc.herald-supervisor', re: shRe('run-herald'), want: true },
    { key: 'proc.herald', re: new RegExp(String.raw`^(?:\S*\/)?frontier-herald\s.*--listen 127\.0\.0\.1:${P.herald}(?!\d)`), want: true },
    { key: 'proc.keeper-supervisor', re: shRe('run-keeper'), want: Boolean(ms.keeperStarted), notYet: pp ? `not expected: ${off}` : 'not yet (the driver starts it after CreateSeason)' },
    { key: 'proc.keeper', re: /^(?:\S*\/)?frontier-keeper\s+--config keeper-a\/keeper\.toml(?:\s|$)/, want: Boolean(ms.keeperStarted), notYet: pp ? `not expected: ${off}` : 'not yet' },
    { key: 'proc.join-check', re: shRe('join-check'), want: !joinDone && !stop && !pp, gone: joinDone || !pp ? 'finished' : `not running — not needed: ${off}` },
    { key: 'proc.tunnel', re: new RegExp(String.raw`^(?:\S*\/)?cloudflared\s+tunnel\s.*127\.0\.0\.1:${P.herald}(?!\d)`), want: true },
    { key: 'proc.caffeinate', re: /^(?:\S*\/)?caffeinate\s+-is(?:\s|$)/, want: true },
    // PTWG-6: wanted once <run-dir>/run-world-goals.sh is installed (`goals`)
    { key: 'proc.world-goals-supervisor', re: shRe('run-world-goals'), want: Boolean(goals), notYet: `not installed (no <run-dir>/${JUDGE_SCRIPT})` },
    { key: 'proc.world-goals', re: JUDGE_RE, want: Boolean(goals), notYet: `not installed (no <run-dir>/${JUDGE_SCRIPT})` },
  ];
}

/**
 * (G-5) The systemd units health.mjs --host linux reads (runbook §0, scripts/devnet/production/systemd/). `want`:
 * true = must be active; 'if-installed' = checked only when systemd knows the unit (LoadState not not-found).
 */
export const LINUX_UNITS = Object.freeze([
  { key: 'unit.herald', id: 'wylls-herald.service', want: true },
  { key: 'unit.gateway', id: 'wylls-gateway.service', want: true },
  { key: 'unit.keeper', id: 'wylls-keeper.service', want: true },
  { key: 'unit.tunnel', id: 'wylls-tunnel.service', want: true },
  { key: 'unit.world-goals', id: 'wylls-world-goals.service', want: 'if-installed' },
  // (p1-vps-migration-blockers) WORLD 4's judge (devnet-world4-judges.mjs): the same state dir and answer.json, its
  // own archive file. The two judge units conflict (one world per host), so at most one is installed and running.
  { key: 'unit.world4-judges', id: 'wylls-world4-judges.service', want: 'if-installed' },
]);
/** The archive each judge unit appends to in the goals dir (goals.judge reads its mtime). */
export const LINUX_JUDGE_ARCHIVES = Object.freeze({ 'wylls-world-goals.service': 'archive.jsonl', 'wylls-world4-judges.service': 'archive-w4.jsonl' });
export const LINUX_UNIT_PROPS = 'Id,LoadState,ActiveState,SubState,Result,NRestarts';
/** Linux-mode defaults (the units' StateDirectory=). */
export const LINUX_PATHS = Object.freeze({ goalsDir: '/var/lib/wylls/world-goals', df: '/' });

/** `systemctl show --property=…` text (blocks split by a blank line) → {Id: {Id, LoadState, ActiveState, …}}. */
export function parseUnits(text) {
  const out = {};
  for (const block of String(text ?? '').split(/\n\s*\n/)) {
    const u = Object.fromEntries(block.split('\n').map((l) => /^([A-Za-z]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]));
    if (u.Id) out[u.Id] = u;
  }
  return out;
}

/** Is a unit known to systemd (in the output and not LoadState=not-found)? */
export const unitInstalled = (u) => Boolean(u) && u.LoadState !== 'not-found';

/** One unit's state → {level, detail}. Not installed: FAIL when wanted, OK when 'if-installed'. */
export function unitCheck(spec, u) {
  if (!unitInstalled(u)) return spec.want === true ? { level: 'FAIL', detail: `${spec.id} not installed (or not in the units output)` } : { level: 'OK', detail: `${spec.id} not installed` };
  const sub = u.SubState ? `/${u.SubState}` : '';
  if (u.Result === 'start-limit-hit') return { level: 'FAIL', detail: `${spec.id} start limit hit: crash loop stopped, needs a person` };
  if (u.ActiveState === 'failed') return { level: 'FAIL', detail: `${spec.id} failed (${u.Result ?? '?'})` };
  if (u.ActiveState !== 'active') return { level: 'FAIL', detail: `${spec.id} ${u.ActiveState ?? '?'}${sub}` };
  if (Number(u.NRestarts) > 0) return { level: 'WARN', detail: `${spec.id} active${sub}, ${u.NRestarts} restart(s) since the unit was started` };
  return { level: 'OK', detail: `${spec.id} active${sub}` };
}

/** Milestones on a systemd host (G-5): no driver logs; the world exists once the units run (or none with --no-world-yet). */
export const LINUX_MILESTONES = Object.freeze({
  setupComplete: { at: null, line: 'systemd host (--host linux): the world is set up before the units are installed' },
  gatewayStarted: { at: null, line: 'systemd host: wylls-gateway.service' },
  keeperStarted: { at: null, line: 'systemd host: wylls-keeper.service' },
});

/** `ps -axo pid=,etime=,command=` text → [{pid, etime, cmd}]. */
export function parsePs(text) {
  return text.split('\n').map((l) => l.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/)).filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), etime: m[2], cmd: m[3] }));
}

/** ps etime (`[[dd-]hh:]mm:ss`) → seconds, or null when it is not in that form. */
export function etimeSeconds(etime) {
  const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(String(etime ?? ''));
  if (!m) return null;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3]) * 60 + Number(m[4]);
}

export const RESTART_WARN_MIN = 30;
export const OVERRIDES_FILE = 'health-procs.json';

/**
 * The optional `<run-dir>/health-procs.json`, read-only:
 *   { "restartWarnMin": 30, "procs": { "proc.herald": { "pid": 12345 }, "proc.keeper": { "pidfile": "keeper-a/keeper.pid" } } }
 * `readFile(path)` returns the text or null. → {restartWarnMin?, expect: {key: {pid, src}}, problems: [text]}.
 * A pidfile path is taken relative to the run dir; only a decimal PID is read from it.
 */
export function procOverrides(runDir, readFile) {
  const r = { expect: {}, problems: [] };
  const text = readFile(path.join(runDir, OVERRIDES_FILE));
  if (text == null) return r;
  let j;
  try { j = JSON.parse(text); } catch (e) { r.problems.push(`${OVERRIDES_FILE} is not JSON (${e.message}); ignored`); return r; }
  if (j === null || typeof j !== 'object' || Array.isArray(j)) { r.problems.push(`${OVERRIDES_FILE} is not an object; ignored`); return r; }
  if (j.restartWarnMin != null) {
    if (Number.isFinite(j.restartWarnMin) && j.restartWarnMin >= 0) r.restartWarnMin = j.restartWarnMin;
    else r.problems.push(`restartWarnMin ${JSON.stringify(j.restartWarnMin)} is not a number >= 0; ignored`);
  }
  const isPid = (n) => Number.isSafeInteger(n) && n > 0;
  for (const [key, v] of Object.entries(j.procs && typeof j.procs === 'object' ? j.procs : {})) {
    if (v && isPid(v.pid)) r.expect[key] = { pid: v.pid, src: OVERRIDES_FILE };
    else if (v && typeof v.pidfile === 'string' && v.pidfile) {
      const t = readFile(path.resolve(runDir, v.pidfile));
      const m = /^\s*(\d{1,10})\s*$/.exec(t ?? '');
      if (m && isPid(Number(m[1]))) r.expect[key] = { pid: Number(m[1]), src: `pidfile ${v.pidfile}` };
      else r.problems.push(`${key}: pidfile ${v.pidfile} ${t == null ? 'not readable' : 'holds no PID'}; ignored`);
    } else r.problems.push(`${key}: needs "pid" (a number) or "pidfile" (a path); ignored`);
  }
  return r;
}

/**
 * One process check → {level, detail, rec}. `rec` ({pid, restarted, was}) is what --state keeps for the next run.
 * ctx (all optional):
 *   expect   {pid, src}  an expected PID from health-procs.json: any other PID is a WARN, that PID is OK at any age
 *   tracked  true when --state is in use; prev = this key's record from the previous run. Then "restarted" = the
 *            PID the previous run saw is gone (WARN on that run), and it stays a WARN until the new process is
 *            warnMin minutes old. A process first seen by this state file is not a restart.
 *   warnMin  minutes [30]. Without --state there is no previous run, so a wanted process younger than this is
 *            the WARN ("restarted or first start").
 */
export function procCheck(spec, procs, ctx = {}) {
  const { expect, tracked = false, prev, warnMin = RESTART_WARN_MIN } = ctx;
  const hits = procs.filter((p) => spec.re.test(p.cmd) && !/^\S*(?:grep|pkill)\s|health\.mjs/.test(p.cmd));
  if (hits.length === 0) {
    if (spec.want) return { level: 'FAIL', detail: 'not running', rec: prev };
    return { level: 'OK', detail: spec.gone && !spec.notYet ? spec.gone : (spec.notYet ?? 'not running (not expected)'), rec: prev };
  }
  const known = [expect?.pid, prev?.pid].filter(Boolean);
  const p = known.map((pid) => hits.find((h) => h.pid === pid)).find(Boolean) ?? hits[0];
  const rest = hits.filter((h) => h !== p);
  const more = rest.length ? ` (+${rest.length} more: ${rest.map((h) => h.pid).join(',')})` : '';
  const up = etimeSeconds(p.etime);
  const young = up != null && up < warnMin * 60;
  const age = up == null ? '' : `${Math.floor(up / 60)} min ago`;
  const here = `pid ${p.pid} up ${p.etime}`;
  const sameAsPrev = prev?.pid === p.pid;
  const rec = { pid: p.pid, restarted: sameAsPrev ? Boolean(prev.restarted) : Boolean(tracked && prev?.pid), ...(sameAsPrev ? (prev.was ? { was: prev.was } : {}) : (prev?.pid ? { was: prev.pid } : {})) };
  if (spec.forbid) return { level: 'FAIL', detail: `${here} — ${spec.forbid}${more}`, rec };
  if (!spec.want) return { level: 'OK', detail: `${here} (still running)${more}`, rec };
  if (expect) {
    if (p.pid === expect.pid) return { level: 'OK', detail: `${here} (expected pid, ${expect.src})${more}`, rec };
    return { level: 'WARN', detail: `${here} — expected pid ${expect.pid} (${expect.src}) (restarted)${more}`, rec };
  }
  if (tracked) {
    if (prev?.pid && !sameAsPrev) return { level: 'WARN', detail: `${here} — was ${prev.pid} at the previous run (restarted)${more}`, rec };
    if (sameAsPrev && prev.restarted && young) return { level: 'WARN', detail: `${here} — restarted ${age}${prev.was ? `, was ${prev.was}` : ''} (WARN until ${warnMin} min old)${more}`, rec };
    return { level: 'OK', detail: `${here}${more}`, rec };
  }
  if (young) return { level: 'WARN', detail: `${here} — started ${age} (restarted or first start; WARN until ${warnMin} min old)${more}`, rec };
  return { level: 'OK', detail: `${here}${more}`, rec };
}

/** Season phase vs the clock → {level, detail}. */
export function phaseCheck(season, now, ms, postponed = null) {
  if (!season) return { level: 'FAIL', detail: 'Season account not read' };
  const t = season.tCreateMin;
  const mins = (now - t) / 60;
  const at = `CreateSeason opens ${jst(t)} (${mins < 0 ? `in ${fmtDur(-mins)}` : `${fmtDur(mins)} ago`})`;
  const s = season.statusName;
  if (postponed) {
    const rel = (u) => (u > now ? `in ${fmtDur((u - now) / 60)}` : `${fmtDur((now - u) / 60)} ago`);
    if (s === 'Announced') {
      const bond = bondRefundDeadline(t);
      const end = t + CREATE_WINDOW_SECS;
      const bondTxt = now < bond
        ? `AbortSeason returns the creation bond only before ${jst(bond)} (${rel(bond)})`
        : `the creation bond is no longer returned by AbortSeason (deadline was ${jst(bond)})`;
      if (now >= end) return { level: 'WARN', detail: `Announced, creation postponed, and the create window closed ${jst(end)} (${rel(end)}): this announcement can no longer be created, a new AnnounceSeason is needed; ${bondTxt}` };
      return { level: 'OK', detail: `Announced, creation postponed (CreateSeason not sent on purpose; it opened / opens ${jst(t)}, ${rel(t)}); it can still land until ${jst(end)} (${rel(end)}); ${bondTxt}` };
    }
    if (s === 'Aborted') return { level: 'OK', detail: 'Aborted (announcement cancelled); no world yet, creation postponed — a new AnnounceSeason comes first' };
    if (s === 'Created' || s === 'Seeded' || s === 'Running') {
      const d = phaseCheck(season, now, ms);
      return { level: d.level === 'FAIL' ? 'FAIL' : 'WARN', detail: `${d.detail} — but creation is marked postponed (${postponed.src}): the world exists, remove the marker / flag` };
    }
  }
  if (s === 'Announced') {
    if (mins > 15) return { level: 'FAIL', detail: `Announced, ${at}: CreateSeason has not landed` };
    return { level: 'OK', detail: `Announced (waiting), ${at}` };
  }
  if (s === 'Created') {
    if (mins > 45) return { level: 'FAIL', detail: `Created, ${at}: keeper A has not seeded the genesis round (expected ≈21 min after)` };
    if (mins > 30) return { level: 'WARN', detail: `Created, ${at}: genesis seed late` };
    return { level: 'OK', detail: `Created, ${at}; keeper A seeds the genesis ≈21 min after` };
  }
  if (s === 'Seeded' || s === 'Running') {
    const gen = `genesis ${jst(season.genesisTs)}`;
    if (!ms.setupComplete && mins > 60) return { level: 'WARN', detail: `${s}, ${gen}, but the driver has not logged "setup complete" (WideSetRules)` };
    return { level: 'OK', detail: `${s}, ${gen}${ms.setupComplete ? ', WideSetRules done (joinable)' : ', WideSetRules pending'}` };
  }
  if (s === 'Ended' || s === 'Closed') return { level: 'WARN', detail: `${s}` };
  return { level: 'FAIL', detail: `status ${season.stored} (${s})` };
}

export function jst(unix) {
  const d = new Date((unix + 9 * 3600) * 1000);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)} JST`;
}
function fmtDur(mins) {
  if (mins < 90) return `${Math.round(mins)} min`;
  return `${(mins / 60).toFixed(1)} h`;
}

/** Rewrite FILE's first line as an ALERT line (or update an existing one); keeps the rest. */
export function alertedReport(text, { failing, runAt, overall }) {
  const lines = text.split('\n');
  const has = lines[0]?.startsWith('ALERT');
  if (failing.length === 0 && !has) return text;
  let prevFail = '';
  if (has) {
    const m = lines[0].match(/last failing run (.*?): (.*?) — latest run/);
    if (m) prevFail = `last failing run ${m[1]}: ${m[2]}`;
    lines.shift();
  }
  const failPart = failing.length ? `last failing run ${runAt}: ${failing.join(', ')}` : prevFail;
  const line = `ALERT (devnet-health) ${failPart} — latest run ${runAt} ${overall} (see logs/devnet-health.log)`;
  return [line, ...lines].join('\n');
}

// ---------- I/O ----------

function parseArgs(argv) {
  const home = os.homedir();
  const o = {
    rpc: true, public: true, json: false, state: null, report: null, logLines: 500, timeline: false,
    runDir: path.join(home, 'wylls-devnet-run'), logs: path.join(home, 'Projects/wylls-grok-state/logs'), rpcGapMs: 1100,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => { if (i + 1 >= argv.length) throw new Error(`${k} needs a value`); return argv[++i]; };
    if (k === '--no-rpc') o.rpc = false;
    else if (k === '--no-public') o.public = false;
    else if (k === '--json') o.json = true;
    else if (k === '--timeline') o.timeline = true;
    else if (k === '--no-world-yet') o.noWorldYet = true;
    else if (k === '--state') o.state = v();
    else if (k === '--report') o.report = v();
    else if (k === '--log-lines') o.logLines = Number(v());
    else if (k === '--run-dir') o.runDir = v();
    else if (k === '--restart-warn-min') { o.restartWarnMin = Number(v()); if (!(o.restartWarnMin >= 0)) throw new Error('--restart-warn-min needs a number >= 0'); }
    else if (k === '--logs') o.logs = v();
    else if (k === '--goals-dir') o.goalsDir = path.resolve(v());
    else if (k === '--rpc-gap-ms') o.rpcGapMs = Math.max(1000, Number(v()));
    else if (k === '--profile') o.profile = path.resolve(v());
    else if (k === '--season') o.season = v();
    else if (k === '--create-at') { o.createAt = Number(v()); if (!(Number.isInteger(o.createAt) && o.createAt > 0)) throw new Error('--create-at needs a unix time'); }
    else if (k === '--host') { o.host = v(); if (!['mac', 'linux'].includes(o.host)) throw new Error('--host needs mac or linux'); }
    else if (k === '--units') o.units = v();
    else if (k === '--public-host') { o.publicHost = v(); if (!/^[a-z0-9.-]+(:\d+)?$/i.test(o.publicHost)) throw new Error('--public-host needs a host name (no scheme, no path)'); }
    else if (k === '--keeper-journal') o.keeperJournalFile = path.resolve(v());
    else if (k === '--rpc-url-env') { o.rpcUrlEnv = v(); if (!/^[A-Z_][A-Z0-9_]*$/.test(o.rpcUrlEnv)) throw new Error('--rpc-url-env needs an environment variable NAME (A-Z, 0-9, _), not a URL'); }
    else if (k === '--rpc-fallback-public') o.rpcFallbackPublic = true;
    else if (k === '--rpc-header-file') { o.rpcHeaderFile = v(); if (!path.isAbsolute(o.rpcHeaderFile)) throw new Error('--rpc-header-file needs an absolute path'); }
    else if (k === '--slot-s') { o.slotS = Number(v()); if (!(o.slotS > 0 && o.slotS < 10)) throw new Error('--slot-s needs seconds a slot (0 < S < 10)'); }
    else if (k === '-h' || k === '--help') { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\nimport ')[0]); process.exit(0); }
    else throw new Error(`unknown option ${k}`);
  }
  // (G-5) a systemd host has no ~/wylls-devnet-run or Mac log dir: read them only when given
  if (o.host === 'linux') {
    if (!argv.includes('--run-dir')) o.runDir = null;
    if (!argv.includes('--logs')) o.logs = null;
  }
  return o;
}

/**
 * A devnet-only, read-only, rate-limited JSON-RPC caller (fetchFn: tests only; the URL stays devnet). `dedicated`
 * (G-6, rpcEndpointOf): the operator's own devnet primary instead of the public endpoint; the same methods and pacing,
 * its URL checked again here and never in an error (a failed call says HTTP n / unreachable / timeout).
 */
export function makeRpc({ url = DEVNET_RPC, gapMs = 1100, fetchFn = fetch, dedicated = null } = {}) {
  let headers = { 'content-type': 'application/json' };
  if (dedicated) {
    const bad = dedicatedRpcProblems(dedicated.url);
    if (bad.length) throw configError(`dedicated RPC: ${bad.join('; ')}`);
    url = dedicated.url;
    headers = { ...(dedicated.headers ?? {}), ...headers };
  } else if (url !== DEVNET_RPC) throw new Error('health.mjs reads only https://api.devnet.solana.com');
  const hide = dedicated ? (msg) => {
    let t = String(msg);
    for (const part of [dedicated.url, ...Object.values(dedicated.headers ?? {})]) if (part && part.length >= 4) t = t.split(part).join('…');
    // and every path segment / query value on its own (a provider key is usually one of them)
    try {
      const u = new URL(dedicated.url);
      for (const part of [u.pathname, u.search, ...u.pathname.split('/'), ...u.searchParams.values()]) if (part && part.length >= 4) t = t.split(part).join('…');
    } catch { /* checked above */ }
    return t;
  } : (msg) => msg;
  let last = 0;
  let calls = 0;
  const call = async (method, params = []) => {
    if (!RPC_METHODS.includes(method)) throw new Error(`method ${method} is not on the read-only list`);
    const wait = last + gapMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    calls++;
    let r;
    const init = { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: calls, method, params }), signal: AbortSignal.timeout(15000) };
    // (v1-ops-gaps-3, D-verify-pr818-3) the dedicated RPC's redirect is not followed: it could lead to an http or
    // mainnet-named host the URL rules refuse, and fetch would carry the provider header (x-api-key) across origins.
    // A 3xx answer is then a failed call (`HTTP 3xx, redirect not followed`); its Location is never read or printed.
    if (dedicated) init.redirect = 'manual';
    if (!dedicated) r = await fetchFn(url, init);
    else {
      // a fetch error can carry the URL in its cause: say only what kind of failure it was
      try { r = await fetchFn(url, init); } catch (e) { throw transportError(e?.name === 'TimeoutError' ? 'timeout' : 'unreachable'); }
    }
    if (dedicated && (r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400))) throw transportError(`HTTP ${r.status || '3xx'}, redirect not followed`);
    if (!r.ok) throw transportError(`HTTP ${r.status}`);
    let j;
    try { j = await r.json(); } catch (e) { if (dedicated) throw transportError('not JSON'); throw e; }
    if (j.error) throw new Error(hide(`${j.error.code} ${j.error.message}`));
    return j.result;
  };
  return { call, count: () => calls, hide };
}

/**
 * (p1-vps-migration-blockers, --rpc-fallback-public) `primary` (the dedicated RPC's makeRpc) with the public devnet
 * endpoint behind it: the first read that fails in TRANSPORT (e.transport: unreachable / timeout / non-2xx / redirect /
 * not JSON — never a JSON-RPC error, never the caller's own 'stop') moves this run to `makeFallback()` (makeRpc of the
 * public endpoint): its genesis hash is checked first, then the failed read and every later one go there. One way per
 * run (no flapping inside a run; the next run starts on the primary again). → `{call, count(), hide, failover()}`;
 * `failover()` = null or `{reason, calls: {primary, fallback}}`.
 */
export function withPublicFallback(primary, makeFallback) {
  let fb = null;
  let reason = null;
  const call = async (method, params = []) => {
    if (fb) return fb.call(method, params);
    try { return await primary.call(method, params); } catch (e) {
      if (!e?.transport) throw e;
      const next = makeFallback();
      const g = await next.call('getGenesisHash');
      if (g !== DEVNET_GENESIS) throw new Error(`${e.message}; and the public fallback's genesis is not devnet: no further RPC`);
      reason = e.message;
      fb = next;
      return method === 'getGenesisHash' ? g : fb.call(method, params);
    }
  };
  return { call, count: () => primary.count() + (fb ? fb.count() : 0), hide: primary.hide,
    failover: () => (fb ? { reason, calls: { primary: primary.count(), fallback: fb.count() } } : null) };
}

async function getJson(url, ms = 8000) {
  const t0 = Date.now();
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'devnet-health' } });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, body, text, ms: Date.now() - t0 };
}

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

/** The last `bytes` of a file (logs can be large). */
function tailText(p, bytes = 400_000) {
  try {
    const fd = fs.openSync(p, 'r');
    const { size } = fs.fstatSync(fd);
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    return buf.toString('utf8');
  } catch { return null; }
}

/**
 * All checks → {at, out: [{level, key, detail}], ms, season}. `o` is parseArgs's result; tests may also pass
 * ports, joinResult (path), psText, dfText, rpcFetch (a fake fetch for makeRpc), publicScheme and now.
 */
export async function runChecks(o) {
  const out = [];
  const add = (level, key, detail) => out.push({ level, key, detail });
  const now = o.now ?? Math.floor(Date.now() / 1000);
  // the world (program, season, ports): the profile's, with --season / --create-at; tests may pass `world` or `ports`
  const W = o.world ?? loadWorld(o);
  const P = o.ports ?? W.ports;

  // (G-5) --host linux: the systemd VPS (see the usage); the default (mac) runs exactly as before
  const linux = o.host === 'linux';
  // (G-6) the RPC to read, resolved before anything is read: a bad --rpc-url-env is a config error (exit 2) at once
  const endpoint = o.rpc ? rpcEndpointOf(o, { ...(o.env ? { env: o.env } : {}), ...(o.readHeaderFile ? { readFile: o.readHeaderFile } : {}) }) : null;

  // logs and milestones (head of the small driver logs, so the first line wins)
  const texts = {};
  if (!linux) for (const m of MILESTONES) if (!(m.file in texts)) texts[m.file] = readText(path.join(o.logs, m.file));
  const ms = linux ? (o.noWorldYet ? {} : { ...LINUX_MILESTONES }) : milestonesFrom(texts);
  const joinResult = linux ? null : readText(o.joinResult ?? path.join(os.homedir(), 'Projects/wylls-grok-state/evidence/devnet-deploy-2/join-check/result.json'));
  const joinDone = linux || Boolean(ms.joinCheckDone) || Boolean(joinResult);

  // "world creation postponed / no world yet": flag or marker; stale once the driver log shows the world being made
  const marked = postponedFrom(o, readText);
  const postponed = marked && !postponedStale(ms) ? marked : null;
  if (postponed) add('OK', 'world.creation', `postponed, no world yet (${postponed.src}${postponed.reason ? `: ${postponed.reason}` : ''}): driver / gateway / keeper A are not expected`);
  else if (marked) add('WARN', 'world.creation', `marked postponed (${marked.src}) but the driver log shows CreateSeason was run: default checks apply — remove the marker / flag`);
  add('OK', 'world', `season id ${W.seasonId} ${W.season.slice(0, 8)}… of program ${W.program.slice(0, 8)}…, herald :${W.ports.herald}, gateway :${W.ports.gateway}/:${W.ports.gatewayPublic}, keeper A :${W.ports.keeper} (${W.src}${o.season ? ', --season' : ''})`);

  // processes
  let procs = [];
  // "restarted" is judged against the previous run (--state) or the process's age, never a PID written in this file
  const prevState = o.prevState ?? (o.state ? JSON.parse(readText(o.state) ?? '{}') : null);
  const procState = {};
  let goalsInstalled;
  let judgeUnit = null; // linux: the installed judge unit (LINUX_JUDGE_ARCHIVES)
  if (linux) {
    // (G-5) the units, not ps (a hardened status unit cannot see other processes: ProtectProc=invisible)
    let units = null;
    try {
      units = parseUnits(o.unitsText ?? (o.units ? fs.readFileSync(o.units, 'utf8')
        : execFileSync('systemctl', ['show', `--property=${LINUX_UNIT_PROPS}`, ...LINUX_UNITS.map((u) => u.id)], { encoding: 'utf8', timeout: 10_000 })));
    } catch (e) { add('FAIL', 'unit.systemctl', `${o.units ? `--units ${o.units}` : 'systemctl show'} failed: ${e.message}`); }
    // world 3's judge or world 4's (LINUX_JUDGE_ARCHIVES): whichever unit is installed
    // (the units conflict; if both are installed the running one is the judge, else the first)
    const judges = Object.keys(LINUX_JUDGE_ARCHIVES).filter((id) => unitInstalled(units?.[id]));
    judgeUnit = judges.find((id) => units[id].ActiveState === 'active') ?? judges[0] ?? null;
    goalsInstalled = judgeUnit !== null;
    if (units) {
      for (const spec of LINUX_UNITS) {
        // gateway / keeper are not expected while the world is postponed (--no-world-yet), as on the Mac
        const off = postponed && (spec.key === 'unit.gateway' || spec.key === 'unit.keeper');
        const r = off && !unitInstalled(units[spec.id]) ? { level: 'OK', detail: `${spec.id} not expected: world creation postponed` } : unitCheck(spec, units[spec.id]);
        add(r.level, spec.key, r.detail);
      }
    }
  } else {
  try { procs = parsePs(o.psText ?? execFileSync('ps', ['-axo', 'pid=,etime=,command='], { encoding: 'utf8', maxBuffer: 16 << 20 })); }
  catch (e) { add('FAIL', 'proc.ps', `ps failed: ${e.message}`); }
  const ov = procOverrides(o.runDir, readText);
  if (ov.problems.length) add('WARN', 'proc.overrides', ov.problems.join('; '));
  const warnMin = o.restartWarnMin ?? ov.restartWarnMin ?? RESTART_WARN_MIN;
  goalsInstalled = readText(path.join(o.runDir, JUDGE_SCRIPT)) != null;
  for (const spec of expectedProcs(ms, joinDone, postponed, goalsInstalled, W.ports)) {
    const r = procCheck(spec, procs, { expect: ov.expect[spec.key], tracked: prevState != null, prev: prevState?.procs?.[spec.key], warnMin });
    add(r.level, spec.key, r.detail);
    if (r.rec) procState[spec.key] = r.rec;
  }
  }

  // RPC (read-only): genesis first, then slot, season account, balances. (G-6) --rpc-url-env: the dedicated primary.
  let rpcSlot = null;
  let season = null;
  let resolveRec = null;
  if (o.rpc) {
    const rpcOpts = { gapMs: o.rpcGapMs ?? 1100, ...(o.rpcFetch ? { fetchFn: o.rpcFetch } : {}) };
    const primaryRpc = makeRpc({ ...rpcOpts, ...(endpoint ? { dedicated: endpoint } : {}) });
    // (--rpc-fallback-public) a dedicated primary that fails in transport: the rest of the run reads the public endpoint
    const rpc = endpoint && o.rpcFallbackPublic ? withPublicFallback(primaryRpc, () => makeRpc(rpcOpts)) : primaryRpc;
    try {
      const g = await rpc.call('getGenesisHash');
      if (g !== DEVNET_GENESIS) { add('FAIL', 'rpc.genesis', `genesis ${rpc.hide(String(g)).slice(0, 64)} is not devnet: no further RPC`); throw new Error('stop'); }
      add('OK', 'rpc.genesis', 'devnet');
      rpcSlot = await rpc.call('getSlot', [{ commitment: 'confirmed' }]);
      const a = await rpc.call('getAccountInfo', [W.season, { encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 0, length: 384 } }]);
      if (!a.value) add('FAIL', 'season.account', 'Season PDA not found');
      else {
        season = decodeSeason(Buffer.from(a.value.data[0], 'base64'), now);
        if (a.value.owner !== W.program) add('FAIL', 'season.account', `owner ${a.value.owner} is not the program`);
      }
      // keeper.resolve (D-keeper-w3-2): only once the world runs
      if (season && season.status >= 3 && Number.isFinite(season.genesisTs) && season.bellSecs > 0) {
        try {
          const rns = await readResolvedNext(rpc, W.program, W.seasonId);
          const chainBell = Math.floor((now - season.genesisTs) / season.bellSecs);
          const kr = keeperResolveCheck(rns, chainBell, prevState?.resolve ?? null, now);
          add(kr.level, 'keeper.resolve', kr.detail);
          resolveRec = kr.rec;
        } catch (e) {
          if (e.message === 'stop') throw e;
          add('WARN', 'keeper.resolve', `province read failed: ${e.message}`);
          resolveRec = prevState?.resolve ?? null;
        }
      }
      const pre = !season || season.status === 0;
      for (const w of DEPLOY.wallets) {
        const lam = (await rpc.call('getBalance', [w.address, { commitment: 'confirmed' }])).value;
        const sol = lam / LAMPORTS;
        let lv = lowerBound(sol, w);
        let note = `< ${w.warn} WARN, < ${w.fail} FAIL`;
        if (w.preCreateNeed && pre && !postponed) { lv = sol < w.preCreateNeed ? 'WARN' : 'OK'; note = `CreateSeason needs ≈${w.preCreateNeed}`; }
        else if (w.preCreateNeed && postponed) note += `; creation postponed, CreateSeason will need ≈${w.preCreateNeed}`;
        if (w.name === 'deployer' && sol < 21.9) note += '; a program upgrade needs ≈21.9 free (faucet top-up first)';
        add(lv, `balance.${w.name}`, `${sol.toFixed(6)} SOL ${w.address.slice(0, 8)}… (${note})`);
      }
    } catch (e) {
      if (e.message !== 'stop') add('WARN', 'rpc', `devnet RPC read failed: ${e.message}`);
    }
    const fo = rpc.failover?.() ?? null;
    if (fo) add('WARN', 'rpc.failover', `${endpoint.label} failed (${rpc.hide(fo.reason)}); this run read the public devnet endpoint instead (genesis checked). The next run asks the primary again`);
    add('OK', 'rpc.calls', `${rpc.count()} read-only calls${endpoint ? ` (${endpoint.label}${fo ? `: ${fo.calls.primary}; public fallback: ${fo.calls.fallback}` : ''})` : ''}`);
    const ph = phaseCheck(season, now, ms, postponed);
    add(ph.level, 'season.phase', ph.detail);
  }

  // herald
  try {
    const s = await getJson(`http://127.0.0.1:${P.herald}/h/season`);
    if (s.body?.code === 'NoSeasonYet') add(season && season.status >= 1 ? 'WARN' : 'OK', 'herald.season', `NoSeasonYet (${s.ms} ms)${season && season.status >= 1 ? ' but the chain says ' + season.statusName : ''}`);
    else if (s.status === 200 && s.body) add('OK', 'herald.season', `${s.body.statusName ?? '?'}; rings ${s.body.rings?.length ?? 0}, ringsOpened ${s.body.ringsOpened ?? '?'}, rMax ${s.body.rMax ?? '?'}, ruleset ${String(s.body.rulesetHash ?? '').slice(0, 12)}… (${s.ms} ms)`);
    else add('FAIL', 'herald.season', `HTTP ${s.status} ${s.text.slice(0, 120)}`);
  } catch (e) { add('FAIL', 'herald.season', `no answer: ${e.message}`); }
  let heraldLive = NaN;
  let heraldRec = null;
  try {
    const s = await getJson(`http://127.0.0.1:${P.herald}/h/status`);
    if (s.status !== 200 || !s.body) add('FAIL', 'herald.status', `HTTP ${s.status}`);
    else {
      const b = s.body;
      const alarms = Object.entries(b.alarms ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`);
      const ingest = b.ingest ?? {};
      const lvl = alarms.length || ingest.state !== 'ok' || ingest.failures ? 'WARN' : 'OK';
      add(lvl, 'herald.status', `ingest ${ingest.state}${ingest.failures ? ` failures ${ingest.failures}` : ''}${ingest.error ? ` error ${String(ingest.error).slice(0, 80)}` : ''}; events ${b.events}, provinces ${b.provinces}, ws open ${b.ws?.open ?? 0}; alarms ${alarms.length ? alarms.join(' ') : 'none'}`);
      const live = Array.isArray(b.live) ? Number(b.live[0]) : NaN;
      heraldLive = live;
      const backlog = typeof ingest.backlog === 'number' ? ingest.backlog : NaN;
      const lastArchived = typeof ingest.lastArchivedSlot === 'number' ? ingest.lastArchivedSlot : NaN;
      if (Number.isFinite(lastArchived)) heraldRec = { lastArchivedSlot: lastArchived };
      const slotS = o.slotS ?? SLOT_S_DEFAULT;
      const hl = heraldLag({ lag: rpcSlot != null ? rpcSlot - live : NaN, backlog, lastArchived, prevArchived: prevState?.herald?.lastArchivedSlot });
      const tail = hl.note ? `; ${hl.note}` : '';
      if (rpcSlot != null) {
        const lag = rpcSlot - live;
        add(hl.level, 'herald.lag', `herald live slot ${slotText(live)}, rpc ${rpcSlot}, lag ${slotText(lag)} slots (≈${slotText(Math.round(lag * slotS))} s at ${slotS} s/slot)${tail}`);
      } else add(hl.note ? hl.level : 'OK', 'herald.lag', `herald live slot ${slotText(live)} (no RPC slot to compare)${tail}`);
    }
  } catch (e) { add('FAIL', 'herald.status', `no answer: ${e.message}`); }

  // gateway (public listener; the herald's /gw/ forwards to it)
  if (ms.gatewayStarted) {
    try {
      const g = await getJson(`http://127.0.0.1:${P.gatewayPublic}/f/season`);
      add(g.status === 200 ? 'OK' : 'FAIL', 'gateway.health', `GET :${P.gatewayPublic}/f/season HTTP ${g.status} (${g.ms} ms)${g.status === 200 ? '' : ' ' + g.text.slice(0, 120)}`);
    } catch (e) { add('FAIL', 'gateway.health', `no answer on :${P.gatewayPublic}: ${e.message}`); }
  } else add('OK', 'gateway.health', postponed ? 'not started: world creation postponed' : 'not started yet (starts after CreateSeason)');

  // world-goals judge (PTWG-6): archive freshness, and what the gateway serves. Loopback and file stats only; no RPC.
  {
    const jp = procs.find((p) => JUDGE_RE.test(p.cmd));
    const ja = judgeArgs(jp?.cmd);
    const newest = () => {
      if (linux && !o.runDir) return LINUX_PATHS.goalsDir;
      try {
        const n = fs.readdirSync(o.runDir).map((f) => /^world-goals-(\d+)$/.exec(f)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]))[0];
        return n ? path.join(o.runDir, n[0]) : null;
      } catch { return null; }
    };
    const dir = goalsInstalled ? (ja.dir ?? o.goalsDir ?? newest()) : null;
    const judgeArchive = LINUX_JUDGE_ARCHIVES[judgeUnit] ?? 'archive.jsonl';
    let archiveMtime = null;
    let answer = null;
    if (dir) {
      try { archiveMtime = fs.statSync(path.join(dir, judgeArchive)).mtimeMs / 1000; } catch { /* none */ }
      try { answer = JSON.parse(readText(path.join(dir, 'answer.json')) ?? 'null'); } catch { answer = null; }
    }
    const jc = judgeCheck({ installed: goalsInstalled, dir, archiveMtime, answer, now, everyMs: ja.everyMs ?? JUDGE_EVERY_MS_DEFAULT, archive: judgeArchive });
    add(jc.level, 'goals.judge', jc.detail);
    if (goalsInstalled && ms.gatewayStarted) {
      let g = null;
      try { g = await getJson(`http://127.0.0.1:${P.gatewayPublic}/f/goals/state`); } catch { /* g null */ }
      const gc = goalsGatewayCheck(g, answer);
      add(gc.level, 'goals.gateway', gc.detail);
    }
  }

  // keeper A: the token is not ours to read → 401 without it means the API is up
  if (ms.keeperStarted) {
    try {
      const k = await getJson(`http://127.0.0.1:${P.keeper}/v1/status`, 5000);
      add(k.status === 401 ? 'OK' : 'WARN', 'keeper.api', `/v1/status without token → HTTP ${k.status}${k.status === 401 ? ' (API up; duties/rent/lag need the token, read from the log below)' : ''}`);
    } catch (e) { add('FAIL', 'keeper.api', `no answer on :${P.keeper}: ${e.message}`); }
    if (linux && o.keeperJournal === undefined && !o.keeperJournalFile) add('OK', 'keeper.landed', 'not checked: pass --keeper-journal FILE (the keeper\'s state dir is 0700, not the status user\'s; keeper.resolve still reads the chain)');
    else {
      const kl = keeperLandedCheck(o.keeperJournal !== undefined ? o.keeperJournal : readKeeperJournal(o.keeperJournalFile ?? path.join(o.runDir, 'keeper-a', 'keeper.journal.sqlite')), { rpc: rpcSlot, herald: heraldLive });
      add(kl.level, 'keeper.landed', kl.detail);
    }
  } else {
    add('OK', 'keeper.api', postponed ? 'not started: world creation postponed' : 'not started yet (the driver starts it after CreateSeason)');
    add('OK', 'keeper.landed', postponed ? 'not expected: world creation postponed' : 'not started yet (the driver starts keeper A after CreateSeason)');
  }

  // tunnel name vs the herald's public host, and the public URL from outside (Cloudflare edge)
  // (G-5) a named tunnel keeps its host: on linux it is --public-host, with no quick-tunnel log line to compare
  const host = linux ? (o.publicHost ?? '') : (readText(path.join(o.runDir, 'public-host')) ?? '').trim();
  const tlog = linux ? '' : tailText(path.join(o.logs, 'devnet-tunnel.log')) ?? '';
  const th = tunnelHost(tlog);
  if (!host && linux) add('WARN', 'tunnel.host', 'no --public-host: the public page is not checked');
  else if (!host) add('FAIL', 'tunnel.host', 'no public-host file');
  else if (th && th !== host) add('FAIL', 'tunnel.host', `tunnel now serves ${th} but the herald allows ${host}: the tunnel restarted, the public URL changed`);
  else add('OK', 'tunnel.host', `${host}`);
  if (o.public && host) {
    const base = `${o.publicScheme ?? 'https'}://${host}`;
    try {
      const p = await getJson(`${base}/frontier/frontier/`, 15000);
      add(p.status === 200 && /<html/i.test(p.text) ? 'OK' : 'FAIL', 'public.page', `${base}/frontier/frontier/ HTTP ${p.status} (${p.ms} ms)`);
    } catch (e) { add('FAIL', 'public.page', `unreachable: ${e.message}`); }
    try {
      const p = await getJson(`${base}/h/season`, 15000);
      const ok = p.status === 200 || p.body?.code === 'NoSeasonYet';
      add(ok ? 'OK' : 'FAIL', 'public.season', `/h/season HTTP ${p.status} ${p.body?.statusName ?? p.body?.code ?? ''} (${p.ms} ms)`);
    } catch (e) { add('FAIL', 'public.season', `unreachable: ${e.message}`); }
  }

  // join check outcome
  if (linux) add('OK', 'join.check', 'not checked on a systemd host (the join driver is a Mac setup step)');
  else if (joinResult) {
    let j = null;
    try { j = JSON.parse(joinResult); } catch { /* keep null */ }
    const ok = j && (j.ok === true || j.pass === true || j.result === 'PASS' || j.joined === true);
    add(ok ? 'OK' : 'WARN', 'join.check', `result.json ${ok ? 'PASS' : 'not PASS'}: ${joinResult.replace(/\s+/g, ' ').slice(0, 160)}`);
  } else if (ms.joinCheckDone) add('WARN', 'join.check', `driver finished without result.json: ${ms.joinCheckDone.line}`);
  else add('OK', 'join.check', ms.joinCheckStart ? `running since ${ms.joinCheckStart.at}` : postponed ? 'not run: world creation postponed' : 'waiting for "setup complete"');

  // disk
  try {
    const df = (o.dfText ?? execFileSync('df', linux ? ['-Pk', LINUX_PATHS.df] : ['-k', '/System/Volumes/Data'], { encoding: 'utf8' })).trim().split('\n').pop().split(/\s+/);
    const gib = Number(df[3]) / (1024 * 1024);
    add(gib < 10 ? 'FAIL' : gib < 40 ? 'WARN' : 'OK', 'disk.free', `${gib.toFixed(1)} GiB free (< 40 WARN, < 10 FAIL)`);
  } catch (e) { add('WARN', 'disk.free', `df failed: ${e.message}`); }

  // log error rates (last N lines); on a systemd host the services log to journald (runbook §9)
  if (linux && !o.logs) add('OK', 'log.journald', "the services log to journald (journalctl -u 'wylls-*'); unit states above");
  else for (const f of ['devnet-season-driver.log', 'devnet-herald.log', 'devnet-gateway.log', 'devnet-keeper-a.log', 'devnet-join-check.log', 'devnet-tunnel.log', 'devnet-world-goals.log']) {
    const t = tailText(path.join(o.logs, f));
    if (t == null) { add('OK', `log.${f.replace(/^devnet-|\.log$/g, '')}`, 'no log yet'); continue; }
    const c = scanLog(t, o.logLines);
    const lv = f === 'devnet-tunnel.log' && c.fatal === 0 && c.restart === 0 && c.error / Math.max(1, c.lines) <= 0.3 ? 'OK' : logLevel(c);
    const last = c.lastFatal ?? c.lastError;
    add(lv, `log.${f.replace(/^devnet-|\.log$/g, '')}`, `last ${c.lines} lines: ${c.error} error, ${c.restart} restart, ${c.fatal} fatal${last ? ` | ${last.slice(0, 140)}` : ''}`);
  }

  return { at: now, out, ms, season, procs: procState, postponed, herald: heraldRec, world: W, resolve: resolveRec };
}

export function overallOf(out) {
  const n = { OK: 0, WARN: 0, FAIL: 0 };
  for (const r of out) n[r.level]++;
  return { level: n.FAIL ? 'FAIL' : n.WARN ? 'WARN' : 'OK', n };
}

/** Merge first-seen milestone times into the state file. */
export function mergeState(state, { at, ms, season, procs, postponed, herald, world, resolve }) {
  const s = { ...state, firstSeen: { ...(state.firstSeen ?? {}) }, fromLogs: { ...(state.fromLogs ?? {}) } };
  // the world this state describes, and its CreateSeason time as the chain stores it (timelineText quotes it)
  if (world) s.world = { seasonId: world.seasonId, season: world.season, ...(world.createAt ? { createAt: world.createAt } : {}) };
  if (season?.tCreateMin) s.tCreateMin = season.tCreateMin;
  if (procs) s.procs = { ...(state.procs ?? {}), ...procs };
  // herald-pull-chunk: the archive's newest slot, so the next run can tell "progressing" from "stuck"
  if (herald) s.herald = { ...herald, at: jst(at) };
  // keeper-skip-fix: the provinces' resolved_next sum and when it last grew (keeper.resolve's "not advanced for")
  if (resolve) s.resolve = resolve;
  const seen = (k) => { if (!s.firstSeen[k]) s.firstSeen[k] = jst(at); };
  if (season) {
    seen(`status:${season.statusName}`);
    if (season.status >= 2 && season.genesisTs != null) s.genesisTs = jst(season.genesisTs);
  }
  for (const [k, v] of Object.entries(ms)) if (!s.fromLogs[k]) s.fromLogs[k] = v.at;
  // creation postponed: first run that saw it, and the first run that no longer did
  if (postponed) s.postponed = { since: state.postponed && !state.postponed.until ? state.postponed.since : jst(at), src: postponed.src, reason: postponed.reason };
  else if (state.postponed && !state.postponed.until) s.postponed = { ...state.postponed, until: jst(at) };
  s.lastRun = jst(at);
  return s;
}

/** The CreateSeason time to quote: the chain's t_create_min remembered in the state, else --create-at, else unknown. */
export function createAtOf(state, world = null) {
  if (state.tCreateMin) return { t: state.tCreateMin, src: 't_create_min read from the chain' };
  const t = world?.createAt ?? state.world?.createAt;
  return t ? { t, src: '--create-at' } : null;
}

export function timelineText(state, postponedNow = null, world = null) {
  // a flag / marker seen only now (postponedNow) does not count once the logs in the state show the world being made (stale marker)
  const pp = state.postponed && !state.postponed.until ? state.postponed : (postponedStale(state.fromLogs ?? {}) ? null : postponedNow);
  const L = [`last run ${state.lastRun ?? '-'}`];
  const w = state.world ?? world;
  if (w) L.push(`world season id ${w.seasonId} ${w.season}`);
  const c = createAtOf(state, world);
  const at = c ? `${jst(c.t)} (${c.src})` : 'at a time not known yet (no chain read in this state; --create-at to quote one)';
  if (pp) L.push(`world creation POSTPONED, no world yet (${pp.since ? `first seen ${pp.since} by this monitor; ` : ''}${pp.src}${pp.reason ? `: ${pp.reason}` : ''}); CreateSeason was scheduled to open ${at} — not sent`);
  else L.push(`CreateSeason opens ${at}`);
  if (state.postponed?.until) L.push(`creation was postponed ${state.postponed.since} → ${state.postponed.until} (as seen by this monitor)`);
  for (const [k, v] of Object.entries(state.fromLogs ?? {})) L.push(`log   ${k.padEnd(18)} ${v}`);
  for (const [k, v] of Object.entries(state.firstSeen ?? {})) L.push(`chain ${k.padEnd(18)} first seen ${v} (by this monitor; ±1 poll)`);
  if (state.genesisTs) L.push(`chain genesisTs          ${state.genesisTs}`);
  return L.join('\n');
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.timeline) {
    const st = o.state ? JSON.parse(readText(o.state) ?? '{}') : {};
    let world = null;
    try { world = loadWorld(o); } catch { /* the timeline is the state's; a bad profile only drops the world line */ }
    console.log(timelineText(st, postponedFrom(o, readText), world));
    return 0;
  }
  const r = await runChecks(o);
  const ov = overallOf(r.out);
  const stamp = jst(r.at);
  if (o.json) console.log(JSON.stringify({ at: stamp, overall: ov, checks: r.out }));
  else {
    for (const c of r.out) console.log(`${stamp} ${c.level.padEnd(4)} ${c.key.padEnd(24)} ${c.detail}`);
    console.log(`${stamp} overall ${ov.level} (ok ${ov.n.OK} warn ${ov.n.WARN} fail ${ov.n.FAIL})`);
  }
  if (o.state) {
    const st = mergeState(JSON.parse(readText(o.state) ?? '{}'), r);
    fs.writeFileSync(o.state, JSON.stringify(st, null, 2) + '\n');
  }
  if (o.report) {
    const t = readText(o.report);
    if (t != null) {
      const failing = r.out.filter((c) => c.level === 'FAIL').map((c) => c.key);
      const nt = alertedReport(t, { failing, runAt: stamp, overall: ov.level });
      if (nt !== t) fs.writeFileSync(o.report, nt);
    }
  }
  return ov.level === 'FAIL' ? 2 : ov.level === 'WARN' ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((c) => process.exit(c), (e) => { console.error(`health.mjs: ${e.code === 'HEALTH_CONFIG' || /^(unknown option|--)/.test(e.message ?? '') ? e.message : (e.stack ?? e)}`); process.exit(2); });
}
