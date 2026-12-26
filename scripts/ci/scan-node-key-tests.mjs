// Writes scripts/ci/node-key-tests.txt: the Node test files that generate,
// derive or sign with a key, by a static scan that follows relative imports
// into the package's own test helpers (not into src/: what a test reaches in
// src is caught at run time by no-keys-guard.mjs, and such files are added
// below `# seen by the guard` by hand). Read-only except the list (and --closure-report's out.json).
//   node scripts/ci/scan-node-key-tests.mjs [--check]   (--check: fail if the list is not current)
//     (exit 5: node-key-reviewed.txt has problem lines; the report on stderr ends `total: <lines> (<stale> stale review)`)
//   node scripts/ci/scan-node-key-tests.mjs --digest <test> [targets...]
//     (prints `closure=<sha256>[  targets=a,b]` for the test's line in node-key-reviewed.txt; writes nothing)
//   node scripts/ci/scan-node-key-tests.mjs --covers <repo-relative file>...
//     (exit 4 naming every file the scan does not examine: node-keyfree.sh runs only examined files)
//   node scripts/ci/scan-node-key-tests.mjs --closure-report <out.json> <test[=t1,t2]>...  (JSON: per closure file sha256,
//     key-API / unfollowed match counts and import edges, written to out.json; used by repin-node-key-reviewed.mjs)
//   WS04_SCAN_ROOT=<dir>: scan another tree (the scan's own fixture test); the list is then neither read nor written there
//     unless --check or the default mode is given.
//
// Two kinds of package are scanned (2026-11-08, ④: the list once missed workstream 06's roles.test.mjs, which calls
// generateKey(), because only the two SETS packages were scanned):
//   - SETS: as before, unchanged.
//   - every other git-tracked `*.test.mjs` (workstreams/*, the other permutation-* packages): helpers are the files a
//     test imports relatively from inside its own test directory (the nearest ancestor named test or tests, else its
//     own directory), never src/.
import { readFileSync, writeFileSync, writeSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.WS04_SCAN_ROOT ? resolve(process.env.WS04_SCAN_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const PAT = /Keypair\.generate|Keypair\.fromSeed|Keypair\.fromSecretKey|generateKeyPair|generateKey\(|createPrivateKey|subtle\.(sign|generateKey|importKey)|signTransaction|signMessage|\.sign\(|partialSign|ed25519\.|secp256k1\.|nacl|keygen|secretKey|privateKey/;
const SETS = [
  ['permutation-gateway', ['test', 'screens'], f => /\.test\.mjs$/.test(f) || f === 'screens/logic.screen.mjs', ['test']],
  ['permutation-state-solana-receipt-spike', ['client', 'server'], f => /\.test\.mjs$/.test(f), ['client', 'server']],
];
// `import … from './x'`, `export … from './x'`, `import('./x')` and the bare `import './x'` (side effects only).
const imports = src => [...src.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)|(?:^|[;\s])import\s*['"](\.[^'"]+)['"]/gm)].map(m => m[1] ?? m[2] ?? m[3]);

function keyed(file, helperDirs, pkg, seen = new Set()) {
  if (seen.has(file)) return null;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  if (PAT.test(src)) return file;
  for (const spec of imports(src)) {
    const t = resolve(dirname(file), spec);
    if (!existsSync(t)) continue;
    const rel = relative(pkg, t);
    if (!helperDirs.some(d => rel.startsWith(d + '/'))) continue;
    const hit = keyed(t, helperDirs, pkg, seen);
    if (hit) return hit;
  }
  return null;
}

/** The directory a generic test's helpers must lie in: its nearest ancestor named test/tests, else its own directory. */
function testRoot(rel) {
  const parts = rel.split('/').slice(0, -1);
  for (let i = 0; i < parts.length; i++) if (parts[i] === 'test' || parts[i] === 'tests') return parts.slice(0, i + 1).join('/');
  return parts.join('/');
}
function keyedIn(file, base, seen = new Set()) {
  if (seen.has(file)) return null;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  if (PAT.test(src)) return file;
  for (const spec of imports(src)) {
    const t = resolve(dirname(file), spec);
    if (!existsSync(t)) continue;
    const rel = relative(base, t);
    if (rel.startsWith('..') || rel.split(sep).includes('src') || rel.split(sep).includes('node_modules')) continue;
    const hit = keyedIn(t, base, seen);
    if (hit) return hit;
  }
  return null;
}
const inSets = rel => SETS.some(([dir]) => rel.startsWith(dir + '/'));
const tracked = () => {
  // maxBuffer: Node's 1 MiB default overflows silently into the walk below (ENOBUFS); only "not a git checkout" (the
  // side trees repin-node-key-reviewed.mjs extracts, GIT_DIR pointed nowhere) falls back to the walk
  try { return execFileSync('git', ['ls-files', '-z', '--', '*.test.mjs'], { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'pipe'] }).split('\0').filter(Boolean); }
  catch (e) { if (e.code === 'ENOBUFS' || e.signal) throw e; return walk(root, ''); }
};
function walk(dir, pre) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const rel = pre ? `${pre}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(join(dir, e.name), rel));
    else if (/\.test\.mjs$/.test(e.name)) out.push(rel);
  }
  return out;
}

const old = existsSync(join(root, 'scripts/ci/node-key-tests.txt')) ? readFileSync(join(root, 'scripts/ci/node-key-tests.txt'), 'utf8') : '';
const seenByGuard = old.includes('# seen by the guard') ? old.slice(old.indexOf('# seen by the guard')).split('\n').slice(1).filter(l => l && !l.startsWith('#')) : [];
const out = [];
const examined = new Set();
for (const [dir, roots, isTest, helperDirs] of SETS) {
  const pkg = join(root, dir);
  for (const r of roots) {
    const d = join(pkg, r);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).sort()) {
      const rel = `${r}/${f}`;
      if (!isTest(rel)) continue;
      examined.add(`${dir}/${rel}`);
      const hit = keyed(join(pkg, rel), helperDirs, pkg);
      if (hit) out.push(`${dir}/${rel}`);
    }
  }
}
for (const rel of tracked().filter(f => !inSets(f)).sort()) {
  examined.add(rel);
  if (keyedIn(join(root, rel), join(root, testRoot(rel)))) out.push(rel);
}
// Through src/ (2026-11-08, ④): every relative import, src/ and other packages included (not node_modules). A test
// whose import closure reaches a file that names a key API is a CONSERVATIVE exclusion: the closure names one, a call is
// not proven (definitions and mentions count too). A test shown by a static call-path review not to call it stays
// runnable only when named in scripts/ci/node-key-reviewed.txt with its closure digest and its reason
// (`<path>  closure=<sha256>  [targets=a,b]  # <why>`; a line without closure= is refused below); a direct or helper
// hit above can never be reviewed away.
// Code a test runs that the literal-import walk cannot follow: a child process (node:child_process), a worker
// (node:worker_threads), or an import() whose argument is not a string literal (⑯'s finding, 2026-11-08). A test whose
// closure does any of these is UNFOLLOWED: a conservative exclusion until a review names it with its reason.
// A new Function body can also execute source read outside the import closure; its review must pin that source in targets=.
const UNFOLLOWED = /\bnew\s+Function\s*\(|['"](?:node:)?(?:child_process|worker_threads)['"]|\bimport\(\s*(?!['"`]\.?[^'"`]*['"`]\s*\))[^)\s]/;
function closureUnfollowed(file, seen = new Set()) {
  if (seen.has(file)) return null;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  if (UNFOLLOWED.test(src)) return file;
  for (const spec of imports(src)) {
    const t = resolve(dirname(file), spec);
    if (!existsSync(t) || t.split(sep).includes('node_modules')) continue;
    const hit = closureUnfollowed(t, seen);
    if (hit) return hit;
  }
  return null;
}
function closureHit(file, seen = new Set()) {
  if (seen.has(file)) return null;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  if (PAT.test(src)) return file;
  for (const spec of imports(src)) {
    const t = resolve(dirname(file), spec);
    if (!existsSync(t) || t.split(sep).includes('node_modules')) continue;
    const hit = closureHit(t, seen);
    if (hit) return hit;
  }
  return null;
}
// A review is pinned to what it read (⑯'s finding, 2026-11-08: a path and a reason alone go stale when a dependency
// changes): `closure=` is sha256 over the sorted "path<TAB>sha256(bytes)" of every file in the literal-import closure of
// the test and of each `targets=` file (what the review read behind a computed import or a spawn). Any change there,
// a comment included, fails the scan (exit 5) until the file is reviewed again and the new digest written.
function closureFiles(file, seen = new Set()) {
  if (seen.has(file) || !existsSync(file)) return seen;
  seen.add(file);
  for (const spec of imports(readFileSync(file, 'utf8'))) {
    const t = resolve(dirname(file), spec);
    if (t.split(sep).includes('node_modules')) continue;
    closureFiles(t, seen);
  }
  return seen;
}
export function reviewDigest(rel, targets = []) {
  const all = new Set();
  for (const f of [rel, ...targets]) closureFiles(join(root, f), all);
  const rows = [...all].map(f => `${relative(root, f)}\t${createHash('sha256').update(readFileSync(f)).digest('hex')}`).sort();
  return createHash('sha256').update(rows.join('\n')).digest('hex');
}
if (process.argv.includes('--digest')) {
  const [rel, ...targets] = process.argv.slice(process.argv.indexOf('--digest') + 1);
  console.log(`closure=${reviewDigest(rel, targets)}${targets.length ? `  targets=${targets.join(',')}` : ''}`);
  process.exit(0);
}
// --closure-report <out.json> <rel[=t1,t2]>...: for each test (and its targets=) the files closure= hashes, as JSON
// {"<arg>": [{file, sha256, key, unfollowed, imports, deny}]} written to out.json (a file: stdout to a pipe is asynchronous on
// macOS and would be cut at process.exit); key / unfollowed = how many PAT / UNFOLLOWED matches the file has; imports =
// every literal import / export-from / import() / require() specifier the file names, sorted: a relative one resolved to
// a root-relative path (whether or not it exists or is followed), a backtick import(`…`) as `template:<text>` (neither
// followed nor counted UNFOLLOWED by this scan, verify-pr552 C4), any other as `module:<specifier>` (fix-repin-r4: the
// R4 auto re-pin needs "no new import edge", bare packages included, which the closure walk itself never follows);
// deny = the names of the R4A_DENY patterns the file matches (fix-552).
// Writes nothing else (repin-node-key-reviewed.mjs compares it across the merged tree and each reviewed side).
// fix-552 (owner Q-VPR552B-1 (a), verify-pr552b class A): the R4a DENY LIST. Used ONLY by the R4 auto re-pin
// (repin-node-key-reviewed.mjs), never by --check: a file reachable from a PR-changed file must match none of these, or
// the R4 case stays NEEDS REVIEW. Each names a way to run code, load a module or start a process that the literal-import
// walk, PAT and UNFOLLOWED do not see (verify-pr552b N3 N4 N4b N5 N6 N6b N14 N14b N14c N15 N20). Matched on the raw
// source, comments and strings included (a false hit only costs a hand review). NOT covered, by owner decision (class B,
// residual risk): data / callback / globalThis / process.env / prototype / JSON flow from PR bytes into key code the
// closure already has, and computed lookups on globalThis (e.g. globalThis.crypto.subtle['generate' + 'Key']).
export const R4A_DENY = [
  // Q-VPR552C-1 (a), fix-552d: match the NAMES, not the call shapes, so aliases (const F = Function), destructuring
  // ({ constructor: C }, { binding: b } = process), ?.( / .call( / tagged templates and Reflect.get do not slip through
  // (verify-pr552c X1-X7, X9-X17, X19). Accepted residual risk (regex cannot close it): X8 a computed member name on any
  // function (fn['constr' + 'uctor']), X18 node:fs rewriting a reviewed file before its lazy import.
  ['eval', /\beval\b/],
  ['Function constructor', /(?<![\w$])(?:Function|AsyncFunction|GeneratorFunction)(?![\w$-])/],
  ['.constructor', /\bconstructor\b(?!\s*\([^)]*\)\s*\{)/],
  ['import with space / comment before (', /\bimport(?:\s*\/[*\/]|\s+\()/],
  ['require / createRequire', /\brequire\s*\(|\bcreateRequire\b/],
  ['getBuiltinModule', /\bgetBuiltinModule\b/],
  ['process binding / dlopen / execve', /\b_?linkedBinding\b|\bbinding\b|\bdlopen\b|\bexecve\b/],
  ['computed member of process', /\bprocess\b(?!\s*\.\s*(?:env|argv|platform|exit|cwd|stdout|stderr|stdin|hrtime|nextTick|versions?|pid|on|off|once|memoryUsage|uptime|exitCode|execPath|arch|emitWarning)\b)/],
  ['Reflect', /\bReflect\b/],
  ['code-running / process-starting builtin', /['"\x60]node:(?:crypto|vm|module|inspector|wasi|repl|v8|cluster|child_process|worker_threads|process|test)['"\x60]/],
];
if (process.argv.includes('--closure-report')) {
  const count = (re, src) => [...src.matchAll(new RegExp(re.source, 'g'))].length;
  const SPECS = /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|(?:^|[;\s])import\s*['"]([^'"]+)['"]|\brequire\(\s*['"]([^'"]+)['"]\s*\)|\bimport\(\s*`([^`]*)`/gm;
  const edges = (f, src) => [...new Set([...src.matchAll(SPECS)].map(m => (m[5] !== undefined ? `template:${m[5]}` : m[1] ?? m[2] ?? m[3] ?? m[4]))
    .map(s => (s.startsWith('template:') ? s : s.startsWith('.') ? relative(root, resolve(dirname(f), s)) : `module:${s}`)))].sort();
  const report = {};
  const [out, ...args] = process.argv.slice(process.argv.indexOf('--closure-report') + 1);
  // (nits-1216, D-verify-pr753-750-7) the FIRST argument is the output: a test path given first was overwritten with {}
  if (!/\.json$/.test(out ?? '')) fail(2, `--closure-report <out.json> <test>...: the first argument is the output file and must end in .json (got ${JSON.stringify(out ?? null)}); nothing was written`);
  for (const arg of args) {
    const [rel, ts] = arg.split('=');
    const all = new Set();
    for (const f of [rel, ...(ts ? ts.split(',') : [])]) closureFiles(join(root, f), all);
    report[arg] = [...all].map(f => {
      const buf = readFileSync(f), src = buf.toString('utf8');
      return { file: relative(root, f), sha256: createHash('sha256').update(buf).digest('hex'), key: count(PAT, src), unfollowed: count(UNFOLLOWED, src), imports: edges(f, src),
        deny: R4A_DENY.filter(([, re]) => re.test(src)).map(([name]) => name) };
    }).sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  }
  writeFileSync(out, JSON.stringify(report));
  process.exit(0);
}
// A report that ends the run is written to fd 2 synchronously, to the last byte, BEFORE process.exit: console.error to a
// pipe is asynchronous on macOS and process.exit cut it at the pipe's 64 KiB (D-repin-557-1: 396 stale lines read as 346
// by repin-node-key-reviewed.mjs). EAGAIN (a full non-blocking pipe) waits for the reader; any other error throws.
function fail(code, text) {
  const buf = Buffer.from(text.endsWith('\n') ? text : `${text}\n`);
  for (let off = 0; off < buf.length;) {
    try { off += writeSync(2, buf, off, buf.length - off); }
    catch (e) { if (e.code !== 'EAGAIN') throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2); }
  }
  process.exit(code);
}
const reviewedPath = join(root, 'scripts/ci/node-key-reviewed.txt');
const reviewed = new Map();
const reviewBad = [];
if (existsSync(reviewedPath)) {
  for (const l of readFileSync(reviewedPath, 'utf8').split('\n')) {
    if (!l.trim() || l.startsWith('#')) continue;
    const m = /^(\S+)\s+closure=([0-9a-f]{64})(?:\s+targets=(\S+))?\s+#\s*(\S.*)$/.exec(l);
    if (!m) { reviewBad.push(`needs '<path>  closure=<sha256>  [targets=a,b]  # why': ${l}`); continue; }
    const targets = m[3] ? m[3].split(',') : [];
    const missingT = targets.filter(t => !existsSync(join(root, t)));
    if (missingT.length) { reviewBad.push(`target not found (${missingT.join(', ')}): ${m[1]}`); continue; }
    const now = existsSync(join(root, m[1])) ? reviewDigest(m[1], targets) : null;
    if (now !== m[2]) { reviewBad.push(`stale review (what it read changed; review again): ${m[1]}  closure=${now}`); continue; }
    reviewed.set(m[1], m[4]);
  }
}
const viaSrc = [], unfollowed = [];
for (const f of [...examined].sort()) {
  if (out.includes(f)) { if (reviewed.has(f)) reviewBad.push(`a direct or helper hit cannot be reviewed away: ${f}`); continue; }
  const hit = closureHit(join(root, f));
  const loose = hit ? null : closureUnfollowed(join(root, f));
  if (!hit && !loose) { if (reviewed.has(f)) reviewBad.push(`reviewed but its closure names no key API and follows every import (remove it): ${f}`); continue; }
  if (reviewed.has(f)) continue;
  (hit ? viaSrc : unfollowed).push(f);
}
for (const f of reviewed.keys()) if (!examined.has(f)) reviewBad.push(`reviewed but not examined: ${f}`);
// The last line is the report's own count (`total: <lines> (<stale> stale review)`): a reader that parsed fewer lines than
// it says was cut short and must not trust the list (repin-node-key-reviewed.mjs fails closed on a difference).
if (reviewBad.length) fail(5, `scripts/ci/node-key-reviewed.txt:\n${reviewBad.map(x => `  ${x}`).join('\n')}\ntotal: ${reviewBad.length} (${reviewBad.filter(x => x.startsWith('stale review (')).length} stale review)`);
if (process.argv.includes('--covers')) {
  const asked = process.argv.slice(process.argv.indexOf('--covers') + 1);
  const missing = asked.filter(f => !examined.has(f));
  if (missing.length) fail(4, `not examined by scripts/ci/scan-node-key-tests.mjs (not run):\n${missing.map(f => `  ${f}`).join('\n')}`);
  process.exit(0);
}
const guardOnly = seenByGuard.filter(l => !out.includes(l) && !viaSrc.includes(l) && !unfollowed.includes(l));
const body = [
  '# Node test files that generate, derive or sign with a key: never run by the key-free CI jobs,',
  '# only by the manual key-tests job. Written by scripts/ci/scan-node-key-tests.mjs (the file itself',
  '# or a test helper it imports names a key API).',
  ...out,
  '# by the scan through src/ (conservative: its import closure reaches a file that names a key API; a call is not',
  '# proven. A file a static call-path review clears goes in scripts/ci/node-key-reviewed.txt, with its reason)',
  ...viaSrc,
  '# unfollowed (conservative: its closure starts a child process or a worker, or imports a computed path, which the',
  '# scan cannot follow; listed until a review names it in scripts/ci/node-key-reviewed.txt with its reason)',
  ...unfollowed,
  '# seen by the guard (they reach a key API in src/ at run time; added by hand)',
  ...guardOnly,
].join('\n') + '\n';
if (process.argv.includes('--check')) {
  if (body !== old) fail(3, 'scripts/ci/node-key-tests.txt is not current: run node scripts/ci/scan-node-key-tests.mjs');
} else writeFileSync(join(root, 'scripts/ci/node-key-tests.txt'), body);
console.log(`${out.length} by the scan, ${viaSrc.length} through src/ (conservative), ${unfollowed.length} unfollowed (conservative), ${reviewed.size} reviewed and runnable, ${guardOnly.length} seen by the guard`);
