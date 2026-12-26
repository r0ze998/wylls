// p3-proto-phone-readability (2026-12-25): what the prototype rule "banners" says (hud/proto.mjs) at 390 px and on a
// desktop. Measured in a browser by screens/proto-readable.screen.mjs (not run in CI): no Japanese word broken in the
// cards and lines, the closed score's note whole, every key of a phone 44 px high. This file holds the markup that makes it so.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const src = web('hud/proto.mjs'), rules = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
/** The source of one function, to the next one at the start of a line. */
const part = name => { const at = src.search(new RegExp(`(export )?function ${name}\\(`)); assert.ok(at >= 0, name); return src.slice(at, src.indexOf('\n}\n', at) + 2); };

test('the class that keeps Japanese words whole still does', () => {
  const rule = [...rules('people/leaders.css').matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, s]) => /:lang\(ja\)/.test(s) && /\.village-read\b/.test(s));
  assert.match(rule?.[2] ?? '', /word-break:\s*auto-phrase/);
});

test('every card and line of the prototype that takes more than one line carries it', () => {
  const pop = part('bannerPop');
  assert.match(pop, /const whole = card => html`<div class="village-read">\$\{card\}<\/div>`/);
  assert.equal((pop.match(/return whole\((own|raise|foe|none)Card\(/g) ?? []).length, 5);
  assert.doesNotMatch(pop, /return (own|raise|foe|none)Card\(/);
  const places = src.match(/<p class="pop-line[^"]*proto-place[^"]*"/g) ?? [];
  assert.ok(places.length >= 7, String(places.length));
  for (const p of places) assert.match(p, /village-read/, p);
  for (const c of ['proto-prov', 'proto-tile', 'vcard onboarding proto-guide', 'vcard proto-legend-hud', 'proto-note pt-how', 'proto-note pt-note']) assert.ok(src.includes(`class="${c} village-read"`), c);
  assert.match(src, /export function marchLine\(FS, order\) \{ const line = marchLineOf\(FS, order\); return line \? html`<div class="village-read">\$\{line\}<\/div>` : ''; \}/);
  assert.match(part('armedNote'), /<span class="village-read"><span class="an-long">/);
});

test('a phone\'s closed score: the note stands in a box of its own, so that it may wrap, and a press on it opens the score', () => {
  const t = part('ticker');
  assert.match(t, /\$\{open \? note : html`<div class="village-read" data-act="proto-ticker">\$\{note\}<\/div>`\}/);
  // (the rule that keeps a note on one line and cuts it is for a note right after the closed score's button)
  assert.match(rules('proto-hand.css'), /\.proto-ticker:not\(\.open\) \+ \.pt-note \{[^}]*white-space: nowrap; overflow: hidden/);
  assert.match(web('app.mjs'), /'proto-ticker': \(\) =>/);
});

test('the prototype asks for nothing outside the game', () => {
  const words = [...src.matchAll(/L`([^`]*)`/g)].map(m => m[1]);
  assert.ok(words.length >= 60, String(words.length));
  for (const w of words) assert.doesNotMatch(w, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
