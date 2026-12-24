// Re-pins scripts/ci/node-key-reviewed.txt after `git merge origin/main` into a PR branch (the step that conflicts on
// almost every merge: main's re-pins and the PR's re-pins touch the same file, and the merged tree makes closure= stale).
//   node scripts/ci/repin-node-key-reviewed.mjs [--main <ref>] [--pr <ref>] [--base <ref>]
// (no other option exists — no --dry-run: any other argument is refused with exit 64 and nothing is written)
//
// Refs (defaults): during an unfinished merge (MERGE_HEAD exists) main = MERGE_HEAD, PR = HEAD; after the merge commit
// (HEAD has two parents) main = HEAD^2, PR = HEAD^1; otherwise give --main and --pr. base = git merge-base main PR.
// The working tree must already be the merged tree (other conflicts resolved); only these two files are written:
//   1. main's node-key-reviewed.txt is the base text (its lines and order);
//   2. the PR's own entries are merged in per path, three-way against the merge base: a path only the PR added is added
//      after the line it followed in the PR's file; a path only the PR changed takes the PR's line; a path both changed
//      keeps main's line with the PR's notes (what it wrote in front of or after the base reason) around main's reason;
//      a path the PR removed (main unchanged) is removed; a path main removed stays removed; a path the PR removed while
//      main changed it is left out and NEEDS REVIEW if its test file still exists (main's line, a review of the body main
//      saw, is never put back under the PR's body: verify-repin2 R3). Comment lines merge the same way, keyed by their text;
//   3. every entry must be a review its own side's CI accepted (a both-changed entry: both sides' lines, whichever
//      reason is kept): main's and the PR's committed trees (mainSha, prSha)
//      are extracted and each side's own `scan-node-key-tests.mjs --check` runs there; an entry that side reports
//      stale, malformed or with a missing target (e.g. a committed placeholder `closure=000…0  # TODO review`) is
//      REFUSED, left out and listed (verify-repin F1);
//   4. every entry the scanner (`--check`) reports stale on the merged tree is re-pinned ONLY when its merged closure
//      gains nothing key-related over the closures that were reviewed (verify-repin F2 / Q-VR-1 gate): per closure file,
//      `scan-node-key-tests.mjs --closure-report` counts key-API (PAT) and UNFOLLOWED (child_process, worker_threads,
//      computed import, new Function) matches on the merged tree and on each side that has a valid entry for the path;
//      a file whose count is higher than on every reviewed side → NEEDS REVIEW (the stale line is left as it was, exit 2).
//      Also NEEDS REVIEW: a closure file whose merged bytes differ from main's tree (it carries the PR's change: the test
//      body itself, a src file) and that the PR's own version of the test reads, while the PR has no valid entry for the
//      test (its own CI rejects it or never cleared it) — main's review read main's bytes and vouches for nothing the PR
//      wrote (verify-repin2 R4) — UNLESS all of these hold on the merged tree (R4a, fix-repin-r4 2026-12-07, merge-queue-60
//      Q-MQ60-1 option (a), tightened after verify-pr552): (1) the count gate above passes against main's review;
//      (2) every merged closure file is one main's reviewed closure already listed, and every import edge
//      (`--closure-report` imports: relative, package and backtick import() specifiers) is one it already had; (3) the
//      entry's targets= are main's reviewed targets=, all exist, and the PR changed none of them; (4) the PR did not edit
//      the test file itself, and for every closure file whose merged bytes differ from main's tree, the closure reachable
//      from it (itself included) names no key API, has no child process / worker / computed import, no template-literal
//      import(), no package import other than node: builtins, no relative edge the closure walk does not follow, and no
//      match of the R4a DENY LIST (scan-node-key-tests.mjs R4A_DENY, fix-552, owner Q-VPR552B-1 (a)): eval, Function /
//      AsyncFunction constructors, .constructor(…), `import` + space / comment + `(`, require / createRequire,
//      getBuiltinModule, process.binding / _linkedBinding / dlopen / execve, process[…], and the strings
//      'node:crypto|vm|module|inspector|wasi|repl|v8|cluster|child_process|worker_threads' — matched on raw source,
//      comments included (a prose `import (` costs a hand review, never a pass).
//      Then it is re-pinned with the note `[… merged-tree closure; R4a: PR bytes inside main's reviewed closure, no new
//      file/import edge/key name]` and listed under `of which R4a auto re-pins`; any failed condition is named in the
//      NEEDS REVIEW line `(no R4 auto re-pin: …)`. What this keeps of R4's point: (1)–(2) alone could not see a new CALL
//      into key code the closure already had (verify-pr552 C1/C2/C7/C8/C10); (4) means the bytes main's review never
//      read have no import path to a key-API file, child-process / worker code or a package, and use none of the
//      deny-listed ways to run code, load a module or start a process without one (verify-pr552b class A: N3–N6b,
//      N14–N15, N20). NEW LIMIT, accepted by the owner (Q-VPR552B-1 (a), verify-pr552b class B: N1 N2 N7 N10 N13 N16
//      N19): an R4 case that main's tool sent to a human call-path review is now re-pinned even when the PR bytes steer
//      key code the closure ALREADY has through data — a callback the test hands in, an imported value or JSON the key
//      file reads, globalThis / process.env / Object.prototype, or a computed lookup such as
//      globalThis.crypto.subtle['generate' + 'Key']. The run-time no-keys-guard.mjs (crypto, subtle, web3.js, noble;
//      not child processes) is the backstop for those.
//      A change one side made that only the other side's change brings into a test (main's new
//      test or import reaching a src file the PR changed, and the reverse) is reviewed by neither: count gate + list.
//      Otherwise closure= comes from `scan-node-key-tests.mjs --digest <path> [targets]` on the merged tree, with the
//      note `[YYYY-MM-DD re-pin on merge of origin/main <sha>; merged-tree closure]` in front of its reason, and the
//      summary lists the closure files whose bytes match neither reviewed side (a new CALL to a key-API file the closure
//      already had names nothing new and cannot be seen statically: that list is what a reader checks). Files whose
//      merged bytes are in NEITHER committed tree (conflict resolutions, auto-merged unions of both sides' hunks,
//      working-tree edits: read by neither review) are marked `(hand-merged)` there and listed again in their own
//      HAND-MERGED section, file → the re-pinned tests reading it, for the merger to read before committing (r0ze
//      2026-12-02 Q-VR3-1, recommended option: listed, not NEEDS REVIEW; verify-repin3 C8). Q-VR-1 (same answer):
//      mechanical re-pins are accepted only behind the count gate above;
//   5. entries whose test file is gone from the merged tree are dropped (a reverted or deleted test);
//   6. node-key-tests.txt (generated) is rewritten by the scanner; if it has conflict markers, main's copy (plus any
//      `# seen by the guard` line only the PR had) is the starting point the scanner reads;
//   7. a summary (added / taken from PR / re-pinned / dropped / NEEDS REVIEW / refused) is printed; exit 2 when anything
//      was refused or needs review, else `scan-node-key-tests.mjs --check`'s exit code (0 only when the check passes).
//   Exit 1 (both files put back as they were, nothing written) when any child process fails: git/tar/scanner cannot
//   start, is killed, overflows its buffer, or git exits non-zero for anything but a path absent from a resolvable
//   commit (fix-repin-buffer 2026-12-04: a swallowed ENOBUFS once read main's > 1 MiB file as empty).
//   Exit 1 too when a `scan --check` report cannot be read whole (fix-repin-trunc 2026-12-07): the scanner's stderr goes
//   to a file, and its last line `total: <lines> (<stale> stale review)` must equal what was parsed (see checkScan).
// It NEVER writes a first review for a test that had none: a line in the working-tree file whose path is in neither
// the PR's nor main's committed file (typed in while resolving), an entry without a well-formed closure= (e.g.
// `<path>  # todo`, or a line starting with whitespace) or one whose closure= its own side's tree does not produce, is
// refused, left out and listed. It DOES re-pin an existing review over closure bytes that review did not read (main's
// changes under a PR test, foreign changes one side's change brings in, hand-merged bytes): that is the count gate +
// the changed / HAND-MERGED lists of step 4, not a review.
// A brand-new test needs a human or agent call-path review: write its line by hand with `scan-node-key-tests.mjs
// --digest`, commit it on the PR branch (its CI checks it), and run this again. A stale entry whose targets= file is gone
// is not re-pinned either (exit 2, review it again). A re-pin only says the merged tree's closure is the one pinned and
// that it gained no key-API name, child process, worker or computed import; it is not a new review of what main changed.
import { readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, openSync, closeSync, lstatSync, readdirSync, realpathSync } from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawnSync, spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEWED = 'scripts/ci/node-key-reviewed.txt';
const LIST = 'scripts/ci/node-key-tests.txt';
const scanner = join(root, 'scripts/ci/scan-node-key-tests.mjs');
const ENTRY = /^(\S+)\s+closure=([0-9a-f]{64})(?:\s+targets=(\S+))?\s+#\s*(\S.*)$/;
const MARKER = /^(<<<<<<<|=======|>>>>>>>|\|\|\|\|\|\|\|)( |$)/;

