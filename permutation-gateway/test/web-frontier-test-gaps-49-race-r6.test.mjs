// test-gaps-49: #491 (fix-r6-flake) made race-side-check.mjs R6 — "a notices' column cut at the foot scrolls inside" — wait
// for the cap, keep the written notices still for a try, wheel at a hit-tested notice, read the furthest scroll, and wheel
// again ONLY when a feed redraw fell into the try (≤ 3 tries). verify-pr491 showed by breaking the product that this cannot
// turn a real failure into a pass. Nothing pinned that reasoning: an edit that read the column's scrollTop it had just set,
// scrolled it by script, counted a negative move, or retried without bound would still pass the walletless-demo job on a
// healthy page. These keyless source checks pin the R6 verdict's shape [Rn]. The browser run itself stays the CI step's
// (web-frontier-test-gaps-36-race-side.test.mjs [C1 C2]). No browser, no process, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../demo/race-side-check.mjs', import.meta.url), 'utf8');
const r6 = (() => {
  const a = src.indexOf('// R6 a column cut at the foot scrolls inside');
  const b = src.indexOf('if (!wideSide)', a);
  assert.ok(a > 0 && b > a, 'the R6 block');
  return src.slice(a, b);
})();
const code = r6.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');

test('[R1] the verdict: not cut, or overflow-y auto AND a real move > 0', () => {
  const checks = [...code.matchAll(/check\((.*?), `\[\$\{tag\}\] R6 the notices' column/g)].map(m => m[1]);
  assert.deepEqual(checks, ["sc.sh <= sc.ch + 1 || (sc.ov === 'auto' && moved > 0)"]);
  assert.match(code, /let moved = null, tries = 0/, 'no move until a wheel is read');
});

test('[R2] the move is the column\'s own scroll events after a real wheel, from 0, per try', () => {
  assert.match(code, /f\.scrollTop = 0;[\s\S]*?const w = globalThis\.__raceWheel = \{ max: 0, redraws: 0 \};\s*f\.onscroll = \(\) => \{ w\.max = Math\.max\(w\.max, f\.scrollTop\); \};/, 'reset, then listen');
  assert.match(code, /await page\.mouse\.move\(at\.x, at\.y\); await page\.mouse\.wheel\(0, 120\);/, 'a real wheel at the hit-tested point');
  assert.match(code, /moved = w\.max;/);
  // (no script scrolls the column to anything but 0, and nothing dispatches a synthetic wheel / scroll)
  const sets = [...code.matchAll(/scrollTop\s*=(?!=)\s*([^;]+);/g)].map(m => m[1].trim());
  assert.ok(sets.length >= 2 && sets.every(v => v === '0'), `scrollTop set only to 0: ${sets}`);
  assert.doesNotMatch(code, /scrollBy|scrollTo\(|scrollIntoView|dispatchEvent|new WheelEvent/);
  // (the hit test: the point must land on one of the written notices)
  assert.match(code, /const x = r\.left \+ r\.width \/ 2, y = \(t \+ b\) \/ 2, e = document\.elementFromPoint\(x, y\);\s*if \(e && d\.contains\(e\)\) return \{ x, y \};/);
});

test('[R3] bounded retries, a new wheel only when the feed changed under the try', () => {
  assert.match(code, /for \(; tries < 3 && !\(moved > 0\); tries\+\+\) \{/);
  assert.match(code, /if \(!\(moved > 0\) && !w\.redraws\) break;/);
  assert.match(code, /for \(let k = 0; k < 15 && !\(sc\.sh > sc\.ch \+ 1 && sc\.ov === 'auto'\); k\+\+\)/, 'the cap wait is bounded (3 s)');
  assert.match(code, /for \(let k = 0; k < 10 && !\(w\?\.max > 0\); k\+\+\)/, 'the read wait is bounded');
  assert.match(code, /globalThis\.__raceWheel\.obs\.disconnect\(\); f\.onscroll = null;/, 'the try\'s listeners go');
});
