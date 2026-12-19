#!/usr/bin/env node
// v1-load-test: Markdown tables from a run-matrix.sh output directory.
//   node scripts/load/report.mjs OUT_DIR > tables.md
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: report.mjs OUT_DIR'); process.exit(64); }
const files = readdirSync(dir).filter(f => /^(off|600-60)-.*\.json$/.test(f) && !f.endsWith('caps.json')).sort();
const p = (proc, k) => (proc?.[k] ?? '—');
console.log('| run | clients | req/s | p50 ms | p95 | p99 | max | 429 | 5xx+fail | herald CPU % mean/max | herald RSS MB max | herald TCP max | gateway CPU/RSS | MCP CPU/RSS | WS open/attempts | gen. loop lag p99 ms |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const f of files) {
  const j = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  for (const s of j.steps) {
    const h = s.processes?.herald, g = s.processes?.gateway, m = s.processes?.mcp;
    console.log(`| ${f.replace('.json', '')} | ${s.clients} | ${s.rps} | ${s.all.p50} | ${s.all.p95} | ${s.all.p99} | ${s.all.max} | ${s.all.limited} | ${s.all.failed} | ${p(h, 'cpuMean')}/${p(h, 'cpuMax')} | ${p(h, 'rssMbMax')} | ${p(h, 'socketsMax')} | ${p(g, 'cpuMax')}/${p(g, 'rssMbMax')} | ${p(m, 'cpuMax')}/${p(m, 'rssMbMax')} | ${s.ws ? `${s.ws.open}/${s.ws.attempts}` : '—'} | ${s.generatorLoopLagP99} |`);
  }
}
console.log('\nPer route (largest step of each run): status counts, refusal codes, p95 ms\n');
for (const f of files) {
  const j = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  const s = j.steps.at(-1);
  console.log(`- **${f.replace('.json', '')}** (${s.clients} clients): ${Object.entries(s.routes).map(([k, r]) => `\`${k}\` ${JSON.stringify(r.status)}${Object.keys(r.codes).length ? ` ${JSON.stringify(r.codes)}` : ''} p95 ${r.p95}`).join('; ')}`);
}
