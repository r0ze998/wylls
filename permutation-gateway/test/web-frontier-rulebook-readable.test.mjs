// p3-rulebook-phone-readability (2026-12-25): the numbers of hud/rulebook.mjs where a player reads them — the village
// drawer's build rows (screens/holding.mjs) and the hand's build and promotion cards (hud/hand.mjs). Measured in a browser,
// at the ends of every table, by screens/rulebook-readable.screen.mjs (not run in CI); this file holds the markup and the
// rules that make it so. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), book = web('hud/rulebook.mjs'), hand = web('hud/hand.mjs'), drawer = web('screens/holding.mjs'), parts = web('hud/orderparts.mjs');
/** Every rule as [selector, declarations]; the bodies of every phone block (`max-width: 759px`), one after the other; what is outside them. */
const rulesOf = text => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const PHONE = /@media \(max-width: 759px\) \{((?:[^{}]|\{[^{}]*\})*)\}/g;
const phone = rulesOf([...css.matchAll(PHONE)].map(m => m[1]).join('\n')), wide = rulesOf(css.replace(PHONE, ''));
const own = (rules, sel) => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');

test('the rulebook gives numbers only: it writes no word and no markup of its own', () => {
  const code = book.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /html`|\bLh?`|innerHTML|class="|document\b/);
  assert.doesNotMatch(code, /[\u3040-\u30ff\u4e00-\u9fff]/);
});

test('a price is a mark and its figure, held together, the figure grouped by thousands; what is short is underlined, not told by colour alone', () => {
  assert.match(parts, /class="cost-i\$\{short \? ' cost-short' : ''\}" aria-hidden="true">\$\{icon\([^\n]*\)\}<span class="num">\$\{fmtNum\(c\)\}<\/span><\/span>/);
  assert.match(own(wide, '.cost-i'), /display: inline-flex/);
  assert.match(own(wide, '.cost-short'), /text-decoration: underline/);
  for (const [src, name] of [[hand, 'the build list'], [drawer, 'the drawer']]) assert.match(src, /costChips\((o|c)\.cost, (m\.)?have\)/, name);
});

test("a build row of the drawer gives its words the row's width, on lines of their own, beside its key", () => {
  assert.match(own(wide, '.build-row'), /display: grid; grid-template-columns: auto minmax\(0, 1fr\) auto/);
  for (const s of ['.br-main', '.br-meta']) assert.match(own(wide, s), /grid-column: 2; display: flex; flex-wrap: wrap/, s);
  assert.match(own(wide, '.br-short'), /grid-column: 2/);
  assert.match(own(wide, '.br-go'), /grid-column: 3/);
});

test('on a phone the build list is a row for each building, at least 44 px high, its words in a column that can give way', () => {
  assert.match(own(phone, '.fan'), /grid-template-columns: 1fr/);
  const d = own(phone, '.fan-tok');
  assert.match(d, /grid-template-columns: 36px minmax\(0, 1fr\) auto/);
  assert.ok(Number(/min-height: (\d+)px/.exec(d)[1]) >= 44);
});

// On a desktop the faults below stand on main. Their rules belong in frontier.css (closed to this change): the screen check
// names them (LEFT) and sees them go under WANTED. Take `todo` away when they land.
test('on a desktop a long name and its number ("Lumber camp no. 2") stay inside their token', { todo: 'frontier.css: .fan-tok needs one column of minmax(0, 1fr), .fan-name must wrap' }, () => {
  assert.match(own(wide, '.fan-tok'), /grid-template-columns: minmax\(0, 1fr\)/);
  assert.doesNotMatch(wide.filter(([s]) => s === '.fan-name').at(-1)[1], /white-space: nowrap/);
});
test('on the arc over the village a queue of three does not run under the tokens beside it', { todo: 'frontier.css: the .pop-queue of the arc must wrap within 396 px' }, () => {
  assert.doesNotMatch(wide.filter(([s]) => s === '.hand-pop[data-mode="fan"] .pop-queue').at(-1)[1], /flex-wrap: nowrap/);
});
