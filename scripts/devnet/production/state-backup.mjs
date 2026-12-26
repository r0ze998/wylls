#!/usr/bin/env node
// state-backup: World 4's state (keeper, gateway, judges, AI residents, MCP keys) as one encrypted file, and back. What is in it:
// STATE in bootstrap/move-lib.mjs. What is not: the herald's data (public, and larger: bootstrap/README.md says how to keep a copy of it) and
// everything that is in git.
//
// THE KEY is made once, by the owner, on the owner's own computer, never on the server. (Typed again, this makes nothing: without the
// question in front, `openssl` would empty the old key before it asks for anything, and no backup could be opened any more.)
//   mkdir -p -m 700 ~/wylls-backup-key
//   [ -s ~/wylls-backup-key/wylls-backup-key.pem ] && echo "There is a key already. Nothing was made." || openssl req -x509 -newkey rsa:4096 -days 7300 -subj /CN=wylls-backup -keyout ~/wylls-backup-key/wylls-backup-key.pem -out ~/wylls-backup-key/wylls-backup-recipient.pem
// The recipient file (public) goes to the server as /etc/wylls/backup-recipient.pem. The key file and its passphrase stay with the
// owner, in two places. A server can write backups and cannot read them; WITHOUT THE KEY NOBODY CAN.
//
//   pack --recipient PEM --out DIR  and one source:
//        --gathered DIR             what backup-gather.sh put together (wylls-backup.service does this every hour)
//        --server                   this server, as root (runs backup-gather itself)
//        --old-machine RUN-DIR [--residents-config FILE] [--mcp-keys FILE]    the machine that ran World 4 by hand
//      [--last]     the last copy of a move: refuses while the keeper, gateway, judges or residents still run
//      [--herald http://127.0.0.1:PORT]    with it: what this machine's herald knows of the world goes along as two numbers, and the server
//                   compares before the world starts there. Never asked by itself: which herald answers on a port is for you to know
//      [--keep N]   keep the newest N files here, and the first of each of the last 14 days (default: all)
//      [--send "PROGRAM ARG {} ARG"]    then send it away: {} is the file. No shell; it must end with 0. Or WYLLS_BACKUP_SEND
//      [--away]     ends with an error while no --send is given (`none` = it may stay here): so the hourly unit raises its alert
//   open FILE --key PEM --to NEW-DIR    decrypts and checks it; NEW-DIR is what `world-move.mjs cutover state --from` takes
//   lay DIR --old-machine RUN-DIR [--residents-config FILE] [--mcp-keys FILE]    the way back: an opened last copy goes to its places on
//                the machine that ran World 4 by hand. What is there is renamed (….before-<time>), its own settings files stay
//      [--restore]  the server is lost for good and an hourly backup is all there is (as with `cutover state`)
//   check FILE --key PEM                the same, then throws the opened copy away: do this now and then
//
// While it works, the state lies OPEN in a folder of its own: in your temporary folder on a Mac, in memory for a command that root gives on
// a server (/run), on the disk beside the state itself for the hourly unit (it takes that away itself, whatever happens to this). Told to
// stop (Ctrl-C, systemctl stop, a closed window) it takes that away before it ends. Killed without a warning (kill -9, a power cut)
// it cannot: the next command does, and says so. So after such an end run any of these commands once, with the same TMPDIR in front if
// you had given one: it looks only where it would put its own.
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
import { BUNDLE_SCHEMA, bundleProblems, forKeeping, keepList, ORDER, parseBundleSums, runningWriters, STATE, storeProblem, wholeLines } from './bootstrap/move-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (m) => { throw Object.assign(new Error(m), { code: 'BACKUP' }); };
/** A file's digest, read piece by piece: a backup may be hundreds of MB, and on a server the open copy lies in the same memory. */
function sha(f) {
  const h = createHash('sha256'), b = Buffer.allocUnsafe(1 << 20), fd = fs.openSync(f, 'r');
  try { for (let n; (n = fs.readSync(fd, b)) > 0;) h.update(b.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
const NAME = /^wylls-w4-(\d{8}T\d{6}Z)(-last)?\.tar\.cms$/;

// --- told to stop: the program at work is ended, and what waits for it throws, so that every `finally` below takes away what was open
const cut = { by: null, kids: new Set() }, cutOff = () => Object.assign(new Error(`cut off (${cut.by}). What was open is taken away`), { code: 'BACKUP' });
function end(c) {
  const kill = (s) => { if (c.exitCode === null && c.signalCode === null) try { if (c.group) process.kill(-c.pid, s); else c.kill(s); } catch { /* it ended */ } };
  kill('SIGTERM'); setTimeout(kill, 2000, 'SIGKILL').unref(); // (first asked: openssl gives the terminal its echo back)
}
const obey = () => { for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { cut.by ??= s; for (const c of cut.kids) end(c); }); };
/** A program to its end → {status, signal, out, err, error, late: it was ended after limitMs}. */
const ends = (c, { limitMs, read = true } = {}) => new Promise((done, no) => {
  const r = { out: '', err: '' }, late = limitMs && setTimeout(() => { r.late = true; end(c); }, limitMs); cut.kids.add(c);
  if (read) for (const k of ['out', 'err']) c[`std${k}`]?.setEncoding('utf8').on('data', (d) => { r[k] += d; });
  const over = (status, signal, error) => { clearTimeout(late); cut.kids.delete(c); if (cut.by) no(cutOff()); else done({ ...r, status, signal, error }); };
  c.on('error', (e) => over(null, null, e)); c.on('close', over);
});
/** `group`: with everything it starts itself (it then has no terminal: not for a program that may ask for a password). */
const runs = (cmd, args, { stdio = ['ignore', 'pipe', 'pipe'], group = false, limitMs } = {}) => ends(Object.assign(spawn(cmd, args, { stdio, detached: group }), { group }), { limitMs });

/** Is that number still a run of this tool? (No answer from `ps`: then it is left alone.) */
const atWork = (pid) => { if (Number(pid) === process.pid) return true; const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }); return r.status === null || /state-backup/.test(r.stdout); };
/** What a run left that was killed without a warning; its number is in the name. Our own only: the place may be shared. */
function sweep(dir, name) {
  for (const f of fs.readdirSync(dir)) {
    const pid = name.exec(f)?.[1], p = path.join(dir, f); if (!pid || fs.lstatSync(p, { throwIfNoEntry: false })?.uid !== process.getuid() || atWork(pid)) continue;
    away(p); console.log(`NOTE cleaned   ${p}: left by a run that was cut off`);
  }
}
const away = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
/** Where the open copy is while this works. By hand as root on a server: in memory. (The hourly unit brings its own: --gathered.) */
const openPlace = () => fs.realpathSync(process.env.TMPDIR || (process.platform === 'linux' && process.getuid() === 0 ? '/run' : os.tmpdir()));
const OPEN = /^wylls-state-(\d+)-\w{6}$/, OPENING = /\.opening-(\d+)-\w{6}$/, HALF = /^wylls-w4-\S+\.tar\.cms\.part-(\d+)$/;
const privateDir = () => fs.mkdtempSync(path.join(openPlace(), `wylls-state-${process.pid}-`));

