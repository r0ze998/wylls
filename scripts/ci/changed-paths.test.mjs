// scripts/ci/changed-paths.mjs (its pure part, changed-paths-lib.mjs): which jobs a pull request needs. Conservative: any doubt runs everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, classesOf, decide, docLike, ALL, OUTPUTS } from './changed-paths-lib.mjs';

const nobody = () => []; // no code file names any doc
const everybody = () => true; // git could not tell
const pick = d => Object.fromEntries(OUTPUTS.map(k => [k, d[k]]));

test('shared inputs run everything', () => {
  for (const p of ['.github/workflows/ci.yml', 'scripts/ci/flag-off.py', 'scripts/browser/mute-belt.mjs', 'scripts/play-local.sh',
    'permutation-rules/src/lib.rs', 'frontier-abi/src/lib.rs', 'Cargo.lock', 'Cargo.toml', 'rust-toolchain.toml',
    'permutation-gateway/package-lock.json', 'permutation-gateway/demo/package.json', 'frontier-node/Cargo.lock'.replace('Cargo.lock', 'package.json')]) {
    assert.equal(classify(p, nobody), 'all', p);
    assert.deepEqual(pick(decide(['docs/x.md', p], nobody)), ALL, p);
  }
});

test('a nested Cargo.lock is its own class, not a docs change', () => {
  assert.equal(classify('frontier-node/Cargo.lock', nobody), 'node');
  assert.equal(classify('frontier-sim/Cargo.lock', nobody), 'sim');
});

test('unknown paths run everything', () => {
  for (const p of ['workstreams/04-execution/src/main.rs', 'permutation-frontier/src/lib.rs', 'frontier-wasm/src/lib.rs', 'permutation-chain/src/lib.rs', 'newdir/file.txt', 'NOTES.txt', '.gitignore']) {
    assert.equal(classify(p, nobody), 'unknown', p);
    assert.deepEqual(pick(decide([p], nobody)), ALL, p);
  }
});

test('docs no code names: doc checks only', () => {
  assert.ok(docLike('docs/RUNNING.md') && docLike('README.md') && docLike('research/x/y.json') && docLike('LICENSE') && docLike('a.xlsx'));
  assert.ok(!docLike('docs') && !docLike('sub/LICENSE') && !docLike('sub/a.xlsx'));
  assert.deepEqual(pick(decide(['docs/RUNNING.md', 'README.md', 'research/notes/a.md'], nobody)), { code: false, sim: false, demo: false });
  // verify-pr615: an unnamed doc inside a code dir may still be read by a directory walk → everything
  for (const p of ['permutation-server/web/sdk/SDK-NOTES.md', 'frontier-node/crates/keeper/NEW.md', 'workstreams/03-mcp/NEW.md']) assert.deepEqual(pick(decide([p], nobody)), ALL, p);
});

test('a doc some code files name counts as a change of those files (tests and include_str! read docs)', () => {
  const by = refs => () => refs;
  assert.deepEqual(classesOf('docs/frontier/DOCTRINES.md', by(['frontier-sim/src/balance.rs'])), ['sim']);
  assert.deepEqual(pick(decide(['docs/frontier/DOCTRINES.md'], by(['frontier-sim/src/balance.rs']))), { code: true, sim: true, demo: false });
  assert.deepEqual(pick(decide(['docs/frontier/PLAY-LOCAL.md'], by(['permutation-gateway/test/x.test.mjs', 'frontier-node/crates/a.rs']))), { code: true, sim: false, demo: true });
  assert.equal(classify('docs/frontier/PLAY-LOCAL.md', by(['permutation-gateway/test/x.test.mjs', 'frontier-node/crates/a.rs'])), 'doc→node+web');
  // named by a shared input or an unknown place: everything
  assert.deepEqual(pick(decide(['docs/ci/KEY-FREE-CI.ja.md'], by(['scripts/ci/doc-links.test.mjs']))), ALL);
  assert.deepEqual(pick(decide(['docs/a.md'], by(['workstreams/04-execution/src/main.rs']))), ALL);
  // git could not tell: everything
  assert.deepEqual(pick(decide(['docs/frontier/DOCTRINES.md'], everybody)), ALL);
  // the named check gets the path itself
  const seen = [];
  decide(['frontier-sim/DOCTRINES.md'], p => { seen.push(p); return []; });
  assert.deepEqual(seen.slice(0, 1), ['frontier-sim/DOCTRINES.md']);
});

