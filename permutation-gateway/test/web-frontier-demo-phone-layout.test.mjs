// demo-phone-layout (owner r0ze 2026-11-29 12:16): the walletless demo on a phone. Q-V332-1 "turn your phone upright"
// on a phone held sideways (media query only); Q-LPP-1/2 (no owner pick: chosen by playtest, one constant to switch back).
// The browser checks are smoke-hit.mjs (pre-join, 9 sizes, the upright notice) and the playtest in the PR; this file pins
// the parts a later edit could silently drop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('one constant holds the Q-LPP-1 / Q-LPP-2 choice; every option it may name is built', async () => {
  const m = await import('../demo/src/phonelayout.mjs');
  assert.ok(Object.isFrozen(m.PHONE_LAYOUT));
  assert.deepEqual(Object.keys(m.PHONE_LAYOUT).sort(), ['march', 'notices']);
  assert.ok(['a', 'b', 'c'].includes(m.PHONE_LAYOUT.notices), m.PHONE_LAYOUT.notices);
  assert.ok(['a', 'b', 'c', null].includes(m.PHONE_LAYOUT.march), m.PHONE_LAYOUT.march);
  const s = src('../demo/src/phonelayout.mjs');
  for (const o of ['a', 'c']) assert.match(s, new RegExp(`choice === '${o}'`), `notices ${o}`);
  for (const o of ['a', 'b', 'c']) assert.match(s, new RegExp(`(choice|march) === '${o}'`), `march ${o}`);
  assert.equal((s.match(/^export const PHONE_LAYOUT = /gm) ?? []).length, 1);
});

test('the upright notice: a touch phone held sideways only (not a tablet, not a desktop), English and Japanese', async () => {
  const { SIDEWAYS, TEXT } = await import('../demo/src/phonelayout.mjs');
  assert.equal(SIDEWAYS, '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)');
  assert.deepEqual(Object.keys(TEXT.en).sort(), Object.keys(TEXT.ja).sort());
  assert.match(TEXT.en.upTitle, /turn your phone upright/i);
  assert.match(TEXT.ja.upTitle, /縦に/);
  // shown by CSS alone (no script decides it), and only until "continue sideways" for this page load
  const s = src('../demo/src/phonelayout.mjs');
  assert.match(s, /#demo-upright\{display:none\}/);
  assert.match(s, /@media \$\{SIDEWAYS\}\{body:not\(\.dpl-sideways-ok\) #demo-upright\{display:flex\}\}/);
  assert.doesNotMatch(s, /localStorage|sessionStorage|indexedDB/, 'nothing saved: the save format is untouched');
});

test('the goal card hands its phone placement to phonelayout.mjs, and the page starts it before the card', () => {
  const hud = src('../demo/src/goalhud.mjs'), app = src('../demo/src/page-app.mjs');
  // (fix-503: + PILL_ONLY, the card's own fold while the village sheet is open — Q-VTP2-1 (b))
  // (fix-503c: + SHORT_SHEET, the card under the top row in a 200 % window with a drawer open — Q-VTP4-1 (a))
  assert.match(hud, /import \{ placeNotices, phoneMarch, sideLift, sideWide, sideWideRoom, PILL_ONLY, SHORT_SHEET \} from '\.\/phonelayout\.mjs';/);
  assert.match(hud, /const clearFeed = \(\) => placeNotices\(card, doc\);/);
  assert.match(hud, /phoneMarch\(doc\);/);
  // (demo-design-batch: the goal card gets the page's state for its warnings — Q-LP32-3)
  assert.match(app, /startPhoneLayout\(\); startGoalHud\(document, \{ FS: fstate\.FS, invalidate: fstate\.invalidate \}\);/);
  // a notice is never left behind the foot of the screen (Q-LPP-1: not a design choice)
  assert.match(src('../demo/src/phonelayout.mjs'), /if \(notices && top \+ mt \+ h > foot\) mt = Math\.max\(8 - top, Math\.floor\(foot - h - top\)\);/);
});

test('CI gates the sideways sizes on the upright notice (no expected failure left)', () => {
  const ci = src('../../.github/workflows/ci.yml');
  assert.match(ci, /--view 320x568,360x640,390x844,430x932,768x1024,1280x800,1920x1080,844x390,932x430 --pre-join/);
  assert.doesNotMatch(ci, /hit-844x390-en\.log/);
  assert.match(src('../demo/smoke-hit.mjs'), /const sideways = touch && width > height && height <= 500;/);
});
