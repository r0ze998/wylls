// p3-keephand-phone-readability (2026-12-25): the card "March on a keep" (hud/keephand.mjs renderKeepsPop) is readable on a
// phone (390 px) and a desktop. The layout is measured in a browser by screens/keephand-readable.screen.mjs (not run in
// CI); this file holds the markup and the rules it rests on. Keyless: a made-up store, the page's own pure module.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { renderKeepsPop } from '../../permutation-server/web/frontier/hud/keephand.mjs';

afterEach(() => setLang('ja'));
const css = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const R = { id: 7n, unit: 2, troops: 2999, state: 1, stamina: 120, readyBell: 1, p: 2, q: 0, tile: 20, province: { p: 2, q: 0, resolvedNext: 42, entries: [] } };
const row = (p, q, more = {}) => ({ p, q, tile: 26, holder: 1, troops: 50, route: { hexes: 9, provinces: [0, 1], secs: 900 }, ...more });
const store = (rows, more = {}) => ({ nowBell: 42, citizen: { faction: 0 }, season: { programVersion: 3, conquestParams: { keepBells: 72 } }, holdings: [], provinces: new Map(),
  conquest: { status: 'ready', control: null, keeps: new Map(rows.map(x => [`${x.p},${x.q}`, x])), hostReach: { host: '7', ok: true, rows, unreachable: [] }, ...more } });
const card = (rows, more) => String(renderKeepsPop(store(rows, more), { host: R, name: 'x' }, { head: t => t }));
const text = m => m.replace(/<[^>]*>/g, '');

test('a Japanese word of the card is not broken over two lines: the page\'s own rule for it names the card', () => {
  for (const out of [card([row(12, -3)]), card([])]) assert.doesNotMatch(out, /village-read/, 'no box of its own round what stands under the title');
  const l = css('people/leaders.css').split('\n').filter(x => x.startsWith(':lang(ja) :is(.village-head'));
  assert.equal(l.length, 1); assert.match(l[0], /[ ,]\.hand-pop,/); assert.match(l[0], /word-break: auto-phrase/);
});

test('「そろうまで」, which the phrase breaks part, is held in one piece; the sentence is the same, and English has none', () => {
  const wait = { status: 'loading', hostReach: null }, out = card([], wait);
  assert.match(out, /決着が<span class="nowrap">そろうまで<\/span>（数分）/); assert.match(text(out), /最初のターンの決着がそろうまで（数分）届く砦の一覧は出ません。/);
  assert.match(css('frontier.css'), /\n\.nowrap \{ white-space: nowrap; \}/);
  setLang('en'); assert.doesNotMatch(card([], wait), /class="nowrap"/);
});

test('a row\'s name and its holder may go to a second line where they were cut; the words are the same', () => {
  const rows = [row(12, -3, { demoFort: true }), row(-104, 23, { defend: true, holder: 0, contender: 1, progress: 4 })];
  // (each piece held by itself, `[…]` here: Safari does not end a line at a `<wbr>` inside one `nowrap` box)
  const pieces = m => m.replace(/<span class="nowrap">([^<]*)<\/span>/g, '[$1]');
  const ja = pieces(card(rows));
  assert.match(ja, /<span class="kh-row-demo">デモの目標<\/span> \[フィヨルダル方面・\]<wbr>\[第12輪の州\]<\/strong>/);
  assert.match(ja, /方面・\]<wbr>\[第104輪の州\]<\/strong>/); assert.match(ja, /\[あなたの国が保持 ·\] \[州 -104,23\]<\/span>/);
  setLang('en'); const en = pieces(card(rows));
  assert.match(en, /side, \]<wbr>\[ring 12\]<\/strong>/); assert.match(en, /\[Held by your nation ·\] \[Province -104,23\]<\/span>/);
  for (const box of ['name', 'holder']) { const rule = css('conquest-hand.css').match(new RegExp(`\\n\\.kh-row-${box} \\{([^}]*)\\}`))?.[1]; assert.ok(rule); assert.doesNotMatch(rule, /white-space/, `.kh-row-${box} itself wraps`); }
});

test('on a phone of 375 px or less the odds are not squeezed out by the figures beside them, and at 320 px they have a line of their own', () => {
  const sheet = css('conquest-hand.css'), at = w => { const i = sheet.indexOf(`@container (max-width: ${w}px) { .kh-row {`); assert.ok(i > 0, `${w} px`); return sheet.slice(i, sheet.indexOf('\n', i)); };
  assert.ok(sheet.indexOf('@container (max-width: 679px) { .kh-row {') < sheet.indexOf('@container (max-width: 339px) { .kh-row {'), 'the narrower rule comes later');
  assert.match(at(339), /\.kh-row \{ grid-template-columns: auto minmax\(min-content, 1fr\) max-content; \} \.kh-fig-odds \{ grid-template-columns: 16px minmax\(min-content, 1fr\); \}/);
  assert.match(at(309), /\.kh-row \{ grid-template-columns: minmax\(0, 1fr\) auto; \} \.kh-fig-odds \{ grid-column: 1 \/ -1; order: 1; \}/);
});

test('a province named by its coordinates alone is not parted', () => { assert.match(card([row(0, 0)]), /<span class="nowrap">州 0,0<\/span><\/strong>/); });

test('the coordinates are as clear as the words before them (they were faded to 3.9 : 1)', () => assert.doesNotMatch(card([row(12, -3)]), /kh-coords/));

test('every key of the card takes a finger: a row is 56 px high at least, the other keys are .btn', () => {
  const keys = [...card([row(12, -3)]).matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]); assert.deepEqual(keys, ['kh-row kh-n1 off'], 'the row, held while the made-up host waits');
  assert.match(css('conquest-hand.css'), /\n\.kh-row \{[^}]*min-height: 56px/);
  const src = readFileSync(new URL('../../permutation-server/web/frontier/hud/keephand.mjs', import.meta.url), 'utf8');
  for (const m of src.slice(src.indexOf('export function renderKeepsPop')).matchAll(/<button\b[^>]*?class="([^"]*)"/g)) assert.match(m[1], /^(btn\b|kh-row\b)/);
});