test('the Node test lists are code for the Node jobs only; the doc-link baseline is the doc check only', () => {
  for (const p of ['scripts/ci/node-key-reviewed.txt', 'scripts/ci/node-key-tests.txt']) {
    assert.equal(classify(p, nobody), 'nodetests', p);
    assert.deepEqual(pick(decide([p], nobody)), { code: true, sim: false, demo: false }, p);
  }
  assert.deepEqual(pick(decide(['scripts/ci/doc-links-baseline.txt'], nobody)), { code: false, sim: false, demo: false });
  // every other file under scripts/ci/ still runs everything
  for (const p of ['scripts/ci/node-keyfree.sh', 'scripts/ci/scan-node-key-tests.mjs', 'scripts/ci/other.txt']) assert.deepEqual(pick(decide([p], nobody)), ALL, p);
});

test('web only: no simulator', () => {
  assert.deepEqual(pick(decide(['permutation-server/web/frontier/herald.mjs', 'permutation-gateway/demo/src/boot.mjs', 'demo/x.html', 'docs/a.md'], nobody)), { code: true, sim: false, demo: true });
});

test('frontier-sim only: no demo bundle', () => {
  assert.deepEqual(pick(decide(['frontier-sim/src/balance.rs'], nobody)), { code: true, sim: true, demo: false });
});

test('frontier-node only: neither simulator nor demo bundle', () => {
  assert.deepEqual(pick(decide(['frontier-node/crates/keeper/src/main.rs'], nobody)), { code: true, sim: false, demo: false });
});

test('no list (no diff, not a merge commit, git failed): everything', () => {
  assert.deepEqual(pick(decide(null, nobody)), ALL);
  assert.deepEqual(pick(decide([], nobody)), ALL);
});

test('ci.yml gates every job but the doc checks and key-tests on the changes job, simulator on sim, demo on demo', () => {
  const all = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const yml = all.slice(all.indexOf('\njobs:\n'));
  const jobs = [...yml.matchAll(/^ {2}([a-z0-9-]+):\n/gm)].map(m => m[1]);
  assert.ok(jobs.includes('changes') && jobs.length > 20, jobs.join(' '));
  for (const j of jobs) {
    const i = yml.indexOf(`\n  ${j}:\n`), next = yml.slice(i + 1).search(/\n {2}[a-z0-9-]+:\n/);
    const body = yml.slice(i, next < 0 ? undefined : i + 1 + next);
    const ifs = body.match(/^ {4}if: (.*)$/m)?.[1];
    if (j === 'changes' || j === 'browser-smoke') assert.equal(ifs, undefined, j);
    else if (j === 'key-tests') assert.match(ifs, /workflow_dispatch/);
    else {
      assert.match(body, /^ {4}needs: changes$/m, j);
      const want = { 'frontier-sim': 'sim', 'walletless-demo': 'demo' }[j] ?? 'code';
      assert.equal(ifs, `needs.changes.outputs.${want} == 'true'`, j);
    }
  }
  // the changes job: pull requests are sorted; every other event runs everything (the script's own rule)
  assert.match(yml, /node scripts\/ci\/changed-paths\.mjs --event "\$\{\{ github\.event_name \}\}" --base HEAD\^1 --head HEAD/);
  assert.match(yml, /fetch-depth: 2/);
});

// ---- test-gaps-61 (2026-12-09): the git side of changed-paths.mjs, which no test ran. Two breaks passed CI:
//   - changedPaths without the merge-commit guard: a head that is NOT a merge commit diffed only its last commit
//     against HEAD^1 (a PR's earlier commits unseen → a needed job skipped);
//   - only `push` running everything: a manual run (workflow_dispatch) on a merge commit was path-gated.
// A throwaway repository in the OS temp dir (git init, three commits and a --no-ff merge; no network, no hooks).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedPaths } from './changed-paths.mjs';

function scratchRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'tg61-changed-paths-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const put = (f, s) => { mkdirSync(join(dir, dirname(f)), { recursive: true }); writeFileSync(join(dir, f), s); git('add', '--', f); };
  git('init', '-q', '-b', 'main');
  put('README.txt', 'x'); git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', 'pr');
  put('frontier-sim/src/a.rs', '1'); git('commit', '-q', '-m', 'pr 1: the simulator');
  put('permutation-gateway/b.mjs', '2'); git('commit', '-q', '-m', 'pr 2: web');
  const last = git('rev-parse', 'HEAD');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--no-ff', '-m', 'merge pr', 'pr');
  return { dir, last, merge: git('rev-parse', 'HEAD'), done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('changedPaths: a merge commit gives the whole PR against its first parent; a head that is not a merge commit gives null (run everything)', () => {
  const r = scratchRepo();
  try {
    assert.deepEqual(changedPaths(r.dir, `${r.merge}^1`, r.merge).sort(), ['frontier-sim/src/a.rs', 'permutation-gateway/b.mjs']);
    // the PR's own last commit is not a merge: its HEAD^1 diff would show only b.mjs and skip the simulator job
    assert.equal(changedPaths(r.dir, `${r.last}^1`, r.last), null);
    assert.equal(changedPaths(r.dir, 'nope^1', 'nope'), null, 'git fails: null');
  } finally { r.done(); }
});

test('changed-paths.mjs: only a pull_request is path-gated; push and workflow_dispatch run every job even on a merge commit', () => {
  const r = scratchRepo();
  const cli = fileURLToPath(new URL('./changed-paths.mjs', import.meta.url));
  const run = event => Object.fromEntries(execFileSync(process.execPath, [cli, '--event', event, '--base', 'HEAD^1', '--head', 'HEAD', '--cwd', r.dir], { encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: '' } })
    .split('\n').filter(l => /^(code|sim|demo)=/.test(l)).map(l => l.split('=')));
  try {
    // (a web-only PR, so the gate has something to switch off)
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'checkout', '-q', '-b', 'web'], { cwd: r.dir, stdio: 'ignore' });
    const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: r.dir, stdio: 'ignore' });
    writeFileSync(join(r.dir, 'permutation-gateway/c.mjs'), '3'); g('add', '--', 'permutation-gateway/c.mjs'); g('commit', '-q', '-m', 'web only');
    g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', '-m', 'merge web', 'web');
    assert.deepEqual(run('pull_request'), { code: 'true', sim: 'false', demo: 'true' }, 'a web-only PR: no simulator');
    for (const event of ['push', 'workflow_dispatch', 'schedule', 'merge_group', '']) assert.deepEqual(run(event), { code: 'true', sim: 'true', demo: 'true' }, `event ${JSON.stringify(event)}`);
  } finally { r.done(); }
});

test('doubt runs everything: a doc named only by another doc-like file (LICENSE, a root .xlsx) is unknown; git grep failing is unknown', async () => {
  // (classesOf's `doc → unknown` mapping of the naming files was unpinned: dropping it let such a doc gate jobs off)
  assert.deepEqual(classesOf('notes/plan.md', () => ['LICENSE']), ['unknown']);
  assert.deepEqual(classesOf('notes/plan.md', () => ['sheet.xlsx', 'permutation-gateway/a.mjs']), ['unknown', 'web']);
  assert.equal(decide(['notes/plan.md'], () => ['LICENSE']).sim, true);
  // (gitNamed: any git failure but "no match" is doubt — a directory that is not a repository)
  const { gitNamed } = await import('./changed-paths.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'tg61-not-a-repo-'));
  try { assert.equal(gitNamed(dir)('docs/x.md'), true); } finally { rmSync(dir, { recursive: true, force: true }); }
  const r = scratchRepo();
  try { assert.deepEqual(gitNamed(r.dir)('docs/nothing-names-me.md'), [], 'a repository, no match: an empty list, not doubt'); } finally { r.done(); }
});

// test-gaps-62: the paths trains 6–11 added under docs/ that are not .md (the Blender sources and export scripts of
// bigbld/tileprops, the prop colour table) are doc-like by their place: alone, a change to one runs the doc checks only;
// the colour table is read by a gateway test, so a change to it runs the code jobs and the demo (never the simulator).
test('docs/ art sources and tables are doc-like by place: docs only unless code names them (#647 table → web)', () => {
  for (const p of ['docs/frontier/art/bigbld/_src/bigbld3d.py', 'docs/frontier/art/bigbld/_src/export.sh', 'docs/frontier/art/tileprops/main-colours.json']) {
    assert.equal(docLike(p), true, p);
    assert.deepEqual(classesOf(p, () => []), ['docs'], `${p}, named by nothing`);
  }
  const table = 'docs/frontier/art/tileprops/main-colours.json';
  const named = p => (p === table ? ['permutation-gateway/test/web-frontier-prop-colour-rule.test.mjs', 'tools/prop-main-colours.mjs'] : []);
  assert.deepEqual(classesOf(table, named), ['unknown', 'web'], 'named by a gateway test and by a tool outside every class');
  assert.equal(decide([table], p => (p === table ? ['permutation-gateway/test/web-frontier-prop-colour-rule.test.mjs'] : [])).demo, true);
  assert.equal(decide([table], p => (p === table ? ['permutation-gateway/test/web-frontier-prop-colour-rule.test.mjs'] : [])).sim, false);
  assert.deepEqual(decide(['docs/frontier/art/bigbld/_src/bigbld3d.py'], () => []), { code: false, sim: false, demo: false, classes: [['docs/frontier/art/bigbld/_src/bigbld3d.py', 'docs']], reason: 'docs only' });
});
