// faults.mjs <reporter output> <check>   one line per fault of a failed check: FAULT <check> | <case> | <fault>
import { readFileSync } from 'node:fs';
const [out, name] = process.argv.slice(2), say = s => { const t = String(s).replace(/\s+/g, ' '); return /Timeout \d+ms/.test(t) && t.length > 700 ? `${t.slice(0, 260)} … ${t.slice(-430)}` : t.slice(0, 700); };   // (a wait that ended says at its end what stood in the way)
for (const l of readFileSync(out, 'utf8').split('\n').filter(Boolean)) {
  const j = JSON.parse(l); if (!j.fail || /subtests? failed/.test(j.error)) continue;
  const list = j.list?.length ? j.list : [j.error];
  for (const x of list) console.log(`  FAULT ${name} | ${j.fail} | ${say(x)}`);
}
