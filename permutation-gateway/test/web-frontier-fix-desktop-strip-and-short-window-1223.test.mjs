// fix-desktop-strip-and-short-window-1223 (reports/fix-host-bar-desktop-1400-1223.md D-…-2, fix-host-more-keys-lens-1223.md
// D-…-4, fix-sideways-bar-dial-overlap-1223.md D-…-5 and D-…-6): three places where the corner HUD's bar and its strip of
// five marks stood wrong on a desktop screen.
//   1. a sheet open under a bar: the strip stood alone at the middle of the screen (1440 × 900: x 720–910, the bar at
//      x 12–532) — a later rule took its `left`;
//   2. a short desktop window (1280 × 480): the bar lifted above the sheet stood over the search button and the top bar,
//      its strip under the top bar — there the bar stands beside the sheet, on the screen's foot (Q-FDSW-1 (a));
//   3. a village's bar at rest from 1400 px (and under 1100 px): the strip lay over the last 17 px of "While you wait"
//      (Q-FDSW-2 (a): the column stands above the bar and its strip, as between 1100 and 1399 px).
// No browser, no port, no network: where the rules stand, what they outrank, the arithmetic at the sizes of the brief,
// and that nothing here reaches a phone held sideways. The browser before/after is in
// reports/fix-desktop-strip-and-short-window-1223.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const raw = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
const css = flat(raw);

const STATE = 'body:not(.dpl-sideways-ok)[data-drawer="open"][data-doc=""]:is([data-hand="village"], [data-hand="host"])';
const STRIP = `${STATE} .tabs { left: calc(var(--hand-l, var(--edge)) + 12px); translate: none; }`;
const MARKS = `${STATE} .tab { min-width: 36px; }`;
const CENTRED = 'body:not(.dpl-sideways-ok)[data-drawer="open"][data-doc=""] .tabs { left: 50%; }';
const STRIP_BASE = 'body[data-hand="village"] .tabs, body[data-hand="host"] .tabs { left: calc(var(--hand-l, 50%) + 12px); bottom: auto; top: calc(var(--hand-t, 100%) - 35px);';
const MID_1100 = 'body[data-drawer="open"][data-doc=""]:is([data-hand="village"], [data-hand="host"]) .tabs { left: calc((100% - var(--drawer-w) - var(--edge)) / 2); translate: -50% 0; }';
const TABLET_MARKS = 'body[data-drawer="open"][data-doc=""] .tab { min-width: 48px; }';
const LIFTED = 'body:not(.dpl-sideways-ok)[data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .hand {';
const BESIDE = 'body:not(.dpl-sideways-ok)[data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]):is([data-hand="village"], [data-hand="host"]) .hand {';
const NO_SLIDE = 'body:not(.dpl-sideways-ok) #hand { transition: none; }';
const LIFT = 'calc(var(--hand-h, 118px) + 2 * var(--edge) + 34px - 100 * var(--corner-rail, 0px))';
const COLUMN_NARROW = `body:not(.dpl-sideways-ok)[data-hand="village"] .rail { bottom: max(calc(var(--hand-h, 118px) + 2 * var(--edge)), ${LIFT}); }`;
const COLUMN_WIDE = `body:not(.dpl-sideways-ok)[data-hand="village"] .rail { bottom: max(var(--edge), ${LIFT}); }`;
const HOST_COLUMN = 'body:not(.dpl-sideways-ok)[data-hand="host"] .rail { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge) + 34px); }';
const SHORT = '(min-width: 760px) and (max-height: 760px)';

