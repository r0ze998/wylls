// p3-inspect-phone-readability (2026-12-25): the selection inspector (hud/inspect.mjs) is readable on a phone (390 px) and
// in the desktop's corner drawer. The layout is measured in a browser by screens/inspect-readable.screen.mjs (not run in
// CI); this file holds the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unparted } from '../../permutation-server/web/lang/ja-lines.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/inspect.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** The first rule with exactly this selector, a line of its own. */
const rule = sel => { const l = css.split('\n').find(x => x.startsWith(`${sel} {`)); assert.ok(l, `no rule for ${sel}`); return l; };

test('a Japanese word of the card, and of the one line on a dock screen, is not broken over two lines', () => {
  const roots = [...src.matchAll(/<(?:section|div) class="((?:inspect|sel-brief)\b[^"]*)"/g)].map(m => m[1]);
  assert.deepEqual(roots, ['sel-brief village-read', 'inspect village-read', 'inspect village-read']);
  const line = web('frontier/people/leaders.css').split('\n').find(l => l.startsWith(':lang(ja)') && l.includes('.village-read'));
  assert.match(line ?? '', /word-break: auto-phrase/);
  for (const page of ['index', 'spectate']) assert.match(web(`frontier/${page}.html`), /<link rel="stylesheet" href="people\/leaders\.css">/);
  // the two words the phrase breaking still cuts are kept whole
  assert.match(src, /chip\(unparted\(turnTermsOn\(\)/);
  assert.match(src, /unparted\(L`前に見た範囲です。土地と村を、色を落として描きます。`\)/);
  assert.equal(String(unparted('色を落として描きます。となりの農場は')[1]), '<span class="nowrap">落として</span>'); assert.equal(String(unparted('。となりの農場は')[1]), '<span class="nowrap">となりの</span>');
  assert.match(rule('.nowrap'), /white-space: nowrap/);
});

test("how another nation's village stands to you is a chip under the nation's, so the two leave the village's name its room", () => {
  const tag = src.split('\n').find(l => l.includes('const relTag = ')) ?? '';
  assert.match(tag, /html`<br><span class="chip chip-\$\{relId === 'ally' \? 'ok' : 'bad'\}" data-rel-tag="\$\{relId\}">/);
  assert.match(src, /html`<span>\$\{chip\([^\n]*factionName\(site\.faction\)\}`\)\}\$\{relTag\}<\/span>`/);
  // the side of a card's head never shrinks: what stands in it takes its width from the name, and a name longer than what is
  // left parts inside its column (it ran under the chip on a phone 320 px wide)
  assert.match(rule('.c-side'), /flex: none/);
  assert.match(rule('.inspect > .c-head .c-titles'), /grid-template-columns: minmax\(0, 1fr\)/);
});

test('every key of the card is a .btn, 44 px high on a phone, in a row that wraps', () => {
  const keys = [...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]);
  assert.equal(keys.length, (src.match(/<button\b/g) ?? []).length);
  assert.ok(keys.length >= 5, `${keys.length} keys`);
  for (const k of keys) assert.match(k, /^btn\b/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(rule('.btn.small'), /min-height: var\(--target\)/);
  assert.match(rule('.actions'), /flex-wrap: wrap/);
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, en = web('lang/en-frontier-play.mjs').split('\n');
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 50, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, word);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), word); }
  }
  assert.ok(english >= 30, `${english} English lines read`);
});
