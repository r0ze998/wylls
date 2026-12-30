// The order card at its lowest on a phone still shows where the march can go (lane 6, playtest problem 2 of 2026-12-26).
// Its body is folded away there; with no destination chosen yet it held the only choices there are, and nothing said so.
// The layout is measured in a browser by screens/march-peek.screen.mjs (not run in CI); this file holds the markup and the
// rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), card = web('hud/marchcard.mjs');
const PEEK = '.panel[data-sheet="peek"]';
const rule = sel => { const at = css.indexOf(`\n  ${sel} {`); assert.ok(at >= 0, sel); return { at, body: css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)) }; };

test('without a destination the nearby places stay, with their heading, in one row; everything else of the body is folded', () => {
  // the markup: the heading right before the list, both direct children of the body of the card without a destination
  const empty = /<section class="order order-empty [^"]*"[^>]*><div class="order-body" data-scroll="order">([\s\S]*?)<\/div>\n/.exec(card);
  assert.ok(empty && /\n\s*\$\{quickList\}\n/.test(empty[1]), 'the list is a direct part of the body');
  assert.match(card, /const quickList = quick\.length \? html`\$\{label\(html`\$\{L`近くの行き先`\} \(\$\{fmtNum\(quick\.length\)\}\)`\)\}<ul class="quick-dest">/);
  // the rules, in the order that lets the second win over the first
  const folded = rule(`${PEEK} .order-body`), open = rule(`${PEEK} .order-empty .order-body`), others = rule(`${PEEK} .order-empty .order-body > :not(.quick-dest, :has(+ .quick-dest))`), row = rule(`${PEEK} .order-empty .quick-dest`);
  assert.match(folded.body, /display: none/);
  assert.match(open.body, /display: block/);
  assert.match(others.body, /display: none/);
  assert.ok(folded.at < open.at);
  assert.match(row.body, /display: grid; grid-auto-flow: column; grid-auto-columns: max-content/, 'each place as wide as its words');
  assert.match(row.body, /overflow-x: auto/);
  // …and the foot's two lines share one, so that the map keeps its room
  assert.match(rule(`${PEEK} .order-empty .order-foot`).body, /display: flex/);
});

test('an order with a destination is folded at the peek as before: its foot sums it up', () => {
  assert.equal([...css.matchAll(/\.panel\[data-sheet="peek"\] [^{]*\.order-body[^{]*\{/g)].filter(m => !m[0].includes('.order-empty')).length, 1);
});

// (launch-lane7, 2026-12-30) A phone held sideways, 667 x 375: half of the window did not hold the row and the foot, and the foot lay over the lower half of the places' keys: a finger in the middle
// of one chose nothing. Raised, the card's body was 4 px high. Measured on the page by the low windows of screens/march-peek.screen.mjs; the rules it rests on:
test('held sideways the foot is one key beside the places, at every height of the sheet, and only where there are places', () => {
  const uplift = web('uplift.css').replace(/\/\*[\s\S]*?\*\//g, ''), CARD = '#panel-body > .order-empty:has(.quick-dest)', at = uplift.indexOf(`\n  ${CARD} {`), from = uplift.lastIndexOf('\n@media', at), end = uplift.indexOf('\n}', at);
  assert.ok(at > 0); assert.equal(uplift.slice(from, uplift.indexOf('{', from)).trim(), '@media (max-width: 759px) and (max-height: 480px)');
  const own = uplift.slice(uplift.indexOf('{', from) + 1, end).trim().split('\n').map(l => l.trim());
  assert.deepEqual(own, [`${CARD} { flex-direction: row; gap: 8px; }`, `${CARD} > .order-body { flex: 1 1 0; min-width: 0; }`, `${CARD} > .order-foot { flex: none; align-self: end; padding-top: 0; border-top: 0; }`, `${CARD} > .order-foot > .order-sum { display: none; }`]);
  // (they are as heavy as the sheet's own rules of a body and a foot, and win by coming later: the page loads uplift.css after frontier.css)
  const sheet = web('index.html'); assert.ok(sheet.indexOf('href="frontier.css"') > 0 && sheet.indexOf('href="frontier.css"') < sheet.indexOf('href="uplift.css"'));
  assert.equal(uplift.split('.order-empty').length - 1, 4, 'nothing else moves this card');
});
