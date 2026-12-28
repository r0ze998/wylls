// p3-practice-phone-readability (2026-12-25): the practice screen is readable on a phone (390 px) and in its wide sheet on
// a desktop, and stays so. The layout itself is measured by screens/practice-readable.screen.mjs (a browser); this file
// holds the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare('frontier/frontier.css'), own = bare('frontier/fx/fx.css'), src = web('frontier/screens/practice.mjs'), report = web('frontier/screens/report.mjs');
/** The first rule with exactly this selector, a line of its own (one inside a media query only when none stands outside). */
const rule = (sel, all) => { const ls = all.split('\n'), l = ls.find(x => x.startsWith(`${sel} {`)) ?? ls.find(x => x.trim().startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test('the sheet that holds the rules is on every page that shows the screen, effects or not', () => {
  const start = web('frontier/fx/index.mjs');
  assert.match(start, /link\.id = 'fx-css'; link\.rel = 'stylesheet'; link\.href = new URL\('\.\/fx\.css', import\.meta\.url\)\.href;/);
  // (linked before anything asks about motion or the ?fx= switch; app.mjs, the one script of both pages, calls it once)
  assert.ok(start.indexOf("'fx-css'; link.rel") < start.indexOf('fx.mount('));
  assert.equal([...web('frontier/app.mjs').matchAll(/^\s*startFx\(\{ map, canvas/gm)].length, 1);
  for (const p of ['practice', 'index']) assert.match(web(`frontier/${p}.html`), /<script type="module" src="app\.mjs"><\/script>/);
});

test("the hosts' table wraps inside its column: it does not push the sheet sideways", () => {
  assert.match(src, /renderRows\(rows, caption\)/);
  assert.match(report, /<table class="stores"><caption class="visually-hidden">/);
  assert.match(rule('.stores td', css), /white-space: nowrap/, 'what the rule below undoes');
  assert.match(rule('.practice .stores td', own), /white-space: normal/);
  assert.match(rule('.practice .stores td:nth-child(2)', own), /width: 9em/, 'the troops keep to one line while there is room');
  // (both forms of the screen, the practice and the "what if" of a report, carry the class the rules name)
  assert.equal([...src.matchAll(/<section aria-labelledby="practice-title" class="practice doc/g)].length, 2);
});

test('the rules of the screen name nothing outside it', () => {
  const lines = own.split('\n').filter(l => /practice/.test(l));
  assert.ok(lines.length >= 7, `${lines.length} rules`);
  for (const l of lines) for (const sel of l.slice(0, l.indexOf('{')).split(/,(?![^(]*\))/)) assert.match(sel, /(^|\s)\.practice(\s|$)/, l);
});

test('a Japanese word is not broken over two lines, and "close" stands on one', () => {
  assert.match(rule(':lang(ja) .practice, :lang(ja) .practice .stores th', own), /word-break: auto-phrase/);
  assert.match(rule('.practice .doc-head > .btn', own), /flex: none/);
  assert.match(src, /<header class="doc-head">[\s\S]{0,900}?<button type="button" class="btn small quiet" data-act="practice-close">/);
});

test("on a desktop the page's notices do not cover the head of the sheet", () => {
  const room = id => Number(rule(`body:has(#${id}:not([hidden])) .practice .doc-head`, own).match(/padding-top: (\d+)px/)?.[1]);
  assert.ok(room('stale-banner') >= 48); assert.ok(room('error-line') >= 96);
  assert.ok(own.indexOf('#stale-banner') < own.indexOf('#error-line'), 'with both up, the larger room counts');
  for (const p of ['practice', 'index']) for (const id of ['stale-banner', 'error-line']) assert.match(web(`frontier/${p}.html`), new RegExp(`id="${id}"`));
});

test('every key of the screen is 44 px high on a phone', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  assert.ok(keys.length >= 7, `${keys.length} keys`);
  for (const k of keys) assert.match(k, /^(btn|scene)\b/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(rule('.btn', css), /min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(rule('.btn.small', css), /min-height: var\(--target\)/);
  assert.match(rule('.scene', css), /min-height: var\(--target\)/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const en = ['en-frontier-play', 'en-frontier-hand', 'en-frontier'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 50, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), /wallet|connect|sign.?up/i); }
  }
  assert.ok(english >= 40, `${english} English lines read`);
});
