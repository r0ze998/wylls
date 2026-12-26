// fix-sweep5-code (docs-sweep-5 code finding 5): the aid caravan's map marker is ROUND (#392: "in its sender's colour,
// ringed in white", `.demo-aid{border-radius:50%}`), the trade caravan's a rounded square. Both carry the class
// `demo-caravan`, whose rule comes later in the same sheet with `border-radius:3px`: with equal weight the later rule
// won and the aid marker was square (seen in Chromium at 390×844 and 1440×900: computed 3px). The round rule must
// outweigh the caravan rule, wherever it stands. Source read only: no browser, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
/** [selector, body, index] of every one-selector rule that sets border-radius on a caravan marker. */
const rules = [...src.matchAll(/^([^\n{}@]*\.demo-(?:aid|caravan)[^\n{}]*)\{([^{}\n]*)\}$/gm)].map(m => ({ sel: m[1].trim(), body: m[2], at: m.index })).filter(r => /border-radius:/.test(r.body));
const weight = sel => [(sel.match(/#/g) ?? []).length, (sel.match(/\./g) ?? []).length];
const matchesAid = sel => sel.split(/(?=\.)/).every(c => ['.demo-caravan', '.demo-aid'].includes(c));

test('FS5-1 an aid marker (class "demo-caravan demo-aid") ends up round: the 50% rule outweighs, or follows, every other radius rule that matches it', () => {
  const on = rules.filter(r => matchesAid(r.sel));
  assert.ok(on.length >= 2, `the caravan rule and the aid rule are both found (${rules.map(r => r.sel).join(' | ')})`);
  const win = on.reduce((a, b) => { const [ai, ac] = weight(a.sel), [bi, bc] = weight(b.sel); return bi > ai || (bi === ai && (bc > ac || (bc === ac && b.at > a.at))) ? b : a; });
  assert.match(win.body, /border-radius:50%/, `the winning rule is ${win.sel}{${win.body.slice(0, 60)}}`);
  assert.ok(/demo-aid/.test(win.sel));
});

test('FS5-2 a trade caravan (class "demo-caravan" alone) stays a rounded square, and the aid marker is still drawn with both classes and a white rim', () => {
  const plain = rules.filter(r => r.sel === '.demo-caravan');
  assert.equal(plain.length, 1);
  assert.match(plain[0].body, /border-radius:3px/);
  assert.match(src, /<div class="demo-caravan demo-aid" data-aid="\$\{c\.id\}"[^\n]*border-color:#fff"/);
  assert.match(src, /<div class="demo-caravan" data-caravan="\$\{c\.id\}"/);
});