// Temporary directory $TMPDIR/repin-sides-XXXXXX (fix-repin-tmp 2026-12-10). Both committed trees are extracted into it
// (~600 MiB per run). The work below is ONE synchronous run (spawnSync throughout), so a signal handler in this process
// would only run after the work was done; and with no handler a SIGTERM/SIGINT/SIGHUP (a worker's command timeout)
// killed the process before its 'exit' cleanup: 10 leaked dirs held 5.9 GiB on 2026-12-10. So the tool runs in two
// processes: a small supervisor (this file without REPIN_SIDES_CHILD) that
//   1. sweeps stale dirs: $TMPDIR/repin-sides-XXXXXX (exact prefix + mkdtemp's 6-character suffix; a real directory, not
//      a symlink) whose mtime is more than 2 h old, whose .owner file (pid + start time of the supervisor that made it)
//      names no live process, and that no process holds open or as cwd (`lsof`); when lsof cannot run, nothing is swept;
//   2. creates the dir, runs this same file as the worker (REPIN_SIDES_CHILD=<dir>; stdout/stderr inherited, the same
//      argv) in the worker's own process group, and removes the dir when the worker exits; the worker's exit code is
//      passed on unchanged;
//   3. on SIGINT/SIGTERM/SIGHUP signals the worker's whole process group (the worker and the git/tar/scanner it started),
//      and whenever the worker ends by a signal (also one sent to the worker alone, by pid) signals that group too and
//      waits until none of it is left (SIGKILL after 3 s) before removing the dir (verify-pr680, verify-680-delta2: an
//      orphaned `tar -xf` kept writing and the removal failed); exits with 128+signo (143 for SIGTERM: what the shell
//      reported when the old single process was killed). A worker killed by a signal the supervisor did not get keeps
//      its own status: 128+signo too.
// The worker keeps its own 'exit' cleanup (a normal end or die() removes the dir before the supervisor does).
const SIDES_PREFIX = 'repin-sides-';
const SIDES_NAME = /^repin-sides-[A-Za-z0-9]{6}$/;
const STALE_MS = 2 * 60 * 60 * 1000;
const lstartOf = pid => { const r = spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
const ownerAlive = dir => { // true unless the .owner file proves its supervisor is gone (no file: unknown → false, lsof decides)
  let text;
  try { text = readFileSync(join(dir, '.owner'), 'utf8'); } catch { return false; }
  const m = /^(\d+)\n(.*)$/m.exec(text);
  if (!m) return true; // unreadable owner record: keep (conservative)
  try { process.kill(Number(m[1]), 0); } catch (e) { return e.code !== 'ESRCH'; }
  const now = lstartOf(m[1]);
  return now === null || !m[2] || now === m[2]; // ps failed now or then → keep; a different start time → a reused pid, the owner is gone
};
function sweepStale() {
  const base = os.tmpdir();
  let names;
  try { names = readdirSync(base); } catch { return; }
  const old = [];
  for (const name of names) {
    if (!SIDES_NAME.test(name)) continue;
    const dir = join(base, name);
    try {
      const st = lstatSync(dir);
      if (!st.isDirectory() || Date.now() - st.mtimeMs <= STALE_MS) continue;
      if (ownerAlive(dir)) continue;
      old.push({ dir, real: realpathSync(dir) });
    } catch { continue; }
  }
  if (!old.length) return;
  // one listing of every open file and cwd this user can see; any name inside a candidate keeps it
  const l = spawnSync('lsof', ['-n', '-P', '-w', '-Fn'], { encoding: 'utf8', maxBuffer: 256 << 20 });
  if (l.error || l.signal || ![0, 1].includes(l.status) || !l.stdout) return; // lsof missing or failed: sweep nothing
  const held = l.stdout.split('\n').filter(x => x.startsWith('n')).map(x => x.slice(1));
  for (const { dir, real } of old) {
    if (held.some(n => n === real || n.startsWith(`${real}/`) || n === dir || n.startsWith(`${dir}/`))) continue;
    try { rmSync(dir, { recursive: true, force: true }); console.error(`repin-node-key-reviewed: removed stale ${dir} (older than 2 h, held by no process)`); } catch {}
  }
}
// Worker or supervisor is decided by the variable's PRESENCE alone: a worker never starts another supervisor (a value
// check that failed once — TMPDIR with `//`, which os.tmpdir() keeps — made every worker a new supervisor, a chain of
// processes). A value that is not the dir its parent supervisor made (name, .owner pid = our parent) is fatal (exit 1).
const childTmp = process.env.REPIN_SIDES_CHILD;
delete process.env.REPIN_SIDES_CHILD; // not passed on to git / tar / the scanner
if (childTmp !== undefined) {
  let ownerPid = null;
  try { ownerPid = Number(readFileSync(join(childTmp, '.owner'), 'utf8').split('\n')[0]); } catch {}
  if (!SIDES_NAME.test(childTmp.split('/').pop()) || ownerPid !== process.ppid) {
    console.error(`repin-node-key-reviewed: REPIN_SIDES_CHILD=${JSON.stringify(childTmp)} is not this worker's temp dir (set only by the tool itself)\nnothing was written`);
    process.exit(1);
  }
} else {
  sweepStale();
  const dir = mkdtempSync(join(os.tmpdir(), SIDES_PREFIX));
  writeFileSync(join(dir, '.owner'), `${process.pid}\n${lstartOf(process.pid) ?? ''}\n`);
  // retries: a git/tar the worker started can still be writing into the dir for a moment after a signal (verify-pr680:
  // SIGTERM during `tar -xf` → ENOTEMPTY → uncaught throw, exit 1, the dir left behind in 3 of 8 runs)
  const clean = () => {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
    catch (e) { console.error(`repin-node-key-reviewed: could not remove ${dir} (${e.code ?? e.message}); the next run's sweep removes it after 2 h`); }
  };
  // The worker runs in its OWN process group (detached; pgid = its pid), and so do the git / tar / scanner it starts with
  // spawnSync. A signal that reaches only the worker (a kill by pid) used to orphan a running `tar -xf`: reparented to
  // launchd it kept writing into the dir after the worker died, and the removal failed (ENOTEMPTY; verify-680-delta2:
  // worker-only during tar 4/4 left ~430 MB). Now, whenever the worker ends by a signal or the supervisor is signalled,
  // the whole group is signalled (members still alive keep the pgid from being reused), the supervisor waits until no
  // process of that group is left (SIGKILL to the group after 3 s), and only then removes the dir.
  // stdin is not passed on: a background process group must not read the terminal (the tool never reads stdin).
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: ['ignore', 'inherit', 'inherit'], detached: true, env: { ...process.env, REPIN_SIDES_CHILD: dir } });
  const pgid = child.pid;
  const groupMembers = () => { // pids whose process group is the worker's; [] when ps fails (nothing is signalled then)
    const r = spawnSync('ps', ['-axo', 'pid=,pgid='], { encoding: 'utf8' });
    if (r.status !== 0) return [];
    return r.stdout.split('\n').map(l => l.trim().split(/\s+/).map(Number)).filter(([p, g]) => p > 0 && g === pgid).map(([p]) => p);
  };
  const signalGroup = sig => { if (pgid && groupMembers().length) { try { process.kill(-pgid, sig); } catch {} } };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const drainGroup = async sig => {
    signalGroup(sig);
    for (let i = 0; i < 60 && groupMembers().length; i++) { if (i === 30) signalGroup('SIGKILL'); await sleep(100); }
  };
  let caught = null;
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => {
    caught ??= sig;
    signalGroup(sig); // the worker and everything it started
    setTimeout(() => { clean(); process.exit(128 + os.constants.signals[caught]); }, 10000).unref?.(); // a fallback only
  });
  child.on('error', e => { clean(); console.error(`repin-node-key-reviewed: cannot start the worker: ${e.code ?? ''} ${e.message}\nnothing was written`); process.exit(1); });
  child.on('exit', async (code, signal) => {
    // a worker that exited by itself has waited for every child (spawnSync); one that was killed may leave them running
    if (signal || caught) await drainGroup(caught ?? (['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGKILL'].includes(signal) ? signal : 'SIGTERM'));
    clean();
    if (caught) process.exit(128 + os.constants.signals[caught]);
    process.exit(code ?? 128 + (os.constants.signals[signal] ?? 0));
  });
  await new Promise(() => {}); // the supervisor never runs the work itself
}

