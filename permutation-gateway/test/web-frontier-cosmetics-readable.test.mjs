// p3-cosmetics-phone-readability (2026-12-25): the looks fold of the viewer's own village screen (screens/cosmetics.mjs) is
// readable on a phone (390 px) and in the desktop's corner sheet. The layout is measured in a browser by
// screens/cosmetics-readable.screen.mjs (not run in CI); this file holds the markup, the names and the rules it rests on.
// Keyless: it reads source files as text and imports two modules of plain data (the catalogue, the English words); the fold
// itself is drawn in web-frontier-cosmetics-owner-only.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COSMETICS, COSMETIC_SLOTS } from '../../permutation-server/web/frontier/fcosmetics.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), src = web('screens/cosmetics.mjs');
/** The Japanese words of one of the fold's two name tables: `{id: word}`; the word of no look is `none`. */
const table = fn => { const l = src.split('\n').find(x => x.startsWith(`export const ${fn} = `)); return Object.fromEntries([...l.matchAll(/(\w+): L`([^`]+)`/g)].map(m => [m[1], m[2]])); };
const SLOT = table('slotName'), LOOK = table('lookName'), NONE = 'なし';
const LANGS = [['ja', t => t], ['en', t => EN[t]]];

test('every slot and every look has a word of its own in both languages', () => {
  assert.deepEqual(Object.keys(SLOT).sort(), [...COSMETIC_SLOTS].sort());
  assert.deepEqual(Object.keys(LOOK).sort(), COSMETIC_SLOTS.flatMap(s => COSMETICS[s]).sort());
  assert.ok(src.includes(`?? L\`${NONE}\``));
  for (const [lang, say] of LANGS) {
    const words = [...Object.values(SLOT), ...Object.values(LOOK), NONE].map(say);
    for (const w of words) { assert.ok(w, `${lang}: a word is missing`); if (lang === 'en') assert.doesNotMatch(w, /[\u3040-\u30ff\u4e00-\u9fff]/); assert.doesNotMatch(w, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i); }
    assert.equal(new Set(words).size, words.length, `${lang}: two keys read the same`);
  }
});

test('a row is a named group of .seg-btn keys inside a .choice-row, the worn one marked; the fold is a .fold', () => {
  assert.ok(src.includes('<div class="choice-row" role="group" aria-label="${slotName(slot)}"><span class="choice-k">${slotName(slot)}</span><span class="seg">'));
  assert.equal((src.match(/<button\b/g) ?? []).length, 1);
  assert.match(src, /<button type="button" class="seg-btn" data-act="cosmetic"[^`]*aria-pressed="/);
  assert.match(src, /return fold\('v-looks', /);
  assert.ok(src.includes('<span class="fold-val">${wornText(choice)}</span>'));
});

test("a row's keys fit on one line of a 390 px phone's sheet, and the worn looks on one line of the fold's own", () => {
  // 14 px words: a Japanese letter is 14 px wide, a Latin one under 9; 22 px of padding and a 1 px rule to a key. The sheet leaves 346 px.
  const wide = (t, px = 14) => [...t].reduce((n, c) => n + (c.codePointAt(0) > 0x2e7f ? px : px * .64), 0);
  for (const [lang, say] of LANGS) {
    for (const s of COSMETIC_SLOTS) { const w = [null, ...COSMETICS[s]].reduce((n, v) => n + Math.max(44, wide(say(LOOK[v] ?? NONE)) + 23), 0); assert.ok(w <= 346, `${lang} ${s}: ${w}px`); }
    const worn = COSMETIC_SLOTS.map(s => COSMETICS[s].map(v => say(LOOK[v])).sort((a, b) => wide(b) - wide(a))[0]).join(' · ');
    assert.ok(wide(worn, 12) <= 320, `${lang}: ${worn}`);
  }
});

test('the keys and the fold\'s own line are 44 px high on a phone', () => {
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.seg-btn \{ min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(css, /\n\.fold > summary \{[^}]*min-height: var\(--target\)/);
  // the smaller key belongs to the desktop's block alone
  const small = css.indexOf('\n  .seg-btn { min-height: 32px; }'), block = css.lastIndexOf('\n@media', small);
  assert.ok(small > 0 && css.slice(block).startsWith('\n@media (min-width: 760px) {'));
});

test('a row may put its keys below its name, and the fold its worn looks below its title: neither is cut', () => {
  assert.match(css, /\n\.choice-row \{ display: flex; flex-wrap: wrap;/);
  assert.match(css, /\n\.fold-sum \{[^}]*min-width: 0; display: flex; flex-wrap: wrap;/);
});
