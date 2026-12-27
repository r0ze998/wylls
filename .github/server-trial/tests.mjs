// tests.mjs : a second reporter for `node --test` (the job `tests`). The first one tells everything; this one says whether that is what was expected:
// every file ran; what is left out is the two files for a Mac, and nothing else; and ONE test is red, for one reason: it runs the key scan itself, and the lines of the key
// review are renewed only when the branch is merged. Anything else that is red is a fault. (None red at all: then those lines are up to date, and that is right too.)
import path from 'node:path';
const FILES = 42, FOR_A_MAC = { 'mac-jobs.test.mjs': 7, 'mac-scripts.test.mjs': 19 }, RED = ['v1-launch-preflight.test.mjs', 'the real preflight, end to end in this checkout'], BLOCKER = 'key-scan';
export default async function* verdict(source) {
  const files = new Set(), left = {}, red = []; let passed = 0;
  for await (const { type, data } of source) {
    if (!/^test:(pass|fail)$/.test(type) || data.nesting !== 0) continue;
    const f = path.basename(data.file ?? '?'), e = data.details?.error; files.add(f);
    if (type === 'test:fail') red.push([f, data.name, String(e?.cause?.message ?? e?.cause ?? e?.message ?? '?')]);
    else if (data.skip !== undefined && data.skip !== false) left[f] = (left[f] ?? 0) + 1;
    else passed += 1;
  }
  const say = (good, text) => `${good ? 'ok ' : 'BAD'} ${text}\n`, list = (o) => Object.entries(o).sort().map(([k, v]) => `${k} ${v}`).join(', ');
  yield say(files.size === FILES, `${files.size} files ran (expected: ${FILES}), ${passed} tests are green`);
  yield say(list(left) === list(FOR_A_MAC), `left out: ${list(left) || 'none'} (expected: ${list(FOR_A_MAC)}, the ones for a Mac)`);
  const isIt = ([f, name]) => f === RED[0] && name.startsWith(RED[1]);
  for (const [f, name, why] of red.filter((r) => !isIt(r))) yield say(false, `red: ${f}: ${name}: ${why.replace(/\s+/g, ' ').slice(0, 400)}`);
  const [one] = red.filter(isIt);
  if (!one) yield say(files.has(RED[0]), files.has(RED[0]) ? 'the preflight is green too: the lines of the key review are up to date' : `${RED[0]} did not run`);
  else { // (its message holds the last 2,000 characters of the preflight's own report. The step after this one asks the preflight by itself, for all of it)
    const names = [...one[2].matchAll(/"id": *"([^"]+)",\s*"what": *"[^"]*",\s*"level": *"[^"]*",\s*"status": *"FAIL"/g)].map((m) => m[1]), others = names.filter((n) => n !== BLOCKER);
    yield say(!others.length, `the one red test that is expected (${one[1].slice(0, 60)}…)${others.length ? `, but not for the key scan alone: ${others.join(', ')}` : ''}`);
  }
  yield 'the end\n';
}
