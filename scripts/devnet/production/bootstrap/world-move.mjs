#!/usr/bin/env node
// world-move: World 4 onto the server, step by step (PRODUCTION-VPS-RUNBOOK.md §6, §11), and back again. After harden.sh and
// install.sh. Every step says what it would do; it does it only with --go. Every step may be run again: what is done is left alone.
//
//   world-move.mjs settings --commit C [--world-host H --mcp-host M --tunnel-id U --ruleset-hash X]     (install.sh runs this)
//        fills the settings files, makes the gateway's operator token, writes the server's keeper.toml from rpc.env, checks all of it
//   world-move.mjs cutover history --from DIR     the world's history, as the old machine's herald has it (README, step 9), goes to its place
//   world-move.mjs cutover history                yes or no: does the herald here know the world from its first transaction on, to this moment?
//   world-move.mjs cutover readers --commit C     the release becomes `current`, the herald starts and reads what is new on the chain
//   world-move.mjs cutover state --from BUNDLE    the last copy from the old machine goes to its places (state-backup.mjs makes it)
//   world-move.mjs cutover writers --old-machine-stopped     keeper → judges → gateway → MCP → AI residents, each proven before the next
//   world-move.mjs cutover public                 nginx, the watch, the first backup, then the tunnel: from here strangers come in
//   world-move.mjs back                           stops everything that writes or lets people in, so that the old machine may start again
//   world-move.mjs where                          what is done and what runs, and whether the door is open
//
//   --restore (with `cutover state`)  BUNDLE is a backup, not the last copy of a move: it may be old
//             (with `cutover writers`)  the copy that lies here is old, and nothing has run on the old machine since it was taken
//   --put-aside   (with `cutover state`) state that is there already is moved to /var/lib/wylls/put-aside-<time>/ first; nothing is deleted
//   --without-residents               this server runs no AI residents
//   --wait-s N   how long a service may take to answer (default 60; the herald's first look at the season: 300)
//
// THE RULE behind the order: never two keepers, two gateways or two teams of residents with the same wallets. Two things guard it:
// the bundle says its writers were stopped when it was taken (pack --last looks at the processes), and a person says it again.
// A release that is replaced by a newer one on the same server is vps-release.mjs activate / rollback, not this.
//
// Rehearsal: --root DIR --systemctl CMD, as vps-release.mjs; --port-shift N asks the services N ports higher (only with --root,
// and there it must be given: without it a step would ask the services that run on this machine).
// DEVNET ONLY. No secret is printed; the only secret made here is the operator token.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OLD_PAUSE, validateConfig } from '../../ai-supervisor-lib.mjs';
import { holes } from '../../alert.mjs';
import { keeperChecks } from '../../world-watch-checks.mjs';
import { loadWorld } from '../../world-watch.mjs';
import { check as edgeCheck, programDirs } from '../edge/edge-check.mjs';
import { keeperKnows } from '../release-files.mjs';
import { activate, context, currentRelease, heraldPatience, HISTORY, listFiles, parseEnv, preflight, sha256File } from '../vps-release.mjs';
import { anotherCopy, answersProblems, bundleProblems, FILL, fillText, historyGap, historyMissing, historyOf, KEEPER_HEAD, keeperForServer, notReadYet, ORDER, parseBundleSums, residentsForServer, rpcOnly, sendProblems, servicePort, settledSince, startsFrom, STATE, STATE_DIRS, STOP_ORDER, triedBefore } from './move-lib.mjs';

const PROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORLD = 4, CRED = '/etc/wylls/credentials', DONE = '/etc/wylls/move.json', HERALD = '/var/lib/wylls/herald';
const stop = (m) => { throw Object.assign(new Error(m), { code: 'MOVE' }); };
const readOr = (f, or = null) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return or; throw e; } };

/** Move, also from one file system to another (/etc and /var may be two): the copy is whole before the original goes. */
function moveAway(from, to) { try { fs.renameSync(from, to); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true }); fs.rmSync(from, { recursive: true }); } }

/** What is there already is moved to a directory of its own under /var/lib/wylls; nothing is deleted. */
function putAside(t, o, list) {
  if (!list.length) return;
  const to = `/var/lib/wylls/put-aside-${new Date().toISOString().replace(/[-:.]/g, '')}`;
  if (o.go) { fs.mkdirSync(t.ctx.p(to), { mode: 0o700 }); for (const abs of list) moveAway(t.ctx.p(abs), t.ctx.p(`${to}/${abs.slice(1).replaceAll('/', '_')}`)); }
  t.say(o.go ? 'OK' : 'PLAN', 'aside', `${list.length} files and directories moved to ${to}`);
}

