// repin-node-key-reviewed.mjs on real `git merge` conflicts in temporary repositories (copies of the scanner and the
// tool, fixture packages written as text). Nothing here generates, derives or signs: the one key-API name in the fixture
// src is assembled from parts and only ever read by the scan, never imported or run.
//   node --import ./scripts/ci/no-keys-guard.mjs --test scripts/ci/repin-node-key-reviewed.test.mjs
// Cases: the merges re-pinned by hand on 2026-11-29/30 (#354 one new line, #361 one entry changed on both sides, #385 9
// entries + a test reverted on main), refusals (a new test nobody reviewed, fake closures F1, leading-space lines C10),
// the count gate (F2, A1), the PR-side rules (R1–R4) and the HAND-MERGED list (Q-VR3-1 / verify-repin3 C8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync, unlinkSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

test('fix-tool-guards: an unknown option (--dry-run, a typo, a bare word) or a missing/duplicate value exits 64 and writes nothing', () => {
  const r = repo();
  try {
    r.write({ [t('a')]: body('a') });
    r.reviewed(r.entry(t('a'), 'base review of a'));
    r.relist(); r.commit('base');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('new')]: body('new') });
    r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('new'), 'PR review of new'));
    r.relist(); r.commit('pr');
    r.git('checkout', '-q', 'main');
    r.write({ [t('a')]: body('a') + '// main edit\n' });
    r.reviewed(r.entry(t('a'), 'main re-pin of a'));
    r.relist(); r.commit('main');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const before = { rv: r.read(RV), list: r.read(LIST) };
    for (const args of [['--dry-run'], ['--dryrun'], ['--check'], ['main'], ['--main', 'main', '--pr', 'pr', '--dry-run'], ['--dry-run', '--main', 'main'],
      ['--main'], ['--main', '--pr', 'pr'], ['--main', 'main', '--main', 'main'], ['--help']]) {
      const res = r.node('repin-node-key-reviewed.mjs', args);
      assert.equal(res.status, 64, `${args.join(' ')}: ${res.stdout}${res.stderr}`);
      assert.match(res.stderr, /nothing written/, args.join(' '));
      assert.equal(r.read(RV), before.rv, `${args.join(' ')}: node-key-reviewed.txt untouched (conflict markers still there)`);
      assert.equal(r.read(LIST), before.list, `${args.join(' ')}: node-key-tests.txt untouched`);
    }
    assert.match(r.read(RV), /^<<<<<<< /m);
    // the known options still work: explicit --main/--pr/--base on the same unfinished merge
    const base = r.git('merge-base', 'main', 'pr').trim();
    const ok = r.node('repin-node-key-reviewed.mjs', ['--main', 'main', '--pr', 'pr', '--base', base]);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    finish(r, ok);
    assert.ok(entryOf(r.read(RV), t('new')), 'the PR line merged in');
  } finally { r.rm(); }
});

test('test-gaps-45: an option whose value is another option, a --opt=value form, or any refusal prints the usage; nothing written', () => {
  const r = repo();
  try {
    r.write({ [t('a')]: body('a') });
    r.reviewed(r.entry(t('a'), 'base review of a'));
    r.relist(); r.commit('base');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('new')]: body('new') });
    r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('new'), 'PR review of new'));
    r.relist(); r.commit('pr');
    r.git('checkout', '-q', 'main');
    r.write({ [t('a')]: body('a') + '// main edit\n' });
    r.reviewed(r.entry(t('a'), 'main re-pin of a'));
    r.relist(); r.commit('main');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const before = { rv: r.read(RV), list: r.read(LIST) };
    for (const [args, why] of [
      [['--main', 'main', '--pr', '--base'], /--pr needs a <ref> value/],
      [['--main', 'main', '--pr', '-x'], /--pr needs a <ref> value/],
      [['--pr=pr', 'main'], /unknown argument "--pr=pr"/],
      [['--main=main', 'pr'], /unknown argument "--main=main"/],
    ]) {
      const res = r.node('repin-node-key-reviewed.mjs', args);
      assert.equal(res.status, 64, `${args.join(' ')}: ${res.stdout}${res.stderr}`);
      assert.match(res.stderr, why, args.join(' '));
      assert.match(res.stderr, /: nothing written\nusage: node scripts\/ci\/repin-node-key-reviewed\.mjs \[--main <ref>\] \[--pr <ref>\] \[--base <ref>\]/, `${args.join(' ')}: usage follows`);
      assert.equal(r.read(RV), before.rv, `${args.join(' ')}: node-key-reviewed.txt untouched`);
      assert.equal(r.read(LIST), before.list, `${args.join(' ')}: node-key-tests.txt untouched`);
    }
  } finally { r.rm(); }
});

// ---- verify-repin (2026-11-30) F1 / F2 / F3 ----
const SIGN = '.si' + 'gn(', SPAWN = 'node:child' + '_process';
/** base: a and b reviewed; PR branch `pr` created; returns to main. */
function baseWithPr(r, prChange, relist = true) {
  r.write({ [t('a')]: body('a'), [t('b')]: body('b') });
  r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'));
  r.relist(); r.commit('base');
  r.git('checkout', '-q', '-b', 'pr');
  prChange();
  if (relist) r.relist();
  r.commit('pr');
  r.git('checkout', '-q', 'main');
}

