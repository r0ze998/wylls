#!/usr/bin/env node
// rehearse: the whole move of World 4 onto a server, on this machine, inside one temporary directory, with made-up secrets.
//
//   node scripts/devnet/production/bootstrap/rehearse.mjs [--keep] [--node-modules-from REPO]
//
//   … --restore      the other half: a server makes its encrypted backup, is lost, and an empty one is rebuilt from that file alone;
//                    then another release is activated on it, rolled back, and a broken one goes back by itself
//   … --no-key       no key exists anywhere: `openssl` is a stand-in too (rehearsal/fake-openssl.mjs), which encrypts nothing, the gateway's
//                    operator token is a line of text, and CI's guard against keys is in every Node program. For a place where no key may
//                    be made, not even one to throw away. The encryption is then NOT TESTED, and every line it touches says so
//
// It really runs harden.sh, install.sh and world-move.mjs (every step twice, to prove that twice is safe), from a clone of the
// commit that is checked out (plus your changes under scripts/devnet), and a small service manager starts every service from the
// shipped unit files. Real programs: the judges, the public MCP server, the AI residents' supervisor (its residents switched off),
// the watch, the alert, the status view; the gateway's settings reader. Stand-ins: herald, keeper, gateway, the tunnel's run, the
// chain, apt/ufw/sshd/nginx. Nothing leaves this machine, no port of a real world is touched. The world's seeds are lines of text; the
// only key is the backup's own (`openssl req`, thrown away at the end), and with --no-key there is none.
// NOT PROVEN here: Linux itself, users and rights, the hardening, restarts by systemd, a reboot, Cloudflare, a real chain.
// Exit 0 = every step did what it should.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PRESETS } from '../../../../permutation-gateway/client/src/frontier/abi-v2-presets.mjs';
import { chainFetch, freezeWorld, GENESIS } from '../../test/fixtures/freeze-world.mjs';
import { PAGE_DIR } from '../release-files.mjs';
import { listFiles, NPM_DIRS, RESTART_ORDER, SOURCE_PATHS, writeSums } from '../vps-release.mjs';
import { ORDER, STATE } from './move-lib.mjs';
import { fakeOpenssl, madeUpPair } from './rehearsal/fake-openssl.mjs';
import { fakeSystem, freshRoot } from './rehearsal/fake-system.mjs';
import { madeUpBundle, madeUpHistory, marches, oldMachine, ORIGIN, sha, sums } from './rehearsal/made-up-state.mjs';
import { BROKEN, filledIn, OLDER } from './rehearsal/other-releases.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../../../..');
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

