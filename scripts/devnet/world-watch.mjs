#!/usr/bin/env node
// world-watch: is THIS world playable right now, and would somebody be told if it were not?
//
//   node scripts/devnet/world-watch.mjs --world 4 --state FILE [options]        one line per check; exit 0 OK, 1 WARN, 2 FAIL
//
// Why it exists: on 2026-12-21 world 4 stopped advancing (the keeper's wallets ran dry) and stood still for days. The herald
// went on answering "Running, ingest ok, no alarm", and health.mjs watches world 3's wallets, by default world 3's ports, and
// calls a world late only after 24 turns. This program is told WHICH world to watch and asks what a player would ask: do turns
// advance, for how many days can the operator still pay, does the public address open. The messages are alert.mjs's work.
//
// Read-only: GETs, four kinds of JSON-RPC reads, file reads. No key, no transaction, starts and stops nothing. No `child_process` on
// purpose (the caller pipes `ps` in, or hands over systemd's states), so its tests run in the key-free CI job.
//
//   --world N|FILE           REQUIRED: worlds/world-N.json (there is no default world: the wrong default hid the freeze)
//   --state FILE             REQUIRED: what the last run saw (written 0600). "Did it advance?" needs two runs
//   --json                   one JSON line, the shape of health.mjs --json (status-view.mjs --health reads it) plus `ja` texts
//   --wallets FILE           {"keeper": ["<address>", …], "relay": […]}: PUBLIC addresses only, at most 12. In it:
//                            `frontier-keeper --config keeper.toml --print-addresses`, the lines with the role "funder"
//   --public-host HOST       the address players open (no scheme) | --public-host-file FILE (a quick tunnel's changing name)
//   --mcp-host HOST          the public MCP | --mcp-env FILE (its settings, mcp-public.env: WYLLS_MCP_PUBLIC_PORT= says where the server
//                            itself is asked on this machine, WYLLS_MCP_PUBLIC_ORIGIN= the public address; ….invalid = it has none)
//   --door-closed FILE       while a person keeps this file, the door is closed on purpose (its first line may say why): that nobody can
//                            open the game is no trouble then, what only players need may be off, and what is wrong with the AI
//                            residents or with the wallet that pays the players' fees can wait. On a server switching the tunnel off
//                            says the same (`systemctl disable --now wylls-tunnel`)
//   --without NAME           (repeat) a program of this world that this machine runs without, by choice (its key in the world file:
//                            residents, tunnel …): it is not missed. When it runs all the same and the door is open, that is a WARN
//   --ps -|FILE              `ps -axo pid=,etime=,command=` (- = stdin): the world's processes, on the Mac
//   --units FILE             `systemctl show …` of the status unit: the world's services, on a server
//   --jobs FILE              the same of what a timer starts there (the hourly backup): how did its last run end?
//   --log NAME=FILE          (repeat) a service log to count refused RPC calls (429) in | --refusals FILE (on a server: root's
//                            extract of the journal, "seconds N" and a "<service> <the words with 429>" line per refusal)
//   --supervisor FILE        the AI residents' supervisor-health.json
//   --judges FILE            the judge's archive (its age is checked)
//   --disk PATH[:WARN:FAIL]  free space there, in GiB (default: beside --state, 15:5)
//   --backups DIR            the directory of the encrypted backups: how old is the newest?
//   --alert-state FILE       alert.mjs's state: is a channel set, did the last message arrive, does somebody outside notice when this machine dies?
//   --rpc-url-env NAME       read the RPC URL from this environment variable (never printed); default the public devnet one
//   --rpc-header-file FILE   one `Name: value` header line for it (never printed)
//   --rpc-fallback-public    read the public endpoint when that one fails
//   --no-rpc                 no JSON-RPC at all (wallets are then not read: WARN)
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CLUSTER_GENESIS, retryAfterMs } from '../../permutation-gateway/src/frontier/rpc-fallback.mjs';
import { parseSystemctlShow, switchedOff } from './production/status-view.mjs';
import { DEFAULT_LIMITS, RANK, backupCheck, blameCheck, canWait, certCheck, channelCheck, clockCheck, closedDoor, closedLine, countRefusals, diskCheck, doorChainCheck, doorCheck, forPlayers, forgotten, forgottenMark, fundsCheck, heartbeatCheck, identityCheck, ingestCheck, jobCheck, jst, judgesCheck, keeperChecks, leftOutLine, marchesCheck, mcpCheck, netError, noAnswer,
  offLine, overallOf, parsePs, processCheck, reachCheck, refusalsCheck, residentsCheck, runsAs, serviceCheck, settlingCheck, strayChecks, turnsCheck } from './world-watch-checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const WORLD_SCHEMA = 'wylls-watch-world-v1';
export const REPORT_SCHEMA = 'wylls-world-watch-v1';
export const PUBLIC_RPC = 'https://api.devnet.solana.com';
/** The JSON-RPC reads the owner allowed for monitoring (approval B5): nothing else is ever sent. */
export const RPC_READS = Object.freeze(['getGenesisHash', 'getSlot', 'getBalance', 'getProgramAccounts']);
/** Turns looked back at for the newest public seed; beyond it "nothing for 16 turns" says enough. */
const LOOK_BACK = 16;
const MAX_WALLETS = 12;
const LOG_CAP = 8 * 1024 * 1024;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
class ConfigError extends Error {}
const refuse = (m) => { throw new ConfigError(m); };
/** A failed RPC read in OUR words. Any other error's text may repeat the URL or a header, so it is never shown. */
class ReadError extends Error {}