test('F1: a fake closure committed on the PR side (placeholder 000…0) is refused, never re-pinned into a review (exit 2)', () => {
  const r = repo();
  try {
    baseWithPr(r, () => {
      r.write({ [t('fresh')]: body('fresh') });
      r.relist(); // the list as the scanner wants it before the placeholder (with it, the PR's own --check fails: exit 5)
      r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'), `${t('fresh')}  closure=${'0'.repeat(64)}  # TODO review`);
    }, false);
    r.write({ 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b; // main\n` });
    r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'), r.entry(t('b'), '[main re-pin] base review of b'));
    r.relist(); r.commit('main');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 2, res.stdout + res.stderr);
    finish(r, res);
    assert.match(res.stdout, /REFUSED[^\n]*\(1\):\n  pkg\/test\/fresh\.test\.mjs  \(closure= does not match the PR's own tree [0-9a-f]{9}: never a valid review there\)/);
    assert.equal(entryOf(r.read(RV), t('fresh')), undefined, 'the placeholder never becomes a review line');
    assert.ok(lines(r.read(LIST)).includes(t('fresh')), 'it stays a conservative exclusion');
  } finally { r.rm(); }
});

test('F1: an entry main committed with a closure that does not match main\'s own tree is refused too', () => {
  const r = repo();
  try {
    baseWithPr(r, () => r.write({ [t('p')]: body('p') }));
    r.write({ [t('m')]: body('m') });
    r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'), `${t('m')}  closure=${'f'.repeat(64)}  # looks fine`);
    r.commit('main: a bad entry (CI would have failed)');
    r.git('checkout', '-q', 'pr');
    r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main'); // conflicts or not: the tool decides
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stdout, /pkg\/test\/m\.test\.mjs  \(closure= does not match main's own tree [0-9a-f]{9}/);
    assert.equal(entryOf(r.read(RV), t('m')), undefined);
  } finally { r.rm(); }
});

test('F2: a key-API file main itself reviewed into the closure is not a gain: the PR-edited test is re-pinned (exit 0)', () => {
  const r = repo();
  try {
    baseWithPr(r, () => {
      r.write({ [t('a')]: `${body('a')}// PR edit\n` });
      r.reviewed(r.entry(t('a'), '[PR re-pin: comment] base review of a'), r.entry(t('b'), 'base review of b'));
    });
    r.write({
      'pkg/src/signer.mjs': `export const s = k => k${SIGN}new Uint8Array(1));\n`,
      'pkg/src/lib.mjs': `import './keys.mjs';\nimport { s } from './signer.mjs';\nexport const add = (a, b) => a + b;\nexport const sig = s;\n`,
    });
    r.reviewed(r.entry(t('a'), '[main review: signer never called] base review of a'), r.entry(t('b'), '[main review: signer never called] base review of b'));
    r.relist(); r.commit('main: signer.mjs, a and b reviewed again');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    // every merged closure file is the version one of the two reviews read (a.test.mjs the PR's, lib/signer main's): no list
    assert.match(res.stdout, /re-pinned[^\n]*\(1\):\n  pkg\/test\/a\.test\.mjs\n/);
    assert.match(res.stdout, /needs review 0/);
  } finally { r.rm(); }
});

test('F2: a PR-reviewed test whose closure gains a key-API file / name or a child process through main → NEEDS REVIEW (exit 2)', () => {
  for (const [what, files, re] of [
    ['new key-API file', { 'pkg/src/signer.mjs': `export const s = k => k${SIGN}new Uint8Array(1));\n`, 'pkg/src/lib.mjs': `import './keys.mjs';\nimport { s } from './signer.mjs';\nexport const add = (a, b) => s(a) && a + b;\n` },
      /key-API names gained in pkg\/src\/signer\.mjs \(0→1\)/],
    ['new key-API name in an existing file', { 'pkg/src/keys.mjs': `export const mint = () => crypto.subtle.${GEN.slice(0, -1)}();\nexport const s = k => k${SIGN}new Uint8Array(1));\n` },
      /key-API names gained in pkg\/src\/keys\.mjs \(1→2\)/],
    ['child process', { 'pkg/src/lib.mjs': `import './keys.mjs';\nimport { execFileSync } from '${SPAWN}';\nexport const add = (a, b) => a + b;\nexport const run = () => execFileSync('true');\n` },
      /child process \/ worker \/ computed import gained in pkg\/src\/lib\.mjs \(0→1\)/],
  ]) {
    const r = repo();
    try {
      baseWithPr(r, () => {
        r.write({ [t('p')]: body('p') });
        r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'), r.entry(t('p'), '[PR review] p adds only'));
      });
      r.write(files);
      r.commit(`main: ${what} (a and b now listed through src/ on main: their entries are removed there)`);
      r.reviewed(); r.relist(); r.commit('main: list');
      r.git('checkout', '-q', 'pr');
      const pinned = entryOf(r.read(RV), t('p'));
      r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main');
      const res = r.node('repin-node-key-reviewed.mjs');
      assert.equal(res.status, 2, `${what}: ${res.stdout}${res.stderr}`);
      assert.match(res.stdout, /NEEDS REVIEW \(not re-pinned\) \(1\):\n  pkg\/test\/p\.test\.mjs  \(closure on the merged tree: /, what);
      assert.match(res.stdout, re, what);
      assert.equal(entryOf(r.read(RV), t('p')), pinned, `${what}: the stale line is left as it was for a person to review`);
    } finally { r.rm(); }
  }
});

test('A1 (not visible statically): main makes lib call an existing key file → re-pinned, the changed closure file is listed', () => {
  const r = repo();
  try {
    baseWithPr(r, () => {
      r.write({ [t('p')]: body('p') });
      r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'), r.entry(t('p'), '[PR review] p adds only'));
    });
    r.write({ 'pkg/src/lib.mjs': `import { mint } from './keys.mjs';\nexport const add = (a, b) => (mint(), a + b);\n` });
    r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'), r.entry(t('b'), '[main re-pin] base review of b'));
    r.relist(); r.commit('main');
    r.git('checkout', '-q', 'pr');
    r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main');
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /re-pinned[^\n]*\(1\):\n  pkg\/test\/p\.test\.mjs  \(closure files changed since its review: pkg\/src\/lib\.mjs\)/);
  } finally { r.rm(); }
});

test('targets= survives a re-pin and is part of the digest; a PR-removed entry is removed', () => {
  const r = repo();
  try {
    r.write({ [t('a')]: body('a'), [t('b')]: body('b'), 'pkg/test/child.mjs': `import { add } from '../src/lib.mjs';\nadd(1, 1);\n` });
    const withT = (why) => `${t('a')}  closure=${r.digest(t('a'), 'pkg/test/child.mjs')}  targets=pkg/test/child.mjs  # ${why}`;
    r.reviewed(withT('base review of a (spawns child.mjs)'), r.entry(t('b'), 'base review of b'));
    r.relist(); r.commit('base');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('p')]: body('p') });
    r.reviewed(withT('base review of a (spawns child.mjs)'), r.entry(t('p'), '[PR review] p')); // the PR removes b's review
    r.relist(); r.commit('pr: p reviewed, b removed');
    r.git('checkout', '-q', 'main');
    r.write({ 'pkg/test/child.mjs': `import { add } from '../src/lib.mjs';\nadd(2, 2); // main\n` });
    r.reviewed(withT('[main re-pin: child] base review of a (spawns child.mjs)'), r.entry(t('b'), 'base review of b'));
    r.relist(); r.commit('main: child.mjs changed');
    r.git('checkout', '-q', 'pr');
    r.write({ 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b; // PR\n` });
    r.reviewed(withT('[PR re-pin: lib] base review of a (spawns child.mjs)'), r.entry(t('p'), '[PR review] p'));
    r.relist(); r.commit('pr: lib changed');
    mergeConflicted(r);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    const a = entryOf(r.read(RV), t('a'));
    assert.match(a, /^pkg\/test\/a\.test\.mjs  closure=[0-9a-f]{64}  targets=pkg\/test\/child\.mjs  # /);
    assert.ok(a.includes(`closure=${r.digest(t('a'), 'pkg/test/child.mjs')}`), 'digest over the test and its target');
    assert.notEqual(r.digest(t('a'), 'pkg/test/child.mjs'), r.digest(t('a')));
    assert.equal(entryOf(r.read(RV), t('b')), undefined, 'the PR removed b (main did not touch it): removed');
    assert.match(res.stdout, /removed \(the PR removed them\) \(1\):\n  pkg\/test\/b\.test\.mjs/);
    assert.ok(lines(r.read(LIST)).includes(t('b')), 'b is listed again (conservative)');
  } finally { r.rm(); }
});

test('a failing final --check is propagated (exit 5), not hidden behind exit 0', () => {
  const r = repo();
  try {
    baseWithPr(r, () => {
      r.write({ [t('p')]: body('p') });
      r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'), r.entry(t('p'), '[PR review] p'));
    });
    // main drops the key file from lib's imports and its own reviews (nothing to review any more on main)
    r.write({ 'pkg/src/lib.mjs': 'export const add = (a, b) => a + b;\n' });
    r.reviewed(); r.relist(); r.commit('main: lib no longer imports keys.mjs');
    r.git('checkout', '-q', 'pr');
    r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main');
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 5, res.stdout + res.stderr);
    assert.match(res.stderr, /--check exited 5:[\s\S]*reviewed but its closure names no key API and follows every import \(remove it\): pkg\/test\/p\.test\.mjs/);
  } finally { r.rm(); }
});

// ---- verify-repin2 (2026-12-01) R1–R4: a test body (or closure file) the PR changed never inherits main's review ----
const LIB_MAIN = { 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b; // main\n` };
const MINTS = "import { mint } from '../src/keys.mjs';\nmint();\n"; // calls the key file already in a's closure: no new key-API name
/** main re-pins a and b after a lib change, then the PR branch merges main; returns the tool's result. */
function mainRepinsThenMerge(r) {
  r.write(LIB_MAIN); r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'), r.entry(t('b'), '[main re-pin] base review of b'));
  r.relist(); r.commit('main: lib change, a and b re-pinned');
  r.git('checkout', '-q', 'pr');
  r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main');
  return r.node('repin-node-key-reviewed.mjs');
}
const NR = (rel, re) => new RegExp(`NEEDS REVIEW \\(not re-pinned\\) \\(1\\):\\n  ${rel.replace(/[.]/g, '\\.')}  \\(${re}`);

test('R3: the PR rewrites a reviewed test and removes its line; main re-pinned it → NEEDS REVIEW, main\'s line not put back (exit 2)', () => {
  const r = repo();
  try {
    baseWithPr(r, () => { r.write({ [t('a')]: MINTS }); r.reviewed(r.entry(t('b'), 'base review of b')); });
    const res = mainRepinsThenMerge(r);
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stdout, NR(t('a'), 'the PR removed its review line while main changed it'));
    assert.equal(entryOf(r.read(RV), t('a')), undefined, "main's review of the old body is not resurrected");
    assert.ok(lines(r.read(LIST)).includes(t('a')), 'a stays a conservative exclusion (key-tests job)');
    assert.ok(entryOf(r.read(RV), t('b')).includes(`closure=${r.digest(t('b'))}`), 'b (PR untouched) is still re-pinned normally');
  } finally { r.rm(); }
});

test('R3 (test deleted): the PR deletes the test and its line, main re-pinned it → simply dropped (exit 0)', () => {
  const r = repo();
  try {
    baseWithPr(r, () => { r.write({ [t('a')]: null }); r.reviewed(r.entry(t('b'), 'base review of b')); });
    const res = mainRepinsThenMerge(r);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    assert.match(res.stdout, /dropped \(test file gone\) \(1\):\n  pkg\/test\/a\.test\.mjs/);
  } finally { r.rm(); }
});

test('R4: the PR rewrites a reviewed test but leaves its (now stale) base line; main re-pinned it → NEEDS REVIEW (exit 2)', () => {
  const r = repo();
  try {
    baseWithPr(r, () => r.write({ [t('a')]: MINTS }), false); // reviewed.txt and list untouched: the PR's own CI is red
    const res = mainRepinsThenMerge(r);
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stdout, NR(t('a'), 'closure on the merged tree: the PR changed pkg/test/a\\.test\\.mjs, which its own version of this test reads, but has no valid entry for it'));
    assert.ok(!entryOf(r.read(RV), t('a')).includes(`closure=${r.digest(t('a'))}`), 'a is not pinned to the rewritten body');
    assert.notEqual(r.node('scan-node-key-tests.mjs', ['--check']).status, 0, 'the merged tree fails --check until a person reviews a');
  } finally { r.rm(); }
});

test('R4 sibling: the PR edits a src file its own version of a reads without re-pinning a → NEEDS REVIEW; a PR change only main\'s new import reaches → re-pinned, listed', () => {
  const UTIL0 = 'export const u = 1;\n', UTIL_PR = "import { mint } from './keys.mjs';\nexport const u = mint();\n";
  const A_UTIL = `import '../src/util.mjs';\n${body('a')}`;
  for (const [name, aImportsUtilInBase] of [
    ['the PR edits util.mjs (already in a\'s closure) and does not re-pin a (its own CI red)', true],
    // foreign to both reviews (as A1 the other way round; on real merges: main's new test reading src the PR changed)
    ['main makes a import util.mjs, which only the PR changed (the PR\'s valid review of a never read util.mjs)', false],
  ]) {
    const r = repo();
    try {
      r.write({ 'pkg/src/util.mjs': UTIL0, [t('a')]: aImportsUtilInBase ? A_UTIL : body('a'), [t('b')]: body('b') });
      r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'));
      r.relist(); r.commit('base');
      r.git('checkout', '-q', '-b', 'pr');
      r.write({ 'pkg/src/util.mjs': UTIL_PR }); r.commit('pr: util.mjs mints (a not re-pinned)');
      r.git('checkout', '-q', 'main');
      r.write({ ...LIB_MAIN, [t('a')]: A_UTIL });
      r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'), r.entry(t('b'), '[main re-pin] base review of b'));
      r.relist(); r.commit('main: lib change (and a imports util.mjs), a and b re-pinned');
      r.git('checkout', '-q', 'pr');
      r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main');
      const res = r.node('repin-node-key-reviewed.mjs');
      if (aImportsUtilInBase) {
        assert.equal(res.status, 2, `${name}: ${res.stdout}${res.stderr}`);
        assert.match(res.stdout, NR(t('a'), 'closure on the merged tree: the PR changed pkg/src/util\\.mjs, which its own version of this test reads, but has no valid entry for it'), name);
      } else {
        assert.equal(res.status, 0, `${name}: ${res.stdout}${res.stderr}`);
        assert.match(res.stdout, /re-pinned[^\n]*\(1\):\n  pkg\/test\/a\.test\.mjs  \(closure files changed since its review: pkg\/src\/util\.mjs\)/, name);
      }
    } finally { r.rm(); }
  }
});

test('R1/R2: the PR deletes and re-adds a reviewed test (fake line / no line); main re-pinned it → refused / NEEDS REVIEW', () => {
  for (const fake of [true, false]) {
    const r = repo();
    try {
      baseWithPr(r, () => {
        r.write({ [t('a')]: null }); r.reviewed(r.entry(t('b'), 'base review of b')); r.relist(); r.commit('pr: delete a');
        r.write({ [t('a')]: MINTS });
        r.reviewed(...(fake ? [`${t('a')}  closure=${'0'.repeat(64)}  # re-added`] : []), r.entry(t('b'), 'base review of b'));
        if (!fake) r.relist();
      }, false);
      const res = mainRepinsThenMerge(r);
      assert.equal(res.status, 2, res.stdout + res.stderr);
      if (fake) assert.match(res.stdout, /REFUSED[^\n]*\(1\):\n  pkg\/test\/a\.test\.mjs  \(closure= does not match the PR's own tree/);
      else assert.match(res.stdout, NR(t('a'), 'the PR removed its review line while main changed it'));
      assert.equal(entryOf(r.read(RV), t('a')), undefined, "no review of the re-added body, neither main's nor the fake one");
    } finally { r.rm(); }
  }
});

test('normal case kept mechanical: the PR re-pinned its own edit of a, main changed lib and re-pinned a → re-pinned (exit 0)', () => {
  const r = repo();
  try {
    baseWithPr(r, () => {
      r.write({ [t('a')]: `${body('a')}// PR edit\n` });
      r.reviewed(r.entry(t('a'), 'a reviewed again by the PR (no key path)'), r.entry(t('b'), 'base review of b'));
    });
    const res = mainRepinsThenMerge(r);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    assert.ok(entryOf(r.read(RV), t('a')).includes(`closure=${r.digest(t('a'))}`));
  } finally { r.rm(); }
});

// ---- finish-393 (2026-12-02): r0ze's Q-VR3-1 answer (recommended) — bytes neither side committed are re-pinned on the
// count gate but listed apart as HAND-MERGED (verify-repin3 C8), and a leading-space line is refused (C10) ----
test('Q-VR3-1 C8: a conflict on a test body resolved by hand into a call of the already-imported key file → re-pinned (exit 0) but listed HAND-MERGED', () => {
  const r = repo();
  try {
    baseWithPr(r, () => {
      r.write({ [t('a')]: `${body('a')}// PR edit\n` });
      r.reviewed(r.entry(t('a'), 'a reviewed again by the PR (no key path)'), r.entry(t('b'), 'base review of b'));
    });
    r.write({ ...LIB_MAIN, [t('a')]: `${body('a')}// main edit\n` });
    r.reviewed(r.entry(t('a'), '[main re-pin] a reviewed again by main'), r.entry(t('b'), '[main re-pin] base review of b'));
    r.relist(); r.commit('main: lib change, a edited, a and b re-pinned');
    r.git('checkout', '-q', 'pr');
    const unmerged = mergeConflicted(r);
    assert.ok(unmerged.includes(t('a')), 'a conflicts too');
    r.write({ [t('a')]: `import { mint } from '../src/keys.mjs';\n${body('a')}// PR edit + main edit\nmint();\n` }); // the merger's bytes
    r.git('add', '--', t('a'));
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr); // r0ze chose the recommended (a): list, not NEEDS REVIEW
    finish(r, res);
    assert.match(res.stdout, /HAND-MERGED closure files [^\n]*\(1\):\n  pkg\/test\/a\.test\.mjs  \(re-pinned through it: 1 — pkg\/test\/a\.test\.mjs\)/);
    assert.match(res.stdout, /  pkg\/test\/a\.test\.mjs  \(closure files changed since its review: [^\n]*pkg\/test\/a\.test\.mjs \(hand-merged\)/);
    assert.match(res.stdout, /hand-merged files 1$/m);
    assert.ok(!/HAND-MERGED[^\n]*\n(  [^\n]*\n)*  pkg\/src\/lib\.mjs/.test(res.stdout), "lib.mjs is main's bytes (one side's change): not hand-merged");
  } finally { r.rm(); }
});

test('Q-VR3-1 C8: an auto-merged union of both sides\' hunks in a src file is HAND-MERGED for every re-pinned test that reads it; one side\'s change is not', () => {
  const lib = (l2, l5) => `import './keys.mjs';\n${l2}\nexport const one = 1;\nexport const two = 2;\n${l5}\n`;
  const r = repo();
  try {
    r.write({ 'pkg/src/lib.mjs': lib('export const add = (a, b) => a + b;', 'export const end = 0;') });
    r.commit('lib with room for two disjoint hunks');
    baseWithPr(r, () => {
      r.write({ 'pkg/src/lib.mjs': lib('export const add = (a, b) => a + b; // PR', 'export const end = 0;') });
      r.reviewed(r.entry(t('a'), '[PR re-pin] base review of a'), r.entry(t('b'), '[PR re-pin] base review of b'));
    });
    r.write({ 'pkg/src/lib.mjs': lib('export const add = (a, b) => a + b;', 'export const end = 0; // main') });
    r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'), r.entry(t('b'), '[main re-pin] base review of b'));
    r.relist(); r.commit('main: other hunk of lib, a and b re-pinned');
    r.git('checkout', '-q', 'pr');
    const unmerged = mergeConflicted(r);
    assert.ok(!unmerged.includes('pkg/src/lib.mjs'), 'lib.mjs auto-merges');
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    assert.match(res.stdout, /HAND-MERGED closure files [^\n]*\(1\):\n  pkg\/src\/lib\.mjs  \(re-pinned through it: 2 — pkg\/test\/a\.test\.mjs, pkg\/test\/b\.test\.mjs\)/);
  } finally { r.rm(); }
  // control: only main changed lib (the normal case) → re-pinned, nothing hand-merged
  const c = repo();
  try {
    baseWithPr(c, () => {
      c.write({ [t('a')]: `${body('a')}// PR edit\n` });
      c.reviewed(c.entry(t('a'), 'a reviewed again by the PR (no key path)'), c.entry(t('b'), 'base review of b'));
    });
    const res = mainRepinsThenMerge(c);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(!res.stdout.includes('HAND-MERGED'), res.stdout);
    assert.match(res.stdout, /re-pinned [^\n]*\(1\):\n  pkg\/test\/a\.test\.mjs\n/, 'each closure file matches a reviewed side: nothing listed');
    assert.match(res.stdout, /hand-merged files 0$/m);
  } finally { c.rm(); }
});

test('C10: a PR line with leading whitespace is refused and listed (not written as path \'\')', () => {
  const r = repo();
  try {
    baseWithPr(r, () => {
      r.write({ [t('n')]: body('n') });
      r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('b'), 'base review of b'), `  ${r.entry(t('n'), 'indented')}`);
    }, false); // the PR's own scanner already rejects the line (malformed): its CI is red
    const res = mainRepinsThenMerge(r);
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stdout, /REFUSED[^\n]*\(1\):\n  pkg\/test\/n\.test\.mjs  \(no valid closure= on the PR side: never reviewed\)/);
    assert.ok(!r.read(RV).split('\n').some(l => /^\s+\S/.test(l)), 'the indented line is not written');
  } finally { r.rm(); }
});

// merge-queue-33 §#468: node-key-reviewed.txt passed 1 MiB on main (#465/#466). `git show main:…` with Node's default
// 1 MiB maxBuffer died with ENOBUFS, the error was swallowed into '' and main's side was read as EMPTY (exit 2, file
// rewritten to 1 line). Both sides here carry > 1 MiB of review text (long accumulated reasons, as on main).
const PAD = n => `${'[earlier re-pin note; merged-tree closure] '.repeat(Math.ceil(n / 43)).slice(0, n)}`;
test('#468 shape: a reviewed file over 1 MiB on both sides merges like a small one (no ENOBUFS → empty main side)', () => {
  const r = repo();
  try {
    const ns = ['a', 'b', 'c', 'd'];
    r.write(Object.fromEntries(ns.map(n => [t(n), body(n)])));
    const big = n => `${PAD(300_000)} base review of ${n}`;
    r.reviewed(...ns.map(n => r.entry(t(n), big(n))));
    r.relist(); r.commit('base');
    assert.ok(r.read(RV).length > 1 << 20, 'the fixture file is over 1 MiB');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('new')]: body('new') });
    r.reviewed(...ns.map(n => r.entry(t(n), big(n))), r.entry(t('new'), '[PR review] new adds only'));
    r.relist(); r.commit('pr: one new reviewed test');
    r.git('checkout', '-q', 'main');
    r.write({ ...LIB_MAIN });
    r.reviewed(...ns.map(n => r.entry(t(n), `[main re-pin] ${big(n)}`)));
    r.relist(); r.commit('main: lib change, all re-pinned');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout.slice(0, 4000) + res.stderr.slice(0, 4000));
    finish(r, res);
    const text = r.read(RV);
    assert.ok(text.length > 1 << 20, 'still over 1 MiB after the merge');
    assert.ok(text.startsWith(HEADER));
    for (const n of ns) assert.ok(entryOf(text, t(n))?.endsWith(`[main re-pin] ${big(n)}`), `main's line for ${n} kept`);
    assert.ok(entryOf(text, t('new'))?.endsWith('[PR review] new adds only'));
    assert.equal(lines(text).length, ns.length + 1);
    assert.match(res.stdout, /totals: added 1, re-pinned 1, dropped 0, refused 0, needs review 0/);
  } finally { r.rm(); }
});

