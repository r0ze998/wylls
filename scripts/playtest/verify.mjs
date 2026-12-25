#!/usr/bin/env node
// Checks a set: the files against SHA256SUMS, set.json and summary.md against the records and, for scripted matches, a
// sample of them played again.
//
//   node scripts/playtest/verify.mjs <set> [--tree <checkout>] [--sample 42]
//
// Each sampled match is played twice on the tree: watched (its record must be the same to the last field but the time it
// took) and unwatched (the watch must not have changed the match). Exit 1 when anything differs.
// Browser and Claude matches are not played again here (their turns and calls lie beside the records): the output says so.
import { existsSync, readFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { playAll } from './lib/pool.mjs';
import { canonical, pairKey, playText } from './lib/record.mjs';
import { summarize } from './lib/report.mjs';
import { badSums, playsDigest, readSet } from './lib/store.mjs';
import { describeTree, REPO } from './lib/tree.mjs';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { tree: { type: 'string', default: REPO }, sample: { type: 'string', default: '42' } } });
if (positionals.length !== 1) { console.error('one set is needed: verify.mjs <set>'); process.exit(64); }
const dir = resolve(positionals[0]), bad = badSums(dir), { records, meta } = readSet(dir), tree = describeTree(o.tree), problems = [];
if (bad.length) problems.push(`changed files: ${bad.join(', ')}`);
if (meta.plays !== playsDigest(records)) problems.push('the plays digest in set.json is not that of the records');
const told = join(dir, 'summary.md');
if (existsSync(told) && readFileSync(told, 'utf8') !== `${summarize(records, meta).text}\n`) problems.push('summary.md is not what these records say');
const scripted = records.filter(r => r.kind === 'scripted'), n = Math.min(scripted.length, Math.max(1, Number(o.sample) || 42));
if (!scripted.length) { if (meta.kind === 'scripted' || !records.length) problems.push('no scripted match to play again'); else console.log(`NOTHING WAS PLAYED AGAIN: these are ${meta.kind} matches; only the files, the digest and the summary were checked`); }
else if (scripted[0].engine !== tree.engine) problems.push(`this tree plays another game (engine ${tree.engine.slice(0, 12)}, the set's ${scripted[0].engine.slice(0, 12)}): give the checkout it was made on with --tree`);
else {
  try { setPriority(10); } catch { /* a courtesy */ }
  const pick = Array.from({ length: n }, (_, i) => scripted[Math.floor((i * scripted.length) / n)]), of = new Map(pick.map(r => [pairKey(r), r]));
  const shown = r => canonical(Object.fromEntries(['result', 'timeout', 'T', 'winners', 'paths', 'ranks', 'rank', 'social'].map(k => [k, r[k] ?? null])));
  let watched = 0, bare = 0;
  await playAll({ dir: tree.dir, tree: { commit: tree.commit, dirty: tree.dirty, engine: tree.engine, harness: tree.harness }, jobs: pick.flatMap(r => [true, false].map(watch => ({ style: r.style, seat: r.seat, seed: r.seed, watch }))), onRecord: (r, job) => {
    const was = of.get(pairKey(r)), code = { commit: null, dirty: null, harness: null };
    if (job.watch) { if (playText({ ...r, ...code }) === playText({ ...was, ...code })) watched++; else problems.push(`another match this time: ${pairKey(r)}`); }
    else if (shown(r) === shown(was)) bare++; else problems.push(`the watch changes the match: ${pairKey(r)}`);
  } });
  console.log(`${watched}/${n} sampled matches played again exactly; ${bare}/${n} unwatched ones end the same`);
}
console.log(problems.length ? `NOT OK\n${problems.slice(0, 20).map(x => `- ${x}`).join('\n')}` : `OK: ${records.length} records, plays ${meta.plays}`);
process.exit(problems.length ? 1 : 0);