export function tools(o) {
  const ctx = context({ ...o, world: WORLD, dryRun: !o.go }), real = ctx.root === '/';
  if (o.portShift && real) stop('--port-shift is for a rehearsal under --root');
  if (o.go && real && process.getuid() !== 0) stop('run it as root (sudo)');
  const ids = new Map();
  const id = (flag, name) => { const k = `${flag}${name}`; if (!ids.has(k)) { const r = spawnSync(flag === '-g' ? 'getent' : 'id', flag === '-g' ? ['group', name] : ['-u', name], { encoding: 'utf8' }); const n = flag === '-g' ? r.stdout?.split(':')[2] : r.stdout; if (r.status !== 0 || !/^\d+$/.test(String(n).trim())) stop(`the ${flag === '-g' ? 'group' : 'user'} ${name} does not exist: run harden.sh`); ids.set(k, Number(n)); } return ids.get(k); };
  const own = (f, user, group) => { if (real) fs.chownSync(f, id('-u', user), id('-g', group)); };
  /** One file, whole or not at all (a new file renamed into place), with its owner and mode before it has its name. */
  const put = (abs, data, { user = 'root', group = 'wylls', mode = 0o640 } = {}) => {
    if (!o.go) { ctx.say('PLAN', 'write', abs); return; }
    const f = ctx.p(abs), tmp = `${f}.new-${process.pid}`;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    try { fs.writeFileSync(tmp, data, { mode: 0o600, flag: 'wx' }); own(tmp, user, group); fs.chmodSync(tmp, mode); fs.renameSync(tmp, f); } finally { fs.rmSync(tmp, { force: true }); }
    ctx.say('OK', 'write', abs);
  };
  const dir = (abs, user, group, mode) => { if (!o.go) return; const d = ctx.p(abs); fs.mkdirSync(d, { recursive: true, mode }); own(d, user, group); fs.chmodSync(d, mode); };
  const read = (abs) => readOr(ctx.p(abs));
  const env = parseEnv(read('/etc/wylls/world.env') ?? '');
  const world = loadWorld(WORLD);
  const port = (k) => { const n = Number(env[k]); if (!(n > 0)) stop(`/etc/wylls/world.env has no ${k}: run install.sh`); return n; };
  /** GET/POST on loopback → {status, body} | {status: 0}. Never follows a redirect, never waits more than 5 s. */
  const ask = (p, url, { method = 'GET', headers = {}, body } = {}) => new Promise((done) => {
    const req = http.request({ host: '127.0.0.1', port: servicePort(p, { real, portShift: o.portShift }), path: url, method, headers, timeout: 5000 }, (r) => { let t = ''; r.setEncoding('utf8'); r.on('data', (d) => { if (t.length < 1e6) t += d; }); r.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* not JSON */ } done({ status: r.statusCode, body: j }); }); r.on('error', () => done({ status: 0 })); });
    req.on('timeout', () => req.destroy()); req.on('error', () => done({ status: 0 })); req.end(body);
  });
  const active = (u) => ctx.sc('is-active', u).status === 0;
  /** It does not run, and will not by itself. One that died and waits for systemd to start it again (up to 5 minutes) says `activating`, one that is still being stopped `deactivating`; no answer is no yes. */
  const off = (u) => { const w = ctx.sc('is-active', u).stdout; return ['inactive', 'failed', 'unknown'].includes(w) || (!w && !real); };
  const memory = () => JSON.parse(read(DONE) ?? '{}');
  const remember = (k, v) => put(DONE, `${JSON.stringify({ ...memory(), [k]: v ?? new Date().toISOString() }, null, 2)}\n`);
  return { ctx, real, put, dir, own, read, env, world, port, ask, active, off, memory, remember, say: ctx.say };
}

/** Ask once a second until the answer is '' or the time is over → the last answer. */
async function asked(seconds, ask) { for (const until = Date.now() + seconds * 1000; ;) { const why = await ask(); if (!why || Date.now() > until) return why; await new Promise((r) => { setTimeout(r, 1000); }); } }

/** Start one unit (and at every boot) and wait until `proof` is '' ; otherwise say why not and stop. */
export async function bringUp(t, o, unit, proof) {
  if (!o.go) { t.say('PLAN', 'start', unit); return; }
  const ran = t.active(unit);
  if (!ran) {
    if (!t.off(unit)) t.ctx.sc('stop', unit); // (it died and waits for its next start: a plain start would only wait with it)
    t.ctx.sc('reset-failed', unit); // (nginx, or an older unit, that hit its start limit would refuse the next start)
  }
  t.ctx.sc('enable', '--now', unit);
  let why = await asked(Number(o.waitS ?? 60), () => (t.active(unit) ? proof() : 'it does not run'));
  if (!why && !ran) { await new Promise((r) => { setTimeout(r, 3000); }); // (one that starts, answers and dies)
    why = t.active(unit) ? '' : 'it started and ended again'; }
  if (why) stop(`${unit}: ${why}. Look at: journalctl -u ${unit} -n 100. What was started before it still runs; mend it and run this step again, or \`back\``);
  t.say('OK', 'start', unit);
}

/** The two edge files, read by the programs that they are for. Those must be there: nginx from harden.sh (a made-up server may have none), the tunnel's from install.sh (`commit`: while the first release is installed there is no current one yet). */
function edgeIsRight(t, o) {
  const out = edgeCheck({ world: WORLD, files: { nginx: t.ctx.p('/etc/nginx/conf.d/wylls.conf'), cloudflared: t.ctx.p('/etc/wylls/cloudflared.yml') }, require: ['cloudflared', ...(t.real ? ['nginx'] : [])], dirs: programDirs(undefined, { root: t.ctx.root, release: o.commit }) });
  for (const l of out) if (l.level !== 'OK') t.say(l.level, `edge.${l.key}`, l.detail);
  return !out.some((l) => l.level === 'FAIL');
}

/** What is missing here for a backup to leave this server as backup.env says. (A rehearsal's server has no programs of its own: there the ones of this machine count.) */
function unsendable(t) {
  const starts = (f) => { try { const s = fs.statSync(f); return s.isFile() && (s.mode & 0o111) !== 0; } catch { return false; } };
  return sendProblems(parseEnv(t.read('/etc/wylls/backup.env') ?? '').WYLLS_BACKUP_SEND, { isProgram: (f) => starts(t.ctx.p(f)) || (!t.real && starts(f)), isThere: (f) => (fs.statSync(t.ctx.p(f), { throwIfNoEntry: false })?.size ?? 0) > 0 }).map((x) => `/etc/wylls/backup.env, WYLLS_BACKUP_SEND: ${x}`);
}

/** The opened copies that `cutover state` was given and that still lie there, those of tries that were given up too (`opened`). */
const lying = (m) => [...new Set([...(m.opened ?? []), m.state?.from])].filter((d) => d && fs.existsSync(d));
/** Each of them has every wallet's key in it, in the open, and nothing needs it once its files are in place. Said for as long as it lies there. */
function stillOpen(t, m) { for (const d of lying(m)) t.say('TODO', 'opened', `${d} still lies there, with every wallet's key in it. Nothing needs it any more: delete it, and the one on the computer where \`open\` made it (README, step 11)`); }