test('#468: a git failure (show / archive) exits 1 and writes nothing — never read as an empty side', () => {
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  for (const sub of ['show', 'archive']) {
    const r = repo();
    const bin = mkdtempSync(path.join(os.tmpdir(), 'repin-fakegit-'));
    try {
      baseWithPr(r, () => { r.write({ [t('a')]: `${body('a')}// PR edit\n` }); r.reviewed(r.entry(t('a'), 'a reviewed again by the PR'), r.entry(t('b'), 'base review of b')); });
      r.git('checkout', '-q', 'main');
      r.write({ ...LIB_MAIN });
      r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'), r.entry(t('b'), '[main re-pin] base review of b'));
      r.relist(); r.commit('main');
      r.git('checkout', '-q', 'pr');
      mergeConflicted(r);
      const before = { rv: r.read(RV), list: r.read(LIST) };
      writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nfor a in "$@"; do [ "$a" = ${sub} ] && { echo "fatal: injected ${sub} failure" >&2; exit 128; }; done\nexec ${realGit} "$@"\n`, { mode: 0o755 });
      const res = spawnSync(process.execPath, [path.join(r.dir, 'scripts/ci/repin-node-key-reviewed.mjs')], { cwd: r.dir, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
      assert.equal(res.status, 1, `${sub}: ${res.stdout}${res.stderr}`);
      assert.match(res.stderr, new RegExp(`injected ${sub} failure[\\s\\S]*nothing was written`), sub);
      assert.equal(r.read(RV), before.rv, `${sub}: node-key-reviewed.txt untouched (conflict markers still there)`);
      assert.equal(r.read(LIST), before.list, `${sub}: node-key-tests.txt untouched`);
    } finally { r.rm(); rmSync(bin, { recursive: true, force: true }); }
  }
});

// verify-pr473: the exit-1 paths the two tests above do not reach (each found by a deliberate break that the suite
// missed): a failure AFTER the first write must put both files back; a child that cannot start (spawn error, not a
// non-zero exit); a ref that does not resolve; a side tree whose own scanner fails; the scanner's ls-files killed.
/** base a+b; the PR edits a; main changes lib and re-pins both; the PR branch merges main (conflict). */
function conflictedRepin(r, beforeMerge = () => {}) {
  baseWithPr(r, () => { r.write({ [t('a')]: `${body('a')}// PR edit\n` }); r.reviewed(r.entry(t('a'), 'a reviewed again by the PR'), r.entry(t('b'), 'base review of b')); });
  r.write({ ...LIB_MAIN });
  r.reviewed(r.entry(t('a'), '[main re-pin] base review of a'), r.entry(t('b'), '[main re-pin] base review of b'));
  r.relist(); r.commit('main');
  r.git('checkout', '-q', 'pr');
  beforeMerge();
  mergeConflicted(r);
  return { rv: r.read(RV), list: r.read(LIST) };
}
const runTool = (r, args = [], env = process.env) => spawnSync(process.execPath, [path.join(r.dir, 'scripts/ci/repin-node-key-reviewed.mjs'), ...args], { cwd: r.dir, encoding: 'utf8', env });
const untouched = (r, before, what) => {
  assert.equal(r.read(RV), before.rv, `${what}: node-key-reviewed.txt is as it was (conflict markers still there)`);
  assert.equal(r.read(LIST), before.list, `${what}: node-key-tests.txt is as it was`);
};

test('verify-pr473: --closure-report fails after the first write → exit 1 and BOTH files put back', () => {
  const r = repo();
  try {
    const before = conflictedRepin(r);
    const sc = path.join(r.dir, 'scripts/ci/scan-node-key-tests.mjs');
    // the working tree's scanner (the one report() runs) fails only for --closure-report; the side trees use their own
    writeFileSync(sc, `if (process.argv.includes('--closure-report')) { console.error('injected closure-report failure'); process.exit(7); }\n${readFileSync(sc, 'utf8')}`);
    const res = runTool(r);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /--closure-report failed \(exit 7\)[\s\S]*injected closure-report failure[\s\S]*nothing was written/);
    untouched(r, before, 'closure-report');
  } finally { r.rm(); }
});

test('verify-pr473: git cannot start (not on PATH) → exit 1, nothing written', () => {
  const r = repo();
  const empty = mkdtempSync(path.join(os.tmpdir(), 'repin-nopath-'));
  try {
    const before = conflictedRepin(r);
    const res = runTool(r, [], { ...process.env, PATH: empty });
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /git [^\n]*failed: ENOENT[\s\S]*nothing was written/);
    untouched(r, before, 'no git');
  } finally { r.rm(); rmSync(empty, { recursive: true, force: true }); }
});

test('verify-pr473: --main names a ref that does not resolve → exit 1, nothing written', () => {
  const r = repo();
  try {
    const before = conflictedRepin(r);
    const res = runTool(r, ['--main', 'no-such-ref-473', '--pr', 'HEAD']);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /git rev-parse no-such-ref-473\^\{commit\} exited 128[\s\S]*nothing was written/);
    untouched(r, before, 'bad ref');
  } finally { r.rm(); }
});