// Arguments: only --main/--pr/--base <ref>, each at most once. Anything else (a typo, `--dry-run`, `--check`, a bare
// word) is refused with exit 64 BEFORE any file is read or written: an ignored `--dry-run` used to write for real
// (docs-sweep-5 code hole 2).
const KNOWN = ['--main', '--pr', '--base'];
const USAGE = 'usage: node scripts/ci/repin-node-key-reviewed.mjs [--main <ref>] [--pr <ref>] [--base <ref>]  (there is no dry-run mode: it always writes)';
const opts = new Map();
{
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    let problem = null;
    if (!KNOWN.includes(a)) problem = `unknown argument ${JSON.stringify(a)}`;
    else if (opts.has(a)) problem = `${a} given twice`;
    else if (i + 1 >= argv.length || argv[i + 1].startsWith('-')) problem = `${a} needs a <ref> value`;
    if (problem) { console.error(`${problem}: nothing written\n${USAGE}`); process.exit(64); }
    opts.set(a, argv[++i]);
  }
}
const opt = name => opts.get(name);
// Every child process gets a large maxBuffer: Node's default is 1 MiB, and node-key-reviewed.txt passed 1 MiB on
// 2026-12-04 (#465/#466). With the default, `git show main:…` died with ENOBUFS, the error was swallowed into '' and
// main's side was read as EMPTY (merge-queue-33 §#468). A child that cannot run, is killed or overflows is fatal (exit 1,
// nothing written); only a path that git says is absent from a resolvable commit reads as ''.
const MAX_BUFFER = 256 << 20;
// the two files this tool writes, as they were before it ran: a fatal error after a write puts them back
const originals = new Map(['scripts/ci/node-key-reviewed.txt', 'scripts/ci/node-key-tests.txt'].map(f => [f, existsSync(join(root, f)) ? readFileSync(join(root, f)) : null]));
const die = msg => {
  for (const [f, buf] of originals) { if (buf === null) rmSync(join(root, f), { force: true }); else writeFileSync(join(root, f), buf); }
  console.error(`repin-node-key-reviewed: ${msg}\nnothing was written (${[...originals.keys()].join(', ')} left as they were)`);
  process.exit(1);
};
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER, ...opts });
  if (r.error) die(`${cmd} ${args.join(' ')} failed: ${r.error.code ?? ''} ${r.error.message}`);
  if (r.signal) die(`${cmd} ${args.join(' ')} was killed by ${r.signal}`);
  return r;
};
const runOk = (cmd, args, opts) => { const r = run(cmd, args, opts); if (r.status !== 0) die(`${cmd} ${args.join(' ')} exited ${r.status}:\n${r.stderr}`); return r.stdout; };
const git = (...a) => runOk('git', a).trim();
const tryGit = (...a) => { const r = run('git', a); return r.status === 0 ? r.stdout.trim() : null; };
const show = (ref, path) => {
  const r = run('git', ['show', `${ref}:${path}`]);
  if (r.status === 0) return r.stdout;
  // absent from that commit (e.g. a base before the file existed) is the one non-zero exit that means '' — and only when
  // the commit itself resolves and `git cat-file -e` agrees the blob is not there
  const commitOk = run('git', ['rev-parse', '-q', '--verify', `${ref}^{commit}`]).status === 0;
  const blobMissing = run('git', ['cat-file', '-e', `${ref}:${path}`]).status !== 0;
  if (commitOk && blobMissing && /does not exist|exists on disk, but not in/.test(r.stderr)) return '';
  die(`git show ${ref}:${path} exited ${r.status}:\n${r.stderr}`);
};

