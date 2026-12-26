#!/usr/bin/env node
// state-backup: World 4's state (keeper, gateway, judges, AI residents, MCP keys) as one encrypted file, and back. What is in it:
// STATE in bootstrap/move-lib.mjs. What is not: the herald's data (read again from the chain) and everything that is in git.
//
// THE KEY is made once, by the owner, on the owner's own computer, never on the server:
//   openssl req -x509 -newkey rsa:4096 -days 7300 -subj /CN=wylls-backup -keyout wylls-backup-key.pem -out wylls-backup-recipient.pem
// The recipient file (public) goes to the server as /etc/wylls/backup-recipient.pem. The key file and its passphrase stay with the
// owner, in two places. A server can write backups and cannot read them; WITHOUT THE KEY NOBODY CAN.
//
//   pack --recipient PEM --out DIR  and one source:
//        --gathered DIR             what backup-gather.sh put together (wylls-backup.service does this every hour)
//        --server                   this server, as root (runs backup-gather itself)
//        --old-machine RUN-DIR [--residents-config FILE] [--mcp-keys FILE]    the machine that ran World 4 by hand
//      [--last]     the last copy of a move: refuses while the keeper, gateway, judges or residents still run
//      [--keep N]   keep the newest N files here, and the first of each of the last 14 days (default: all)
//      [--send "PROGRAM ARG {} ARG"]    then send it away: {} is the file. No shell; it must end with 0. Or WYLLS_BACKUP_SEND
//      [--away]     ends with an error while no --send is given (`none` = it may stay here): so the hourly unit raises its alert
//   open FILE --key PEM --to NEW-DIR    decrypts and checks it; NEW-DIR is what `world-move.mjs cutover state --from` takes
//   lay DIR --old-machine RUN-DIR [--residents-config FILE] [--mcp-keys FILE]    the way back: an opened last copy goes to its places on
//                the machine that ran World 4 by hand. What is there is renamed (….before-<time>), its own settings files stay
//      [--restore]  the server is lost for good and an hourly backup is all there is (as with `cutover state`)
//   check FILE --key PEM                the same, then throws the opened copy away: do this now and then
//
// Encryption: `openssl cms`, AES-256-GCM, RSA-OAEP. OpenSSL 3 or newer (a Mac's own /usr/bin/openssl is not: brew install openssl;
// WYLLS_OPENSSL names another program). The encryption hides and detects damage; it does not prove who wrote the file, since anybody
// may encrypt to a public key: after a restore compare the paying wallets' addresses (README). No secret is printed.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadWorld } from '../world-watch.mjs';
import { BUNDLE_SCHEMA, bundleProblems, keepList, ORDER, parseBundleSums, runningWriters, STATE } from './bootstrap/move-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (m) => { throw Object.assign(new Error(m), { code: 'BACKUP' }); };
const sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const NAME = /^wylls-w4-(\d{8}T\d{6}Z)(-last)?\.tar\.cms$/;

/** Every regular file under `dir`, relative; anything that is neither file nor directory is refused. */
function filesOf(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => { const f = path.join(rel, e.name); if (e.isDirectory()) return filesOf(dir, f); if (!e.isFile()) stop(`${f} is neither a file nor a directory`); return [f]; }).sort();
}
function openssl() {
  const bin = process.env.WYLLS_OPENSSL || 'openssl', v = spawnSync(bin, ['version'], { encoding: 'utf8' }).stdout ?? '';
  if (!/^OpenSSL ([3-9]|\d\d)\./.test(v)) stop(`OpenSSL 3 or newer is needed, this is ${v.trim().slice(0, 40) || 'nothing'} (WYLLS_OPENSSL=/path/to/openssl)`);
  return bin;
}
const privateDir = () => fs.mkdtempSync(path.join(fs.realpathSync(process.env.RUNTIME_DIRECTORY || os.tmpdir()), 'wylls-state-'));
/** from | to, both must end with 0. */
const piped = (from, to) => new Promise((done, no) => {
  const a = spawn(from[0], from.slice(1), { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, COPYFILE_DISABLE: '1' } }) /* (a Mac's tar would add ._ files) */, b = spawn(to[0], to.slice(1), { stdio: [a.stdout, 'ignore', 'inherit'] });
  const ends = [a, b].map((c) => new Promise((r) => { c.on('error', () => r(-1)); c.on('close', r); }));
  a.stdout.destroy?.(); Promise.all(ends).then(([x, y]) => (x === 0 && y === 0 ? done() : no(new Error(`${path.basename(from[0])} ended ${x}, ${path.basename(to[0])} ended ${y}`))));
});