// ---------------------------------------------------------------------------------------------------- configuration

/** worlds/world-<n>.json (or a file) + its profile → everything world-watch must know about one world. Devnet only. */
export function loadWorld(which, read = (f) => fs.readFileSync(f, 'utf8')) {
  const file = /^\d+$/.test(String(which)) ? path.join(HERE, 'worlds', `world-${which}.json`) : path.resolve(String(which));
  const parse = (f) => { try { return JSON.parse(read(f)); } catch (e) { return refuse(`cannot read ${path.basename(f)} (${e.code ?? 'not JSON'})`); } };
  const w = parse(file);
  if (w.schema !== WORLD_SCHEMA) refuse(`${path.basename(file)} is not a ${WORLD_SCHEMA} file`);
  const p = parse(path.resolve(path.dirname(file), String(w.profile)));
  if (p.cluster !== 'devnet') refuse(`the profile of ${w.label} names the cluster "${p.cluster}": devnet only`);
  if (!ADDRESS.test(p.programId ?? '')) refuse(`the profile of ${w.label} has no program id`);
  if (Number(p.operator?.seasonId) !== w.world) refuse(`${path.basename(file)} says world ${w.world}, its profile says season ${p.operator?.seasonId}`);
  if (!/^127\.0\.0\.1:\d+$/.test(p.services?.herald?.listen ?? '')) refuse(`the profile of ${w.label} has no loopback herald address`);
  return { ...w, program: p.programId, seasonAddress: w.seasonAddress ?? p.operator.seasonAddress ?? null, regions: Number(p.season?.regions) || 16,
    herald: `http://${p.services.herald.listen}`, limits: { ...DEFAULT_LIMITS, ...(w.limits ?? {}) } };
}

export function parseArgs(argv) {
  const o = { world: null, state: null, json: false, wallets: null, publicHost: null, publicHostFile: null, mcpHost: null, mcpEnv: null, doorClosed: null, without: [], ps: null, units: null, jobs: null, logs: {},
    refusals: null, supervisor: null, judges: null, disk: null, backups: null, alertState: null, rpcUrlEnv: null, rpcHeaderFile: null, rpcFallbackPublic: false, rpc: true };
  const named = { '--world': 'world', '--state': 'state', '--wallets': 'wallets', '--public-host': 'publicHost', '--public-host-file': 'publicHostFile', '--mcp-host': 'mcpHost', '--mcp-env': 'mcpEnv', '--door-closed': 'doorClosed',
    '--ps': 'ps', '--units': 'units', '--jobs': 'jobs', '--refusals': 'refusals', '--supervisor': 'supervisor', '--judges': 'judges', '--disk': 'disk', '--backups': 'backups', '--alert-state': 'alertState', '--rpc-url-env': 'rpcUrlEnv', '--rpc-header-file': 'rpcHeaderFile' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => { const x = argv[++i]; return x === undefined || x.startsWith('--') ? refuse(`${a} needs a value`) : x; };
    if (a in named) o[named[a]] = v();
    else if (a === '--log') { const m = /^([a-z0-9-]+)=(.+)$/.exec(v()); if (!m) refuse('--log needs NAME=FILE'); o.logs[m[1]] = m[2]; }
    else if (a === '--without') o.without.push(v());
    else if (a === '--json') o.json = true;
    else if (a === '--rpc-fallback-public') o.rpcFallbackPublic = true;
    else if (a === '--no-rpc') o.rpc = false;
    else refuse(`unknown argument ${a}`);
  }
  if (!o.world) refuse('--world is required: name the world to watch (4, 3, or a world file)');
  if (!o.state) refuse('--state is required: whether turns advance can only be seen across two runs');
  for (const k of ['publicHost', 'mcpHost']) if (o[k] !== null && !HOST.test(o[k])) refuse(`--${k === 'publicHost' ? 'public-host' : 'mcp-host'} takes a host name only (no https://, no path)`);
  if (o.disk) { const m = /^(\/.*?)(?::(\d+(?:\.\d+)?):(\d+(?:\.\d+)?))?$/.exec(o.disk); if (!m) refuse('--disk takes an absolute path, or PATH:WARN:FAIL in GiB'); o.disk = { path: m[1], ...(m[2] ? { warnGiB: Number(m[2]), failGiB: Number(m[3]) } : {}) }; }
  return o;
}

/** The operator's list of PUBLIC addresses. Anything that looks like a key is refused without being repeated. */
export function readWallets(text, purses) {
  let j; try { j = JSON.parse(text); } catch { return refuse('the wallets file is not JSON'); }
  if (!j || typeof j !== 'object' || Array.isArray(j)) refuse('the wallets file must be {"keeper": ["<address>", …], …}');
  const out = {};
  for (const [k, v] of Object.entries(j)) {
    if (k.startsWith('_')) continue;
    // (one template serves every world: an empty list of a purse this world lacks names nothing)
    if (!purses.includes(k) && Array.isArray(v) && !v.length) continue;
    if (!purses.includes(k)) refuse(`the wallets file names a purse this world does not have (it has: ${purses.join(', ')})`);
    if (!Array.isArray(v) || !v.every((a) => typeof a === 'string' && ADDRESS.test(a))) refuse(`the wallets file: "${k}" must list public addresses (never a key file, never a secret)`);
    out[k] = [...new Set(v)];
  }
  const n = Object.values(out).reduce((a, v) => a + v.length, 0);
  if (n > MAX_WALLETS) refuse(`the wallets file lists ${n} addresses, at most ${MAX_WALLETS}: list the wallets that FILL the pools, not the pool`);
  return out;
}