test('verify-pr473: the PR tree\'s own scanner fails (exit 9) → exit 1 "cannot check", nothing written', () => {
  const r = repo();
  try {
    const before = conflictedRepin(r, () => {
      const sc = path.join(r.dir, 'scripts/ci/scan-node-key-tests.mjs');
      writeFileSync(sc, `console.error('injected broken PR scanner'); process.exit(9);\n${readFileSync(sc, 'utf8')}`);
      r.commit('pr: broken scanner');
    });
    const res = runTool(r);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /cannot check the PR's tree [0-9a-f]{9} \(scanner exit 9\)[\s\S]*nothing was written/);
    untouched(r, before, 'broken side scanner');
  } finally { r.rm(); }
});

test('verify-pr473: scan-node-key-tests.mjs whose git ls-files is killed fails loudly (no silent walk)', () => {
  const r = repo();
  const bin = mkdtempSync(path.join(os.tmpdir(), 'repin-killgit-'));
  try {
    r.write({ [t('a')]: body('a') }); r.reviewed(r.entry(t('a'), 'review of a')); r.relist(); r.commit('base');
    const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nfor a in "$@"; do [ "$a" = ls-files ] && kill -KILL $$; done\nexec ${realGit} "$@"\n`, { mode: 0o755 });
    const ok = r.node('scan-node-key-tests.mjs', ['--check']);
    assert.equal(ok.status, 0, ok.stderr);
    const res = spawnSync(process.execPath, [path.join(r.dir, 'scripts/ci/scan-node-key-tests.mjs'), '--check'], { cwd: r.dir, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    assert.notEqual(res.status, 0, `killed ls-files must not fall back to the walk: ${res.stdout}${res.stderr}`);
    assert.match(res.stderr, /SIGKILL/);
  } finally { r.rm(); rmSync(bin, { recursive: true, force: true }); }
});

// test-gaps-44: show()'s one legitimate '' (a base commit before the file existed) and the two halves of its guard, each
// alone — breaks the tests above miss (verify-pr473 M10 / M11, G1). The fake git lies about one thing only.
test('test-gaps-44: a base before node-key-reviewed.txt existed reads as empty — both sides\' new entries kept (exit 0)', () => {
  const r = repo();
  try {
    r.write({ [t('a')]: body('a') });
    r.relist(); r.commit('base: no reviewed file yet');
    assert.equal(r.gitTry('cat-file', '-e', `HEAD:${RV}`).status, 128, 'the fixture base has no reviewed file');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ [t('p')]: body('p') });
    r.reviewed(r.entry(t('p'), '[PR review] p'));
    r.relist(); r.commit('pr: first reviewed file');
    r.git('checkout', '-q', 'main');
    r.write({ [t('m')]: body('m') });
    r.reviewed(r.entry(t('m'), '[main review] m'));
    r.relist(); r.commit('main: first reviewed file');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    const text = r.read(RV);
    assert.ok(entryOf(text, t('m'))?.endsWith('[main review] m'), 'main\'s line');
    assert.ok(entryOf(text, t('p'))?.endsWith('[PR review] p'), 'the PR\'s line');
    assert.match(res.stdout, /totals: added 1, /);
  } finally { r.rm(); }
});

function lyingGit(script) {
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = mkdtempSync(path.join(os.tmpdir(), 'repin-lyinggit-'));
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n${script}\nexec ${realGit} "$@"\n`, { mode: 0o755 });
  return { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, rm: () => rmSync(bin, { recursive: true, force: true }) };
}
test('test-gaps-44: git show says "does not exist" but cat-file finds the blob → exit 1, nothing written (not read as empty)', () => {
  const r = repo();
  const g = lyingGit(`[ "$1" = show ] && { echo "fatal: path '${RV}' does not exist in 'HEAD'" >&2; exit 128; }`);
  try {
    const before = conflictedRepin(r);
    const res = runTool(r, [], g.env);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /git show [0-9a-f]+:scripts\/ci\/node-key-reviewed\.txt exited 128[\s\S]*does not exist[\s\S]*nothing was written/);
    untouched(r, before, 'show lies');
  } finally { r.rm(); g.rm(); }
});
test('test-gaps-44: git show fails for another reason while cat-file says the blob is missing → exit 1, nothing written', () => {
  const r = repo();
  const g = lyingGit('[ "$1" = show ] && { echo "fatal: injected read error" >&2; exit 128; }\n[ "$1" = cat-file ] && exit 1');
  try {
    const before = conflictedRepin(r);
    const res = runTool(r, [], g.env);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /injected read error[\s\S]*nothing was written/);
    untouched(r, before, 'show fails, cat-file lies');
  } finally { r.rm(); g.rm(); }
});
test('test-gaps-44: --base names a commit that does not resolve, git show says "does not exist" → exit 1 (the commit half of the guard)', () => {
  const r = repo();
  const g = lyingGit(`for a in "$@"; do case "$a" in no-such-base-44:*) echo "fatal: path '${RV}' does not exist in 'no-such-base-44'" >&2; exit 128;; esac; done`);
  try {
    const before = conflictedRepin(r);
    const res = runTool(r, ['--main', 'main', '--pr', 'HEAD', '--base', 'no-such-base-44'], g.env);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /git show no-such-base-44:scripts\/ci\/node-key-reviewed\.txt exited 128[\s\S]*nothing was written/);
    untouched(r, before, 'unresolvable --base');
  } finally { r.rm(); g.rm(); }
});

