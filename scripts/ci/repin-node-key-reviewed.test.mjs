// repin-node-key-reviewed.mjs on real `git merge` conflicts in temporary repositories (copies of the scanner and the
// tool, fixture packages written as text). Nothing here generates, derives or signs: the one key-API name in the fixture
// src is assembled from parts and only ever read by the scan, never imported or run.
//   node --import ./scripts/ci/no-keys-guard.mjs --test scripts/ci/repin-node-key-reviewed.test.mjs
// Cases follow the merges re-pinned by hand on 2026-11-29/30: #354 (one new line), #361 (two entries, one changed on
// both sides), #385 (9 entries + a test file reverted on main), and a new test nobody reviewed (refused).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync, unlinkSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const GEN = 'generate' + 'Key(';
const RV = 'scripts/ci/node-key-reviewed.txt', LIST = 'scripts/ci/node-key-tests.txt';
const HEADER = '# Node test files cleared by a static call-path review (fixture header).\n';

function repo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'repin-fixture-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...a) => execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const gitTry = (...a) => spawnSync('git', a, { cwd: dir, env, encoding: 'utf8' });
  const write = files => {
    for (const [rel, body] of Object.entries(files)) {
      if (body === null) { if (existsSync(path.join(dir, rel))) unlinkSync(path.join(dir, rel)); continue; }
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), body);
    }
  };
  const node = (script, args = []) => spawnSync(process.execPath, [path.join(dir, 'scripts/ci', script), ...args], { cwd: dir, encoding: 'utf8' });
  const digest = (rel, ...targets) => (git('add', '-A', '--', '.'), 0) || /closure=([0-9a-f]{64})/.exec(node('scan-node-key-tests.mjs', ['--digest', rel, ...targets]).stdout)[1];
  const read = rel => readFileSync(path.join(dir, rel), 'utf8');
  const commit = msg => { git('add', '-A', '--', '.'); git('commit', '-q', '-m', msg); };
  const entry = (rel, why) => `${rel}  closure=${digest(rel)}  # ${why}`;
  const reviewed = (...lines) => write({ [RV]: HEADER + lines.map(l => `${l}\n`).join('') });
  const relist = () => { git('add', '-A', '--', '.'); const r = node('scan-node-key-tests.mjs'); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q', '-b', 'main');
  mkdirSync(path.join(dir, 'scripts/ci'), { recursive: true });
  for (const f of ['scan-node-key-tests.mjs', 'repin-node-key-reviewed.mjs']) copyFileSync(path.join(here, f), path.join(dir, 'scripts/ci', f));
  write({
    'pkg/src/keys.mjs': `export const mint = () => crypto.subtle.${GEN.slice(0, -1)}();\n`,
    'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b;\n`,
    [LIST]: '',
  });
  return { dir, git, gitTry, write, node, digest, read, commit, entry, reviewed, relist, rm: () => rmSync(dir, { recursive: true, force: true }) };
}
const t = n => `pkg/test/${n}.test.mjs`;
const body = n => `import { add } from '../src/lib.mjs';\n// ${n}\nexport const v = add(1, 2);\n`;
const lines = text => text.split('\n').filter(l => l && !l.startsWith('#'));
const entryOf = (text, rel) => lines(text).find(l => l.startsWith(`${rel} `));
const NOTE = /^\[\d{4}-\d{2}-\d{2} re-pin on merge of origin\/main [0-9a-f]{9}; merged-tree closure\] /;
const reasonOf = l => l.slice(l.indexOf('  # ') + 4);

function mergeConflicted(r) {
  const m = r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main');
  assert.notEqual(m.status, 0, 'the fixture merge must conflict');
  const unmerged = r.git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
  assert.ok(unmerged.includes(RV), `node-key-reviewed.txt conflicts (unmerged: ${unmerged.join(', ')})`);
  assert.match(r.read(RV), /^<<<<<<< /m);
  return unmerged;
}
function finish(r, res) {
  assert.ok(!/^(<<<<<<<|=======|>>>>>>>)/m.test(r.read(RV)), 'no conflict markers left');
  assert.ok(!/^(<<<<<<<|=======|>>>>>>>)/m.test(r.read(LIST)), 'no conflict markers left in the list');
  assert.equal(r.node('scan-node-key-tests.mjs', ['--check']).status, 0, 'scan --check is 0 on the merged tree');
  return res;
}

