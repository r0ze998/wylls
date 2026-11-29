#!/usr/bin/env node
// The demo goal's tuning table (demo-design-batch): goal-playtest.mjs games, many per player style, summed up per style:
// wins / losses / no result within --turns (a stalemate), the median game length (turns and real minutes at 12 s a
// turn) and the median length of the won games.
//
//   node goal-tune.mjs [--strategies normal,slow,careful,thin,idle,active] [--seeds 1,2,3,4] [--turns 200]
//                      [--set key=value,...] [--json out.json]
// 6 nations × the seeds = the games per style (24 with four seeds). The seeds only move the human-paced players
// (normal, slow, careful, thin); the scripted ones (active, human, idle, turtle) play the same game for every seed.
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { game } from './goal-playtest.mjs';

const { values: opt } = parseArgs({ strict: false, options: {
  strategies: { type: 'string', default: 'normal,slow,careful,thin,idle,active' }, seeds: { type: 'string', default: '1,2,3,4' },
  turns: { type: 'string', default: '200' }, world: { type: 'string', default: 'page' }, camp: { type: 'string', default: 'guide' }, set: { type: 'string', default: '' }, json: { type: 'string' }, label: { type: 'string', default: '' },
} });
const set = Object.fromEntries(opt.set.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, Number(v)]; }));
const med = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const rows = [], all = [];
for (const strategy of opt.strategies.split(',')) {
  const games = [];
  for (const seed of opt.seeds.split(',').map(Number)) for (let nation = 0; nation < 6; nation++) games.push(await game({ nation, strategy, turns: Number(opt.turns), set, seed, world: opt.world, camp: opt.camp }));
  all.push(...games.map(g => ({ ...g, events: g.events.length, waves: g.waves.length })));
  const won = games.filter(g => g.result === 'won'), lost = games.filter(g => g.result === 'lost'), none = games.filter(g => g.result === 'none');
  const t = games.filter(g => g.result !== 'none').map(g => g.turns);
  rows.push({ strategy, games: games.length, won: won.length, lost: lost.length, none: none.length, medTurns: med(t), medMin: med(t) === null ? null : +(med(t) * 12 / 60).toFixed(1), medWonMin: med(won.map(g => g.turns)) === null ? null : +(med(won.map(g => g.turns)) * 12 / 60).toFixed(1), maxTurns: t.length ? Math.max(...t) : null,
    camp: games.filter(g => g.camp?.length).length, firstCastle: med(games.map(g => g.firstCastle).filter(x => x !== null)) });
}
console.log(`${opt.label || 'set'} ${JSON.stringify(set)} (world ${opt.world}, camp ${opt.camp})`);
console.log('| style | games | won | lost | none | median turns | median min | median won min | longest turns | camp first | first castle (turn, median) |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.strategy} | ${r.games} | ${r.won} | ${r.lost} | ${r.none} | ${r.medTurns ?? '—'} | ${r.medMin ?? '—'} | ${r.medWonMin ?? '—'} | ${r.maxTurns ?? '—'} | ${r.camp} | ${r.firstCastle ?? '—'} |`);
if (opt.json) writeFileSync(opt.json, JSON.stringify({ set, rows, games: all }, null, 1));
