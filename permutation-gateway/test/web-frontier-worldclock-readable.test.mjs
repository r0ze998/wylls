// p3-worldclock-phone-readability (2026-12-25): the world clock's lines (hud/worldclock.mjs) under the nation choice are a
// plain list at the plate's full width. Measured in a browser by screens/worldclock-readable.screen.mjs (not run in CI);
// this file holds the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const clock = web('frontier/hud/worldclock.mjs'), join = web('frontier/screens/join.mjs'), en = web('lang/en-frontier-play.mjs');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');

test('the lines are the plates\' plain list: the whole width, without the browser\'s margins and indent', () => {
  assert.match(clock, /<ul class="ws07-world turn-rows" aria-label=/);
  const rule = css.split('\n').filter(l => l.startsWith('.turn-rows {'));
  assert.equal(rule.length, 1, 'one rule for .turn-rows');
  for (const d of [/grid-column: 1 \/ -1/, /list-style: none/, /margin: 2px 0 0/, /padding: 0/, /gap: 4px/]) assert.match(rule[0], d);
});

test('no style attribute: the page\'s policy (style-src \'self\') would drop it', () => {
  assert.doesNotMatch(clock.replace(/\/\/.*$/gm, ''), /\bstyle=/);
});

test('they stand on the nation choice\'s plate, in one place', () => {
  const call = '${renderWorldLines(FS)}', at = join.indexOf(call), plate = join.lastIndexOf('<div class="nation-confirm', at);
  assert.ok(plate > 0 && at > plate && !join.slice(plate, at).includes('</section>'));
  assert.equal(join.split(call).length, 2);
});

test('every sentence of the lines has its English, and none speaks of keys or accounts', () => {
  for (const s of ['世界：期間の区切りで終わったり作り直したりしません', '{0}：第{1}〜{2}ターン。{3}（世界はこの区切りで終わりません）', '戦期', '集計：{0}', '集計の方法は未決定です', '世界と戦期']) {
    const line = en.split('\n').find(l => l.trim().startsWith(`'${s}': '`));
    assert.ok(line, s);
    assert.doesNotMatch(line, /wallet|connect|sign.?up|ウォレット|接続|サインアップ|登録/i, s);
  }
});
