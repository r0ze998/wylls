// fix-sideways-bar-chips-1223 (reports/fix-sideways-wait-column-1223.md D-…-6): wider than a phone the village bar's
// head (`.hand-head`: the medal, the name, the chips of the hosts on the tile, three keys) was one row that could not
// wrap. Where the bar is narrower than its head — a phone held sideways with a sheet open beside the bar (844 × 390:
// the bar is 424 px), the corner bar's 520 px in English — the name was cut and the last chip lay under the keys
// ("100 Scouts" under the list and the "i": 64 px at 844 × 390, 8 px at 1024–1440 px).
// Now the keys keep the head's top right corner and what does not fit beside the name takes a row under it.
// No browser, no port, no network: the stylesheet's rules, where they stand, and the arithmetic of the row. The browser
// before/after (12 sizes × EN/JA, every part of the head against every other) is in reports/fix-sideways-bar-chips-1223.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const css = flat(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'));
const hand = readFileSync(new URL('../../permutation-server/web/frontier/hud/hand.mjs', import.meta.url), 'utf8');

const HEAD = '.hand-head { position: relative; flex-wrap: wrap; row-gap: 4px; padding-right: 114px; }';
const KEYS = '.hand-tools { position: absolute; top: 2px; right: 2px; margin-left: 0; }';
const WHO = '.hand-who { max-width: calc(100% - 42px); }';
const CHIPS = '.hand-chips { flex: 0 1 auto; flex-wrap: wrap; max-width: 100%; }';
const CHIP = '.hand-chip { max-width: 100%; }';
const LABEL = '.hand-chip span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }';