let mainRef = opt('--main'), prRef = opt('--pr');
if (!mainRef || !prRef) {
  const mergeHead = tryGit('rev-parse', '-q', '--verify', 'MERGE_HEAD');
  const parents = (tryGit('rev-list', '--parents', '-n', '1', 'HEAD') ?? '').split(' ').slice(1);
  if (mergeHead) { mainRef ??= mergeHead; prRef ??= git('rev-parse', 'HEAD'); }
  else if (parents.length === 2) { mainRef ??= parents[1]; prRef ??= parents[0]; }
  else { console.error('no merge in progress and HEAD is not a merge commit: give --main <ref> and --pr <ref>'); process.exit(64); }
}
const mainSha = git('rev-parse', `${mainRef}^{commit}`), prSha = git('rev-parse', `${prRef}^{commit}`);
// (fix-dlog-code, D-verify-pr473-2) `git merge-base` exits 1 when the two commits share no history: no base, a two-way
//  merge. Any other failure (128: a bad object, a broken repository) is a git failure like every other here: exit 1.
const mergeBase = () => { const r = run('git', ['merge-base', mainSha, prSha]); if (r.status === 0) return r.stdout.trim(); if (r.status === 1) return null; die(`git merge-base ${mainSha} ${prSha} exited ${r.status}:\n${r.stderr}`); };
const baseRef = opt('--base') ?? mergeBase();

/** Lines of a reviewed file: {key, line, path?, entry?}; key = path for an entry (valid or not), the text for a comment. */
function parse(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || MARKER.test(line)) continue;
    if (line.startsWith('#')) { out.push({ key: `#${line}`, line }); continue; }
    const m = ENTRY.exec(line);
    const path = m ? m[1] : line.trim().split(/\s+/)[0]; // ` path closure=…` (leading space) is malformed, not path '' (verify-repin3 C10)
    out.push({ key: path, line, path, entry: m ? { path, closure: m[2], targets: m[3] ? m[3].split(',') : [], reason: m[4] } : null });
  }
  return out;
}
const byKey = rows => new Map(rows.map(r => [r.key, r]));
const fmt = e => `${e.path}  closure=${e.closure}${e.targets.length ? `  targets=${e.targets.join(',')}` : ''}  # ${e.reason}`;

const mainRows = parse(show(mainSha, REVIEWED)), prRows = parse(show(prSha, REVIEWED));
const baseRows = baseRef ? parse(show(baseRef, REVIEWED)) : [];
const workText = existsSync(join(root, REVIEWED)) ? readFileSync(join(root, REVIEWED), 'utf8') : '';
const M = byKey(mainRows), P = byKey(prRows), B = byKey(baseRows);

const sum = { added: [], fromPr: [], prefixed: [], removedByPr: [], repinned: [], r4a: [], dropped: [], refused: [], needsReview: [], warnings: [] };