test('#354 shape: the PR added one entry, main re-pinned its own; the merge conflicts → main + the new line, re-pinned', () => {
  const r = repo();
  try {
    r.write({ [t('a')]: body('a') });
    r.reviewed(r.entry(t('a'), 'base review of a'));
    r.relist(); r.commit('base');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('new16')]: body('new16') });
    r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('new16'), '[PR test-gaps-16 call-path review] new16 adds only'));
    r.relist(); r.commit('pr: new test, reviewed');
    r.git('checkout', '-q', 'main');
    r.write({ 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b; // main moved\n` });
    r.reviewed(r.entry(t('a'), '[main re-pin: lib comment] base review of a'));
    r.relist(); r.commit('main: lib change, re-pin a');
    const mainSha = r.git('rev-parse', 'main').trim();
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    const text = r.read(RV);
    assert.equal(entryOf(text, t('a')), `${t('a')}  closure=${r.digest(t('a'))}  # [main re-pin: lib comment] base review of a`, "main's line untouched (already fresh)");
    const n = entryOf(text, t('new16'));
    assert.ok(n.includes(`closure=${r.digest(t('new16'))}`), 'the new entry has the merged-tree closure');
    assert.match(reasonOf(n), NOTE);
    assert.ok(reasonOf(n).includes(mainSha.slice(0, 9)) && reasonOf(n).endsWith('[PR test-gaps-16 call-path review] new16 adds only'));
    assert.ok(text.startsWith(HEADER), "main's header kept");
    assert.match(res.stdout, /totals: added 1, re-pinned 1, dropped 0, refused 0/);
    // idempotent: after the merge commit the tool finds the refs itself (HEAD^1 / HEAD^2) and changes nothing
    r.git('add', '--', RV, LIST); r.git('commit', '-q', '--no-edit');
    const again = r.node('repin-node-key-reviewed.mjs');
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.equal(r.read(RV), text);
  } finally { r.rm(); }
});