/** The `@media` conditions around the one place `rule` stands in the stylesheet (outermost first; [] at the top level). */
function mediaOf(rule) {
  const at = css.indexOf(rule);
  assert.ok(at > 0 && css.indexOf(rule, at + 1) < 0, `once in the stylesheet: ${rule.slice(0, 70)}`);
  const open = [];
  let head = 0;
  for (let i = 0; i < at; i++) {
    if (css[i] === '{') { open.push(css.slice(head, i).trim()); head = i + 1; } else if (css[i] === '}') { open.pop(); head = i + 1; } else if (css[i] === ';') head = i + 1;
  }
  return open.filter(h => h.startsWith('@media')).map(h => h.replace(/^@media\s*/, ''));
}
/** The declarations of the one top-level rule that starts a line with `selector {` (the bar's base rules). */
function base(selector) {
  const m = css.match(new RegExp(`^${selector.replace(/[.\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm'));
  assert.ok(m, `the base rule of ${selector}`);
  return Object.fromEntries(m[1].split(';').map(d => d.trim()).filter(Boolean).map(d => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
}
const px = v => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(v); assert.ok(m, `a length in px: ${v}`); return Number(m[1]); };

test('wider than a phone the head wraps and the three keys keep its top right corner; a phone keeps its own rows', () => {
  for (const rule of [HEAD, KEYS, WHO, CHIPS, CHIP, LABEL]) assert.deepEqual(mediaOf(rule), ['(min-width: 760px)'], rule.slice(0, 40));
  // a phone (759 px and under) lays the head out itself: the keys in the first row's flow, the chips on a row of their own
  for (const rule of ['.hand-head { flex-wrap: wrap; row-gap: 4px; }', '.hand-tools { order: 2; }', '.hand-chips { order: 4; flex: 0 1 auto; flex-wrap: wrap; min-width: 0; overflow: visible; }']) {
    assert.deepEqual(mediaOf(rule), ['(max-width: 759px)'], rule.slice(0, 40));
  }
  // the two never hold together: no width is both 760 px or more and 759 px or less
  assert.ok(760 > 759);
  // the keys leave the row's flow only where the head makes room for them (the same block)
  const block = css.slice(css.indexOf(HEAD), css.indexOf(LABEL) + LABEL.length);
  assert.ok(!block.includes('@media') && block.includes(KEYS), 'one block holds the head\'s room and the keys\' place');
});

test('the room the head leaves is the keys\' own width: a head that fits is laid out as it was', () => {
  const head = base('.hand-head'), tools = base('.hand-tools'), tool = base('.hand-tool');
  // three keys, always (hand.mjs renderHand): the turn's orders, the details, the way out
  const keys = hand.slice(hand.indexOf('<span class="hand-tools">'), hand.indexOf('</span></div>', hand.indexOf('<span class="hand-tools">')));
  const n = (keys.match(/class="hand-tool"/g) ?? []).length;
  assert.equal(n, 3);
  assert.deepEqual([...keys.matchAll(/data-act="([\w-]+)"/g)].map(m => m[1]), ['hand-turn', 'hand-info', 'hand-close']);
  const keysW = n * px(tool.width) + (n - 1) * px(tools.gap);
  assert.equal(keysW, 100);
  // before: … chips | gap 8 | margin 4 | keys 100 | padding 2. Now the padding is all of that, and the keys stand 2 px in
  const padRight = px(head.padding.split(/\s+/)[1]);
  assert.equal(px(head.gap) + px(tools['margin-left']) + keysW + padRight, 114);
  assert.ok(HEAD.includes('padding-right: 114px') && KEYS.includes(`right: ${padRight}px`));
  // the keys stood in the middle of a 36 px row: 2 px from its top. On two rows they stay with the name
  assert.equal((px(head['min-height']) - px(tool.height)) / 2, 2);
  assert.ok(KEYS.includes('top: 2px'));
  // wider than a phone a key is 32 px: the only other size is a phone's 44 px
  assert.deepEqual(mediaOf('.hand-tool { width: 44px; height: 44px; }'), ['(max-width: 759px)']);
});

test('844 × 390 with a sheet beside the bar: the chips do not fit beside the name, and fit a row of their own', () => {
  // the bar there: 100vw − the sheet (384) − three edges (12) = 424 px; less its border (1 + 1) and padding (8 + 8)
  const edge = 12, drawer = 384;
  assert.match(css, /--edge: 12px;/); assert.match(css, /--drawer-w: 384px;/);
  assert.ok(css.includes('body[data-drawer="open"][data-doc=""] .hand, body[data-drawer="open"][data-doc=""] .hand-pop[data-mode="card"] { left: calc((100% - var(--drawer-w) - var(--edge)) / 2); max-width: calc(100vw - var(--drawer-w) - 3 * var(--edge)); }'));
  const row = vw => vw - drawer - 3 * edge - 2 - 16 - 4 - 114;   // what the head's row holds beside the keys
  assert.equal(row(844), 288); assert.equal(row(932), 376);
  // measured in the browser (EN / JA): the medal 34, the name 132 / 102, two chips 125 + 104 / 90 + 87, gaps 8 and 4
  const en = { name: 132, chips: 125 + 4 + 104 }, ja = { name: 102, chips: 90 + 4 + 87 };
  const oneRow = t => 34 + 8 + t.name + 8 + t.chips;
  // 844: neither language fits one row (before: the name cut to 86 px and the last chip 64 / 16 px under the keys)
  assert.ok(oneRow(en) > row(844) && oneRow(ja) > row(844));
  // … and the chips fit the row under the name, the name whole beside the keys
  for (const t of [en, ja]) { assert.ok(t.chips <= row(844)); assert.ok(34 + 8 + t.name <= row(844)); }
  // 932: Japanese fits one row and stays one row; English (415 px) takes the second
  assert.ok(oneRow(ja) <= row(932) && oneRow(en) > row(932));
});

test('a chip can be cut, never pushed out: its label gives way inside the chip', () => {
  // a flex item's label only shrinks once its automatic minimum is lifted; the chip itself is no wider than its row
  assert.match(LABEL, /min-width: 0/); assert.match(LABEL, /text-overflow: ellipsis/);
  assert.equal(base('.hand-chip')['white-space'], 'nowrap');
  assert.equal(base('.hand-chips')['min-width'], '0');
  // the name is cut the same way when it does not fit a row beside the keys by itself
  const name = base('.hand-name');
  assert.equal(name.overflow, 'hidden'); assert.equal(name['text-overflow'], 'ellipsis');
  assert.equal(base('.hand-who')['min-width'], '0');
  // … and a name longer than the row stays beside its medal instead of taking the next row: its room is the row less
  // the medal and the gap
  assert.equal(px(base('.hand-medal').width) + px(base('.hand-head').gap), 42);
  assert.ok(WHO.includes('calc(100% - 42px)'));
});
