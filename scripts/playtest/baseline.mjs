#!/usr/bin/env node
// Plays the standard set of War matches with the scripted players and writes one record a match: the seven human-like styles
// (lib/styles.mjs), and the openings and honest explorers (lib/players.mjs), whose table says how early a match can be won.
//
//   node scripts/playtest/baseline.mjs --out <dir>
//        [--tree <checkout>]           the game to measure (default: this repository); any commit's checkout will do
//        [--seeds 1..200] [--plan-seeds 40]     the openings and explorers play the first 40 of the seeds
//        [--styles builder,opening-castles,…] [--seats 0,1,2,3,4,5]
//        [--from <set>]                take over the matches a finished set already holds, where the same code played them
//        [--workers 4] [--limit 300]   a match that does not answer for 300 seconds is written down as one that hangs
//
// Every player plays every seat of every seed: a nation's seat changes a match a great deal, so a set that is not
// balanced over the seats is refused. No key, no network, no browser, no port. An interrupted run goes on where it
// stopped when the same command is given again. → <dir>/matches.jsonl.gz, set.json, summary.md, summary.json, SHA256SUMS
// Exit 1 when a match hung, threw or had no result: the set is written all the same, and the summary names them.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { LIMIT_S } from './lib/jobs.mjs';
import { isPlan, PLAN_NAMES, playedBy } from './lib/players.mjs';
import { MAX_WORKERS, playAll } from './lib/pool.mjs';
import { pairKey } from './lib/record.mjs';
import { summarize } from './lib/report.mjs';
import { appendPartial, MATCHES, openSet, readPartial, writeSet, writeSums } from './lib/store.mjs';
import { STYLE_NAMES } from './lib/styles.mjs';
import { describeTree, REPO } from './lib/tree.mjs';

const NAMES = [...STYLE_NAMES, ...PLAN_NAMES], text = (d = undefined) => ({ type: 'string', ...(d === undefined ? {} : { default: String(d) }) });
const { values: o } = parseArgs({ options: { out: text(), tree: text(REPO), seeds: text('1..200'), 'plan-seeds': text(40), styles: text(NAMES), seats: text('0,1,2,3,4,5'), from: text(), workers: text(MAX_WORKERS), limit: text(LIMIT_S) } });
const die = t => { console.error(t); process.exit(64); };
const numbers = t => String(t).split(',').filter(Boolean).flatMap(x => { const m = /^(\d+)\.\.(\d+)$/.exec(x.trim()); return m ? Array.from({ length: Math.max(0, Number(m[2]) - Number(m[1]) + 1) }, (_, i) => Number(m[1]) + i) : [Number(x)]; });
if (!o.out) die('--out <dir> is needed');
const styles = o.styles.split(',').filter(Boolean), seats = numbers(o.seats), seeds = numbers(o.seeds), planSeeds = Number(o['plan-seeds']), limit = Number(o.limit), out = resolve(o.out);
if (!styles.length || styles.some(s => !NAMES.includes(s)) || new Set(styles).size !== styles.length) die(`--styles takes each of these once: ${NAMES.join(', ')}`);
if (seeds.some(s => !Number.isInteger(s)) || !seeds.length || new Set(seeds).size !== seeds.length) die('--seeds takes numbers and ranges, each seed once (1..200, 3, 7)');
if (seats.some(s => !(Number.isInteger(s) && s >= 0 && s < 6)) || !seats.length || new Set(seats).size !== seats.length) die('--seats takes 0 to 5, each once');
if (!Number.isInteger(planSeeds) || planSeeds < 1) die('--plan-seeds takes a number of seeds, 1 or more');
if (!(limit > 0)) die('--limit takes seconds');
if (existsSync(join(out, MATCHES))) die(`${out} already holds a finished set: give another --out`);

