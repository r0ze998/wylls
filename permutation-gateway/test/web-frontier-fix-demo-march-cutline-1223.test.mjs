// fix-demo-march-cutline-1223 (D-v1-polish-1220-1): on a phone held sideways (844 × 390 EN) the order's body stood at
// 100 px and the destination's name ("Barbarian camp", ending at 106.2 px) was cut by the foot. hud/drawer.mjs
// settleRows now raises such a body's floor to the row's foot when ROW_GROW_MAX px or less is missing. Fakes and text
// only: no browser, no port, no network. The browser before/after is in reports/fix-demo-march-cutline-1223.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settleRows, ROW_GROW_MAX } from '../../permutation-server/web/frontier/hud/drawer.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
// the rows measured in the demo at 844 × 390 EN, px from the body's top: head, "Destination" label, name, route line
const ROWS = [{ top: 4, bottom: 51.3 }, { top: 63.3, bottom: 80.1, head: true }, { top: 84.1, bottom: 106.2 }, { top: 108.2, bottom: 129.2 }, { top: 133.2, bottom: 185.3 }];
function part(height, floor, rows = ROWS) {
  const props = new Map(), removed = [];
  const p = { clientHeight: height, scrollHeight: 1117, scrollTop: 0, dataset: { scroll: 'order', gap: '' }, floor, props, removed,
    style: { minHeight: '', setProperty: (k, v) => props.set(k, v), removeProperty: k => { removed.push(k); if (k === 'min-height') p.style.minHeight = ''; } },
    getBoundingClientRect: () => box(0, 0, 300, height),
    rows: rows.map(r => ({ getBoundingClientRect: () => box(0, r.top, 300, r.bottom), querySelector: () => null, matches: sel => sel === '.c-label' ? !!r.head : true })) };
  return p;
}
function settle(p) {
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = e => ({ minHeight: e.style.minHeight || e.floor });
  try { return settleRows({ querySelectorAll: () => [p] }, () => p.rows); } finally { globalThis.getComputedStyle = gcs; }
}

test('a body at its floor grows to the foot of the row it cuts when little is missing (844 × 390 EN: 100 → 107 px)', () => {
  const p = part(100, '96px');
  assert.equal(settle(p), 0, 'no bare paper is counted');
  assert.equal(p.style.minHeight, '107px', 'the name ending at 106.2 px is whole');
  assert.equal(p.props.get('--row-gap'), '0px', 'and no gap pushes the foot down (v1-polish-1220 A6 stays)');
  assert.equal(p.dataset.gap, '');
  // exactly at the floor (a taller foot): 11 px are missing, still within the limit
  const low = part(96, '96px');
  settle(low);
  assert.equal(low.style.minHeight, '107px');
  assert.ok(107 - 96 <= ROW_GROW_MAX);
});

test('each settle starts from the stylesheet again: the raised floor is taken away first', () => {
  const p = part(100, '96px');
  settle(p);
  assert.deepEqual(p.removed, ['min-height']);
  // the page laid the body out at 107 px; the next settle measures it at the stylesheet's floor again
  settle(p);
  assert.deepEqual(p.removed, ['min-height', 'min-height']);
  assert.equal(p.style.minHeight, '107px', 'and comes to the same height (no creep)');
  // scrolled: the floor is taken away and nothing is set (the reader is past the first rows)
  p.scrollTop = 40;
  assert.equal(settle(p), 0);
  assert.equal(p.style.minHeight, '');
});

test('more than ROW_GROW_MAX px missing: left as it was (the foot keeps its lines)', () => {
  assert.equal(ROW_GROW_MAX, 12);
  // the v1-polish-1220 A6 case: the row ends 24 px under the foot
  const far = part(96, '96px', [{ top: 0, bottom: 47 }, { top: 50, bottom: 120 }, { top: 125, bottom: 300 }]);
  assert.equal(settle(far), 0);
  assert.equal(far.style.minHeight, '');
  assert.equal(far.props.get('--row-gap'), '0px');
  // 13 px missing: one over
  const over = part(96, '96px', [{ top: 0, bottom: 47 }, { top: 87, bottom: 109 }, { top: 111, bottom: 300 }]);
  settle(over);
  assert.equal(over.style.minHeight, '');
  // 12 px: at the limit
  const at = part(96, '96px', [{ top: 0, bottom: 47 }, { top: 86, bottom: 108 }, { top: 111, bottom: 300 }]);
  settle(at);
  assert.equal(at.style.minHeight, '108px');
});

