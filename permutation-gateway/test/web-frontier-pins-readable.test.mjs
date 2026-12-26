// p3-pins-phone-readability (2026-12-25): the list of map pins is readable on a phone (390 px) and on the desktop. The
// names themselves are held by web-frontier-wave4.test.mjs, the layout by screens/pins-readable.screen.mjs (a browser);
// this file holds the markup and the rules both rest on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, ''), css = bare('frontier/frontier.css'), src = web('frontier/hud/pins.mjs');
const list = src.slice(src.indexOf('export function renderPins'));

test('a long name takes two lines beside its icon, not under it', () => {
  assert.match(list, /\$\{icon\('pin'\)\}<span class="plate-text">\$\{drawnName\(x, FS\)\}<\/span><\/button>/);
  // (.btn wraps its parts: only a part that may shrink from nothing stays on the icon's line)
  assert.match(css, /\n\.btn \{[^}]*flex-wrap: wrap/);
  assert.match(css, /\n\.plate-text \{[^}]*flex: 1 1 0; min-width: 0;/);
});

test('Japanese words stay whole, on the game page and on the spectator page', () => {
  assert.match(list, /<section class="village-read" aria-labelledby="pins-title">/);
  assert.match(bare('frontier/people/leaders.css'), /:lang\(ja\) :is\([^)]*\.village-read\b[^)]*\) \{ word-break: auto-phrase; \}/);
  for (const page of ['index', 'spectate']) assert.match(web(`frontier/${page}.html`), /href="people\/leaders\.css"/, page);
});

test('the keys are 44 px on a phone, and no rule cuts their words', () => {
  assert.deepEqual([...list.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]), ['btn small', 'btn small quiet']);
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn\.small \{ min-height: var\(--target\)/);
  assert.match(css, /\n\.btn \{[^}]*min-width: var\(--target\)/);
  let rules = 0;
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.(pins|plate-text)\b/.test(sel)) { rules++; assert.doesNotMatch(body, /nowrap|line-clamp|max-height|text-overflow|overflow(-[xy])?: *(hidden|clip)/, sel.trim()); }
  assert.ok(rules >= 3, `${rules} rules read`);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, en = web('lang/en-frontier-play.mjs');
  const said = [...src.matchAll(/\bL`([^`$]+)`/g)].map(m => m[1]);
  assert.deepEqual(said, ['ピン', 'ピンを外す', '地図でマスや州を選び、「ピンを立てる」で印を付けられます（この端末に保存）。']);
  for (const s of said) { assert.doesNotMatch(s, word); const e = en.split(`'${s}': '`)[1]?.split("'")[0]; assert.ok(e, `no English for ${s}`); assert.doesNotMatch(e, word); }
});
