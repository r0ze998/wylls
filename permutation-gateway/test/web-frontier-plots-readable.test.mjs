// p3-plots-phone-readability (2026-12-25): the words of the buildings on tiles (hud/plots.mjs) at 390 px and on the desktop.
// Measured in a browser by screens/plots-readable.screen.mjs (not run in CI). This file holds what makes them readable:
// a row's parts are its own children, so that a phone turns them to a next line whole (they ran out of the row and were
// cut); the map's one-line answer to a press beside the lit tiles fits a phone; a Japanese rate keeps its unit.
// Keyless: no key, no network, no browser.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { setTurnTerms } from '../../permutation-server/web/frontier/clock.mjs';
import * as P from '../../permutation-server/web/frontier/hud/plots.mjs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
const holding = readFileSync(new URL('../../permutation-server/web/frontier/screens/holding.mjs', import.meta.url), 'utf8');
const tile = (n, terrain, parts, more = {}) => ({ p: 0, q: 0, tile: n, terrain, resource: 0, stack: false, level: 1, land: 'home', ...more, parts: { terrain: 0, resource: 0, adjacency: 0, ...parts }, bonus: Object.values(parts).reduce((a, b) => a + b, 0) });
const world = (item, ...tiles) => ({ sample: { plots: true }, buildPick: { item }, plots: { v: 1, village: { p: 0, q: 0, tile: 30 }, plots: [], options: { [item]: tiles } } });
const FARM = tile(31, 0, { terrain: 3, resource: 3, water: 2 }, { resource: 1 });
const QUARRY = tile(31, 3, { terrain: 2 }, { land: 'edge', lift: { Gold: 2, Science: 1 } });
/** The page laid out for a phone held upright, or not. */
const phone = on => { globalThis.matchMedia = q => ({ matches: on && q === '(max-width: 759px)' }); };
/** The parts of the card's first row: `[class, text]`, in order; nothing may stand between them. */
const parts = FS => {
  const inner = /<button [^>]*>([\s\S]*?)<\/button>/.exec(String(P.plotPickCard(FS)))[1];
  const found = [...inner.matchAll(/<(span|strong) class="([^"]+)">([\s\S]*?)<\/\1>/g)];
  assert.equal(inner.replace(/<(span|strong) class="[^"]+">[\s\S]*?<\/\1>/g, '').trim(), '', 'every part is a child of its own');
  return found.map(m => [m[2], m[3]]);
};
afterEach(() => { delete globalThis.matchMedia; setLang('ja'); setTurnTerms(false); });

test('a row of the tile list: the number, its breakdown and each neighbour it lifts are parts of their own', () => {
  setLang('en'); setTurnTerms(true);
  assert.deepEqual(parts(world(2, QUARRY)).slice(-5), [['plot-rate', 'Stone +1.7'], ['plot-sum', ' (1.3 + 0.3 hills)'], ['plot-lift', ' (next door: Gold +0.3/turn'], ['plot-lift', '· Science +0.2/turn)'], ['plot-best', 'Best']]);
  setLang('ja');
  assert.deepEqual(parts(world(2, QUARRY)).slice(-5), [['plot-rate', '石材 +1.7'], ['plot-sum', '（1.3＋丘0.3）'], ['plot-lift', '（となりの建物に 金 +0.3/ターン'], ['plot-lift', '· 科学 +0.2/ターン）'], ['plot-best', 'いちばん良い']]);
  assert.deepEqual(parts(world(2, tile(31, 0, {}))).map(x => x[0]), ['plot-where', 'plot-ground', 'plot-rate', 'plot-best'], 'nothing added: no empty part');
});

test('the rules that turn a row\'s parts to a next line on a phone reach its children only', () => {
  assert.match(css, /#hand-pop\[data-pick="build"\] \.plot-row \{ max-width: 100%; flex-wrap: wrap;/);
  assert.match(css, /#hand-pop\[data-pick="build"\] \.plot-row > \* \{ white-space: nowrap; \}/);
});

test('the longest breakdown stands on two lines on a phone, and says the same', () => {
  setLang('en'); setTurnTerms(true);
  const sum = () => parts(world(0, FARM)).find(x => x[0] === 'plot-sum')[1], whole = ' (2 + 0.5 grassland + 0.5 wheat + 0.3 lake)';
  assert.equal(sum(), whole, 'a desktop: one line');
  phone(true);
  assert.equal(sum(), ' (2 + 0.5 grassland + 0.5 wheat<br> + 0.3 lake)');
  assert.equal(sum().replace('<br>', ''), whole);
  setLang('ja');
  assert.doesNotMatch(sum(), /<br>/, 'the Japanese one is short enough');
});

test('a press beside the lit tiles: a phone, which has no Esc key, is told only what to press', () => {
  phone(false); setLang('ja');
  assert.equal(P.plotMissText(2), '光っているマスを押すと、そこに石切り場を建てます（Esc でやめます）');
  phone(true);
  assert.equal(P.plotMissText(2), '光っているマスを押すと、そこに石切り場を建てます');
  // (the map writes it at 12.5 px on one line with 18 px of plate: a wide letter is 12.5 px)
  for (let item = 0; item < 6; item++) assert.ok([...P.plotMissText(item)].length * 12.5 + 18 <= 390, P.plotMissText(item));
  setLang('en');
  assert.equal(P.plotMissText(2), 'Press a lit tile to build a Quarry there');
  delete globalThis.matchMedia;
  assert.match(P.plotMissText(2), /\(Esc to stop\)$/, 'no window to ask: the full words');
});

test('a Japanese rate keeps its unit on its line, in the Village card and in the "started" notice', () => {
  const FS = world(0, FARM);
  setLang('ja'); setTurnTerms(true);
  // (held between its letters too: Safari ends a line after any of them)
  assert.match(P.unitKept(P.plotBestLine(FS, 0)), /\+3\.3\/\u2060タ\u2060ー\u2060ン$/); assert.match(P.plotPlacedWords(0, FARM), /\+3\.3\/\u2060タ\u2060ー\u2060ン＝/);
  setTurnTerms(false);
  assert.match(P.unitKept(P.plotBestLine(FS, 0)), /\+20\/\u2060時$/); assert.match(P.plotPlacedWords(0, FARM), /\+20\/\u2060時＝/);
  // (the joiners are for the row that is drawn: the build list's spoken label and its title take the line itself)
  assert.match(P.plotBestLine(FS, 0), /\+20\/時$/); assert.match(holding, /\$\{unitKept\(plot\.line\)\}/);
  setLang('en');
  assert.doesNotMatch(P.unitKept(P.plotBestLine(FS, 0)) + P.plotPlacedWords(0, FARM), /\u2060/);
  // (an English rate needs no joiner once the page does not ask for Japanese line breaking: with `strict`, Safari ends a line after its slash)
  assert.match(css, /\n:root:not\(:lang\(ja\)\) \{ line-break: auto; \}\n/); assert.ok(css.indexOf('line-break: strict') < css.indexOf('line-break: auto'), 'after the rule it changes');
});

test('the words ask for nothing outside the game', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/hud/plots.mjs', import.meta.url), 'utf8'), words = [...src.matchAll(/L`([^`]*)`/g)].map(m => m[1]);
  assert.ok(words.length > 50, String(words.length));
  for (const w of words) assert.doesNotMatch(w, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
