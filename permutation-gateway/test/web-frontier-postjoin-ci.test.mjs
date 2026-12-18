// postjoin-ci (owner Q-503B4-1 (b), r0ze 2026-12-09 23:30): the post-join goal-card nudge check runs in PR CI.
// demo/postjoin-landing-check.mjs (the browser half) forces a traveler marker under the folded goal card at the landing
// after joining and checks the nudge clears it at true rest. These pins keep it in the walletless-demo job, muted, keyless,
// and reached by a PR that changes the demo or the map (scripts/ci/changed-paths-lib.mjs, #615).
// Keyless: the sources and the pure changed-paths decision. No world, no network, no process, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide } from '../../scripts/ci/changed-paths-lib.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const CHECK = src('../demo/postjoin-landing-check.mjs');

test('[J1] the check runs in the walletless-demo job (shard 3/3) on the Pages-host bundle, under the mute belt, EN + JA', () => {
  const ci = src('../../.github/workflows/ci.yml');
  const job = ci.slice(ci.indexOf('\n  walletless-demo:\n'), ci.indexOf('\n  key-tests:\n'));
  assert.ok(job.length > 100, 'the walletless-demo job');
  const steps = job.split('\n      - name: ').filter(s => s.includes('postjoin-landing-check.mjs'));
  assert.equal(steps.length, 1, 'one step names postjoin-landing-check.mjs');
  const [step] = steps;
  assert.match(step, /\n\s+if: matrix\.shard == '3\/3'\n/);
  assert.match(step, /working-directory: permutation-gateway\/demo\n/);
  assert.match(step, /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs\n/);
  assert.match(step, /\n\s+run: node postjoin-landing-check\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE" --lang en,ja\s*(\n|$)/);
  const minutes = Number(step.match(/timeout-minutes: (\d+)/)?.[1]);
  // (fix-lp89: + the two 60 s STILL rows, Cinder 390x844 / 360x640 — ~2.5 min more)
  assert.ok(minutes > 0 && minutes <= 7, `a short step (${minutes} min)`);
  // (the other shards never run it; the key-tests job is not where it lives)
  assert.equal(ci.split('postjoin-landing-check.mjs').length - 1, job.split('postjoin-landing-check.mjs').length - 1);
});

test('[J2] muted, keyless, a phone held upright, the forced marker under the folded card', () => {
  assert.match(CHECK, /chromium\.launch\(muted\(\{ headless: true \}\)\)/, 'scripts/browser/muted.mjs');
  assert.match(CHECK, /localStorage\.setItem\('ps-ffx:v1', JSON\.stringify\(\{ v: 1, muted: true \}\)\)/, 'the game sound off too');
  assert.match(CHECK, /wylls-bgm:v1', JSON\.stringify\(\{ v: 1, on: false \}\)/);
  assert.match(CHECK, /testPlay\.join\(n\)/, 'the keyless test join');
  assert.doesNotMatch(CHECK, /join-go|data-act="pick-faction"\]'\)\.nth|\.click\(\)|\.tap\(/, 'the start button is never pressed, nothing is clicked');
  assert.match(CHECK, /viewport: \{ width: 390, height: 844 \}, isMobile: true, hasTouch: true/);
  assert.match(CHECK, /lang: \{ type: 'string', default: 'en,ja' \}/);
  assert.match(CHECK, /classList\.contains\('folded'\)/, 'forced only while the card is folded (none while it is open: Q-503T-1 (a))');
  assert.match(CHECK, /o\.auto && o\.ms === 450 && o\.kind === 'fly'/, 'the nudge itself is never re-aimed');
  assert.match(CHECK, /signs === 0/, 'nothing signed');
});

test('[J3] what the check fails on: the forced placement, the nudge after it (≤ 2), nothing under the card at rest', () => {
  assert.match(CHECK, /P1 a page placement after joining was aimed/);
  assert.match(CHECK, /R\.nudgesAfterForced >= 1 && R\.longestNudgeRun <= 2/);
  assert.match(CHECK, /R\.under\['demo-goal'\]\.length === 0 && !!R\.forced && R\.ids\.includes\(R\.forced\.id\)/);
  assert.match(CHECK, /R\.folded && !R\.moved && R\.player === 0/);
  // (the Travelers button too, but with both nudges used ('2:full') it is logged — the post-join smoke's own rule)
  assert.match(CHECK, /const full = \/\^2:full\$\/\.test\(R\.clear\);/);
  assert.match(CHECK, /else check\(R\.under\['demo-trav-list'\]\.length === 0,/);
  assert.match(src('../demo/smoke-travelers.mjs'), /const capped = u\.out\.length > 0 && \/last look 2:full\/\.test/);
  // (the rest wait is the smoke's own: no flight of the page's own moving or pending, the same camera for 900 ms)
  assert.match(CHECK, /c\.moving \|\| m\.landingFly \|\| m\.landing\?\.arriving \|\| m\.landingBack \|\| m\.reachFly/);
  assert.match(src('../demo/smoke-travelers.mjs'), /c\.moving \|\| m\.landingFly \|\| m\.landing\?\.arriving \|\| m\.landingBack \|\| m\.reachFly/);
});

test('[J4] a PR that changes the check, the nudge or the map runs the walletless-demo job (changed-paths, #615)', () => {
  const nobody = () => [];
  for (const p of ['permutation-gateway/demo/postjoin-landing-check.mjs', 'permutation-gateway/demo/src/travelhud.mjs',
    'permutation-server/web/frontier/map/fmap.mjs', 'permutation-gateway/screens/liveworld.mjs', 'permutation-gateway/test/web-frontier-postjoin-ci.test.mjs']) {
    assert.equal(decide([p], nobody).demo, true, p);
  }
});
