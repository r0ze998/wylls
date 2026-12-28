// p3-join-phone-readability (2026-12-25): the join screen's words can be read on a phone (390 px) and on the desktop, and
// stay so. The layout and the contrast are measured by screens/join-readable.screen.mjs (a browser); this file holds the
// rules and the markup they rest on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const plain = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
const base = plain(web('frontier.css')), css = plain(web('people/leaders.css')), join = web('screens/join.mjs'), keys = web('fdelegation.mjs');
/** The declarations of the one rule of leaders.css with exactly this selector. */
const rule = sel => { const l = css.split('\n').filter(x => x.startsWith(`${sel} {`)); assert.equal(l.length, 1, `one rule for ${sel}`); return l[0].slice(sel.length); };
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const token = name => { const m = new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(base); assert.ok(m, `--${name}`); return m[1]; };
const NFT = '.panel[data-kind="nation"] [aria-labelledby="join-nft"]';
/** The confirm line's ground on a phone (frontier.css). */
const PLATE = /\.nation-confirm \{ position: sticky;[^}]*background: (#[0-9a-f]{6})/.exec(base)?.[1];

test('a Japanese line of every card of the screen breaks between phrases', () => {
  const cards = ['.nations', '.wait-card', ...['wallet', 'key', 'agent', 'nft'].map(x => `[aria-labelledby="join-${x}"]`)];
  const names = (line, card) => line.split(card).slice(1).some(after => !/^[\w-]/.test(after));
  // leaders.css has other screens' phrase rules too (the village's): the join screen's is the one that names its cards.
  const l = css.split('\n').filter(x => x.includes(':lang(ja)') && x.includes('word-break: auto-phrase') && cards.some(c => names(x, c)));
  assert.equal(l.length, 1, 'one phrase rule names the join cards');
  for (const card of cards) assert.ok(names(l[0], card), card);
  for (const x of ['class="nations"', 'class="vcard wait-card', 'aria-labelledby="join-wallet"', 'aria-labelledby="join-key"', 'aria-labelledby="join-nft"']) assert.ok(join.includes(x), x);
  assert.ok(keys.includes('aria-labelledby="join-agent"'));
});

test('what stands on the dark plate has the plate\'s inks, not the paper\'s', () => {
  assert.ok(PLATE, 'the confirm line\'s ground');
  for (const ink of ['hud-ink', 'hud-ink-2', 'brass-hi', 'ivory']) assert.ok(contrast(token(ink), PLATE) >= 4.5, ink);
  for (const ink of ['ink', 'ink-2', 'accent']) assert.ok(contrast(token(ink), PLATE) < 4.5, `${ink} is for paper`);
  assert.match(rule('.nc-wallet .wallet-get a'), /color: var\(--brass-hi\)/);
  assert.match(rule('.nation-confirm > .muted'), /color: var\(--hud-ink-2\)/);
  assert.match(rule('.nation-confirm > .notice[data-home-dropped]'), /background: rgba\(0,0,0,\.3\); color: var\(--hud-ink\)/);
  assert.match(join, /<p class="muted" role="status" data-homes="loading">/);
  assert.match(join, /<p class="notice" role="status" data-home-dropped=/);
  assert.match(join, /<p class="muted wallet-get"/);
});

test('the resident card over the banners has a plate of its own, with the plate\'s words and keys', () => {
  assert.match(rule(NFT), /background: [^;]*var\(--plate-bg\);[^}]*color: var\(--hud-ink\)/);
  assert.match(rule(`${NFT} :is(.muted, .blocked)`), /color: var\(--hud-ink-2\)/);
  assert.match(rule(`${NFT} .btn`), /background: linear-gradient\(180deg, #24463e, #152b26\); color: var\(--ivory\)/);
});

test('every key is a .btn, a banner or a row, 44 px high on a phone; the screen sets no style of its own', () => {
  for (const [, c] of join.matchAll(/<button\b[^>]*?class="([^"$]*)/g)) assert.match(c, /^(btn\b|banner-pick\b|doc-row\b)/);
  assert.match(base, /:root \{[^}]*--target: 44px/);
  assert.match(base, /\n\.btn \{[^}]*min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(base, /\n\.panel a \{[^}]*min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(base, /\n\.doc-row \{[^}]*min-height: var\(--target\)/);
  assert.match(base, /\n {2}\.banner-pick \{[^}]*min-height: var\(--target\)/);
  assert.doesNotMatch(join, /\sstyle="/);
});