/** Every `@media` condition list under which `rule` stands in the stylesheet (one entry per place). */
function mediasOf(rule) {
  const out = [];
  for (let at = css.indexOf(rule); at >= 0; at = css.indexOf(rule, at + 1)) {
    const open = [];
    let head = 0;
    for (let i = 0; i < at; i++) {
      if (css[i] === '{') { open.push(css.slice(head, i).trim()); head = i + 1; } else if (css[i] === '}') { open.pop(); head = i + 1; } else if (css[i] === ';') head = i + 1;
    }
    out.push(open.filter(h => h.startsWith('@media')).map(h => h.replace(/^@media\s*/, '')));
  }
  return out;
}
/** A selector's weight [ids, classes + attributes + pseudo-classes, types]; `:not()` / `:is()` weigh as what they hold (one each here). */
function weight(sel) {
  const s = sel.replace(/:(not|has|is)\(/g, ' ').replace(/\)/g, ' ');
  const one = s.replace(/\[data-hand="village"\],\s*\[data-hand="host"\]/g, '[data-hand]');
  const ids = (one.match(/#[\w-]+/g) ?? []).length, mid = (one.match(/\.[\w-]+|\[[^\]]*\]/g) ?? []).length;
  const types = (one.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]/g, ' ').match(/\b[a-z][\w-]*\b/g) ?? []).length;
  return [ids, mid, types];
}
const outranks = (a, b) => { const x = weight(a), y = weight(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const selOf = rule => rule.slice(0, rule.indexOf('{')).trim();
const after = (a, b) => css.indexOf(a) > css.indexOf(b) && css.indexOf(b) >= 0;

test('the stylesheet still parses whole: every brace opened is closed, none closed twice', () => {
  // (a stray "}" in this file once ended the corner HUD's block early and undid the sideways notices' rules after it)
  let depth = 0, least = 0;
  for (const c of css) { if (c === '{') depth++; else if (c === '}') { depth--; least = Math.min(least, depth); } }
  assert.equal(depth, 0, 'as many "}" as "{"');
  assert.equal(least, 0, 'no "}" before its "{"');
});

test('1. a sheet open under a bar: the strip of marks stays on the bar\'s corner', () => {
  assert.deepEqual(mediasOf(STRIP), [['(min-width: 760px)']], 'once, in the corner HUD\'s block');
  assert.deepEqual(mediasOf(MARKS), [['(min-width: 760px)']]);
  // the rule that took the strip's `left` is still there for the dock with nothing in hand; this one comes after it
  // and is the stronger one, as it is against the strip's own rule and the 1100–1399 px rule that centred it
  assert.ok(after(STRIP, CENTRED), 'after the line that centres the dock');
  for (const other of [CENTRED, MID_1100]) assert.ok(outranks(selOf(STRIP), selOf(other)), `outranks ${selOf(other)}`);
  assert.ok(css.includes(STRIP_BASE), 'the strip\'s own rule: left and top from the bar\'s measured corner');
  assert.ok(outranks(selOf(STRIP), 'body[data-hand="host"] .tabs'));
  assert.deepEqual(mediasOf(MID_1100), [['(min-width: 1100px) and (max-width: 1399px)']]);
  // `translate` is named: the 1100–1399 px rule sets `-50% 0` (the strip stood 95 px left of its place, half of its 190)
  assert.match(STRIP, /translate: none/);
  // its marks keep 36 px: the tablet's rule for an open drawer (48 px: a strip 250 px wide) is the weaker one
  assert.ok(css.includes(TABLET_MARKS));
  assert.ok(outranks(selOf(MARKS), selOf(TABLET_MARKS)));
  // the strip is on the bar: x from the bar's left + 12, its foot 2 px under the bar's top edge, at every size measured
  const strip = bar => ({ l: bar.l + 12, r: bar.l + 12 + 190, t: bar.t - 35, b: bar.t + 2 });
  for (const [size, bar, sheet] of [['1440x900 JA host', { l: 12, r: 473, t: 387 }, { t: 510 }], ['1280x800 EN village', { l: 12, r: 532, t: 235 }, { t: 452 }], ['1024x768 EN village', { l: 12, r: 532, t: 216 }, { t: 433 }]]) {
    const s = strip(bar);
    assert.ok(s.l >= bar.l && s.r <= bar.r, `${size}: within the bar's width`);
    assert.ok(s.b <= sheet.t, `${size}: above the sheet`);
    assert.ok(s.t >= 100 + 8, `${size}: under the search button (its foot at y 100)`);
  }
});

test('2. a short desktop window: the bar stands beside the open sheet, on the screen\'s foot (Q-FDSW-1 (a))', () => {
  assert.deepEqual(mediasOf(BESIDE), [[SHORT]], 'once, 760 px high or less');
  assert.deepEqual(mediasOf(NO_SLIDE), [[SHORT]]);
  assert.deepEqual(mediasOf(LIFTED), [['(min-width: 760px)']], 'the lift above the sheet is still the rule in a taller window');
  assert.ok(after(BESIDE, LIFTED) && outranks(selOf(BESIDE), selOf(LIFTED)), 'the stronger one, and later');
  assert.ok(outranks(selOf(BESIDE), 'body:not(.dpl-sideways-ok)[data-hand="host"] .hand'), 'and against a host\'s bar\'s own foot');
  const body = css.slice(css.indexOf(BESIDE) + BESIDE.length, css.indexOf('}', css.indexOf(BESIDE)));
  assert.match(body, /left: calc\(var\(--edge\) \+ min\(360px, calc\(100vw - var\(--mini\) - 96px\)\) \+ 8px\);/, 'from the sheet\'s right edge + 8 px (the sheet\'s own width)');
  assert.match(body, /bottom: var\(--edge\);/);
  assert.match(body, /min-width: 0; max-width: min\(520px, calc\(100vw - 2 \* var\(--edge\) - min\(360px, calc\(100vw - var\(--mini\) - 96px\)\) - 8px\)\);/);
  assert.ok(css.includes('width: min(360px, calc(100vw - var(--mini) - 96px));'), 'the corner sheet\'s width, as written in its own rule');
  // the arithmetic: lifted, a bar `h` high with its 35 px strip needs the room between the search button (y 100 + 8)
  // and the sheet (42 % of the height, 440 px at most, + 8 px + the 12 px edge)
  const liftedTop = (H, h) => H - 12 - Math.min(0.42 * H, 440) - 8 - h - 35;
  assert.ok(liftedTop(480, 209) < 52, '1280 × 480 EN, a village\'s two rows: the strip under the top bar (before)');
  assert.ok(liftedTop(600, 209) < 108, '1280 × 600: the strip on the search button\'s row, once it is on the bar\'s corner');
  assert.ok(liftedTop(747, 271) < 108 && liftedTop(749, 271) >= 108 && liftedTop(761, 271) >= 108, 'three rows hold from 748 px: lifted from 761 px, with that to spare');
  assert.ok(liftedTop(768, 209) >= 108 && liftedTop(800, 209) >= 108 && liftedTop(900, 209) >= 108, '1366 × 768, 1280 × 800, 1440 × 900: lifted as before');
  // beside: the bar on the foot, its strip above it, both under the search button's row and the top bar
  for (const [W, H, h, mini] of [[1280, 480, 209, 112], [1280, 600, 209, 168], [1440, 600, 209, 168], [1024, 480, 209, 112], [1440, 720, 209, 168]]) {
    const sheetR = 12 + Math.min(360, W - mini - 96), l = sheetR + 8, w = Math.min(520, W - 24 - Math.min(360, W - mini - 96) - 8);
    const top = H - 12 - h, stripTop = top - 35;
    assert.ok(l > sheetR, `${W}x${H}: right of the sheet`);
    assert.ok(l + w <= W - 12, `${W}x${H}: inside the screen`);
    assert.ok(stripTop >= 108, `${W}x${H}: the strip under the search button's row`);
    if (W >= 1400) assert.ok(l + w < W - 12 - mini - 16 - 44, `${W}x${H}: left of the map's keys, which keep the foot from 1400 px`);
  }
});

test('3. a village\'s bar at rest on the screen\'s foot: "While you wait" stands above the bar\'s strip at every width of the corner HUD', () => {
  assert.deepEqual(mediasOf(COLUMN_NARROW), [['(min-width: 760px) and (max-width: 1099px)']]);
  assert.deepEqual(mediasOf(COLUMN_WIDE), [['(min-width: 1400px)']]);
  // between them the +34 px was there already, and a host's bar has it at every width
  assert.deepEqual(mediasOf('body:is([data-hand="village"], [data-hand="host"]) .rail { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge) + 34px); }'), [['(min-width: 1100px) and (max-width: 1399px)']]);
  assert.ok(css.includes(HOST_COLUMN));
  // the stronger one against the 760–1399 px rule that stands the corners on the bar's top edge (no room for the strip)
  assert.ok(css.includes('body[data-hand="village"] :is(.rail, .minimap, .map-tools), body[data-hand="host"] :is(.rail, .minimap, .map-tools) { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge)); }'));
  assert.ok(outranks(selOf(COLUMN_NARROW), 'body[data-hand="village"] .rail'));
  assert.ok(css.includes('body[data-hand="village"] .rail { visibility: hidden; }') && css.includes('body[data-hand="village"] .rail .waitp { visibility: visible; }'), 'only "While you wait" of the column shows under a village\'s bar');
  // the rule as the browser reads it: `corner` is `--corner-rail` — 0 on the live page under a village's bar
  // (hud/livehud.mjs: the hidden column counts for nothing; the demo's goalhud.mjs cornerRail under 1400 px too), the
  // column's height in the demo from 1400 px, where the bar stands above the column and the column keeps the foot it had
  const edge = 12, lift = (h, corner) => h + 2 * edge + 34 - 100 * corner;
  const narrow = (h, corner) => Math.max(h + 2 * edge, lift(h, corner)), wide = (h, corner) => Math.max(edge, lift(h, corner));
  const stripTop = (H, h) => H - edge - h - 35;
  // 1440 × 900 EN: the bar at y 671 (209 px), the strip from 636; the column's foot was the screen's (888) and the panel
  // ended at 653. Now the column's foot is 900 − 209 − 24 − 34 = 633
  assert.equal(900 - wide(209, 0), 633);
  for (const [H, h] of [[900, 209], [900, 177], [1080, 209], [720, 209], [600, 209]]) assert.ok(H - wide(h, 0) <= stripTop(H, h), `from 1400 px, ${H} px high, a ${h} px bar`);
  for (const [H, h] of [[768, 209], [600, 209], [480, 209], [480, 177]]) assert.ok(H - narrow(h, 0) <= stripTop(H, h), `under 1100 px, ${H} px high, a ${h} px bar`);
  // the demo: as before this change, at any bar height and any column a page can have (4 px of column are enough to
  // take the lift away under a three-row bar: 271 + 58 − 12 = 317 < 400)
  for (const corner of [4, 96, 384, 552]) for (const h of [115, 177, 209, 271]) { assert.equal(wide(h, corner), edge); assert.equal(narrow(h, corner), h + 2 * edge); }
  // the live page gives that length 0 under a village's bar: the column is hidden, and only a shown column counts
  const lh = readFileSync(new URL('../../permutation-server/web/frontier/hud/livehud.mjs', import.meta.url), 'utf8');
  assert.ok(lh.includes("setVar(root, '--corner-rail', `${shown(rail) ? Math.ceil(rail.getBoundingClientRect().height) : 0}px`);"));
});

test('nothing here reaches a phone held sideways or an upright phone', () => {
  const mine = [STRIP, MARKS, BESIDE, NO_SLIDE, COLUMN_NARROW, COLUMN_WIDE];
  for (const rule of mine) {
    assert.ok(selOf(rule).startsWith('body:not(.dpl-sideways-ok)'), `${selOf(rule)}: not on a page laid out sideways (hud/livehud.mjs)`);
    for (const m of mediasOf(rule)) assert.ok(m.some(c => /min-width: (760|1400)px/.test(c)), 'not under 760 px');
  }
  // the block this change added names no sideways-phone condition of its own
  const from = raw.indexOf('/* (fix-desktop-strip-and-short-window-1223, D-fix-sideways-bar-dial-overlap-1223-6');
  const to = raw.indexOf('/* (v1-fix-li LI-4, the live page: hud/livehud.mjs sideSpot)');
  assert.ok(from > 0 && to > from);
  const block = flat(raw.slice(from, to));
  assert.deepEqual([...block.matchAll(/@media ([^{]+)\{/g)].map(m => m[1].trim()), [SHORT, '(min-width: 760px) and (max-width: 1099px)', '(min-width: 1400px)']);
  assert.ok(!/max-height: (480|500)px|max-width: 899px|pointer: coarse/.test(block));
});