export async function rehearsal({ keep = false, restore = false, noKey = false, modulesFrom = REPO, log = console.log } = {}) {
  const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-move-'))), stage = path.join(T, 'stage'), repo = path.join(stage, 'repo'), bin = path.join(T, 'bin');
  let root = path.join(T, 'server'); const roots = [];
  for (const d of [stage, bin]) fs.mkdirSync(d);
  const steps = [], told = []; // (told: what the owner's channel was sent)
  const chain = http.createServer((q, r) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', async () => { if (q.url === '/told') { told.push(JSON.parse(t)); r.end('{}'); return; } if (q.url === '/h/status') { r.end(JSON.stringify({ foldedThrough: 3, provinces: 67 })); return; } // (the old machine's herald)
 try { const a = await answer(q.url, { body: t }); r.writeHead(200, { 'content-type': 'application/json' }); r.end(await a.text()); } catch { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'not in the made-up chain' } })); } }); });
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
  if (noKey) { await import(pathToFileURL(guard).href); env.NODE_OPTIONS = `--import ${pathToFileURL(guard)}`; log('No key is made: `openssl` is a stand-in that encrypts nothing. The encryption is not tested.'); }
  const run = (cmd, args, o = {}) => new Promise((res) => { const c = spawn(cmd, args, { env: { ...env, ...o.env }, cwd: T, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { out += d; }); c.on('error', (e) => res({ status: -1, out: e.message })); c.on('close', (status) => res({ status, out })); });
  let freshServer;
  /** One step: it must end as expected (`want` = exit code) and say `says`. */
  const step = async (name, cmd, args, { want = 0, says = null, env: e } = {}) => {
    if (noKey && /\/state-backup\.mjs$/.test(args[0])) name += ' [stand-in for openssl: the encryption was not tested]';
    const at = Date.now(), r = await run(cmd, args, { env: e }), ok = r.status === want && (!says || says.test(r.out));
    steps.push({ name, ok, ms: Date.now() - at }); log(`${ok ? 'OK  ' : 'FAIL'} ${name} (${((Date.now() - at) / 1000).toFixed(1)} s)`);
    if (!ok) throw Object.assign(new Error(`${name}: ended ${r.status}, expected ${want}${says ? ` and ${says}` : ''}\n${r.out.slice(-3000)}`), { out: r.out });
    return r.out;
  };
  const check = (name, ok, detail = '') => { steps.push({ name, ok: Boolean(ok), ms: 0 }); log(`${ok ? 'OK  ' : 'FAIL'} ${name}`); if (!ok) throw new Error(`${name} ${detail}`); };
  const move = [path.join(repo, 'scripts/devnet/production/bootstrap/world-move.mjs')], M = (waitS) => ['--root', root, '--systemctl', env.WYLLS_SYSTEMCTL, '--port-shift', String(shift), '--any-arch', '--wait-s', String(waitS)];
  const node = (...a) => [process.execPath, [...move, ...a, ...M(15)]], atOnce = (...a) => [process.execPath, [...move, ...a, ...M(1)]];
  /** The guide's step after `cutover readers`: wait until `where` says that the herald has caught up. (Before that, `cutover writers` starts nothing.) */
  const caughtUp = async (name) => { const says = /herald +has caught up with the chain, and knows the world from its first transaction on/; let r; for (let i = 0; i < 40; i++) { r = await run(...node('where')); if (says.test(r.out)) break; await new Promise((x) => { setTimeout(x, 500); }); } check(name, says.test(r.out), r.out.slice(-900)); };
  const systemctl = (...a) => [process.execPath, [env.WYLLS_SYSTEMCTL, ...a]];
  const snapshot = (of = () => true) => Object.fromEntries(listFiles(root).filter((f) => !/^(\.|run\/|var\/log\/|etc\/wylls\/(backup|move\.json)|opt\/)/.test(f) && of(f)).map((f) => [f, `${fs.statSync(path.join(root, f)).mode & 0o777} ${sha(fs.readFileSync(path.join(root, f)))}`]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** The hourly unit had its place for the open copy, and nothing is in it any more. */
  const noOpenCopy = () => { const d = path.join(root, 'var/lib/wylls/backup-open'); return fs.existsSync(d) && fs.readdirSync(d).length === 0; };
  /** What the keeper has read of the chain, beside its journal `j` → [[file, digest], …]; and what the keeper on the server said of it at its last start. */
  const store = (j) => listFiles(`${j}.feed`).map((f) => [f, sha(fs.readFileSync(path.join(`${j}.feed`, f)))]), saidLast = (unit) => fs.readFileSync(path.join(root, `.log/${unit}.service.log`), 'utf8').match(/^it (goes on|reads the|has no history).*$/gm)?.at(-1), keeperSaid = () => saidLast('wylls-keeper');
  /** A herald's store from one machine to another, in the order of the guide (its `scp` is a `cp` here): the list first, then the files that it names. */
  const fetched = async (from, to) => { fs.mkdirSync(to); await step('the history is copied while its herald writes to it', '/bin/sh', ['-c', `cd "${from}" && cp manifest.json seg-*.log "${to}/"`]); return to; };
  /** The RPC of the server that is set up now has forgotten the beginning of the world. */
  const forgotten = () => fs.writeFileSync(path.join(root, '.rpc-begins-at'), String(ORIGIN.slot + 1000));
  let commit, inst, hosts, harden, go, byHand, backup, away, key, only; // (set below; used by the restore half)
  async function lostAndRebuilt() {
    let past = null; // (the copy of server 1's history)
    const ready = async (which) => {
      await step(`${which}: harden.sh`, ...go(harden)); fs.mkdirSync(path.join(root, 'etc/wylls/credentials'), { recursive: true }); byHand();
      await step(`${which}: install.sh`, ...inst(...hosts, '--go'), { says: /all settings are filled/ });
      if (past) await step(`${which}: cutover history, from the copy that was fetched while server 1 lived`, ...node('cutover', 'history', '--from', past, '--go'), { says: /3 transactions are in place/ });
      await step(`${which}: cutover readers`, ...node('cutover', 'readers', '--commit', commit, '--go'), { says: past ? /^(?![\s\S]*WARN +history)/ : /WARN +history +no history was brought along/ }); await caughtUp(`${which}: \`where\` says when the herald has caught up`);
    };
    const J = 'var/lib/wylls/keeper/keeper.journal.sqlite';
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
    check('… it is away, and no open copy is left', noOpenCopy());
    await step('the drill: the backup can be opened', ...backup('check', file, '--key', key), { says: /OK +opened/ });
    // (what the herald has read is in no hourly backup: the guide says to fetch it now and then)
    past = await fetched(path.join(root, 'var/lib/wylls/herald/data/findex/archive'), path.join(T, 'history'));
    await run(...systemctl('stop', 'wylls-herald.service')); fs.rmSync(root, { recursive: true, force: true }); roots.pop();
    check('server 1 is lost', !fs.existsSync(root));
    freshServer('server2'); forgotten();
    await step('server 2: harden.sh, SSH from one address only', ...go(harden), { env: { ADMIN_SSH_CIDR: '203.0.113.7/32' } }); await ready('server 2');
    const rules = fs.readFileSync(path.join(T, 'ufw-rules'), 'utf8'); check('… and the second run did not open SSH to everybody', /from 203\.0\.113\.7\/32 to any port 22/.test(rules) && !/allow 22/.test(rules), rules);
    check('… and the herald goes on after what it knew, although its RPC has forgotten the beginning of the world', saidLast('wylls-herald') === 'it goes on after transaction 3', saidLast('wylls-herald'));
    const opened = path.join(T, 'opened'); await step('the owner opens the backup', ...backup('open', file, '--key', key, '--to', opened));
    { const f = path.join(opened, 'BUNDLE.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), takenAt: new Date(Date.now() - 10 * 3_600_000).toISOString() })); sums(opened); } // (it is ten hours old, as backups are)
    await step('… it is not taken for the last copy of a move', ...node('cutover', 'state', '--from', path.join(T, 'opened'), '--go'), { want: 1, says: /still ran/ });
    await step('server 2: the state is restored', ...node('cutover', 'state', '--from', path.join(T, 'opened'), '--restore', '--go'));
    const after = held();
    check(`everything is back as it was (${Object.keys(before).length} files, and the later march)`, same(before, after), JSON.stringify([before, after]));
    await step('server 2: every service starts on it, but the residents stay halted', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { says: /the residents are halted[\s\S]*the world runs here/ });
    check('… and the keeper goes on after what it had read of the chain', keeperSaid() === 'it goes on after record 2', keeperSaid());
    check('… and their supervisor is up all the same', (await run(...systemctl('is-active', 'wylls-ai-supervisor.service'))).status === 0);
    const now = fs.readFileSync(path.join(root, 'var/lib/wylls/world-goals/archive-w4.jsonl'));
    check('… and the judge took up its old history', sha(now.subarray(0, kept.length)) === sha(kept));
    await otherReleases();
  }
  /** An older release and back, then a broken one: the units come and go with the programs that they start. */
  async function otherReleases() {
    const P = 'src/scripts/devnet/production', AI = 'wylls-ai-supervisor.service', at = (c, f = '') => path.join(root, 'opt/wylls/releases', c, f), unit = (u) => fs.readFileSync(path.join(root, 'etc/systemd/system', u), 'utf8');
    /** A copy of the release that runs, under another name, with a few of its files changed. */
    const make = (c, edits) => {
      fs.cpSync(at(commit), at(c), { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
      for (const [f, change] of Object.entries({ COMMIT: () => `${c}\n`, 'src/COMMIT': () => `${c}\n`, ...edits })) { const old = fs.readFileSync(at(c, f), 'utf8'), t = change(old); if (t === old) throw new Error(`${f}: nothing to change`); fs.writeFileSync(at(c, f), t); }
      writeSums(at(c), c); return c;
    };
    const src = (edits) => Object.fromEntries(Object.entries(edits).map(([f, change]) => [`src/${f}`, change]));
    const older = make('a'.repeat(40), src(OLDER)), broken = make('b'.repeat(40), src(BROKEN));
    const release = (...a) => [process.execPath, [path.join(repo, 'scripts/devnet/production/vps-release.mjs'), ...a, '--root', root, '--systemctl', env.WYLLS_SYSTEMCTL, '--port-shift', String(shift), ...(a.includes('--wait-s') ? [] : ['--wait-s', '10'])]];
    const health = path.join(root, 'var/lib/wylls/ai-supervisor/supervisor-health.json'), stamp = () => { try { return fs.statSync(health).mtimeMs; } catch { return 0; } };
    const live = async (since) => { for (let i = 0; i < 150 && stamp() <= since; i++) await new Promise((r) => { setTimeout(r, 100); }); const up = await Promise.all(RESTART_ORDER.filter((u) => u !== 'wylls-world-goals.service').map(async (u) => (await run(...systemctl('is-active', u))).status === 0)); return stamp() > since && up.every(Boolean); };
    fs.rmSync(path.join(root, 'var/lib/wylls/ai-supervisor/HALT')); await step('the owner lets the residents act again', ...systemctl('restart', AI));
    const mine = unit(AI), heralds = unit('wylls-herald.service'); let t0 = Date.now();
    // (its herald has a long history to go through before it answers, and the MCP server, started before that, ends)
    const slow = path.join(root, '.herald-opens-after'); fs.writeFileSync(slow, '18000');
    await step('another release is activated, and its herald takes 18 s to its first answer: its own residents\' unit comes with it', ...release('activate', '--release', older, '--wait-s', '60'), { says: /wylls-ai-supervisor\.service is aaaaaaaaa's own now/ });
    check('… the unit is that release\'s, and all services run, the residents\' supervisor too', unit(AI) === fs.readFileSync(at(older, `${P}/systemd/${AI}`), 'utf8') && unit(AI) !== mine && await live(t0));
    check('… and the door, closed as it is between the walk-through and the opening day, stays closed', (await run(...systemctl('is-active', 'wylls-tunnel.service'))).status !== 0);
    fs.rmSync(slow); t0 = Date.now(); await step('rollback', ...release('rollback'), { says: new RegExp(`wylls-ai-supervisor\\.service is ${commit.slice(0, 9)}'s own now`) });
    check('… the first release\'s unit is back, and all services run', unit(AI) === mine && await live(t0));
    t0 = Date.now(); await step('a broken release goes back by itself', ...release('activate', '--release', broken), { want: 1, says: /wylls-herald\.service did not come back[\s\S]*as they were: wylls-herald\.service/ });
    check('… its unit is gone again, and all services run', unit('wylls-herald.service') === heralds && await live(t0));
    const before = make('c'.repeat(40), { 'bin/frontier-keeper': (t) => t.replace('health_file; ', '') });
    // (the services run and write into var/: what `activate` could have changed is the rest, and through the service manager what runs)
    const touched = () => [snapshot((f) => !f.startsWith('var/')), fs.readFileSync(path.join(root, '.starts.jsonl'), 'utf8')], was = touched();
    await step('a release whose keeper would refuse this server\'s keeper.toml is not activated', ...release('activate', '--release', before), { want: 2, says: /health_file, which this release's keeper does not know[\s\S]*Nothing was changed/ });
    check('… and nothing was changed', same(was, touched()) && fs.realpathSync(path.join(root, 'opt/wylls/current')) === fs.realpathSync(at(commit)));
  }
  try {
    // --- the files a person puts in the stage directory
    const git = (...a) => { const r = spawnSync('git', a, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${a[0]}: ${r.stderr.slice(-300)}`); return r.stdout.trim(); };
    git('clone', '-q', '--shared', '--no-checkout', REPO, repo); git('-C', repo, 'sparse-checkout', 'set', ...SOURCE_PATHS.filter((x) => !x.startsWith('permutation-server'))); git('-C', repo, 'checkout', '-q', '--detach', git('-C', REPO, 'rev-parse', 'HEAD'));
    fs.cpSync(path.join(REPO, 'scripts/devnet'), path.join(repo, 'scripts/devnet'), { recursive: true });
    git('-C', repo, 'add', 'scripts/devnet');
    // (stage refuses a commit with a blank in its terms or privacy page: in this copy somebody has filled them in)
    for (const f of ['terms.html', 'privacy.html'].map((x) => `${PAGE_DIR}/${x}`)) { const r = spawnSync('git', ['-C', repo, 'show', `HEAD:${f}`], { encoding: 'utf8' }); if (r.status !== 0) continue; fs.mkdirSync(path.join(repo, PAGE_DIR), { recursive: true }); fs.writeFileSync(path.join(repo, f), filledIn(r.stdout)); git('-C', repo, 'add', '--sparse', f); }
    git('-C', repo, '-c', 'user.name=rehearsal', '-c', 'user.email=rehearsal@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'rehearsal');
    commit = git('-C', repo, 'rev-parse', 'HEAD');
    const art = path.join(T, 'art/wylls-linux-x86_64'), nd = path.join(T, 'nd/node-v20.99.0-linux-x64');
    fs.mkdirSync(path.join(art, 'bin'), { recursive: true }); fs.mkdirSync(path.join(nd, 'bin'), { recursive: true });
    // (the keeper's has the words in it by which the tools see what a keeper knows: keeperKnows in release-files.mjs)
    const knows = '# health_file; each write now keeps back what it needs itself\n', standIn = (f, name) => fs.writeFileSync(f, `#!/bin/sh\n${name === 'frontier-keeper' ? knows : ''}exec "${process.execPath}" "${path.join(HERE, 'rehearsal/programs.mjs')}" ${name} "$@"\n`, { mode: 0o755 });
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
    const sys = fakeSystem({ bin, dir: T }), { fake, asked } = sys;
    freshServer = (name) => {
    root = path.join(T, name); roots.push(root); fs.mkdirSync(root); env.WYLLS_ROOT = root; env.WYLLS_REHEARSAL_ROOT = root;
    sys.forget(); freshRoot(root);
    };
    freshServer('server');

    // --- the owner's backup key (made up, for this directory only), and a place away from the server
    const tool = path.join(repo, 'scripts/devnet/production/state-backup.mjs'), packed = path.join(T, 'packed');
    backup = (...a) => [process.execPath, [tool, ...a]]; away = path.join(T, 'away');
    fs.mkdirSync(away);
    if (noKey) { fakeOpenssl(bin); for (const k of ['key', 'other']) madeUpPair(T, k); }
    else for (const k of ['key', 'other']) { const x = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=made-up', '-keyout', path.join(T, `${k}.pem`), '-out', path.join(T, `${k}.pub.pem`)], { encoding: 'utf8' }); if (x.status !== 0) throw new Error(`openssl: ${x.stderr}`); }
    key = path.join(T, 'key.pem'); only = (d) => { const f = fs.readdirSync(d); if (f.length !== 1) throw new Error(`${d}: ${f.length} files`); return path.join(d, f[0]); };
    /** What a person writes on the server between two runs of install.sh. (0400 files: root may write them, this user may not) */
    const w = (f, data, mode) => { fs.rmSync(f, { force: true }); fs.writeFileSync(f, data, { mode }); };
    /** (install.sh makes the gateway's operator token when there is none) */
    const noToken = () => { if (noKey) w(path.join(root, 'etc/wylls/credentials/gateway-operator.token'), 'made-up-not-a-token-for-the-operator\n', 0o400); };
    byHand = () => {
      const c = path.join(root, 'etc/wylls/credentials'); noToken();
      w(path.join(c, 'rpc.env'), 'WYLLS_RPC_PRIMARY=https://a.rpc.rehearsal.invalid/made-up\nWYLLS_RPC_FALLBACK=https://b.rpc.rehearsal.invalid/made-up\n', 0o400);
      w(path.join(c, 'cloudflared-tunnel.json'), '{}\n', 0o400);
      w(path.join(root, 'etc/wylls/backup-recipient.pem'), fs.readFileSync(path.join(T, 'key.pub.pem')), 0o644);
      w(path.join(root, 'etc/wylls/backup.env'), `BACKUP_ARGS=--recipient /etc/wylls/backup-recipient.pem --keep 48\nWYLLS_BACKUP_SEND=/bin/cp {} ${away}/\n`, 0o640);
    };

    harden = ['bash', [path.join(repo, 'scripts/devnet/production/bootstrap/harden.sh')]]; go = (x) => [x[0], [...x[1], '--go']];
    inst = (...more) => ['bash', [path.join(repo, 'scripts/devnet/production/bootstrap/install.sh'), '--commit', commit, '--stage', stage, ...more]];
    hosts = ['--world-host', 'world4.rehearsal.invalid', '--mcp-host', 'mcp.rehearsal.invalid', '--tunnel-id', '11111111-2222-3333-4444-555555555555'];
    if (restore) { await lostAndRebuilt(); return { ok: true, steps, dir: T }; }
    await step('harden.sh without --go changes nothing', ...harden, { says: /WOULD: useradd/ });
    check('… and it changed nothing', !fs.existsSync(path.join(root, 'etc/wylls')) && !/(^|\n)(apt-get|useradd|systemctl) /.test(fs.readFileSync(asked, 'utf8')));
    fs.writeFileSync(path.join(T, 'ufw-rules'), 'ufw allow out to any port 22 proto tcp\n'); // (going out over SSH is not coming in)
    await step('harden.sh --go', ...go(harden), { says: /SSH takes keys only/ });
    check('… an outgoing rule is not taken for the one that lets SSH in', /^ufw allow 22\/tcp$/m.test(fs.readFileSync(path.join(T, 'ufw-rules'), 'utf8')));
    check('… the services\' ports are kept for them, now and after a restart', /^net\.ipv4\.ip_local_reserved_ports = 41100-41299$/m.test(fs.readFileSync(path.join(root, 'etc/sysctl.d/60-wylls-ports.conf'), 'utf8')) && /^sysctl -q -p \S+\/etc\/sysctl\.d\/60-wylls-ports\.conf$/m.test(fs.readFileSync(asked, 'utf8')));
    noToken(); const first = snapshot(); fs.writeFileSync(asked, '');
    await step('harden.sh --go, twice', ...go(harden));
    check('… the second time changes nothing', same(first, snapshot()) && !/(^|\n)(apt-get|useradd|groupadd|ufw allow|systemctl (?!try-reload-or-restart ssh\n))|--force/.test(fs.readFileSync(asked, 'utf8')), fs.readFileSync(asked, 'utf8'));

    await step('install.sh of another commit is refused', 'bash', [path.join(repo, 'scripts/devnet/production/bootstrap/install.sh'), '--commit', 'c'.repeat(40), '--stage', stage], { want: 1, says: /from another commit/ });
    await step('install.sh without --go changes nothing', ...inst(...hosts), { says: /nothing was changed/ });
    check('… and it changed nothing', same(first, snapshot()) && !fs.existsSync(path.join(root, 'opt/wylls/releases', commit)));
    await step('install.sh --go: everything but the secret address', ...inst(...hosts, '--go'), { want: 3, says: /rpc\.env/ });
    byHand();
    await step('install.sh --go, after a person wrote rpc.env', ...inst(...hosts, '--go'), { says: /all settings are filled/ });
    const wenv = path.join(root, 'etc/wylls/world.env'), whole = fs.readFileSync(wenv, 'utf8'); fs.writeFileSync(wenv, whole.replace(/^HERALD_ORIGIN_ARGS=.*\n/m, ''));
    await step('a world.env from before the herald was told where the world begins: install.sh names the line', ...inst('--go'), { want: 3, says: new RegExp(`TODO +settings +/etc/wylls/world\\.env needs this line.*: HERALD_ORIGIN_ARGS=--origin ${ORIGIN.signature}`) }); fs.writeFileSync(wenv, whole);
    const second = snapshot();
    await step('install.sh --go, twice', ...inst('--go'), { says: /all settings are filled/ });
    check('… the second time changes nothing', same(second, snapshot()));

    // --- the move
    await step('cutover writers before the state is refused', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { want: 1, says: /first: cutover state/ });
    // the world's history: this server's RPC has forgotten its beginning, the old machine's herald has it
    const was = oldMachine(path.join(T, 'old-machine')), past = await fetched(path.join(was.run, 'herald-4/findex/archive'), path.join(T, 'history')); forgotten();
    await step('cutover readers without a history, when the RPC has forgotten the beginning: that is said', process.execPath, [...move, 'cutover', 'readers', '--commit', commit, '--go', ...M(6)], { want: 1, says: /WARN +history +no history was brought along[\s\S]*STOP wylls-herald\.service: the RPC does not have all that is missing here \(the first pull does not reach/ });
    await step('… and `cutover history` says no', ...atOnce('cutover', 'history'), { want: 1, says: /STOP no: the RPC does not have all/ });
    await step('a history that begins later is refused', ...node('cutover', 'history', '--from', madeUpHistory(path.join(T, 'later'), { begins: ORIGIN.slot + 1000 }), '--go'), { want: 1, says: /it begins at slot \d+, the world at slot \d+/ });
    const untouched = snapshot(); await step('cutover history without --go changes nothing', ...node('cutover', 'history', '--from', past), { says: /it is whole: 3 transactions[\s\S]*nothing was copied/ }); check('… and it changed nothing', same(untouched, snapshot()));
    await step('cutover history', ...node('cutover', 'history', '--from', past, '--go'), { says: /3 transactions are in place/ });
    check('… and the herald, which ran without one, goes on from it', saidLast('wylls-herald') === 'it goes on after transaction 3', saidLast('wylls-herald'));
    await step('cutover history, twice', ...node('cutover', 'history', '--from', past, '--go'), { says: /done already/ });
    await step('cutover readers', ...node('cutover', 'readers', '--commit', commit, '--go'), { says: /START|start +wylls-herald|OK +start/ });
    await step('cutover readers, twice', ...node('cutover', 'readers', '--commit', commit, '--go'));
    await caughtUp('… and `where` says when the herald has caught up');
    await step('… and `cutover history` says yes', ...node('cutover', 'history'), { says: /OK +history +yes/ });
    const busy = madeUpBundle(path.join(T, 'busy'), { about: { writersStopped: false } });
    await step('a copy taken while the old machine ran is refused', ...node('cutover', 'state', '--from', busy, '--go'), { want: 1, says: /still ran/ });
    // the last copy, made on the old machine and carried over encrypted
    const ps = (l) => fs.writeFileSync(path.join(T, 'ps'), `${l}\n`), lastCopy = backup('pack', ...was.args, '--last', '--herald', `http://127.0.0.1:${CHAIN + shift}`, '--recipient', path.join(T, 'key.pub.pem'), '--out', packed), bundle = path.join(T, 'bundle');
    fake('ps-list', `cat "${T}/ps"`); env.WYLLS_PS = path.join(bin, 'ps-list');
    ps(' 4712 /somewhere/world4/bin/frontier-keeper --config keeper-a/keeper.toml\n  411 /somewhere/bin/frontier-keeper --config keeper-a/keeper.toml'); const tried = path.join(T, 'tried');
    await step('a copy to try the key with, made while the old keeper runs', ...backup('pack', ...was.args, '--recipient', path.join(T, 'key.pub.pem'), '--out', tried), { says: /OK +packed/ });
    await step('… it opens', ...backup('check', only(tried), '--key', key), { says: /OK +opened .*, all whole/ }); check('… and the old machine is not marked as moved', !fs.existsSync(path.join(was.run, 'MOVED-TO-SERVER')));
    await step('the last copy is refused while the old keeper runs', ...lastCopy, { want: 1, says: /still runs here: keeper A \(4712\)\. Switch its restart jobs off first/ });
    ps(' 4700 /bin/zsh /somewhere/world4/run-keeper-w4.sh'); await step('… and while only the loop that starts it is there', ...lastCopy, { want: 1, says: /the loop run-keeper-w4\.sh \(4700\)/ });
    ps('  410 /bin/zsh /somewhere/run-keeper.sh\n  411 /somewhere/bin/frontier-keeper --config keeper-a/keeper.toml'); await step('the last copy, encrypted (another world\'s keeper goes on)', ...lastCopy, { says: /OK +packed/ });
    const sent = only(packed), hurt = path.join(T, 'hurt.cms'), bytes = fs.readFileSync(sent); bytes[bytes.length >> 1] ^= 1; fs.writeFileSync(hurt, bytes);
    if (!noKey) check('… nothing readable is in it', !bytes.includes(fs.readFileSync(path.join(was.run, 'keeper-a/keeper.token'), 'utf8').trim()) && !bytes.includes('keeper.seed'));
    await step('another key does not open it', ...backup('open', sent, '--key', path.join(T, 'other.pem'), '--to', path.join(T, 'no1')), { want: 1, says: /cannot be opened/ });
    await step('one changed bit, and it does not open', ...backup('open', hurt, '--key', key, '--to', path.join(T, 'no2')), { want: 1, says: /cannot be opened/ });
    check('… and nothing of it is left behind', !fs.existsSync(path.join(T, 'no1')) && !fs.existsSync(path.join(T, 'no2')));
    await step('the owner\'s key opens it', ...backup('open', sent, '--key', key, '--to', bundle), { says: /the last copy of a move/ });
    await step('cutover state without --go changes nothing', ...node('cutover', 'state', '--from', bundle), { says: /files would be placed/ });
    check('… and it changed nothing', !fs.existsSync(path.join(root, 'etc/wylls/credentials/keeper.seed')));
    await step('cutover state', ...node('cutover', 'state', '--from', bundle, '--go'), { says: /NOTE +state +keeper\.toml: without reveal_floor = 36000000\. This keeper[\s\S]*halted by itself \(made-up\/HALT\): it stays halted here/ });
    for (const s of STATE.filter((x) => !x.tree && !x.special && fs.existsSync(path.join(bundle, x.from)))) { const f = path.join(root, s.to); check(`… ${s.to} is the old machine's, mode 0${s.mode.toString(8)}`, sha(fs.readFileSync(f)) === sha(fs.readFileSync(path.join(bundle, s.from))) && (fs.statSync(f).mode & 0o777) === s.mode); }
    check('… the marches in the keeper\'s journal are the old machine\'s', marches(path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite')) === marches(path.join(was.run, 'keeper-a/keeper.journal.sqlite')) && marches(path.join(was.run, 'keeper-a/keeper.journal.sqlite')).length > 5);
    const [serverJ, oldJ] = [path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite'), path.join(was.run, 'keeper-a/keeper.journal.sqlite')];
    check('… and so is what the keeper has read of the chain', store(oldJ).length === 2 && same(store(serverJ), store(oldJ)));
    await step('cutover state, twice', ...node('cutover', 'state', '--from', bundle, '--go'), { says: /done already/ });
    // the move is given up, the old machine goes on, and a second try is made with what it did meanwhile
    fs.rmSync(path.join(was.run, 'MOVED-TO-SERVER')); spawnSync('sqlite3', [oldJ, "insert into march(note) values ('accepted after the first try');"]); for (const x of ['-wal', '-shm']) fs.rmSync(oldJ + x, { force: true });
    const packed2 = path.join(T, 'packed2'), bundle2 = path.join(T, 'bundle2'), memo = path.join(root, 'etc/wylls/move.json'), noted = fs.readFileSync(memo, 'utf8'), begun = () => fs.readFileSync(path.join(root, '.starts.jsonl'), 'utf8');
    await step('a second try: the next last copy, made without asking the old herald', ...backup('pack', ...was.args, '--last', '--recipient', path.join(T, 'key.pub.pem'), '--out', packed2), { says: /WARN no herald[\s\S]*OK +packed/ });
    fs.rmSync(path.join(was.run, 'MOVED-TO-SERVER')); fs.rmSync(packed2, { recursive: true });
    await step('… and once more, asking it', ...backup('pack', ...was.args, '--last', '--herald', `http://127.0.0.1:${CHAIN + shift}`, '--recipient', path.join(T, 'key.pub.pem'), '--out', packed2), { says: /^(?![\s\S]*WARN no herald)[\s\S]*OK +packed/ });
    await step('… opened', ...backup('open', only(packed2), '--key', key, '--to', bundle2), { says: /the last copy of a move/ });
    await step('cutover state does not say "done already" to another copy', ...node('cutover', 'state', '--from', bundle2, '--go'), { want: 1, says: /the copy that lies here was taken \S+, the one in --from \S+ Nothing was copied/ });
    fs.writeFileSync(memo, JSON.stringify({ ...JSON.parse(noted), state: { ...JSON.parse(noted).state, takenAt: new Date(Date.now() - 5 * 86_400_000).toISOString() } })); const upToHere = begun();
    await step('… and days later the writers do not start from the first copy', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { want: 1, says: /120 hours ago\. If anything ran on the old machine since, that would be lost/ });
    check('… and nothing was started', begun() === upToHere); fs.writeFileSync(memo, noted);
    await step('back, before the second try', ...node('back', '--go'), { says: /the next try begins with a NEW last copy/ });
    await step('… the copy of the first try is not taken again', ...node('cutover', 'state', '--from', bundle, '--put-aside', '--go'), { want: 1, says: /and the try that was given up began with one taken/ });
    await step('… what lies here is not written over', ...node('cutover', 'state', '--from', bundle2, '--go'), { want: 1, says: /is there already and is not the bundle's/ });
    await step('cutover state of the second try, and both opened copies are named: they go now', ...node('cutover', 'state', '--from', bundle2, '--put-aside', '--go'), { says: /files are in place[\s\S]*TODO +opened +\S+\/bundle still lies there[\s\S]*\/bundle2 still lies there/ });
    // (as the guide says, step 11. Nothing that comes after this may need one: they lie elsewhere now)
    const opened2 = path.join(T, 'taken-away'); fs.renameSync(bundle2, opened2); fs.renameSync(bundle, `${opened2}-1`);
    await step('… gone, and nobody speaks of them any more', ...node('where'), { says: /^(?![\s\S]*still lies there)[\s\S]*OK +state/ });
    check('… with the march that was accepted in between', /accepted after the first try/.test(marches(serverJ)) && marches(serverJ) === marches(oldJ), marches(serverJ));
    fs.rmSync(path.join(root, 'etc/wylls/credentials/rpc.env')); fs.writeFileSync(path.join(root, 'etc/wylls/credentials/rpc.env'), 'WYLLS_RPC_PRIMARY=https://a.rpc.rehearsal.invalid/another-key\nWYLLS_RPC_FALLBACK=https://b.rpc.rehearsal.invalid/made-up\n', { mode: 0o400 });
    await step('a new key of the RPC provider: settings again', ...node('settings', '--commit', commit, '--go'), { says: /keeper\.toml follows rpc\.env[\s\S]*try-restart/ });
    check('… and it reached the keeper, whose own lines stayed', (t => t.includes('/another-key"') && !t.includes('a.rpc.rehearsal.invalid/made-up') && /^funders = 4$/m.test(t) && !t.includes('reveal_floor'))(fs.readFileSync(path.join(root, 'etc/wylls/credentials/keeper.toml'), 'utf8')));
    await step('cutover writers without the words is refused', ...node('cutover', 'writers', '--go'), { want: 1, says: /--old-machine-stopped/ });
    const starts = () => fs.readFileSync(path.join(root, '.starts.jsonl'), 'utf8'), soFar = starts(), reads = path.join(root, '.herald-reads'), less = path.join(root, '.herald-knows');
    for (const [k, says] of [[{ firstSlot: ORIGIN.slot + 1000 }, /the herald is not ready: its history begins at slot \d+, the world at slot \d+: the beginning is missing/], [{ foldedThrough: 2 }, /the herald is not ready: it knows 2 transactions, the old machine's knew 3 when/],
      // (the old machine was started again after its last copy, and nobody took another one)
      [{ settling: { lastSettledAt: Math.floor(Date.now() / 1000) + 1200 } }, /on the chain a turn was settled at \S+, \d\d minutes after the copy was taken that lies here: a keeper has run since/]]) {
      fs.writeFileSync(less, JSON.stringify(k)); await step(`cutover writers when the herald knows less than the old one did, or more than the copy (${Object.keys(k)}), is refused`, ...atOnce('cutover', 'writers', '--old-machine-stopped', '--go'), { want: 1, says }); fs.rmSync(less);
    }
    for (const [left, says] of [['"unknown"', /the herald is not ready: it is still reading the chain: it does not know yet/], ['6984', /the herald is not ready: it is still reading the chain: 6984 transactions are left/]]) {
      fs.writeFileSync(reads, left); await step(`cutover writers while the herald still reads the chain (left: ${left}) is refused`, ...atOnce('cutover', 'writers', '--old-machine-stopped', '--go'), { want: 1, says });
    }
    check('… and nothing was started', starts() === soFar);
    setTimeout(() => fs.rmSync(reads), 3000); // (nearly done: that is waited for)
    // the keeper runs and does not answer: the step stops. What it does from now on is this server's, so days later the same step goes on and asks for no newer copy
    const mute = path.join(root, '.keeper-mute'), noting = (f) => { const m = JSON.parse(fs.readFileSync(memo, 'utf8')), was = m.state.takenAt; m.state.takenAt = f(was); fs.writeFileSync(memo, JSON.stringify(m)); return was; };
    fs.writeFileSync(mute, ''); await step('cutover writers: the keeper runs, and does not answer', process.execPath, [...move, 'cutover', 'writers', '--old-machine-stopped', '--go', ...M(6)], { want: 1, says: /STOP wylls-keeper\.service: its API answers 500/ }); fs.rmSync(mute);
    check('… it goes on after what it had read on the old machine', keeperSaid() === 'it goes on after record 2', keeperSaid());
    const taken = noting(() => new Date(Date.now() - 5 * 86_400_000).toISOString());
    // (and one that was started and does not run any more: it may have ended at once, and the old machine gone on)
    await step('… it ends', ...systemctl('stop', 'wylls-keeper.service')); const ended = starts();
    await step('… and days later nothing starts from that copy', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { want: 1, says: /120 hours ago, .*the keeper was started here \S+, and does not run now\. Did it settle turns here before it ended \(journalctl -u wylls-keeper\)\? Then what lies here is the newer state: .*If anything ran on the old machine since/ });
    check('… and nothing was started', starts() === ended); await step('… it runs again', ...systemctl('start', 'wylls-keeper.service')); const byMe = starts().trimEnd().split('\n').length - 1; // (that start is none of the move's)
    await step('cutover writers', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { says: /^(?![\s\S]*hours ago)[\s\S]*OK +funds\.pools +the keeper's own count: ok, 21\.4 days left[\s\S]*the world runs here/ }); noting(() => taken);
    const pids = () => fs.readdirSync(path.join(root, '.units')).sort().map((f) => fs.readFileSync(path.join(root, '.units', f), 'utf8')).join();
    const before = pids();
    const shown = fs.readdirSync(path.join(root, '.units')).filter((f) => { const { pid } = JSON.parse(fs.readFileSync(path.join(root, '.units', f), 'utf8')); return pid && spawnSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout.includes('.rpc.rehearsal.invalid'); });
    check('the RPC\'s address stands on no command line but the herald\'s', same(shown, ['wylls-herald.service.json']), shown.join(' '));
    await step('cutover writers, twice', ...node('cutover', 'writers', '--old-machine-stopped', '--go'));
    check('… the second time restarts nothing', before === pids());
    const benv = path.join(root, 'etc/wylls/backup.env'), says = fs.readFileSync(benv, 'utf8'), sends = (how) => fs.writeFileSync(benv, says.replace(/^WYLLS_BACKUP_SEND=.*$/m, `WYLLS_BACKUP_SEND=${how}`));
    sends(''); await step('the door stays closed while a backup would not leave the server', ...node('cutover', 'public', '--go'), { want: 1, says: /WYLLS_BACKUP_SEND is empty.*The door is closed/ });
    sends('/usr/bin/false {}'); await step('… also when that is seen only at the first one', ...node('cutover', 'public', '--go'), { want: 1, says: /OK +start +wylls-status\.timer[^]*STOP the first backup failed: .*The door is closed/ }); fs.writeFileSync(benv, says);
    await step('cutover public', ...node('cutover', 'public', '--go'), { says: /the door is open/ });
    const started = starts().split('\n').filter((l, i) => l && i !== byMe).map((l) => JSON.parse(l)).filter((x) => x.what === 'started' || x.what === 'flag').map((x) => x.unit);
    // (the herald's first start was the one without a history)
    check('every service was started, each once, in the right order', same(started.slice(started.lastIndexOf(ORDER.readers[0])), [...ORDER.readers, ...ORDER.writers, ...ORDER.public]) && started.filter((u) => u !== ORDER.readers[0]).length === ORDER.writers.length + ORDER.public.length, started.join(' '));
    const said = fs.readFileSync(path.join(root, '.log/wylls-backup.service.log'), 'utf8');
    check('the first backup was made and sent away, and no open copy is left', /OK +packed[\s\S]*OK +sent/.test(said) && fs.readdirSync(away).length === 1 && noOpenCopy(), said);
    const seen = JSON.parse(fs.readFileSync(path.join(root, 'run/wylls/status/health.json'), 'utf8'));
    // (disk: how full the machine is that rehearses says nothing about the made-up server; a CI machine is nearly full at the end of its builds)
    const at = (level) => seen.checks.filter((l) => l.level === level).map((l) => l.key), other = at('FAIL').filter((k) => !/^(residents\.act$|public|mcp|cert|disk)/.test(k));
    check('the watch sees the turns advance and every unit up; it says that no resident acts (they are switched off) and that the made-up address is not there', other.length === 0 && at('FAIL').includes('residents.act') && ['turns.posted', 'turns.behind', 'backup', 'mcp.answer', 'keeper.report', 'funds.pools'].every((k) => at('OK').includes(k)), JSON.stringify(seen.checks.map((l) => `${l.level} ${l.key}`)));
    { const kept = fs.readFileSync(path.join(root, 'var/lib/wylls/status/status.jsonl'), 'utf8').trim().split('\n'); check('… and its first look, into a directory that nobody had made for it, left one line of JSON', kept.length === 1 && JSON.parse(kept[0]).schema === 'wylls-ops-status-v1', kept.join('\n').slice(0, 900)); }
    await step('where', ...node('where'), { says: /OK +public[^]*OK +door +the door IS open/ });
    // the keeper dies: systemd starts it again by itself, after a pause that has grown to minutes. Until then it does not run, and it is not off
    const K = 'wylls-keeper.service', dies = () => run(...systemctl('dies', K)); await dies();
    await step('the keeper died and waits for its next start: `where` says so', ...node('where'), { says: /wylls-keeper\.service does not run: it ended and waits for its next start/ });
    await step('… and `cutover writers`, once more, does not wait with it', ...node('cutover', 'writers', '--old-machine-stopped', '--go'), { says: /OK +start +wylls-keeper\.service/ });
    check('… it runs, and goes on after what it had read since', (await run(...systemctl('is-active', K))).status === 0 && keeperSaid() === 'it goes on after record 4', keeperSaid()); // (it has read one record in each of its three lives)

    // --- a backup that is made but cannot be sent away must reach a person: the unit fails, alert-send leaves it to the watch, the watch tells
    const look = () => run(...systemctl('start', 'wylls-status.service'));
    fs.rmSync(path.join(root, 'etc/wylls/credentials/alert.env')); fs.writeFileSync(path.join(root, 'etc/wylls/credentials/alert.env'), `WYLLS_ALERT_FORMAT=json\nWYLLS_ALERT_URL=http://127.0.0.1:${CHAIN + shift}/told\n`, { mode: 0o400 });
    const items = (kind) => told.flatMap((m) => m.items).filter((i) => i.key === 'job.backup' && i.kind === kind).length;
    await look(); await look(); check('nobody hears of the backup while it is sent', items('fail') === 0, JSON.stringify(told));
    fs.writeFileSync(benv, says.replace(/^WYLLS_BACKUP_SEND=.*$/m, 'WYLLS_BACKUP_SEND=/usr/bin/false {}'));
    await step('a backup that cannot be sent away: its unit fails', ...systemctl('start', 'wylls-backup.service'), { want: 1 });
    await step('… alert-send leaves it to the watch', '/bin/sh', [path.join(root, 'usr/local/lib/wylls/alert-send'), 'wylls-backup.service'], { says: /the watch runs, it tells about wylls-backup\.service/, env: { STATE_DIRECTORY: path.join(root, 'var/lib/wylls/status'), WYLLS_ALERT_FORMAT: 'json', WYLLS_ALERT_URL: 'http://127.0.0.1:9/' } });
    await look(); await look(); check('… and the watch tells a person', items('fail') === 1 && noOpenCopy(), JSON.stringify(told));
    fs.writeFileSync(benv, says); await step('the other side takes it again', ...systemctl('start', 'wylls-backup.service'));
    await look(); await look(); check('… and the person hears that it is over', items('over') === 1, JSON.stringify(told));

    // --- and back
    await step('back', ...node('back', '--go'), { says: /nothing here writes any more/ }); await step('… and the door is closed, also after a restart', ...node('where'), { says: /NOTE +door +the door is closed\n/ });
    // (--restore: the copy of the try that was given up is refused without it, before anything else is looked at)
    await dies(); await step('no state is put under a keeper that waits for its next start', ...node('cutover', 'state', '--from', opened2, '--restore', '--go'), { want: 1, says: /wylls-keeper\.service runs on this server, or starts again by itself/ });
    await step('back, twice: that one is stopped for good too', ...node('back', '--go'));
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

    check('… and what the keeper has read of the chain since, on the server', same(store(oldJ), store(serverJ)) && JSON.parse(fs.readFileSync(`${oldJ}.feed/manifest.json`, 'utf8')).next_seq === 6);

    const old = madeUpBundle(path.join(T, 'old'), { about: { takenAt: new Date(Date.now() - 5 * 86_400_000).toISOString(), writersStopped: false } });
    await step('another state over the one that is there is refused', ...node('cutover', 'state', '--from', old, '--restore', '--go'), { want: 1, says: /is there already and is not the bundle's|is left from another journal/ });
    fs.writeFileSync(path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite-wal'), 'left over');
    await step('… also when only a journal\'s -wal file is left', ...node('cutover', 'state', '--from', old, '--restore', '--go'), { want: 1, says: /is left from another journal/ });
    await step('an old backup put back, with --put-aside', ...node('cutover', 'state', '--from', old, '--restore', '--put-aside', '--go'), { says: /files are in place/ });
    const kept = fs.readdirSync(path.join(root, 'var/lib/wylls')).filter((d) => d.startsWith('put-aside-')).sort().at(-1), j = 'var/lib/wylls/keeper/keeper.journal.sqlite', digest = (f) => sha(fs.readFileSync(f));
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
  const noKey = a.includes('--no-key'), r = await rehearsal({ keep: a.includes('--keep'), restore: a.includes('--restore'), noKey, ...(i >= 0 ? { modulesFrom: path.resolve(a[i + 1]) } : {}) });
  console.log(r.ok ? `\nREHEARSAL PASSED: ${r.steps.length} checks${noKey ? ' (no key was made: `openssl` was a stand-in, the encryption was not tested)' : ''}` : '\nREHEARSAL FAILED'); process.exitCode = r.ok ? 0 : 1;
}
