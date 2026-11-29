// Living map (workstream 07): a module loader hook that serves a module of permutation-server/web AS IT IS AT A GIT
// REVISION, in memory (git show: a read; no file is changed) — for a URL that says so, and for no other:
//   …/permutation-server/web/frontier/map/village.mjs?rev=<a commit's hexadecimal name, 7 to 40 digits>
// What that module imports is the tree's own: a relative import does not carry the query on. So a module of the
// main line can be put beside the same module as it stands here, each with the same neighbours, and the two asked
// the same things (web-frontier-living-off.test.mjs: with the living map off, the board's own painters draw what
// the main line's draw).
// Registered by whoever needs it: `register('…/rev-load.mjs', import.meta.url)` (node:module). Nothing here is part
// of the page. (feed-mutants-load.mjs has a `?rev=` of its own, for hud/feed.mjs alone; this one is general.)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export async function load(url, context, nextLoad) {
  let u;
  try { u = new URL(url); } catch { return nextLoad(url, context); }
  const rev = u.protocol === 'file:' ? u.searchParams.get('rev') : null;
  if (!rev || !/^[0-9a-f]{7,40}$/.test(rev)) return nextLoad(url, context);
  u.search = '';
  const rel = path.relative(ROOT, fileURLToPath(u)).split(path.sep).join('/');
  if (!rel.startsWith('permutation-server/web/')) return nextLoad(url, context);
  return { format: 'module', shortCircuit: true, source: execFileSync('git', ['show', `${rev}:${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }) };
}
