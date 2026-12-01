// Living map (workstream 07): what the tools of this folder share. Each of them lays a module of the page AS IT
// STANDS in this tree beside the SAME module as it is at a main-line commit (served in memory by ../rev-load.mjs —
// each with the tree's own neighbours), asks the same of both and compares every call made on a canvas that keeps
// its calls. They are the part of "with the seams off, the board's painters draw what the main line's drew" that
// web-frontier-living-off.test.mjs only READ (its THE SAME TEXT): the tile painter, the keeps' book, the map's own
// marks of the board's records and the map's kept canvases, RUN.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/same/<tool>.mjs [<commit>]
// from the tree's root. `<commit>`: the main-line commit to compare with; without it, the one this branch last merged
// (`git merge-base HEAD origin/main`). A tool says in one line what it asked and how much was compared, and ends
// with a failed assertion (exit 1) at the first thing that is not the same. Like the comparisons of the test, these
// are tools of the merge and have their day: where there is no main-line commit this tree differs from, they say so
// and end with 2. Nothing here is part of the page; git is only read (merge-base, rev-parse, show).
// (First written by the independent check of unit 2, 2026-12-01, in its own scratch folder; kept here so that the
// comparison can be run again.)
import { execFileSync } from 'node:child_process';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const WEB = path.join(ROOT, 'permutation-server/web'), FRONTIER = path.join(WEB, 'frontier');
const git = (...args) => { try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const asked = process.argv[2] ?? '';
/** The main-line commit the tree is compared with. */
export const BASE = /^[0-9a-f]{7,40}$/.test(asked) ? git('rev-parse', asked) : git('merge-base', 'HEAD', 'origin/main');
if (!/^[0-9a-f]{40}$/.test(BASE) || BASE === git('rev-parse', 'HEAD')) {
  console.error('no main-line commit to compare with: give one (7 to 40 hexadecimal digits), or have `git merge-base HEAD origin/main` name a commit that is not this one');
  process.exit(2);
}
register('../rev-load.mjs', import.meta.url);
/** A module of the page as it stands in this tree, and the same module as it is at the commit (each with the tree's own neighbours). */
export const here = rel => import(pathToFileURL(path.join(FRONTIER, rel)).href);
export const there = rel => import(`${pathToFileURL(path.join(FRONTIER, rel)).href}?rev=${BASE}`);
/** A module of the page that is asked of the tree alone (a neighbour of both). */
export const page = rel => import(pathToFileURL(path.join(WEB, rel)).href);
/** A sum over a text (FNV-1a, 32 bits): to name a kept picture by what was drawn on it — nothing is kept safe by it. */
export const sumOf = text => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
/** The clock stands for both: what a painter reads of the time is the same in the two. */
export function stillClock(ms = 5000) {
  Object.defineProperty(globalThis, 'performance', { value: { now: () => ms }, configurable: true, writable: true });
  Date.now = () => 1_700_000_000_000;
}
