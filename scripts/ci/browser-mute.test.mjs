// browser-mute.mjs (every browser start is muted) and the helper it asks for (scripts/browser/muted.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanSource, kindOf } from './browser-mute.mjs';
import { muted, chromeArgs, MUTE_AUDIO } from '../browser/muted.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const lines = (src, kind = 'js') => scanSource(src, kind).bad.map(b => b.line);

test('muted() adds --mute-audio once and keeps the rest', () => {
  assert.deepEqual(muted(), { args: [MUTE_AUDIO] });
  assert.deepEqual(muted({ headless: true, args: ['--x'] }), { headless: true, args: ['--x', MUTE_AUDIO] });
  assert.deepEqual(muted({ args: [MUTE_AUDIO, '--x'] }).args, [MUTE_AUDIO, '--x']);
  const opts = { args: ['--a'] }; muted(opts); assert.deepEqual(opts.args, ['--a'], 'the caller\'s options are not changed');
  assert.deepEqual(chromeArgs(['--headless=new']), ['--headless=new', MUTE_AUDIO]);
  assert.deepEqual(chromeArgs([MUTE_AUDIO]), [MUTE_AUDIO]);
});

test('muted(…, { audible }) is the only way out, and needs a reason', () => {
  assert.throws(() => muted({}, { audible: '' }), /reason/);
  assert.throws(() => muted({}, { audible: true }), /reason/);
  const err = console.error; console.error = () => {};
  try { assert.deepEqual(muted({ args: [MUTE_AUDIO, '--x'] }, { audible: 'checks the stinger by ear' }).args, ['--x']); } finally { console.error = err; }
});

test('a Playwright launch fails the scan unless muted', () => {
  assert.deepEqual(lines('const b = await chromium.launch();'), [1]);
  assert.deepEqual(lines('const b = await chromium.launch({ headless: true });'), [1]);
  assert.deepEqual(lines('x\nconst b = await pw.chromium.launch({\n  headless: false,\n});'), [2]);
  assert.deepEqual(lines('await firefox.launch(); await webkit.launchServer({}); await chromium.launchPersistentContext(dir, {});'), [1, 1, 1]);
  assert.deepEqual(lines('const b = await chromium.launch(muted({ headless: true }));'), []);
  assert.deepEqual(lines('const b = await chromium.launch(muted(NK.launchOptions(f(1), g(2))));'), []);
  assert.deepEqual(lines("const b = await chromium.launch({ args: ['--mute-audio'] });"), []);
  assert.deepEqual(lines('await chromium.launchPersistentContext(dir, muted({ headless: true }));'), []);
  assert.deepEqual(lines('await this.launch(config); await launcher.launch(x);'), [], 'only browser types count');
  assert.deepEqual(lines("chromium.launch({ args: [')'] })"), [1], 'a parenthesis in a string does not end the call');
});

test('an audible opt-out passes but is listed with its reason', () => {
  const r = scanSource("chromium.launch(muted({}, { audible: 'listen to the bed' }))", 'js');
  assert.deepEqual(r.bad, []);
  assert.deepEqual(r.audible, [{ line: 1, why: 'listen to the bed' }]);
});

test('a browser started by hand (CDP) needs --mute-audio too', () => {
  assert.deepEqual(lines("spawn(CHROME, ['--headless=new', `--remote-debugging-port=${p}`])"), [1]);
  assert.deepEqual(lines("spawn(CHROME, chromeArgs(['--headless=new', `--remote-debugging-port=${p}`]))"), []);
  assert.deepEqual(lines("execFile(CHROME, ['--headless', '--mute-audio'])"), []);
  assert.deepEqual(lines("spawn('cargo', ['run', '--release'])"), [], 'other processes do not count');
  assert.deepEqual(lines("subprocess.Popen([chrome, '--headless=new'])", 'py'), [1]);
  assert.deepEqual(lines('b = p.chromium.launch(headless=True)', 'py'), [1]);
  assert.deepEqual(lines("b = p.chromium.launch(args=['--mute-audio'])", 'py'), []);
});

test('shell scripts and workflow files: a browser command line needs --mute-audio', () => {
  assert.deepEqual(lines('#!/bin/sh\n"$CHROME" --headless=new \\\n  --remote-debugging-port=9222 about:blank\n', 'sh'), [2]);
  assert.deepEqual(lines('"$CHROME" --headless=new \\\n  --mute-audio about:blank\n', 'sh'), []);
  assert.deepEqual(lines('# "$CHROME" --headless (a comment)\n', 'sh'), []);
  assert.equal(kindOf('.github/workflows/ci.yml'), 'sh');
  assert.equal(kindOf('a/b.cjs'), 'js');
  assert.equal(kindOf('README.md'), null);
});

test('the tree passes: every browser start in the repository is muted', () => {
  const out = execFileSync(process.execPath, [resolve(root, 'scripts/ci/browser-mute.mjs')], { cwd: root, encoding: 'utf8' });
  assert.match(out, /every browser start is muted/);
});
