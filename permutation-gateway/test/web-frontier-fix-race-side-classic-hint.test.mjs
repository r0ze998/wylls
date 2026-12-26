// fix-race-side-check-classic-hint-1223 (D-fix-demo-sideways-goal-card-overlap-1223-7): demo/race-side-check.mjs checks
// the CLASSIC demo's race line. On a build made without `--default-mode classic` (the war at the bare address) it ran to
// its end with 112 FAIL lines and no word of the cause. Now its header says which build it needs, and it stops at the
// first page that started in the war, naming the build line (demo/race-side-mode.mjs). Here: the pure half and the pins.
//   node --test test/web-frontier-fix-race-side-classic-hint.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLASSIC_BUILD, modeProblem } from '../demo/race-side-mode.mjs';
import { pageMode } from '../demo/src/warmode.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('a page that started in the classic demo: no problem, the check goes on', () => {
  // the page's own answer for the address the check opens (?lang=en) on a classic build, as boot.mjs gives it
  const classic = { ...pageMode('lang=en', { defaultMode: 'classic' }), defaultMode: 'classic' };
  assert.equal(classic.war, false);
  assert.equal(modeProblem(classic, { dir: 'dist-pages' }), null);
  // ?classic=1 on a war build is the classic demo too
  assert.equal(modeProblem({ ...pageMode('classic=1', { defaultMode: 'war' }), defaultMode: 'war' }), null);
});

test('a page with no mode handle (a build from before the war): no problem, as before', () => {
  for (const m of [null, undefined, 0, '', 'war']) assert.equal(modeProblem(m), null);
});

test('a page that started in the war: lines that name the dir, the cause and --default-mode classic', () => {
  const war = { ...pageMode('lang=en', { defaultMode: 'war' }), defaultMode: 'war' };
  assert.equal(war.war, true);
  const lines = modeProblem(war, { dir: '/tmp/dist' });
  assert.ok(Array.isArray(lines) && lines.length >= 4);
  const all = lines.join('\n');
  assert.match(lines[0], /\/tmp\/dist started in WAR mode \(the build's default mode: war\)/);
  assert.match(all, /no race line at the start/);
  assert.ok(all.includes(`  ${CLASSIC_BUILD}`));
  assert.match(CLASSIC_BUILD, /^node build\.mjs --out dist-pages --default-mode classic$/);
  assert.match(all, /ci\.yml/);
  // a handle that says war by either field, with no default named
  assert.match(modeProblem({ mode: 'war' })[0], /dist-pages started in WAR mode \(the build's default mode: war\)/);
  assert.match(modeProblem({ war: true, mode: 'war', defaultMode: 'classic' })[0], /default mode: classic/);
});

test('race-side-check.mjs: the header names the build, and the war stops it before anything is measured (exit 2)', () => {
  const s = src('../demo/race-side-check.mjs');
  const head = s.slice(0, s.indexOf('\nimport '));
  assert.match(head, /NEEDS A CLASSIC-MODE BUILD/);
  assert.match(head, /node build\.mjs --out dist-pages --default-mode classic/);
  const goto = s.indexOf('await page.goto('), ask = s.indexOf('modeProblem(await page.waitForFunction(() => globalThis.__wyllsDemo?.mode'), join = s.indexOf('testPlay.join(1)'), first = s.indexOf("waitFor({ state: 'attached'");
  assert.ok(goto > 0 && ask > goto && ask < first && first < join, 'asked right after the page opens, before the first wait and the join');
  assert.match(s, /if \(bad\) \{ await browser\.close\(\); console\.error\([^\n]*\); process\.exit\(2\); \}/);
  // "a check failed" is still exit 1, the last line of the file
  assert.match(s.trimEnd().split('\n').at(-1), /process\.exit\(1\)/);
});

test('CI builds what the check needs: dist-pages with --default-mode classic, the check\'s step unchanged', () => {
  const ci = src('../../.github/workflows/ci.yml');
  assert.match(ci, /node build\.mjs --out dist-pages --base "\$BASE" --live-url "\$LIVE_URL" --site-url "\$ORIGIN\$BASE" --default-mode classic/);
  assert.match(ci, /\n\s+run: node race-side-check\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"\s*\n/);
});
