// p3-host-phone-readability (2026-12-25): the hosts screen is readable on a phone (390 px) and on the desktop, and stays
// so. The layout itself is measured by screens/host-readable.screen.mjs (a browser); this file holds the markup and the
// rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, '');
const css = bare('frontier/frontier.css'), up = bare('frontier/uplift.css'), src = web('frontier/screens/host.mjs');
/** The first rule with exactly this selector, a line of its own. */
const rule = (sel, all = css) => { const l = all.split('\n').find(x => x.startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test("another village's mark stands beside its name, and the row wraps", () => {
  assert.match(src, /class="hosts-others">[\s\S]{0,120}<ul class="list">\$\{others\.map\(o => html`<li>\$\{icon\('home'\)\}<strong>/);
  assert.match(rule('.ic'), /display: block; flex: none/, 'the mark is a block: only a row that is a flex box keeps it beside the name');
  assert.match(rule('.hosts-others .list > li', up), /display: flex; flex-wrap: wrap; align-items: center/);
  assert.match(web('frontier/index.html'), /href="frontier\.css"[\s\S]*href="uplift\.css"/);
});

test('a Japanese word of the hosts screen is not broken over two lines', () => {
  const l = up.split('\n').find(x => x.startsWith(':lang(ja) :is(') && x.includes('hosts-title'));
  assert.match(l ?? '', /word-break: auto-phrase/);
  // every part of the screen is named in it, by the names the markup uses
  for (const [part, markup] of [['[aria-labelledby="hosts-title"]', 'aria-labelledby="hosts-title"'], ['.hosts-of', 'hosts-of"'], ['.hosts-unread', 'class="hosts-unread"'], ['.hosts-others', 'class="hosts-others"'], ['p[data-hosts]', '<p class="muted" role="status" data-hosts="unknown"']]) {
    assert.ok(l.includes(part), part); assert.ok(src.includes(markup), markup);
  }
});

test('every key of the screen is a .btn, 44 px high on a phone, in a row that wraps', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  assert.ok(keys.length >= 10, `${keys.length} keys`);
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(rule('.btn'), /min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(rule('.btn.small'), /min-height: var\(--target\)/);
  assert.match(rule('.actions'), /display: flex; flex-wrap: wrap/);
  assert.match(rule('.list .btn'), /max-width: 100%/);
});

test("a host's lines span its card, and its name and chip wrap instead of being cut", () => {
  assert.match(rule('.host-card > p, .host-card > .host-ways'), /grid-column: 1 \/ -1/);
  assert.match(rule('.host-acts'), /grid-column: 1 \/ -1/);
  assert.match(rule('.host-main'), /min-width: 0/);
  assert.match(rule('.host-top'), /flex-wrap: wrap/);
  for (const all of [css, up]) for (const [, sel, body] of all.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.host-(card|main|top|name|where|acts|ways|stamina|v)\b|\.hosts\b|\.hosts-/.test(sel) && !/\.bar\b/.test(sel)) assert.doesNotMatch(body, /nowrap|line-clamp|max-height|text-overflow|overflow(-[xy])?: *(hidden|clip)/, sel.trim());
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const en = ['en-frontier-play', 'en-frontier-hand', 'en-frontier'].flatMap(f => { try { return web(`lang/${f}.mjs`).split('\n'); } catch { return []; } });
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 40, `${said.length} lines read`);
  let english = 0; // (「通信の状態を確かめてください」, "Check your connection.", is the network's: the one line let through)
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2).replace('Check your connection.', ''), /wallet|connect|sign.?up/i); }
  }
  assert.ok(english >= 30, `${english} English lines read`);
});
