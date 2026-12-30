// v1-sideways-join (owner Q-DN-2 (a)): a phone held sideways that is 760 px wide or wider — 844x390, 852x393, 896x414,
// 932x430 — has the nation choice's stage (the banners over the dock: frontier.css `@media (min-width: 760px)`), not the
// phone sheet. The stage is held under a max-height (~230 px there) and did not scroll (`overflow: visible`): the confirm
// line and its Join button lay under the dock and off screen, on the live page (main, without or with a wallet). One
// `@media` block of web/frontier/frontier.css now lets the stage scroll by itself in that window and hides the head's
// line and the creeds, as the window under 760 px (fix-b1-picker) and the walletless demo's sideways layout do.
// Read as text — no browser, no key, no port. The browser check is in reports/v1-sideways-join.md (muted Playwright).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
const demo = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');
const WIDE_SIDEWAYS = '@media (min-width: 760px) and (orientation: landscape) and (max-height: 500px) {';
const STAGE = '  .panel[data-doc="stage"] { left: var(--edge); right: var(--edge); top: auto; bottom: calc(var(--dock-h) + 2 * var(--edge)); width: auto; max-height: calc(100dvh - var(--strip) - var(--dock-h) - 4 * var(--edge)); overflow: visible;';
const at = css.indexOf(`\n${WIDE_SIDEWAYS}\n`);
const body = css.slice(at + WIDE_SIDEWAYS.length + 2, css.indexOf('\n}\n', at));

test('one block on the wide sideways window, after the stage rule it overrides', () => {
  assert.ok(at > 0, 'the block is there');
  assert.equal(css.split(WIDE_SIDEWAYS).length - 1, 1, 'one block on that condition');
  const stage = css.indexOf(STAGE);
  assert.ok(stage > 0, 'the stage (760 px and wider) is held under a dynamic-viewport max-height and does not scroll by itself');
  assert.ok(at > stage, 'the block comes after the stage rule: the same selector, the later rule wins');
  assert.ok(at > css.indexOf('\n@media (max-width: 759px) and (orientation: landscape) and (max-height: 500px) {\n'), 'beside fix-b1-picker\'s block (under 760 px)');
});

test('the block: the stage scrolls by itself; the head\'s line and the creeds are hidden; nothing else', () => {
  assert.equal(body, [
    // (verify-pr816: the scrolling box reaches the dock's top — one --edge lower, one --edge higher, that --edge its own
    //  padding — so the walletless demo's Join button, which stands 8-11 px over the stage's old foot at 844x390 and
    //  852x393, is not cut; the content stands where it stood)
    '  .panel[data-doc="stage"] { bottom: calc(var(--dock-h) + var(--edge)); max-height: calc(100dvh - var(--strip) - var(--dock-h) - 3 * var(--edge)); padding-bottom: var(--edge); overflow: hidden auto; overscroll-behavior: contain; }',
    '  .nations-head p, .bn-creed { display: none; }',
  ].join('\n'));
  assert.doesNotMatch(body, /position|\.nation-confirm|\.nc-|\.notice/, 'the confirm line, its words and notices are not touched (no warning shortened)');
});

test('the walletless demo\'s own sideways layout hides the same two, so the demo on a touch phone does not move', () => {
  assert.ok(demo.includes('body.dpl-sideways-ok .nations-head p{display:none}'));
  assert.ok(demo.includes('body.dpl-sideways-ok .bn-creed{display:none}'));
});

// ---- (launch-lane7, 2026-12-29) … and the start is in sight there when the card opens. The stage scrolled, but its standing leaders and the
// guest's lines left the start 64 px (from the demo 104, under a browser's bars 116) below the edge at 844x390. people/leaders.css, which comes
// after frontier.css on every page, gives the low banners to that window too and puts the start beside the nation's words. Read as text here;
// measured in screens/join-readable.screen.mjs ("sideways the start is in sight when the card opens").
const own = readFileSync(new URL('../../permutation-server/web/frontier/people/leaders.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const join = readFileSync(new URL('../../permutation-server/web/frontier/screens/join.mjs', import.meta.url), 'utf8');
/** What leaders.css says inside the `@media` blocks of exactly this condition, comments out, one line. */
const block = cond => { const out = []; for (let i = own.indexOf(`@media ${cond} {`); i >= 0; i = own.indexOf(`@media ${cond} {`, i + 1)) { let j = own.indexOf('{', i) + 1, depth = 1; const from = j; for (; depth; j++) depth += own[j] === '{' ? 1 : own[j] === '}' ? -1 : 0; out.push(own.slice(from, j - 1)); } return out.join(' ').replace(/\s+/g, ' '); };
const SIDEWAYS = '(orientation: landscape) and (max-height: 500px)', WIDE = `(min-width: 760px) and ${SIDEWAYS}`;

test('every phone held sideways has the low banners, not the standing leaders', () => {
  const low = block(`(max-width: 759px), ${SIDEWAYS}`);
  for (const rule of ['.banners { padding-top: 19px;', '.bn-face, .bn-figure { display: none; }', '.bn-hex { display: block;', '.nc-face { display: none; }']) assert.ok(low.includes(rule), rule);
  assert.ok(own.indexOf(`@media (max-width: 759px), ${SIDEWAYS} {`) > own.indexOf('@media (min-width: 760px) and (max-height: 799px) {'), 'after the block of low windows, whose standing leaders it takes away: the later rule wins');
  assert.match(block('(orientation: landscape) and (max-height: 335px)'), /\.bn-hex \{ display: none; \}/, 'and the lowest windows have the crest and the name alone');
});

test('the start stands beside the nation\'s words, for a visitor without a wallet and for one with', () => {
  const any = block(SIDEWAYS), wide = block(WIDE);
  // the guest's lines are cells of the confirm line itself: both wrappers of screens/join.mjs draw no box
  assert.match(join, /<div class="nc-go">\$\{FS\.recovery\?\.panel\?\.\(\) \?\? html`/); assert.match(join, /: guest\.show \? guestJoin\(FS, guest, pick, busy\)/); assert.match(join, /<div class="nc-guest" data-guest-entry="/);
  assert.ok(any.includes(".nation-confirm:has([data-guest-entry]) { grid-template-columns: minmax(0, 1fr) fit-content(46%); grid-template-areas: 'what go' 'note note';"));
  assert.ok(any.includes('.nc-go:has(> [data-guest-entry]), .nc-guest[data-guest-entry] { display: contents; }'));
  assert.match(any, /\.nc-guest\[data-guest-entry\] > \.nc-btn \{ grid-area: go;[^}]*min-height: 44px;/);
  assert.ok(wide.includes(".nation-confirm:has(> .nc-go > .nc-btn) { grid-template-columns: minmax(0, 1fr) fit-content(46%); grid-template-areas: 'what go';"));
  // (only the one button may stand there: the key apps' list and the recovery file's panel keep the whole width)
  assert.doesNotMatch(wide, /\.nation-confirm \{[^}]*grid-template/);
});

test('the one line to be read before the press stands beside the start, not under it', () => {
  const any = block(SIDEWAYS);
  assert.match(any, /:has\(\[data-home-far\]\) \{ position: static; grid-template-areas: 'far go' 'what go' 'note note'; \}/);
  assert.match(any, /\[data-home-far\] \{ grid-area: far; margin: 0; \}/);
  assert.match(join, /const farLine = \(FS, cls = 'home-status'\) => \{[^\n]*data-home-far="/);
});
