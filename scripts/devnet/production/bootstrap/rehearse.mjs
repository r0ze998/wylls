#!/usr/bin/env node
// rehearse: the whole move of World 4 onto a server, on this machine, inside one temporary directory, with made-up secrets.
//
//   node scripts/devnet/production/bootstrap/rehearse.mjs [--keep] [--node-modules-from REPO]
//
//   … --restore      the other half: a server makes its encrypted backup, is lost, and an empty one is rebuilt from that file alone;
//                    then another release is activated on it, rolled back, and a broken one goes back by itself
//
// It really runs harden.sh, install.sh and world-move.mjs (every step twice, to prove that twice is safe), from a clone of the
// commit that is checked out (plus your changes under scripts/devnet), and a small service manager starts every service from the
// shipped unit files. Real programs: the judges, the public MCP server, the AI residents' supervisor (its residents switched off),
// the watch, the alert, the status view; the gateway's settings reader. Stand-ins: herald, keeper, gateway, the tunnel's run, the
// chain, apt/ufw/sshd/nginx. Nothing leaves this machine, no port of a real world is touched, no key is made.
// NOT PROVEN here: Linux itself, users and rights, the hardening, restarts by systemd, a reboot, Cloudflare, a real chain.
// Exit 0 = every step did what it should.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PRESETS } from '../../../../permutation-gateway/client/src/frontier/abi-v2-presets.mjs';
import { chainFetch, freezeWorld, GENESIS } from '../../test/fixtures/freeze-world.mjs';
import { listFiles, NPM_DIRS, RESTART_ORDER, SOURCE_PATHS, writeSums } from '../vps-release.mjs';
import { ORDER, STATE } from './move-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../../../..');
const PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes';
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** A small real SQLite file with a made-up march in it. */
function madeUpJournal(f) { const r = spawnSync('sqlite3', [f, `pragma journal_mode=wal; create table march(id integer primary key, note text); insert into march(note) values ('${randomBytes(8).toString('hex')}'); pragma journal_mode=delete;`], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`sqlite3: ${r.stderr}`); for (const x of ['-wal', '-shm']) fs.rmSync(f + x, { force: true }); fs.chmodSync(f, 0o600); }
const marches = (f) => spawnSync('sqlite3', [`file:${f}?immutable=1`, 'select * from march;'], { encoding: 'utf8' }).stdout;
/** The machine that ran the world by hand, as its run directory looks. */
function oldMachine(dir) {
  const b = madeUpBundle(path.join(dir, 'b')), run = path.join(dir, 'world4'), mv = (a, c) => { fs.mkdirSync(path.dirname(path.join(dir, c)), { recursive: true }); fs.renameSync(path.join(b, a), path.join(dir, c)); };
  for (const f of ['keeper.seed', 'keeper.token', 'keeper.toml', 'keeper.journal.sqlite']) mv(`keeper/${f}`, `world4/keeper-a/${f}`);
  for (const f of ['relay-master.seed', 'invite.secret', 'relay-state.json', 'resident-turns']) mv(`gateway/${f}`, `world4/relay/${f}`);
  mv('judges/archive-w4.jsonl', 'world4/world-goals-4/archive-w4.jsonl'); mv('residents/state', 'residents'); mv('mcp/keys.json', 'mcp/keys.json');
  fs.writeFileSync(path.join(dir, 'residents.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(b, 'residents/ai-residents.json'), 'utf8')), stateRoot: path.join(dir, 'residents') }));
  fs.appendFileSync(path.join(run, 'world-goals-4/archive-w4.jsonl'), '{"half a li'); // (a judge was writing)
  return { run, args: ['--old-machine', run, '--residents-config', path.join(dir, 'residents.json'), '--mcp-keys', path.join(dir, 'mcp/keys.json')] };
}
/** A bundle of made-up state, as state-backup.mjs writes one → its directory. `about` changes BUNDLE.json, `leave` leaves files out. */
export function madeUpBundle(dir, { about = {}, leave = [], residents = [{ id: 'made-up', nation: 1, enabled: false }] } = {}) {
  const w = (f, data) => { if (leave.includes(f)) return; fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), data, { mode: 0o600 }); };
  w('keeper/keeper.seed', randomBytes(32)); w('keeper/keeper.token', `${randomBytes(32).toString('hex')}\n`);
  w('keeper/keeper.toml', `# the old machine's\nprogram = "${PROGRAM}"\nseason = 4\nrpc = [\n  "https://old.rpc.rehearsal.invalid/x", # its own\n  "https://old2.rpc.rehearsal.invalid/x",\n]\ncluster = "devnet"\napi = "127.0.0.1:41250"\ntoken_file = "/Users/somebody/keeper.token"\nmaster_seed_file = "/Users/somebody/keeper.seed"\njournal = "/Users/somebody/keeper.journal.sqlite"\nreveal_floor = 36000000\n\n[roles]\nsettle = true\n`);
  if (!leave.includes('keeper/keeper.journal.sqlite')) madeUpJournal(path.join(dir, 'keeper/keeper.journal.sqlite'));
  w('gateway/relay-master.seed', randomBytes(32)); w('gateway/invite.secret', randomBytes(32).toString('hex')); w('gateway/relay-state.json', '{"madeUp":true}\n'); w('gateway/resident-turns/a/1.json', '{}\n');
  w('judges/archive-w4.jsonl', ''); w('mcp/keys.json', '{\n  "v": 1,\n  "keys": []\n}\n');
  w('residents/ai-residents.json', JSON.stringify({ world: 'world4', gateway: 'http://127.0.0.1:41233', herald: 'http://127.0.0.1:41240', stateRoot: '/Users/somebody/residents', residents }));
  for (const r of residents) w(`residents/state/${r.id}/wallet.json`, 'made up: not a key\n');
  w('residents/state/HALT', ''); w('residents/state/supervisor-health.json', '{"old":true}\n');
  w('BUNDLE.json', `${JSON.stringify({ schema: 'wylls-state-bundle-v1', world: 4, program: PROGRAM, season: 4, takenAt: new Date().toISOString(), writersStopped: true, ...about }, null, 2)}\n`);
  sums(dir); return dir;
}
export const sums = (dir) => { fs.rmSync(path.join(dir, 'SHA256SUMS'), { force: true }); fs.writeFileSync(path.join(dir, 'SHA256SUMS'), listFiles(dir).map((f) => `${sha(fs.readFileSync(path.join(dir, f)))}  ${f}\n`).join('')); };

