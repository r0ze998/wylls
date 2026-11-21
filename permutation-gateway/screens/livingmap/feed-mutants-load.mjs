// Living map (workstream 07): a module loader hook that serves ANOTHER TEXT for web/frontier/hud/feed.mjs, in memory
// (no file is changed) — so that the notice tests can be run against a rewrite of it, or against an earlier revision.
// Registered by feed-mutants-hook.mjs; used by feed-mutants.mjs. Nothing here is part of the page.
//
//   FEED_MUTANT_FIND / FEED_MUTANT_PUT   the exact text to replace (it must occur exactly once) and its replacement,
//                                        each a JSON string
//   FEED_MUTANT_REV                      a git revision: the file as it was there is served instead (git show: a read)
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REL = 'permutation-server/web/frontier/hud/feed.mjs';

export async function load(url, context, nextLoad) {
  const { FEED_MUTANT_FIND: find0, FEED_MUTANT_PUT: put0, FEED_MUTANT_REV: rev } = process.env;
  if (!url.endsWith('/web/frontier/hud/feed.mjs') || !(find0 || rev)) return nextLoad(url, context);
  if (rev) return { format: 'module', shortCircuit: true, source: execFileSync('git', ['show', `${rev}:${REL}`], { encoding: 'utf8', maxBuffer: 1 << 26 }) };
  const find = JSON.parse(find0), put = JSON.parse(put0 ?? '""');
  const src = await readFile(fileURLToPath(url), 'utf8');
  const n = src.split(find).length - 1;
  if (n !== 1) throw new Error(`feed-mutants: the text to replace is found ${n} times, not once`);
  return { format: 'module', shortCircuit: true, source: src.replace(find, () => put) };
}
