// p3-milestones-phone-readability (2026-12-25): the milestone banner and the world's timeline are readable on a phone
// (390 px) and on the desktop. The titles as drawn are held by web-frontier-wave4.test.mjs, the layout by
// screens/milestones-readable.screen.mjs (a browser); this file holds the markup and the rules both rest on.
// Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { titleLines } from '../../permutation-server/web/lang/ja-lines.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const bare = f => web(f).replace(/\/\*[\s\S]*?\*\//g, ''), css = bare('frontier/frontier.css'), src = web('frontier/hud/milestones.mjs');

test('Japanese words stay whole at the end of a line, in the banner and in the timeline', () => {
  const rule = bare('frontier/people/leaders.css').match(/:lang\(ja\) :is\(([^)]*)\) \{ word-break: auto-phrase; \}/);
  assert.ok(rule, 'the rule for whole words');
  const held = rule[1].split(',').map(s => s.trim());
  assert.ok(held.includes('.village-read') && held.includes('.vcard-folds'));
  assert.match(src, /<div class="mile-text village-read">/, 'the banner');
  // the timeline is a fold of the card that has the rule
  assert.match(web('frontier/app.mjs'), /\['more-timeline',[^\]]*milestones\.renderTimeline\(FS\.mileRecord\)\][\s\S]{0,300}?class="vcard vcard-folds"/);
});

test('every title goes through titleOf, which keeps the words of a place whole', () => {
  assert.match(src, /const titleOf = m => titleLines\(TEXT\[m\.kind\]\?\.title\(m\) \?\? ''\);\n/);
  assert.equal(titleLines('最初の勝利：シンダー方面・第104輪の州'), '最初の勝利：\u200bシンダー方\u2060面・\u200b第\u2060104輪の\u2060州');
  assert.equal(titleLines('第12輪がひらいた'), '第\u206012輪がひらいた');
  assert.equal(titleLines('First victory: Cinder side, ring 104'), 'First victory: Cinder side, ring 104');
  assert.equal(src.match(/\btitleOf\((m|x)\)/g).length, 2, 'the banner and the timeline');
  assert.equal(src.match(/\.title\(/g).length, 1, 'no other way to a title');
});

test('the keys of both are 44 px on a phone, and no rule cuts their words', () => {
  assert.deepEqual([...src.matchAll(/<button\b[^>]*?class="([^"]*)"/g)].map(m => m[1]), ['btn small', 'btn small']);
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn\.small \{ min-height: var\(--target\)/);
  assert.match(css, /\n\.btn \{[^}]*min-width: var\(--target\)/);
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.(mile-[a-z]+|timeline|tl-[a-z]+)\b/.test(sel)) assert.doesNotMatch(body, /nowrap|line-clamp|max-height|text-overflow|overflow(-[xy])?: *(hidden|clip)/, sel.trim());
});

test('their words never speak of a wallet, a connection or signing up, in either language', () => {
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i;
  const en = ['en-frontier.mjs', 'en-frontier-play.mjs'].map(f => { try { return web(`lang/${f}`); } catch { return ''; } }).join('\n').split('\n');
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{[^{}]*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 16, `${said.length} lines read`);
  let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, word);
    let n = 0; const key = s.replace(/\$\{[^{}]*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf(`'${key}':`) + key.length + 3), word); }
  }
  assert.ok(english >= 12, `${english} English lines read`);
});
