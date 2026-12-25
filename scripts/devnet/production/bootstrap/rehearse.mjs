#!/usr/bin/env node
// rehearse: the whole move of World 4 onto a server, on this machine, inside one temporary directory, with made-up secrets.
//
//   node scripts/devnet/production/bootstrap/rehearse.mjs [--keep] [--node-modules-from REPO]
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
import { listFiles, NPM_DIRS, SOURCE_PATHS } from '../vps-release.mjs';
import { ORDER, STATE } from './move-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../../../..');
const PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes';
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** A bundle of made-up state, as state-backup.mjs writes one → its directory. `about` changes BUNDLE.json, `leave` leaves files out. */
export function madeUpBundle(dir, { about = {}, leave = [], residents = [{ id: 'made-up', nation: 1, enabled: false }] } = {}) {
  const w = (f, data) => { if (leave.includes(f)) return; fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), data, { mode: 0o600 }); };
  w('keeper/keeper.seed', randomBytes(32)); w('keeper/keeper.token', `${randomBytes(32).toString('hex')}\n`);
  w('keeper/keeper.toml', `# the old machine's\nprogram = "${PROGRAM}"\nseason = 4\nrpc = [\n  "https://old.rpc.rehearsal.invalid/x", # its own\n  "https://old2.rpc.rehearsal.invalid/x",\n]\ncluster = "devnet"\napi = "127.0.0.1:41250"\ntoken_file = "/Users/somebody/keeper.token"\nmaster_seed_file = "/Users/somebody/keeper.seed"\njournal = "/Users/somebody/keeper.journal.sqlite"\nreveal_floor = 36000000\n\n[roles]\nsettle = true\n`);
  w('keeper/keeper.journal.sqlite', Buffer.concat([Buffer.from('SQLite format 3\0'), randomBytes(4080)]));
  w('gateway/relay-master.seed', randomBytes(32)); w('gateway/invite.secret', randomBytes(32).toString('hex')); w('gateway/relay-state.json', '{"madeUp":true}\n'); w('gateway/resident-turns/a/1.json', '{}\n');
  w('judges/archive-w4.jsonl', ''); w('mcp/keys.json', '{\n  "v": 1,\n  "keys": []\n}\n');
  w('residents/ai-residents.json', JSON.stringify({ world: 'world4', gateway: 'http://127.0.0.1:41233', herald: 'http://127.0.0.1:41240', stateRoot: '/Users/somebody/residents', residents }));
  for (const r of residents) w(`residents/state/${r.id}/wallet.json`, 'made up: not a key\n');
  w('residents/state/HALT', ''); w('residents/state/supervisor-health.json', '{"old":true}\n');
  w('BUNDLE.json', `${JSON.stringify({ schema: 'wylls-state-bundle-v1', world: 4, program: PROGRAM, season: 4, takenAt: new Date().toISOString(), writersStopped: true, ...about }, null, 2)}\n`);
  sums(dir); return dir;
}
export const sums = (dir) => { fs.rmSync(path.join(dir, 'SHA256SUMS'), { force: true }); fs.writeFileSync(path.join(dir, 'SHA256SUMS'), listFiles(dir).map((f) => `${sha(fs.readFileSync(path.join(dir, f)))}  ${f}\n`).join('')); };

async function freeShift(ports) {
  const free = (p) => new Promise((r) => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => s.close(() => r(true))); });
  for (let shift = 2000 + 300 * (process.pid % 10); shift < 7000; shift += 300) if ((await Promise.all(ports.map((p) => free(p + shift)))).every(Boolean)) return shift;
  throw new Error('no free ports');
}

