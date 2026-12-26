// p3-guide-phone-readability (2026-12-25): the on-map guide's own words (hud/guide.mjs) at 390 px and on the desktop: the key
// that goes to the step's target (goText), the three levels (GUIDE_TEXT), the target's label (guideLabel). Measured in a
// browser by screens/guide-readable.screen.mjs (not run in CI): nothing cut, nothing over other words, every key 44 px on
// a phone. This file holds what makes it so. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/guide.mjs'), app = web('frontier/app.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d);
const part = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
const words = s => [...s.matchAll(/\bL`([^`$]*)`/g)].map(m => m[1]);
const LEVELS = words(part('export const GUIDE_TEXT', ';\n')), GO = words(part('export function goText', '\n}')), LABELS = words(part('export const guideLabel', ';\n'));
const table = ['en-frontier-play', 'en-frontier'].map(f => web(`lang/${f}.mjs`)).join('\n');
const english = key => { const m = [`'${key}': `, `"${key}": `].map(k => table.indexOf(k)).filter(i => i >= 0); assert.ok(m.length, `no English for ${key}`); return /^(['"])((?:\\.|(?!\1).)*)\1/.exec(table.slice(m[0] + key.length + 4))[2].replace(/\\(.)/g, '$1'); };

test('the guide has three levels, six keys and six labels, each with its English', () => {
  assert.deepEqual([LEVELS.length, GO.length, LABELS.length], [3, 6, 6]);
  for (const w of [...LEVELS, ...GO, ...LABELS]) assert.ok(english(w).length > 0, w);
});

test('its words are no longer than the ones measured to fit one line of the phone row and the desktop strip', () => {
  // (a longer one may fit: run screens/guide-readable.screen.mjs, then raise the number)
  for (const w of GO) { assert.ok(w.length <= 13, `${w}: ${w.length}`); assert.ok(english(w).length <= 28, `${english(w)}: ${english(w).length}`); }
  for (const w of LEVELS) { assert.ok(w.length <= 4, w); assert.ok(english(w).length <= 13, english(w)); }
});

test('on a phone narrower than the 390 px they were measured at, the row says them a size smaller', () => {
  const small = web('frontier/conquest-hand.css').replace(/\/\*[\s\S]*?\*\//g, '').split('\n@media ').filter(b => b.startsWith('(max-width: 389px)')).join('\n');
  assert.match(small, /\.panel\[data-sheet="peek"\] \.next-row-t strong \{ font-size: var\(--t2\); letter-spacing: 0; \}/);
  assert.match(web('frontier/index.html'), /href="frontier\.css"[\s\S]*href="conquest-hand\.css"/, 'the later sheet decides');
});

test('the level is a row of three keys under More, 44 px high on a phone, the chosen one marked', () => {
  assert.match(app, /guide\.GUIDE_LEVELS\.map\(v => html`<button type="button" class="seg-btn" data-act="guide-level" data-v="\$\{v\}" aria-pressed=/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.ok(own('.seg-btn').some(d => /min-height: var\(--target\); min-width: var\(--target\)/.test(d)));
  assert.ok(own('.choice-row').some(d => /flex-wrap: wrap/.test(d)));
});

test("the target's label stays off the map: the guide is named once, in the top strip or the phone's row", () => {
  assert.match(app, /guideChip: true/);
  assert.match(web('frontier/map/fmap.mjs'), /if \(guide && !src\.guideChip\) paintGuide\(/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  for (const w of [...LEVELS, ...GO, ...LABELS]) for (const s of [w, english(w)]) assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
