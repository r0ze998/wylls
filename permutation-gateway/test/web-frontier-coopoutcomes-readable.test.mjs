// p3-coopoutcomes-phone-readability (2026-12-25): the card 「称号と記録」 (hud/coopoutcomes.mjs) is readable on a phone
// (390 px) and in the desktop's corner sheet. The layout is measured in a browser by
// screens/coopoutcomes-readable.screen.mjs (not run in CI); this file holds the markup and the stylesheet rules it rests on.
// Keyless: a FIXTURE answer only, no network, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, SHOWN } from '../../permutation-server/web/frontier/hud/coopoutcomes.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = sel => css.split('\n').find(l => l.startsWith(`${sel} {`)) ?? '';
const FS = { season: { seasonId: 7n }, citizen: { faction: 1 } };
const entry = i => ({ id: `t${i}`, goal: 'P-raider', at: 100 - i, subject: { kind: 'actor', id: `tag:${i}`, nation: 'n1' }, title: { ja: '他国の隊商を襲った者', en: 'Raider' }, reason: { ja: '奪った', en: 'Took' } });
const card = n => String(render(FS, { read: 'ok', outcomes: { ruleset: { variant: 'B' }, season: { seasonId: '7' }, undecided: 1, entries: Array.from({ length: n }, (_, i) => entry(i)) } }));
const unread = () => String(render(FS, { read: 'unread', code: 'NoSeason' }));

test('Japanese words are not broken over two lines: the card has the class with that one rule, read or not', () => {
  for (const h of [card(0), card(1), unread()]) assert.match(h, /^<section class="vcard coop-titles village-read"/);
  const l = web('people/leaders.css').split('\n').filter(x => x.includes('.village-read'));
  assert.equal(l.length, 1, 'no other rule comes with the class');
  assert.match(l[0], /^:lang\(ja\) :is\([^)]*\.village-read\b[^)]*\) \{ word-break: auto-phrase; \}/);
  assert.doesNotMatch(css, /\.village-read\b/);
});

test('the mark of the viewer\'s nation stays on one line', () => {
  assert.match(card(1), /<span class="mine-mark nowrap">/);
  assert.match(rule('.nowrap'), /white-space: nowrap/);
});

test('the fold of earlier titles shows the arrow every other fold has, and is a 44 px key on a phone', () => {
  assert.doesNotMatch(card(SHOWN), /<details/);
  assert.match(card(SHOWN + 1), /<summary><span class="fold-sum">[^<]+<\/span><svg class="ic fold-mark" aria-hidden="true" focusable="false"><use href="art\/ui\/icons\.svg#chevron"\/><\/svg><\/summary>/);
  // (as screens/parts.mjs draws it; read, not imported: that module reaches code this key-free test has no use for)
  assert.match(web('screens/parts.mjs'), /<summary><span class="fold-sum">\$\{summary\}<\/span>\$\{icon\('chevron', 'fold-mark'\)\}<\/summary>/);
  assert.match(web('art/ui/icons.svg'), /<symbol id="chevron"/);
  assert.match(css, /--target: 44px/); assert.match(rule('.fold > summary'), /min-height: var\(--target\)/);
});

test('a turn\'s stamp is written in an ink that stands out from the paper (4.5:1)', () => {
  assert.match(card(1), /<h4 class="chron-stamp"><span class="muted">[^<]+<\/span><\/h4>/);
  assert.match(rule('.muted'), /color: var\(--ink-2\)/);
  const hex = n => new RegExp(`--${n}: #([0-9a-f]{6})`).exec(css)[1].match(/../g).map(x => parseInt(x, 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  const lum = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
  // (the darkest paper the browser check met: --brass-lo was 4.28 there; on the plain --paper the ink keeps a wide margin)
  assert.ok((lum(hex('paper')) + .05) / (lum(hex('ink-2')) + .05) > 6);
});

test('no style attribute: the page\'s CSP (style-src \'self\') would drop it', () => {
  assert.doesNotMatch(card(SHOWN + 1) + unread(), /\sstyle=/);
});

test('the browser check draws every title there is, in the evaluator\'s own words: its copy is workstream 15\'s table, no more and no less', () => {
  // (read as text: no code outside workstreams/ imports the evaluator, workstreams/15-coop-outcomes/test/live.test.mjs)
  const copy = JSON.parse(readFileSync(new URL('fixtures/frontier/coop-titles.json', import.meta.url), 'utf8'));
  const live = readFileSync(new URL('../../workstreams/15-coop-outcomes/src/live.mjs', import.meta.url), 'utf8');
  const table = live.slice(live.indexOf('export const TITLES'), live.indexOf('\n});', live.indexOf('export const TITLES'))), q = s => s.replaceAll("'", "\\'");
  for (const [goal, t] of Object.entries(copy)) assert.ok(table.includes(`\n  '${goal}': {\n    title: { ja: '${q(t.title.ja)}', en: '${q(t.title.en)}' },\n    reason: { ja: '${q(t.reason.ja)}', en: '${q(t.reason.en)}' },\n  },`), goal);
  assert.deepEqual([...table.matchAll(/^  '([^']+)': \{$/gm)].map(m => m[1]), Object.keys(copy));
});
