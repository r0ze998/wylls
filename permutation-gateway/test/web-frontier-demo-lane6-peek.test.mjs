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