// ---- fix-repin-r4 (2026-12-07, merge-queue-60 Q-MQ60-1 option (a), tightened after verify-pr552): the #546 shape —
// main adds the FIRST review of a test the PR never had an entry for (a conservative exclusion through src/), while the
// PR edits a file that test reads. R4 fires (main's review read main's bytes). It is re-pinned (R4a note) only when the
// merged closure gained no key-API name / child process / worker / computed import, has no file and no import edge
// main's review did not list, keeps main's targets= with no target changed, the test file itself is unchanged, and every
// PR-changed file's own closure is key-free (no key name, no unfollowed code, no package but node:, no template import()).
// Each negative case — including verify-pr552's 10 adversarial ones — stays NEEDS REVIEW. ----
const LIB0 = "import './keys.mjs';\nexport const add = (a, b) => a + b;\n";
const WORDS0 = "export const w = 'hello';\n"; // key-free: the only kind of file a PR may change under R4a
const A_WORDS = `import { w } from '../src/words.mjs';\n${body('a')}`;
const NOTE_R4A = /^\[\d{4}-\d{2}-\d{2} re-pin on merge of origin\/main [0-9a-f]{9}; merged-tree closure; R4a: PR bytes inside main's reviewed closure, no new file\/import edge\/key name\] /;
const IMP = 'imp' + 'ort('; // fixture text only (assembled so this test file itself gains no computed-import match)
const KEYS0 = `export const mint = () => crypto.subtle.${GEN.slice(0, -1)}();\n`;
/** base: a (reads lib → keys, and words; through src/, unreviewed) + b reviewed; the PR edits files (`prFiles`) and adds
 * no review line for a; main adds the first review of a (with `targets`); the PR merges main (the tool runs inside the
 * unfinished merge when the two files it writes conflict, else on the merge commit). Returns the tool's result. */
function r546(r, { aBody = A_WORDS, baseFiles = {}, prFiles, targets = [] }) {
  r.write({ 'pkg/src/lib.mjs': LIB0, 'pkg/src/words.mjs': WORDS0, [t('a')]: aBody, [t('b')]: body('b'), ...baseFiles });
  r.reviewed(r.entry(t('b'), 'base review of b'));
  r.relist(); r.commit('base: a is a conservative exclusion through src/');
  assert.ok(lines(r.read(LIST)).includes(t('a')), 'fixture: a listed through src/ in the base');
  r.git('checkout', '-q', '-b', 'pr');
  r.write(prFiles); r.reviewed(r.entry(t('b'), 'base review of b')); // b: the PR's own re-pin of its reviewed test
  r.relist(); r.commit('pr: edit, b re-pinned, no review line for a (it has none)');
  r.git('checkout', '-q', 'main');
  r.write({ 'pkg/test/c.test.mjs': body('c') });
  r.reviewed(r.entry(t('b'), 'base review of b'), `${t('a')}  closure=${r.digest(t('a'), ...targets)}${targets.length ? `  targets=${targets.join(',')}` : ''}  # [#546-like call-path review] a adds only`);
  r.relist(); r.commit('main: first review of a');
  r.git('checkout', '-q', 'pr');
  const m = r.gitTry('merge', '--no-ff', '-q', '-m', 'merge main', 'main');
  if (m.status !== 0) {
    const unmerged = r.git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
    assert.ok(unmerged.every(f => f === RV || f === LIST), `fixture: unexpected conflicts ${unmerged.join(', ')}`);
  }
  return r.node('repin-node-key-reviewed.mjs');
}
/** a stays NEEDS REVIEW, not re-pinned, no R4a; `why` (a regex source) must appear in its NEEDS REVIEW line */
function staysNr(r, res, name, why) {
  assert.equal(res.status, 2, `${name}: ${res.stdout}${res.stderr}`);
  assert.doesNotMatch(res.stdout, /of which R4a/, name);
  const line = res.stdout.split('\n').find(l => l.startsWith(`  ${t('a')}  (`) && /NEEDS REVIEW/.test(res.stdout.slice(0, res.stdout.indexOf(l))));
  assert.ok(line, `${name}: a is listed under NEEDS REVIEW:\n${res.stdout}`);
  if (why) assert.match(line, new RegExp(why), name);
  const e = entryOf(r.read(RV), t('a'));
  assert.ok(!e || !NOTE_R4A.test(reasonOf(e)), `${name}: no R4a note`);
}

test('R4a positive: the PR changes the bytes of a key-free file in main\'s reviewed closure → re-pinned with the R4a note (exit 0)', () => {
  const r = repo();
  try {
    const res = r546(r, { prFiles: { 'pkg/src/words.mjs': "// pr: a comment\nexport const w = 'hello, world';\nexport const x = 2;\n" } });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    const e = entryOf(r.read(RV), t('a'));
    assert.ok(e.includes(`closure=${r.digest(t('a'))}`), 'pinned to the merged closure');
    assert.match(reasonOf(e), NOTE_R4A);
    assert.ok(reasonOf(e).endsWith('[#546-like call-path review] a adds only'), "main's reason kept after the note");
    assert.match(res.stdout, /of which R4a auto re-pins[^\n]*\(1\):\n  pkg\/test\/a\.test\.mjs  \(PR-changed, inside main's reviewed closure: pkg\/src\/words\.mjs\)/);
    assert.ok(!lines(r.read(LIST)).includes(t('a')), 'a is runnable on the merged tree');
  } finally { r.rm(); }
});

test('R4a condition (3) targets=: kept and re-pinned when the PR changes another key-free file; a PR-changed or deleted target → NEEDS REVIEW', () => {
  const T = ['pkg/src/data.mjs'], DATA = { 'pkg/src/data.mjs': 'export const d = 1;\n' };
  { // positive: targets= survives the R4a re-pin and is part of the digest
    const r = repo();
    try {
      const res = r546(r, { baseFiles: DATA, targets: T, prFiles: { 'pkg/src/words.mjs': "export const w = 'hi';\n" } });
      assert.equal(res.status, 0, res.stdout + res.stderr);
      finish(r, res);
      const e = entryOf(r.read(RV), t('a'));
      assert.ok(e.includes(`closure=${r.digest(t('a'), ...T)}  targets=${T[0]}`));
      assert.match(reasonOf(e), NOTE_R4A);
    } finally { r.rm(); }
  }
  { // the PR edits the target itself (what the review read behind a spawn / computed import) → R4a refuses
    const r = repo();
    try {
      const res = r546(r, { baseFiles: DATA, targets: T, prFiles: { 'pkg/src/data.mjs': 'export const d = 2; // pr\n' } });
      staysNr(r, res, 'target changed', 'no R4 auto re-pin: [^\\n]*the PR changed targets= file\\(s\\) pkg/src/data\\.mjs');
    } finally { r.rm(); }
  }
  { // the PR deletes the target (caught before R4a by the targets-gone rule; still NEEDS REVIEW)
    const r = repo();
    try {
      const res = r546(r, { baseFiles: DATA, targets: T, prFiles: { 'pkg/src/data.mjs': null, 'pkg/src/words.mjs': "export const w = 'hi';\n" } });
      staysNr(r, res, 'target gone', 'targets gone: pkg/src/data\\.mjs');
    } finally { r.rm(); }
  }
  // (targets= list differing from main's is checked too, but cannot be reached through a merge: a row the PR has no
  // valid entry for always carries main's line, and a PR line with other targets= must pass the PR's own --check (F1).)
});

test('R4a negatives on a key-free file: new file, new edge between reviewed files, new package, key-API name, child process, template import() → NEEDS REVIEW', () => {
  const UTIL = 'export const u = 1;\n', SPAWN = 'node:child' + '_process';
  const cases = [
    ['new file in the closure', { baseFiles: { 'pkg/src/util.mjs': UTIL }, prFiles: { 'pkg/src/words.mjs': `import './util.mjs';\n${WORDS0}` } },
      "files main's review did not list: pkg/src/util\\.mjs"],
    ['new edge between two files main listed', { baseFiles: { 'pkg/src/util.mjs': UTIL }, aBody: `import '../src/util.mjs';\n${A_WORDS}`,
      prFiles: { 'pkg/src/words.mjs': `import './util.mjs';\n${WORDS0}` } }, "import edges main's review did not have: pkg/src/words\\.mjs -> pkg/src/util\\.mjs"],
    ['new package import (node:fs)', { prFiles: { 'pkg/src/words.mjs': `import { readFileSync } from 'node:fs';\n${WORDS0}` } },
      "import edges main's review did not have: pkg/src/words\\.mjs -> module:node:fs"],
    ['key-API name gained', { prFiles: { 'pkg/src/words.mjs': `${WORDS0}// ${'secret' + 'Key'} mentioned\n` } }, 'key-API names gained in pkg/src/words\\.mjs \\(0→1\\)'],
    ['child process gained', { prFiles: { 'pkg/src/words.mjs': `import { spawnSync } from '${SPAWN}';\n${WORDS0}` } }, 'child process / worker / computed import gained in pkg/src/words\\.mjs \\(0→1\\)'],
    ['template-literal import() of a NEW key file (neither followed nor counted by the scan)', { prFiles: { 'pkg/src/words.mjs': `${WORDS0}export const k = () => ${IMP}\`./evil.mjs\`);\n`, 'pkg/src/evil.mjs': `${KEYS0}mint();\n` } },
      "import edges main's review did not have: pkg/src/words\\.mjs -> template:\\./evil\\.mjs"],
    ['benign comment edit of the test file itself', { prFiles: { [t('a')]: `${A_WORDS}// pr comment\n` } }, 'the PR edited the test file itself'],
  ];
  for (const [name, opts, why] of cases) {
    const r = repo();
    try { staysNr(r, r546(r, opts), name, why); } finally { r.rm(); }
  }
});

// verify-pr552's adversarial cases (evidence/verify-pr552/adv): 7 of these passed the first R4a with exit 0. Each must
// stay NEEDS REVIEW. Most edit a file whose own closure reaches the key file (lib → keys) or a child-process helper.
{
  const SPAWN = 'node:child' + '_process';
  const SH = `import { execFileSync } from '${SPAWN}';\nexport const sh = (...a) => execFileSync(...a);\n`;
  const LIBSH = `import './keys.mjs';\nimport { sh } from './sh.mjs';\nexport const add = (a, b) => a + b;\n`;
  const ADV = [
    ['C1 lib: side-effect import of keys.mjs becomes a named import + call (same edge, no key name)',
      { prFiles: { 'pkg/src/lib.mjs': "import { mint } from './keys.mjs';\nexport const add = (a, b) => (mint(), a + b);\n" } }, 'whose own closure reaches pkg/src/keys\\.mjs \\(key-API names'],
    ['C2 keys.mjs (already in closure): PR adds a top-level mint() call',
      { prFiles: { 'pkg/src/keys.mjs': `${KEYS0}mint();\n` } }, 'the PR changed pkg/src/keys\\.mjs, whose own closure reaches pkg/src/keys\\.mjs'],
    ['C3 lib: dynamic import by string concat',
      { prFiles: { 'pkg/src/lib.mjs': `${LIB0}export const k = () => ${IMP}'./ke' + 'ys.mjs');\n` } }, 'child process / worker / computed import gained'],
    ['C4 lib: template-literal import() of a NEW key file',
      { prFiles: { 'pkg/src/lib.mjs': `${LIB0}export const k = () => ${IMP}\`./evil.mjs\`);\n`, 'pkg/src/evil.mjs': `${KEYS0}mint();\n` } }, 'template:\\./evil\\.mjs'],
    ['C5 lib: new package edge (node:os)',
      { prFiles: { 'pkg/src/lib.mjs': `import os from 'node:os';\n${LIB0}` } }, 'module:node:os'],
    ['C6 renamed file: lib.mjs moved to lib2.mjs, test a follows',
      { prFiles: { 'pkg/src/lib2.mjs': LIB0, [t('a')]: A_WORDS.replace('lib.mjs', 'lib2.mjs') } }, "files main's review did not list: pkg/src/lib2\\.mjs"],
    ['C7 test edited: base a side-effect-imports keys.mjs; PR turns it into a named import + call',
      { aBody: `import '../src/keys.mjs';\n${A_WORDS}`, prFiles: { [t('a')]: `import { mint } from '../src/keys.mjs';\nmint();\n${A_WORDS}` } }, 'the PR edited the test file itself'],
    ['C8 child process through an existing helper (sh.mjs already in main\'s reviewed closure), lib now calls it',
      { baseFiles: { 'pkg/src/sh.mjs': SH, 'pkg/src/lib.mjs': LIBSH }, prFiles: { 'pkg/src/lib.mjs': LIBSH.replace('a + b;', "(sh('node', ['x.mjs']), a + b);") } },
      'whose own closure reaches [^\\n]*pkg/src/sh\\.mjs \\(child process'],
    ['C9 commented-out child_process import is uncommented (same count, same edge)',
      { baseFiles: { 'pkg/src/lib.mjs': `// import { execSync } from '${SPAWN}';\n${LIB0}` }, prFiles: { 'pkg/src/lib.mjs': `import { execSync } from '${SPAWN}';\n${LIB0}export const z = () => execSync('x');\n` } },
      'pkg/src/lib\\.mjs \\(child process'],
    ['C9b the same in a file whose closure has no key file (words.mjs)',
      { baseFiles: { 'pkg/src/words.mjs': `// import { execSync } from '${SPAWN}';\n${WORDS0}` }, prFiles: { 'pkg/src/words.mjs': `import { execSync } from '${SPAWN}';\n${WORDS0}export const z = () => execSync('x');\n` } },
      'the PR changed pkg/src/words\\.mjs, whose own closure reaches pkg/src/words\\.mjs \\(child process'],
    ['C10 export-star re-export of keys.mjs from lib',
      { prFiles: { 'pkg/src/lib.mjs': `export * from './keys.mjs';\n${LIB0}` } }, 'whose own closure reaches pkg/src/keys\\.mjs'],
  ];
  for (const [name, opts, why] of ADV) {
    test(`R4a adversarial (verify-pr552) ${name} → NEEDS REVIEW`, () => {
      const r = repo();
      try { staysNr(r, r546(r, opts), name, why); } finally { r.rm(); }
    });
  }
}

test('R4a does not loosen R4 for a PR that rewrote the test itself to import the key file directly → NEEDS REVIEW', () => {
  const r = repo();
  try {
    baseWithPr(r, () => r.write({ [t('a')]: MINTS }), false);
    const res = mainRepinsThenMerge(r);
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stdout, NR(t('a'), "closure on the merged tree: the PR changed pkg/test/a\\.test\\.mjs, which its own version of this test reads, but has no valid entry for it \\(no R4 auto re-pin: [^\\n]*import edges main's review did not have: pkg/test/a\\.test\\.mjs -> pkg/src/keys\\.mjs[^\\n]*the PR edited the test file itself"));
  } finally { r.rm(); }
});

// ---- fix-552 (owner Q-VPR552B-1 (a), 2026-12-08): the R4a deny list. verify-pr552b found 11 ways to run code, load a
// module or start a process that the literal-import walk, PAT and UNFOLLOWED do not see (class A). Each of them, in a
// PR-changed key-free file (words.mjs) or in a file its closure reaches, must keep the R4 case NEEDS REVIEW, naming the
// deny-list entry. Fixture texts are assembled from parts so this test file itself gains no scanner match. Class B
// (data / callback / globalThis / env / prototype / JSON flow into key code the closure already has) is accepted
// residual risk by the owner's decision and is NOT tested as refused here. ----
{
  const IMPW = 'imp' + 'ort', KEYNAME = "'generate' + 'KeyPairSync'";
  const EVIL = { 'pkg/src/evil.mjs': `${KEYS0}mint();\n` };
  const W = extra => ({ 'pkg/src/words.mjs': `${WORDS0}${extra}` });
  const N = [
    ['N3 eval of an assembled import()', { prFiles: W(`export const k = () => eval("${IMPW}" + "('./ke' + 'ys.mjs')");\n`) }, 'eval'],
    ['N4 Function(…) without new', { prFiles: W(`export const k = () => Function("return imp" + "ort('./keys.mjs')")();\n`) }, 'Function constructor'],
    ['N4b (async () => {}).constructor(…)', { prFiles: W(`export const k = () => (async () => {}).constructor("return imp" + "ort('./keys.mjs')")();\n`) }, '\\.constructor'],
    ['N5 process.getBuiltinModule of a child process module', { prFiles: W(`export const k = () => process.getBuiltinModule('child_' + 'process').execFileSync('node');\n`) }, 'getBuiltinModule'],
    ['N6 createRequire already on main; the PR adds a computed require', {
      baseFiles: { 'pkg/src/words.mjs': `import { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\n${WORDS0}` },
      prFiles: { 'pkg/src/words.mjs': `import { createRequire } from 'node:module';\nconst req = createRequire(import.meta.url);\n${WORDS0}export const k = () => req('./ke' + 'ys.cjs');\n` } },
      'require / createRequire'],
    ['N6b node:vm already on main; the PR adds runInThisContext', {
      baseFiles: { 'pkg/src/words.mjs': `import vm from 'node:vm';\n${WORDS0}` },
      prFiles: { 'pkg/src/words.mjs': `import vm from 'node:vm';\n${WORDS0}export const k = () => vm.runInThisContext("imp" + "ort('./keys.mjs')");\n` } },
      'code-running / process-starting builtin'],
    ['N14 import (…) with a space, of a NEW key file', { prFiles: { ...W(`export const k = () => ${IMPW} ('./evil.mjs');\n`), ...EVIL } }, 'import with space / comment before \\('],
    ['N14b import /* c */ (…), of a NEW key file', { prFiles: { ...W(`export const k = () => ${IMPW} /* c */ ('./evil.mjs');\n`), ...EVIL } }, 'import with space / comment before \\('],
    ['N14c import, newline, (…), of a NEW key file', { prFiles: { ...W(`export const k = () => ${IMPW}\n  ('./evil.mjs');\n`), ...EVIL } }, 'import with space / comment before \\('],
    ['N15 process.binding of spawn_sync', { prFiles: W(`export const k = () => process.binding('spawn_' + 'sync');\n`) }, 'process binding / dlopen / execve'],
    ['N20 node:crypto already on main; the PR adds a computed key-API call', {
      baseFiles: { 'pkg/src/words.mjs': `import * as nodeCrypto from 'node:crypto';\n${WORDS0}` },
      prFiles: { 'pkg/src/words.mjs': `import * as nodeCrypto from 'node:crypto';\n${WORDS0}export const k = () => nodeCrypto[${KEYNAME}]('ed25519');\n` } },
      'code-running / process-starting builtin'],
    // the same entries reached through an UNCHANGED file of the PR-changed file's closure, and the computed-process form
    ['deny hit in an unchanged file the PR-changed file reaches', {
      baseFiles: { 'pkg/src/util.mjs': `export const run = s => eval(s);\n`, 'pkg/src/words.mjs': `import './util.mjs';\n${WORDS0}` },
      aBody: `import '../src/util.mjs';\n${A_WORDS}`,
      prFiles: { 'pkg/src/words.mjs': `import './util.mjs';\n${WORDS0}export const y = 2;\n` } }, 'eval', 'pkg/src/util\\.mjs'],
    ['computed member of process (process[…])', { prFiles: W(`export const k = () => process['bin' + 'ding']('spawn_sync');\n`) }, 'computed member of process'],
  ];
  for (const [name, opts, entry, where = 'pkg/src/words\\.mjs'] of N) {
    test(`R4a deny list (fix-552, verify-pr552b class A) ${name} → NEEDS REVIEW`, () => {
      const r = repo();
      try { staysNr(r, r546(r, opts), name, `no R4 auto re-pin: [^\\n]*${where} \\(R4a deny list: [^)]*${entry}`); } finally { r.rm(); }
    });
  }
}

test('R4a deny list (fix-552) leaves ordinary key-free code alone: class constructor, words that only contain the names, literal import → still auto re-pinned (exit 0)', () => {
  const r = repo();
  try {
    const words = `${WORDS0}export class Box { constructor(v) { this.v = v; } }\nexport const evaluated = 'required';\n// important (note): Function-like names in prose\nexport const kind = typeof process.env;\n`;
    const res = r546(r, { prFiles: { 'pkg/src/words.mjs': words } });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    assert.match(reasonOf(entryOf(r.read(RV), t('a'))), NOTE_R4A);
    assert.match(res.stdout, /of which R4a auto re-pins[^\n]*\(1\):\n  pkg\/test\/a\.test\.mjs  \(PR-changed, inside main's reviewed closure: pkg\/src\/words\.mjs\)/);
  } finally { r.rm(); }
});

// ---- fix-552d (owner Q-VPR552C-1 (a), 2026-12-19): the deny list matches NAMES, not call shapes. verify-pr552c's
// X-variants (aliases, destructuring, ?.(, .call(, tagged templates, Reflect.get, CR / U+2028 ending a // comment, node:test
// run(), node:process aliases) each stay NEEDS REVIEW. Accepted residual risk (a regex list cannot close them): X8
// fn['constr' + 'uctor'] (any computed member of any function) and X18 node:fs rewriting a reviewed file before its lazy import.
{
  const IMPW = 'imp' + 'ort';
  const EVIL = { 'pkg/src/evil.mjs': KEYS0 + 'mint();\n' };
  const W = extra => ({ 'pkg/src/words.mjs': WORDS0 + extra });
  const X = [
    ['X1 import // c<CR>( of a NEW key file', { prFiles: { ...W(`export const k = () => ${IMPW} // c\r('./evil.mjs');\n`), ...EVIL } }, 'import with space / comment before \\('],
    ['X2 import // c<U+2028>( of a NEW key file', { prFiles: { ...W(`export const k = () => ${IMPW} // c\u2028('./evil.mjs');\n`), ...EVIL } }, 'import with space / comment before \\('],
    ['X3 const F = Function alias', { prFiles: W(`const F = Function;\nexport const k = () => F('return 1')();\n`) }, 'Function constructor'],
    ['X4 Function tagged template', { prFiles: W('export const k = () => Function\x60return 1\x60();\n') }, 'Function constructor'],
    ['X5 Function.call', { prFiles: W(`export const k = () => Function.call(null, 'return 1')();\n`) }, 'Function constructor'],
    ['X6 destructured constructor', { prFiles: W(`const { constructor: C } = async () => {};\nexport const k = () => C('return 1');\n`) }, '\\.constructor'],
    ['X7 .constructor?.(', { prFiles: W(`export const k = () => (() => {}).constructor?.('return 1');\n`) }, '\\.constructor'],
    ['X9 getPrototypeOf(...).constructor alias', { prFiles: W(`const AF = Object.getPrototypeOf(async () => {}).constructor;\nexport const k = () => AF('return 1');\n`) }, '\\.constructor'],
    ['X10 const p = process alias', { prFiles: W(`const p = process;\nexport const k = () => p['getBuiltin' + 'Module']('child_' + 'process');\n`) }, 'computed member of process'],
    ['X11 (process)[…]', { prFiles: W(`export const k = () => (process)['getBuiltin' + 'Module']('child_' + 'process');\n`) }, 'computed member of process'],
    ['X12 Reflect.get(process, …)', { prFiles: W(`export const k = () => Reflect.get(process, 'bind' + 'ing')('spawn_' + 'sync');\n`) }, 'Reflect'],
    ['X13 destructured binding', { prFiles: W(`const { binding: b } = process;\nexport const k = () => b('spawn_' + 'sync');\n`) }, 'process binding / dlopen / execve'],
    ['X14 process.binding.call', { prFiles: W(`export const k = () => process.binding.call(process, 'spawn_' + 'sync');\n`) }, 'process binding / dlopen / execve'],
    ['X17 node:test run() already on main', {
      baseFiles: { 'pkg/src/words.mjs': `import { run } from 'node:test';\n${WORDS0}` },
      prFiles: { 'pkg/src/words.mjs': `import { run } from 'node:test';\n${WORDS0}export const k = () => run({ files: ['x.mjs'] });\n` } },
      'code-running / process-starting builtin'],
    ['X19 node:process alias already on main', {
      baseFiles: { 'pkg/src/words.mjs': `import proc from 'node:process';\n${WORDS0}` },
      prFiles: { 'pkg/src/words.mjs': `import proc from 'node:process';\n${WORDS0}export const k = () => proc['getBuiltin' + 'Module']('child_' + 'process');\n` } },
      'code-running / process-starting builtin'],
  ];
  for (const [name, opts, entry, where = 'pkg/src/words\\.mjs'] of X) {
    test(`R4a deny list (fix-552d, verify-pr552c class X) ${name} → NEEDS REVIEW`, () => {
      const r = repo();
      try { staysNr(r, r546(r, opts), name, `no R4 auto re-pin: [^\\n]*${where} \\(R4a deny list: [^)]*${entry}`); } finally { r.rm(); }
    });
  }
}

test('R4a deny list (fix-552d) names-not-shapes still leaves ordinary key-free code alone (0 extra hand reviews)', () => {
  const r = repo();
  try {
    const words = `${WORDS0}export class Box { constructor(v, w) { this.v = v; } }\nexport const opts = { env: process.env.X, argv: process.argv.length, cwd: process.cwd(), plat: process.platform };\n// Function-like names in prose; evaluated, required, reflected, rebinding\nexport const fnName = 'myFunction';\n`;
    const res = r546(r, { prFiles: { 'pkg/src/words.mjs': words } });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    finish(r, res);
    assert.match(reasonOf(entryOf(r.read(RV), t('a'))), NOTE_R4A);
  } finally { r.rm(); }
});

// ---- fix-repin-trunc (2026-12-07, D-repin-557-1): a scanner report larger than a pipe buffer is read whole ----
// #557: `scan --check` printed 396 stale lines; through the tool's pipe 346 arrived (macOS cuts an asynchronous stderr at
// process.exit, 64 KiB). 50 both-changed lines were never classified and the totals still said "needs review 0".
/** entry lines for many tests with ONE scanner run (--closure-report), the digest computed as reviewDigest does */
function entries(r, rels, why) {
  r.git('add', '-A', '--', '.');
  const out = path.join(r.dir, 'report.json');
  const res = r.node('scan-node-key-tests.mjs', ['--closure-report', out, ...rels]);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(readFileSync(out, 'utf8'));
  unlinkSync(out);
  const sha = s => createHash('sha256').update(s).digest('hex');
  return rels.map(rel => `${rel}  closure=${sha(report[rel].map(f => `${f.file}\t${f.sha256}`).sort().join('\n'))}  # ${why}`);
}
test('#557 shape: 260 both-changed entries (stale report > 64 KiB) are ALL re-pinned; none is left unclassified', () => {
  const r = repo();
  try {
    const N = 260, big = i => `pkg/test/${'long-name-'.repeat(20)}${i}.test.mjs`, rels = Array.from({ length: N }, (_, i) => big(i));
    r.write({ 'pkg/test/helper.mjs': 'export const h = 1;\n', ...Object.fromEntries(rels.map((rel, i) => [rel, `import { h } from './helper.mjs';\n${body(`big${i}`)}`])) });
    assert.equal(entries(r, [rels[0]], 'x')[0], r.entry(rels[0], 'x'), 'the bulk digest is the scanner\'s --digest');
    r.reviewed(...entries(r, rels, 'base review'));
    r.relist(); r.commit('base');
    r.git('checkout', '-q', '-b', 'pr');
    r.write({ 'pkg/test/helper.mjs': 'export const h = 2; // PR\n' });
    r.reviewed(...entries(r, rels, 'base review ; [PR re-pin: helper.mjs constant]'));
    r.relist(); r.commit('pr');
    r.git('checkout', '-q', 'main');
    r.write({ 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => b + a;\n` });
    r.reviewed(...entries(r, rels, '[main re-pin: lib order] base review'));
    r.relist(); r.commit('main');
    r.git('checkout', '-q', 'pr');
    mergeConflicted(r);
    const before = r.node('scan-node-key-tests.mjs', ['--check']);
    assert.equal(before.status, 5);
    assert.ok(Buffer.byteLength(before.stderr) > 65536, `the stale report is larger than a pipe buffer (${Buffer.byteLength(before.stderr)} bytes)`);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 0, res.stdout.slice(-2000) + res.stderr.slice(-2000));
    finish(r, res);
    assert.match(res.stdout, new RegExp(`totals: added 0, re-pinned ${N}, dropped 0, refused 0, needs review 0`));
    const want = new Map(entries(r, rels, '').map(l => [l.split('  ')[0], l.split('  ')[1]]));
    for (const rel of rels) assert.ok(entryOf(r.read(RV), rel).includes(want.get(rel)), `${rel} has the merged-tree closure`);
  } finally { r.rm(); }
});

/** the #354 conflict, then the working-tree scanner edited by `patch` (a report that is not what it says it is) */
function cutReport(patch) {
  const r = repo();
  r.write({ [t('a')]: body('a') });
  r.reviewed(r.entry(t('a'), 'base review of a'));
  r.relist(); r.commit('base');
  r.git('checkout', '-q', '-b', 'pr');
  r.write({ [t('new16')]: body('new16') });
  r.reviewed(r.entry(t('a'), 'base review of a'), r.entry(t('new16'), '[PR review] new16'));
  r.relist(); r.commit('pr');
  r.git('checkout', '-q', 'main');
  r.write({ 'pkg/src/lib.mjs': `import './keys.mjs';\nexport const add = (a, b) => a + b; // main moved\n` });
  r.reviewed(r.entry(t('a'), '[main re-pin: lib comment] base review of a'));
  r.relist(); r.commit('main');
  r.git('checkout', '-q', 'pr');
  mergeConflicted(r);
  const src = r.read('scripts/ci/scan-node-key-tests.mjs'), cut = patch(src);
  assert.notEqual(cut, src, 'the fixture patch applies');
  r.write({ 'scripts/ci/scan-node-key-tests.mjs': cut });
  return r;
}
test('fail closed: the scanner\'s total line says more stale lines than the tool read → exit 1, nothing written', () => {
  const r = cutReport(src => src.replace('\\ntotal: ${reviewBad.length} (${', '\\ntotal: ${reviewBad.length + 1} (${1 + '));
  try {
    const conflicted = r.read(RV), list = r.read(LIST);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /the report says total 2 \(2 stale review\) but 1 \(1 stale review\) were read: report cut short\nnothing was written/);
    assert.equal(r.read(RV), conflicted, 'node-key-reviewed.txt is as it was');
    assert.equal(r.read(LIST), list, 'node-key-tests.txt is as it was');
    assert.equal(res.stdout, '', 'no totals line is printed for a list that was not read whole');
  } finally { r.rm(); }
});
test('fail closed: exit 5 from the tool\'s own scanner without a total line → exit 1, nothing written', () => {
  const r = cutReport(src => src.replace('\\ntotal: ${reviewBad.length} (${', '\\nsum: ${reviewBad.length} (${'));
  try {
    const conflicted = r.read(RV);
    const res = r.node('repin-node-key-reviewed.mjs');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /exit 5 without its total line \(report cut short\?\)\nnothing was written/);
    assert.equal(r.read(RV), conflicted, 'node-key-reviewed.txt is as it was');
  } finally { r.rm(); }
});

// fix-dlog-code (D-verify-pr473-2): `git merge-base` failing for real (exit 128) was read as "no common base" and the tool
// went on with a two-way merge; KEY-FREE-CI's exit-1 row says any git failure is fatal. Exit 1 (no history in common)
// alone still means no base.
test('fix-dlog-code: git merge-base fails (exit 128) → exit 1, nothing written; exit 1 (no common history) is still "base none"', () => {
  const r = repo();
  const g = lyingGit('[ "$1" = merge-base ] && { echo "fatal: injected merge-base error" >&2; exit 128; }');
  try {
    const before = conflictedRepin(r);
    const res = runTool(r, [], g.env);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /git merge-base [0-9a-f]+ [0-9a-f]+ exited 128[\s\S]*injected merge-base error[\s\S]*nothing was written/);
    untouched(r, before, 'merge-base fails');
  } finally { r.rm(); g.rm(); }
  const r2 = repo();
  const g2 = lyingGit('[ "$1" = merge-base ] && exit 1');
  try {
    conflictedRepin(r2);
    const res = runTool(r2, [], g2.env);
    assert.notEqual(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stdout, /^repin-node-key-reviewed: main [0-9a-f]{9}, PR [0-9a-f]{9}, base none$/m);
  } finally { r2.rm(); g2.rm(); }
});