// 1–2: main's lines, three-way merged with the PR's per key.
const merged = [];
for (const r of mainRows) {
  const p = P.get(r.key), b = B.get(r.key);
  if (!p) {
    if (b && b.line === r.line) { sum.removedByPr.push(r.key); continue; } // the PR removed it, main did not touch it
    // the PR removed an entry main changed (delete/modify, verify-repin2 R3): main's line is never put back silently;
    // left out, and NEEDS REVIEW below if the test file is still in the merged tree (a deleted test is just dropped)
    if (b && r.path) { merged.push({ ...r, from: ['main'], prRemoved: true }); continue; }
    merged.push({ ...r, from: ['main'] }); continue;
  }
  if (!b && p.line !== r.line) { merged.push({ ...r, from: ['main', 'pr'] }); sum.warnings.push(`both sides added ${r.key} independently; kept main's line`); continue; }
  if (p.line === r.line || p.line === b.line) { merged.push({ ...r, from: ['main'] }); continue; } // same, or only main changed it
  if (b.line === r.line) { merged.push({ ...p, from: ['pr'] }); if (p.path) sum.fromPr.push(p.path); continue; } // only the PR changed it
  // both changed: main's line, with the PR's notes around main's reason
  if (!r.entry || !p.entry || !b.entry) { merged.push({ ...r, from: ['main', 'pr'] }); sum.warnings.push(`both sides changed ${r.key}; kept main's line`); continue; }
  const at = p.entry.reason.indexOf(b.entry.reason);
  if (at < 0) { merged.push({ ...r, from: ['main', 'pr'] }); sum.warnings.push(`both sides changed ${r.path}; the PR's reason does not contain the base reason, kept main's (check by hand)`); continue; }
  const has = x => !x.trim() || r.entry.reason.includes(x.trim()); // main already carries it
  const before = p.entry.reason.slice(0, at), after = p.entry.reason.slice(at + b.entry.reason.length);
  const targets = p.entry.targets.join(',') !== b.entry.targets.join(',') ? p.entry.targets : r.entry.targets;
  if (targets !== r.entry.targets && r.entry.targets.join(',') !== b.entry.targets.join(',')) sum.warnings.push(`both sides changed targets of ${r.path}; took the PR's`);
  const e = { ...r.entry, targets, reason: `${has(before) ? '' : before}${r.entry.reason}${has(after) ? '' : after}` };
  merged.push({ ...r, line: fmt(e), entry: e, from: ['main', 'pr'] }); sum.prefixed.push(r.path);
}
// the PR's keys main lacks: added only when the PR added them (main removing a key wins)
for (let i = 0; i < prRows.length; i++) {
  const p = prRows[i];
  if (M.has(p.key) || B.has(p.key)) continue;
  if (p.path && !p.entry) { sum.refused.push(`${p.path}  (no valid closure= on the PR side: never reviewed)`); continue; }
  let at = merged.length;
  for (let j = i - 1; j >= 0; j--) { const k = merged.findIndex(r => r.key === prRows[j].key); if (k >= 0) { at = k + 1; break; } }
  merged.splice(at, 0, { ...p, from: ['pr'] });
  if (p.path) sum.added.push(p.path);
}
// refusals: paths typed into the working-tree file (the PR's lines without a valid closure were refused above)
const kept = merged;
for (const w of parse(workText)) if (w.path && !P.has(w.key) && !M.has(w.key)) sum.refused.push(`${w.path}  (only in the working-tree file: in neither the PR's nor main's committed file)`);
// 5: the test file is gone
const present = kept.filter(r => {
  if (r.path && !existsSync(join(root, r.path))) { sum.dropped.push(r.path); return false; }
  if (r.prRemoved) { sum.needsReview.push(`${r.path}  (the PR removed its review line while main changed it: main's line is not put back; review the PR's test and pin it by hand)`); return false; }
  return true;
});

// 3 (verify-repin F1): every entry must be a review its own side's CI accepted. Each side's committed tree (mainSha,
// prSha) is extracted and that tree's own scanner runs `--check` there; an entry it reports stale, malformed or with a
// missing target (a placeholder like `closure=000…0  # TODO review`, a made-up or stale digest) was never a valid review
// on that side: refused and left out (never re-pinned into a real-looking one). An entry from both sides (both changed:
// main's closure + the PR's notes) must pass on both.
const tmp = childTmp; // made by the supervisor above (it removes it too, also after a signal)
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const sideSha = { main: mainSha, pr: prSha }, sideName = { main: "main's", pr: "the PR's" };
const tree = {};
for (const side of ['main', 'pr']) {
  const dir = join(tmp, side), tar = join(tmp, `${side}.tar`);
  mkdirSync(dir);
  runOk('git', ['archive', '--format=tar', '-o', tar, sideSha[side]]);
  runOk('tar', ['-xf', tar, '-C', dir]);
  rmSync(tar);
  tree[side] = dir;
}
// `scan --check` with its report read whole (fix-repin-trunc 2026-12-07, D-repin-557-1). The scanner used to print its
// report and call process.exit; into a pipe on macOS that cut stderr at 64 KiB (396 stale lines read as 346 on #557: 50
// lines were never classified and the totals still said "needs review 0"). So stderr goes to a FILE (written whole even
// by an older scanner in a side's tree), and the report's own last line `total: <lines> (<stale> stale review)` must
// equal what is parsed here. A difference, or no total line from this tool's own scanner, is fatal (exit 1, nothing
// written): a list this tool cannot read whole is never acted on.
const STALE = /stale review \(what it read changed; review again\): (\S+)/g;
let checks = 0;
const checkScan = (script, opts = {}) => {
  const errFile = join(tmp, `check-${checks++}.stderr`);
  const fd = openSync(errFile, 'w');
  let c;
  try { c = run(process.execPath, [script, '--check'], { ...opts, stdio: ['ignore', 'pipe', fd] }); } finally { closeSync(fd); }
  const stderr = readFileSync(errFile, 'utf8');
  rmSync(errFile);
  const where = `scan --check in ${opts.cwd ?? root}`;
  if (c.status === 5) {
    const total = /^total: (\d+) \((\d+) stale review\)$/m.exec(stderr);
    const listed = stderr.split('\n').filter(l => l.startsWith('  ')).length, staleN = [...stderr.matchAll(STALE)].length;
    if (!total && script === scanner) die(`${where}: exit 5 without its total line (report cut short?)`);
    if (total && (Number(total[1]) !== listed || Number(total[2]) !== staleN)) die(`${where}: the report says total ${total[1]} (${total[2]} stale review) but ${listed} (${staleN} stale review) were read: report cut short`);
  }
  return { status: c.status, stdout: c.stdout, stderr };
};
const sideEnv = dir => ({ ...process.env, WS04_SCAN_ROOT: dir, GIT_DIR: join(tmp, 'no-git'), GIT_CEILING_DIRECTORIES: tmp });
const bad = {};
for (const side of ['main', 'pr']) {
  const own = join(tree[side], 'scripts/ci/scan-node-key-tests.mjs');
  const c = checkScan(existsSync(own) ? own : scanner, { cwd: tree[side], env: sideEnv(tree[side]) });
  if (![0, 3, 5].includes(c.status)) die(`cannot check ${sideName[side]} tree ${sideSha[side].slice(0, 9)} (scanner exit ${c.status}):\n${c.stderr}`);
  bad[side] = new Map([ // path → why that side's own check rejects it
    ...[...c.stderr.matchAll(STALE)].map(m => [m[1], 'closure= does not match']),
    ...[...c.stderr.matchAll(/target not found \(([^)]*)\): (\S+)/g)].map(m => [m[2], `targets= file missing (${m[1]}) in`]),
    ...[...c.stderr.matchAll(/needs '[^\n]*?': (\S+)/g)].map(m => [m[1], 'malformed in']),
  ].reverse());
}
const rows = present.filter(r => {
  if (!r.entry) return true;
  const no = r.from.filter(side => bad[side].has(r.path));
  if (!no.length) return true;
  sum.refused.push(`${r.path}  (${no.map(side => `${bad[side].get(r.path)} ${sideName[side]} own tree ${sideSha[side].slice(0, 9)}`).join('; ')}: never a valid review there)`);
  return false;
});