// ---------------------------------------------------------------------------------------------------- readers

/** At most `n` at a time; keeps the order. */
async function pooled(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

/** GET → {status, body} (JSON when it is JSON), or {error}. Never follows a redirect: a moved page is not the page. */
async function get(fetch, url, { seconds, signal } = {}) {
  const t0 = Date.now();
  try {
    const signals = [AbortSignal.timeout(seconds * 1000), signal].filter(Boolean);
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.any(signals) });
    const text = await r.text();
    let body = null; try { body = JSON.parse(text); } catch { /* a page */ }
    return { status: r.status, ok: r.status === 200, body, html: /<html/i.test(text), ms: Date.now() - t0 };
  } catch (error) { return { error }; }
}

/** Everything the herald knows about the turns, in one pass over its public routes (loopback; bounded to 45 s in all). */
export async function readHerald(world, { fetch, now }) {
  const signal = AbortSignal.timeout(45_000);
  const at = (p, seconds = 8) => get(fetch, `${world.herald}${p}`, { seconds, signal });
  const season = await at('/h/season');
  if (season.error || !season.ok || !season.body?.genesisTs) return { season: null, why: season.body?.code === 'NoSeasonYet' ? { en: 'it has no season yet', ja: 'まだ世界を読み込んでいません' } : noAnswer(season, 8) };
  const status = (await at('/h/status')).body;
  const rings = ((await at('/h/world')).body?.rings ?? []).map((r) => r.d);
  const land = (await pooled(rings, 8, async (d) => (await at(`/h/world/ring/${d}`)).body?.provinces ?? null));
  const all = land.filter(Boolean).flat();
  const nexts = {};
  let unread = land.filter((x) => x === null).length;
  await pooled(all, 8, async ({ p, q }) => {
    const r = await at(`/h/province/${p},${q}/latest`);
    if (r.ok && Number.isInteger(r.body?.bell)) nexts[`${p},${q}`] = r.body.bell;
    else if (r.status !== 404) unread += 1; // 404 = open, but no turn of it was ever settled: nothing to compare yet
  });
  const clock = Math.floor((now - season.body.genesisTs) / season.body.bellSecs);
  const lookedBack = Math.max(0, Math.min(LOOK_BACK, clock + 1));
  const posted = season.body.statusName !== 'Running' || lookedBack === 0 ? [] : await pooled(Array.from({ length: world.regions }, (_, r) => r), 8, async (r) => {
    for (let b = clock; b > clock - lookedBack; b--) {
      const a = await at(`/h/bell/${b}/region/${r}`);
      if (a.ok) return b;
      if (a.status !== 404) { unread += 1; return undefined; } // 404 = not posted; anything else says nothing about the region
    }
    return null;
  });
  return { season: season.body, status, nexts, posted: posted.filter((x) => x !== undefined), lookedBack, clock, unread };
}

/** A paced, read-only devnet RPC: allowed methods only, genesis checked first, ≥ 1 s between calls, one wait on a 429. `heard` gets the time (unix seconds) written in each answer. */
export function createReader({ url, header = null, fetch, sleep, gapMs = 1000, heard = () => {} }) {
  let id = 0, last = 0, known = false;
  async function once(method, params) {
    const wait = last + gapMs - Date.now();
    if (last && wait > 0) await sleep(wait);
    last = Date.now();
    const r = await fetch(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json', ...(header ?? {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
    const at = Date.parse(r.headers?.get?.('date') ?? ''); if (Number.isFinite(at)) heard(Math.floor(at / 1000));
    if (r.status === 429) return { retry: Math.min(retryAfterMs(r.headers?.get?.('retry-after')) ?? 5000, 12_000) };
    if (r.status !== 200) throw new ReadError(`HTTP ${r.status}`);
    const j = await r.json();
    if (j.error) throw new ReadError(`RPC error ${Number(j.error.code)}`);
    return { result: j.result };
  }
  return async function call(method, params = []) {
    if (!RPC_READS.includes(method)) throw new ReadError(`${method} is not one of the reads allowed for monitoring`);
    if (!known) { known = true; const g = await call('getGenesisHash').catch((e) => { known = false; throw e; }); if (g !== CLUSTER_GENESIS.devnet) { known = false; throw new ReadError('this RPC does not serve devnet'); } }
    let r = await once(method, params);
    if (r.retry !== undefined) { await sleep(r.retry); r = await once(method, params); }
    if (r.retry !== undefined) throw new ReadError('refused (429)');
    return r.result;
  };
}

/** resolved_next of every province of the season, from the chain (one getProgramAccounts, 4 bytes each). */
export async function chainNexts(call, program, seasonId) {
  const id = Buffer.alloc(8); id.writeBigUInt64LE(BigInt(seasonId));
  const rows = await call('getProgramAccounts', [program, { encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 72, length: 4 },
    filters: [{ memcmp: { offset: 0, bytes: Buffer.from('PSF1PROV').toString('base64'), encoding: 'base64' } }, { memcmp: { offset: 8, bytes: id.toString('base64'), encoding: 'base64' } }] }]);
  return (rows ?? []).map((a) => Buffer.from(a.account.data[0], 'base64').readUInt32LE(0));
}