/** Every regular file under `dir`, relative; anything that is neither file nor directory is refused. */
function filesOf(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => { const f = path.join(rel, e.name); if (e.isDirectory()) return filesOf(dir, f); if (!e.isFile()) stop(`${f} is neither a file nor a directory`); return [f]; }).sort();
}
function openssl() {
  const bin = process.env.WYLLS_OPENSSL || 'openssl', v = spawnSync(bin, ['version'], { encoding: 'utf8' }).stdout ?? '';
  if (!/^OpenSSL ([3-9]|\d\d)\./.test(v)) stop(`OpenSSL 3 or newer is needed, this is ${v.trim().slice(0, 40) || 'nothing'} (WYLLS_OPENSSL=/path/to/openssl)`);
  return bin;
}
/** from | to, both must end with 0. */
async function piped(from, to) {
  const a = spawn(from[0], from.slice(1), { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, COPYFILE_DISABLE: '1' } }) /* (a Mac's tar would add ._ files) */, b = spawn(to[0], to.slice(1), { stdio: [a.stdout, 'ignore', 'inherit'] });
  const both = Promise.allSettled([a, b].map((c) => ends(c, { read: false }))); a.stdout.destroy?.();
  const [x, y] = await both; for (const r of [x, y]) if (r.status === 'rejected') throw r.reason;
  if (x.value.status !== 0 || y.value.status !== 0) stop([[from, x], [to, y]].map(([p, r]) => `${path.basename(p[0])} ended ${r.value.error?.code ?? r.value.signal ?? r.value.status}`).join(', '));
}

