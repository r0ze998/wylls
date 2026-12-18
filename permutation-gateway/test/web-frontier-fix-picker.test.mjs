// fix-picker (D-verify-pr695-8, reports/verify-pr695.md): the nation picker's confirm line showed the looked-at nation's
// line in the flow — a longer line (EN 1440x900 Ember: its castle-only line) made the sheet, held to the screen's foot,
// grow; the banners rose from under the pointer and a click on Ember's lower half landed on the confirm line (three
// clicks, nothing chosen; a phone's first tap on Ember too). Now, while a banner that is not the chosen one is looked at,
// the default line (the chosen nation's, or "choose a banner") keeps its place, hidden, and the looked-at line takes no
// height and no press: nothing moves until a banner is chosen. The browser side is fix-b1-picker-check.mjs B4 (every
// banner, nine points, every choice). A plain source test: the stylesheets only (no page module, no key).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = strip(read('../../permutation-server/web/frontier/frontier.css'));
const LEADERS = strip(read('../../permutation-server/web/frontier/people/leaders.css'));
const PHONE = read('../demo/src/phonelayout.mjs');
const rules = css => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2].trim() }));
const body = sel => rules(CSS).find(r => r.sel === sel)?.body ?? null;
const LOOKS = '#panel:is([data-look="0"], [data-look="1"], [data-look="2"], [data-look="3"], [data-look="4"], [data-look="5"])';

test('fix-picker: a looked-at banner\'s line takes no height — the default line holds the cell, hidden', () => {
  assert.match(CSS, /\.nc-what\s*\{[^}]*display:\s*grid\b/, '.nc-what is a grid');
  assert.match(body('.nc-item') ?? '', /grid-area:\s*1\s*\/\s*1\b/, 'every line in the one cell of .nc-what');
  // the default line (the chosen nation's, or "choose a banner") stays in the flow while another banner is looked at:
  // hidden by visibility, never by display (main: display: none — the cell took the looked-at line's height)
  const def = body(`${LOOKS} .nc-item.nc-def`);
  assert.ok(def !== null, 'the rule for the default line while a banner is looked at');
  assert.match(def, /^visibility:\s*hidden;$/);
  assert.doesNotMatch(def, /display/);
  // the looked-at line: shown — and, when it is not the chosen nation's, out of the cell's height, on its foot, no press
  const looked = rules(CSS).find(r => (r.sel.match(/#panel\[data-look="(\d)"\] \.nc-item\[data-n="\1"\]/g) ?? []).length === 6);
  assert.ok(looked, 'one rule for the six looked-at lines');
  assert.match(looked.body, /display:\s*flex\b/); assert.match(looked.body, /visibility:\s*visible\b/);
  const over = body('.nc-item[data-n]:not(.nc-def)');
  assert.ok(over !== null, 'the rule for a looked-at line that is not the chosen one');
  for (const want of [/(?:^|;\s*)height:\s*0\b/, /min-height:\s*0\b/, /align-self:\s*end\b/, /align-items:\s*flex-end\b/, /pointer-events:\s*none\b/]) assert.match(over, want);
  assert.doesNotMatch(over, /position:/, 'not positioned: the leader\'s face stays placed against the plate (leaders.css)');
  // its words stand on their own ground where they rise over the banners (readable)
  assert.match(body('.nc-item[data-n]:not(.nc-def) > .nc-text') ?? '', /background:\s*var\(--plate-bg\)/);
  // the order matters (equal weight: the later rule wins): default hidden, then the looked-at line shown — so a chosen
  // nation's own line (nc-def AND looked at) is shown, in the flow
  assert.ok(CSS.indexOf(`${LOOKS} .nc-item.nc-def`) < CSS.indexOf('#panel[data-look="0"] .nc-item[data-n="0"]'));
});

test('fix-picker: no other stylesheet sizes or shows the confirm line\'s items; #677 LP85-1 kept', () => {
  const item = /\.nc-item(?:\.nc-def)?(?:\[data-n(?:="\d")?\])?(?::not\([^)]*\))?$/;
  for (const [name, css] of [['leaders.css', LEADERS], ['phonelayout.mjs', PHONE]]) {
    const bad = rules(css).filter(r => r.sel.split(',').some(s => item.test(s.trim())) && /(?:^|[;\s])(?:display|height|min-height|visibility|pointer-events)\s*:/.test(r.body));
    assert.deepEqual(bad.map(r => r.sel), [], `${name}: no rule on .nc-item itself for display / height / visibility / pointer-events`);
  }
  // (#677, LP85-1) the figure is a picture and takes no press; sideways the banners stand over the confirm line
  assert.match(LEADERS, /\.nc-fig\s*\{\s*pointer-events:\s*none;\s*\}/);
  assert.match(LEADERS, /\.banners\s*\{\s*position:\s*relative;\s*z-index:\s*3;\s*\}/);
});
