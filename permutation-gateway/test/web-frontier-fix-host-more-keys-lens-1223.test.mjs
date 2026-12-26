// fix-host-more-keys-lens-1223 (D-fix-host-bar-desktop-1400-1223-1, 2026-12-23): from 1400 px, with a village's or a
// host's bar up and a sheet open, the map's keys were lifted by the bar's height (fix-lp83 LP83-7, written when the
// drawer opened at the right and the bar stood in the middle) while the minimap and its lens row stayed at the foot:
// the keys stood in the lens row (1440 x 900 JA, a host and More: the World key 全体図 at y 681–717 under 国の色 at
// 668–704). In the corner HUD the bar is nowhere near the keys, so the lift is kept for the sideways layout alone.
// The picture itself is checked in a browser (the run's probe.mjs: 8 sizes x EN/JA); here the rules and their sums.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const CSS = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../../permutation-server/web/frontier/index.html', import.meta.url), 'utf8');
const LINES = CSS.split('\n');
const px = name => Number(new RegExp(`${name}: (\\d+)px`).exec(CSS.slice(CSS.indexOf(':root')))[1]);

// every one-line rule that moves the map's keys up or down, with the @media it stands in ('' = none)
function keyRules() {
  const out = []; let media = '', depth = 0, mediaDepth = -1;
  for (const line of LINES) {
    const m = /^\s*@media ([^{]+)\{/.exec(line);
    if (m && mediaDepth < 0) { media = m[1].trim(); mediaDepth = depth; }
    const r = /^\s*([^{}@/*][^{}]*)\{([^{}]*)\}\s*$/.exec(line);
    if (r && /\.map-tools\b/.test(r[1]) && /(?:^|[;\s])bottom:/.test(r[2])) out.push({ media, sel: r[1].trim(), decl: r[2].trim() });
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    if (mediaDepth >= 0 && depth <= mediaDepth) { media = ''; mediaDepth = -1; }
  }
  return out;
}
const withHand = r => /(?<!:not\()\[data-hand="(?:village|host)"\]/.test(r.sel.replace(/:not\([^)]*\)/g, ''));

test('the rules that lift the map keys over a bar: found, and each either lifts the minimap with them or is for the sideways layout', () => {
  const rules = keyRules().filter(withHand);
  assert.equal(rules.length, 2, JSON.stringify(rules, null, 1));
  const [under, wide] = rules;
  // 760–1399 px: the minimap (the lens row is its child) rises with the keys, by the same length
  assert.equal(under.media, '(min-width: 760px) and (max-width: 1399px)');
  assert.match(under.sel, /:is\(\.rail, \.minimap, \.map-tools\)/);
  assert.match(HTML, /<div class="minimap" id="minimap">\s*<div class="lenses" id="lenses"/, 'the lens row is the minimap\'s child');
  // from 1400 px the minimap is not lifted: the keys are lifted only where the drawer opens at the right
  assert.equal(wide.media, '(min-width: 1400px)');
  assert.ok(wide.sel.startsWith('body.dpl-sideways-ok[data-drawer="open"][data-doc=""]:is([data-hand="village"], [data-hand="host"]) .map-tools'), wide.sel);
  assert.equal(wide.decl, 'bottom: calc(var(--hand-h, 118px) + 2 * var(--edge));');
  // …and no rule lifts the minimap or the lens row alone for a bar from 1400 px
  assert.ok(!CSS.includes('@media (min-width: 1400px) {\n  body[data-drawer="open"][data-doc=""]:is([data-hand="village"], [data-hand="host"]) .map-tools'), 'the unscoped rule is gone');
});

test('the corner HUD keeps the map keys beside the minimap with a sheet open, and its bar and sheet in the left corner', () => {
  const at = CSS.indexOf('corner HUD (owner r0ze 2026-12-18)');
  const block = CSS.slice(at, CSS.indexOf('\n}\n', at));
  assert.match(block, /body:not\(\.dpl-sideways-ok\)\[data-drawer="open"\]\[data-doc=""\] \.map-tools \{ right: calc\(var\(--edge\) \+ var\(--mini\) \+ 16px\); visibility: visible; \}/);
  assert.match(block, /body:not\(\.dpl-sideways-ok\)\[data-drawer="open"\]\[data-doc=""\] \.minimap \{ visibility: visible; opacity: 1; transform: none; \}/);
  assert.match(block, /body:not\(\.dpl-sideways-ok\) \.hand \{\s*left: var\(--edge\); translate: none;[^}]*max-width: min\(520px, calc\(100vw - var\(--mini\) - 96px\)\);/);
  // the corner block sets no `bottom` on the keys: with the lift gone they keep `.map-tools { bottom: var(--edge) }`
  assert.ok(!/\.map-tools \{[^}]*bottom:/.test(block));
  assert.match(CSS, /\n\.map-tools \{ position: absolute; right: calc\(var\(--edge\) \+ var\(--mini\) \+ 16px\); bottom: var\(--edge\);/);
});

test('the sums: at the foot the keys clear the lens row by 60 px; lifted by a bar they stood in it; the bar is 583 px away', () => {
  const edge = px('--edge'), mini = px('--mini');
  assert.deepEqual([edge, mini], [12, 168]);
  // wide screens: three rows of 36 px keys, 8 px apart; the lens row 36 px high, 16 px above the minimap
  assert.match(CSS, /\.map-tools \{ display: grid; grid-template-columns: auto 36px; grid-template-rows: repeat\(3, 36px\); gap: 8px;/);
  assert.match(CSS, /\n\.lenses \{ position: absolute; right: 0; bottom: calc\(100% \+ 16px\); \}/);
  const keysH = 3 * 36 + 2 * 8, lensH = 36;
  const meet = (a, b) => a[0] < b[1] && b[0] < a[1];
  for (const [w, h] of [[1440, 720], [1440, 900], [1920, 1080]]) {
    const lens = [h - edge - mini - 16 - lensH, h - edge - mini - 16];
    const foot = [h - edge - keysH, h - edge];
    assert.ok(!meet(foot, lens), `${w}x${h}: keys at the foot ${foot} clear of the lens row ${lens}`);
    assert.equal(foot[0] - lens[1], 60);
    // the bar's measured heights: a host's 115 px, a village's 177 px (probe, 1440 x 900 JA) — the old lift
    for (const handH of [115, 177]) {
      const lifted = [h - (handH + 2 * edge) - keysH, h - (handH + 2 * edge)];
      assert.ok(meet(lifted, lens), `${w}x${h}: lifted by a ${handH} px bar the keys ${lifted} stood in the lens row ${lens}`);
    }
    // the corner bar's right edge (12 + 520) against the keys' left: the lens row's width is the minimap's side
    const keysLeft = w - (edge + mini + 16) - 36 - 8 - 85; // the column, the gap, the widest worded key measured (全体図 85 px)
    assert.ok(keysLeft - (edge + 520) >= 583, `${w}: ${keysLeft - 532}`);
  }
  // as measured on main at 1440 x 900: a host's bar → keys y 637–761, a village's → 575–699; the lens row y 668–704
  assert.deepEqual([900 - 139 - keysH, 900 - 139], [637, 761]);
  assert.deepEqual([900 - 201 - keysH, 900 - 201], [575, 699]);
  assert.deepEqual([900 - edge - mini - 16 - lensH, 900 - edge - mini - 16], [668, 704]);
});