export async function settings(o) {
  const answers = { worldHost: o.worldHost, mcpHost: o.mcpHost, tunnelId: o.tunnelId, rulesetHash: o.rulesetHash || undefined };
  const bad = answersProblems(answers, WORLD); if (bad.length) stop(bad.join('; '));
  const t = tools(o), todo = [];
  for (const [file, template, pairs] of FILL) {
    const have = t.read(file), text = have ?? (template ? fs.readFileSync(path.join(PROD, template), 'utf8') : null);
    if (text === null) { if (o.go) todo.push(`${file} is missing: run install.sh --go`); else t.say('PLAN', 'settings', `fill ${file}`); continue; }
    const r = fillText(text, pairs, answers);
    for (const k of r.other) stop(`${file} already names another ${k} than you gave: change the file by hand, or leave the argument out`);
    if (r.missing.length) todo.push(`${file} needs ${r.missing.map((k) => `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`).join(', ')}`);
    if (r.text !== have) t.put(file, r.text, file.startsWith('/etc/nginx') ? { group: 'root', mode: 0o644 } : {}); else t.say('OK', 'settings', `${file} is filled`);
  }
  // (install.sh never writes over a world.env that is there, and one from before this line does not have it. The preflight of `cutover readers` would stop there)
  const first = `--origin ${t.world.origin.signature}`, env = t.read('/etc/wylls/world.env');
  if (env !== null && parseEnv(env).HERALD_ORIGIN_ARGS !== first) todo.push(`/etc/wylls/world.env needs this line, in place of any other that begins with HERALD_ORIGIN_ARGS: HERALD_ORIGIN_ARGS=${first}`);
  if (t.read(`${CRED}/gateway-operator.token`) === null) t.put(`${CRED}/gateway-operator.token`, `${randomBytes(32).toString('hex')}\n`, { group: 'root', mode: 0o400 });
  // the keeper's settings: only the lines that are this server's. The rest comes with the state
  const rpc = rpcOf(t), toml = t.read(`${CRED}/keeper.toml`);
  if (!rpc) todo.push(`${CRED}/rpc.env: write the address of your RPC provider there (it holds the key; nobody else may read the file)`);
  else if (toml === null || (/CHANGE-ME/.test(toml) && !toml.startsWith(KEEPER_HEAD))) t.put(`${CRED}/keeper.toml`, keeperForServer('', keeperAnswers(t, rpc, o.commit)).text, { group: 'root', mode: 0o400 });
  else if (toml.startsWith(KEEPER_HEAD)) { // (rpc.env was changed since: a new key of the provider must reach the keeper too)
    const k = rpcOnly(toml, rpc); if (k.problems.length) stop(`keeper.toml: ${k.problems.join('; ')}`);
    if (k.text !== toml) { t.put(`${CRED}/keeper.toml`, k.text, { group: 'root', mode: 0o400 }); t.say('NOTE', 'settings', 'keeper.toml follows rpc.env again. Services that run still use the old address: systemctl try-restart wylls-herald wylls-keeper wylls-world4-judges wylls-gateway (never `restart`: it would also start what must be off here)'); }
  }
  todo.push(...unsendable(t));
  try { for (const h of holes(parseEnv(t.read(`${CRED}/alert.env`) ?? ''))) t.say('WARN', 'settings', `${CRED}/alert.env: ${h.text}`); } catch (e) { todo.push(`${CRED}/alert.env: ${e.message}`); } // (never the address itself)
  if (!o.go) { t.say('NOTE', 'settings', 'nothing was changed (no --go)'); return { ok: true }; }
  for (const x of todo) t.say('TODO', 'settings', x);
  if (todo.length) { t.say('TODO', 'settings', 'then run this again'); return { ok: false }; }
  if (!edgeIsRight(t, o)) return { ok: false };
  t.say('OK', 'settings', 'all settings are filled. Next: cutover history, then cutover readers');
  return { ok: true };
}
const rpcOf = (t) => { const e = parseEnv(t.read(`${CRED}/rpc.env`) ?? ''); return !e.WYLLS_RPC_PRIMARY || /CHANGE-ME/.test(e.WYLLS_RPC_PRIMARY) ? null : [e.WYLLS_RPC_PRIMARY, ...String(e.WYLLS_RPC_FALLBACK ?? '').split(',').map((s) => s.trim()).filter(Boolean)]; };
/** (`commit`: while the first release is installed there is no current one yet) */
const keeperAnswers = (t, rpc, commit) => ({ program: t.env.WYLLS_PROGRAM, season: Number(t.env.WYLLS_SEASON), apiPort: t.port('KEEPER_API_PORT'), rpc, knows: keeperKnows(t.ctx.p(`/opt/wylls/releases/${currentRelease(t.ctx) ?? commit}/bin/frontier-keeper`)) });

const YOUNG = 'it has not read the beginning of the season yet (its first start: some minutes)';
async function heraldProof(t, whole) {
  const s = await t.ask(t.port('HERALD_PORT'), '/h/season'), status = async () => (await t.ask(t.port('HERALD_PORT'), '/h/status')).body;
  if (s.body?.code === 'NoSeasonYet') return historyGap((await status())?.ingest) || YOUNG;
  if (s.status !== 200) return `/h/season answers ${s.status || 'nothing'}`;
  if (s.body?.programId !== t.env.WYLLS_PROGRAM || String(s.body?.season) !== t.env.WYLLS_SEASON) return 'it serves another world';
  if (s.body?.rulesetHash && s.body.rulesetHash !== t.env.WYLLS_RULESET_HASH) return 'the rule set hash in world.env is not the one on the chain';
  if (!whole) return '';
  const st = await status(); return notReadYet(st?.ingest) || historyMissing(st, t.world.origin, t.memory().state?.old);
}
const patience = (t, o) => ({ ...o, waitS: o.waitS ?? heraldPatience(t.ctx) });
const PROOFS = {
  'wylls-keeper.service': (t) => async () => { const r = await t.ask(t.port('KEEPER_API_PORT'), '/v1/status'); return r.status === 401 ? '' : `its API answers ${r.status || 'nothing'} without a token (401 is right)`; },
  'wylls-world4-judges.service': (t, since) => async () => { let at = 0; try { at = fs.statSync(t.ctx.p('/var/lib/wylls/world-goals/answer.json')).mtimeMs; } catch { /* not yet */ } return at >= since ? '' : 'it has not written an answer yet'; },
  'wylls-gateway.service': (t) => async () => { const r = await t.ask(t.port('HERALD_PORT'), '/gw/f/goals/state'); return r.status === 200 ? '' : `through the herald, /gw/f/goals/state answers ${r.status || 'nothing'}`; },
  'wylls-mcp-public.service': (t) => async () => { const r = await t.ask(t.port('MCP_PUBLIC_PORT'), '/public/mcp'); return r.status === 405 ? '' : r.status === 403 ? '' : `/public/mcp answers ${r.status || 'nothing'}`; },
  'wylls-ai-supervisor.service': (t, since) => async () => { let at = 0; try { at = fs.statSync(t.ctx.p('/var/lib/wylls/ai-supervisor/supervisor-health.json')).mtimeMs; } catch { /* not yet */ } return at >= since ? '' : 'it has not written its health yet'; },
};