test('a heading alone is not grown to; a body without a floor rests on a whole row as before', () => {
  // the label of what follows cut by the foot: showing it whole with nothing under it helps nobody
  const label = part(96, '96px', [{ top: 4, bottom: 77 }, { top: 89, bottom: 106, head: true }, { top: 110, bottom: 132 }]);
  assert.equal(settle(label), 0);
  assert.equal(label.style.minHeight, '');
  // no floor (an upright phone, a desktop): the gap, never a min-height
  const free = part(100, '0px');
  assert.equal(settle(free), 1);
  assert.equal(free.props.get('--row-gap'), '49px', 'down to the head: the label is not left last');
  assert.equal(free.style.minHeight, '');
  // above the floor with room to give: the gap as before (JA 844 × 390: 116 → 106 px)
  const tall = part(116, '96px');
  assert.equal(settle(tall), 1);
  assert.equal(tall.props.get('--row-gap'), '10px');
  assert.equal(tall.style.minHeight, '');
});

test('what the limit stands on: the sideways floor, the foot\'s clear paper above its keys, and the rows looked at', () => {
  const css = src('../../permutation-server/web/frontier/frontier.css');
  assert.ok(css.includes('.panel:has(#panel-body > .order) .order-body { min-height: 96px; }'), 'the floor the body is held at');
  assert.match(css, /\n\.order-foot \{ flex: none; display: grid; gap: 8px; /, 'the foot\'s lines stand 8 px apart');
  assert.match(css, /\.order-foot > \.order-acts \{ position: sticky; bottom: -6px; z-index: 1; margin-bottom: -6px; padding: 10px 0 6px; /, 'and the keys carry 10 px of fading paper over them');
  assert.match(css, /\.order-foot \{ flex: 0 1 auto; min-height: 0; overflow: auto; /, 'the foot gives way and scrolls under its held keys');
  const drawer = src('../../permutation-server/web/frontier/hud/drawer.mjs');
  assert.ok(drawer.includes(':scope .mc-dest > *'), 'the destination\'s lines are rows of their own');
  assert.ok(drawer.includes("part.style?.removeProperty?.('min-height');"));
});

// (read as text: importing hud/marchcard.mjs would only widen this test's reviewed closure — web-frontier-marches.test.mjs renders both lines)
test('the order card says the same things after the byte savings (one moved text, one stance caption)', () => {
  const mc = src('../../permutation-server/web/frontier/hud/marchcard.mjs');
  assert.equal(mc.split('時間が進んだので、到着はターン').length - 1, 1, 'the moved line\'s text is written once');
  assert.equal(mc.split('に強い` : L`相性なし`').length - 1, 1, 'the stance caption is written once');
  assert.match(mc, /<p class="mc-moved" role="status">\$\{icon\('hourglass'\)\}<span>\$\{movedText\}<\/span><\/p>/);
  assert.match(mc, /<p class="mc-moved mc-moved-foot" aria-hidden="true">\$\{icon\('hourglass'\)\}<span>\$\{movedText\}<\/span><\/p>/);
  assert.match(mc, /\nconst cap = s => \(BEATS\[s\] \? L`\$\{STANCE_TEXT\[BEATS\[s\]\]\}に強い` : L`相性なし`\);\n/, 'one helper for stanceCompare and stancePicks');
});

// fix-march-portrait-cut-1223 (D-fix-demo-march-cutline-1223-4): on an upright phone (390 × 844, EN and JA) the order's
// body is 213 px and the outlook box (arrival / price cells) was cut through the second line of the price note
// (202–217 px). settleRows now looks at the cells' own lines (a Range's client rects). Rows as measured in the demo.
const OUTER = [{ top: 4, bottom: 51.3 }, { top: 63.3, bottom: 80.1, head: true }, { top: 84.1, bottom: 129.2, box: true }, { top: 84.1, bottom: 106.2 }, { top: 108.2, bottom: 129.2 }, { top: 137.2, bottom: 367.8, box: true }];
const NOTE_EN = [185.2, 202, 218.8, 235.6, 252.4, 269.2].map(t => ({ top: t, bottom: t + 15 }));
const cells = (note = NOTE_EN) => [
  { k: 'mo-k', lines: [{ top: 145.2, bottom: 160.2 }] }, { k: 'mo-v', lines: [{ top: 165, bottom: 182 }] }, { k: 'mo-n', lines: [{ top: 185.2, bottom: 200.2 }] },
  { k: 'mo-k', lines: [{ top: 145.2, bottom: 160.2 }] }, { k: 'mo-v', lines: [{ top: 165, bottom: 182 }] }, { k: 'mo-n', lines: note },
  { k: 'mo-k', lines: [{ top: 302, bottom: 317 }] }, { k: 'mo-v', lines: [{ top: 321.8, bottom: 338.8 }] }, { k: 'mo-n', lines: [{ top: 342, bottom: 357 }] }];
function order(height, floor, cs = cells(), { range = true } = {}) {
  const p = part(height, floor, []);
  const outer = OUTER.map(r => ({ getBoundingClientRect: () => box(0, r.top, 300, r.bottom), querySelector: () => (r.box ? {} : null),
    matches: sel => sel === '.c-label' ? !!r.head : sel === '.mo-cell > *' || sel === '.mo-k' ? false : !r.box }));
  const inner = cs.map(c => ({ lines: c.lines, getBoundingClientRect: () => box(0, c.lines[0].top, 150, c.lines.at(-1).bottom + 1.8), querySelector: () => null,
    matches: sel => sel === '.mo-cell > *' ? true : sel === '.mo-k' ? c.k === 'mo-k' : false }));
  p.rows = [...outer, ...inner];
  let at = null;
  p.doc = { querySelectorAll: () => [p], ...(range ? { createRange: () => ({ selectNodeContents: el => { at = el; }, getClientRects: () => at.lines.map(l => box(0, l.top, 150, l.bottom)) }) } : {}) };
  return p;
}
function settleOrder(p) {
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = e => ({ minHeight: e.style.minHeight || e.floor });
  try { return settleRows(p.doc, () => p.rows); } finally { globalThis.getComputedStyle = gcs; }
}

test('upright phone (390 × 844): the outlook box ends on a whole line of its cells, not through the price note (213 → 200 px)', () => {
  const p = order(213, '0px');
  assert.equal(settleOrder(p), 1);
  assert.equal(p.props.get('--row-gap'), '13px', 'down to the foot of the first line of the notes (200.2 px): the line at 202–217 px is under the fold');
  assert.equal(p.style.minHeight, '', 'no floor is raised: the foot and its keys stay where they were');
  assert.equal(p.dataset.gap, '', '13 px of paper is no hole: no "goes on below" mark');
  // JA: the same first lines, a note one line shorter — the same rest
  const ja = order(213, '0px', cells(NOTE_EN.slice(0, 5)));
  settleOrder(ja);
  assert.equal(ja.props.get('--row-gap'), '13px');
  // a body that ends between two lines cuts nothing: no gap
  const clean = order(201, '0px');
  assert.equal(settleOrder(clean), 0);
  assert.equal(clean.props.get('--row-gap'), '0px');
});

test('a cell\'s key is a heading: it is never left last with its figure under the fold', () => {
  // the body ends under the keys ("Arrival", "Price": 145.2–160.2) and through the figures (165–182)
  const p = order(170, '0px');
  assert.equal(settleOrder(p), 1);
  assert.equal(p.props.get('--row-gap'), '41px', 'back to the route line (129.2 px): the box starts below the fold');
  assert.equal(p.dataset.gap, 'more');
  // the second row of cells: its key whole, its figure cut — back to the last line of the first row's note
  const low = order(320, '0px');
  settleOrder(low);
  assert.equal(low.props.get('--row-gap'), '36px', '320 − 284.2');
  // the figures whole, the notes' first line cut: the figures are the last whole row
  const fig = order(190, '0px');
  settleOrder(fig);
  assert.equal(fig.props.get('--row-gap'), '8px');
});

test('the sideways phone is as #874 left it: the cells start under the fold and change nothing', () => {
  // 844 × 390 EN: the body at 100 px (floor 96) grows to the destination's name, 107 px
  const en = order(100, '96px');
  assert.equal(settleOrder(en), 0);
  assert.equal(en.style.minHeight, '107px');
  assert.equal(en.props.get('--row-gap'), '0px');
  // 844 × 390 JA: 116 px gives 10 px up
  const ja = order(116, '96px');
  assert.equal(settleOrder(ja), 1);
  assert.equal(ja.props.get('--row-gap'), '10px');
  assert.equal(ja.style.minHeight, '');
  // 932 × 430: 156 px, the box's first keys whole and its figures under the fold — 27 px, as before
  const wide = order(156, '96px');
  settleOrder(wide);
  assert.equal(wide.props.get('--row-gap'), '27px');
});

test('a page without Range (the fakes of older tests) measures each cell part as one box and does not throw', () => {
  const p = order(213, '0px', cells(), { range: false });
  assert.equal(settleOrder(p), 1);
  assert.equal(p.props.get('--row-gap'), '11px', 'the long note is one box (185.2–286), cut: back to the foot of the short note beside it (202 px)');
  const drawer = src('../../permutation-server/web/frontier/hud/drawer.mjs');
  assert.ok(drawer.includes(':scope .mo-cell > *'), 'the cells\' parts are among the rows looked at');
  assert.ok(drawer.includes('doc.createRange?.()'));
  const mc = src('../../permutation-server/web/frontier/hud/marchcard.mjs');
  assert.match(mc, /<div class="mo-cell \$\{cls\}"><span class="mo-k">\$\{k\}<\/span><strong class="mo-v">\$\{v\}<\/strong>\$\{note \? html`<span class="mo-n">\$\{note\}<\/span>` : ''\}<\/div>/, 'the cell the selector stands on');
});
