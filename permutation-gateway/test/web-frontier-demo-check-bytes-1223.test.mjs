// fix-demo-check-bytes-1223 (D-demo-bundle-headroom-1223-4): demo/check.mjs prints the walletless demo's first-load
// script size to two decimals of a KiB and the exact bytes left under (or over) the budget. Before, the line rounded to
// a whole KiB: 4,607.26 KiB printed "4607 KiB (≤ 4608 KiB)" and 4,607.6 KiB would have printed "4608 KiB" and passed,
// hiding how many bytes were left. The pass rule itself is unchanged: bytes <= maxKib * 1024.
// check.mjs is a script (it reads dist/ and exits at import), so this reads the helper between its two marks and runs
// that text alone. No browser, no port, no key, no network, no build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../demo/check.mjs', import.meta.url), 'utf8');
const body = SRC.match(/\/\/ >>> firstLoadBudget[^\n]*\n([\s\S]*?)\/\/ <<< firstLoadBudget/);
assert.ok(body, 'check.mjs has the firstLoadBudget helper between its two marks');
const firstLoadBudget = new Function(`${body[1]}\nreturn firstLoadBudget;`)();
const MAX = 4608, MAXB = MAX * 1024;

test('under the budget: two decimals and the bytes left (the 12-23 measured case, 754 B under)', () => {
  const r = firstLoadBudget(MAXB - 754, String(MAX));
  assert.equal(r.ok, true);
  assert.equal(r.text, '4607.26 KiB / 4608 KiB, 754 B left');
  assert.deepEqual([r.bytes, r.maxBytes], [4717838, 4718592]);
  assert.equal(firstLoadBudget(0, '4608').text, '0.00 KiB / 4608 KiB, 4718592 B left');
  assert.equal(firstLoadBudget(1024 * 1024, '4608').text, '1024.00 KiB / 4608 KiB, 3670016 B left');
});

test('exactly at the budget passes, with 0 B left (the rule is <=)', () => {
  const r = firstLoadBudget(MAXB, String(MAX));
  assert.equal(r.ok, true);
  assert.equal(r.text, '4608.00 KiB / 4608 KiB, 0 B left');
});

test('over the budget fails and says by how many bytes, from the first byte', () => {
  const one = firstLoadBudget(MAXB + 1, String(MAX));
  assert.equal(one.ok, false);
  assert.equal(one.text, '4608.01 KiB / 4608 KiB, 1 B over');   // not "4608.00": the figure never reads as the limit when over
  const more = firstLoadBudget(MAXB + 20 * 1024, String(MAX));
  assert.equal(more.ok, false);
  assert.equal(more.text, '4628.00 KiB / 4608 KiB, 20480 B over');
});

test('near the boundary: 4,607.6 KiB no longer prints as the limit, and the last byte under is still not "4608.00"', () => {
  const b = Math.round(4607.6 * 1024);   // 4718182
  assert.equal((b / 1024).toFixed(0), '4608', 'the old whole-KiB figure for this size was the limit itself');
  const r = firstLoadBudget(b, String(MAX));
  assert.equal(r.ok, true);
  assert.equal(r.text, '4607.59 KiB / 4608 KiB, 410 B left');
  const last = firstLoadBudget(MAXB - 1, String(MAX));
  assert.equal(last.ok, true);
  assert.equal(last.text, '4607.99 KiB / 4608 KiB, 1 B left');
});

test('the pass rule is the old comparison for every size around the limit, and for another --max-js-kib', () => {
  for (let d = -2048; d <= 2048; d++) {
    const bytes = MAXB + d, r = firstLoadBudget(bytes, String(MAX));
    assert.equal(r.ok, bytes <= Number(String(MAX)) * 1024, `ok at ${bytes} B`);
    assert.match(r.text, d <= 0 ? new RegExp(`, ${-d} B left$`) : new RegExp(`, ${d} B over$`));
    const shown = Number(r.text.split(' ')[0]);
    assert.ok(d <= 0 ? shown <= bytes / 1024 : shown >= bytes / 1024, `the KiB figure errs away from the limit at ${bytes} B`);
    if (d !== 0) assert.notEqual(r.text.split(' ')[0], '4608.00', `only the limit itself reads 4608.00 (${bytes} B)`);
  }
  assert.deepEqual(firstLoadBudget(5000 * 1024, '5000').text, '5000.00 KiB / 5000 KiB, 0 B left');
  assert.equal(firstLoadBudget(100, 'abc').ok, false, 'a --max-js-kib that is no number fails, as before');
});

test('wiring: check.mjs passes or fails the first-load line by the helper, on the same three sums, and keeps the line\'s start and end', () => {
  assert.match(SRC, /const firstLoad = firstLoadBudget\(eagerBytes \+ worldBytes \+ mcBytes, opt\['max-js-kib'\]\);\ncheck\(firstLoad\.ok, `first-load script \$\{firstLoad\.text\}: page bundle /);
  assert.match(SRC, /KiB \(≤ \$\{opt\['max-js-kib'\]\} KiB\)`\);/);
  assert.match(SRC, /'max-js-kib': \{ type: 'string', default: '4608' \}/);
  assert.equal(SRC.split('firstLoadBudget(').length - 1, 2, 'one definition, one call');
});
