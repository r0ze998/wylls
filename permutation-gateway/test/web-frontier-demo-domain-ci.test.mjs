// launch-lane9 (2026-12-26, docs/ops/OWN-DOMAIN.md): the public demo can be built for the root of a host of our own, with the
// repository variable DEMO_DOMAIN. Without it the publishing workflow must build exactly what it always built, so the
// addresses may change only inside the `if` that asks for the variable; a wrong value stops the build before anything is
// published; and CI builds and opens the root shape in every run, at a name nobody can register.
// Keyless: reads the two workflow files. No world, no network, no process, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const PAGES = src('../../.github/workflows/pages-demo.yml'), CI = src('../../.github/workflows/ci.yml');
/** The step that builds and checks the bundle: its env block and its shell lines, without comments. */
const step = PAGES.slice(PAGES.indexOf('      - name: Build the static bundle and check it\n'), PAGES.indexOf('      - uses: actions/upload-pages-artifact@'));
const [env, run] = step.split('\n        run: |\n').map(t => t.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')));

test('without DEMO_DOMAIN: the three values and the three commands are the ones the site was always built with', () => {
  assert.deepEqual(env.slice(env.indexOf('env:') + 1), [
    'BASE: /${{ github.event.repository.name }}/',
    'LIVE_URL: ${{ vars.DEMO_LIVE_URL }}',
    'SITE_URL: https://${{ github.repository_owner }}.github.io/${{ github.event.repository.name }}/',
    'DOMAIN: ${{ vars.DEMO_DOMAIN }}',
  ]);
  const open = run.indexOf('if [ -n "$DOMAIN" ]; then'), close = run.lastIndexOf('fi');
  assert.equal(open, 0, 'the variable is asked for first');
  assert.deepEqual(run.slice(close + 1), [
    'echo "building for $SITE_URL (base $BASE)"',
    'npm ci --ignore-scripts',
    'node build.mjs --base "$BASE" --live-url "$LIVE_URL" --site-url "$SITE_URL"',
    'node check.mjs --site-url "$SITE_URL"',
  ], 'after the `if` nothing depends on the variable');
  assert.deepEqual(run.slice(open, close + 1).filter(l => /^\w+=/.test(l)), ['BASE=/', 'SITE_URL="https://$DOMAIN/"'], 'inside it: the root of that host, and nothing else is set');
});

test('with DEMO_DOMAIN: only a bare host name in small letters passes; anything else stops before the build', () => {
  const at = run.findIndex(l => l.includes('=~')), m = /^if ! \[\[ "\$DOMAIN" =~ (\S+) \]\]; then$/.exec(run[at]);
  assert.ok(m, `the check of the name (${run[at]})`);
  assert.match(run[at + 1], /^echo "::error::/); assert.equal(run[at + 2], 'exit 1'); assert.equal(run[at + 3], 'fi');
  const name = new RegExp(m[1]); // (the pattern uses only what bash's =~ and JavaScript read the same way)
  for (const good of ['demo.example', 'a.example', 'play-1.demo.example', 'x1.y2.example']) assert.ok(name.test(good), good);
  for (const bad of ['https://demo.example', 'demo.example/', 'demo.example/wylls', 'demo.example:8443', 'Demo.example', '*.demo.example', 'demo', 'demo.example.', '.demo.example', 'demo..example', '-demo.example',
    'demo-.example', 'demo_1.example', 'me@demo.example', ' demo.example', 'demo.example ', 'demo.example\nx', '127.0.0.1']) assert.ok(!name.test(bad), JSON.stringify(bad));
});

test('CI builds and opens the root shape in every run, with the site\'s own arguments, at a name nobody can register', () => {
  const job = CI.slice(CI.indexOf('\n  walletless-demo:\n'), CI.indexOf('\n  key-tests:\n')), steps = job.split('\n      - name: ').filter(s => s.includes('--out dist-domain'));
  assert.equal(steps.length, 1, 'one step of the walletless-demo job builds it');
  const [s] = steps, lines = s.split('\n').map(l => l.trim()).filter(l => /^(node|rm) /.test(l));
  assert.match(s, /\n {8}if: matrix\.shard == '1\/3'\n/, 'no condition but the shard: it does not wait for the variable');
  assert.match(s, /\n {10}NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs\n/, 'every browser muted');
  assert.match(s, /\n {10}ORIGIN: https:\/\/[a-z0-9-]+\.example\n/, 'RFC 2606: .example can never belong to anybody');
  assert.deepEqual(lines, [
    'node build.mjs --out dist-domain --base / --live-url "$LIVE_URL" --site-url "$ORIGIN/"',
    'node check.mjs --dir dist-domain --site-url "$ORIGIN/"',
    'node test-gaps-15-ogp.mjs --dir dist-domain --site-url "$ORIGIN/"',
    'node smoke.mjs --dir dist-domain --origin "$ORIGIN" --prefix / --path \'\' --lang en --pre-join',
    'node smoke.mjs --dir dist-domain --origin "$ORIGIN" --prefix / --path frontier/index.html --lang ja --mobile --pre-join',
    'rm -rf dist-domain',
  ]);
  const flags = l => [...l.matchAll(/--[\w-]+/g)].map(m => m[0]).filter(f => f !== '--out');
  assert.deepEqual(flags(lines[0]), flags(run.find(l => l.startsWith('node build.mjs '))), 'the flags of pages-demo.yml');
});
