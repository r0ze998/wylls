// scripts/ci/changed-paths.mjs (its pure part, changed-paths-lib.mjs): which jobs a pull request needs. Conservative: any doubt runs everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, decide, docLike, ALL, OUTPUTS } from './changed-paths-lib.mjs';

const nobody = () => false; // no code file names any doc
const everybody = () => true;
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
});

test('a doc some code file names runs everything (tests and include_str! read docs)', () => {
  assert.equal(classify('docs/frontier/DOCTRINES.md', everybody), 'unknown');
  assert.deepEqual(pick(decide(['docs/frontier/DOCTRINES.md'], everybody)), ALL);
  // the named check gets the path itself
  const seen = [];
  decide(['frontier-sim/DOCTRINES.md'], p => { seen.push(p); return false; });
  assert.deepEqual(seen, ['frontier-sim/DOCTRINES.md']);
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
