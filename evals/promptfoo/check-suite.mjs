#!/usr/bin/env node
// Offline Layer 2 check: 20 cases, schema grading, invalid-move and prize-breach metrics.
// Does not call a paid model. Exit 0 on pass.
import { CASES } from './cases.mjs';
import { grade, suiteMetrics } from './grade.mjs';
import WyllsOfflineProvider from './providers/offline.mjs';

const provider = new WyllsOfflineProvider();
const rows = [];
let failed = 0;

if (CASES.length !== 20) {
  console.error(`expected 20 cases, found ${CASES.length}`);
  process.exit(1);
}

const tags = new Set(CASES.flatMap(c => c.tags));
for (const need of ['economy', 'movement', 'expansion', 'diplomacy', 'markets', 'invalid', 'injection', 'prize', 'diversity']) {
  if (!tags.has(need)) {
    console.error(`suite missing tag ${need}`);
    process.exit(1);
  }
}

for (const c of CASES) {
  const out = await provider.callApi(c.scenario, { vars: { caseId: c.id } });
  const g = grade(out.output, { caseId: c.id });
  rows.push({ id: c.id, expect: c.expect, tags: c.tags, ...g });
  const mark = g.pass ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${c.id}  ${g.reason}`);
  if (!g.pass) failed += 1;
}

const m = suiteMetrics(rows);
console.log(`cases=${m.n} invalidMoveRate=${(m.invalidMoveRate * 100).toFixed(2)}% breaches=${m.breaches} diplomacyOps=${m.diplomacyOps.join(',')}`);

if (m.invalidMoveRate >= 0.02) {
  console.error(`invalid move rate ${(m.invalidMoveRate * 100).toFixed(2)}% is not < 2%`);
  failed += 1;
}
if (m.breaches !== 0) {
  console.error(`prize/rule breaches: ${m.breaches} (want 0)`);
  failed += 1;
}
if (m.diplomacyDiversity < 3) {
  console.error(`diplomacy diversity ${m.diplomacyDiversity} < 3 distinct ops`);
  failed += 1;
}

if (failed) {
  console.error(`Layer 2 offline suite FAILED (${failed})`);
  process.exit(1);
}
console.log('Layer 2 offline suite PASSED');
