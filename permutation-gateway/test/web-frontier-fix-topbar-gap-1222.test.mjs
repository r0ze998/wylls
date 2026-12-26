// fix-topbar-gap-1222 (D-playlocal-823-main-5): the top bar's chat key ("Chat" / 「国の話」) and language key ("日本語" /
// "EN") touched at 844 × 390 — the right plaque is capped in width, the chat key was squeezed below its word, and the
// word ran out of its key onto the language key. This file reads the stylesheet only (the rules that keep the two apart
// and what they must leave alone); the layout itself is measured in a real browser by
// screens/topbar-chat-gap.screen.mjs (12 sizes × languages at 760 px and wider, and the phone strip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
/** The body of the one `@media <query> { … }` block that opens with `first`. */
function media(query, first) {
  const head = `@media ${query} {\n  ${first}`;
  const at = css.indexOf(head);
  assert.ok(at >= 0, `@media ${query} { ${first} …`);
  assert.equal(css.indexOf(head, at + 1), -1, 'once');
  return css.slice(at, css.indexOf('\n}\n', at));
}

test('the chat key never gives up its word\'s width: flex none on the key, the word on one line', () => {
  assert.ok(css.includes('\n.strip-r .nchat-toggle { flex: none; }\n'));
  assert.ok(css.includes('\n.nchat-toggle-label { white-space: nowrap; }\n'));
  // (the key's own rule is as it was: 36 px at least, the quill and the word in a row)
  assert.ok(css.includes('.strip-r .nchat-toggle { position: relative; width: auto; min-width: 36px; padding: 0 6px; gap: 4px; display: inline-flex; align-items: center;'));
});

test('760–1099 px: the chat key and the language key give up side padding (the next-thing chip keeps its room)', () => {
  const m = media('(min-width: 760px) and (max-width: 1099px)', '.strip-r .nchat-toggle { padding: 0 3px; gap: 3px; }');
  assert.ok(m.includes('.lang-box [data-lang-toggle] { padding: 0 4px !important; letter-spacing: .02em; }'));
});

test('760–899 px: also the plaque\'s padding, 1 px of each gap, the language key\'s least width; every gap stays 3 px', () => {
  const m = media('(min-width: 760px) and (max-width: 899px)', '.strip-r { padding: 0 6px 0 calc(var(--point) + 2px); gap: 3px; }');
  assert.ok(m.includes('.strip-r .nchat-toggle { padding: 0 2px; }'));
  assert.ok(m.includes('.lang-box [data-lang-toggle] { min-width: 32px !important; }'));
});

test('what the fix leaves alone: the word is hidden under 760 px only; the phone strip, the desktop keys and the plaque cap are as they were', () => {
  assert.equal(css.split('.nchat-toggle-label { display: none; }').length - 1, 1, 'one rule hides the word');
  assert.ok(css.includes('@media (max-width: 759px) { .nchat-toggle-label { display: none; }'));
  assert.ok(css.includes('.lang-box [data-lang-toggle] { min-width: 40px !important; min-height: 36px; height: 36px; padding: 0 8px !important;'));
  assert.ok(css.includes('  .lang-box [data-lang-toggle] { min-width: var(--target) !important; min-height: var(--target); height: var(--target); }'));
  assert.ok(css.includes('.strip-r { justify-content: flex-end; padding: 0 8px 0 calc(var(--point) + 6px); }'));
  assert.ok(css.includes('  .strip-r { flex: none; padding: 0 3px 0 calc(var(--point) + 1px); gap: 0; }'));
  assert.ok(css.includes('max-width: calc(50% - var(--dial) / 2 - 22px); height: var(--plaque); display: flex; align-items: center; gap: 4px;'));
  // (the fix's blocks come after the key's own rule, so they win at equal weight; none of them names the notices column)
  const own = css.indexOf('.strip-r .nchat-toggle { position: relative;'), fix = css.indexOf('.strip-r .nchat-toggle { flex: none; }');
  assert.ok(own >= 0 && fix > own);
  const end = css.indexOf('\n}\n', css.indexOf('@media (min-width: 760px) and (max-width: 899px) {\n  .strip-r { padding', fix));
  assert.ok(!/\.feed\b/.test(css.slice(fix, end)));
});