/** The world's history for the herald here: brought along (--from), or only asked about. */
async function history(o) {
  const t = tools(o), done = t.memory(), unit = ORDER.readers[0];
  if (!o.from) {
    const why = await heraldProof(t, true); if (why) stop(`no: ${why}`);
    t.say('OK', 'history', 'yes: the herald knows the world from its first transaction on, and has caught up with the chain'); return { ok: true };
  }
  const from = path.resolve(o.from), sha256 = (b) => createHash('sha256').update(b).digest(), list = readOr(path.join(from, 'manifest.json')) ?? stop(`${from} holds no manifest.json: name the directory that holds it and the seg-….log files`);
  const read = (f) => fs.readFileSync(path.join(from, f)), h = historyOf({ list, size: (f) => fs.statSync(path.join(from, f), { throwIfNoEntry: false })?.size, read, sha256, origin: t.world.origin });
  if (h.problem) stop(`this history cannot be used: ${h.problem}`);
  const digest = sha256(list).toString('hex'), there = t.read(`${HISTORY}/manifest.json`) !== null;
  if (there && done.history?.list === digest) { t.say('OK', 'history', `done already (${done.history.at}): nothing is copied`); return { ok: true }; }
  if (done.began || done.writers) stop('the world runs on this server already: a history is brought along before that. What the herald here has seen since is in no older copy');
  const old = ['findex', 'files', 'herald.ckpt'].map((x) => `${HERALD}/data/${x}`).filter((x) => fs.existsSync(t.ctx.p(x))), ran = o.go && !t.off(unit);
  if (ran) { t.ctx.sc('stop', unit); if (!t.off(unit)) stop(`${unit} does not stop: its files would be changed under it`); }
  putAside(t, o, old);
  for (const d of [HERALD, `${HERALD}/data`, `${HERALD}/data/findex`, HISTORY]) t.dir(d, 'wylls-herald', 'wylls', 0o700);
  const mine = { user: 'wylls-herald', group: 'wylls', mode: 0o600 };
  for (const f of h.files) t.put(`${HISTORY}/${f.name}`, read(f.name).subarray(0, f.bytes), mine);
  t.put(`${HISTORY}/manifest.json`, list, mine); // (last: files that no list names yet are nobody's)
  if (!o.go) { t.say('NOTE', 'history', `it is whole: ${h.transactions} transactions, from the world's first one on (no --go: nothing was copied)`); return { ok: true }; }
  t.remember('history', { at: new Date().toISOString(), list: digest, transactions: h.transactions });
  if (ran) await bringUp(t, patience(t, o), unit, () => heraldProof(t, false));
  t.say('OK', 'history', `${h.transactions} transactions are in place, from the world's first one on. The herald reads what is newer by itself. Next: cutover readers`);
  return { ok: true };
}

async function readers(o) {
  const t = tools(o);
  if (!/^[0-9a-f]{40}$/.test(o.commit ?? '')) stop('--commit needs the full 40 characters');
  if (currentRelease(t.ctx) !== o.commit) {
    if (currentRelease(t.ctx)) stop('another release is current: that is an upgrade (vps-release.mjs activate), not a move');
    activate({ ...t.ctx, o: { ...t.ctx.o, release: o.commit } });
  }
  if (t.read(`${HISTORY}/manifest.json`) === null) t.say('WARN', 'history', 'no history was brought along (`cutover history --from`). The herald then reads the whole world from the chain: that takes hours, works only while the RPC still has the beginning, and leaves most pages of past turns empty (who fought where, how the land lay). An RPC does not know what an account held then');
  if (!o.go) { t.say('PLAN', 'preflight', 'vps-release.mjs preflight'); t.say('PLAN', 'start', ORDER.readers[0]); return { ok: true }; }
  const p = await preflight({ ...t.ctx, o: { ...t.ctx.o, anyArch: o.anyArch, rpcGenesis: t.real } });
  if (!p.ok) stop('the preflight is not clean: nothing was started');
  await bringUp(t, patience(t, o), ORDER.readers[0], async () => { const why = await heraldProof(t, false); return why === YOUNG ? '' : why; });
  const why = await asked(Number(o.waitS ?? 300), () => heraldProof(t, false)); if (why) stop(`the herald: ${why}. It goes on by itself: run this step again later`);
  t.remember('readers');
  t.say('OK', 'cutover', 'the herald reads the chain. `where` says how much is left, `cutover history` whether it knows the whole world. The world still runs on the old machine');
  return { ok: true };
}

