#!/usr/bin/env node
// Compares two sets of matches, pair by pair: the same style, seat and seed on both sides.
//
//   node scripts/playtest/compare.mjs <before> <after> [--out <dir>]
//
// → the tables on stdout (and comparison.md / comparison.json in --out): each measure before and after, the difference
// with its 95 % range, and a verdict — better, worse, changed, or "no change shown" with how large a change could hide.
// Refused: sets with no common match, or whose common matches are not balanced over the seats.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { metricSet } from './lib/metrics.mjs';
import { pairUp } from './lib/pairs.mjs';
import { compareText, otherChanges } from './lib/report.mjs';
import { compare, verdict } from './lib/stats.mjs';
import { readSet } from './lib/store.mjs';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
if (positionals.length !== 2) { console.error('two sets are needed: compare.mjs <before> <after>'); process.exit(64); }
const [A, B] = positionals.map(d => readSet(resolve(d)));
const p = pairUp(A.records, B.records);
if (p.refused) { console.error(p.refused); process.exit(65); }
const { cells, stats } = metricSet(p.a), found = compare(p.a, p.b, cells, stats);
const rows = stats.map(s => ({ key: s.key, label: s.label, unit: s.unit, good: s.good, ...found[s.key], says: verdict(found[s.key], s.good) }));
const side = (x, list) => ({ commit: x.meta.commit ?? list[0].commit, dirty: x.meta.dirty ?? list[0].dirty, engine: list[0].engine, page: x.meta.page ?? null });
// (the model of a Claude player stands in its records)
const who = x => ({ ...x.meta, model: x.meta.model ?? ([...new Set(x.records.map(r => r.player?.model).filter(Boolean))].sort().join(', ') || null) });
const text = compareText(rows, { a: side(A, p.a), b: side(B, p.b), pairs: p.a.length, dropped: p.dropped, same: p.same, other: otherChanges(who(A), who(B)) });
console.log(text);
if (o.out) { mkdirSync(o.out, { recursive: true }); writeFileSync(join(o.out, 'comparison.md'), `${text}\n`); writeFileSync(join(o.out, 'comparison.json'), `${JSON.stringify({ pairs: p.a.length, dropped: p.dropped, same: p.same, rows }, null, 1)}\n`); }