/** The certificate a browser would get from host:443. */
export const certOf = (host, port = 443) => new Promise((resolve) => {
  const s = tls.connect({ host, port, servername: host, rejectUnauthorized: false, timeout: 10_000 }, () => {
    const c = s.getPeerCertificate();
    resolve(c?.valid_to ? { validTo: Date.parse(c.valid_to), authorized: s.authorized, reason: s.authorizationError ? String(s.authorizationError.code ?? s.authorizationError) : null } : { error: 'no certificate' });
    s.end();
  });
  s.on('timeout', () => { resolve({ error: 'timeout' }); s.destroy(); });
  s.on('error', (e) => resolve({ error: e.code ?? 'error' }));
});

/** The part of a log written since `prev` = {ino, size} (at most the last 8 MiB of it). First sight: nothing yet. */
export function logGrowth(file, prev) {
  const fd = fs.openSync(file, 'r');
  try {
    const st = fs.fstatSync(fd);
    const rec = { ino: st.ino, size: st.size };
    if (!prev) return { text: '', rec };
    const from = Math.max(prev.ino === st.ino && prev.size <= st.size ? prev.size : 0, st.size - LOG_CAP);
    const buf = Buffer.alloc(st.size - from);
    const n = fs.readSync(fd, buf, 0, buf.length, from);
    return { text: buf.toString('latin1', 0, n), rec };
  } finally { fs.closeSync(fd); }
}

// ---------------------------------------------------------------------------------------------------- one run

const IO = {
  fetch: (...a) => globalThis.fetch(...a), now: () => Math.floor(Date.now() / 1000), read: (f) => fs.readFileSync(f === '-' ? 0 : f, 'utf8'),
  mtime: (f) => fs.statSync(f).mtimeMs / 1000, newest: (d) => { const t = fs.readdirSync(d).filter((f) => /^wylls-w\d+-.*\.tar\.cms$/.test(f)).map((f) => fs.statSync(path.join(d, f)).mtimeMs / 1000); return t.length ? Math.max(...t) : null; }, free: (p) => { const s = fs.statfsSync(p); return s.bavail * s.bsize; }, cert: certOf,
  sleep: (ms) => new Promise((r) => { setTimeout(r, ms); }), env: process.env,
};

const line = (level, key, detail, ja) => ({ level, key, detail, ja });

/** Money and "who is late": the only part that asks the chain. `w` = worldPart()'s answer; its `late`: does the herald look late? `shut` = the door is closed on purpose. */
async function chainPart(o, world, w, prev, now, x, shut) {
  const checks = [], sols = {}, funds = { ...(prev?.funds ?? {}) }, { h, late } = w;
  let purses = {}, clock = null;
  // a mistake in this file must not blind the rest of the watch: it is a failure of its own
  if (o.wallets) try { purses = readWallets(x.read(o.wallets), world.funds.map((f) => f.key)); } catch (e) { checks.push(line('FAIL', 'funds.list', e instanceof ConfigError ? e.message : `cannot read the wallets file (${e.code ?? 'error'})`, '見張る財布の一覧が読めません')); }
  if (o.rpc) {
    const own = o.rpcUrlEnv ? x.env[o.rpcUrlEnv] : null;
    const urls = [own || PUBLIC_RPC, ...(own && o.rpcFallbackPublic ? [PUBLIC_RPC] : [])];
    let trouble = null, blame = null;
    for (const [i, url] of urls.entries()) {
      let u; try { u = new URL(url); } catch { u = null; }
      if (!u || u.protocol !== 'https:' || /mainnet|testnet/i.test(u.host)) { trouble = 'its URL is not an https devnet address'; continue; }
      try {
        const m = i === 0 && own && o.rpcHeaderFile ? /^([A-Za-z0-9-]+):\s*(\S.*)$/.exec(x.read(o.rpcHeaderFile).trim()) : null;
        const call = createReader({ url, header: m ? { [m[1]]: m[2] } : null, fetch: x.fetch, sleep: x.sleep, gapMs: x.gapMs, heard: (outside) => { clock ??= { own: x.now(), outside }; } });
        for (const [k, list] of Object.entries(purses)) if (!sols[k]) {
          const v = [];
          for (const w of list) { const n = (await call('getBalance', [w]))?.value; if (!Number.isFinite(n)) throw new ReadError('no balance in the answer'); v.push(n / 1e9); }
          sols[k] = v;
        }
        if (late) blame = blameCheck({ chainNexts: await chainNexts(call, world.program, world.world), heraldNexts: Object.values(h.nexts), clock: h.clock, limits: world.limits.turns });
        else if (!Object.keys(purses).length) await call('getSlot');
        checks.push(line(i ? 'WARN' : 'OK', 'rpc.answer', i ? `the dedicated RPC failed (${trouble}); the public one answered` : own || !o.rpcUrlEnv ? 'the RPC answers' : `the RPC answers (${o.rpcUrlEnv} is not set: the public one)`, i ? '専用RPCが失敗し、公開RPCで読みました' : 'チェーンの窓口は答えています'));
        trouble = null;
        break;
      } catch (e) { trouble = e instanceof ReadError ? e.message : netError(e, 20).en; }
    }
    if (trouble) checks.push(line('WARN', 'rpc.answer', `the chain could not be read: ${trouble}`, 'チェーンの窓口（RPC）から読めませんでした'));
    if (blame) checks.push(blame); else if (h.season && late === false) checks.push(line('OK', 'turns.cause', 'no turn is late: no cause to look for', '遅れているターンはありません'));
  }
  // The keeper counts the days of its money itself (funds.pools), with the turns that it is behind and the rent that comes back. When it says
  // them, those of its purse can only warn; and what a catch-up takes in hours is not what a day costs: the readings begin anew after it
  const own = h.status?.keeper, says = own?.report === 'fresh' && Number.isFinite(own.funding?.daysLeft);
  for (const f of world.funds) {
    const counted = f.key === 'keeper' && says;
    const r = fundsCheck({ spec: f, wallets: purses[f.key], sols: sols[f.key], seen: counted && w.catching ? null : funds[f.key] ?? null, counted, now, limits: world.limits.days });
    funds[f.key] = r.seen;
    checks.push(shut && forPlayers(f.key) ? canWait(r.check) : r.check);
  }
  return { checks, funds, clock: clock && clockCheck({ ...clock, limits: world.limits.clockMin }) };
}