try { setPriority(10); } catch { /* a lower priority is a courtesy to the machine, not a need */ }
const { dir, ...tree } = describeTree(o.tree);
mkdirSync(out, { recursive: true });
const jobs = seeds.flatMap((seed, i) => styles.filter(s => !isPlan(s) || i < planSeeds).flatMap(style => seats.map(seat => ({ style, seat, seed })))), want = new Set(jobs.map(j => pairKey({ kind: 'scripted', ...j })));
let again = 0;
// (a match that hung or threw in an earlier start is played again: a machine that slept looks the same as a game that hangs)
const records = readPartial(out, r => !r.errors.length || !++again), others = records.filter(r => !want.has(pairKey(r))).length, ours = r => r.engine === tree.engine && r.harness === playedBy(tree, r.style).harness;
if (others) die(`${out} holds ${others} matches this command does not ask for (another run was interrupted there): finish that one, or give another --out`);
if (!records.every(ours)) die(`${out} holds matches of another engine or harness: give another --out`);
if (o.from) {
  const old = openSet(resolve(o.from)), have = new Set(records.map(pairKey));
  if (old.problems.length) die(`--from ${o.from} is damaged:\n${old.problems.map(t => `- ${t}`).join('\n')}`);
  const take = old.records.filter(r => want.has(pairKey(r)) && !have.has(pairKey(r)) && ours(r) && !r.errors.length);
  for (const r of take) { records.push(r); appendPartial(out, r); }
  console.log(`${take.length} of the ${old.records.length} matches in ${o.from} were played by the same code and are taken over`);
}
const have = new Set(records.map(pairKey)), todo = jobs.filter(j => !have.has(pairKey({ kind: 'scripted', ...j }))), t0 = Date.now();
console.log(`${jobs.length} matches (${styles.length} players × ${seats.length} seats × ${seeds.length} seeds${styles.some(isPlan) && planSeeds < seeds.length ? `; openings and explorers on the first ${planSeeds}` : ''})${have.size ? `, ${have.size} already played` : ''}${again ? `, ${again} that hung or threw are played again` : ''} on ${tree.commit?.slice(0, 12)}${tree.dirty ? ' + local changes' : ''}, engine ${tree.engine.slice(0, 12)}`);
await playAll({ dir, tree, jobs: todo, workers: Number(o.workers) || MAX_WORKERS, limit,
  onRecord: r => { records.push(r); appendPartial(out, r); if (records.length % 250 === 0 || records.length === jobs.length) console.log(`${records.length}/${jobs.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } });
// (matches taken over keep the commit they were played on: `plays` covers it, so a set played anew here has another one)
const commits = Object.fromEntries([...new Set(records.map(r => r.commit))].sort().map(c => [String(c), records.filter(r => r.commit === c).length]));
const set = writeSet(out, records, { kind: 'scripted', commit: tree.commit, dirty: tree.dirty, engine: tree.engine, ...(styles.every(isPlan) ? {} : { harness: tree.harness }), ...(styles.some(isPlan) ? { plans: tree.plans } : {}), styles, seats, seeds: o.seeds, ...(styles.some(isPlan) ? { planSeeds } : {}), ...(Object.keys(commits).length > 1 ? { commits } : {}) });
const { numbers: found, text: told } = summarize(records, set);
writeFileSync(join(out, 'summary.json'), `${JSON.stringify(found, null, 1)}\n`);
writeFileSync(join(out, 'summary.md'), `${told}\n`);
writeSums(out);
console.log(`plays ${set.plays}\nwritten: ${out}`);
const bad = records.filter(r => r.errors.length || r.frozen || !['won', 'lost'].includes(r.result));
if (bad.length) { console.error(`${bad.length} MATCHES HUNG, THREW OR HAD NO RESULT:\n${bad.slice(0, 10).map(r => `- ${pairKey(r)}: ${r.result}, ${String(r.errors[0] ?? 'no result').split('\n')[0]}`).join('\n')}`); process.exitCode = 1; }
