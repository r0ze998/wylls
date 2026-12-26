// chart-wording (owner r0ze 2026-12-17 10:23, Q-DM1217-1 (a); the words: Q-CW-1): the walletless demo's REGIONAL camera
// (infinite-zoomout #719, map/camera.mjs REGION, demo/src/camera-start.mjs) has no world chart 「全体図」 — no World key,
// M and the March card's far way zoom out as far as the camera goes. Where it no longer opens, no word promises it; where
// it still opens (every page without the regional camera: local, devnet, the herald's pages), every word stays as it was.
// Fails on main (b71264ca3): hud/hand.mjs had no farChartWord and said 「全体図から選ぶ」 under the regional camera too,
// the map's spoken name kept 「M で全体図」 on the demo's pages, and the phone strip said 全体図 / World chart.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setRegionalCamera } from '../../permutation-server/web/frontier/map/camera.mjs';
import { farChartWord } from '../../permutation-server/web/frontier/hud/hand.mjs';
import { MAP_TOOLS, FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { setLang, EN } from '../../permutation-server/web/lang.mjs';
import { TEXT } from '../demo/src/phonelayout.mjs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const CHART = /全体図|world chart/i;
afterEach(() => { setRegionalCamera(false); setLang('ja'); });

test('the March card\'s zoom-out way promises no world chart under the regional camera, and is unchanged elsewhere', () => {
  setRegionalCamera(false);
  assert.equal(farChartWord(), '全体図から選ぶ');
  setLang('en'); assert.equal(farChartWord(), 'Choose on the world chart'); setLang('ja');
  setRegionalCamera(true);
  assert.equal(farChartWord(), '引いて選ぶ');
  setLang('en'); assert.equal(farChartWord(), 'Zoom out to choose');
  assert.doesNotMatch(farChartWord(), CHART);
  // the card itself reads the word through farChartWord (no other 全体図 left in the march card)
  const src = read('../../permutation-server/web/frontier/hud/hand.mjs');
  assert.match(src, /data-how="chart">\$\{icon\('chart'\)\}\$\{farChartWord\(\)\}<\/button>/);
});

test('the World key (where it still exists) keeps its words', () => {
  const chart = MAP_TOOLS.find(t => t.id === 'chart');
  assert.equal(chart.label(), '全体図を見る');
  assert.equal(chart.text(), '全体図');
});

/** A stub DOM element: attributes, children, events (enough for FrontierMap.mountTools). */
function el(tag, doc) {
  const a = new Map(), kids = [];
  return { tag, ownerDocument: doc, dataset: {}, className: '', title: '', textContent: '', children: kids, parentElement: null,
    setAttribute: (k, v) => a.set(k, String(v)), getAttribute: k => (a.has(k) ? a.get(k) : null), removeAttribute: k => a.delete(k), hasAttribute: k => a.has(k),
    append(...n) { kids.push(...n); }, after() {}, addEventListener() {}, querySelector: () => null };
}
/** The page's canvas as index.html / practice.html write it, the map's buttons mounted after it. */
function mounted(label) {
  const doc = { createElement: t => el(t, doc) };
  const canvas = el('canvas', doc);
  canvas.parentElement = el('div', doc);
  canvas.setAttribute('aria-label', label); canvas.setAttribute('data-i18n-attr', 'aria-label');
  const map = Object.create(FrontierMap.prototype);
  map.canvas = canvas; map.chartOn = () => false;
  map.mountTools();
  return { canvas, tools: map.tools, map };
}
const pageLabel = page => readFileSync(new URL(`../../permutation-server/web/frontier/${page}.html`, import.meta.url), 'utf8').match(/<canvas id="frontier-map"[^>]*aria-label="([^"]*)"/)[1];

test('the map\'s spoken name says what M does under the regional camera (JA + EN), and is the page\'s own elsewhere', () => {
  for (const page of ['index', 'practice', 'spectate']) {
    const label = pageLabel(page);
    assert.ok(label.includes('M で全体図'), `${page}.html keeps 「M で全体図」 (on the herald's pages the World chart still opens)`);
    // no regional camera: the page's label and its data-i18n-attr stay
    setRegionalCamera(false);
    let m = mounted(label);
    assert.equal(m.canvas.getAttribute('aria-label'), label); assert.equal(m.canvas.getAttribute('data-i18n-attr'), 'aria-label');
    assert.equal(m.tools.children.map(b => b.dataset.map).join('/'), 'in/out/home/chart');
    m.map.unlang?.();
    // the regional camera: the map names itself, without the chart, with H where the page offers H
    setRegionalCamera(true);
    m = mounted(label);
    const ja = m.canvas.getAttribute('aria-label');
    assert.equal(ja, label.replace('M で全体図', 'M でいちばん遠くまで引く'), page);
    assert.equal(m.canvas.getAttribute('data-i18n-attr'), null, `${page}: the code names the map now, not the static pass`);
    assert.equal(m.tools.children.map(b => b.dataset.map).join('/'), 'in/out/home');
    setLang('en');
    const en = m.canvas.getAttribute('aria-label');
    assert.equal(en, EN[ja], `${page}: the English follows a language switch`);
    assert.match(en, /M zooms out as far as it goes/);
    assert.equal(/H goes to your village/.test(en), label.includes('H で'), page);
    for (const x of [ja, en]) assert.doesNotMatch(x, CHART, page);
    m.map.unlang?.();
    // a page already switched to English before the map was made (the static pass ran first) keeps its H
    setRegionalCamera(true);
    const e2 = mounted(EN[label]).canvas.getAttribute('aria-label');
    assert.equal(e2, en, `${page}: made after the static pass in English`);
    setLang('ja');
  }
});

test('the phone strip\'s zoom-out button (PHONE_LAYOUT.march (a)) promises no world chart', () => {
  assert.equal(TEXT.ja.chart, '遠くまで引く');
  assert.equal(TEXT.en.chart, 'Zoom out');
  for (const l of ['ja', 'en']) assert.doesNotMatch(TEXT[l].chart, CHART);
});