/** The world as its own herald shows it, and the door behind it. `off` = what does not run because the door is closed on purpose. */
async function worldPart(world, prev, now, x, off) {
  const h = await readHerald(world, { fetch: x.fetch, now });
  if (!h.season) return { h, late: false, turns: prev?.turns ?? null, checks: [line('FAIL', 'herald.answer', `the herald of ${world.label} does not answer: ${h.why.en}`, `${world.label}の画面用サーバーが答えません: ${h.why.ja}`)] };
  const id = identityCheck({ season: h.season, program: world.program, seasonAddress: world.seasonAddress, label: world.label });
  // another world's turns say nothing about this one
  if (id.level !== 'OK') return { h, late: false, turns: prev?.turns ?? null, checks: [id] };
  const t = turnsCheck({ season: h.season, nexts: h.nexts, posted: h.posted, lookedBack: h.lookedBack, prev: prev?.turns ?? null, now, limits: world.limits.turns });
  const lost = marchesCheck({ status: h.status, prev: prev?.marches ?? null, now }), late = t.checks.some((c) => c.level !== 'OK');
  const checks = [id, ingestCheck(h.status, now), ...t.checks, settlingCheck(h.status, late), ...keeperChecks(h.status, world.limits.days), lost.check].filter(Boolean);
  if (h.unread > 0 && !checks.some((c) => c.key === 'turns.read')) checks.push(line('WARN', 'turns.read', `${h.unread} of the herald's land and seed pages gave no answer this time`, `画面用サーバーの土地や乱数のページのうち${h.unread}件が読めませんでした`));
  // the players' door (herald → gateway): does it answer, can a newcomer start for free now, and does it still reach the chain?
  const door = off.has('gateway') ? offLine('gateway.answer', 'the gateway', '命令の受付（ゲートウェイ）') : doorCheck({ r: await get(x.fetch, `${world.herald}/gw/f/sponsor/join`, { seconds: 10 }), free: world.freeStart, now });
  checks.push(door);
  let doorChain = prev?.door ?? null;
  if (door.level !== 'FAIL' && !door.meant) { const c = doorChainCheck({ r: await get(x.fetch, `${world.herald}/gw/f/relay`, { seconds: 15 }), prev: doorChain, now }); checks.push(c.check); doorChain = c.rec; }
  // (late: null = it is catching up. Nobody needs to ask whose fault it is, and the repair needs the RPC for itself)
  return { h, late: t.catching ? null : late, catching: !!t.catching, turns: t.rec, door: doorChain, marches: lost.rec, checks };
}