export async function rehearsal({ keep = false, modulesFrom = REPO, log = console.log } = {}) {
  const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-move-'))), root = path.join(T, 'server'), stage = path.join(T, 'stage'), repo = path.join(stage, 'repo'), bin = path.join(T, 'bin');
  for (const d of [root, stage, bin]) fs.mkdirSync(d);
  const steps = [];
  const chain = http.createServer((q, r) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', async () => { try { const a = await answer(q.url, { body: t }); r.writeHead(200, { 'content-type': 'application/json' }); r.end(await a.text()); } catch { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'not in the made-up chain' } })); } }); });
  const world = freezeWorld({ minutes: 1000, stopAt: Infinity }), t0 = Date.now(), answer0 = chainFetch(world, { get now() { return GENESIS + 600 * 60 + Math.floor((Date.now() - t0) / 1000); } }, { sol: () => [5, 5, 5, 5] });
  const answer = async (u, i) => { const a = await answer0(u, i); return { text: async () => JSON.stringify(await a.json()) }; };
  await new Promise((r) => { chain.listen(0, '127.0.0.1', r); });
  const shift = await freeShift([41230, 41233, 41240, 41246, 41250, 41160]);
  const which = (c) => spawnSync('/bin/sh', ['-c', `command -v ${c}`], { encoding: 'utf8' }).stdout.trim();
  const guard = path.join(REPO, 'scripts/ci/no-keys-guard.mjs');
  const env = { ...process.env, PATH: `${bin}:${path.dirname(process.execPath)}:${process.env.PATH}`, WYLLS_ROOT: root, WYLLS_SYSTEMCTL: path.join(HERE, 'rehearsal/mini-systemctl.mjs'), WYLLS_STAGE_ARGS: '--any-arch',
    WYLLS_REHEARSAL_ROOT: root, WYLLS_REHEARSAL_SHIFT: String(shift), WYLLS_REHEARSAL_RPC_PORT: String(chain.address().port), WYLLS_REHEARSAL_OWNER: String(process.pid), WYLLS_REHEARSAL_HERALD_READS_MS: '4000',
    WYLLS_REHEARSAL_FIXTURES: path.join(REPO, 'scripts/devnet/test/fixtures'), WYLLS_REHEARSAL_CLOUDFLARED: which('cloudflared'), WYLLS_REHEARSAL_NODE_OPTIONS: `--import ${pathToFileURL(guard)} --import ${pathToFileURL(path.join(HERE, 'rehearsal/inside.mjs'))}` };
  delete env.NODE_OPTIONS;
  const run = (cmd, args, o = {}) => new Promise((res) => { const c = spawn(cmd, args, { env: { ...env, ...o.env }, cwd: T, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { out += d; }); c.on('error', (e) => res({ status: -1, out: e.message })); c.on('close', (status) => res({ status, out })); });
  /** One step: it must end as expected (`want` = exit code) and say `says`. */
  const step = async (name, cmd, args, { want = 0, says = null, env: e } = {}) => {
    const at = Date.now(), r = await run(cmd, args, { env: e }), ok = r.status === want && (!says || says.test(r.out));
    steps.push({ name, ok, ms: Date.now() - at }); log(`${ok ? 'OK  ' : 'FAIL'} ${name} (${((Date.now() - at) / 1000).toFixed(1)} s)`);
    if (!ok) throw Object.assign(new Error(`${name}: ended ${r.status}, expected ${want}${says ? ` and ${says}` : ''}\n${r.out.slice(-3000)}`), { out: r.out });
    return r.out;
  };
  const check = (name, ok, detail = '') => { steps.push({ name, ok: Boolean(ok), ms: 0 }); log(`${ok ? 'OK  ' : 'FAIL'} ${name}`); if (!ok) throw new Error(`${name} ${detail}`); };
  const move = [path.join(repo, 'scripts/devnet/production/bootstrap/world-move.mjs')], M = ['--root', root, '--systemctl', env.WYLLS_SYSTEMCTL, '--port-shift', String(shift), '--any-arch', '--wait-s', '15'];
  const node = (...a) => [process.execPath, [...move, ...a, ...M]];
  const snapshot = () => Object.fromEntries(listFiles(root).filter((f) => !/^(\.|run\/|var\/log\/|etc\/wylls\/(backup|move\.json)|opt\/)/.test(f)).map((f) => [f, `${fs.statSync(path.join(root, f)).mode & 0o777} ${sha(fs.readFileSync(path.join(root, f)))}`]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  try {
    // --- the files a person puts in the stage directory
    const git = (...a) => { const r = spawnSync('git', a, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${a[0]}: ${r.stderr.slice(-300)}`); return r.stdout.trim(); };
    git('clone', '-q', '--shared', '--no-checkout', REPO, repo); git('-C', repo, 'sparse-checkout', 'set', ...SOURCE_PATHS.filter((x) => !x.startsWith('permutation-server'))); git('-C', repo, 'checkout', '-q', '--detach', git('-C', REPO, 'rev-parse', 'HEAD'));
    fs.cpSync(path.join(REPO, 'scripts/devnet'), path.join(repo, 'scripts/devnet'), { recursive: true });
    git('-C', repo, 'add', 'scripts/devnet');
    git('-C', repo, '-c', 'user.name=rehearsal', '-c', 'user.email=rehearsal@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'rehearsal');
    const commit = git('-C', repo, 'rev-parse', 'HEAD');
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
    const fresh = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
    fresh('etc/os-release', 'ID=ubuntu\nVERSION_ID="24.04"\n'); fresh('root/.ssh/authorized_keys', 'made up\n'); fresh('etc/nginx/nginx.conf', 'user www-data;\nevents {\n\tworker_connections 768;\n}\n'); fresh('etc/nginx/sites-enabled/default', 'server {}\n'); fresh('etc/ssh/sshd_config.d/50-cloud-init.conf', 'PasswordAuthentication yes\n');
    const asked = path.join(T, 'asked');
    const fake = (n, body) => fs.writeFileSync(path.join(bin, n), `#!/bin/bash\necho "${n} $*" >> "${asked}"\n${body}\n`, { mode: 0o755 });
    fake('uname', 'if [ "$1" = -m ]; then echo x86_64; else /usr/bin/uname "$@"; fi'); fake('dpkg', `test -e "${T}/pkg-$2"`); fake('apt-get', `for p in "$@"; do touch "${T}/pkg-$p" 2>/dev/null; done; true`);
    fake('ufw', `case "$1" in status) if [ -e "${T}/ufw" ]; then echo "Status: active"; else echo "Status: inactive"; fi ;; --force) touch "${T}/ufw" ;; esac`);
    fake('getent', `test -e "${T}/group-$2"`); fake('groupadd', `touch "${T}/group-\${@: -1}"`); fake('id', `test -e "${T}/user-\${@: -1}"`); fake('useradd', `touch "${T}/user-\${@: -1}"`);
    fake('install', 'a=(); m=755; while [ $# -gt 0 ]; do case "$1" in -d) shift ;; -o|-g) shift 2 ;; -m) m=$2; shift 2 ;; *) a+=("$1"); shift ;; esac; done; mkdir -p "${a[@]}"; chmod "$m" "${a[@]}"');
    fake('ssh-keygen', 'true'); fake('sshd', `[ "$1" = -T ] || exit 0; echo "port 22"; echo "passwordauthentication $(cat "${root}"/etc/ssh/sshd_config.d/*.conf | awk '$1=="PasswordAuthentication"{print $2; exit}')"`);
    for (const n of ['timedatectl', 'nginx', 'systemctl']) fake(n, 'true');

    const harden = ['bash', [path.join(repo, 'scripts/devnet/production/bootstrap/harden.sh')]], go = (x) => [x[0], [...x[1], '--go']];
    await step('harden.sh without --go changes nothing', ...harden, { says: /WOULD: useradd/ });
    check('… and it changed nothing', !fs.existsSync(path.join(root, 'etc/wylls')) && !/(^|\n)(apt-get|useradd|systemctl) /.test(fs.readFileSync(asked, 'utf8')));
    await step('harden.sh --go', ...go(harden), { says: /SSH takes keys only/ });
    const first = snapshot(); fs.writeFileSync(asked, '');
    await step('harden.sh --go, twice', ...go(harden));
    check('… the second time changes nothing', same(first, snapshot()) && !/(^|\n)(apt-get|useradd|groupadd|systemctl) |--force/.test(fs.readFileSync(asked, 'utf8')), fs.readFileSync(asked, 'utf8'));

    const inst = (...more) => ['bash', [path.join(repo, 'scripts/devnet/production/bootstrap/install.sh'), '--commit', commit, '--stage', stage, ...more]];
    const hosts = ['--world-host', 'world.rehearsal.invalid', '--mcp-host', 'mcp.rehearsal.invalid', '--tunnel-id', '11111111-2222-3333-4444-555555555555'];
    await step('install.sh of another commit is refused', 'bash', [path.join(repo, 'scripts/devnet/production/bootstrap/install.sh'), '--commit', 'c'.repeat(40), '--stage', stage], { want: 1, says: /from another commit/ });
    await step('install.sh without --go changes nothing', ...inst(...hosts), { says: /nothing was changed/ });
    check('… and it changed nothing', same(first, snapshot()) && !fs.existsSync(path.join(root, 'opt/wylls/releases', commit)));
    await step('install.sh --go: everything but the secret address', ...inst(...hosts, '--go'), { want: 3, says: /rpc\.env/ });
    fs.rmSync(path.join(root, 'etc/wylls/credentials/rpc.env')); // (0400: root may write it, this user may not)
    fs.writeFileSync(path.join(root, 'etc/wylls/credentials/rpc.env'), 'WYLLS_RPC_PRIMARY=https://a.rpc.rehearsal.invalid/made-up\nWYLLS_RPC_FALLBACK=https://b.rpc.rehearsal.invalid/made-up\n', { mode: 0o400 });
    fs.writeFileSync(path.join(root, 'etc/wylls/credentials/cloudflared-tunnel.json'), '{}\n', { mode: 0o400 });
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
    const bundle = madeUpBundle(path.join(T, 'bundle'));
    await step('cutover state without --go changes nothing', ...node('cutover', 'state', '--from', bundle), { says: /files would be placed/ });
    check('… and it changed nothing', !fs.existsSync(path.join(root, 'etc/wylls/credentials/keeper.seed')));
    await step('cutover state', ...node('cutover', 'state', '--from', bundle, '--go'));
    for (const s of STATE.filter((x) => !x.tree && !x.special && fs.existsSync(path.join(bundle, x.from)))) { const f = path.join(root, s.to); check(`… ${s.to} is the old machine's, mode 0${s.mode.toString(8)}`, sha(fs.readFileSync(f)) === sha(fs.readFileSync(path.join(bundle, s.from))) && (fs.statSync(f).mode & 0o777) === s.mode); }
    await step('cutover state, twice', ...node('cutover', 'state', '--from', bundle, '--go'), { says: /done already/ });
    await step('cutover writers without the words is refused', ...node('cutover', 'writers', '--go'), { want: 1, says: /--old-machine-stopped/ });
    await step('cutover writers', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { says: /the world runs here/ });
    const pids = () => fs.readdirSync(path.join(root, '.units')).sort().map((f) => fs.readFileSync(path.join(root, '.units', f), 'utf8')).join();
    const before = pids();
    await step('cutover writers, twice', ...node('cutover', 'writers', '--old-machine-stopped', '--go'));
    check('… the second time restarts nothing', before === pids());
    await step('cutover public', ...node('cutover', 'public', '--go'), { says: /the door is open/ });
    const started = fs.readFileSync(path.join(root, '.starts.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.what === 'started' || x.what === 'flag').map((x) => x.unit);
    check('every service was started, each once, in the right order', same(started, [...ORDER.readers, ...ORDER.writers, ...ORDER.public]), started.join(' '));
    const seen = JSON.parse(fs.readFileSync(path.join(root, 'run/wylls/status/health.json'), 'utf8'));
    const at = (level) => seen.checks.filter((l) => l.level === level).map((l) => l.key), other = at('FAIL').filter((k) => !/^(residents\.act$|public|mcp|cert)/.test(k));
    check('the watch sees the turns advance and every unit up; it says that no resident acts (they are switched off) and that the made-up address is not there', other.length === 0 && at('FAIL').includes('residents.act') && ['turns.posted', 'turns.behind'].every((k) => at('OK').includes(k)), JSON.stringify(seen.checks.map((l) => `${l.level} ${l.key}`)));
    await step('where', ...node('where'), { says: /OK +public/ });

    // --- and back
    await step('back', ...node('back', '--go'), { says: /nothing here writes any more/ });
    await step('back, twice', ...node('back', '--go'));
    check('every writer is stopped, and none had to be killed', !/killed/.test(fs.readFileSync(path.join(root, '.starts.jsonl'), 'utf8')) && ORDER.writers.every((u) => fs.readFileSync(path.join(root, '.units', `${u}.json`), 'utf8') === '{}'));
    const old = madeUpBundle(path.join(T, 'old'), { about: { takenAt: new Date(Date.now() - 5 * 86_400_000).toISOString(), writersStopped: false } });
    await step('another state over the one that is there is refused', ...node('cutover', 'state', '--from', old, '--restore', '--go'), { want: 1, says: /is there already and is not the bundle's|is left from another journal/ });
    fs.writeFileSync(path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite-wal'), 'left over');
    await step('… also when only a journal\'s -wal file is left', ...node('cutover', 'state', '--from', old, '--restore', '--go'), { want: 1, says: /is left from another journal/ });
    await step('an old backup put back, with --put-aside', ...node('cutover', 'state', '--from', old, '--restore', '--put-aside', '--go'), { says: /files are in place/ });
    const kept = fs.readdirSync(path.join(root, 'var/lib/wylls')).find((d) => d.startsWith('put-aside-')), j = 'var/lib/wylls/keeper/keeper.journal.sqlite', digest = (f) => sha(fs.readFileSync(f));
    check('… the backup\'s journal is in place, the other one is kept, no -wal is beside it', digest(path.join(root, j)) === digest(path.join(old, 'keeper/keeper.journal.sqlite')) && digest(path.join(root, 'var/lib/wylls', kept, 'var_lib_wylls_keeper_keeper.journal.sqlite')) === digest(path.join(bundle, 'keeper/keeper.journal.sqlite')) && !fs.existsSync(path.join(root, `${j}-wal`)));
    return { ok: true, steps, dir: T };
  } catch (e) {
    const logs = path.join(root, '.log'), starts = path.join(root, '.starts.jsonl'); let tail = fs.existsSync(starts) ? `\n--- what the service manager did\n${fs.readFileSync(starts, 'utf8')}` : '';
    if (fs.existsSync(logs)) for (const f of fs.readdirSync(logs)) tail += `\n--- ${f}\n${fs.readFileSync(path.join(logs, f), 'utf8').slice(-700)}`;
    log(`\n${e.message}${tail}`); return { ok: false, steps, dir: T, error: e.message };
  } finally {
    // our own processes only: the ones whose numbers the service manager wrote down, asked by their own unit
    const units = fs.existsSync(path.join(root, '.units')) ? fs.readdirSync(path.join(root, '.units')).map((f) => f.replace(/\.json$/, '')) : [];
    if (units.length) await run(process.execPath, [env.WYLLS_SYSTEMCTL, 'stop', ...units]);
    chain.close(); chain.closeAllConnections?.();
    if (!keep) fs.rmSync(T, { recursive: true, force: true }); else log(`kept: ${T}`);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const a = process.argv.slice(2), i = a.indexOf('--node-modules-from');
  const r = await rehearsal({ keep: a.includes('--keep'), ...(i >= 0 ? { modulesFrom: path.resolve(a[i + 1]) } : {}) });
  console.log(r.ok ? `\nREHEARSAL PASSED: ${r.steps.length} checks` : '\nREHEARSAL FAILED'); process.exitCode = r.ok ? 0 : 1;
}
