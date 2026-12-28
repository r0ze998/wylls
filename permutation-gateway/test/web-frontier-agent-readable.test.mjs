// p3-agent-phone-readability (2026-12-25): the owner's agent page can be read and pressed on a phone (390 px) and on the
// desktop, and stays so. The layout and the contrast are measured by screens/agent-readable.screen.mjs (a browser); this
// file holds the rules and the markup they rest on. It reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/agent.css').replace(/\/\*[\s\S]*?\*\//g, ''), page = web('frontier/fagent.mjs');
const parts = css.split('@media (max-width: 760px) {'), phone = parts[1]?.split('\n}')[0];

test('Japanese breaks between phrases, and the page\'s language reaches the root', () => {
  assert.match(css, /\n:root:lang\(ja\) \{ word-break: auto-phrase; \}/);
  assert.match(web('lang.mjs'), /doc\.documentElement\.lang = current/);
  assert.deepEqual([...css.matchAll(/([^\n{}]*) \{[^}]*word-break: break-all/g)].map(m => m[1]), ['.agent-token'], 'only the token is cut anywhere');
});

test('on a phone every key, field and box to tick is a 44 px target, and a field\'s type does not make the phone zoom in', () => {
  assert.equal(parts.length, 2, 'one block for the phone');
  assert.match(phone, /\.brand \{[^}]*min-width: 44px; min-height: 44px/);
  assert.match(phone, /\.btn \{ min-height: 44px; margin: 4px 0; \}/);
  assert.match(phone, /\.agent-form input:not\(\[type\]\) \{ box-sizing: border-box; min-height: 44px; font-size: 16px; \}/);
  assert.match(phone, /\.agent-check \{ min-width: 44px; min-height: 44px; \}/);
  // every key of the page is a .btn, every field stands in an .agent-form
  const buttons = [...page.matchAll(/<button\b[^>]*>/g)].map(m => m[0]);
  assert.ok(buttons.length > 10);
  for (const b of buttons) assert.match(b, /class="btn\b/, b);
  for (const [f] of page.matchAll(/<form\b[^>]*>/g)) assert.match(f, /class="agent-form\b/, f);
  for (const [i] of page.matchAll(/<input\b[^>]*>/g)) assert.match(i, /^<input (name=|type="checkbox")/, i);
});

test('on a phone a history entry\'s words have the whole card, under its time, category and amount', () => {
  assert.match(phone, /\.agent-history tr \{ display: grid; grid-template-columns: 7em 8em 1fr;/);
  assert.match(phone, /\.agent-history :is\(th, td\):last-child \{ grid-column: 1 \/ -1; \}/);
  assert.match(phone, /\.agent-history :is\(th, td\) \{[^}]*min-width: 0; overflow-wrap: anywhere/);
  assert.equal((/<table class="agent-history"><thead><tr>(.*?)<\/tr>/.exec(page)?.[1].match(/<th>/g) ?? []).length, 4, 'three short columns and the words');
});
