#!/usr/bin/env node
// Checks a set: the files against SHA256SUMS, set.json and summary.md against the records and, for scripted matches, a
// sample of them played again.
//
//   node scripts/playtest/verify.mjs <set> [--tree <checkout>] [--sample <n>]   (default: every player on every nation once)
//
// Each sampled match is played twice on the tree: watched (its record must be the same to the last field but the time it
// took) and unwatched (the watch must not have changed the match). Exit 1 when anything differs.
// Browser and Claude matches are not played again here (their turns and calls lie beside the records): the output says so.
import { existsSync, readFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { everyone, playAgain } from './lib/again.mjs';
import { playedBy } from './lib/players.mjs';
import { playAll } from './lib/pool.mjs';
import { summarize } from './lib/report.mjs';
import { openSet } from './lib/store.mjs';
import { describeTree, REPO } from './lib/tree.mjs';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { tree: { type: 'string', default: REPO }, sample: { type: 'string' } } });
if (positionals.length !== 1) { console.error('one set is needed: verify.mjs <set>'); process.exit(64); }
const dir = resolve(positionals[0]), { records, meta, problems } = openSet(dir), told = join(dir, 'summary.md');
if (records) {
  if (existsSync(told) && readFileSync(told, 'utf8') !== `${summarize(records, meta).text}\n`) problems.push('summary.md is not what these records say');
  const tree = describeTree(o.tree), scripted = records.filter(r => r.kind === 'scripted'), engines = [...new Set(scripted.map(r => r.engine))];
  if (!scripted.length) { if (meta.kind === 'scripted' || !records.length) problems.push('no scripted match to play again'); else console.log(`NOTHING WAS PLAYED AGAIN: these are ${meta.kind} matches; only the files, the digest and the summary were checked`); }
  else if (engines.length > 1 || engines[0] !== tree.engine) problems.push(`this tree plays another game (engine ${tree.engine.slice(0, 12)}, the set's ${engines.map(e => e.slice(0, 12)).join(', ')}): give the checkout it was made on with --tree`);
  else {
    try { setPriority(10); } catch { /* a courtesy */ }
    const { dir: at, ...code } = tree, r = await playAgain(scripted, Math.max(1, Number(o.sample) || everyone(scripted)), (jobs, onRecord) => playAll({ dir: at, tree: code, jobs, onRecord }));
    // (the engine is the same: then it is the scripts or the watch that changed since, and the set itself may be whole. Said first: the list may be cut)
    if (r.problems.length && scripted.some(x => x.harness !== playedBy(code, x.style).harness)) problems.push('these matches were written by another version of the scripted players or of the watch: verify the set with the scripts/playtest it was made with');
    problems.push(...r.problems);
    console.log(`${r.watched}/${r.n} sampled matches played again exactly; ${r.bare}/${r.n} unwatched ones end the same`);
  }
}
console.log(problems.length ? `NOT OK\n${problems.slice(0, 20).map(x => `- ${x}`).join('\n')}` : `OK: ${records.length} records, plays ${meta.plays}`);
process.exit(problems.length ? 1 : 0);