/** Where each thing is on the machine that ran World 4 by hand → {name in the bundle: path}. */
function oldPlaces(run, o) {
  const from = { 'keeper/keeper.seed': 'keeper-a/keeper.seed', 'keeper/keeper.token': 'keeper-a/keeper.token', 'keeper/keeper.toml': 'keeper-a/keeper.toml', 'keeper/keeper.journal.sqlite': 'keeper-a/keeper.journal.sqlite',
    'gateway/relay-master.seed': 'relay/relay-master.seed', 'gateway/invite.secret': 'relay/invite.secret', 'gateway/relay-state.json': 'relay/relay-state.json', 'gateway/resident-turns': 'relay/resident-turns',
    'judges/archive-w4.jsonl': 'world-goals-4/archive-w4.jsonl', 'judges/answer.json': 'world-goals-4/answer.json' };
  const src = Object.fromEntries(Object.entries(from).map(([k, f]) => [k, path.join(run, f)]));
  if (o.residentsConfig) { src['residents/ai-residents.json'] = path.resolve(o.residentsConfig); src['residents/state'] = JSON.parse(fs.readFileSync(o.residentsConfig, 'utf8')).stateRoot; }
  if (o.mcpKeys) src['mcp/keys.json'] = path.resolve(o.mcpKeys);
  return src;
}
/** A directory that is in use: a file may vanish between listing and copying. Tried again; the last try's error stands. */
function copyTree(f, t) {
  for (let left = 4; ; left--) try { fs.rmSync(t, { recursive: true, force: true }); fs.cpSync(f, t, { recursive: true, filter: (x) => { const st = fs.lstatSync(x); return st.isFile() || st.isDirectory(); } }); return; } catch (e) { if (e.code !== 'ENOENT' || !left) throw e; }
}
function gatherOld(run, o, to) {
  const src = oldPlaces(run, o);
  for (const s of STATE) {
    const f = src[s.from], t = path.join(to, s.from);
    if (!f || !fs.existsSync(f)) continue;
    fs.mkdirSync(path.dirname(t), { recursive: true, mode: 0o700 });
    if (s.sqlite) {
      const r = spawnSync('sqlite3', [f, '.timeout 20000', `.backup '${t.replaceAll("'", "''")}'`], { encoding: 'utf8' });
      if (r.status !== 0 || spawnSync('sqlite3', [t, 'pragma journal_mode=delete; pragma quick_check;'], { encoding: 'utf8' }).stdout?.trim() !== 'delete\nok') stop('the keeper\'s journal could not be copied whole (sqlite3)');
      for (const x of ['-wal', '-shm']) fs.rmSync(t + x, { force: true }); // (outside WAL mode they mean nothing; a Mac's sqlite3 leaves them)
    } else if (s.tree) copyTree(f, t);
    else fs.copyFileSync(f, t);
  }
}

