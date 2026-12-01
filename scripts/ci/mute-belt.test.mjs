// test-gaps-29: the runtime mute belt for every browser a CI job starts (scripts/browser/mute-belt.mjs + mute-belt-report.mjs)
// and the CI wiring around #415's runtime check. Key-free, no browser: a stand-in BrowserType; the workflows read as text.
//   node --test scripts/ci/mute-belt.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { muted } from '../browser/muted.mjs';
import { scanSource } from './browser-mute.mjs';

const ROOT = new URL('../../', import.meta.url);
const read = rel => readFileSync(new URL(rel, ROOT), 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'tg29-belt-'));
const LOG = join(tmp, 'belt.jsonl');
process.env.WYLLS_MUTE_BELT_LOG = LOG;
const belt = await import('../browser/mute-belt.mjs');
const report = await import('../browser/mute-belt-report.mjs');
const rows = () => { try { return readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };
test.after(() => rmSync(tmp, { recursive: true, force: true }));

/** A stand-in BrowserType whose launch returns a browser with this command line. */
function fakeType(argv) {
  const closed = [];
  const proto = { async launch(o) { return { o, close: async () => { closed.push('browser'); } }; }, async launchPersistentContext(dir, o) { return { dir, o, close: async () => { closed.push('context'); } }; } };
  return { proto, closed, read: async () => { if (argv instanceof Error) throw argv; return argv; } };
}

test('the belt: a muted browser is let through and logged; an unmuted one is closed at once and its launch throws (red)', async () => {
  const ok = fakeType(['/chrome', '--headless', '--mute-audio']);
  assert.deepEqual(belt.wrapBrowserType(ok.proto, { read: ok.read }), ['launch', 'launchPersistentContext']);
  const b = await ok.proto.launch(muted({ headless: true }));
  assert.equal(b.o.headless, true, 'the launch itself is untouched');
  await ok.proto.launchPersistentContext('/tmp/x', muted({}));
  assert.deepEqual(ok.closed, []);
  const bad = fakeType(['/chrome', '--headless', '--mute-audio-not']);
  belt.wrapBrowserType(bad.proto, { read: bad.read });
  await assert.rejects(bad.proto.launch(muted({})), /without --mute-audio/);
  await assert.rejects(bad.proto.launchPersistentContext('/tmp/y', muted({})), /without --mute-audio/);
  assert.deepEqual(bad.closed, ['browser', 'context'], 'the unmuted browsers are closed');
  const blind = fakeType(new Error('no CDP'));
  belt.wrapBrowserType(blind.proto, { read: blind.read });
  await assert.rejects(blind.proto.launch(muted({})), /could not be read \(no CDP\)/, 'a command line that cannot be read fails too');
  assert.deepEqual(blind.closed, ['browser']);
  // wrapped once only
  assert.deepEqual(belt.wrapBrowserType(ok.proto, { read: ok.read }), []);
  const r = rows();
  assert.deepEqual(r.map(x => [x.method, x.muted]), [['launch', true], ['launchPersistentContext', true], ['launch', false], ['launchPersistentContext', false], ['launch', false]]);
  assert.ok(r.every(x => x.script && Number.isInteger(x.pid)));
});

test('the report: every browser script the walletless job runs must have logged a muted launch', () => {
  const text = report.jobText(read('.github/workflows/ci.yml'), 'walletless-demo');
  assert.ok(text);
  const ran = report.scriptsRun(text);
  for (const s of ['build.mjs', 'check.mjs', 'smoke.mjs', 'smoke-bgm.mjs', 'smoke-muted.mjs', 'test-gaps-26-fence.mjs', 'test-gaps-29-tail.mjs', 'smoke-trav-place.mjs']) assert.ok(ran.includes(s), s);
  const demo = n => read(`permutation-gateway/demo/${n}`);
  const expected = ran.filter(s => { try { return report.launches(demo(s)); } catch { return false; } });
  assert.ok(!expected.includes('build.mjs') && !expected.includes('check.mjs') && !expected.includes('test-gaps-17-worldid.mjs'));
  assert.ok(expected.length >= 15, `${expected.length} browser scripts: ${expected}`);
  // test-gaps-26-fence.mjs launches with a literal flag, not muted(): at run time only this belt checks it
  assert.ok(expected.includes('test-gaps-26-fence.mjs'));
  const row = s => ({ script: s, pid: 1, method: 'launch', muted: true, argv: ['--mute-audio'] });
  assert.equal(report.verdict(expected.map(row), expected).ok, true);
  const missing = report.verdict(expected.slice(1).map(row), expected);
  assert.equal(missing.ok, false);
  assert.match(missing.lines.join('\n'), new RegExp(`no launch of ${expected[0].replace('.', '\\.')} was checked`));
  const loud = report.verdict([...expected.map(row), { ...row('smoke.mjs'), muted: false, argv: ['--headless'] }], expected);
  assert.equal(loud.ok, false);
  assert.match(loud.lines.join('\n'), /UNMUTED browser from smoke\.mjs/);
  assert.equal(report.verdict([], []).ok, false, 'an empty log is no proof');
  assert.deepEqual(report.scriptsRun('  # node commented.mjs\n  node --x a.mjs; node b.mjs # node c.mjs'), ['a.mjs', 'b.mjs']);
});

test('the CI wiring: every job of every workflow that installs a Playwright browser runs ALL its Node under the belt and ends with its report (#415 checked one launch of one job)', () => {
  const dir = new URL('.github/workflows/', ROOT), jobs = [];
  for (const f of readdirSync(dir).filter(n => /\.ya?ml$/.test(n))) {
    const wf = readFileSync(new URL(f, dir), 'utf8');
    for (const m of wf.matchAll(/^ {2}([\w-]+):\s*$/gm)) {
      const text = report.jobText(wf, m[1]);
      if (!text || !/playwright(?:-core)?\s+install\b/.test(text.replace(/(^|\s)#.*$/gm, ''))) continue;
      jobs.push(`${f}:${m[1]}`);
      // the belt in the job's env, or in the env of every step that runs a browser script
      const BELT = /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs\n[\s\S]*?WYLLS_MUTE_BELT_LOG: \S+|WYLLS_MUTE_BELT_LOG: \S+\n\s*NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs\n/;
      const jobEnv0 = /^ {4}env:\n((?: {6}.*\n)+)/m.exec(text)?.[1] ?? '';
      // (or set for every later step through $GITHUB_ENV — after the checkout: a job-level NODE_OPTIONS reaches the checkout
      //  action before the file exists — together with the job's log)
      const viaEnv = text.indexOf('echo "NODE_OPTIONS=--import=$GITHUB_WORKSPACE/scripts/browser/mute-belt.mjs" >> "$GITHUB_ENV"');
      assert.doesNotMatch(jobEnv0, /NODE_OPTIONS/, `${f} job ${m[1]}: no job-level NODE_OPTIONS (it reaches actions/checkout before the file exists)`);
      const jobEnv = viaEnv > text.indexOf('actions/checkout') && text.indexOf('actions/checkout') > 0 && /WYLLS_MUTE_BELT_LOG: \S+/.test(jobEnv0) ? 'NODE_OPTIONS: --import=${{ github.workspace }}/scripts/browser/mute-belt.mjs\nWYLLS_MUTE_BELT_LOG: x\n' : '';
      const steps = text.split(/\n(?= {6}- )/);
      const rep = text.lastIndexOf('mute-belt-report.mjs');
      assert.ok(rep > 0, `${f} job ${m[1]}: a report step`);
      assert.match(text.slice(rep), new RegExp(`--job ${m[1]}\\b`), `${f} job ${m[1]}: the report reads its own job`);
      const demo = s => { try { return readFileSync(new URL(`permutation-gateway/demo/${s}`, ROOT), 'utf8'); } catch { return ''; } };
      const browsers = report.scriptsRun(text).filter(s => report.launches(demo(s)));
      assert.ok(browsers.length, `${f} job ${m[1]}: it runs browser scripts`);
      for (const s of browsers) {
        const last = text.lastIndexOf(`node ${s}`);
        if (jobEnv) assert.ok(text.indexOf(`node ${s}`) > viaEnv, `${f} job ${m[1]}: ${s} runs after the belt is loaded`);
        assert.ok(last < rep, `${f} job ${m[1]}: ${s} runs before the report`);
        for (const st of steps.filter(x => report.scriptsRun(x).includes(s))) assert.match(BELT.test(jobEnv) ? jobEnv : st, BELT, `${f} job ${m[1]}: the step running ${s} loads the belt (NODE_OPTIONS + WYLLS_MUTE_BELT_LOG)`);
      }
    }
  }
  assert.ok(jobs.includes('ci.yml:walletless-demo') && jobs.includes('ci.yml:key-tests'), `browser jobs found: ${jobs}`);
});

test('#415 smoke-muted.mjs checks smoke-bgm.mjs\'s REAL launch options (its SMOKE_BGM was a hand copy: a changed smoke-bgm launch went unchecked)', () => {
  const lit = /chromium\.launch\(muted\((\{[^)]*\})\)\)/.exec(read('permutation-gateway/demo/smoke-bgm.mjs'))?.[1];
  const copy = /const SMOKE_BGM = (\{[^;]*\});/.exec(read('permutation-gateway/demo/smoke-muted.mjs'))?.[1];
  assert.ok(lit && copy, 'both found');
  assert.equal(copy, lit, 'smoke-muted.mjs SMOKE_BGM = smoke-bgm.mjs\'s launch options, character for character');
});

test('the static scan skips the belt by its path only: its text anywhere else is refused (a computed launch)', () => {
  const src = read('scripts/browser/mute-belt.mjs');
  assert.ok(scanSource(src, 'js', join(tmp, 'copy-of-belt.mjs')).bad.length > 0, 'a copy of the belt elsewhere is flagged');
  assert.match(read('scripts/ci/browser-mute.mjs'), /\/\^scripts\\\/browser\\\/mute-belt\\\.mjs\$\//);
});
