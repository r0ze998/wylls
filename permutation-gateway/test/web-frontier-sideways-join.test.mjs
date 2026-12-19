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