/** A public-host file holds what the herald's --public-host takes, "127.0.0.1,name.example": the first name that is not this machine. */
export const publicName = (text) => String(text).split(/[,\s]+/).map((s) => s.replace(/^https?:\/\//i, '').replace(/[/:].*$/, '')).find((s) => s && !/^(localhost$|127\.|\[)/i.test(s)) ?? '';

/** What a stranger sees: the public page, the world behind it, the MCP, the certificates. `shut` = the door is closed on purpose, `off` = what does not run because of it. → {checks, voided} */
async function publicPart(o, world, now, x, { shut, off }) {
  const checks = []; let voided = null;
  const named = (file, key, ja) => { try { return x.read(file); } catch (e) { checks.push(line('FAIL', key, `cannot read ${path.basename(file)} (${e.code ?? 'error'})`, `${ja}のファイルが読めません`)); return null; } };
  const page = async (host) => {
    if (!HOST.test(host)) { checks.push(line('FAIL', 'public.page', 'the public address is empty or not a host name: there is no way in', '公開アドレスが空です。外から入れません')); return; }
    // the game itself, where the herald's `/` sends a visitor (server.rs GAME_HOME)
    const url = `https://${host}/frontier/frontier/`;
    const r = await get(x.fetch, url, { seconds: 15 });
    if (shut && r.ok && r.html && forgotten(shut, now)) { checks.push(forgottenMark(shut)); voided = shut.at; shut = null; }
    if (shut) { checks.push(closedLine('public.page', shut)); return; }
    if (r.ok && !r.html) checks.push(line('FAIL', 'public.page', `the public page ${url} answers, but not with the game's page`, '公開アドレスは答えますが、ゲームのページではありません'));
    else checks.push(reachCheck({ key: 'public.page', name: 'the public page', ja: '公開ページ', url, r }));
    if (r.error) return;
    const s = await get(x.fetch, `https://${host}/h/season`, { seconds: 15 });
    const right = s.ok && s.body?.programId === world.program && (!world.seasonAddress || s.body.seasonAddress === world.seasonAddress);
    checks.push(line(right ? 'OK' : 'FAIL', 'public.world', right ? `the public address serves ${world.label}` : `the public address does NOT serve ${world.label} (${s.error ? netError(s.error, 15).en : s.ok ? 'another world' : `HTTP ${s.status}`})`, right ? `公開ページは${world.label}につながっています` : `公開アドレスの先が${world.label}ではありません`));
    checks.push(certCheck({ host, cert: await x.cert(host), now, limits: world.limits.certDays }));
  };
  const mcp = async (host) => {
    // the server answers a GET with 405 "POST only": that IS its sign of life (a dead tunnel gives 502 or 530)
    const r = await get(x.fetch, `https://${host}/public/mcp`, { seconds: 15 });
    checks.push(reachCheck({ key: 'public.mcp', name: 'the public MCP', ja: 'AI用の接続口（MCP）', url: `https://${host}/public/mcp`, r: { ...r, ok: r.status === 405 } }));
    if (!r.error && host !== o.publicHost) checks.push({ ...certCheck({ host, cert: await x.cert(host), now, limits: world.limits.certDays }), key: 'public.mcp-cert' });
  };
  if (o.publicHost) await page(o.publicHost);
  else if (o.publicHostFile) {
    // (the tunnel writes this file: while the door is closed there need be no address in it, and not even the file)
    let known = null; if (shut) try { known = publicName(x.read(o.publicHostFile)); } catch { /* no address */ }
    const t = shut && !known ? null : named(o.publicHostFile, 'public.page', '公開アドレス');
    if (t !== null) await page(publicName(t)); else if (shut) checks.push(closedLine('public.page', shut));
  }
  else if (shut) checks.push(closedLine('public.page', shut));
  else checks.push(line('WARN', 'public.page', 'no public address given: whether strangers can open the game is not checked', '公開アドレスの指定がなく、外から開けるか確認していません'));
  if (o.mcpHost) await (shut ? checks.push(closedLine('public.mcp', shut)) : mcp(o.mcpHost));
  else if (o.mcpEnv) {
    const t = named(o.mcpEnv, 'public.mcp', 'MCPの設定');
    const host = t === null ? null : /^WYLLS_MCP_PUBLIC_ORIGIN=https:\/\/([^/\s]+)\s*$/m.exec(t)?.[1] ?? '';
    // the server itself first: dead, its public address is dead too, and that is one trouble, not two. (No port there: none is guessed.)
    const port = /^WYLLS_MCP_PUBLIC_PORT=(\d{1,5})\s*$/m.exec(t ?? '')?.[1], open = !/(^|\.)invalid$/i.test(host ?? '');
    const r = port && !off.has('mcp') ? await get(x.fetch, `http://127.0.0.1:${port}/public/mcp`, { seconds: 8 }) : null;
    // (on a Mac no list says whether it runs: a port where nothing listens does)
    const own = off.has('mcp') || (shut && r?.error?.cause?.code === 'ECONNREFUSED') ? offLine('mcp.answer', 'the MCP server', 'AI用の接続口（MCP）') : r && mcpCheck({ r, open }); if (own) checks.push(own);
    if (host !== null && open && own?.level !== 'FAIL') { if (shut) checks.push(closedLine('public.mcp', shut)); else if (HOST.test(host)) await mcp(host); else checks.push(line('FAIL', 'public.mcp', 'WYLLS_MCP_PUBLIC_ORIGIN is not https://<host>', 'MCPの公開アドレスの設定が正しくありません')); }
  }
  return { checks, voided };
}

/** This machine: refused RPC calls, processes or services, residents, judges, free space, the alert channel; and whether the door is closed on purpose (`shut`, `off`: publicPart). */
function machinePart(o, world, prev, now, x) {
  const L = world.limits, checks = [], logs = { ...(prev?.logs ?? {}) }, processes = { ...(prev?.processes ?? {}) }, jobs = { ...(prev?.jobs ?? {}) }, services = { ...(prev?.services ?? {}) };
  let residents = prev?.residents ?? null;
  const named = (file, key, ja, level = 'FAIL') => { try { return x.read(file); } catch (e) { checks.push(line(level, key, `cannot read ${file === '-' ? 'stdin' : path.basename(file)} (${e.code ?? 'error'})`, `${ja}が読めません`)); return null; } };
  /** A list of systemd's states, or null. */
  const states = (file, key, ja) => { const t = file && named(file, key, ja); return typeof t === 'string' ? parseSystemctlShow(t) : null; };
  const units = states(o.units, 'service.list', 'サービスの一覧'), off = new Set(), left = new Set(o.without);
  let mark = null;
  if (o.doorClosed) try { mark = { at: x.mtime(o.doorClosed), why: x.read(o.doorClosed).split('\n')[0].replace(/[\p{C}]/gu, ' ').trim().slice(0, 100) }; } catch (e) { if (e.code !== 'ENOENT') checks.push(line('WARN', 'public.door', `cannot read ${path.basename(o.doorClosed)} (${e.code ?? 'error'}): it is not known whether the door is closed on purpose`, '「入口はわざと閉めてある」という印が読めません')); }
  if (mark && mark.at === prev?.voided) { checks.push(forgottenMark(mark)); mark = null; }
  const shut = closedDoor({ mark, tunnel: units?.find((u) => switchedOff(u) && u.Id === world.units?.find((s) => s.key === 'tunnel')?.unit) });
  const seen = (spec, c) => { if (c.meant) off.add(spec.key); checks.push(c); };
  /** Those of `specs` that are asked for. The others are left out by choice (`runs`: does this one run all the same?); their record goes too, or their return would look like a restart. */
  const asked = (specs, kind, records, runs) => (specs ?? []).filter((s) => { if (!left.has(s.key)) return true; records[s.key] = null; checks.push(leftOutLine(`${kind}.${s.key}`, s.label ?? s.unit, s.ja, { runs: runs(s), shut: !!shut })); return false; });
  const counts = {};
  let span = prev?.logs && Object.keys(prev.logs).length ? now - prev.at : null;
  for (const [name, file] of Object.entries(o.logs)) try { const g = logGrowth(file, prev?.logs?.[name]); counts[name] = countRefusals(g.text); logs[name] = g.rec; } catch (e) { checks.push(line('WARN', `log.${name}`, `cannot read the ${name} log (${e.code ?? 'error'})`, `${name}の記録が読めません`)); }
  if (o.refusals) {
    const t = named(o.refusals, 'rpc.refusals.read', 'RPCに断られた回数の記録', 'WARN') ?? '';
    span = Number(/^seconds (\d+)$/m.exec(t)?.[1] ?? 0) || null;
    for (const [, name, what] of t.matchAll(/^([a-z0-9-]+)(?: (.*))?$/gm)) if (name !== 'seconds') counts[name] = (counts[name] ?? 0) + countRefusals(what ?? '');
    if (t && !span) checks.push(line('WARN', 'rpc.refusals.read', 'the journal could not be read: refused RPC calls are not counted', 'サーバーの記録（journal）が読めず、RPCに断られた回数を数えられません'));
  }
  if (o.refusals || Object.keys(o.logs).length) checks.push(refusalsCheck({ counts, seconds: span, limits: L.refusalsPerHour }));
  if (o.ps) { const t = named(o.ps, 'process.list', '動いているプログラムの一覧'), procs = t === null ? null : parsePs(t); if (procs) for (const spec of asked(world.processes, 'process', processes, (s) => runsAs(s, procs).length > 0)) { const r = processCheck({ spec, procs, prev: processes[spec.key] ?? null, now, shut: !!shut, limits: L }); processes[spec.key] = r.rec; seen(spec, r.check); } }
  // each unit the world names, and any other that failed
  if (units) { for (const spec of asked(world.units, 'service', services, (s) => units.some((u) => u.Id === s.unit && u.ActiveState === 'active'))) { const r = serviceCheck({ spec, units, prev: services[spec.key] ?? null, now, shut: !!shut, limits: L }); services[spec.key] = r.rec; seen(spec, r.check); } checks.push(...strayChecks(units, world.units ?? [])); }
  const ended = states(o.jobs, 'job.list', '決まった時刻に動く仕事の一覧');
  if (ended) { for (const spec of world.jobs ?? []) { const r = jobCheck({ spec, units: ended, prev: jobs[spec.key] ?? null }); jobs[spec.key] = r.rec; checks.push(r.check); } checks.push(...strayChecks(ended, world.jobs ?? [])); }
  if (!o.jobs && o.units && world.jobs?.length) checks.push(line('WARN', 'job.list', `nothing says how the last run of ${world.jobs.map((j) => j.unit).join(', ')} ended (--jobs): a failure there is told to nobody`, '決まった時刻に動く仕事（バックアップなど）が失敗しても、見張りには分かりません'));
  if (left.has('residents')) { residents = null; checks.push(leftOutLine('residents.act', 'the AI residents\' supervisor', 'AI住民の見張り役')); }
  else if (o.supervisor && off.has('residents')) { residents = null; checks.push(offLine('residents.act', 'the AI residents\' supervisor', 'AI住民の見張り役')); }
  else if (o.supervisor) { let s = null; try { s = JSON.parse(x.read(o.supervisor)); } catch { /* residentsCheck says so */ } const r = residentsCheck({ summary: s, prev: residents, now, limits: L.quietMin, staleMin: L.supervisorStaleMin }); residents = r.rec; checks.push(shut ? canWait(r.check) : r.check); }
  if (o.judges) { let m = null; try { m = x.mtime(o.judges); } catch { /* judgesCheck says so */ } checks.push(judgesCheck({ mtime: m, now, limits: L.judgeMin })); }
  const disk = o.disk ?? { path: path.dirname(path.resolve(o.state)) };
  try { checks.push(diskCheck({ bytes: x.free(disk.path), limits: { ...L.disk, ...(disk.warnGiB !== undefined ? { warnGiB: disk.warnGiB, failGiB: disk.failGiB } : {}) } })); } catch (e) { checks.push(line('WARN', 'disk.free', `free space not read (${e.code ?? 'error'})`, '空き容量を確認できません')); }
  if (o.backups) try { let t = null; try { t = x.newest(o.backups); } catch (e) { if (e.code !== 'ENOENT') throw e; } checks.push(backupCheck({ mtime: t, now, limits: L.backupHours })); } catch (e) { checks.push(line('WARN', 'backup', `the backups' directory cannot be read (${e.code ?? 'error'})`, '控え（バックアップ）の置き場所が読めません')); }
  if (o.alertState) { let a = null; try { a = JSON.parse(x.read(o.alertState)); } catch { /* it never ran */ } checks.push(...[channelCheck, heartbeatCheck].map((f) => f(a, prev?.at ?? null)).filter(Boolean)); }
  return { checks, logs, processes, jobs, services, residents, shut, off };
}

/** One look at the world. `prev` = the last run's state (null: first run). → {report, state} */
export async function watch(o, world, prev = null, io = {}) {
  const x = { ...IO, ...io };
  const now = x.now();
  // (a wrong name would only seem to be left out)
  const names = new Set([...(world.processes ?? []), ...(world.units ?? [])].map((s) => s.key)), odd = o.without.find((k) => !names.has(k));
  if (odd !== undefined) refuse(`--without ${odd}: ${world.label} has no such program (it has: ${[...names].join(', ')})`);
  const m = machinePart(o, world, prev, now, x);
  const [[w, c], pub] = await Promise.all([
    worldPart(world, prev, now, x, m.off).then(async (r) => [r, await chainPart(o, world, r, prev, now, x, m.shut)]),
    publicPart(o, world, now, x, m),
  ]);
  // (the clock first: when it is wrong, the lines below it may be)
  const checks = [...(c.clock ? [c.clock] : []), ...w.checks, ...c.checks, ...pub.checks, ...m.checks];
  return { report: { schema: REPORT_SCHEMA, at: jst(now), world: world.world, label: world.label, overall: overallOf(checks), checks },
    state: { schema: REPORT_SCHEMA, world: world.world, at: now, turns: w.turns, door: w.door ?? prev?.door ?? null, marches: w.marches ?? prev?.marches ?? null, funds: c.funds, logs: m.logs, processes: m.processes, jobs: m.jobs, services: m.services, residents: m.residents, voided: pub.voided ?? prev?.voided ?? null } };
}

/** The last run's state, or null. Another world's file is refused: comparing two worlds would hide a stall. */
export function readState(file, world, read = (f) => fs.readFileSync(f, 'utf8')) {
  let t; try { t = read(file); } catch (e) { return e.code === 'ENOENT' ? null : refuse(`cannot read the state file (${e.code})`); }
  let s; try { s = JSON.parse(t); } catch { return null; } // half a file: start again rather than never run
  if (s?.schema !== REPORT_SCHEMA) return null;
  if (s.world !== world.world) refuse(`the state file belongs to world ${s.world}, not to ${world.label}: give each world its own --state`);
  return s;
}

export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const tmp = `${file}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// (realpath: a server starts this through the link /opt/wylls/current, and import.meta.url is always the real path)
if (process.argv[1] && [process.argv[1], realPath(process.argv[1])].some((p) => import.meta.url === pathToFileURL(p).href)) {
  try {
    const o = parseArgs(process.argv.slice(2));
    const world = loadWorld(o.world);
    const { report, state } = await watch(o, world, readState(o.state, world));
    // (a full disk must not silence the watch: it still says what it saw)
    try { writeAtomic(o.state, `${JSON.stringify(state)}\n`); } catch (e) { report.checks.push(line('FAIL', 'watch.state', `cannot write the memory file (${e.code ?? 'error'}): the next run cannot tell whether turns advance`, `見張りの記録を保存できません（${e.code ?? 'error'}）。次の確認で、ターンが進んだか分かりません`)); report.overall = overallOf(report.checks); }
    if (o.json) console.log(JSON.stringify(report));
    else { for (const c of report.checks) console.log(`${c.level.padEnd(4)} ${c.key}  ${c.detail}`); console.log(`${report.at}  ${report.label}: overall ${report.overall.level} (${report.overall.n.OK} ok, ${report.overall.n.WARN} warn, ${report.overall.n.FAIL} fail)`); }
    process.exitCode = RANK[report.overall.level];
  } catch (e) {
    // (a bug: its text is needed, but an address in it may be secret)
    console.error(`world-watch: ${e instanceof ConfigError ? e.message : String(e?.stack ?? e).replace(/\b(https?|wss?):\/\/\S+/g, '$1://…')}`);
    process.exitCode = 2;
  }
}
function realPath(p) { try { return fs.realpathSync(p); } catch { return p; } }
