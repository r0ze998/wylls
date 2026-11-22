// Living map (workstream 07): a module loader hook that serves ANOTHER TEXT for web/frontier/hud/feed.mjs, in memory
// (no file is changed) — so that the notice tests can be run against a rewrite of it, or against an earlier revision.
// Registered by feed-mutants-hook.mjs; used by feed-mutants.mjs, feed-explore.mjs and feed-gaps.mjs. Nothing here is
// part of the page.
//
//   FEED_MUTANT_FIND / FEED_MUTANT_PUT   the exact text to replace (it must occur exactly once) and its replacement,
//                                        each a JSON string
//   FEED_MUTANT_AT / FEED_MUTANT_PUT     a line number (1-based) and the text that stands in its place (a JSON string)
//   FEED_MUTANT_REV                      a git revision: the file as it was there is served instead (git show: a read)
//   …/hud/feed.mjs?rev=<git revision>    the same for one import (the query names the revision), whatever the environment says
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REL = 'permutation-server/web/frontier/hud/feed.mjs';

export async function load(url, context, nextLoad) {
  let u;
  try { u = new URL(url); } catch { return nextLoad(url, context); }
  if (u.protocol !== 'file:' || !u.pathname.endsWith('/web/frontier/hud/feed.mjs')) return nextLoad(url, context);
  const { FEED_MUTANT_FIND: find0, FEED_MUTANT_PUT: put0, FEED_MUTANT_AT: at } = process.env, rev = u.searchParams.get('rev') ?? process.env.FEED_MUTANT_REV;
  if (rev) return { format: 'module', shortCircuit: true, source: execFileSync('git', ['show', `${rev}:${REL}`], { encoding: 'utf8', maxBuffer: 1 << 26 }) };
  if (!find0 && !at) return nextLoad(url, context);
  const put = JSON.parse(put0 ?? '""');
  u.search = '';
  const src = await readFile(fileURLToPath(u), 'utf8');
  if (at) {
    const lines = src.split('\n'), i = Number(at) - 1;
    if (!(i >= 0 && i < lines.length)) throw new Error(`feed-mutants: no line ${at}`);
    lines[i] = put;
    return { format: 'module', shortCircuit: true, source: lines.join('\n') };
  }
  const find = JSON.parse(find0);
  const n = src.split(find).length - 1;
  if (n !== 1) throw new Error(`feed-mutants: the text to replace is found ${n} times, not once`);
  return { format: 'module', shortCircuit: true, source: src.replace(find, () => put) };
}
