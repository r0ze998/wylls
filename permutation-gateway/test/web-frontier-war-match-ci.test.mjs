// launch-lane7 (2026-12-25): a whole War match after joining runs in PR CI. demo/war-match-check.mjs (the browser half) plays
// the deployed bundle from the keyless test join to the result screen and "Play again"; these pins keep it in the
// walletless-demo job, muted, keyless, on the bundle as deployed, and its numbers equal to the war's own.
// Keyless: the sources and the pure changed-paths decision. No world, no network, no process, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide } from '../../scripts/ci/changed-paths-lib.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const CHECK = src('../demo/war-match-check.mjs');

test('the check runs once in the walletless-demo job (shard 1/3), on the bundle as deployed, under the mute belt, EN desktop + JA phone', () => {
  const ci = src('../../.github/workflows/ci.yml');
  const job = ci.slice(ci.indexOf('\n  walletless-demo:\n'), ci.indexOf('\n  key-tests:\n')), steps = job.split('\n      - name: ');
  const at = steps.findIndex(s => s.includes('war-match-check.mjs')), step = steps[at];
  assert.ok(at > 0, 'a step names war-match-check.mjs');
  assert.equal(ci.split(/^\s*(?:run: )?node war-match-check\.mjs/m).length - 1, 1, 'and it runs once in the file');
  assert.match(step, /\n\s+if: matrix\.shard == '1\/3'\n/);
  assert.match(step, /working-directory: permutation-gateway\/demo\n/);
  assert.match(step, /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs\n/);
  assert.match(step, /\n\s+node war-match-check\.mjs --dir dist-war --origin "\$ORIGIN" --prefix "\$BASE" --views en:1440x900,ja:390x844\n\s+rm -rf dist-war\n/);
  // the step before it builds dist-war with the site's own arguments (web-frontier-test-gaps-10-demo-smoke.test.mjs pins them)
  // and leaves it standing
  assert.match(steps[at - 1], /^Walletless demo as deployed — the war at the bare address/);
  assert.match(steps[at - 1], /node build\.mjs --out dist-war /);
  assert.doesNotMatch(steps[at - 1], /\n\s+rm -rf dist-war/);
});

test('muted, keyless: joined by the test join, never by the start button; a signature, a non-GET or a request off the site fails it', () => {
  assert.match(CHECK, /chromium\.launch\(muted\(\{ headless: true \}\)\)/, 'scripts/browser/muted.mjs');
  assert.match(CHECK, /localStorage\.setItem\('ps-ffx:v1', JSON\.stringify\(\{ v: 1, muted: true \}\)\)/, 'the game sound off too');
  assert.match(CHECK, /wylls-bgm:v1', JSON\.stringify\(\{ v: 1, on: false \}\)/);
  assert.match(CHECK, /testPlay\.join\(n\)/, 'the keyless test join');
  assert.doesNotMatch(CHECK, /join-go|smoke[\w-]*\.mjs|pick-faction"\]'\)[^;]*click/, 'the start button is never pressed, no smoke file is read');
  assert.deepEqual([...CHECK.matchAll(/page\.locator\('([^']+)'\)(?:\.first\(\))?\.click\(/g)].map(m => m[1]),
    ['#demo-result [data-dw="skip"]', '#demo-result [data-dr="look"]', '#demo-goal .dg-again'], 'the only presses: the result\'s Skip and "Keep looking", the goal card\'s "Play again"');
  assert.match(CHECK, /u\.origin !== o \|\| q\.method\(\) !== 'GET'\) \{ offsite\.push/);
  assert.match(CHECK, /check\(after\.signs === 0 && next\.signs === 0/);
  assert.match(CHECK, /check\(problems\.length === 0/);
  assert.match(CHECK, /check\(offsite\.length === 0/);
});

test('its numbers are the war\'s: 75 turns, alliances from turn 10; the two buildings are the script agent\'s', () => {
  const war = src('../screens/demowar.mjs'), num = k => Number(new RegExp(`^\\s+${k}: (\\d+)`, 'm').exec(war)?.[1]);
  assert.equal(Number(/LAST = (\d+)/.exec(CHECK)?.[1]), num('matchBells'));
  assert.ok(CHECK.includes(`/${'(\\d+)\\s*\\/\\s*'}${num('matchBells')}/`), 'the dial it reads: "T/75"');
  assert.equal(Number(/if \(T >= (\d+) && T < \d+ && T - \1 !== me\) note\('offer'/.exec(CHECK)?.[1]), num('allyFrom'));
  assert.match(CHECK, /for \(const item of \[0, 3\]\) note\('build'/);
  assert.match(src('./wylls-mcp.test.mjs'), /\{ kind: 'build', item: 0 \}, \{ kind: 'build', item: 3 \}/);
});

test('a pull request that changes the check, the war, its result screen or the goal card starts the job', () => {
  const nobody = () => [];
  for (const p of ['permutation-gateway/demo/war-match-check.mjs', 'permutation-gateway/demo/src/warresult-hud.mjs', 'permutation-gateway/demo/src/goalhud.mjs', 'permutation-gateway/screens/demowar.mjs',
    'permutation-gateway/screens/liveworld.mjs', 'permutation-server/web/frontier/app.mjs']) {
    const d = decide([p], nobody);
    assert.deepEqual([d.demo, d.reason], [true, 'by class'], p);
  }
  assert.equal(decide(['docs/README.md'], nobody).demo, false, 'a page of docs alone does not');
});
