#!/usr/bin/env node
// Compares two sets of matches, pair by pair: the same style, seat and seed on both sides.
//
//   node scripts/playtest/compare.mjs <before> <after> [--out <dir>]
//
// → the tables on stdout (and comparison.md / comparison.json in --out): first how far each side is from the owner's targets and
// how early each player's plan wins, then each measure before and after, the difference with its 95 % range, and a verdict —
// better, worse, changed, or "no change shown" with how large a change could hide.
// Refused: a damaged set (its files against SHA256SUMS, its records against their digest), sets with no common match, or whose
// common matches are not balanced over the seats.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { metricSet } from './lib/metrics.mjs';
import { pairUp } from './lib/pairs.mjs';
import { byGroup } from './lib/players.mjs';
import { compareText, otherChanges, targetsTwo } from './lib/report.mjs';
import { compare, estimate, verdict } from './lib/stats.mjs';
import { MATCHES, openSet } from './lib/store.mjs';
import { targetsOf, winsByPlayer } from './lib/targets.mjs';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
if (positionals.length !== 2) { console.error('two sets are needed: compare.mjs <before> <after>'); process.exit(64); }
if (o.out && existsSync(join(o.out, MATCHES))) { console.error(`--out ${o.out} holds a set: a file more would make it a damaged one. Give another folder`); process.exit(64); }
const [A, B] = positionals.map(d => openSet(resolve(d)));
for (const [i, x] of [A, B].entries()) if (x.problems.length) console.error(`NOT COMPARED: ${positionals[i]} is damaged\n${x.problems.map(t => `- ${t}`).join('\n')}`);
if (A.problems.length || B.problems.length) process.exit(65);
const p = pairUp(A.records, B.records);
if (p.refused) { console.error(p.refused); process.exit(65); }
const { cells, stats } = metricSet(p.a), found = compare(p.a, p.b, cells, stats);
const rows = stats.map(s => ({ key: s.key, label: s.label, unit: s.unit, good: s.good, ...found[s.key], says: verdict(found[s.key], s.good) }));
const side = (x, list) => ({ commit: x.meta.commit ?? list[0].commit, dirty: x.meta.dirty ?? list[0].dirty, engine: list[0].engine, page: x.meta.page ?? null });
// (the model of a Claude player stands in its records)
const who = x => ({ ...x.meta, model: x.meta.model ?? ([...new Set(x.records.map(r => r.player?.model).filter(Boolean))].sort().join(', ') || null) });
// (each side's own range, for the targets: how sure it is that a side is inside)
const keys = new Set([...targetsOf(p.a).map(t => t.key), 'nowhere']), own = list => estimate(list, cells.filter(c => keys.has(c.key)), stats.filter(s => keys.has(s.key)));
const top = targetsTwo(p.a, p.b, { na: own(p.a), nb: own(p.b), found });
// (a player that only one side has is in no table: said, or its missing row reads as "it never wins")
const alone = (x, y) => [...new Set(x.records.map(r => r.style))].filter(s => !y.records.some(r => r.style === s)).sort(byGroup);
const text = compareText(rows, { a: side(A, p.a), b: side(B, p.b), pairs: p.a.length, dropped: p.dropped, same: p.same, other: otherChanges(who(A), who(B)), only: { a: alone(A, B), b: alone(B, A) }, top });
console.log(text);
if (o.out) { mkdirSync(o.out, { recursive: true }); writeFileSync(join(o.out, 'comparison.md'), `${text}\n`); writeFileSync(join(o.out, 'comparison.json'), `${JSON.stringify({ pairs: p.a.length, dropped: p.dropped, same: p.same, wins: { a: winsByPlayer(p.a), b: winsByPlayer(p.b) }, rows }, null, 1)}\n`); }