/** Who still writes on this machine → names. */
function writersHere(o) {
  if (o.oldMachine) { const r = spawnSync(process.env.WYLLS_PS || 'ps', ['-Ao', 'command'], { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) stop('the list of processes could not be read'); return runningWriters(r.stdout, loadWorld(4).processes); }
  return ORDER.writers.filter((u) => { const r = spawnSync(process.env.WYLLS_SYSTEMCTL || 'systemctl', ['is-active', u], { encoding: 'utf8' }); const s = r.stdout?.trim(); if (!s) stop('systemctl did not answer'); return !['inactive', 'failed', 'unknown'].includes(s); });
}

export async function pack(o) {
  if (!o.recipient || !o.out) stop('pack needs --recipient and --out');
  if ([o.gathered, o.server, o.oldMachine].filter(Boolean).length !== 1) stop('pack needs one of --gathered DIR, --server, --old-machine RUN-DIR');
  if (o.keep !== undefined && !(Number.isInteger(Number(o.keep)) && o.keep >= 1)) stop('--keep: a number from 1');
  const bin = openssl(), world = loadWorld(4), pem = fs.readFileSync(o.recipient, 'utf8');
  if (/PRIVATE KEY/.test(pem)) stop('--recipient holds the PRIVATE key: that one never belongs here. Give the certificate only, and treat this key as lost');
  const busy = () => { const w = writersHere(o); if (w.length) stop(`--last, but this still runs here: ${w.join(', ')}. Stop it, and whatever would start it again`); };
  const send = (o.send ?? process.env.WYLLS_BACKUP_SEND ?? '').trim(), stays = send === '' || send === 'none';
  if (!stays && !send.includes('{}')) stop('--send: {} must stand where the file goes');
  // the old machine must not start the world again by itself, now or after a restart (production/mac/mac-job.sh reads this). Before the
  // first look at what runs: a job that starts after that look would be seen by nobody
  const mark = o.last && o.oldMachine ? path.join(path.resolve(o.oldMachine), 'MOVED-TO-SERVER') : null, marks = mark && !fs.existsSync(mark);
  if (marks) fs.writeFileSync(mark, `a last copy was taken ${new Date().toISOString()}. Nothing of this world may start here; state-backup.mjs lay takes this file away\n`);
  let made = false;
  try { const r = await packed(); return r; } finally { if (marks && !made) fs.rmSync(mark, { force: true }); }
  async function packed() {
  if (o.last) busy();
  fs.mkdirSync(o.out, { recursive: true, mode: 0o700 });
  const tmp = privateDir(); let part = null;
  try {
    let dir = o.gathered && path.resolve(o.gathered);
    if (o.server) { const r = spawnSync(path.join(HERE, 'backup-gather.sh'), [tmp], { stdio: 'inherit' }); if (r.status !== 0) stop('backup-gather failed'); dir = path.join(tmp, 'state'); }
    if (o.oldMachine) { dir = path.join(tmp, 'state'); fs.mkdirSync(dir); gatherOld(path.resolve(o.oldMachine), o, dir); }
    if (o.last) busy(); // (nothing may have come back while the files were read)
    // two files that are written to at any moment: the last line of the archive may be half, the state must be whole
    const archive = path.join(dir, 'judges/archive-w4.jsonl');
    if (fs.existsSync(archive)) { const b = fs.readFileSync(archive), end = b.lastIndexOf(10) + 1; if (end !== b.length) fs.truncateSync(archive, end); }
    for (const f of ['gateway/relay-state.json', 'mcp/keys.json', 'judges/answer.json', 'residents/ai-residents.json']) if (fs.existsSync(path.join(dir, f))) try { JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { stop(`${f} is not whole JSON: run this again`); }
    const now = new Date(), stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
    fs.rmSync(path.join(dir, 'SHA256SUMS'), { force: true });
    fs.writeFileSync(path.join(dir, 'BUNDLE.json'), `${JSON.stringify({ schema: BUNDLE_SCHEMA, world: world.world, program: world.program, season: world.world, takenAt: now.toISOString(), writersStopped: Boolean(o.last) }, null, 2)}\n`, { mode: 0o600 });
    const files = filesOf(dir);
    fs.writeFileSync(path.join(dir, 'SHA256SUMS'), files.map((f) => `${sha(path.join(dir, f))}  ${f}\n`).join(''), { mode: 0o600 });
    const bad = bundleProblems({ about: JSON.parse(fs.readFileSync(path.join(dir, 'BUNDLE.json'), 'utf8')), sums: parseBundleSums(fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8')), files, digest: (f) => sha(path.join(dir, f)), world: { world: world.world, program: world.program, season: world.world }, nowMs: Date.now(), restore: true });
    if (bad.length) stop(`this would not be a backup one can restore from:\n  - ${bad.join('\n  - ')}`);
    for (const s of STATE) if (!files.some((f) => f === s.from || f.startsWith(`${s.from}/`))) console.log(`NOTE left out  ${s.from}: ${s.what}${o.oldMachine ? { 'residents/ai-residents.json': ' (--residents-config)', 'residents/state': ' (--residents-config)', 'mcp/keys.json': ' (--mcp-keys)' }[s.from] ?? '' : ''}`);
    const file = path.join(path.resolve(o.out), `wylls-w4-${stamp}${o.last ? '-last' : ''}.tar.cms`);
    if (fs.existsSync(file)) stop('there is a backup of this very second');
    part = `${file}.part`;
    await piped(['tar', '--no-xattrs', '-cf', '-', '-C', dir, '.'], [bin, 'cms', '-encrypt', '-binary', '-stream', '-aes-256-gcm', '-outform', 'DER', '-out', part, '-recip', o.recipient, '-keyopt', 'rsa_padding_mode:oaep', '-keyopt', 'rsa_oaep_md:sha256']);
    fs.chmodSync(part, 0o600); fs.renameSync(part, file); part = null; made = true;
    console.log(`OK   packed    ${path.basename(file)} (${files.length} files, ${Math.ceil(fs.statSync(file).size / 1024)} KiB, sha256 ${sha(file).slice(0, 16)}…)`);
    let unsent = null;
    if (!stays) {
      const argv = send.split(/\s+/).map((w) => w.replaceAll('{}', file));
      const r = spawnSync(argv[0], argv.slice(1), { stdio: ['ignore', 'ignore', 'inherit'], timeout: 600_000 });
      if (r.status !== 0) unsent = `the backup is here, but it was NOT sent away (${path.basename(argv[0])} ended ${r.status ?? r.error?.code ?? r.signal})`;
      else console.log('OK   sent      it is away from this machine');
    } else console.log('WARN not sent  it is on this machine only: if the machine is lost, so is the backup (--send)');
    if (o.away && !send) unsent = 'the backup is on this machine only and is lost with it: set WYLLS_BACKUP_SEND in /etc/wylls/backup.env (`none` if it may stay here)';
    // (also when it was not sent: a place that is away for weeks must not fill this disk)
    if (o.keep) { const drop = keepList(fs.readdirSync(o.out).filter((f) => NAME.test(f)), Number(o.keep)); for (const f of drop) fs.rmSync(path.join(o.out, f)); if (drop.length) console.log(`OK   tidied    ${drop.length} older files of this tool removed here`); }
    if (mark) console.log('OK   marked    MOVED-TO-SERVER in the run directory: the restart jobs of this machine stay off now. If you give the move up, delete that file');
    if (unsent) stop(unsent);
    return { file };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); if (part) fs.rmSync(part, { force: true }); }
}
}

export async function open(o) {
  if (!o.file || !o.key || !o.to) stop('open needs FILE, --key and --to');
  if (fs.existsSync(o.to)) stop(`${o.to} is there already: name a new directory`);
  const bin = openssl(), world = loadWorld(4), to = path.resolve(o.to); let done = false;
  fs.mkdirSync(to, { mode: 0o700 });
  const tar = `${to}/.tar`;
  try {
    // decrypted to the end first: only then does OpenSSL know that nobody changed it
    const r = spawnSync(bin, ['cms', '-decrypt', '-binary', '-inform', 'DER', '-in', o.file, '-inkey', o.key, '-out', tar, ...(o.passin ? ['-passin', o.passin] : [])], { stdio: ['inherit', 'inherit', 'pipe'], encoding: 'utf8' });
    if (r.status !== 0) stop('it cannot be opened: another key, a wrong passphrase, or a damaged file');
    fs.chmodSync(tar, 0o600);
    const list = spawnSync('tar', ['-tf', tar], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (list.status !== 0 || list.stdout.split('\n').some((n) => n.startsWith('/') || n.split('/').includes('..'))) stop('the archive in it is not one of ours');
    if (spawnSync('tar', ['-xf', tar, '-C', to, '--no-same-owner'], { stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) stop('the archive in it cannot be unpacked');
    fs.rmSync(tar);
    const files = filesOf(to), about = JSON.parse(fs.readFileSync(path.join(to, 'BUNDLE.json'), 'utf8'));
    const bad = bundleProblems({ about, sums: parseBundleSums(fs.readFileSync(path.join(to, 'SHA256SUMS'), 'utf8')), files, digest: (f) => sha(path.join(to, f)), world: { world: world.world, program: world.program, season: world.world }, nowMs: Date.now(), restore: true });
    if (bad.length) stop(`it opens, but it cannot be used:\n  - ${bad.join('\n  - ')}`);
    done = true;
    console.log(`OK   opened    taken ${about.takenAt}${about.writersStopped ? ', the last copy of a move' : ''}; ${files.length} files, all whole`);
    return { about, files };
  } finally { if (!done) fs.rmSync(to, { recursive: true, force: true }); }
}
/** The way back: an opened last copy → the run directory of the machine that ran the world by hand. */
export async function lay(o) {
  if (!o.file || !o.oldMachine) stop('lay needs DIR (what `open` made) and --old-machine RUN-DIR');
  const dir = path.resolve(o.file), run = path.resolve(o.oldMachine), world = loadWorld(4);
  if (!fs.existsSync(run)) stop(`${run} is not there`);
  const w = writersHere(o); if (w.length) stop(`this still runs here: ${w.join(', ')}. Stop it, and whatever would start it again`);
  const files = filesOf(dir), bad = bundleProblems({ about: JSON.parse(fs.readFileSync(path.join(dir, 'BUNDLE.json'), 'utf8')), sums: parseBundleSums(fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8')), files, digest: (f) => sha(path.join(dir, f)), world: { world: world.world, program: world.program, season: world.world }, nowMs: Date.now(), restore: o.restore });
  if (bad.length) stop(`it cannot be used:\n  - ${bad.join('\n  - ')}`);
  const places = oldPlaces(run, o), stamp = `.before-${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`;
  for (const s of STATE) {
    if (!fs.existsSync(path.join(dir, s.from))) continue;
    if (s.special) { console.log(`NOTE kept      this machine's own ${path.basename(s.from)} (the one in the copy names the server's places)`); continue; }
    const to = places[s.from]; if (!to) { console.log(`NOTE left out  ${s.from}: say ${s.from === 'mcp/keys.json' ? '--mcp-keys' : '--residents-config'} to put it back too`); continue; }
    for (const x of s.sqlite ? ['', '-wal', '-shm'] : ['']) if (fs.existsSync(to + x)) fs.renameSync(to + x, `${to}${stamp}${x}`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (s.tree) fs.cpSync(path.join(dir, s.from), to, { recursive: true }); else fs.copyFileSync(path.join(dir, s.from), to);
    if (!s.tree) fs.chmodSync(to, 0o600);
    console.log(`OK   in place  ${s.from}`);
  }
  fs.rmSync(path.join(run, 'MOVED-TO-SERVER'), { force: true });
  console.log(`OK   laid      what was there is beside it, named …${stamp}. The old loops may start again, once the server's services are stopped (world-move.mjs back)`);
}
export async function check(o) {
  const tmp = privateDir();
  try { return await open({ ...o, to: path.join(tmp, 'opened') }); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

const FLAGS = { '--recipient': 'recipient', '--out': 'out', '--gathered': 'gathered', '--old-machine': 'oldMachine', '--residents-config': 'residentsConfig', '--mcp-keys': 'mcpKeys', '--keep': 'keep', '--send': 'send', '--key': 'key', '--to': 'to', '--passin': 'passin' };
const COMMANDS = { pack, open, check, lay };
export function parseBackupArgs([command, ...argv]) {
  if (!Object.hasOwn(COMMANDS, command ?? '')) stop('usage: state-backup.mjs pack | open | check | lay (see the head of this file)');
  const o = { command };
  for (let i = 0; i < argv.length; i++) {
    if (['--last', '--server', '--away'].includes(argv[i]) || (argv[i] === '--restore' && command === 'lay')) o[argv[i].slice(2)] = true;
    else if (Object.hasOwn(FLAGS, argv[i]) && argv[i + 1] !== undefined) { o[FLAGS[argv[i]]] = argv[i + 1]; i++; } else if (!argv[i].startsWith('-') && !o.file && command !== 'pack') o.file = argv[i]; else stop(`unknown argument, or its value is missing: ${argv[i]}`);
  }
  return o;
}
// (started through the link /opt/wylls/current, with or without the units' --preserve-symlinks-main: the one path or the other)
if (process.argv[1] && fs.existsSync(process.argv[1]) && [process.argv[1], fs.realpathSync(process.argv[1])].some((p) => import.meta.url === pathToFileURL(p).href)) {
  process.umask(0o077);
  Promise.resolve().then(() => { const o = parseBackupArgs(process.argv.slice(2)); return COMMANDS[o.command](o); }).catch((e) => { console.error(`STOP ${e.message}`); process.exitCode = 1; });
}