async function state(o) {
  const t = tools(o), done = t.memory();
  if (done.state) {
    let given = null; if (o.from) try { given = JSON.parse(readOr(path.join(path.resolve(o.from), 'BUNDLE.json'))); } catch { /* none that can be read */ }
    const other = o.from ? anotherCopy(done.state, given) : '';
    if (other) stop(`${other}. Nothing was copied. To begin again from the one in --from: \`back --go\`, then this step with --put-aside (what lies here is kept)${done.began || done.writers ? '. But the world has run HERE since: this server\'s state is the newer one, unless it was carried back to the old machine' : ''}. To go on with what lies here: \`cutover writers\``);
    t.say('OK', 'state', `done already (${done.state.at}, a copy taken ${done.state.takenAt}): nothing is copied. To put another state in its place: \`back\` first`); stillOpen(t, done); return { ok: true };
  }
  if (!o.from) stop('--from: the directory of the opened bundle');
  const from = path.resolve(o.from);
  // everything is checked before the first byte is copied
  const walk = (d) => fs.readdirSync(path.join(from, d), { withFileTypes: true }).flatMap((e) => { const f = path.join(d, e.name); if (e.isDirectory()) return walk(f); if (!e.isFile()) stop(`${f} in the bundle is neither a file nor a directory`); return [f]; });
  const files = walk('');
  const sums = parseBundleSums(readOr(path.join(from, 'SHA256SUMS')) ?? stop('the bundle has no SHA256SUMS'));
  const about = JSON.parse(readOr(path.join(from, 'BUNDLE.json'), '{}'));
  const bad = bundleProblems({ about, sums, files, digest: (f) => sha256File(path.join(from, f)), world: { world: WORLD, program: t.world.program, season: t.world.world }, nowMs: Date.now(), restore: o.restore }), again = o.restore ? '' : triedBefore(done.before, about); if (again) bad.push(again);
  if (bad.length) stop(`the bundle cannot be used:\n  - ${bad.join('\n  - ')}`);
  for (const u of ORDER.writers) if (o.go && !t.off(u)) stop(`${u} runs on this server, or starts again by itself in a moment: its files would be changed under it. \`back\` stops it`);
  const rpc = rpcOf(t); if (!rpc) stop(`${CRED}/rpc.env is not filled`);
  const plan = []; // [abs, data, item]
  for (const s of STATE) {
    if (s.tree) { for (const f of files.filter((x) => x.startsWith(`${s.from}/`))) { const rel = f.slice(s.from.length + 1); if (rel === 'supervisor-health.json') continue; if (rel === 'HALT' && !o.restore) { t.say('NOTE', 'state', `the residents were halted on the old machine (HALT): that is not carried over, they will act here. To keep them still: touch ${s.to}/HALT`); continue; } if (rel.endsWith('/HALT') && !OLD_PAUSE.test(readOr(path.join(from, f)))) t.say('NOTE', 'state', `one AI resident was halted by itself (${rel}): it stays halted here. To let it act: rm ${s.to}/${rel}`); plan.push([`${s.to}/${rel}`, fs.readFileSync(path.join(from, f)), { ...s, mode: 0o600 }]); } if (!s.from.startsWith('residents/') && !files.some((f) => f.startsWith(`${s.from}/`))) t.say('NOTE', 'state', `${s.from} is not in the bundle (${s.what})`); continue; }
    if (!sums.has(s.from)) { if (s.from === 'mcp/keys.json') { plan.push([s.to, '{\n  "v": 1,\n  "keys": []\n}\n', s]); t.say('NOTE', 'state', 'mcp/keys.json is not in the bundle: this server starts with NO key for AI players. If the old machine gave some, pack again with --mcp-keys'); } else if (s.special !== 'residents') t.say('NOTE', 'state', `${s.from} is not in the bundle (${s.what})`); continue; }
    let data = fs.readFileSync(path.join(from, s.from));
    if (s.special === 'keeper') {
      const k = keeperForServer(data.toString('utf8'), keeperAnswers(t, rpc)); if (k.problems.length) stop(`keeper.toml: ${k.problems.join('; ')}`); data = k.text;
      const [shared, reserves] = [k.left.filter((x) => x.startsWith('feed_')), k.left.filter((x) => !x.startsWith('feed_'))];
      if (shared.length) t.say('NOTE', 'state', `keeper.toml: without ${shared.join(' and ')}. They name the herald's own files, which the keeper's user cannot read here: the keeper reads the chain itself`);
      if (reserves.length) t.say('NOTE', 'state', `keeper.toml: without ${reserves.join(' and ')}. This keeper keeps back what each write needs by itself; the ${reserves.length > 1 ? 'lines' : 'line'} would only leave money lying in its march wallets that could pay for turns. To have ${reserves.length > 1 ? 'them' : 'it'} all the same: write ${reserves.length > 1 ? 'them' : 'it'} into ${CRED}/keeper.toml, above the first [table], before the keeper starts`);
    }
    if (s.special === 'residents') {
      const c = residentsForServer(data.toString('utf8'), { heraldPort: t.port('HERALD_PORT'), gatewayPort: t.port('GATEWAY_PUBLIC_PORT'), program: t.world.program, seasonAddress: t.world.seasonAddress });
      // a resident whose wallet stayed behind would start as somebody new, with an empty purse and no village
      for (const r of validateConfig(c).residents.filter((x) => x.enabled)) for (const [k, w] of [['wallet', r.keyPath], ['session key', r.sessionKeyPath]]) {
        const rel = path.relative(c.stateRoot, w);
        if (rel.startsWith('..')) stop(`resident ${r.id}: its ${k} is outside its state directory`);
        if (k === 'wallet' && !sums.has(`residents/state/${rel}`)) stop(`resident ${r.id}: its wallet is not in the bundle`);
      }
      data = `${JSON.stringify(c, null, 2)}\n`;
    }
    plan.push([s.to, data, s]);
  }
  if (!sums.has('residents/ai-residents.json') && !o.withoutResidents) stop('the bundle has no AI residents. If this server is to run none, say --without-residents');
  // what is there already: the same bytes are fine; anything else is somebody's state. (SQLite's -wal beside a journal that is not its
  // own would be played into it; a tree's other files would be mixed with the bundle's)
  const there = (abs) => fs.existsSync(t.ctx.p(abs)), aside = [];
  if (o.putAside) for (const s of STATE) for (const abs of [s.to, ...(s.sqlite ? [`${s.to}-wal`, `${s.to}-shm`] : [])]) if (there(abs) && !(s.special === 'keeper')) aside.push(abs);
  for (const s of STATE) if (s.sqlite && !o.putAside) for (const x of ['-wal', '-shm']) if (there(s.to + x)) stop(`${s.to}${x} is left from another journal. Nothing was copied. --put-aside moves what is there out of the way`);
  if (!o.putAside) for (const [abs, data, s] of plan) {
    const have = t.read(abs);
    if (have !== null && !Buffer.from(data).equals(fs.readFileSync(t.ctx.p(abs))) && !(s.special === 'keeper' && have.startsWith(KEEPER_HEAD))) stop(`${abs} is there already and is not the bundle's. Nothing was copied. Look at it; --put-aside moves what is there out of the way`);
  }
  putAside(t, o, aside);
  for (const [d, user, mode] of STATE_DIRS) t.dir(`/var/lib/wylls/${d}`, user, 'wylls', mode);
  for (const [abs, data, s] of plan) {
    if (s.tree) for (let d = path.dirname(abs), up = []; ; d = path.dirname(d)) { if (d === s.to || d.length <= s.to.length) { for (const x of [s.to, ...up]) t.dir(x, s.user, s.group, 0o700); break; } up.unshift(d); }
    const have = t.read(abs) === null ? null : fs.readFileSync(t.ctx.p(abs));
    if (have && have.equals(Buffer.from(data))) { t.say('OK', 'state', `${abs} is in place`); continue; }
    t.put(abs, data, s);
  }
  if (!o.go) { t.say('NOTE', 'state', `the bundle is good; ${plan.length} files would be placed (no --go)`); return { ok: true }; }
  // (`old`: what the old machine's herald knew of the world then: `cutover writers` compares)
  t.remember('state', { at: new Date().toISOString(), from, takenAt: about.takenAt, lastCopy: about.writersStopped === true, restored: Boolean(o.restore), ...(about.herald ? { old: about.herald } : {}), residents: sums.has('residents/ai-residents.json') && !o.withoutResidents });
  t.say('OK', 'state', `${plan.length} files are in place. Next: cutover writers`); stillOpen(t, t.memory());
  return { ok: true };
}

