// What a checkout of the game IS, without loading it: which files decide a match, a digest over them, and whether they are the
// commit's own. Two checkouts with one engine digest play the very same matches (every match is a pure function of engine, style,
// seed and seat). Files are only read; git is asked by the caller (tree.mjs hands it in).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** This repository (the default tree). */
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** The modules a playtest imports from a tree. */
export const MODULES = Object.freeze({
  GP: 'permutation-gateway/demo/goal-playtest.mjs',
  pactworld: 'permutation-gateway/screens/pactworld.mjs',
  mapchanges: 'permutation-gateway/screens/demomapchanges-world.mjs',
  PE: 'permutation-gateway/screens/demopersona.mjs',
  WAR: 'permutation-gateway/screens/demowar.mjs',
  RULES: 'permutation-gateway/screens/rules.mjs',
  NEXT: 'permutation-gateway/demo/src/nextbtn.mjs',
});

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
const libDigest = files => { const h = createHash('sha256'); for (const f of files) h.update(f).update('\0').update(readFileSync(join(REPO, 'scripts/playtest/lib', f))).update('\n'); return h.digest('hex'); };
const SHAPES = ['styles.mjs', 'watch.mjs', 'record.mjs', 'play.mjs'];
/** SHA-256 over the harness's own code that shapes a style's record (styles, watch, record): a change of it is not a change of the game. */
export const harnessDigest = () => libDigest(SHAPES);
/** … and over what shapes the record of an opening or an honest explorer: a change of a plan leaves the styles' records comparable. */
export const plansDigest = () => libDigest([...SHAPES, 'openings.mjs']);

/**
 * `{dir, commit, dirty, engine, harness, plans}` (`dirty`: an engine file differs from the commit; null: nobody can say).
 * `git(dir, args)` → what git prints, or null where it cannot answer.
 */
export function describe(dir, git) {
  const at = resolve(dir);
  if (!existsSync(join(at, MODULES.GP))) throw new Error(`not a checkout of the game (no ${MODULES.GP}): ${at}`);
  const changed = git(at, ['status', '--porcelain', '--', ...engineFiles(at)]);
  return { dir: at, commit: git(at, ['rev-parse', 'HEAD']), dirty: changed === null ? null : changed !== '', engine: engineDigest(at), harness: harnessDigest(), plans: plansDigest() };
}
