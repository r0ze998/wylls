// One checkout of the game, opened for a playtest: its engine modules are imported from THAT checkout, so one harness
// measures any commit (`--tree <dir>`), and a digest of the code that decides a match says when two checkouts play the
// very same game (every match is a pure function of engine, style, seed and seat).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** This repository (the default tree). */
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** The modules a playtest imports from a tree. */
const MODULES = Object.freeze({
  GP: 'permutation-gateway/demo/goal-playtest.mjs',
  pactworld: 'permutation-gateway/screens/pactworld.mjs',
  mapchanges: 'permutation-gateway/screens/demomapchanges-world.mjs',
  PE: 'permutation-gateway/screens/demopersona.mjs',
  WAR: 'permutation-gateway/screens/demowar.mjs',
  RULES: 'permutation-gateway/screens/rules.mjs',
  NEXT: 'permutation-gateway/demo/src/nextbtn.mjs',
});

const git = (dir, args) => { try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const SPEC = /(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)|(?:^|[;\s])import\s*['"](\.[^'"]+)['"]/gm;
// (data a module opens beside itself: `new URL('./presets.json', import.meta.url)` — the kernel, the presets, the vectors)
const DATA = /new URL\(\s*['"](\.[^'"]+)['"]\s*,\s*import\.meta\.url/g;

/** Every file the tree's match engine reads — by a literal relative import, or opened beside a module — from the modules above. */
export function engineFiles(dir) {
  const seen = new Set(), todo = Object.values(MODULES).map(m => join(dir, m));
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f) || !existsSync(f) || !statSync(f).isFile()) continue;
    seen.add(f);
    if (!/\.m?js$/.test(f)) continue;
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(SPEC)) todo.push(resolve(dirname(f), m[1] ?? m[2] ?? m[3]));
    for (const m of text.matchAll(DATA)) todo.push(resolve(dirname(f), m[1]));
  }
  return [...seen].map(f => relative(dir, f)).sort();
}
/** SHA-256 over the engine's files (path and bytes): equal digests play equal matches. */
export function engineDigest(dir) {
  const h = createHash('sha256');
  for (const f of engineFiles(dir)) h.update(f).update('\0').update(createHash('sha256').update(readFileSync(join(dir, f))).digest()).update('\n');
  return h.digest('hex');
}
/** SHA-256 over the harness's own code that shapes a record (styles, watch, record): a change of it is not a change of the game. */
export function harnessDigest() {
  const h = createHash('sha256');
  for (const f of ['styles.mjs', 'watch.mjs', 'record.mjs', 'play.mjs']) h.update(f).update('\0').update(readFileSync(join(REPO, 'scripts/playtest/lib', f))).update('\n');
  return h.digest('hex');
}

/** SHA-256 over a built page (every file's path and bytes): the engine's digest does not see a change of the page itself. */
export function pageDigest(dir) {
  const h = createHash('sha256'), all = at => readdirSync(at, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? all(join(at, e.name)) : [join(at, e.name)]));
  for (const f of all(resolve(dir)).sort()) h.update(relative(resolve(dir), f)).update('\0').update(createHash('sha256').update(readFileSync(f)).digest()).update('\n');
  return h.digest('hex');
}

/** What a tree is, without loading it: `{dir, commit, dirty, engine, harness}` (`dirty`: an engine file differs from the commit). */
export function describeTree(dir) {
  const at = resolve(dir);
  if (!existsSync(join(at, MODULES.GP))) throw new Error(`not a checkout of the game (no ${MODULES.GP}): ${at}`);
  const changed = git(at, ['status', '--porcelain', '--', ...engineFiles(at)]);
  return { dir: at, commit: git(at, ['rev-parse', 'HEAD']), dirty: changed === null ? null : changed !== '', engine: engineDigest(at), harness: harnessDigest() };
}

/** The tree's engine, loaded. */
export async function openTree(dir) {
  const at = resolve(dir), out = { dir: at };
  for (const [k, m] of Object.entries(MODULES)) out[k] = await import(pathToFileURL(join(at, m)).href);
  return out;
}
