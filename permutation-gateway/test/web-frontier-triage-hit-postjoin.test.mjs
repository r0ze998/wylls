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

// ------------------------------------------------------------------ owner Q-THP-1 (a), r0ze 2026-12-10 23:27
// The keyless half of the post-join hit-test runs in every pull request (walletless-demo shard 3/3), so the script and
// the page cannot drift apart unseen again. What keeps that run key-free is pinned here, as text.
const WRAP = read('../demo/postjoin-hit-check.mjs'), CI = read('../../.github/workflows/ci.yml');
const WCODE = WRAP.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');

test('[K1] --keyless never presses the start button, sends no order, and counts signatures as --pre-join does', () => {
  assert.match(CODE, /keyless: \{ type: 'boolean', default: false \}/);
  assert.match(CODE, /if \(opt\['pre-join'\] && opt\.keyless\) \{[^}]*process\.exit\(64\); \}/, 'the two modes are never one run');
  // the join: the world's keyless test join in place of the press on the start button
  const i = CODE.indexOf('if (opt.keyless) {'), j = CODE.indexOf("} else await press('[data-stable=\"join-go\"]:not([disabled])');", i);
  assert.ok(i > 0 && j > i, 'the start button is pressed only in the else of --keyless');
  assert.match(CODE.slice(i, j), /testPlay\.join\(f\)/);
  assert.equal(CODE.split('[data-stable="join-go"]:not([disabled])').length - 1, 1, 'one press on the start button in the whole script');
  // the host: the world's test premise; the page's Train / Form a host orders only in the else
  const k = CODE.indexOf('if (opt.keyless) {', j), e = CODE.indexOf('} else {', k), end = CODE.indexOf('const host = (await world()).me.hosts[0];', e);
  assert.ok(k > j && e > k && end > e);
  assert.match(CODE.slice(k, e), /testPlay\.placeHost\(\{ p: me\.village\[0\], q: me\.village\[1\], tile: me\.tile \}, 500\)/);
  assert.doesNotMatch(CODE.slice(k, e), /data-act="(train|muster)"/, 'no order of the page in the keyless branch');
  for (const order of ['.hand-pop [data-act="train"]:not([disabled])', '.hand-pop [data-act="muster"]:not([disabled])']) {
    assert.equal(CODE.split(`press('${order}'`).length - 1, 1, order);
    assert.ok(CODE.indexOf(`press('${order}'`) > e && CODE.indexOf(`press('${order}'`) < end, `${order} only in the signed branch`);
  }
  // the count at the end, the same lines as --pre-join
  assert.match(CODE, /if \(opt\['pre-join'\] \|\| opt\.keyless\) \{\n\s*const g = await page\.evaluate\(\(\) => \[globalThis\.__smokeSigns, globalThis\.__smokePreflight, globalThis\.__smokeOtherKeys\]\);\n\s*check\(g\[0\] === 0 && g\[1\] <= 1,/);
  assert.match(CODE, /check\(Array\.isArray\(g\[2\]\) && g\[2\]\.length === 0,/);
  // muted in the page too (r0ze 2026-12-08), beside --mute-audio
  assert.match(CODE, /chromium\.launch\(muted\(\{ headless: true \}\)\)/);
  assert.match(CODE, /localStorage\.setItem\('ps-ffx:v1', JSON\.stringify\(\{ v: 1, muted: true \}\)\)/);
});

test('[K2] postjoin-hit-check.mjs is smoke-hit.mjs --keyless and nothing else', () => {
  assert.match(WCODE, /if \(process\.argv\.slice\(2\)\.some\(a => \/\^--\(pre-join\|keyless\)\(=\|\$\)\/\.test\(a\)\)\) \{[^}]*process\.exit\(64\); \}/, 'the mode cannot be given or taken away');
  assert.match(WCODE, /process\.argv\.push\('--keyless'\);\nawait import\('\.\/smoke-hit\.mjs'\);\s*$/);
  assert.doesNotMatch(WCODE, /chromium|playwright|spawn|exec|fetch\(/, 'it starts nothing itself');
  // (smoke-hit.mjs refuses a word it does not know: node:util parseArgs is strict by default)
  assert.doesNotMatch(CODE, /strict: false/);
});

test('[K3] the keyless run is in the walletless-demo job, two phone sizes (shard 3/3) and three desktop sizes (2/3), EN + JA, under the mute belt; the signed run only in key-tests', () => {
  const job = CI.slice(CI.indexOf('\n  walletless-demo:\n'), CI.indexOf('\n  key-tests:\n')), keys = CI.slice(CI.indexOf('\n  key-tests:\n'));
  assert.ok(job.length > 100, 'the walletless-demo job');
  const steps = job.split('\n      - name: ').filter(s => /\n\s+run: [^\n]*postjoin-hit-check\.mjs/.test(s));
  // (launch-lane7, 2026-12-26: the desktop sizes. At phone sizes alone nobody saw the goal card and the notices over the top buttons)
  const want = [['3/3', '360x640,390x844', 8], ['2/3', '768x1024,1280x800,1440x900', 10]];
  assert.equal(steps.length, want.length, 'one step for the phones, one for the desktop sizes');
  want.forEach(([shard, views, most], i) => {
    const step = steps[i];
    assert.ok(step.includes(`\n        if: matrix.shard == '${shard}'\n`), `${views} in shard ${shard}`);
    assert.match(step, /working-directory: permutation-gateway\/demo\n/);
    assert.match(step, /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs\n/);
    assert.equal(step.match(/\n\s+run: ([^\n]*)/)?.[1], `node postjoin-hit-check.mjs --dir dist-pages --origin "$ORIGIN" --prefix "$BASE" --view ${views} --lang en,ja`);
    const minutes = Number(step.match(/timeout-minutes: (\d+)/)?.[1]);
    assert.ok(minutes > 0 && minutes <= most, `a bounded step (${minutes} min)`);
  });
  // outside key-tests smoke-hit.mjs itself runs only as --pre-join; the run with no flag is in key-tests
  for (const l of job.split('\n').filter(x => /^\s+(run: )?node smoke-hit\.mjs/.test(x))) assert.match(l, /--pre-join/, l.trim());
  assert.match(keys, /\n\s+node smoke-hit\.mjs\n/, 'the signed run stays in key-tests');
  assert.doesNotMatch(keys, /postjoin-hit-check\.mjs/);
  assert.match(read('../../docs/ci/KEY-FREE-CI.ja.md'), /Q-THP-1 = a、r0ze 2026-12-10 23:27/);
});
