// fix-picker (D-verify-pr695-8, reports/verify-pr695.md): the nation picker's confirm line showed the looked-at nation's
// line by `display` — a longer line (EN 1440x900 Ember: its castle-only line) made the sheet, held to the screen's foot,
// grow; the banners rose from under the pointer and a click on Ember's lower half landed on the confirm line (three
// clicks, nothing chosen). The six lines and the "choose a banner" line now lie in ONE grid cell and the ones not shown
// are hidden by `visibility`: the cell is always as tall as the longest, so nothing moves when a banner is looked at or
// chosen. The browser side is fix-b1-picker-check.mjs B4 (every banner, nine points, every choice).
// A plain source test: the stylesheets only (no page module, no key).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = strip(read('../../permutation-server/web/frontier/frontier.css'));
const LEADERS = strip(read('../../permutation-server/web/frontier/people/leaders.css'));
const PHONE = read('../demo/src/phonelayout.mjs');
/** every `selector { body }` of a stylesheet whose selector list has a selector ENDING in the confirm line's item */
const itemRules = css => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }))
  .filter(r => r.sel.split(',').some(s => /\.nc-item(?:\.nc-def)?(?:\[data-n="\d"\])?(?::not\(\[data-n\]\))?\s*$/.test(s.trim())));

test('fix-picker: the confirm line\'s seven lines share one cell and are hidden by visibility, never by display', () => {
  const rules = itemRules(CSS);
  const base = rules.find(r => r.sel === '.nc-item');
  assert.ok(base, 'the .nc-item rule');
  assert.match(base.body, /grid-area:\s*1\s*\/\s*1\b/, 'every line in the one cell of .nc-what');
  assert.match(base.body, /visibility:\s*hidden\b/, 'a line not shown is hidden, and keeps its height');
  assert.match(base.body, /display:\s*flex\b/);
  assert.match(CSS, /\.nc-what\s*\{[^}]*display:\s*grid\b/, '.nc-what is the grid the lines are stacked in');
  // the shown line: the default (chosen / "choose a banner"), or the looked-at nation's
  assert.match(CSS, /\.nc-item\.nc-def\s*\{\s*visibility:\s*visible;\s*\}/);
  const looked = rules.filter(r => /#panel\[data-look="\d"\] \.nc-item\[data-n="\d"\]/.test(r.sel));
  assert.equal(looked.flatMap(r => r.sel.match(/#panel\[data-look="(\d)"\] \.nc-item\[data-n="\1"\]/g) ?? []).length, 6, 'one rule per nation');
  for (const r of looked) assert.match(r.body, /^\s*visibility:\s*visible;\s*$/);
  // no stylesheet takes a line out of the layout (that is what moved the banners): frontier.css, leaders.css, the demo's sideways layout
  for (const [name, css] of [['frontier.css', CSS], ['leaders.css', LEADERS], ['phonelayout.mjs', PHONE]]) {
    const bad = itemRules(css).filter(r => /display:\s*none\b/.test(r.body));
    assert.deepEqual(bad.map(r => r.sel), [], `${name}: no .nc-item rule with display: none`);
  }
});

test('fix-picker: a hidden line takes no press (#677 LP85-1 kept: the figure is a picture)', () => {
  // visibility: hidden takes the line out of hit testing and of the accessibility tree; the figure keeps its own rule
  assert.match(LEADERS, /\.nc-fig\s*\{\s*pointer-events:\s*none;\s*\}/);
  // nothing inside a line turns visibility back on (it would show, and take presses, in a hidden line)
  for (const [name, css] of [['frontier.css', CSS], ['leaders.css', LEADERS]]) {
    const back = [...css.matchAll(/([^{}]+)\{([^{}]*visibility:\s*visible[^{}]*)\}/g)].map(m => m[1].trim()).filter(s => /\.nc-(?!item\b|def\b)[a-z-]+/.test(s));
    assert.deepEqual(back, [], `${name}: no part of a line sets visibility: visible`);
  }
});