/** Where each thing is on the machine that ran World 4 by hand → {name in the bundle: path}. */
function oldPlaces(run, o) {
  const from = { 'keeper/keeper.seed': 'keeper-a/keeper.seed', 'keeper/keeper.token': 'keeper-a/keeper.token', 'keeper/keeper.toml': 'keeper-a/keeper.toml', 'keeper/keeper.journal.sqlite': 'keeper-a/keeper.journal.sqlite', 'keeper/keeper.journal.sqlite.feed': 'keeper-a/keeper.journal.sqlite.feed',
    'gateway/relay-master.seed': 'relay/relay-master.seed', 'gateway/invite.secret': 'relay/invite.secret', 'gateway/relay-state.json': 'relay/relay-state.json', 'gateway/resident-turns': 'relay/resident-turns',
    'judges/archive-w4.jsonl': 'world-goals-4/archive-w4.jsonl', 'judges/answer.json': 'world-goals-4/answer.json' };
  const src = Object.fromEntries(Object.entries(from).map(([k, f]) => [k, path.join(run, f)]));
  if (o.residentsConfig) { src['residents/ai-residents.json'] = path.resolve(o.residentsConfig); src['residents/state'] = JSON.parse(fs.readFileSync(o.residentsConfig, 'utf8')).stateRoot; }
  if (o.mcpKeys) src['mcp/keys.json'] = path.resolve(o.mcpKeys);
  return src;
}
/**
 * A directory that is in use: a file may vanish between listing and copying. Tried again; the last try's error stands. `list`: the file of it
 * that names the others is written after them, so the copy keeps the list as it was BEFORE they were copied: all that it names is there.
 */
function copyTree(f, t, list) {
  const first = list && fs.existsSync(path.join(f, list)) ? fs.readFileSync(path.join(f, list)) : null;
  for (let left = 4; ; left--) try { fs.rmSync(t, { recursive: true, force: true }); fs.cpSync(f, t, { recursive: true, filter: (x) => { const st = fs.lstatSync(x); return st.isFile() || st.isDirectory(); } }); break; } catch (e) { if (e.code !== 'ENOENT' || !left) throw e; }
  if (first) fs.writeFileSync(path.join(t, list), first);
}
async function gatherOld(run, o, to) {
  const src = oldPlaces(run, o);
  for (const s of STATE) {
    const f = src[s.from], t = path.join(to, s.from);
    if (!f || !fs.existsSync(f)) continue;
    fs.mkdirSync(path.dirname(t), { recursive: true, mode: 0o700 });
    if (s.sqlite) {
      const r = await runs('sqlite3', [f, '.timeout 20000', `.backup '${t.replaceAll("'", "''")}'`]);
      if (r.status !== 0 || (await runs('sqlite3', [t, 'pragma journal_mode=delete; pragma quick_check;'])).out.trim() !== 'delete\nok') stop('the keeper\'s journal could not be copied whole (sqlite3)');
      for (const x of ['-wal', '-shm']) fs.rmSync(t + x, { force: true }); // (outside WAL mode they mean nothing; a Mac's sqlite3 leaves them)
    } else if (s.tree) copyTree(f, t, s.list);
    else fs.copyFileSync(f, t);
  }
}

