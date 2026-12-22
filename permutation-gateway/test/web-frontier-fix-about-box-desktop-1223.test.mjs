// fix-about-box-desktop-1223 (reports/fix-about-box-sideways-1222.md D-fix-about-box-sideways-1222-2 / -3): on a wide
// screen the play-local "About this test world" note, folded (12–352 × 116–209), lay under a milestone's line at
// 1024 × 768 (the line begins at x 252) and under an open card of the bar at 1024 / 1280 / 1366 px (from x 122 / 250 /
// 293). Only the note's own rules (flocalplay.css) changed; the line, the card and the sideways phone's rules (#861)
// keep theirs (frontier.css is read here, never edited).
// Text only: no browser, no port, no network. The browser check is permutation-gateway/screens/about-box-desktop.screen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const lp = flat(src('../../permutation-server/web/frontier/flocalplay.css'));
const css = flat(src('../../permutation-server/web/frontier/frontier.css'));
const NOTE = '#local-play-session[data-fold="folded"]';
const LINE = ':has(#mile-banner:not([hidden]))', CARD = ':has(#hand-pop[data-mode="card"]:not([hidden]))';
const WIDE = 'body:not(.dpl-sideways-ok)';
/** One `@media … { … }` block of the file, by its opening line (its rules, one per line). */
const blockOf = head => {
  const at = lp.indexOf(head + ' {\n');
  assert.ok(at >= 0 && lp.indexOf(head + ' {\n', at + 1) < 0, `one block: ${head}`);
  return lp.slice(at + head.length + 3, lp.indexOf('\n}', at)).split('\n').map(s => s.trim()).filter(Boolean);
};
const narrow = blockOf('@media (min-width: 760px) and (max-width: 1239px)'), mid = blockOf('@media (min-width: 1240px) and (max-width: 1659px)');
/** The five rules that make the note its title and its key in one row, for one condition on body. */
const row = when => [
  `${when} ${NOTE} { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; box-sizing: border-box; padding: 3px 8px; }`,
  `${when} ${NOTE} > * { flex: 1 0 100%; }`,
  `${when} ${NOTE} > .local-play-session-title { order: -2; flex: 1 1 auto; margin: 0; }`,
  `${when} ${NOTE} > .local-play-session-fold { order: -1; flex: none; margin: 0; }`,
  `${when} ${NOTE} > .local-play-session-short { display: none; }`,
];

test('under 1240 px: beside a milestone\'s line or an open card the note is its title and its key, and beside the line no wider than the room left of it', () => {
  assert.deepEqual(narrow, [...row(`${WIDE}:is(${LINE}, ${CARD})`),
    `${WIDE}${LINE} ${NOTE} { max-width: max(100px, calc((100vw - 520px) / 2 - var(--edge, 12px) - 8px)); }`]);
  // the line is min(520px, …) wide in the middle (frontier.css): the note ends 8 px or more left of it from 760 px up
  assert.ok(css.includes('.mile-banner { position: fixed; z-index: 65; top: calc(var(--strip) + var(--dial) - 24px); left: 50%; transform: translateX(-50%); width: min(520px, calc(100vw - 24px));'));
  const room = vw => Math.max(100, (vw - 520) / 2 - 12 - 8), lineLeft = vw => (vw - 520) / 2;
  assert.equal(room(1024), 232);
  for (const vw of [760, 800, 1024, 1100, 1239]) assert.ok(12 + room(vw) <= lineLeft(vw) - 8, `${vw}: the note ends 8 px left of the line`);
  // from 1240 px the whole note (12 + 340) and 8 px fit left of the line: nothing changes there
  assert.ok(12 + 340 + 8 <= lineLeft(1240));
  assert.ok(12 + 340 + 8 > lineLeft(1239));
});

test('the room rule wins over the drawer\'s width rule of the same screens (1024–1279 px, en-ui-audit)', () => {
  const drawer = 'body[data-drawer="open"][data-doc=""]:not(.dpl-sideways-ok) #local-play-session[data-fold="folded"] { max-width: max(150px, min(340px,';
  assert.ok(lp.includes(drawer));
  // specificity (ids, classes/attributes, types): the drawer rule 1,4,1; the line's rule 2,3,1 (`:has(#mile-banner:not([hidden]))` counts an id)
  const spec = sel => [(sel.match(/#[\w-]+/g) ?? []).length, (sel.match(/\.[\w-]+|\[[^\]]+\]/g) ?? []).length];
  const a = spec(`${WIDE}${LINE} ${NOTE}`), b = spec(drawer.slice(0, drawer.indexOf(' {')));
  assert.deepEqual([a, b], [[2, 3], [1, 4]]);
});

test('1240–1659 px: while a card of the bar is open the note is its title and its key in one row (it ends above y 148)', () => {
  assert.deepEqual(mid, row(`${WIDE}${CARD}`));
  // the card: 780 px at the widest, in the middle, 73 px further left beside an open drawer (frontier.css); never higher than y 148
  assert.ok(css.includes('.hand-pop[data-mode="card"] { left: 50%; translate: -50% 0; bottom: calc(var(--edge) + var(--hand-h, 118px) + 8px); width: min(780px, calc(100vw - 2 * var(--edge))); max-height: calc(var(--vvh) - var(--strip) - var(--dial) - var(--hand-h, 118px) - 3 * var(--edge));'));
  const cardLeft = (vw, drawer) => vw / 2 - 390 - (drawer ? (384 + 38 + 12 - 288) / 2 : 0);
  assert.ok(cardLeft(1660, true) >= 12 + 340 + 8, 'from 1660 px the card begins right of the note even beside an open drawer');
  assert.ok(cardLeft(1366, false) < 12 + 340 && cardLeft(1600, true) < 12 + 340 + 8, 'under that it can reach the note');
  // the row: the note's top (strip 52 + edge 12 + 52 = 116), its border, 3 px padding, the key (12 px × 1.4 + 2 × 2 px + 2 × 1 px)
  const bottom = 116 + 1 + 3 + (12 * 1.4 + 4 + 2) + 3 + 1;
  assert.ok(bottom <= 148, `the row ends at ${bottom}`);
});

test('nothing else of the note moved: every new rule is for a wide screen\'s folded note; the sideways phone keeps #861\'s block, last in the file', () => {
  for (const r of [...narrow, ...mid]) assert.ok(r.startsWith(WIDE) && r.includes(NOTE), r);
  const last = lp.slice(lp.lastIndexOf('@media (min-width: 760px) {'));
  const rules = last.split('\n').map(s => s.trim()).filter(s => s.includes('{') && !s.startsWith('@media'));
  assert.equal(rules.length, 7);
  for (const r of rules) assert.ok(r.startsWith('body.dpl-sideways-ok'), r);
  assert.ok(lp.includes('#local-play-session[data-fold="folded"] { top: calc(var(--strip) + var(--edge) + 52px); bottom: auto; left: var(--edge); translate: none; max-width: min(340px, calc(100vw - 24px)); opacity: .92; }'));
});

test('the guides say what the folded box is (not "one line")', () => {
  const en = src('../../docs/frontier/PLAY-LOCAL.md'), ja = src('../../docs/frontier/PLAY-LOCAL.ja.md');
  assert.ok(!en.includes('folds by itself to one line'));
  assert.ok(en.includes('Folded, it is not one line: it shows its title, the one sentence about the key (two to four lines)'));
  assert.ok(!ja.includes('自分で 1 行にたたまれ'));
  assert.ok(ja.includes('たたんだ箱は 1 行ではありません。題、鍵についての 1 文（2〜4 行）、もう一度開く「詳しく見る」のボタンが出ます。'));
});
