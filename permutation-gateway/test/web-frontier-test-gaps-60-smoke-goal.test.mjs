// test-gaps-60: #549 (fix-smoke-goal) changed demo/smoke-goal.mjs, a Playwright script that no CI job runs and no
// test read. Its pure rules are checked here from the script's own text (no browser, nothing started):
//   - a win is REQUIRED only of Cinder (2) and Dunmar (3), the default nation is Dunmar, the lose path always checks;
//   - noteCaptures: a capture first seen in a record that already has the result is not counted (the 4th castle of
//     the winning turn), a capture seen across two records of one game is;
//   - Q-LP33-1: the card's march buttons are the six castle rows' plus raid buttons, never more raids than rival works.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../demo/smoke-goal.mjs', import.meta.url), 'utf8');
const line = (re) => { const m = src.match(re); assert.ok(m, `smoke-goal.mjs has ${re}`); return m[0]; };

test('smoke-goal: a win is required of Cinder and Dunmar only; Dunmar is the default nation', () => {
  assert.match(src, /nation: \{ type: 'string', default: '3' \}/);
  const decl = line(/^const RELIABLE = new Set\(\[[^\]]*\]\), MUST_WIN = WIN && RELIABLE\.has\(Number\(opt\.nation\)\);$/m);
  const mustWin = new Function('WIN', 'opt', `${decl.replace(/^const /, 'let ')}; return MUST_WIN;`);
  const want = { 0: false, 1: false, 2: true, 3: true, 4: false, 5: false };
  for (const [n, w] of Object.entries(want)) {
    assert.equal(mustWin(true, { nation: n }), w, `win path, nation ${n}`);
    assert.equal(mustWin(false, { nation: n }), false, `lose path, nation ${n}`);
  }
  // the lose path, and the reliable nations' win path, still check the end state; the others only say it
  assert.match(src, /^if \(WIN && !MUST_WIN\) say\(/m);
  assert.match(src, /^else check\(result\?\.state === \(WIN \? 'won' : 'lost'\)/m);
});

test('smoke-goal noteCaptures: not a capture first seen in a decided record; a capture between two live records counts', () => {
  const body = line(/^function noteCaptures\(g\) \{[\s\S]*?\n\}$/m);
  const make = new Function(`const captured = new Set(); let lastGoal = null; ${body}; return { noteCaptures, captured };`);
  const rec = (holder3, extra = {}) => ({ posted: 7, player: 0, castles: [{ nation: 3, holder: holder3, since: 50 }, { nation: 4, holder: 4, since: 0 }], ...extra });
  let t = make();
  t.noteCaptures(rec(3)); t.noteCaptures(rec(0));
  assert.deepEqual([...t.captured], ['3:50']);
  t = make();
  t.noteCaptures(rec(3)); t.noteCaptures(rec(0, { result: { state: 'won' } }));
  assert.deepEqual([...t.captured], [], 'the winning turn\'s capture is not a notice the page owes');
  t = make();
  t.noteCaptures(rec(3)); t.noteCaptures(rec(0, { posted: 8 }));
  assert.deepEqual([...t.captured], [], 'another game (posted) is not compared');
});

test('smoke-goal Q-LP33-1: one "March here" per castle row; other march buttons are raids, at most one per rival work', () => {
  const rows = line(/check\(sheets\.every\(x => x\.rows\.length === 6 && x\.rows\.every\(n => n === 1\)\)/);
  const raids = line(/check\(sheets\.every\(x => x\.go === 6 \+ x\.raid && x\.raid <= x\.roads\)/);
  const ok1 = new Function('sheets', `return ${rows.slice(6)}`), ok2 = new Function('sheets', `return ${raids.slice(6)}`);
  assert.equal(ok1([{ rows: [1, 1, 1, 1, 1, 1] }]), true);
  assert.equal(ok1([{ rows: [1, 1, 1, 1, 1, 2] }]), false);
  assert.equal(ok2([{ go: 8, raid: 2, roads: 2 }]), true);
  assert.equal(ok2([{ go: 8, raid: 2, roads: 1 }]), false, 'more raid buttons than rival works');
  assert.equal(ok2([{ go: 7, raid: 0, roads: 1 }]), false, 'a 7th march button that is not a raid');
});