const writeReviewed = () => { writeFileSync(join(root, REVIEWED), rows.map(r => r.line).join('\n') + '\n'); };
writeReviewed();

// 6: the generated list; unresolvable conflict markers → main's copy plus the PR's own guard lines
const listPath = join(root, LIST);
if (existsSync(listPath) && readFileSync(listPath, 'utf8').split('\n').some(l => MARKER.test(l))) {
  const guard = t => t.includes('# seen by the guard') ? t.slice(t.indexOf('# seen by the guard')).split('\n').slice(1).filter(l => l && !l.startsWith('#')) : [];
  const mainList = show(mainSha, LIST), extra = guard(show(prSha, LIST)).filter(l => !guard(mainList).includes(l));
  writeFileSync(listPath, mainList.replace(/\n?$/, '\n') + extra.map(l => `${l}\n`).join(''));
}

const scan = args => run(process.execPath, [scanner, ...args]);
// 4: stale entries, as the scanner reports them, re-pinned with --digest
const shortSha = mainSha.slice(0, 9);
const note = `[${new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })} re-pin on merge of origin/main ${shortSha}; merged-tree closure]`;
// fix-repin-r4: the R4a auto re-pin's own dated note (same bracket, one more clause), so a reader can grep exactly those
const noteR4 = `${note.slice(0, -1)}; R4a: PR bytes inside main's reviewed closure, no new file/import edge/key name]`;
const first = checkScan(scanner);
const stale = new Set([...first.stderr.matchAll(STALE)].map(m => m[1]));
for (const m of first.stderr.matchAll(/target not found \(([^)]*)\): (\S+)/g)) sum.needsReview.push(`${m[2]}  (targets gone: ${m[1]})`);
// 4 (cont., verify-repin F2, Q-VR-1 gate): a re-pin is mechanical only when the merged closure gains nothing key-related over
// the closures that were reviewed. The sides that reviewed a path = those whose committed file has a valid entry for it
// (checked above); their closures (with their own targets=) and the merged one are compared file by file
// (`scan-node-key-tests.mjs --closure-report`: sha256 and the number of key-API (PAT) / UNFOLLOWED matches). A file whose
// count is higher on the merged tree than on every reviewed side (a new file naming a key API, a new key-API name in a
// file, a new child_process / worker_threads / computed import) → NEEDS REVIEW, not re-pinned, exit 2. Otherwise the
// re-pin lists the closure files that differ from every reviewed side: a new call to an EXISTING key-API file (no new
// name anywhere) is not visible statically, so that list is what a reader checks.
let reports = 0;
const report = (dir, args) => {
  if (!args.length) return {};
  const out = join(tmp, `report-${reports++}.json`);
  const res = run(process.execPath, [scanner, '--closure-report', out, ...args], { cwd: dir, env: dir === root ? process.env : sideEnv(dir) });
  if (res.status !== 0 || !existsSync(out)) die(`--closure-report failed (exit ${res.status}):\n${res.stderr}`);
  return JSON.parse(readFileSync(out, 'utf8'));
};
const spec = (path, targets) => (targets.length ? `${path}=${targets.join(',')}` : path);
const todo = rows.filter(r => r.entry && stale.has(r.path));
const reviewedBy = r => ['main', 'pr'].map(side => [side, (side === 'main' ? M : P).get(r.path)?.entry]).filter(([side, e]) => e && !bad[side].has(r.path));
const rMerged = report(root, todo.filter(r => r.entry.targets.every(t => existsSync(join(root, t)))).map(r => spec(r.path, r.entry.targets)));
const rSide = Object.fromEntries(['main', 'pr'].map(side => [side, report(tree[side], todo.flatMap(r => reviewedBy(r).filter(([s]) => s === side).map(([, e]) => spec(r.path, e.targets))))]));
// verify-repin2 R4: the PR's own closure of each stale test it has no valid entry for (its own CI rejects or never cleared it)
const prOwnSpec = r => spec(r.path, r.entry.targets.filter(t => existsSync(join(tree.pr, t))));
const prOwnArgs = todo.filter(r => existsSync(join(tree.pr, r.path)) && !reviewedBy(r).some(([side]) => side === 'pr')).map(prOwnSpec);
const rPrOwn = report(tree.pr, [...new Set(prOwnArgs)]);
const changedNote = {};
const treeHashes = new Map();
const treeHash = (side, file) => {
  const k = `${side}:${file}`;
  if (!treeHashes.has(k)) { const p = join(tree[side], file); treeHashes.set(k, existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null); }
  return treeHashes.get(k);
};
const mainHash = file => treeHash('main', file);
// Q-VR3-1 (r0ze 2026-12-02 12:04, recommended option): closure files whose merged bytes are in NEITHER committed tree —
// a conflict resolution, an auto-merged union of both sides' hunks, or a working-tree edit — were read by neither
// side's review. They are still re-pinned on the count gate, but listed apart (file → the re-pinned tests that read it)
// so the merger reads exactly those bytes. Exit code unchanged.
const handMerged = new Map();
for (const r of rows) {
  if (!r.entry || !stale.has(r.path)) continue;
  const gone = r.entry.targets.filter(t => !existsSync(join(root, t)));
  if (gone.length) { sum.needsReview.push(`${r.path}  (targets gone: ${gone.join(', ')})`); continue; }
  const by = reviewedBy(r);
  const sides = by.map(([side, e]) => new Map((rSide[side][spec(r.path, e.targets)] ?? []).map(f => [f.file, f])));
  const prOwn = by.some(([side]) => side === 'pr') ? new Set() : new Set((rPrOwn[prOwnSpec(r)] ?? []).map(f => f.file));
  const gainedKey = [], gainedUnf = [], changed = [], unreviewedPr = [], hm = [];
  for (const f of rMerged[spec(r.path, r.entry.targets)] ?? []) {
    // verify-repin2 R4: bytes that differ from main's tree carry the PR's change. When the PR's own version of this test
    // reads the file but the PR has no valid entry for the test, the PR's own CI never cleared that change for it: main's
    // review (of main's bytes) does not vouch for it. (A PR change that only main's side brings into the test — main's
    // new test or new import — is foreign to both reviews, like main's changes under a PR test: count gate + list.)
    if (prOwn.has(f.file) && f.sha256 !== mainHash(f.file)) unreviewedPr.push(f.file);
    const was = sides.map(m => m.get(f.file));
    const refKey = Math.max(0, ...was.map(w => w?.key ?? 0)), refUnf = Math.max(0, ...was.map(w => w?.unfollowed ?? 0));
    if (f.key > refKey) gainedKey.push(`${f.file} (${refKey}→${f.key})`);
    if (f.unfollowed > refUnf) gainedUnf.push(`${f.file} (${refUnf}→${f.unfollowed})`);
    const neither = f.sha256 !== treeHash('main', f.file) && f.sha256 !== treeHash('pr', f.file);
    if (!was.some(w => w?.sha256 === f.sha256)) changed.push(`${f.file}${was.some(Boolean) ? '' : ' (new)'}${neither ? ' (hand-merged)' : ''}`);
    if (neither) hm.push(f.file);
  }
  // fix-repin-r4 (R4a): an R4 case is re-pinned (dated note naming it) ONLY when, on the merged tree, (1) the count gate
  // passed (no key-API name / child process / worker / computed import gained over main's review), (2) every merged
  // closure file is one main's review already listed and every import edge (relative, package or template-literal
  // import()) is one main's reviewed closure already had — the PR changed bytes inside the reviewed file set and wired
  // nothing new —, (3) the entry's targets= are main's reviewed targets=, all exist, and the PR changed none of them, and
  // (4) (verify-pr552) the PR did not edit the test file itself, and for EVERY closure file whose merged bytes differ
  // from main's tree, the closure reachable from it (itself included, through its relative import edges) names no key
  // API, has no child process / worker / computed import, imports no package other than node: builtins, has no
  // template-literal import() and no relative edge the closure walk does not follow: bytes main's review never read
  // cannot even reach key code, so a new CALL into key code already in the closure (invisible to (1)–(2)) cannot be
  // among them; (fix-552) nor may that reach match the R4a deny list (R4A_DENY: eval, Function constructors, spaced
  // import (, require, getBuiltinModule, process.binding …), the ways to call without an import edge. Data flow into
  // key code already in the closure is NOT checked (owner Q-VPR552B-1 (a), header). Anything else stays NEEDS REVIEW.
  let r4a = null;
  const r4Why = [];
  if (unreviewedPr.length && sides.length && !gainedKey.length && !gainedUnf.length) {
    const mainAt = by.findIndex(([side]) => side === 'main');
    const mainFiles = mainAt >= 0 ? sides[mainAt] : null;
    if (!mainFiles) r4Why.push("main has no valid review of it");
    else {
      const mainEdges = new Set([...mainFiles.values()].flatMap(f => (f.imports ?? []).map(i => `${f.file} -> ${i}`)));
      const mergedFiles = rMerged[spec(r.path, r.entry.targets)] ?? [];
      const mergedBy = new Map(mergedFiles.map(f => [f.file, f]));
      const newFiles = mergedFiles.filter(f => !mainFiles.has(f.file)).map(f => f.file);
      const newEdges = mergedFiles.flatMap(f => (f.imports ?? []).map(i => `${f.file} -> ${i}`)).filter(e => !mainEdges.has(e));
      if (mergedFiles.some(f => !Array.isArray(f.imports)) || [...mainFiles.values()].some(f => !Array.isArray(f.imports))) r4Why.push('the scanner reported no import edges (old scan-node-key-tests.mjs)');
      if (mergedFiles.some(f => !Array.isArray(f.deny))) r4Why.push('the scanner reported no R4a deny-list matches (old scan-node-key-tests.mjs)');
      if (newFiles.length) r4Why.push(`files main's review did not list: ${newFiles.join(', ')}`);
      if (newEdges.length) r4Why.push(`import edges main's review did not have: ${newEdges.join(', ')}`);
      const mainTargets = by[mainAt][1].targets;
      if (mainTargets.join(',') !== r.entry.targets.join(',')) r4Why.push(`targets= ${r.entry.targets.join(',') || '(none)'} differ from main's reviewed ${mainTargets.join(',') || '(none)'}`);
      const prChanged = mergedFiles.filter(f => f.sha256 !== mainHash(f.file)).map(f => f.file);
      if (prChanged.includes(r.path)) r4Why.push('the PR edited the test file itself');
      const tChanged = r.entry.targets.filter(t => prChanged.includes(t));
      if (tChanged.length) r4Why.push(`the PR changed targets= file(s) ${tChanged.join(', ')}`);
      for (const c of prChanged) {
        const hits = new Set(), seen = new Set(), todo2 = [c];
        while (todo2.length) {
          const x = todo2.pop();
          if (seen.has(x)) continue;
          seen.add(x);
          const f = mergedBy.get(x);
          if (!f) { hits.add(`${x} (not followed by the closure walk)`); continue; }
          if (f.key) hits.add(`${x} (key-API names ${f.key})`);
          if (f.unfollowed) hits.add(`${x} (child process / worker / computed import ${f.unfollowed})`);
          if (f.deny?.length) hits.add(`${x} (R4a deny list: ${f.deny.join(', ')})`);
          for (const i of f.imports ?? []) {
            if (i.startsWith('template:')) hits.add(`${x} (template-literal import())`);
            else if (i.startsWith('module:')) { if (!i.startsWith('module:node:')) hits.add(`${x} (package ${i.slice(7)})`); }
            else todo2.push(i);
          }
        }
        if (hits.size) r4Why.push(`the PR changed ${c}, whose own closure reaches ${[...hits].join(', ')}`);
      }
      if (!r4Why.length) { r4a = [...unreviewedPr]; unreviewedPr.length = 0; }
    }
  }
  if (!sides.length || gainedKey.length || gainedUnf.length || unreviewedPr.length) {
    const what = [gainedKey.length && `key-API names gained in ${gainedKey.join(', ')}`, gainedUnf.length && `child process / worker / computed import gained in ${gainedUnf.join(', ')}`,
      unreviewedPr.length && `the PR changed ${unreviewedPr.join(', ')}, which its own version of this test reads, but has no valid entry for it${r4Why.length ? ` (no R4 auto re-pin: ${r4Why.join('; ')})` : ''}`,
      !sides.length && 'no side has a valid review of it'].filter(Boolean);
    sum.needsReview.push(`${r.path}  (closure on the merged tree: ${what.join('; ')}; review the call path again and pin it by hand)`);
    continue;
  }
  changedNote[r.path] = changed;
  const d = scan(['--digest', r.path, ...r.entry.targets]);
  const m = /^closure=([0-9a-f]{64})/.exec(d.stdout);
  if (d.status !== 0 || !m) { sum.needsReview.push(`${r.path}  (--digest failed: ${d.stderr.trim()})`); continue; }
  const own = r4a ? noteR4 : note;
  const rest = r.entry.reason.startsWith(note) ? r.entry.reason.slice(note.length + 1) : r.entry.reason.startsWith(noteR4) ? r.entry.reason.slice(noteR4.length + 1) : r.entry.reason;
  r.entry = { ...r.entry, closure: m[1], reason: `${own} ${rest}` };
  r.line = fmt(r.entry);
  for (const f of hm) handMerged.set(f, [...(handMerged.get(f) ?? []), r.path]);
  sum.repinned.push(`${r.path}${changedNote[r.path].length ? `  (closure files changed since its review: ${changedNote[r.path].join(', ')})` : ''}`);
  if (r4a) sum.r4a.push(`${r.path}  (PR-changed, inside main's reviewed closure: ${r4a.join(', ')})`);
}
writeReviewed();
// 6 (cont.) + 7: rewrite the generated list, then the check
scan([]);
const check = checkScan(scanner);