/** Who still writes on this machine → names. */
function writersHere(o) {
  if (o.oldMachine) { const r = spawnSync(process.env.WYLLS_PS || 'ps', ['-Ao', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) stop('the list of processes could not be read'); return runningWriters(r.stdout, loadWorld(4).processes); }
  return ORDER.writers.filter((u) => { const r = spawnSync(process.env.WYLLS_SYSTEMCTL || 'systemctl', ['is-active', u], { encoding: 'utf8' }); const s = r.stdout?.trim(); if (!s) stop('systemctl did not answer'); return !['inactive', 'failed', 'unknown'].includes(s); });
}

/** What a person does about them, on the old machine. */
const STOP_THEM = 'Switch its restart jobs off first (`launchctl list | grep local.wylls.w4`, then `launchctl bootout gui/$UID/<name>`); then stop these with `kill` and the number, in this order: a loop starts its program again. Another world\'s keeper, gateway and judges are not in this list: leave them alone';

/** MOVED-TO-SERVER → null (not there), {moved}, or {pid} of the one that makes the copy. mac-job.sh reads it the same way. */
function markOf(f) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  const m = /^packing (\d+) (.+)$/.exec(t.split('\n')[0]); return m && !fs.existsSync(m[2]) ? { pid: Number(m[1]) } : { moved: true };
}

/** What this machine's herald knows of the world → {transactions, provinces}: the numbers that `cutover writers` compares (historyMissing). */
async function heraldKnows(at) {
  if (!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(at)) stop('--herald: the address of the herald on this machine, http://127.0.0.1:41240');
  let s = null; try { const r = await fetch(`${at}/h/status`, { redirect: 'error', signal: AbortSignal.timeout(10_000) }); if (r.status === 200) s = await r.json(); } catch { /* said in the next line */ }
  const k = { transactions: s?.foldedThrough, provinces: s?.provinces };
  if (!Object.values(k).every(Number.isInteger)) stop(`no herald answers at ${at}. Start it again (it only reads), or leave --herald out: then nobody can compare what the two machines know`);
  return k;
}

