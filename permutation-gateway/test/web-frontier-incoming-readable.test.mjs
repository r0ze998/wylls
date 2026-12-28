// p3-incoming-phone-readability (2026-12-25): the warnings of arrivals (screens/incoming.mjs) at 390 px and in the desktop
// drawer. Measured in a browser by screens/incoming-readable.screen.mjs (not run in CI): nothing cut, nothing over other
// words, no sideways scroll, every key 44 px high on a phone. This file holds the markup and the rules that make it so.
// Keyless: it reads two source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, ''), inc = web('screens/incoming.mjs');
const view = inc.slice(inc.indexOf('function warningItem('));
/** Every rule of the sheet as [selector, declarations] (the innermost blocks: what stands in an @media is among them). */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');

test('each warning is one list line that wraps; its keys are real buttons of the small size', () => {
  assert.match(view, /<ul class="list incoming">\$\{w\.map\(x => warningItem\(FS, x, rd\.ctx\)\)\}<\/ul>/);
  assert.equal((view.match(/<li class="warn">\$\{warningText\(w, FS\)\}/g) ?? []).length, 2, 'with its village, and without it');
  const keys = view.match(/<button [^>]*?data-act="[\w-]+"/g) ?? [];
  assert.deepEqual(keys.map(k => /data-act="([\w-]+)"/.exec(k)[1]), ['incoming-village', 'incoming-village', 'incoming-goto', 'incoming-return']);
  for (const k of keys) assert.match(k, /^<button type="button" class="btn small" /);
  assert.equal((view.match(/<p class="muted how-line"/g) ?? []).length, 3, 'not checked, no rules, none coming');
});

test('no rule cuts a warning short or keeps it on one line', () => {
  const on = rules.filter(([s]) => s.split(',').some(x => /(^|\s)\.(warn|how-line|incoming|incoming-card|incoming-hosts)$|^\.list( > li)?$/.test(x.trim())) && !/\.goal-flag|\.dial-pop/.test(s));
  assert.ok(on.length >= 5, 'the card\'s rules are there');
  for (const [s, d] of on) assert.doesNotMatch(d, /text-overflow|line-clamp|nowrap|overflow(-[xy])?:\s*(hidden|clip)|(?<!min-)(?<![-\w])height:|max-height|position:\s*(absolute|fixed)/, s);
  assert.match(css, /overflow-wrap: break-word/, 'a long unbroken word wraps instead of running out');
});

test('the keys: 44 px high on a phone, wrapping, never wider than the card', () => {
  assert.match(own('.btn.small'), /min-height: var\(--target\)/);
  assert.match(css, /--target: 44px/);
  assert.match(own('.actions'), /flex-wrap: wrap/);
  assert.match(own('.list .btn'), /max-width: 100%/);
  for (const [s, d] of rules) if (/\.incoming(-card|-hosts)?(?![\w-])/.test(s)) assert.doesNotMatch(d, /min-height/, `${s}: the keys keep the size of every small key`);
});

test('the card asks for nothing outside the game', () => {
  const words = [...inc.matchAll(/L`([^`]*)`/g)].map(m => m[1]);
  assert.ok(words.length >= 15);
  for (const w of words) assert.doesNotMatch(w, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
});
