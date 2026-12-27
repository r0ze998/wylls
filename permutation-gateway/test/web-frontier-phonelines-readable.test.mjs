// p3-phonelines-phone-readability (2026-12-25): a phone's notice during play (hud/phonelines.mjs) is in sight. It lay
// behind the village bar on a phone held sideways (667 x 375) and, behind a card or a sheet, left after 4 s unread. The page
// itself is measured in a browser by screens/phonelines-readable.screen.mjs (not run in CI); this file holds the rule of the
// place and what the wait rests on. Key-free: it runs the module's one pure rule and reads the rest as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sideLift } from '../../permutation-server/web/frontier/hud/phonelines.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const lines = web('hud/phonelines.mjs'), css = web('frontier.css'), index = web('index.html');
// (measured at 667 x 375: the notice's own place, the foot of the turn dial's bell, the foot of the top bar)
const at = { top: 162, under: 96, head: 52 };

test('a notice that is clear of the bar and the sheet keeps the stylesheet\'s place', () => {
  assert.equal(sideLift({ ...at, h: 50, low: 588 }), null);
  assert.equal(sideLift({ ...at, h: 50, low: 212 }), null, 'its foot on the bar\'s top');
});

test('a line that meets the village bar or the resting sheet ends 8 px above it, under the dial', () => {
  assert.deepEqual(sideLift({ ...at, h: 50, low: 158 }), { y: 100, beside: false, cap: 0 }, '667 x 375, the village bar');
  assert.deepEqual(sideLift({ ...at, h: 50, low: 203 }), { y: 145, beside: false, cap: 0 }, '667 x 375, the resting sheet');
});

test('with no room under the dial it stands beside it, never over the top bar nor under the bar', () => {
  assert.deepEqual(sideLift({ ...at, h: 50, low: 103 }), { y: 52, beside: true, cap: 0 }, '568 x 320, a line');
  assert.deepEqual(sideLift({ ...at, h: 132, low: 158 }), { y: 52, beside: true, cap: 106 }, '667 x 375, an opened card: it scrolls inside');
  assert.equal(sideLift({ ...at, h: 50, low: 90 }), null, 'not even a finger\'s 44 px: it waits');
  for (let low = 60; low < 375; low++) for (const h of [50, 112, 132, 180]) {
    const p = sideLift({ ...at, h, low }); if (!p) continue;
    const shown = p.cap || h;
    assert.ok(p.y >= at.head && p.y + shown <= low && shown >= 44 && (p.beside || p.y >= at.under), JSON.stringify({ low, h, p }));
  }
});

test('while a sheet, the bar or a card lies over it a line\'s time stands still', () => {
  assert.match(lines, /const COVERS = '#panel, #hand, #hand-pop';/);
  assert.match(lines, /, busy = [^;\n]*\|\| covered\(first, doc\);/);
  for (const id of ['panel', 'hand', 'hand-pop']) assert.ok(index.includes(`id="${id}"`) || web('app.mjs').includes(`'${id}'`), `#${id} is still the page's`);
});

test('it is placed on the live map only, sideways with the sheet layout, before its time is counted; no stylesheet of its own', () => {
  assert.match(lines, /PAGE_FS\.sample\?\.demo \|\| !globalThis\.matchMedia\?\.\(SIDE_SHEET\)\.matches/, 'the demo places its own (phonelayout.mjs placeNotices)');
  const pass = lines.slice(lines.indexOf('export function lineToasts('));
  assert.ok(pass.indexOf('placeSide(feed, first, doc, on);') > 0 && pass.indexOf('placeSide(feed, first, doc, on);') < pass.indexOf('busy = '));
  for (const q of ['id="bell-pill"', 'class="topbar"', 'id="hud-tl"', 'id="stale-banner"', 'id="error-line"']) assert.ok(index.includes(q), q);
  assert.doesNotMatch(lines, /createElement\('style'\)|setAttribute\('style'/, 'the live page\'s CSP takes neither');
});

test('a line is one line that ends in "…", and the sideways bar one row of 44 px keys', () => {
  assert.match(css, /#feed>\.toast\[data-dpl-line\] \.toast-text\{display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/);
  assert.match(css, /body\.dpl-play\.dpl-sideways-ok \.hand \.hand-btn\{[^}]*min-height:44px/);
});

test('the module says nothing to the player: no words of its own', () => {
  const code = lines.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, '');
  assert.doesNotMatch(code, /[ぁ-んァ-ヶ一-龠]|\bL`|\b(wallet|connect|sign[- ]?up)\b/i);
});