/** Does the keeper run here at this moment, or does it wait for its next start? (It alone: the judges of a first try may go on without one, and then nothing here is newer than the copy. Asked also without --go: it changes nothing.) */
const keeperHere = (o) => { const a = context({ ...o, world: WORLD, dryRun: false, quiet: true }).sc('is-active', ORDER.writers[0]); return { runs: a.status === 0, waits: a.stdout === 'activating' }; };
/** When the keeper here last wrote down what it reads of the chain (ms), or null. (Its segments only: a new manifest.json is written at every start, findex/src/archive.rs. Only the keeper writes there; a backup reads its journal, and that touches files beside it.) */
const keeperWrote = (t) => { const d = t.ctx.p('/var/lib/wylls/keeper/keeper.journal.sqlite.feed'); try { return Math.max(...fs.readdirSync(d).filter((f) => f.startsWith('seg-')).map((f) => fs.statSync(path.join(d, f)).mtimeMs), 0) || null; } catch { return null; } };
async function writers(o) {
  const t = tools(o), done = t.memory();
  if (!done.state && o.go) stop('first: cutover state');
  if (!o.oldMachineStopped) stop('is the old machine\'s keeper stopped, and its gateway, judges and AI residents, and will nothing there start them again (its loops, its login items)? Two of them would act for the same wallets. If so, say --old-machine-stopped');
  const keeper = keeperHere(o), from = startsFrom(done, Date.now(), { restore: o.restore, ...keeper }); if (from.problem) stop(from.problem); if (from.text) t.say('NOTE', 'state', from.text);
  if (o.go) {
    // (one that was started a moment ago does not know yet how much is left, and a new transaction or two may be on the way)
    let knows = null; // (its last word must be there: no answer is no "nothing was settled since")
    const ready = async () => { const no = await heraldProof(t, true); if (no) return no; const s = await t.ask(t.port('HERALD_PORT'), '/h/status'); knows = s.status === 200 ? s.body : null; return knows ? '' : `/h/status answers ${s.status || 'nothing'}`; };
    const why = await asked(Math.min(20, Number(o.waitS ?? 60)), ready); if (why) stop(`the herald is not ready: ${why}`);
    const since = settledSince(done, knows, { restore: o.restore, ...keeper, wrote: keeperWrote(t) }); if (since) stop(since);
    const p = await preflight({ ...t.ctx, o: { ...t.ctx.o, anyArch: o.anyArch, rpcGenesis: t.real } }); if (!p.ok) stop('the preflight is not clean: nothing was started');
  }
  for (const u of ORDER.writers) {
    if (u === 'wylls-ai-supervisor.service' && done.state && !done.state.residents) { t.say('NOTE', 'start', `${u}: this server runs no AI residents`); continue; }
    if (u === 'wylls-ai-supervisor.service' && t.read('/var/lib/wylls/ai-supervisor/HALT') !== null) t.say('NOTE', 'start', 'the residents are halted (/var/lib/wylls/ai-supervisor/HALT): their supervisor runs and starts nobody. To let them act: remove that file, then systemctl restart wylls-ai-supervisor');
    const running = o.go && t.active(u), proof = PROOFS[u](t, running ? 0 : Date.now() - 1000);
    // (from the moment the first of them runs, the state on this server is the living one: also when it has not answered yet)
    await bringUp(t, o, u, () => { if (!done.began) { t.remember('began'); done.began = true; } return proof(); });
  }
  if (o.go) { await money(t, o); t.remember('writers'); t.say('OK', 'cutover', 'the world runs here. Next: cutover public'); }
  return { ok: true };
}
/** What the keeper itself says about its money, now that it runs (an older herald or keeper says nothing): a world whose keeper is short of SOL stands still some hours later. */
async function money(t, o) {
  let checks = [];
  for (const until = Date.now() + Math.min(20, Number(o.waitS ?? 60)) * 1000; ;) {
    const s = await t.ask(t.port('HERALD_PORT'), '/h/status'); checks = keeperChecks(s.body ?? {});
    if (!checks.length || checks.some((c) => c.key === 'funds.pools') || Date.now() > until) break;
    await new Promise((r) => { setTimeout(r, 1000); });
  }
  for (const c of checks) t.say(c.level === 'OK' ? 'OK' : 'WARN', c.key, `${c.detail}${c.key === 'funds.pools' && c.level !== 'OK' ? '. Send SOL to the keeper\'s funders before you open the door (frontier-keeper --config … --check-funding: how much; --print-addresses: to whom)' : ''}`);
}

