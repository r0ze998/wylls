#!/usr/bin/env node
// Plays the standard set of War matches with the scripted, human-like players and writes one record a match.
//
//   node scripts/playtest/baseline.mjs --out <dir>
//        [--tree <checkout>]           the game to measure (default: this repository); any commit's checkout will do
//        [--seeds 1..200] [--styles builder,…] [--seats 0,1,2,3,4,5]
//        [--workers 4]
//
// Every style plays every seat of every seed: a nation's seat changes a match a great deal, so a set that is not
// balanced over the seats is refused. No key, no network, no browser, no port. An interrupted run goes on where it
// stopped when the same command is given again. → <dir>/matches.jsonl.gz, set.json, summary.md, summary.json, SHA256SUMS
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { MAX_WORKERS, playAll } from './lib/pool.mjs';
import { pairKey } from './lib/record.mjs';
import { summarize } from './lib/report.mjs';
import { appendPartial, MATCHES, readPartial, writeSet, writeSums } from './lib/store.mjs';
import { STYLE_NAMES } from './lib/styles.mjs';
import { describeTree, REPO } from './lib/tree.mjs';

const { values: o } = parseArgs({ options: { out: { type: 'string' }, tree: { type: 'string', default: REPO }, seeds: { type: 'string', default: '1..200' }, styles: { type: 'string', default: STYLE_NAMES.join(',') }, seats: { type: 'string', default: '0,1,2,3,4,5' }, workers: { type: 'string', default: String(MAX_WORKERS) } } });
const die = text => { console.error(text); process.exit(64); };
const numbers = text => String(text).split(',').filter(Boolean).flatMap(x => { const m = /^(\d+)\.\.(\d+)$/.exec(x.trim()); return m ? Array.from({ length: Math.max(0, Number(m[2]) - Number(m[1]) + 1) }, (_, i) => Number(m[1]) + i) : [Number(x)]; });
if (!o.out) die('--out <dir> is needed');
const styles = o.styles.split(',').filter(Boolean), seats = numbers(o.seats), seeds = numbers(o.seeds), out = resolve(o.out);
if (!styles.length || styles.some(s => !STYLE_NAMES.includes(s)) || new Set(styles).size !== styles.length) die(`--styles takes each of these once: ${STYLE_NAMES.join(', ')}`);
if (seeds.some(s => !Number.isInteger(s)) || !seeds.length || new Set(seeds).size !== seeds.length) die('--seeds takes numbers and ranges, each seed once (1..200, 3, 7)');
if (seats.some(s => !(Number.isInteger(s) && s >= 0 && s < 6)) || !seats.length || new Set(seats).size !== seats.length) die('--seats takes 0 to 5, each once');
if (existsSync(join(out, MATCHES))) die(`${out} already holds a finished set: give another --out`);

try { setPriority(10); } catch { /* a lower priority is a courtesy to the machine, not a need */ }
const tree = describeTree(o.tree);
mkdirSync(out, { recursive: true });
const jobs = seeds.flatMap(seed => styles.flatMap(style => seats.map(seat => ({ style, seat, seed })))), want = new Set(jobs.map(j => pairKey({ kind: 'scripted', ...j })));
const records = readPartial(out), others = records.filter(r => !want.has(pairKey(r))).length;
if (others) die(`${out} holds ${others} matches this command does not ask for (another run was interrupted there): finish that one, or give another --out`);
if (records.some(r => r.engine !== tree.engine || r.harness !== tree.harness)) die(`${out} holds matches of another engine or harness: give another --out`);
const have = new Set(records.map(pairKey)), todo = jobs.filter(j => !have.has(pairKey({ kind: 'scripted', ...j }))), t0 = Date.now();
console.log(`${jobs.length} matches (${styles.length} styles × ${seats.length} seats × ${seeds.length} seeds)${have.size ? `, ${have.size} already played` : ''} on ${tree.commit?.slice(0, 12)}${tree.dirty ? ' + local changes' : ''}, engine ${tree.engine.slice(0, 12)}`);
await playAll({ dir: tree.dir, tree: { commit: tree.commit, dirty: tree.dirty, engine: tree.engine, harness: tree.harness }, jobs: todo, workers: Number(o.workers) || MAX_WORKERS,
  onRecord: r => { records.push(r); appendPartial(out, r); if (records.length % 250 === 0 || records.length === jobs.length) console.log(`${records.length}/${jobs.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } });
const set = writeSet(out, records, { kind: 'scripted', commit: tree.commit, dirty: tree.dirty, engine: tree.engine, harness: tree.harness, styles, seats, seeds: o.seeds });
const { numbers: found, text } = summarize(records, set);
writeFileSync(join(out, 'summary.json'), `${JSON.stringify(found, null, 1)}\n`);
writeFileSync(join(out, 'summary.md'), `${text}\n`);
writeSums(out);
console.log(`plays ${set.plays}\nwritten: ${out}`);
