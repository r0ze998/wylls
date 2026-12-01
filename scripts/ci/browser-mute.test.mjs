// browser-mute.mjs (every browser start is muted) and the helper it asks for (scripts/browser/muted.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanSource, kindOf } from './browser-mute.mjs';
import { muted, chromeArgs, assertMuted, browserCommandLine, MUTE_AUDIO } from '../browser/muted.mjs';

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
  assert.deepEqual(lines("import { muted, chromeArgs } from '../browser/muted.mjs'; " + 'const b = await chromium.launch(muted({ headless: true }));'), []);
  assert.deepEqual(lines("import { muted, chromeArgs } from '../browser/muted.mjs'; " + 'const b = await chromium.launch(muted(NK.launchOptions(f(1), g(2))));'), []);
  assert.deepEqual(lines("const b = await chromium.launch({ args: ['--mute-audio'] });"), []);
  assert.deepEqual(lines("import { muted, chromeArgs } from '../browser/muted.mjs'; " + 'await chromium.launchPersistentContext(dir, muted({ headless: true }));'), []);
  // test-gaps-27: ANY receiver's .launch( counts (a renamed browser type, a wrapper's parameter); only `this.launch(` in a
  // class that defines its own launch() (local-play-launcher.mjs) is not a browser
  assert.deepEqual(lines('class L { async launch(cfg) { return run(cfg); } go() { return this.launch(config); } }'), [], 'its own launch()');
  assert.deepEqual(lines('await launcher.launch(x);'), [1], 'any receiver counts');
  assert.deepEqual(lines("chromium.launch({ args: [')'] })"), [1], 'a parenthesis in a string does not end the call');
});

test('an audible opt-out passes but is listed with its reason', () => {
  const r = scanSource("import { muted, chromeArgs } from '../browser/muted.mjs'; chromium.launch(muted({}, { audible: 'listen to the bed' }))", 'js');
  assert.deepEqual(r.bad, []);
  assert.deepEqual(r.audible, [{ line: 1, why: 'listen to the bed' }]);
});

