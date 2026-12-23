// fix-demo-village-bar-desktop-1223 (D-fix-host-bar-desktop-overlap-1223-2): the walletless demo, a desktop under 1400 px,
// a village in hand. The corner HUD's rule (frontier.css) lifts the village bar by `--corner-rail`, the left column's
// height, and under 1400 px another rule already stands the column above the bar's rows. demo/src/goalhud.mjs measured
// the column while it was hidden under the bar (`visibility: hidden`: its box keeps its height, 384 px), so both were
// lifted and the bar lay on "While you wait" (1024x768 EN: the bar at y 187-364 over the panel's 183-454, the strip of
// marks over the goal card). `cornerRail` now gives 0 for a hidden column under 1400 px, as the live page's
// hud/livehud.mjs does; from 1400 px the column keeps the screen's foot, and the bar still stands above it.
// Checked in a browser over the built demo by evidence/fix-demo-village-bar-desktop-1223/scripts/demo-probe.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cornerRail } from '../demo/src/goalhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const hud = src('../demo/src/goalhud.mjs');
const css = src('../../permutation-server/web/frontier/frontier.css');

const rail = height => ({ getBoundingClientRect: () => ({ height }) });
const view = (visibility, width) => ({
  getComputedStyle: () => ({ visibility }),
  matchMedia: q => { const m = q.match(/^\(max-width: (\d+)px\)$/); assert.ok(m, `a max-width query (${q})`); return { matches: width <= Number(m[1]) }; },
});

test('a hidden column lifts nothing under 1400 px; a shown one lifts the bar by its height', () => {
  for (const w of [760, 1024, 1280, 1366, 1399]) {
    assert.equal(cornerRail(rail(384), view('hidden', w)), 0, `${w} px, a village in hand: the column is hidden`);
    assert.equal(cornerRail(rail(383.2), view('visible', w)), 384, `${w} px: the column is shown (rounded up)`);
  }
});

test('from 1400 px the hidden column still holds "While you wait" at the screen\'s foot: the bar stands above it', () => {
  for (const w of [1400, 1440, 1920]) {
    assert.equal(cornerRail(rail(384), view('hidden', w)), 384, `${w} px`);
    assert.equal(cornerRail(rail(365), view('visible', w)), 365, `${w} px`);
  }
});

test('no column, a column with no box, a page with no style reading: 0, or the height as before', () => {
  assert.equal(cornerRail(null, view('visible', 1024)), 0);
  assert.equal(cornerRail({}, view('visible', 1024)), 0);
  assert.equal(cornerRail(rail(0), view('hidden', 1024)), 0);
  assert.equal(cornerRail(rail(NaN), view('visible', 1024)), 0);
  assert.equal(cornerRail(rail(120), {}), 120, 'nothing to ask: the measured height');
});

test('the page uses it, and the stylesheet rules it stands on are still there', () => {
  assert.match(hud, /setProperty\?\.\('--corner-rail', `\$\{cornerRail\(rail0\)\}px`\)/);
  assert.doesNotMatch(hud, /'--corner-rail', `\$\{Math\.ceil\(rail0/);
  // the corner HUD lifts the bar by the length
  assert.match(css, /bottom: calc\(var\(--edge\) \+ var\(--corner-rail, 0px\) \+ 8px\);/);
  // a village in hand hides the column, "While you wait" stays
  assert.match(css, /body\[data-hand="village"\] \.rail \{ visibility: hidden; \}/);
  assert.match(css, /body\[data-hand="village"\] \.rail \.waitp \{ visibility: visible; \}/);
  // under 1400 px the column stands above the bar's rows: the bound `cornerRail` asks for
  const at = css.indexOf('@media (min-width: 760px) and (max-width: 1399px) {');
  assert.ok(at > 0);
  assert.match(css.slice(at, at + 1600), /body\[data-hand="village"\] :is\(\.rail, \.minimap, \.map-tools\), body\[data-hand="host"\] :is\(\.rail, \.minimap, \.map-tools\) \{ bottom: calc\(var\(--hand-h, 118px\) \+ 2 \* var\(--edge\)\); \}/);
  assert.match(hud, /matchMedia\?\.\('\(max-width: 1399px\)'\)/);
});

test('no player text in the helper (no wallet / connect / sign-up words either)', () => {
  const at = hud.indexOf('export function cornerRail(');
  const body = hud.slice(at, hud.indexOf('\n}\n', at));
  assert.doesNotMatch(body, /\bL`|lang\(\)|wallet|connect|sign[ -]?up/i);
});