const show2 = (title, xs) => xs.length && console.log(`${title} (${xs.length}):\n${xs.map(x => `  ${x}`).join('\n')}`);
console.log(`repin-node-key-reviewed: main ${shortSha}, PR ${prSha.slice(0, 9)}, base ${baseRef ? baseRef.slice(0, 9) : 'none'}`);
show2('added (the PR\'s own new entries)', sum.added);
show2('taken from the PR (only the PR changed them)', sum.fromPr);
show2('both changed (main\'s line + the PR\'s reason notes)', sum.prefixed);
show2('removed (the PR removed them)', sum.removedByPr);
show2('re-pinned (stale on the merged tree)', sum.repinned);
show2('of which R4a auto re-pins (the PR changed closure bytes main reviewed; same files, same import edges, same targets=, no key name gained, test unedited, reach of PR-changed files key-free and deny-list-free — read these diffs: data flow into key code is not checked)', sum.r4a);
show2('HAND-MERGED closure files (merged bytes in neither main\'s nor the PR\'s tree: conflict resolution / auto-merged union / working-tree edit; reviewed by NEITHER side — the merger reads these before committing)',
  [...handMerged].map(([f, ts]) => `${f}  (re-pinned through it: ${ts.length} — ${ts.join(', ')})`));
show2('dropped (test file gone)', sum.dropped);
show2('warnings', sum.warnings);
show2('NEEDS REVIEW (not re-pinned)', sum.needsReview);
show2('REFUSED (never reviewed; a call-path review must write the line by hand)', sum.refused);
console.log(`totals: added ${sum.added.length}, re-pinned ${sum.repinned.length}, dropped ${sum.dropped.length}, refused ${sum.refused.length}, needs review ${sum.needsReview.length}, hand-merged files ${handMerged.size}`);
if (check.status !== 0) console.error(`scan-node-key-tests.mjs --check exited ${check.status}:\n${check.stderr.trim()}`);
else console.log(`scan-node-key-tests.mjs --check: 0 (${check.stdout.trim()})`);
// refusals and NEEDS REVIEW win (exit 2: a person must look); otherwise a failing final check is propagated
if (sum.refused.length || sum.needsReview.length) process.exit(2);
if (check.status !== 0) process.exit(check.status || 1);