test('a browser started by hand (CDP) needs --mute-audio too', () => {
  assert.deepEqual(lines("spawn(CHROME, ['--headless=new', `--remote-debugging-port=${p}`])"), [1]);
  assert.deepEqual(lines("import { muted, chromeArgs } from '../browser/muted.mjs'; spawn(CHROME, chromeArgs(['--headless=new', `--remote-debugging-port=${p}`]))"), []);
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

// ---- test-gaps-27: every way past the first scan (verify-pr412 §2's 9 forms + the brief's) now fails it ----
const IMP = "import { chromium } from 'playwright-core';\nimport { muted, chromeArgs, assertMuted } from '../../scripts/browser/muted.mjs';\n";
const bypass = (src, kind = 'js') => scanSource(src, kind).bad.length;

test('verify-pr412 bypass forms 1-8 (JS) fail the scan', () => {
  // 1 alias via bind / plain assignment / destructuring
  assert.ok(bypass(IMP + 'const L = chromium.launch.bind(chromium); await L({ headless: false });'), '1 .bind alias');
  assert.ok(bypass(IMP + 'const L = chromium.launch; await L.call(chromium, {});'), '1 plain alias');
  assert.ok(bypass(IMP + 'const { launch } = chromium; await launch({});'), '1 destructured');
  // 2 a renamed browser type: any receiver counts
  assert.ok(bypass("const { chromium: c } = await import('playwright');\nawait c.launch({ headless: false });"), '2 renamed receiver');
  // 3 bracket form
  assert.ok(bypass(IMP + "await chromium['launch']({ headless: false });"), "3 ['launch']");
  assert.equal(bypass(IMP + "await chromium['launch'](muted({ headless: true }));"), 0, "3 ['launch'] with muted passes");
  // 4 the flag must be whole
  assert.ok(bypass(IMP + "await chromium.launch({ args: ['--mute-audio-not'] });"), '4 --mute-audio-not');
  // 5 a comment is not the flag (nor muted())
  assert.ok(bypass(IMP + 'await chromium.launch({ headless: false /* --mute-audio */ });'), '5 block comment');
  assert.ok(bypass(IMP + 'await chromium.launch({ headless: false }); // muted( --mute-audio'), '5 line comment');
  // 6 audible reason must be literal (it is listed)
  assert.ok(bypass(IMP + "const why = 'x';\nawait chromium.launch(muted({}, { audible: why }));"), '6 variable reason');
  // 7 hand-started Chrome whose args live in a variable
  assert.ok(bypass("import { spawn } from 'node:child_process';\nconst a = ['--headless=new', '--remote-debugging-port=9222'];\nspawn(CHROME, a);"), '7 args in a variable');
  assert.ok(bypass("import { spawn } from 'node:child_process';\nconst CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';\nspawn(CHROME, ['about:blank']);"), '7 a Chrome binary without flags');
  assert.ok(bypass("import { spawn } from 'node:child_process';\nconst a = []; a.push('--remote-debugging-port=9222');\nspawn(bin, a);"), '7 args pushed elsewhere in the file');
  assert.equal(bypass("import { spawn } from 'node:child_process';\nimport { chromeArgs } from '../../scripts/browser/muted.mjs';\nconst a = chromeArgs(['--headless=new']);\nspawn(CHROME, a);"), 0, '7 chromeArgs in the variable passes');
  // 8 a computed browser type is still a .launch(
  assert.ok(bypass("import * as pw from 'playwright';\nconst bt = pw['chrom' + 'ium'];\nawait bt.launch();"), '8 computed receiver');
  assert.ok(bypass(IMP + "const m = 'launch'; await chromium[m]({});"), "8 method name in a string");
});

test('verify-pr412 bypass form 9 (shell): a browser app or binary started from a script fails', () => {
  assert.ok(bypass('open -a "Google Chrome" http://127.0.0.1:41650/\n', 'sh'), 'open -a');
  assert.ok(bypass('"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" about:blank &\n', 'sh'), 'macOS Chrome binary');
  assert.ok(bypass('"$CHROME" --user-data-dir="$p" http://x/ &\n', 'sh'), '$CHROME, no flags');
  assert.ok(bypass('chrome-headless-shell --screenshot http://x/\n', 'sh'), 'headless shell binary');
  assert.ok(bypass('npx playwright open http://127.0.0.1:41650/\n', 'sh'), 'playwright open (headed)');
  assert.ok(bypass('  run: |\n    google-chrome --no-sandbox http://x/\n', 'sh'), 'a workflow step');
  assert.equal(bypass('"$CHROME" --mute-audio --user-data-dir="$p" http://x/ &\n', 'sh'), 0, 'with --mute-audio');
  assert.equal(bypass('open -a "Google Chrome" --args --mute-audio http://x/\n', 'sh'), 0, 'open --args --mute-audio');
  assert.equal(bypass('echo "start Chrome: google-chrome --headless"\nnpx playwright-core install --with-deps chromium\n', 'sh'), 0, 'an echo / install is not a start');
  // the same commands written as a string in JS / Python
  assert.ok(bypass("import { execSync } from 'node:child_process';\nexecSync('open -a \"Google Chrome\" ' + url);"), 'open -a from JS');
  assert.ok(bypass("import { execSync } from 'node:child_process';\nexecSync('npx playwright cr http://x/');"), 'playwright cr from JS');
  assert.ok(bypass("subprocess.run(['open', '-a', 'Google Chrome', url])\nos.system('open -a \"Google Chrome\" ' + url)", 'py'), 'open -a from Python');
});

test("muted()'s own hole: ignoreDefaultArgs: ['--mute-audio'] can no longer strip the flag", () => {
  const o = muted({ ignoreDefaultArgs: ['--mute-audio', '--hide-scrollbars'] });
  assert.deepEqual(o.ignoreDefaultArgs, ['--hide-scrollbars']);
  assert.ok(o.args.includes(MUTE_AUDIO));
  assert.equal(muted({ ignoreDefaultArgs: true }).ignoreDefaultArgs, true, 'true keeps the caller\'s args (the explicit flag)');
  assert.ok(!('ignoreDefaultArgs' in muted({})));
  // the scan: through muted() it is safe (above); in the literal { args: ['--mute-audio'] } form nothing strips it
  assert.ok(bypass(IMP + "await chromium.launch({ args: ['--mute-audio'], ignoreDefaultArgs: ['--mute-audio'] });"), 'literal form, flag ignored');
  assert.ok(bypass(IMP + "await chromium.launch({ args: ['--mute-audio'], ignoreDefaultArgs: list });"), 'literal form, a list in a variable');
  assert.equal(bypass(IMP + "await chromium.launch({ args: ['--mute-audio'], ignoreDefaultArgs: ['--hide-scrollbars'] });"), 0);
  assert.equal(bypass(IMP + "await chromium.launch({ args: ['--mute-audio'], ignoreDefaultArgs: true });"), 0);
  assert.equal(bypass(IMP + "await chromium.launch(muted({ ignoreDefaultArgs: ['--mute-audio'] }));"), 0, 'muted() strips it at run time');
});

test('options built elsewhere: a variable, a spread over muted(), another module', () => {
  assert.ok(bypass(IMP + "import { LAUNCH } from './opts.mjs';\nawait chromium.launch(LAUNCH);"), 'options imported from another module');
  assert.ok(bypass(IMP + "import { ARGS } from './opts.mjs';\nawait chromium.launch({ args: [...ARGS] });"), 'args spread from another module');
  assert.ok(bypass(IMP + "await chromium.launch({ ...muted(), args: ['--x'] });"), 'a spread muted() whose args are overridden');
  assert.ok(bypass(IMP + "await chromium.launch({ args: ['--mute-audio'], ...more });"), 'a spread that may override args');
  assert.ok(bypass(IMP + 'const o = muted({});\nawait chromium.launch(o);'), 'muted() result in a variable (not visible at the call: write it inline)');
  assert.ok(bypass(IMP + "await chromium.launch(muted({}) && { headless: false });"), 'muted() not the whole argument');
  assert.equal(bypass(IMP + "await chromium.launchPersistentContext(dir, muted({ headless: true }));"), 0);
  assert.ok(bypass(IMP + "await chromium.launchPersistentContext(muted(dir), {});"), 'launchPersistentContext: the OPTIONS (2nd) argument counts');
});

test('a new helper wrapping launch, and a fake muted()', () => {
  // the wrapper's own launch is a launch (any receiver, even a parameter, even without importing playwright)
  assert.ok(bypass('export async function openBrowser(bt, o) { return bt.launch(o); }'), 'wrapper over a parameter');
  assert.ok(bypass('export const openBrowser = (bt) => bt.launchServer({});'), 'launchServer wrapper');
  assert.equal(bypass("import { muted } from '../browser/muted.mjs';\nexport const openBrowser = (bt, o) => bt.launch(muted(o));"), 0, 'a wrapper that mutes passes');
  // this.launch in a class that defines launch() (not a browser), but not elsewhere
  assert.equal(bypass('class W { launch(cfg) { return go(cfg); } start() { return this.launch(this.cfg); } }'), 0);
  assert.ok(bypass('class W { start() { return this.launch({}); } }'), 'this.launch with no own launch()');
  // muted / chromeArgs must be the helper's
  assert.ok(bypass("import { chromium } from 'playwright';\nconst muted = o => o;\nawait chromium.launch(muted({}));"), 'a local fake muted()');
  assert.ok(bypass("import { chromium } from 'playwright';\nimport { muted } from './my-muted.mjs';\nawait chromium.launch(muted({}));"), 'muted() from another module');
  assert.ok(bypass("export const go = bt => bt.launch(muted({}));\nfunction muted(o) { return o; }"), 'a fake muted() in a non-playwright wrapper');
});

test('connectOverCDP / puppeteer: a browser started elsewhere needs assertMuted, puppeteer launches need muted()', () => {
  assert.ok(bypass(IMP + "const b = await chromium.connectOverCDP('http://127.0.0.1:9222');"), 'connectOverCDP');
  assert.ok(bypass(IMP + 'const c = chromium.connectOverCDP; await c(url);'), 'connectOverCDP alias');
  assert.equal(bypass(IMP + "const b = await chromium.connectOverCDP('http://127.0.0.1:9222');\nawait assertMuted(b);"), 0);
  assert.ok(bypass("import puppeteer from 'puppeteer';\nconst b = await puppeteer.launch({ headless: false });"), 'puppeteer.launch');
  assert.ok(bypass("import puppeteer from 'puppeteer';\nconst b = await puppeteer.connect({ browserURL: u });"), 'puppeteer.connect');
  assert.equal(bypass("import puppeteer from 'puppeteer';\nimport { muted } from '../../scripts/browser/muted.mjs';\nconst b = await puppeteer.launch(muted({ headless: true }));"), 0);
  assert.ok(bypass("import { connect } from 'puppeteer-core';\nconst b = await connect({ browserURL: u });"), 'connect imported bare');
  assert.ok(bypass("const { launch } = require('puppeteer');\nconst b = await launch({});"), 'launch required bare');
  assert.equal(bypass("import { chromium, devices } from 'playwright-core';"), 0, 'other named imports are fine');
  assert.ok(bypass('b = p.chromium.connect_over_cdp("http://127.0.0.1:9222")', 'py'), 'Python connect_over_cdp');
  assert.ok(bypass("chromium = p.chromium\nb = chromium.launch_persistent_context(d, headless=False)", 'py'), 'Python launch_persistent_context');
  assert.ok(bypass("a = ['--headless=new']\nsubprocess.Popen([CHROME] + a)", 'py'), 'Python Popen with args in a variable');
});

test('no false positives on look-alikes', () => {
  assert.equal(bypass("const s = 'chromium.launch({})'; // chromium.launch()"), 0, 'a launch in a string or comment');
  assert.equal(bypass("const re = /chromium\\.launch\\(/; const t = 'x';"), 0, 'a regex literal');
  assert.equal(bypass('function muted(t) { return t.dim; }\nif (muted(t)) g.alpha = 0.5;'), 0, 'an unrelated muted() in game code');
  assert.equal(bypass("spawn('cargo', ['run', '--release']); execFile('git', ['log']);"), 0);
  assert.equal(bypass("const url = 'http://127.0.0.1:41650/frontier'; run(url);"), 0);
});

test('assertMuted() reads the browser command line over CDP', async () => {
  const session = argv => ({ send: async m => { assert.equal(m, 'Browser.getBrowserCommandLine'); return { arguments: argv }; } });
  assert.deepEqual(await browserCommandLine(session(['chrome', '--x'])), ['chrome', '--x']);
  await assert.rejects(assertMuted(session(['chrome', '--headless'])), /without --mute-audio/);
  assert.deepEqual(await assertMuted({ newBrowserCDPSession: async () => session(['chrome', MUTE_AUDIO]) }), ['chrome', MUTE_AUDIO]);
  await assert.rejects(assertMuted({}), /needs a Playwright Browser/);
});

test('run through a symlinked path the scan still runs (it printed nothing and exited 0 before)', () => {
  const d = mkdtempSync(resolve(tmpdir(), 'browser-mute-'));
  try {
    symlinkSync(resolve(root, 'scripts'), resolve(d, 'scripts'));
    writeFileSync(resolve(d, 'bad.mjs'), "import { chromium } from 'playwright-core';\nawait chromium.launch();\n");
    const r = spawnSync(process.execPath, [resolve(d, 'scripts/ci/browser-mute.mjs'), 'bad.mjs'], { cwd: d, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /bad\.mjs:2: \.launch/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---- verify-pr415: forms test-gaps-27's scan still passed ----
test('verify-pr415: keys the text check cannot see, a fake helper, a shadowed muted, split open -a / headed test CLI', () => {
  // object-literal options: computed / accessor / duplicate keys can set args or ignoreDefaultArgs out of sight
  assert.ok(bypass(IMP + "const k = 'ignoreDefaultArgs';\nawait chromium.launch({ args: ['--mute-audio'], [k]: ['--mute-audio'] });"), 'computed ignoreDefaultArgs');
  assert.ok(bypass(IMP + "await chromium.launch({ args: ['--mute-audio'], get ignoreDefaultArgs() { return ['--mute-audio']; } });"), 'getter');
  assert.ok(bypass(IMP + "const k = 'args';\nawait chromium.launch({ headless: false, args: ['--mute-audio'], [k]: [] });"), 'computed args after');
  assert.ok(bypass(IMP + "await chromium.launch({ headless: false, args: ['--mute-audio'], args: [] });"), 'duplicate args');
  assert.ok(bypass(IMP + "await chromium.launch({ args: ['--mute-audio'], ignoreDefaultArgs: [], ignoreDefaultArgs: ['--mute-audio'] });"), 'duplicate ignoreDefaultArgs');
  assert.equal(bypass(IMP + "await chromium.launch({ headless: true, args: ['--mute-audio'], ignoreDefaultArgs: ['--hide-scrollbars'] });"), 0, 'a plain literal still passes');
  // a re-export chain leaves the aliasing file with no browser import
  assert.ok(bypass("import { cr } from './pw.mjs';\nexport const start = cr.launch.bind(cr);"), '.launch.bind in a non-browser file');
  // the helper must be THE helper: not any path ending in browser/muted.mjs once the file is known, nor a decoy string
  const here = resolve(root, 'permutation-gateway/demo/x.mjs');
  assert.ok(scanSource("import { chromium } from 'playwright';\nimport { muted } from './fake/browser/muted.mjs';\nawait chromium.launch(muted({ headless: false }));", 'js', here).bad.length, 'fake helper path');
  assert.equal(scanSource("import { chromium } from 'playwright';\nimport { muted } from '../../scripts/browser/muted.mjs';\nawait chromium.launch(muted({ headless: false }));", 'js', here).bad.length, 0, 'the real helper, resolved');
  assert.ok(bypass("import { chromium } from 'playwright';\nimport { muted } from './lib.mjs';\nconst note = 'see scripts/browser/muted.mjs';\nawait chromium.launch(muted({}));"), 'decoy string + muted from elsewhere');
  assert.ok(bypass(IMP + 'async function go(muted) { return chromium.launch(muted({ headless: false })); }\nawait go(o => o);'), 'muted shadowed by a parameter');
  assert.ok(bypass(IMP + "const { muted: m2, muted } = await import('./lib.mjs');\nawait chromium.launch(muted({}));"), 'muted destructured from elsewhere');
  // split argv: open -a / headed Playwright test runner
  assert.ok(bypass("import { spawn } from 'node:child_process';\nspawn('open', ['-a', 'Google Chrome', 'https://x']);"), "spawn('open', ['-a', …])");
  assert.ok(bypass("import { spawn } from 'node:child_process';\nspawn('npx', ['playwright', 'test', '--headed']);"), 'spawn npx playwright test --headed');
  assert.ok(lines('npx playwright test --headed', 'sh').length, 'shell playwright test --headed');
  assert.equal(lines('npx playwright test', 'sh').length, 0, 'headless playwright test is muted by Playwright');
  // more file kinds read as shell lines
  for (const f of ['Makefile', 'a/b.mk', 'package.json', 'x/Dockerfile', 'run.fish']) assert.equal(kindOf(f), 'sh', f);
  assert.ok(lines('{"scripts":{"see":"google-chrome --headless=new https://x"}}', 'sh').length, 'package.json script');
  assert.equal(lines('{"scripts":{"browser":"playwright-core install chromium"}}', 'sh').length, 0, 'installing a browser is not starting one');
});
