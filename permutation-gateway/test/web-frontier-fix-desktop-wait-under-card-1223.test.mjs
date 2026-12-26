// fix-desktop-wait-under-card-1223 (reports/fix-sideways-wait-column-1223.md D-…-5, reports/fix-about-box-desktop-1223.md
// D-…-1): on a wide screen "While you wait" (`.rail .waitp`) stayed shown behind an open card of the village bar (the
// card lay over its right 178 / 50 / 7 px at 1024 / 1280 / 1366 px) and behind the bar itself while a sheet in the
// corner lifts it (1280 × 800: the bar at 267–444 over the panel's 135–424). The stylesheet hid the column under a card,
// but the rule that keeps "While you wait" with the village bar up undid that for this panel. #871 fixed phones held
// sideways only (under its own mark, `<body data-live-wait>`).
// No browser, no port, no network: the stylesheet's rules, where they stand and what they outrank, and the arithmetic of
// the card's reach. The browser before/after is in reports/fix-desktop-wait-under-card-1223.md
// (permutation-gateway/screens/desktop-wait-under-card.screen.mjs runs it again).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const css = flat(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'));

const STAYS = 'body[data-hand="village"] .rail .waitp { visibility: visible; }';
const LIFTED = 'body:not(.dpl-sideways-ok)[data-hand="village"][data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .rail .waitp { visibility: hidden; }';
const CARD = 'body[data-hand="village"]:has(#hand-pop[data-mode="card"]:not([hidden])) .rail .waitp { visibility: hidden; }';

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
/** A selector's weight as [ids, classes + attributes + pseudo-classes, types]; `:not()` and `:has()` count what is inside them. */
function weight(sel) {
  const s = sel.replace(/:(not|has|is)\(/g, ' ').replace(/\)/g, ' ');
  const ids = (s.match(/#[\w-]+/g) ?? []).length, mid = (s.match(/\.[\w-]+|\[[^\]]*\]/g) ?? []).length;
  const types = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]/g, ' ').match(/\b[a-z][\w-]*\b/g) ?? []).length;
  return [ids, mid, types];
}
const outranks = (a, b) => { const x = weight(a), y = weight(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const selOf = rule => rule.slice(0, rule.indexOf('{')).trim();

test('the lifted bar: with a village in hand and a sheet open in the corner "While you wait" is hidden, at every width from 760 px', () => {
  assert.deepEqual(mediaOf(LIFTED), ['(min-width: 760px)'], 'no upper bound: at 1440 × 900 the lifted bar lay on its tab too');
  // the same conditions as the rule that lifts the bar above the sheet (a phone held sideways and the two full-page
  // views have their own layouts)
  assert.match(css, /body:not\(\.dpl-sideways-ok\)\[data-drawer="open"\]:not\(\[data-doc="wide"\]\):not\(\[data-doc="stage"\]\) \.hand \{\s*left: var\(--edge\);\s*max-width: [^;]+;\s*bottom: calc\(var\(--edge\) \+ min\(42vh, 440px\) \+ 8px\);/);
  assert.deepEqual(mediaOf('body:not(.dpl-sideways-ok)[data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .hand {'), ['(min-width: 760px)']);
});

test('an open card of the bar: under 1400 px "While you wait" is hidden with the rest of the column', () => {
  assert.deepEqual(mediaOf(CARD), ['(min-width: 760px) and (max-width: 1399px)']);
  // the card is min(780 px, the screen less two edges) wide and centred; the column ends at edge + plate = 300 px
  const edge = Number(/:root \{[^}]*--edge: (\d+)px;/.exec(css)[1]), plate = Number(/--plate-w: (\d+)px;/.exec(css)[1]);
  assert.match(css, /\.hand-pop\[data-mode="card"\] \{ left: 50%; translate: -50% 0; [^}]*width: min\(780px, calc\(100vw - 2 \* var\(--edge\)\)\);/);
  const cardLeft = w => (w - Math.min(780, w - 2 * edge)) / 2, columnRight = edge + plate;
  assert.equal(columnRight, 300);
  for (const [w, over] of [[1024, 178], [1280, 50], [1366, 7]]) assert.equal(columnRight - cardLeft(w), over, `${w} px: the card lay over the panel's right ${over} px`);
  // every width where the card reaches the column is under the rule's bound; from 1400 px it is clear and the panel stays
  for (let w = 760; w < 1400; w++) if (cardLeft(w) < columnRight) assert.ok(w <= 1399);
  for (const w of [1400, 1440, 1920]) assert.ok(cardLeft(w) >= columnRight, `${w} px: the card is clear of the column`);
  assert.ok(cardLeft(1379) < columnRight && cardLeft(1380) >= columnRight, 'the last width it reaches is 1379 px');
});

test('both rules come after the rule that keeps "While you wait" with the village bar up, and outrank it', () => {
  const stays = css.indexOf(STAYS);
  assert.ok(stays > 0);
  for (const rule of [LIFTED, CARD]) {
    assert.ok(css.indexOf(rule) > stays, 'later in the stylesheet');
    assert.ok(outranks(selOf(rule), selOf(STAYS)), `heavier than the "stays" rule: ${weight(selOf(rule))} over ${weight(selOf(STAYS))}`);
    assert.match(rule, /^body\[data-hand="village"\]|^body:not\(\.dpl-sideways-ok\)\[data-hand="village"\]/, 'only with a village in hand: at rest the panel is as it was');
    assert.equal(rule.includes('!important'), false);
  }
  // the "stays" rule itself (Q-PT-13) and the column stepping aside for the bar are as they were
  assert.ok(css.includes('body[data-hand="village"] .rail { visibility: hidden; }'));
  assert.deepEqual(mediaOf(STAYS), ['(min-width: 760px)']);
  // the rule that hides the whole column under a card (1100–1399 px) is as it was
  assert.deepEqual(mediaOf('body:has(#hand-pop[data-mode="card"]:not([hidden])) :is(.rail, #lenses) { visibility: hidden; }'), ['(min-width: 1100px) and (max-width: 1399px)']);
});

// (lane6, the check of the branch, 2026-12-26: at 1280 × 640 and 1366 × 650 "While you wait" lay over "Search the map" and "Start over", with the
//  hidden rest of the column, 113 px, empty under it)
test('with the bar up the hidden rest of the column takes no room: under 1400 px "While you wait" stands on the bar\'s strip, clear of the top row', () => {
  const GONE = 'body:not(.dpl-sideways-ok):not([data-live-wait])[data-hand="village"] .rail > :not(.waitp) { display: none; }';
  assert.deepEqual(mediaOf(GONE), ['(min-width: 760px) and (max-width: 1399px)']);
  assert.equal(outranks(selOf(GONE), '.rail .plate'), true);
  // the panel is a direct child of the column, so it is the one that stays (hud/hud.mjs renderRail)
  assert.match(readFileSync(new URL('../../permutation-server/web/frontier/hud/hud.mjs', import.meta.url), 'utf8'), /return html`\$\{wait\}\$\{renderTodo\(FS/);
  // the built page: the column's foot stands 236 px over the screen's (the bar 178, two edges of 12, its strip of marks 34), the panel is 252 px tall, the top row ends at y 100
  const top = (h, hidden) => h - 236 - hidden - 252;
  for (const [h, was] of [[640, 23], [650, 33]]) { assert.ok(Math.abs(top(h, 129) - was) <= 1, `${h}: it stood at y ${was}`); assert.ok(top(h, 0) >= 100 + 8, `${h}: now y ${top(h, 0)}`); }
});

test('phones are not touched: #871\'s sideways rules stand as merged, and a narrow phone\'s sheet copy has no new rule', () => {
  // (fix-sideways-wait-column-1223: its three rules, in the same block as the "stays" rule, before this fix's first rule)
  const side = 'body[data-live-wait][data-hand="village"]:not([data-live-wait="fit"]) .rail .waitp,\n  body[data-live-wait][data-drawer="open"] .rail .waitp,\n  body[data-live-wait]:has(#hand-pop[data-mode="card"]:not([hidden])) .rail .waitp { visibility: hidden; }';
  assert.ok(css.includes('body[data-live-wait][data-hand="village"] .rail { top: var(--live-under, calc(var(--strip) + var(--edge) + 44px)); max-height: none !important; overflow-y: auto; }'));
  const at = css.indexOf(side);
  assert.ok(at > css.indexOf(STAYS) && at < css.indexOf(LIFTED));
  assert.equal(css.slice(css.indexOf(STAYS), css.indexOf(LIFTED)).includes('@media'), false, 'the same media block');
  // neither new rule uses the sideways mark (livehud.mjs sets it on a phone held sideways alone) or needs a script
  for (const rule of [LIFTED, CARD]) assert.equal(/data-live-wait|--live-under/.test(rule), false);
  // under 760 px the column is not on the page (the panel is in the sheet: `#panel-body > .waitp`); every rule that
  // names `.rail .waitp` stands in a block of 760 px or wider
  const named = [...css.matchAll(/^[^\n{}]*\.rail \.waitp(?![\w-])[^\n{}]*\{/gm)].map(m => m[0]);
  assert.ok(named.length >= 4, `${named.length} rules name it`);
  for (const head of named) assert.ok(mediaOf(head).some(m => /min-width: 760px/.test(m)), head.trim().slice(0, 80));
  assert.equal(/\.rail \.waitp/.test(css.slice(css.indexOf('#panel-body > .waitp { margin'), css.indexOf('#panel-body > .waitp .waitp-sub'))), false);
});

test('the weight helper reads selectors as a browser does (the cases this file leans on)', () => {
  assert.deepEqual(weight(selOf(STAYS)), [0, 3, 1]);
  assert.deepEqual(weight(selOf(CARD)), [1, 5, 1], ':has(#hand-pop[data-mode="card"]:not([hidden])) counts its id and two attributes');
  assert.deepEqual(weight(selOf(LIFTED)), [0, 7, 1]);
  assert.equal(outranks('body .a', 'body .a'), false);
});