export async function pack(o) {
  if (!o.recipient || !o.out) stop('pack needs --recipient and --out');
  if ([o.gathered, o.server, o.oldMachine].filter(Boolean).length !== 1) stop('pack needs one of --gathered DIR, --server, --old-machine RUN-DIR');
  if (o.keep !== undefined && !(Number.isInteger(Number(o.keep)) && o.keep >= 1)) stop('--keep: a number from 1');
  const bin = openssl(), world = loadWorld(4), pem = fs.readFileSync(o.recipient, 'utf8');
  if (/PRIVATE KEY/.test(pem)) stop('--recipient holds the PRIVATE key: that one never belongs here. Give the certificate only, and treat this key as lost');
  const busy = () => { const w = writersHere(o); if (w.length) stop(`--last, but this still runs here: ${w.join(', ')}. ${o.oldMachine ? STOP_THEM : 'Stop it, and whatever would start it again'}`); };
  const send = (o.send ?? process.env.WYLLS_BACKUP_SEND ?? '').trim(), stays = send === '' || send === 'none';
  if (!stays && !send.includes('{}')) stop('--send: {} must stand where the file goes');
  const knows = o.herald ? await heraldKnows(o.herald) : null;
  if (o.last && o.oldMachine && !knows) console.log('WARN no herald  this copy does not say what this machine\'s herald knows of the world, so the server cannot compare before the world starts there (--herald http://127.0.0.1:41240)');
  sweep(openPlace(), OPEN);
  const now = new Date(), file = path.join(path.resolve(o.out), `wylls-w4-${now.toISOString().replace(/[-:]|\.\d+/g, '')}${o.last ? '-last' : ''}.tar.cms`);
  if (fs.existsSync(file)) stop('there is a backup of this very second');
  // the old machine must not start the world again by itself, now or after a restart (production/mac/mac-job.sh reads this). Before the
  // first look at what runs: a job that starts after that look would be seen by nobody. Until the copy is whole the mark says who makes
  // it and what it will be: that one gone and no such file = it was cut off, nothing has moved, and the mark means nothing
  const mark = o.last && o.oldMachine ? path.join(path.resolve(o.oldMachine), 'MOVED-TO-SERVER') : null, was = mark && markOf(mark), marks = mark && !was?.moved;
  const write = (text) => { fs.writeFileSync(`${mark}.new`, text); fs.renameSync(`${mark}.new`, mark); };
  if (was?.pid && atWork(was.pid)) stop(`another last copy is being made at this moment (process ${was.pid})`);
  if (marks) write(`packing ${process.pid} ${file}\na last copy of this world is being made: nothing of it may start here now\n`);
  let made = false;
  try { return await packed(); } finally { if (marks && !made) { fs.rmSync(mark, { force: true }); console.log('NOTE no last copy was made: the world stays on this machine. Start again what you stopped for it (its launchd jobs or its loops), or try once more'); } }
  async function packed() {
  if (o.last) busy();
  fs.mkdirSync(o.out, { recursive: true, mode: 0o700 }); sweep(path.resolve(o.out), HALF);
  const tmp = privateDir(); let part = null;
  if (o.server && process.env.TMPDIR) console.log(`NOTE open copy ${tmp}, until this ends. If it is cut off by a kill -9 or a power cut: run this again with TMPDIR=${process.env.TMPDIR} in front, or remove that directory. No other command looks there`);
  try {
    let dir = o.gathered && path.resolve(o.gathered);
    if (o.server) { const r = await runs(path.join(HERE, 'backup-gather.sh'), [tmp, ...(o.last ? ['--whole'] : [])], { stdio: 'inherit', group: true }); if (r.status !== 0) stop('backup-gather failed (no room in memory? TMPDIR=<a directory that only root may read> in front of the command puts the open copy there; after a kill -9 or a power cut only a command with the same TMPDIR takes it away)'); dir = path.join(tmp, 'state'); }
    if (o.oldMachine) { dir = path.join(tmp, 'state'); fs.mkdirSync(dir); await gatherOld(path.resolve(o.oldMachine), o, dir); }
    if (o.last) busy(); // (nothing may have come back while the files were read)
    // two files that are written to at any moment: the last line of the archive may be half, the state must be whole
    const archive = path.join(dir, 'judges/archive-w4.jsonl');
    if (fs.existsSync(archive)) { const b = fs.readFileSync(archive), n = wholeLines(b).length; if (n !== b.length) fs.truncateSync(archive, n); }
    for (const f of ['gateway/relay-state.json', 'mcp/keys.json', 'judges/answer.json', 'residents/ai-residents.json']) if (fs.existsSync(path.join(dir, f))) try { JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { stop(`${f} is not whole JSON: run this again`); }
    const relay = path.join(dir, 'gateway/relay-state.json');
    if (fs.existsSync(relay)) { const k = forKeeping(fs.readFileSync(relay, 'utf8')); if (k.left.length) { fs.writeFileSync(relay, k.text); console.log(`NOTE left out  ${k.left.join(' and ')} from gateway/relay-state.json: the copy would tell the visitors' addresses. In a gateway that starts from it today's counts by address and network begin again; the day's totals and the counts by player go on`); } }
    for (const s of STATE.filter((x) => x.list && fs.existsSync(path.join(dir, x.from)))) {
      const at = (f) => path.join(dir, s.from, f), bad = storeProblem(fs.existsSync(at(s.list)) ? fs.readFileSync(at(s.list), 'utf8') : '', (f) => fs.statSync(at(f), { throwIfNoEntry: false })?.size);
      if (bad) { away(at('')); console.log(`NOTE not whole ${s.from}: ${bad}. The keeper would not use it`); }
    }
    fs.rmSync(path.join(dir, 'SHA256SUMS'), { force: true });
    fs.writeFileSync(path.join(dir, 'BUNDLE.json'), `${JSON.stringify({ schema: BUNDLE_SCHEMA, world: world.world, program: world.program, season: world.world, takenAt: now.toISOString(), writersStopped: Boolean(o.last), ...(knows ? { herald: knows } : {}) }, null, 2)}\n`, { mode: 0o600 });
    const files = filesOf(dir);
    fs.writeFileSync(path.join(dir, 'SHA256SUMS'), files.map((f) => `${sha(path.join(dir, f))}  ${f}\n`).join(''), { mode: 0o600 });
    const bad = bundleProblems({ about: JSON.parse(fs.readFileSync(path.join(dir, 'BUNDLE.json'), 'utf8')), sums: parseBundleSums(fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8')), files, digest: (f) => sha(path.join(dir, f)), world: { world: world.world, program: world.program, season: world.world }, nowMs: Date.now(), restore: true });
    if (bad.length) stop(`this would not be a backup one can restore from:\n  - ${bad.join('\n  - ')}`);
    for (const s of STATE) if (!files.some((f) => f === s.from || f.startsWith(`${s.from}/`))) console.log(`NOTE left out  ${s.from}: ${s.what}${o.oldMachine ? { 'residents/ai-residents.json': ' (--residents-config)', 'residents/state': ' (--residents-config)', 'mcp/keys.json': ' (--mcp-keys)' }[s.from] ?? '' : ''}`);
    part = `${file}.part-${process.pid}`;
    // (packed: every hour a whole copy goes away. `tar -t` and `-x` below see by themselves whether a file is)
    await piped(['tar', '--no-xattrs', '-czf', '-', '-C', dir, '.'], [bin, 'cms', '-encrypt', '-binary', '-stream', '-aes-256-gcm', '-outform', 'DER', '-out', part, '-recip', o.recipient, '-keyopt', 'rsa_padding_mode:oaep', '-keyopt', 'rsa_oaep_md:sha256']);
    fs.chmodSync(part, 0o600); fs.renameSync(part, file); part = null; made = true;
    if (mark) write(`a last copy was taken ${now.toISOString()}. Nothing of this world may start here; state-backup.mjs lay takes this file away\n`);
    console.log(`OK   packed    ${path.basename(file)} (${files.length} files, ${Math.ceil(fs.statSync(file).size / 1024)} KiB, sha256 ${sha(file).slice(0, 16)}…)`);
    let unsent = null;
    if (!stays) {
      const argv = send.split(/\s+/).map((w) => w.replaceAll('{}', file));
      const r = await runs(argv[0], argv.slice(1), { stdio: ['ignore', 'ignore', 'inherit'], limitMs: 600_000 }).catch((e) => stop(`the backup is here (${file}), but it was NOT sent away: ${e.message}`));
      if (r.status !== 0) unsent = `the backup is here, but it was NOT sent away (${path.basename(argv[0])} ${r.late ? 'was still at it after 10 minutes' : `ended ${r.status ?? r.error?.code ?? r.signal}`})`;
      else console.log('OK   sent      it is away from this machine');
    } else console.log('WARN not sent  it is on this machine only: if the machine is lost, so is the backup (--send)');
    if (o.away && !send) unsent = 'the backup is on this machine only and is lost with it: set WYLLS_BACKUP_SEND in /etc/wylls/backup.env (`none` if it may stay here)';
    // (also when it was not sent: a place that is away for weeks must not fill this disk)
    if (o.keep) { const drop = keepList(fs.readdirSync(o.out).filter((f) => NAME.test(f)), Number(o.keep)); for (const f of drop) fs.rmSync(path.join(o.out, f)); if (drop.length) console.log(`OK   tidied    ${drop.length} older files of this tool removed here`); }
    if (mark) console.log('OK   marked    MOVED-TO-SERVER in the run directory: the restart jobs of this machine stay off now. To give the move up: `world-move.mjs back --go` on the server first, then delete that file. The next try begins with a new last copy');
    if (unsent) stop(unsent);
    return { file };
  } finally { away(tmp); if (part) away(part); }
}
}

export async function open(o) {
  if (!o.file || !o.key || !o.to) stop('open needs FILE, --key and --to');
  if (fs.existsSync(o.to)) stop(`${o.to} is there already: name a new directory`);
  const bin = openssl(), world = loadWorld(4), place = path.resolve(o.to), beside = path.dirname(place);
  if (!fs.existsSync(beside)) stop(`${beside} is not there`);
  sweep(openPlace(), OPEN); sweep(beside, OPENING);
  // (it gets its name when it is whole: a half one is never taken for a state)
  const to = fs.mkdtempSync(`${place}.opening-${process.pid}-`), tar = `${to}/.tar`;
  try {
    // decrypted to the end first: only then does OpenSSL know that nobody changed it
    const r = await runs(bin, ['cms', '-decrypt', '-binary', '-inform', 'DER', '-in', o.file, '-inkey', o.key, '-out', tar, ...(o.passin ? ['-passin', o.passin] : [])], { stdio: ['inherit', 'inherit', 'pipe'] });
    if (r.status !== 0) stop('it cannot be opened: another key, a wrong passphrase, or a damaged file');
    fs.chmodSync(tar, 0o600);
    const list = await runs('tar', ['-tf', tar]);
    if (list.status !== 0 || list.out.split('\n').some((n) => n.startsWith('/') || n.split('/').includes('..'))) stop('the archive in it is not one of ours');
    if ((await runs('tar', ['-xf', tar, '-C', to, '--no-same-owner'], { stdio: ['ignore', 'ignore', 'inherit'] })).status !== 0) stop('the archive in it cannot be unpacked');
    fs.rmSync(tar);
    const files = filesOf(to), about = JSON.parse(fs.readFileSync(path.join(to, 'BUNDLE.json'), 'utf8'));
    const bad = bundleProblems({ about, sums: parseBundleSums(fs.readFileSync(path.join(to, 'SHA256SUMS'), 'utf8')), files, digest: (f) => sha(path.join(to, f)), world: { world: world.world, program: world.program, season: world.world }, nowMs: Date.now(), restore: true });
    if (bad.length) stop(`it opens, but it cannot be used:\n  - ${bad.join('\n  - ')}`);
    fs.renameSync(to, place);
    console.log(`OK   opened    taken ${about.takenAt}${about.writersStopped ? ', the last copy of a move' : ''}; ${files.length} files, all whole`);
    return { about, files };
  } finally { away(to); }
}
/** The way back: an opened last copy → the run directory of the machine that ran the world by hand. */
export async function lay(o) {
  if (!o.file || !o.oldMachine) stop('lay needs DIR (what `open` made) and --old-machine RUN-DIR');
  const dir = path.resolve(o.file), run = path.resolve(o.oldMachine), world = loadWorld(4);
  if (!fs.existsSync(run)) stop(`${run} is not there`);
  sweep(openPlace(), OPEN);
  const w = writersHere(o); if (w.length) stop(`this still runs here: ${w.join(', ')}. ${STOP_THEM}`);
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
  try { return await open({ ...o, to: path.join(tmp, 'opened') }); } finally { away(tmp); }
}

const FLAGS = { '--recipient': 'recipient', '--herald': 'herald', '--out': 'out', '--gathered': 'gathered', '--old-machine': 'oldMachine', '--residents-config': 'residentsConfig', '--mcp-keys': 'mcpKeys', '--keep': 'keep', '--send': 'send', '--key': 'key', '--to': 'to', '--passin': 'passin' };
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
  process.umask(0o077); obey();
  Promise.resolve().then(() => { const o = parseBackupArgs(process.argv.slice(2)); return COMMANDS[o.command](o); }).catch((e) => { console.error(`STOP ${e.message}`); process.exitCode = cut.by ? 128 + os.constants.signals[cut.by] : 1; });
}
