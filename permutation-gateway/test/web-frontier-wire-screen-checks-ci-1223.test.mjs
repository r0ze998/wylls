// wire-screen-checks-ci-1223 (D-fix-local-note-tab-jump-1223-5): the two browser checks of "While you wait" on the game
// page — permutation-gateway/screens/sideways-wait-column.screen.mjs (#861 / #871) and local-note-tab-jump.screen.mjs
// (fix-local-note-tab-jump-1223) — ran by hand only. They now run in CI, in one shard of the walletless-demo job
// (the job that already installs the browser). This file holds that wiring in place: reads files only, no browser, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as report from '../../scripts/browser/mute-belt-report.mjs';

const read = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const CHECKS = ['sideways-wait-column.screen.mjs', 'local-note-tab-jump.screen.mjs'];
const job = report.jobText(read('.github/workflows/ci.yml'), 'walletless-demo');
const steps = job.split(/\n(?= {6}- )/);
const mine = steps.filter(st => CHECKS.some(c => report.scriptsRun(st).includes(c)));

test('both checks run in one step of the walletless-demo job, from screens/, one file per command, in exactly one shard', () => {
  assert.equal(mine.length, 1, 'one step runs them');
  const st = mine[0];
  assert.match(st, /\n {8}working-directory: permutation-gateway\/screens\n/);
  assert.match(st, /\n {8}timeout-minutes: \d+\n/, 'the step has its own limit');
  assert.match(st, /\n {10}npm ci --ignore-scripts\n/, 'screens/ installs its own two packages, running no install script');
  for (const c of CHECKS) assert.match(st, new RegExp(`\\n {10}node --import=\\.\\./\\.\\./scripts/ci/no-keys-guard\\.mjs --test ${c.replaceAll('.', '\\.')}\\n`), `${c}: its own command, under the no-keys guard`);
  // (never a glob or a bare `node --test`: with nothing matched it would run every test file it finds)
  assert.doesNotMatch(st.replace(/(^|\s)#.*$/gm, ''), /node[^\n]*--test(?:\s*\n|[^\n]*[*?])/);
  const cond = /\n {8}if: (.*)/.exec(st)?.[1] ?? '';
  const shards = JSON.parse((/\n {8}shard: (\[.*\])\n/.exec(job)?.[1] ?? '[]').replace(/'/g, '"'));
  const inShard = shards.filter(k => CHECKS.every(c => report.scriptsRun(report.shardText(job, k)).includes(c)));
  assert.equal(inShard.length, 1, `one shard runs both (if: ${cond}; ${inShard})`);
  assert.equal(shards.filter(k => CHECKS.some(c => report.scriptsRun(report.shardText(job, k)).includes(c))).length, 1, 'no other shard runs either');
});

test('muted at run time too: the step loads the mute belt, and the job\'s last step reads the belt\'s log for the screens/ scripts', () => {
  const st = mine[0];
  assert.match(st, /\n {10}NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs\n/);
  assert.match(job, /\n {4}env:\n(?: {6}.*\n)*? {6}WYLLS_MUTE_BELT_LOG: \S+\n/, 'the belt\'s log is the job\'s');
  const last = steps.at(-1);
  assert.match(last, /--job walletless-demo --dir permutation-gateway\/screens --shard "\$\{\{ matrix\.shard \}\}"\n/);
  assert.ok(steps.indexOf(st) < steps.length - 1, 'the checks run before the report');
  // the report's own reading of the job finds both scripts and takes them for browser scripts
  for (const c of CHECKS) {
    const src = read(`permutation-gateway/screens/${c}`);
    assert.ok(report.launches(src), `${c} starts a browser itself`);
    // (the method in a character class: the static mute scan reads a regex literal's dot-call as a browser start)
    assert.match(src, /chromium[.]launch[(]muted[(]NK[.]launchOptions[(]port[)][)][)]/, `${c} starts it through muted()`);
    assert.match(src, /'wylls-bgm:v1', JSON\.stringify\(\{ v: 1, on: false \}\)/, `${c} turns the page's own music off`);
  }
  const row = s => ({ script: s, pid: 1, muted: true, argv: ['--mute-audio'] });
  assert.equal(report.verdict(CHECKS.map(row), CHECKS).ok, true);
  assert.equal(report.verdict([row(CHECKS[0])], CHECKS).ok, false, 'a check that logged no launch fails the report');
});

test('the browser the job installs is the one screens/ asks for: demo/ and screens/ pin the same playwright-core, and the install is not the headless shell alone', () => {
  const pin = f => { const p = JSON.parse(read(f)); return p.dependencies?.['playwright-core'] ?? p.devDependencies?.['playwright-core']; };
  assert.match(pin('permutation-gateway/screens/package.json') ?? '', /^\d+\.\d+\.\d+$/, 'an exact version');
  assert.equal(pin('permutation-gateway/screens/package.json'), pin('permutation-gateway/demo/package.json'));
  const lock = f => JSON.parse(read(f)).packages['node_modules/playwright-core'].version;
  assert.equal(lock('permutation-gateway/screens/package-lock.json'), lock('permutation-gateway/demo/package-lock.json'));
  // (ws07/nokey-page.mjs: the page is a secure context only in the full Chromium, channel 'chromium')
  assert.match(read('permutation-gateway/screens/ws07/nokey-page.mjs'), /launchOptions = \(\.\.\.ports\) => \(\{ channel: 'chromium', /);
  const install = /\n {10}(npx playwright-core install[^\n]*)\n/.exec(job)?.[1] ?? '';
  assert.match(install, /^npx playwright-core install --with-deps chromium$/);
});

test('the checks need no fixed port: the fixture takes a free one unless told (never 41920)', () => {
  for (const [c, env] of [[CHECKS[0], 'SIDEWAYS_WAIT_PORT'], [CHECKS[1], 'NOTE_JUMP_PORT']]) {
    assert.match(read(`permutation-gateway/screens/${c}`), new RegExp(`startServer\\(\\{ keyless: true, port: Number\\(process\\.env\\.${env}\\) \\|\\| 0 \\}\\)`));
    assert.doesNotMatch(mine[0], new RegExp(env), 'CI names no port');
  }
  assert.doesNotMatch(mine[0], /419[2-8]\d/);
});

test('D-wire-screen-checks-ci-1223-1: in CI the frames of the village bar\'s own rise are printed, not judged — that moment only, and only when asked', () => {
  assert.match(mine[0], /\n {10}NOTE_JUMP_BAR_RISE: report\n/);
  const src = read('permutation-gateway/screens/local-note-tab-jump.screen.mjs');
  assert.match(src, /const RISE = 'the bar up';/);
  assert.match(src, /await step\(RISE\);\n {4}await raiseBar\(page\);\n {4}await page\.waitForTimeout\(700\);\n {4}await sheet\('more', ' with the bar'\);/, 'the step ends where the sheet with the bar begins: that sheet is judged');
  assert.match(src, /const reportRise = process\.env\.NOTE_JUMP_BAR_RISE === 'report' && seen\.in\.length < 50;/, 'off unless asked; a full list is judged whole');
  assert.match(src, /const rise = reportRise \? seen\.in\.filter\(x => x\.includes\(`\(\$\{RISE\};`\)\) : \[\];/);
  assert.match(src, /if \(rise\.length\) t\.diagnostic\(`NOT JUDGED /, 'what is left out is printed');
  assert.match(src, /assert\.deepEqual\(seen\.in\.filter\(x => !rise\.includes\(x\)\), \[\], /, 'every other frame is judged');
  // the other check has no such switch
  assert.doesNotMatch(read('permutation-gateway/screens/sideways-wait-column.screen.mjs'), /NOT JUDGED|_BAR_RISE/);
});
