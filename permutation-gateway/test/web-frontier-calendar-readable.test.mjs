// p3-calendar-phone-readability (2026-12-25): the calendar of the player's own timers (hud/calendar.mjs) is readable on a
// phone (390 px) and on a desktop. The layout is measured in a browser by screens/calendar-readable.screen.mjs (not run in
// CI); this file holds the markup, the rules and the words it rests on (the order of the rows: web-frontier-fix-tg3.test.mjs).
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/calendar.mjs'), app = web('frontier/app.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const card = app.slice(app.indexOf('function notifyMarkup(FS)'), app.indexOf("document?.addEventListener?.('visibilitychange', front)"));
const part = card.slice(card.indexOf('<h4>'));

test('the rows wrap (nothing cuts them), and the key that saves the file is 44 px on a phone', () => {
  assert.match(part, /<ul class="notify-ics">[^\n]*<li>\$\{when\(e\)\} · \$\{e\.title\[lang\(\)\] \?\? e\.title\.ja\}<\/li>/);
  assert.match(part, /<button type="button" class="btn" data-act="ics-download"/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(css, /(^|\})\s*\.btn \{[^}]*min-height: var\(--target\)/);
  for (const [, s, d] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.notify-/.test(s)) assert.doesNotMatch(d, /text-overflow|line-clamp|nowrap|overflow: hidden/, s);
});

/** The words of a source: the text of each L`…`, with its places as the dictionary writes them. */
const said = s => [...s.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => { let n = 0; return m[1].replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`); });

test('the words, on the page and in the file: English for every line, and never a wallet, a connection or signing up in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, en = ['en-frontier', 'en-frontier-play'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  assert.ok(said(src).length >= 14 && said(part).length >= 9, `${said(src).length} + ${said(part).length} lines read`);
  for (const s of [...said(src), ...said(part)]) {
    assert.doesNotMatch(s, word);
    const at = en.filter(l => l.includes(`"${s}":`) || l.includes(`'${s}':`));
    assert.ok(at.length, `no English for: ${s}`);
    for (const l of at) assert.doesNotMatch(l.slice(l.indexOf(s) + s.length), word, s);
  }
});
