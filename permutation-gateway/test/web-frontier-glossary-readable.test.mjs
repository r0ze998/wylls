// p3-glossary-phone-readability (2026-12-25): the glossary (hud/glossary.mjs) at 390 px and 1440 px. Measured in a browser
// by screens/glossary-readable.screen.mjs (not run in CI); this file holds the markup, the words and the rules it rests on.
// Keyless: it makes no key and signs nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERMS, renderTerm, renderGlossary, termButton } from '../../permutation-server/web/frontier/hud/glossary.mjs';
import drawers from '../../permutation-server/web/lang/en-drawers.mjs';
import hand from '../../permutation-server/web/lang/en-frontier-hand.mjs';
import frontier from '../../permutation-server/web/lang/en-frontier.mjs';
import play from '../../permutation-server/web/lang/en-frontier-play.mjs';

const EN = { ...drawers, ...frontier, ...hand, ...play };
const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = web('frontier.css'), leaders = web('people/leaders.css'), app = web('app.mjs');

test('a definition in the popover breaks no Japanese word over two lines: it wears the class of that rule', () => {
  for (const [k, t] of Object.entries(TERMS)) assert.ok(String(renderTerm(k)).includes(`<p class="village-read">${t.text()}</p>`), k);
  assert.match(leaders, /:lang\(ja\) :is\([^)]*\.village-read[,)][^{]*\{ word-break: auto-phrase; \}/);
});

test('the list has the same rule from the card of folds it stands in', () => {
  assert.match(leaders, /:lang\(ja\) :is\([^)]*\.vcard-folds[,)][^{]*\{ word-break: auto-phrase; \}/);
  assert.ok(app.includes("['more-glossary', 'tome', L`用語集`, glossary.renderGlossary()]") && app.includes('<section class="vcard vcard-folds"'));
  const list = String(renderGlossary());
  for (const [k, t] of Object.entries(TERMS)) assert.ok(list.includes(`<dt>${t.name()}</dt><dd>${t.text()}</dd>`), k);
});

test('a popover holds two keys, close and the list, and no other "?"; a "?" says what it explains', () => {
  for (const [k, t] of Object.entries(TERMS)) {
    const s = String(renderTerm(k));
    assert.deepEqual([...s.matchAll(/data-act="([\w-]+)"/g)].map(m => m[1]), ['term-close', 'glossary-open'], k);
    assert.ok(String(termButton(k)).includes(`aria-label="${t.name()}とは"`), k);
  }
  assert.equal(String(renderTerm('no-such-term')), ''); assert.equal(String(termButton('no-such-term')), '');
});

test('the "?" and the close key are 44 px on a phone', () => {
  const at = css.indexOf('\n  .term-q { width: 44px; height: 44px;'), block = css.lastIndexOf('\n@media', at);
  assert.ok(at > 0 && css.slice(block).startsWith('\n@media (max-width: 759px) {'));
  assert.ok(css.slice(block, at).includes('\n  .pop-x { min-width: var(--target); }'));
});

test('every term has its name in English, and no word of the glossary speaks of what the player never sees', () => {
  for (const [k, t] of Object.entries(TERMS)) {
    assert.ok(EN[t.name()], `${k}: no English name`);
    assert.doesNotMatch(`${t.name()} ${t.text()} ${EN[t.name()]} ${EN[t.text()] ?? ''}`, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, k);
  }
});