test('#361 shape: two entries — one the PR added, one both sides changed — keep both notes, re-pinned', () => {
  const r = repo();
  try {
    r.write({ 'pkg/test/helper.mjs': 'export const h = 1;\n', [t('demo9')]: `import { h } from './helper.mjs';\n${body('demo9')}` });
    r.reviewed(r.entry(t('demo9'), 'base review of demo9'));
    r.relist(); r.commit('base');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ 'pkg/test/helper.mjs': 'export const h = 2; // PR\n', [t('guide17')]: body('guide17') });
    r.reviewed(r.entry(t('demo9'), 'base review of demo9 ; [PR re-pin: helper.mjs constant]'), r.entry(t('guide17'), '[PR review] guide17'));
    r.relist(); r.commit('pr');
    r.git('checkout', '-q', 'main');
    r.write({ 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => b + a;\n` });
    r.reviewed(r.entry(t('demo9'), '[main re-pin: lib order] base review of demo9'));
    r.relist(); r.commit('main');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    const text = r.read(RV);
    const d = entryOf(text, t('demo9'));
    assert.ok(d.includes(`closure=${r.digest(t('demo9'))}`));
    assert.match(reasonOf(d), NOTE);
    assert.ok(reasonOf(d).endsWith('[main re-pin: lib order] base review of demo9 ; [PR re-pin: helper.mjs constant]'), reasonOf(d));
    assert.ok(entryOf(text, t('guide17')).includes(`closure=${r.digest(t('guide17'))}`));
    assert.match(res.stdout, /both changed[^\n]*\(1\):\n  pkg\/test\/demo9\.test\.mjs/);
    assert.match(res.stdout, /totals: added 1, re-pinned 2, dropped 0, refused 0/);
  } finally { r.rm(); }
});

test('#385 shape: 9 entries re-pinned, a test reverted on main stays out, an entry for a deleted test is dropped, list conflict repaired', () => {
  const r = repo();
  try {
    const ns = ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9'];
    r.write(Object.fromEntries([...ns, 'rel381', 'gone'].map(n => [t(n), body(n)])));
    r.reviewed(r.entry(t('t1'), 'base review of t1'), r.entry(t('rel381'), 'review from #381'));
    r.relist(); r.commit('base (t2..t9 and gone unreviewed: listed through src)');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('t1')]: `${body('t1')}// PR edit\n`, [t('pr-only')]: body('pr-only') });
    r.reviewed(
      r.entry(t('t1'), '[PR re-pin: t1 comment] base review of t1'),
      r.entry(t('rel381'), '[PR re-pin on its earlier merge] review from #381'),
      ...ns.slice(1).map(n => r.entry(t(n), `[PR test-gaps-20 review] ${n}`)),
      r.entry(t('gone'), '[PR review] gone'),
    );
    r.relist(); r.commit('pr: 8 new reviews, t1 re-pinned, one more unreviewed test listed');
    r.git('checkout', '-q', 'main');
    r.write({ [t('rel381')]: null, [t('gone')]: null, [t('main-only')]: body('main-only'), 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b + 0;\n` });
    r.reviewed(r.entry(t('t1'), 'base review of t1'));
    r.relist(); r.commit('main: revert #381 (rel381 + its review gone), delete gone, lib change');
    r.git('checkout', '-q', 'pr');
    const unmerged = mergeConflicted(r);
    assert.ok(unmerged.includes(LIST), 'the generated list conflicts too');
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    const text = r.read(RV);
    for (const n of ns) {
      const l = entryOf(text, t(n));
      assert.ok(l && l.includes(`closure=${r.digest(t(n))}`), n);
      assert.match(reasonOf(l), NOTE);
    }
    assert.ok(reasonOf(entryOf(text, t('t1'))).endsWith('[PR re-pin: t1 comment] base review of t1'), 'only the PR changed t1: its line');
    assert.equal(entryOf(text, t('rel381')), undefined, 'main removed the reverted test and its review');
    assert.equal(entryOf(text, t('gone')), undefined, 'the test file is gone: dropped');
    assert.match(res.stdout, /dropped \(test file gone\) \(1\):\n  pkg\/test\/gone\.test\.mjs/);
    assert.match(res.stdout, /totals: added 9, re-pinned 9, dropped 1, refused 0/);
    const list = lines(r.read(LIST));
    assert.ok(list.includes(t('pr-only')) && list.includes(t('main-only')) && !list.includes(t('t2')), 'the list is the scanner\'s, for the merged tree');
  } finally { r.rm(); }
});

test('a new test nobody reviewed is refused: never given a closure, left out and listed, exit 2', () => {
  const r = repo();
  try {
    r.write({ [t('a')]: body('a') });
    r.reviewed(r.entry(t('a'), 'base review of a'));
    r.relist(); r.commit('base');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('fresh')]: body('fresh') });
    r.reviewed(r.entry(t('a'), 'base review of a'), `${t('fresh')}  # TODO call-path review`);
    r.commit('pr: new test with a placeholder line');
    r.git('checkout', '-q', 'main');
    r.write({ 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b; // main\n`, [t('typed')]: body('typed') });
    r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'));
    r.relist(); r.commit('main');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    // someone resolving the conflict by hand also typed a review line for a test neither side reviewed
    r.write({ [RV]: `${r.read(RV)}${t('typed')}  closure=${'0'.repeat(64)}  # looks fine\n` });
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 2, res.stdout + res.stderr);
    finish(r, res);
    assert.match(res.stdout, /REFUSED[^\n]*\(2\):\n  pkg\/test\/fresh\.test\.mjs  \(no valid closure= on the PR side: never reviewed\)\n  pkg\/test\/typed\.test\.mjs  \(only in the working-tree file/);
    const text = r.read(RV);
    assert.equal(entryOf(text, t('fresh')), undefined);
    assert.equal(entryOf(text, t('typed')), undefined);
    const list = lines(r.read(LIST));
    assert.ok(list.includes(t('fresh')) && list.includes(t('typed')), 'both stay conservative exclusions in the list');
  } finally { r.rm(); }
});

test('outside a merge, without --main/--pr, it refuses to guess (exit 64)', () => {
  const r = repo();
  try {
    r.reviewed(); r.relist(); r.commit('base');
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 64);
    assert.match(res.stderr, /give --main <ref> and --pr <ref>/);
  } finally { r.rm(); }
});