const TUNNEL = 'wylls-tunnel.service';
/** Can anybody come in? As systemd has the tunnel, not as this tool remembers its own steps: one that stopped half-way remembers nothing, and a door may be opened or closed by hand. (Asked also without --go: it changes nothing.) Only a clear answer makes it "closed". → ['open' | 'opens' | 'closed' | 'unknown', what is said behind "the door"] */
async function theDoor(t, o) {
  // (asks: a made-up server without a stand-in for systemd has no tunnel)
  const sc = context({ ...o, world: WORLD, dryRun: false, quiet: true }).sc, asks = t.real || o.systemctl, close = 'systemctl disable --now wylls-tunnel';
  const runs = sc('is-active', TUNNEL), ready = runs.status === 0 ? (await t.ask(41160, '/ready')).status : 0;
  if (ready === 200) return ['open', `IS open. To close it: ${close}`];
  if (ready > 0 || runs.stdout === 'activating') return ['opens', `is not open yet, but it opens by itself as soon as the tunnel reaches Cloudflare. To keep it closed: ${close}`];
  if (asks && !['inactive', 'failed', 'unknown'].includes(runs.stdout)) return ['unknown', `may be open: nothing here says for certain that it is closed. To close it: ${close}`];
  const boots = sc('is-enabled', TUNNEL);
  if (boots.status === 0 || (asks && !boots.stdout)) return ['opens', `is closed, but it ${boots.status === 0 ? 'opens' : 'may open'} by itself when this server starts anew. To keep it closed: ${close}`];
  return ['closed', 'is closed'];
}
/** Whatever stops this step, the person who reads it must know whether strangers can come in all the same. */
async function openDoor(o) {
  const t = tools(o);
  try { return await goPublic(t, o); } catch (e) { const [, is] = await theDoor(t, o).catch(() => []); if (is) e.message += `. The door ${is}`; throw e; }
}
async function goPublic(t, o) {
  const done = t.memory();
  if (!done.writers && o.go) stop('first: cutover writers');
  if (!edgeIsRight(t, o)) stop('the edge files are not right');
  if (t.read(`${CRED}/cloudflared-tunnel.json`) === null) stop(`${CRED}/cloudflared-tunnel.json is missing (cloudflared tunnel create)`);
  for (const u of o.go ? ORDER.writers : []) if (!(u === 'wylls-ai-supervisor.service' && !done.state?.residents) && !t.active(u)) stop(`${u} does not run: strangers would find a broken world`);
  // the backup: only when the owner has given the public half of the backup key; and then it must go somewhere
  const backup = t.read('/etc/wylls/backup-recipient.pem') !== null, away = parseEnv(t.read('/etc/wylls/backup.env') ?? '').WYLLS_BACKUP_SEND;
  if (backup && !away) stop('/etc/wylls/backup.env: WYLLS_BACKUP_SEND is empty, so a backup would be lost together with this server. Say how it is sent away, or `none` if that is what you want');
  const lacks = backup ? unsendable(t) : []; if (lacks.length) stop(lacks.join('; '));
  // The door is opened last: neither the watch nor the backup needs it, and what stops this step before that leaves nobody in a world that nobody watches. (The watch says nothing about a tunnel that was never switched on)
  await bringUp(t, o, 'nginx.service', async () => ''); if (o.go) t.ctx.sc('reload', 'nginx.service');
  await bringUp(t, o, 'wylls-status.timer', async () => '');
  // (a backup that is sent away, and a look at a world that is down, take longer than other commands get. The unit's own limit ends them, never this one)
  const first = (unit) => context({ ...o, world: WORLD, dryRun: false, scTimeoutS: 60 + Number(/^TimeoutStartSec=(\d+)$/m.exec(t.read(`/etc/systemd/system/${unit}`))?.[1] ?? 900) }).sc('start', unit).status;
  if (backup) { await bringUp(t, o, 'wylls-backup.timer', async () => ''); if (o.go && first('wylls-backup.service') !== 0) stop('the first backup failed: journalctl -u wylls-backup.service -n 50'); } else t.say('TODO', 'backup', '/etc/wylls/backup-recipient.pem is missing: NO BACKUP is made (state-backup.mjs says how to make the key)');
  await bringUp(t, o, TUNNEL, async () => { const r = await t.ask(41160, '/ready'); return r.status === 200 ? '' : 'it is not connected to Cloudflare yet'; });
  if (!o.go) return { ok: true };
  // The first look with the door open now, not in five minutes. One that is under way may have begun with the door closed, and `start` would only wait for its end: it is waited for, and another one made
  const LOOK = 'wylls-status.service'; if (t.ctx.sc('is-active', LOOK).stdout === 'activating') first(LOOK);
  const since = Date.now(); first(LOOK);
  let last = null; try { last = JSON.parse(t.read('/var/lib/wylls/status/last.json')); } catch { /* none */ }
  if (!(Date.parse(last?.at) >= since)) stop('the watch has written nothing new: journalctl -u wylls-status.service -n 50');
  t.remember('public');
  t.say(last.overall === 'OK' ? 'OK' : 'WARN', 'watch', `the watch says ${last.overall}${last.overall === 'OK' ? '' : ': look at /var/lib/wylls/status/status.jsonl'}`);
  t.say('OK', 'cutover', 'the door is open. Open the address on a phone that has never been here, and join'); stillOpen(t, done);
  return { ok: true };
}

