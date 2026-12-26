// fix-topbar-sound-guide-1222 (verify-pr859's two notes): in the right top-bar plaque the sound key was squeezed to 22-34 px
// from 760 to 1279 px (a 36 px key everywhere else), and at 760 px the next-thing chip's "Guide 2/5" line ran 5 px onto the
// chip's arrow. This file reads the stylesheet only (the rules that keep the key's width and give the chip its room, and
// what they must leave alone); the layout itself is measured in a real browser by screens/topbar-sound-guide.screen.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
const START = css.indexOf('/* (fix-topbar-sound-guide-1222');
const END = css.indexOf('\n.nchat-badge {', START);
/** The body of this fix's one `@media <query> { … }` block. */
function media(query) {
  const head = `@media ${query} {\n`, at = css.indexOf(head, START);
  assert.ok(START >= 0 && at > START && at < END, `@media ${query} in this fix's rules`);
  assert.equal(css.indexOf(head, at + 1) > END || css.indexOf(head, at + 1) === -1, true, 'once');
  return css.slice(at, css.indexOf('\n}\n', at));
}

test('the strip\'s round keys never give up their width: flex none (36 px as their own rule says)', () => {
  assert.ok(css.slice(START, END).includes('\n.strip-r .hud-btn { flex: none; }\n'));
  assert.ok(css.includes('\n.strip-r .hud-btn { width: 36px; height: 36px; border-color: transparent;'));
  // (the phone strip's keys are as they were: the touch target)
  assert.ok(css.includes('  .strip-r .hud-btn { width: var(--target); height: var(--target); }'));
});

test('760–1099 px (the chip in two rows): the chip gives up 1 px between its parts and at its sides, its disc and arrow are smaller', () => {
  const m = media('(min-width: 760px) and (max-width: 1099px)');
  assert.ok(m.includes('.strip-r .next-btn:has(> .next-kicker) { column-gap: 4px; padding: 1px 4px 1px 2px; }'));
  assert.ok(m.includes('.strip-r .next-btn .next-ic { padding: 2px; }'));
  assert.ok(m.includes('.strip-r .next-btn .next-go { width: 14px; height: 14px; }'));
});

test('760–899 px: the plaque stands 8 px nearer the dial and its row is 4 px longer; the count line is closer set, at the left', () => {
  const m = media('(min-width: 760px) and (max-width: 899px)');
  assert.ok(m.includes('.strip-r { max-width: calc(50% - var(--dial) / 2 - 14px); padding-left: var(--point); padding-right: 4px; }'));
  assert.ok(m.includes('.strip-r .next-btn:has(> .next-kicker) > .next-kicker { letter-spacing: .01em; text-align: left; }'));
  assert.ok(m.includes('.strip-r .next-btn .next-ic { padding: 1px; }'));
});

test('what the fix leaves alone: #859\'s chat and language rules, the plaque cap elsewhere, the chip\'s own rules; no notices rule, no rule above 1099 px but the keys\' flex', () => {
  const fix = css.slice(START, END);
  assert.ok(START > css.indexOf('.strip-r .nchat-toggle { flex: none; }'), 'after #859\'s rules (equal weight: the later rule wins)');
  assert.ok(START > css.indexOf('  .strip-r .next-btn:has(> .next-kicker) { display: inline-grid;'), 'after the chip\'s two-row rule');
  assert.ok(!/\.feed\b/.test(fix) && !/nchat|lang-box/.test(fix.slice(fix.indexOf('*/'))));
  assert.equal(fix.split('@media').length - 1, 2, 'two blocks, both ending under 1100 px');
  // #859 (fix-topbar-gap-1222), word for word
  assert.ok(css.includes('@media (min-width: 760px) and (max-width: 1099px) {\n  .strip-r .nchat-toggle { padding: 0 3px; gap: 3px; }\n  .lang-box [data-lang-toggle] { padding: 0 4px !important; letter-spacing: .02em; }\n}\n'));
  assert.ok(css.includes('@media (min-width: 760px) and (max-width: 899px) {\n  .strip-r { padding: 0 6px 0 calc(var(--point) + 2px); gap: 3px; }\n  .strip-r .nchat-toggle { padding: 0 2px; }\n  .lang-box [data-lang-toggle] { min-width: 32px !important; }\n}\n'));
  // the plaque's cap and the chip's own rules
  assert.ok(css.includes('max-width: calc(50% - var(--dial) / 2 - 22px); height: var(--plaque); display: flex; align-items: center; gap: 4px;'));
  assert.ok(css.includes('.next-go { flex: none; opacity: .85; }'));
  assert.ok(css.includes('.next-btn .ic { width: 18px; height: 18px; }'));
  assert.ok(css.includes('@media (min-width: 1100px) and (max-width: 1399px) { .strip-r .next-btn { gap: 5px; padding: 0 5px 0 3px; } .strip-r .next-kicker { padding-right: 5px; letter-spacing: .02em; } }'));
});
