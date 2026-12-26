// p3-onboarding-phone-objective (2026-12-25): the guide's card and its repeat in the village drawer keep 44 px presses on a
// wide screen too, and the step's own button stands clear of the list under it. Measured in the browser by
// demo/onboarding-card-check.mjs (not run in CI); this file holds the rules and the markup they need. Keyless: it reads
// source files as text and imports none of the page's modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), card = web('screens/onboarding.mjs');
const PRESSES = ':is(.onboarding, .ob-repeat) .actions .btn { min-height: 44px; }', GAP = '.onboarding > .actions + .checklist { margin-top: var(--s2); }';

test('the card\'s presses are 44 px at every width: the rule stands outside any media query', () => {
  for (const r of [PRESSES, GAP]) {
    const at = css.indexOf(r); assert.ok(at > 0, `no rule: ${r}`);
    const before = css.slice(0, at);
    assert.equal(before.split('{').length, before.split('}').length, `inside a block: ${r}`);
  }
  assert.match(css, /--target: 44px/, 'the phone\'s own size of a press');
});

test('no other rule makes a press of the card shorter', () => {
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\.(onboarding|ob-repeat|ck-foot)\b/.test(sel) || !/\.btn|button/.test(sel)) continue;
    const h = /(?:^|[\s;])(?:min-|max-)?height:\s*(\d+)px/.exec(body);
    if (h) assert.ok(Number(h[1]) >= 44, `${sel.trim()} { ${body.trim()} }`);
  }
});

test('the markup the rules hold on to: the step\'s press, then the list, then Skip and Close', () => {
  assert.match(card, /<div class="actions">\$\{goButton\(o\.go, 'primary'\)\}<\/div>` : ''\}\s*<ol class="checklist">/);
  assert.match(card, /<div class="actions ck-foot">\s*<button type="button" class="btn small quiet" data-act="ob-skip"[^\n]*\n\s*<button type="button" class="btn small quiet" data-act="ob-dismiss">/);
  assert.match(card, /<section class="vcard onboarding" aria-labelledby="ob-title">/);
  assert.match(card, /<section class="vcard ob-repeat"[\s\S]*?<div class="actions">\$\{goButton\(o\.go, 'primary'\)\}<\/div>/);
});