async function back(o) {
  const t = tools(o);
  for (const u of STOP_ORDER) {
    if (!o.go) { t.say('PLAN', 'stop', u); continue; }
    t.ctx.sc('disable', '--now', u);
    if (!t.off(u)) stop(`${u} still runs, or would start again by itself: the old machine must NOT start yet`);
    t.say('OK', 'stop', u);
  }
  if (!o.go) return { ok: true };
  const m = t.memory(); stillOpen(t, m);
  if (m.state) { t.put(`/etc/wylls/backup/move-${new Date().toISOString().replace(/[-:.]/g, '')}.json`, `${JSON.stringify(m, null, 2)}\n`, { group: 'root', mode: 0o600 }); t.put(DONE, `${JSON.stringify({ ...Object.fromEntries(['history', 'readers'].filter((k) => m[k]).map((k) => [k, m[k]])), before: m.state.takenAt, ...(lying(m).length ? { opened: lying(m) } : {}) }, null, 2)}\n`); }
  t.say('OK', 'back', 'nothing here writes any more, and nothing starts at a reboot. The files stay where they are');
  t.say('TODO', 'back', 'if this server ever ran the writers, its state is the newer one: pack it here (state-backup.mjs pack --last --server), open it, put it on the old machine (state-backup.mjs lay), and only then start the old keeper. An old journal has forgotten the marches of the meantime');
  t.say('NOTE', 'back', 'the next try begins with a NEW last copy from the machine that ran meanwhile; its `cutover state` needs --put-aside, because what lies here stays');
  return { ok: true };
}

async function where(o) {
  const t = tools({ ...o, go: false }), m = t.memory();
  const sc = context({ ...o, dryRun: false, quiet: true }).sc, [now, is] = await theDoor(t, o);
  for (const k of ['history', 'readers', 'state', 'writers', 'public']) t.say(m[k] ? 'OK' : 'NOTE', k, !m[k] ? (k === 'public' && now.startsWith('open') ? 'not finished: `cutover public --go`, once more' : 'not done') : `${typeof m[k] === 'string' ? m[k] : m[k].at}${k === 'state' ? ` (${startsFrom(m, Date.now(), keeperHere(o)).text || `from a copy taken ${m.state.takenAt}; the world has run here since`})` : ''}`);
  t.say(now === 'closed' ? 'NOTE' : now === 'open' && m.public ? 'OK' : 'WARN', 'door', `the door ${is}`);
  for (const u of [...ORDER.readers, ...ORDER.writers, ...ORDER.public]) { const a = sc('is-active', u), runs = a.status === 0; t.say(runs ? 'OK' : 'NOTE', 'unit', `${u} ${runs ? 'runs' : a.stdout === 'activating' ? 'does not run: it ended and waits for its next start' : 'does not run'}`); }
  if (sc('is-active', ORDER.readers[0]).status === 0) { const why = await heraldProof(t, true); t.say(why ? 'NOTE' : 'OK', 'herald', why || 'has caught up with the chain, and knows the world from its first transaction on'); }
  stillOpen(t, m);
  return { ok: true };
}

const FLAGS = { '--commit': 'commit', '--from': 'from', '--world-host': 'worldHost', '--mcp-host': 'mcpHost', '--tunnel-id': 'tunnelId', '--ruleset-hash': 'rulesetHash', '--root': 'root', '--systemctl': 'systemctl', '--wait-s': 'waitS', '--port-shift': 'portShift' };
const BOOLS = { '--go': 'go', '--restore': 'restore', '--put-aside': 'putAside', '--without-residents': 'withoutResidents', '--old-machine-stopped': 'oldMachineStopped', '--any-arch': 'anyArch' };
const COMMANDS = { settings, 'cutover history': history, 'cutover readers': readers, 'cutover state': state, 'cutover writers': writers, 'cutover public': openDoor, back, where };
export function parseMoveArgs(argv) {
  const two = argv[0] === 'cutover' ? 2 : 1, command = argv.slice(0, two).join(' ');
  if (!Object.hasOwn(COMMANDS, command)) stop(`usage: world-move.mjs ${Object.keys(COMMANDS).join(' | ')} (see the head of this file)`);
  const o = { command };
  for (let i = two; i < argv.length; i++) {
    if (Object.hasOwn(BOOLS, argv[i])) o[BOOLS[argv[i]]] = true;
    else if (Object.hasOwn(FLAGS, argv[i]) && argv[i + 1] !== undefined) { o[FLAGS[argv[i]]] = argv[i + 1]; i++; } else stop(`unknown argument, or its value is missing: ${argv[i]}`);
  }
  for (const [k, lo, hi] of [['waitS', 1, 3600], ['portShift', 1, 24000]]) if (o[k] !== undefined && !(Number.isInteger(Number(o[k])) && o[k] >= lo && o[k] <= hi)) stop(`--${k === 'waitS' ? 'wait-s' : 'port-shift'}: ${lo} to ${hi}`);
  return o;
}
export const main = (argv, extra = {}) => { const o = { ...parseMoveArgs(argv), ...extra }; return COMMANDS[o.command](o); };

// (started through the link /opt/wylls/current, with or without the units' --preserve-symlinks-main: the one path or the other)
if (process.argv[1] && fs.existsSync(process.argv[1]) && [process.argv[1], fs.realpathSync(process.argv[1])].some((p) => import.meta.url === pathToFileURL(p).href)) {
  process.umask(0o022);
  main(process.argv.slice(2)).then((r) => { process.exitCode = r.ok ? 0 : 3; }, (e) => { console.error(`STOP ${e.message}`); process.exitCode = 1; });
}
