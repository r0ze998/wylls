// triage-hit-postjoin (manager 12-10): the post-join hit-test (demo/smoke-hit.mjs without --pre-join) runs only in the manual
// key-tests job — it joins and signs —, so no pull request ran it, and it failed on main with 6 lines that were the
// script's own, not the page's (three calm runs, the same 6 each time):
//   1. `[360x640 en|ja] village: the Travelers button is there (hidden)` — the script made the button its widest by writing
//      its textContent, which removed the two parts #503 gave it (fix-503-btn2, owner Q-503B-1 (a): the words in
//      <span class="tl-full">, the compact chip in <span class="tl-mini">). "compact" then still held the full words, the
//      chip could not be shown, and the button found no place. With the words written INTO the parts the chip stands right
//      of the goal card (296,166 51x30) and answers its own hit point.
//   2. `[360x640|390x844 en|ja] plate and guide: [data-act="ob-go"] … (not shown)` — the phone's guide row was named by
//      what its press did. Since recs-lp45-46 (owner Q-LP45-1 (a), 2026-12-02) the demo's row carries the wait panel's
//      first press (hud/outlook.mjs outlookNext: "Build: Farm (best tile)", data-act "build") while the guide only says
//      "Open the build list"; the row was there and answered its tap. It is named by its class now, .next-row-go.
// This file runs in every pull request (read as text: no browser, no key, no port, no page module loaded) and holds the script to
// the page's markup, so the two cannot drift apart again unseen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const SMOKE = read('../demo/smoke-hit.mjs'), HUD = read('../demo/src/travelhud.mjs'), PAGE = read('../../permutation-server/web/frontier/hud/hud.mjs');
const OUTLOOK = read('../../permutation-server/web/frontier/hud/outlook.mjs'), APP = read('../../permutation-server/web/frontier/app.mjs');
// (the script's code without its comments: the comments tell what it did before)
const CODE = SMOKE.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');

test('the widest words go into the Travelers button\'s own parts, never over them', () => {
  const i = CODE.indexOf('__hitWide = setInterval(');
  assert.ok(i > 0, 'the script widens the button');
  const wide = CODE.slice(i, CODE.indexOf('}, 50);', i));
  assert.match(wide, /querySelector\('\.tl-full'\)/);
  assert.match(wide, /querySelector\('\.tl-mini b'\)/);
  assert.doesNotMatch(wide, /\bb\.(textContent|innerText|innerHTML)\s*=/, 'the button\'s own content is never replaced');
  // … and those parts are what the page's button is made of
  const j = HUD.indexOf('list.innerHTML = `');
  assert.ok(j > 0, 'renderList writes the button');
  const markup = HUD.slice(j, HUD.indexOf('\n', j));
  assert.match(markup, /<span class="tl-full">\$\{esc\(text\)\}<\/span>/);
  assert.match(markup, /<span class="tl-mini" aria-hidden="true">\$\{packSvg\(false\)\}<b>\$\{n\}<\/b><\/span>/);
  // the compact chip hides the words and shows the chip by those classes (Q-503B-1 (a))
  assert.match(HUD, /#demo-trav-list\.compact \.tl-full\{display:none\}/);
  assert.match(HUD, /#demo-trav-list\.compact \.tl-mini\{display:flex\}/);
  assert.match(CODE, /village: the Travelers button keeps its two parts/);
});

test('the phone\'s guide row is named by its class, whatever its press does', () => {
  assert.match(CODE, /screen\('plate and guide', width < 760 \? \['\.next-row-go'\] : \[\]/);
  assert.doesNotMatch(CODE, /data-act="ob-go"/, 'not by the act of its press');
  assert.match(PAGE, /<button type="button" class="next-row-go" data-act="\$\{next\.act\}"/, 'the page writes the row with that class and the act of the moment');
});

test('why the act is not a name: the demo\'s row takes the wait panel\'s first press while the guide says "Open the build list"', () => {
  // (as text: what the function answers is tested in web-frontier-demo-bld-impl-3.test.mjs, which loads the page module)
  const i = OUTLOOK.indexOf('export function outlookNext(');
  assert.ok(i > 0, 'hud/outlook.mjs has outlookNext');
  const fn = OUTLOOK.slice(i, OUTLOOK.indexOf('\n}\n', i));
  assert.match(fn, /next\?\.act === 'ob-go' && buildTarget/, 'it starts from the guide\'s "ob-go" on the build list');
  assert.match(fn, /return \{ \.\.\.next, .*\bact: a\.act, data: a\.data\b/, 'and answers the row with the outlook\'s act in its place');
  assert.match(OUTLOOK, /\{ act: 'build', data: \{ item, best: 1 \}/, 'that act is the quick build');
  // the phone's row is drawn from it in the walletless demo
  const j = APP.indexOf('function restNext() {');
  assert.ok(j > 0, 'app.mjs has restNext');
  const rest = APP.slice(j, APP.indexOf('\n}\n', j));
  assert.match(rest, /FS\.sample\?\.demo/);
  assert.match(rest, /return outlookNext\(next, demoOutlook\(FS\), \{ buildTarget: guideNow\(\)\?\.kind === 'build' \}\)/);
  assert.match(APP, /hud\.renderNextRow\(restNext\(\)\)/);
});