// One rehearsal has a block of 200 ports to itself: the world's own (411xx, 412xx), moved up by `shift`. The blocks lie outside the range
// the system hands out by itself (macOS 49152-65535, Linux 32768-60999): in there, any connection may sit on a port that a service wants.
const BLOCKS = process.platform === 'linux' ? { from: 19_900, count: 14 } : { from: 2_000, count: 17 }, CHAIN = 41299;
async function freeShift(ports) {
  const open = (p) => new Promise((r) => { const s = net.createServer(); s.once('error', () => r(null)); s.listen(p, '127.0.0.1', () => r(s)); });
  for (let k = 0; k < BLOCKS.count; k++) {
    const shift = BLOCKS.from + 300 * ((process.pid + k) % BLOCKS.count);
    // held until this process ends: the services take their ports only minutes later, and another rehearsal must not choose the same ones
    const mine = await open(41100 + shift); if (!mine) continue;
    const got = await Promise.all(ports.map((p) => open(p + shift))); for (const s of got) if (s) await new Promise((r) => { s.close(r); });
    if (got.every(Boolean)) { mine.unref(); return shift; }
    mine.close();
  }
  throw new Error('no free ports');
}

export async function rehearsal({ keep = false, restore = false, modulesFrom = REPO, log = console.log } = {}) {
  const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-move-'))), stage = path.join(T, 'stage'), repo = path.join(stage, 'repo'), bin = path.join(T, 'bin');
  let root = path.join(T, 'server'); const roots = [];
  for (const d of [stage, bin]) fs.mkdirSync(d);
  const steps = [], told = []; // (told: what the owner's channel was sent)
  const chain = http.createServer((q, r) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', async () => { if (q.url === '/told') { told.push(JSON.parse(t)); r.end('{}'); return; } try { const a = await answer(q.url, { body: t }); r.writeHead(200, { 'content-type': 'application/json' }); r.end(await a.text()); } catch { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'not in the made-up chain' } })); } }); });
  const world = freezeWorld({ minutes: 1000, stopAt: Infinity }), t0 = Date.now(), answer0 = chainFetch(world, { get now() { return GENESIS + 600 * 60 + Math.floor((Date.now() - t0) / 1000); } }, { sol: () => [5, 5, 5, 5] });
  const answer = async (u, i) => { const a = await answer0(u, i); return { text: async () => JSON.stringify(await a.json()) }; };
  const shift = await freeShift([41160, 41230, 41233, 41240, 41246, 41250, CHAIN]);
  // (not a port the system picks: on Linux that can be a 411xx or 412xx, and inside.mjs leads those elsewhere)
  await new Promise((r, bad) => { chain.once('error', bad).listen(CHAIN + shift, '127.0.0.1', r); });
  const which = (c) => spawnSync('/bin/sh', ['-c', `command -v ${c}`], { encoding: 'utf8' }).stdout.trim();
  const guard = path.join(REPO, 'scripts/ci/no-keys-guard.mjs');
  const env = { ...process.env, PATH: `${bin}:${path.dirname(process.execPath)}:${process.env.PATH}`, WYLLS_ROOT: root, WYLLS_SYSTEMCTL: path.join(HERE, 'rehearsal/mini-systemctl.mjs'), WYLLS_STAGE_ARGS: '--any-arch',
    WYLLS_REHEARSAL_ROOT: root, WYLLS_REHEARSAL_SHIFT: String(shift), WYLLS_REHEARSAL_RPC_PORT: String(chain.address().port), WYLLS_REHEARSAL_OWNER: String(process.pid), WYLLS_REHEARSAL_HERALD_READS_MS: '4000',
    WYLLS_REHEARSAL_FIXTURES: path.join(REPO, 'scripts/devnet/test/fixtures'), WYLLS_REHEARSAL_CLOUDFLARED: which('cloudflared'), WYLLS_REHEARSAL_NODE_OPTIONS: `--import ${pathToFileURL(guard)} --import ${pathToFileURL(path.join(HERE, 'rehearsal/inside.mjs'))}` };
  delete env.NODE_OPTIONS;
  const run = (cmd, args, o = {}) => new Promise((res) => { const c = spawn(cmd, args, { env: { ...env, ...o.env }, cwd: T, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { out += d; }); c.on('error', (e) => res({ status: -1, out: e.message })); c.on('close', (status) => res({ status, out })); });
  let freshServer;
  /** One step: it must end as expected (`want` = exit code) and say `says`. */
  const step = async (name, cmd, args, { want = 0, says = null, env: e } = {}) => {
    const at = Date.now(), r = await run(cmd, args, { env: e }), ok = r.status === want && (!says || says.test(r.out));
    steps.push({ name, ok, ms: Date.now() - at }); log(`${ok ? 'OK  ' : 'FAIL'} ${name} (${((Date.now() - at) / 1000).toFixed(1)} s)`);
    if (!ok) throw Object.assign(new Error(`${name}: ended ${r.status}, expected ${want}${says ? ` and ${says}` : ''}\n${r.out.slice(-3000)}`), { out: r.out });
    return r.out;
  };
  const check = (name, ok, detail = '') => { steps.push({ name, ok: Boolean(ok), ms: 0 }); log(`${ok ? 'OK  ' : 'FAIL'} ${name}`); if (!ok) throw new Error(`${name} ${detail}`); };
  const move = [path.join(repo, 'scripts/devnet/production/bootstrap/world-move.mjs')], M = () => ['--root', root, '--systemctl', env.WYLLS_SYSTEMCTL, '--port-shift', String(shift), '--any-arch', '--wait-s', '15'];
  const node = (...a) => [process.execPath, [...move, ...a, ...M()]];
  const snapshot = () => Object.fromEntries(listFiles(root).filter((f) => !/^(\.|run\/|var\/log\/|etc\/wylls\/(backup|move\.json)|opt\/)/.test(f)).map((f) => [f, `${fs.statSync(path.join(root, f)).mode & 0o777} ${sha(fs.readFileSync(path.join(root, f)))}`]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let commit, inst, hosts, harden, go, byHand, backup, away, key, only; // (set below; used by the restore half)
  async function lostAndRebuilt() {
    const ready = async (which) => {
      await step(`${which}: harden.sh`, ...go(harden)); fs.mkdirSync(path.join(root, 'etc/wylls/credentials'), { recursive: true }); byHand();
      await step(`${which}: install.sh`, ...inst(...hosts, '--go'), { says: /all settings are filled/ });
      await step(`${which}: cutover readers`, ...node('cutover', 'readers', '--commit', commit, '--go'));
    };
    const systemctl = (...a) => [process.execPath, [env.WYLLS_SYSTEMCTL, ...a]], J = 'var/lib/wylls/keeper/keeper.journal.sqlite';
    /** Everything of STATE on the server, as it must come back: contents, and for the journal its rows. */
    const held = () => Object.fromEntries(STATE.filter((s) => !s.special).flatMap((s) => { const at = path.join(root, s.to); if (s.sqlite) return [[s.to, marches(at)]]; if (!fs.existsSync(at)) return []; return s.tree ? listFiles(at).filter((f) => f !== 'supervisor-health.json').map((f) => [`${s.to}/${f}`, sha(fs.readFileSync(path.join(at, f)))]) : [[s.to, sha(fs.readFileSync(at))]]; }));
    await ready('server 1');
    await step('server 1: the state is put in place', ...node('cutover', 'state', '--from', madeUpBundle(path.join(T, 'bundle')), '--go'));
    // the world goes on: the judge writes its history, a march is accepted, a stranger joins, a resident notes its turn
    const history = path.join(root, 'var/lib/wylls/world-goals/archive-w4.jsonl');
    await step('server 1: the judge runs', ...systemctl('start', 'wylls-world4-judges.service'));
    for (let i = 0; i < 150 && !fs.statSync(history).size; i++) await new Promise((r) => { setTimeout(r, 100); });
    await run(...systemctl('stop', 'wylls-world4-judges.service')); check('… and has written history of its own', fs.statSync(history).size > 0);
    spawnSync('sqlite3', [path.join(root, J), "insert into march(note) values ('accepted later');"]); for (const x of ['-wal', '-shm']) fs.rmSync(path.join(root, J) + x, { force: true });
    for (const [f, x] of [['var/lib/wylls/gateway/relay-state.json', '{"madeUp":true,"joined":1}\n'], ['var/lib/wylls/gateway/resident-turns/a/2.json', '{"turn":2}\n'], ['var/lib/wylls/ai-supervisor/made-up/notes/day-1.json', '{"seen":"a wood"}\n'], ['var/lib/wylls/ai-supervisor/HALT', 'the owner stopped them\n']]) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), x); }
    const before = held(), kept = fs.readFileSync(history);
    check('server 1 holds something of every kind', STATE.filter((s) => !s.special && s.from !== 'judges/answer.json').every((s) => Object.keys(before).some((k) => k.startsWith(s.to))) && /accepted later/.test(before[`/${J}`]), JSON.stringify(Object.keys(before)));
    await step('server 1: the hourly backup, by its own unit', ...systemctl('start', 'wylls-backup.service'));
    const file = only(away);
    check('… it is away, and no open copy is left', !fs.existsSync(path.join(root, 'run/wylls/backup')));
    await step('the drill: the backup can be opened', ...backup('check', file, '--key', key), { says: /OK +opened/ });
    await run(...systemctl('stop', 'wylls-herald.service')); fs.rmSync(root, { recursive: true, force: true }); roots.pop();
    check('server 1 is lost', !fs.existsSync(root));
    freshServer('server2');
    await step('server 2: harden.sh, SSH from one address only', ...go(harden), { env: { ADMIN_SSH_CIDR: '203.0.113.7/32' } }); await ready('server 2');
    const rules = fs.readFileSync(path.join(T, 'ufw-rules'), 'utf8'); check('… and the second run did not open SSH to everybody', /from 203\.0\.113\.7\/32 to any port 22/.test(rules) && !/allow 22/.test(rules), rules);
    await step('the owner opens the backup', ...backup('open', file, '--key', key, '--to', path.join(T, 'opened')));
    await step('… it is not taken for the last copy of a move', ...node('cutover', 'state', '--from', path.join(T, 'opened'), '--go'), { want: 1, says: /still ran/ });
    await step('server 2: the state is restored', ...node('cutover', 'state', '--from', path.join(T, 'opened'), '--restore', '--go'));
    const after = held();
    check(`everything is back as it was (${Object.keys(before).length} files, and the later march)`, same(before, after), JSON.stringify([before, after]));
    await step('server 2: every service starts on it, but the residents stay halted', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { says: /the residents are halted[\s\S]*the world runs here/ });
    check('… and their supervisor is up all the same', (await run(...systemctl('is-active', 'wylls-ai-supervisor.service'))).status === 0);
    const now = fs.readFileSync(path.join(root, 'var/lib/wylls/world-goals/archive-w4.jsonl'));
    check('… and the judge took up its old history', sha(now.subarray(0, kept.length)) === sha(kept));
    await otherReleases(systemctl);
  }
  /** An older release and back, then a broken one: the units come and go with the programs that they start. */
  async function otherReleases(systemctl) {
    const P = 'src/scripts/devnet/production', AI = 'wylls-ai-supervisor.service', at = (c, f = '') => path.join(root, 'opt/wylls/releases', c, f), unit = (u) => fs.readFileSync(path.join(root, 'etc/systemd/system', u), 'utf8');
    /** A copy of the release that runs, under another name, with a few of its files changed. */
    const make = (c, edits) => {
      fs.cpSync(at(commit), at(c), { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
      for (const [f, change] of Object.entries({ COMMIT: () => `${c}\n`, 'src/COMMIT': () => `${c}\n`, ...edits })) { const old = fs.readFileSync(at(c, f), 'utf8'), t = change(old); if (t === old) throw new Error(`${f}: nothing to change`); fs.writeFileSync(at(c, f), t); }
      writeSums(at(c), c); return c;
    };
    // the older one's residents do not know the option that this one's unit gives them: with the wrong unit they are dead
    const older = make('a'.repeat(40), { [`${P}/systemd/${AI}`]: (t) => t.replace(/ --stay-on-halt$/m, ''), 'src/scripts/devnet/ai-supervisor.mjs': (t) => t.replaceAll("'--stay-on-halt'", "'--not-invented-yet'") });
    const broken = make('b'.repeat(40), { [`${P}/systemd/wylls-herald.service`]: (t) => t.replace(/^ExecStart=/m, 'ExecStartPre=/usr/bin/false\nExecStart=') });
    const release = (...a) => [process.execPath, [path.join(repo, 'scripts/devnet/production/vps-release.mjs'), ...a, '--root', root, '--systemctl', env.WYLLS_SYSTEMCTL, '--wait-s', '10']];
    const health = path.join(root, 'var/lib/wylls/ai-supervisor/supervisor-health.json'), stamp = () => { try { return fs.statSync(health).mtimeMs; } catch { return 0; } };
    const live = async (since) => { for (let i = 0; i < 150 && stamp() <= since; i++) await new Promise((r) => { setTimeout(r, 100); }); const up = await Promise.all(RESTART_ORDER.filter((u) => u !== 'wylls-world-goals.service').map(async (u) => (await run(...systemctl('is-active', u))).status === 0)); return stamp() > since && up.every(Boolean); };
    fs.rmSync(path.join(root, 'var/lib/wylls/ai-supervisor/HALT')); await step('the owner lets the residents act again', ...systemctl('restart', AI));
    const mine = unit(AI), heralds = unit('wylls-herald.service'); let t0 = Date.now();
    await step('another release is activated: its own residents\' unit comes with it', ...release('activate', '--release', older), { says: /wylls-ai-supervisor\.service is aaaaaaaaa's own now/ });
    check('… the unit is that release\'s, and all services run, the residents\' supervisor too', unit(AI) === fs.readFileSync(at(older, `${P}/systemd/${AI}`), 'utf8') && unit(AI) !== mine && await live(t0));
    t0 = Date.now(); await step('rollback', ...release('rollback'), { says: new RegExp(`wylls-ai-supervisor\\.service is ${commit.slice(0, 9)}'s own now`) });
    check('… the first release\'s unit is back, and all services run', unit(AI) === mine && await live(t0));
    t0 = Date.now(); await step('a broken release goes back by itself', ...release('activate', '--release', broken), { want: 1, says: /wylls-herald\.service did not come back[\s\S]*as they were: wylls-herald\.service/ });
    check('… its unit is gone again, and all services run', unit('wylls-herald.service') === heralds && await live(t0));
  }
  try {
    // --- the files a person puts in the stage directory
    const git = (...a) => { const r = spawnSync('git', a, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${a[0]}: ${r.stderr.slice(-300)}`); return r.stdout.trim(); };
    git('clone', '-q', '--shared', '--no-checkout', REPO, repo); git('-C', repo, 'sparse-checkout', 'set', ...SOURCE_PATHS.filter((x) => !x.startsWith('permutation-server'))); git('-C', repo, 'checkout', '-q', '--detach', git('-C', REPO, 'rev-parse', 'HEAD'));
    fs.cpSync(path.join(REPO, 'scripts/devnet'), path.join(repo, 'scripts/devnet'), { recursive: true });
    git('-C', repo, 'add', 'scripts/devnet');
    git('-C', repo, '-c', 'user.name=rehearsal', '-c', 'user.email=rehearsal@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'rehearsal');
    commit = git('-C', repo, 'rev-parse', 'HEAD');
    const art = path.join(T, 'art/wylls-linux-x86_64'), nd = path.join(T, 'nd/node-v20.99.0-linux-x64');
    fs.mkdirSync(path.join(art, 'bin'), { recursive: true }); fs.mkdirSync(path.join(nd, 'bin'), { recursive: true });
    const standIn = (f, name) => fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${path.join(HERE, 'rehearsal/programs.mjs')}" ${name} "$@"\n`, { mode: 0o755 });
    for (const b of ['frontier-herald', 'frontier-keeper']) standIn(path.join(art, 'bin', b), b);
    standIn(path.join(stage, 'cloudflared-linux-amd64'), 'cloudflared');
    fs.writeFileSync(path.join(art, 'COMMIT'), `${commit}\n`); fs.writeFileSync(path.join(art, 'SHA256SUMS'), ['bin/frontier-herald', 'bin/frontier-keeper'].map((f) => `${sha(fs.readFileSync(path.join(art, f)))}  ${f}\n`).join(''));
    fs.writeFileSync(path.join(nd, 'bin/node'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(nd, 'bin/npm'), `const fs = require('fs'), p = require('path'); const d = ${JSON.stringify(NPM_DIRS)}.find((x) => process.cwd().endsWith(x)); fs.cpSync(p.join(${JSON.stringify(modulesFrom)}, d, 'node_modules'), 'node_modules', { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });\n`);
    const tar = (out, dir) => { const r = spawnSync('tar', ['-czf', out, '-C', path.dirname(dir), path.basename(dir)]); if (r.status !== 0) throw new Error('tar'); };
    const wt = `wylls-linux-x86_64-${commit}.tar.gz`, nt = 'node-v20.99.0-linux-x64.tar.gz';
    tar(path.join(stage, wt), art); tar(path.join(stage, nt), nd);
    const listed = (f) => `${sha(fs.readFileSync(path.join(stage, f)))}  ${f}\n`;
    fs.writeFileSync(path.join(stage, 'SHA256SUMS.tarball'), listed(wt)); fs.writeFileSync(path.join(stage, 'SHASUMS256.txt'), listed(nt)); fs.writeFileSync(path.join(stage, 'cloudflared.sha256'), listed('cloudflared-linux-amd64')); fs.writeFileSync(path.join(stage, 'ruleset-hash'), `${PRESETS.ruleset_hash_v3}\n`);

    // --- a fresh server: the system's commands are stand-ins that write down what they were asked
    freshServer = (name) => {
    root = path.join(T, name); roots.push(root); fs.mkdirSync(root); env.WYLLS_ROOT = root; env.WYLLS_REHEARSAL_ROOT = root;
    for (const f of fs.readdirSync(T)) if (/^(pkg-|group-|user-|ufw$|ufw-rules$)/.test(f)) fs.rmSync(path.join(T, f));
    const fresh = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
    fresh('etc/os-release', 'ID=ubuntu\nVERSION_ID="24.04"\n'); fresh('root/.ssh/authorized_keys', 'made up\n'); fresh('etc/nginx/nginx.conf', 'user www-data;\nevents {\n\tworker_connections 768;\n}\n'); fresh('etc/nginx/sites-enabled/default', 'server {}\n'); fresh('etc/ssh/sshd_config.d/50-cloud-init.conf', 'PasswordAuthentication yes\n');
    };
    freshServer('server');
    const asked = path.join(T, 'asked');
    const fake = (n, body) => fs.writeFileSync(path.join(bin, n), `#!/bin/bash\necho "${n} $*" >> "${asked}"\n${body}\n`, { mode: 0o755 });
    fake('uname', 'if [ "$1" = -m ]; then echo x86_64; else /usr/bin/uname "$@"; fi'); fake('dpkg', `test -e "${T}/pkg-$2"`); fake('apt-get', `for p in "$@"; do touch "${T}/pkg-$p" 2>/dev/null; done; true`);
    fake('ufw', `case "$1" in status) if [ -e "${T}/ufw" ]; then echo "Status: active"; else echo "Status: inactive"; fi ;; --force) touch "${T}/ufw" ;; show) cat "${T}/ufw-rules" 2>/dev/null ;; allow) echo "ufw $*" >> "${T}/ufw-rules" ;; esac`);
    fake('getent', `test -e "${T}/group-$2"`); fake('groupadd', `touch "${T}/group-\${@: -1}"`); fake('id', `test -e "${T}/user-\${@: -1}"`); fake('useradd', `touch "${T}/user-\${@: -1}"`);
    fake('install', 'a=(); m=755; while [ $# -gt 0 ]; do case "$1" in -d) shift ;; -o|-g) shift 2 ;; -m) m=$2; shift 2 ;; *) a+=("$1"); shift ;; esac; done; mkdir -p "${a[@]}"; chmod "$m" "${a[@]}"');
    fake('ssh-keygen', 'true'); fake('sshd', `[ "$1" = -T ] || exit 0; echo "port 22"; echo "passwordauthentication $(cat "$WYLLS_ROOT"/etc/ssh/sshd_config.d/*.conf | awk '$1=="PasswordAuthentication"{print $2; exit}')"`);
    for (const n of ['timedatectl', 'nginx', 'systemctl', 'sysctl']) fake(n, 'true');

    // --- the owner's backup key (made up, for this directory only), and a place away from the server
    const tool = path.join(repo, 'scripts/devnet/production/state-backup.mjs'), packed = path.join(T, 'packed');
    backup = (...a) => [process.execPath, [tool, ...a]]; away = path.join(T, 'away');
    fs.mkdirSync(away);
    for (const k of ['key', 'other']) { const x = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=made-up', '-keyout', path.join(T, `${k}.pem`), '-out', path.join(T, `${k}.pub.pem`)], { encoding: 'utf8' }); if (x.status !== 0) throw new Error(`openssl: ${x.stderr}`); }
    key = path.join(T, 'key.pem'); only = (d) => { const f = fs.readdirSync(d); if (f.length !== 1) throw new Error(`${d}: ${f.length} files`); return path.join(d, f[0]); };
    /** What a person writes on the server between two runs of install.sh. (0400 files: root may write them, this user may not) */
    byHand = () => {
      const c = path.join(root, 'etc/wylls/credentials'), w = (f, data, mode) => { fs.rmSync(f, { force: true }); fs.writeFileSync(f, data, { mode }); };
      w(path.join(c, 'rpc.env'), 'WYLLS_RPC_PRIMARY=https://a.rpc.rehearsal.invalid/made-up\nWYLLS_RPC_FALLBACK=https://b.rpc.rehearsal.invalid/made-up\n', 0o400);
      w(path.join(c, 'cloudflared-tunnel.json'), '{}\n', 0o400);
      w(path.join(root, 'etc/wylls/backup-recipient.pem'), fs.readFileSync(path.join(T, 'key.pub.pem')), 0o644);
      w(path.join(root, 'etc/wylls/backup.env'), `BACKUP_ARGS=--recipient /etc/wylls/backup-recipient.pem --keep 48\nWYLLS_BACKUP_SEND=/bin/cp {} ${away}/\n`, 0o640);
    };

    harden = ['bash', [path.join(repo, 'scripts/devnet/production/bootstrap/harden.sh')]]; go = (x) => [x[0], [...x[1], '--go']];
    inst = (...more) => ['bash', [path.join(repo, 'scripts/devnet/production/bootstrap/install.sh'), '--commit', commit, '--stage', stage, ...more]];
    hosts = ['--world-host', 'world.rehearsal.invalid', '--mcp-host', 'mcp.rehearsal.invalid', '--tunnel-id', '11111111-2222-3333-4444-555555555555'];
    if (restore) { await lostAndRebuilt(); return { ok: true, steps, dir: T }; }
    await step('harden.sh without --go changes nothing', ...harden, { says: /WOULD: useradd/ });
    check('… and it changed nothing', !fs.existsSync(path.join(root, 'etc/wylls')) && !/(^|\n)(apt-get|useradd|systemctl) /.test(fs.readFileSync(asked, 'utf8')));
    fs.writeFileSync(path.join(T, 'ufw-rules'), 'ufw allow out to any port 22 proto tcp\n'); // (going out over SSH is not coming in)
    await step('harden.sh --go', ...go(harden), { says: /SSH takes keys only/ });
    check('… an outgoing rule is not taken for the one that lets SSH in', /^ufw allow 22\/tcp$/m.test(fs.readFileSync(path.join(T, 'ufw-rules'), 'utf8')));
    check('… the services\' ports are kept for them, now and after a restart', /^net\.ipv4\.ip_local_reserved_ports = 41100-41299$/m.test(fs.readFileSync(path.join(root, 'etc/sysctl.d/60-wylls-ports.conf'), 'utf8')) && /^sysctl -q -p \S+\/etc\/sysctl\.d\/60-wylls-ports\.conf$/m.test(fs.readFileSync(asked, 'utf8')));
    const first = snapshot(); fs.writeFileSync(asked, '');
    await step('harden.sh --go, twice', ...go(harden));
    check('… the second time changes nothing', same(first, snapshot()) && !/(^|\n)(apt-get|useradd|groupadd|ufw allow|systemctl (?!try-reload-or-restart ssh\n))|--force/.test(fs.readFileSync(asked, 'utf8')), fs.readFileSync(asked, 'utf8'));

    await step('install.sh of another commit is refused', 'bash', [path.join(repo, 'scripts/devnet/production/bootstrap/install.sh'), '--commit', 'c'.repeat(40), '--stage', stage], { want: 1, says: /from another commit/ });
    await step('install.sh without --go changes nothing', ...inst(...hosts), { says: /nothing was changed/ });
    check('… and it changed nothing', same(first, snapshot()) && !fs.existsSync(path.join(root, 'opt/wylls/releases', commit)));
    await step('install.sh --go: everything but the secret address', ...inst(...hosts, '--go'), { want: 3, says: /rpc\.env/ });
    byHand();
    await step('install.sh --go, after a person wrote rpc.env', ...inst(...hosts, '--go'), { says: /all settings are filled/ });
    const second = snapshot();
    await step('install.sh --go, twice', ...inst('--go'), { says: /all settings are filled/ });
    check('… the second time changes nothing', same(second, snapshot()));

    // --- the move
    await step('cutover writers before the state is refused', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { want: 1, says: /first: cutover state/ });
    await step('cutover readers', ...node('cutover', 'readers', '--commit', commit, '--go'), { says: /START|start +wylls-herald|OK +start/ });
    await step('cutover readers, twice', ...node('cutover', 'readers', '--commit', commit, '--go'));
    const busy = madeUpBundle(path.join(T, 'busy'), { about: { writersStopped: false } });
    await step('a copy taken while the old machine ran is refused', ...node('cutover', 'state', '--from', busy, '--go'), { want: 1, says: /still ran/ });
    // the last copy, made on the old machine and carried over encrypted
    const was = oldMachine(path.join(T, 'old-machine')), ps = (l) => fs.writeFileSync(path.join(T, 'ps'), `${l}\n`), lastCopy = backup('pack', ...was.args, '--last', '--recipient', path.join(T, 'key.pub.pem'), '--out', packed), bundle = path.join(T, 'bundle');
    fake('ps-list', `cat "${T}/ps"`); env.WYLLS_PS = path.join(bin, 'ps-list');
    ps('/somewhere/world4/bin/frontier-keeper --config keeper-a/keeper.toml'); await step('the last copy is refused while the old keeper runs', ...lastCopy, { want: 1, says: /still runs here: keeper A/ });
    ps('/bin/zsh /somewhere/world4/run-keeper-w4.sh'); await step('… and while only the loop that starts it is there', ...lastCopy, { want: 1, says: /the loop run-keeper-w4\.sh/ });
    ps('/bin/zsh /somewhere/run-keeper.sh'); await step('the last copy, encrypted', ...lastCopy, { says: /OK +packed/ });
    const sent = only(packed), hurt = path.join(T, 'hurt.cms'), bytes = fs.readFileSync(sent); bytes[bytes.length >> 1] ^= 1; fs.writeFileSync(hurt, bytes);
    check('… nothing readable is in it', !bytes.includes(fs.readFileSync(path.join(was.run, 'keeper-a/keeper.token'), 'utf8').trim()) && !bytes.includes('keeper.seed'));
    await step('another key does not open it', ...backup('open', sent, '--key', path.join(T, 'other.pem'), '--to', path.join(T, 'no1')), { want: 1, says: /cannot be opened/ });
    await step('one changed bit, and it does not open', ...backup('open', hurt, '--key', key, '--to', path.join(T, 'no2')), { want: 1, says: /cannot be opened/ });
    check('… and nothing of it is left behind', !fs.existsSync(path.join(T, 'no1')) && !fs.existsSync(path.join(T, 'no2')));
    await step('the owner\'s key opens it', ...backup('open', sent, '--key', key, '--to', bundle), { says: /the last copy of a move/ });
    await step('cutover state without --go changes nothing', ...node('cutover', 'state', '--from', bundle), { says: /files would be placed/ });
    check('… and it changed nothing', !fs.existsSync(path.join(root, 'etc/wylls/credentials/keeper.seed')));
    await step('cutover state', ...node('cutover', 'state', '--from', bundle, '--go'));
    for (const s of STATE.filter((x) => !x.tree && !x.special && fs.existsSync(path.join(bundle, x.from)))) { const f = path.join(root, s.to); check(`… ${s.to} is the old machine's, mode 0${s.mode.toString(8)}`, sha(fs.readFileSync(f)) === sha(fs.readFileSync(path.join(bundle, s.from))) && (fs.statSync(f).mode & 0o777) === s.mode); }
    check('… the marches in the keeper\'s journal are the old machine\'s', marches(path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite')) === marches(path.join(was.run, 'keeper-a/keeper.journal.sqlite')) && marches(path.join(was.run, 'keeper-a/keeper.journal.sqlite')).length > 5);
    await step('cutover state, twice', ...node('cutover', 'state', '--from', bundle, '--go'), { says: /done already/ });
    fs.rmSync(path.join(root, 'etc/wylls/credentials/rpc.env')); fs.writeFileSync(path.join(root, 'etc/wylls/credentials/rpc.env'), 'WYLLS_RPC_PRIMARY=https://a.rpc.rehearsal.invalid/another-key\nWYLLS_RPC_FALLBACK=https://b.rpc.rehearsal.invalid/made-up\n', { mode: 0o400 });
    await step('a new key of the RPC provider: settings again', ...node('settings', '--commit', commit, '--go'), { says: /keeper\.toml follows rpc\.env[\s\S]*try-restart/ });
    check('… and it reached the keeper, whose own lines stayed', (t => t.includes('/another-key"') && !t.includes('a.rpc.rehearsal.invalid/made-up') && t.includes('reveal_floor = 36000000'))(fs.readFileSync(path.join(root, 'etc/wylls/credentials/keeper.toml'), 'utf8')));
    await step('cutover writers without the words is refused', ...node('cutover', 'writers', '--go'), { want: 1, says: /--old-machine-stopped/ });
    await step('cutover writers', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { says: /the world runs here/ });
    const pids = () => fs.readdirSync(path.join(root, '.units')).sort().map((f) => fs.readFileSync(path.join(root, '.units', f), 'utf8')).join();
    const before = pids();
    await step('cutover writers, twice', ...node('cutover', 'writers', '--old-machine-stopped', '--go'));
    check('… the second time restarts nothing', before === pids());
    const benv = path.join(root, 'etc/wylls/backup.env'), says = fs.readFileSync(benv, 'utf8'); fs.writeFileSync(benv, says.replace(/^WYLLS_BACKUP_SEND=.*$/m, 'WYLLS_BACKUP_SEND='));
    await step('the door stays closed while a backup would not leave the server', ...node('cutover', 'public', '--go'), { want: 1, says: /WYLLS_BACKUP_SEND is empty/ }); fs.writeFileSync(benv, says);
    await step('cutover public', ...node('cutover', 'public', '--go'), { says: /the door is open/ });
    const started = fs.readFileSync(path.join(root, '.starts.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.what === 'started' || x.what === 'flag').map((x) => x.unit);
    check('every service was started, each once, in the right order', same(started, [...ORDER.readers, ...ORDER.writers, ...ORDER.public]), started.join(' '));
    const said = fs.readFileSync(path.join(root, '.log/wylls-backup.service.log'), 'utf8');
    check('the first backup was made and sent away, and no open copy is left', /OK +packed[\s\S]*OK +sent/.test(said) && fs.readdirSync(away).length === 1 && !fs.existsSync(path.join(root, 'run/wylls/backup')), said);
    const seen = JSON.parse(fs.readFileSync(path.join(root, 'run/wylls/status/health.json'), 'utf8'));
    const at = (level) => seen.checks.filter((l) => l.level === level).map((l) => l.key), other = at('FAIL').filter((k) => !/^(residents\.act$|public|mcp|cert)/.test(k));
    check('the watch sees the turns advance and every unit up; it says that no resident acts (they are switched off) and that the made-up address is not there', other.length === 0 && at('FAIL').includes('residents.act') && ['turns.posted', 'turns.behind', 'backup'].every((k) => at('OK').includes(k)), JSON.stringify(seen.checks.map((l) => `${l.level} ${l.key}`)));
    await step('where', ...node('where'), { says: /OK +public/ });

    // --- a backup that is made but cannot be sent away must reach a person: the unit fails, alert-send leaves it to the watch, the watch tells
    const systemctl = (...a) => [process.execPath, [env.WYLLS_SYSTEMCTL, ...a]], look = () => run(...systemctl('start', 'wylls-status.service'));
    fs.rmSync(path.join(root, 'etc/wylls/credentials/alert.env')); fs.writeFileSync(path.join(root, 'etc/wylls/credentials/alert.env'), `WYLLS_ALERT_FORMAT=json\nWYLLS_ALERT_URL=http://127.0.0.1:${CHAIN + shift}/told\n`, { mode: 0o400 });
    const items = (kind) => told.flatMap((m) => m.items).filter((i) => i.key === 'job.backup' && i.kind === kind).length;
    await look(); await look(); check('nobody hears of the backup while it is sent', items('fail') === 0, JSON.stringify(told));
    fs.writeFileSync(benv, says.replace(/^WYLLS_BACKUP_SEND=.*$/m, 'WYLLS_BACKUP_SEND=/usr/bin/false {}'));
    await step('a backup that cannot be sent away: its unit fails', ...systemctl('start', 'wylls-backup.service'), { want: 1 });
    await step('… alert-send leaves it to the watch', '/bin/sh', [path.join(root, 'usr/local/lib/wylls/alert-send'), 'wylls-backup.service'], { says: /the watch runs, it tells about wylls-backup\.service/, env: { STATE_DIRECTORY: path.join(root, 'var/lib/wylls/status'), WYLLS_ALERT_FORMAT: 'json', WYLLS_ALERT_URL: 'http://127.0.0.1:9/' } });
    await look(); await look(); check('… and the watch tells a person', items('fail') === 1, JSON.stringify(told));
    fs.writeFileSync(benv, says); await step('the other side takes it again', ...systemctl('start', 'wylls-backup.service'));
    await look(); await look(); check('… and the person hears that it is over', items('over') === 1, JSON.stringify(told));

    // --- and back
    await step('back', ...node('back', '--go'), { says: /nothing here writes any more/ });
    await step('back, twice', ...node('back', '--go'));
    check('every writer is stopped, and none had to be killed', !/killed/.test(fs.readFileSync(path.join(root, '.starts.jsonl'), 'utf8')) && ORDER.writers.every((u) => fs.readFileSync(path.join(root, '.units', `${u}.json`), 'utf8') === '{}'));
    // the server's state goes back to the old machine, which goes on with its own settings
    const toml = fs.readFileSync(path.join(was.run, 'keeper-a/keeper.toml'), 'utf8'), J = 'var/lib/wylls/keeper/keeper.journal.sqlite', back2 = path.join(T, 'packed-back');
    spawnSync('sqlite3', [path.join(root, J), "insert into march(note) values ('accepted on the server');"]); for (const x of ['-wal', '-shm']) fs.rmSync(path.join(root, J) + x, { force: true });
    await step('the server\'s last copy', ...backup('pack', '--last', '--server', '--recipient', path.join(T, 'key.pub.pem'), '--out', back2), { says: /OK +packed/ });
    await step('… opened', ...backup('open', only(back2), '--key', key, '--to', path.join(T, 'back')), { says: /the last copy of a move/ });
    const laid = backup('lay', path.join(T, 'back'), ...was.args);
    ps('/bin/zsh /somewhere/world4/run-keeper-w4.sh'); await step('it is not put on the old machine while a loop runs there', ...laid, { want: 1, says: /still runs here/ });
    const moved = () => fs.existsSync(path.join(was.run, 'MOVED-TO-SERVER')), wasOff = moved();
    ps('nothing'); await step('… nor is an hourly backup taken for a last copy', ...backup('lay', madeUpBundle(path.join(T, 'hourly'), { about: { writersStopped: false } }), ...was.args), { want: 1, says: /still ran/ });
    await step('… and then it is', ...laid, { says: /OK +laid/ });
    check('the restart jobs of the old machine were off since its last copy, and may start again now', wasOff && !moved());
    check('the old machine has the march of the server, its own settings, and what it had before beside it', /accepted on the server/.test(marches(path.join(was.run, 'keeper-a/keeper.journal.sqlite'))) && toml === fs.readFileSync(path.join(was.run, 'keeper-a/keeper.toml'), 'utf8') && fs.readdirSync(path.join(was.run, 'keeper-a')).some((f) => /^keeper\.journal\.sqlite\.before-/.test(f)));

    const old = madeUpBundle(path.join(T, 'old'), { about: { takenAt: new Date(Date.now() - 5 * 86_400_000).toISOString(), writersStopped: false } });
    await step('another state over the one that is there is refused', ...node('cutover', 'state', '--from', old, '--restore', '--go'), { want: 1, says: /is there already and is not the bundle's|is left from another journal/ });
    fs.writeFileSync(path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite-wal'), 'left over');
    await step('… also when only a journal\'s -wal file is left', ...node('cutover', 'state', '--from', old, '--restore', '--go'), { want: 1, says: /is left from another journal/ });
    await step('an old backup put back, with --put-aside', ...node('cutover', 'state', '--from', old, '--restore', '--put-aside', '--go'), { says: /files are in place/ });
    const kept = fs.readdirSync(path.join(root, 'var/lib/wylls')).find((d) => d.startsWith('put-aside-')), j = 'var/lib/wylls/keeper/keeper.journal.sqlite', digest = (f) => sha(fs.readFileSync(f));
    check('… the backup\'s journal is in place, the other one is kept, no -wal is beside it', digest(path.join(root, j)) === digest(path.join(old, 'keeper/keeper.journal.sqlite')) && /accepted on the server/.test(marches(path.join(root, 'var/lib/wylls', kept, 'var_lib_wylls_keeper_keeper.journal.sqlite'))) && !fs.existsSync(path.join(root, `${j}-wal`)));
    return { ok: true, steps, dir: T };
  } catch (e) {
    const logs = path.join(root, '.log'), starts = path.join(root, '.starts.jsonl'); let tail = fs.existsSync(starts) ? `\n--- what the service manager did\n${fs.readFileSync(starts, 'utf8')}` : '';
    if (fs.existsSync(logs)) for (const f of fs.readdirSync(logs)) tail += `\n--- ${f}\n${fs.readFileSync(path.join(logs, f), 'utf8').slice(-700)}`;
    log(`\n${e.message}${tail}`); return { ok: false, steps, dir: T, error: e.message };
  } finally {
    // our own processes only: the ones whose numbers the service manager wrote down, asked by their own unit
    for (const x of roots) {
      const units = fs.existsSync(path.join(x, '.units')) ? fs.readdirSync(path.join(x, '.units')).map((f) => f.replace(/\.json$/, '')) : [];
      if (units.length) await run(process.execPath, [env.WYLLS_SYSTEMCTL, 'stop', ...units], { env: { WYLLS_REHEARSAL_ROOT: x } });
    }
    chain.close(); chain.closeAllConnections?.();
    if (!keep) fs.rmSync(T, { recursive: true, force: true }); else log(`kept: ${T}`);
  }
}

// (started through the link /opt/wylls/current, with or without the units' --preserve-symlinks-main: the one path or the other)
if (process.argv[1] && fs.existsSync(process.argv[1]) && [process.argv[1], fs.realpathSync(process.argv[1])].some((p) => import.meta.url === pathToFileURL(p).href)) {
  const a = process.argv.slice(2), i = a.indexOf('--node-modules-from');
  const r = await rehearsal({ keep: a.includes('--keep'), restore: a.includes('--restore'), ...(i >= 0 ? { modulesFrom: path.resolve(a[i + 1]) } : {}) });
  console.log(r.ok ? `\nREHEARSAL PASSED: ${r.steps.length} checks` : '\nREHEARSAL FAILED'); process.exitCode = r.ok ? 0 : 1;
}
