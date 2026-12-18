// guard-docs (D-merge-train-15): the walletless demo guide's `file:line` references are on today's lines, EN and JA, and
// the checker itself catches what went unseen (a shifted function, an inverted range, a reference outside the paragraph,
// an anchor the code no longer has). Reads files only: no browser, no key, no network.
//
//   scripts/ci/node-keyfree.sh scripts/ci demo-doc-refs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS, REFS, run, today } from './demo-doc-refs.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILES = [...new Set(REFS.map(r => r.file))];

/** A copy of the two guides and the files they cite, in a temp dir; `edit(path, fn)` changes one of them. */
function copy(t) {
  const dir = mkdtempSync(join(tmpdir(), 'demo-doc-refs-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of [...DOCS, ...FILES, 'permutation-gateway/demo/src/skiplinks.mjs']) { mkdirSync(dirname(join(dir, f)), { recursive: true }); cpSync(join(ROOT, f), join(dir, f)); }
  return { dir, edit: (f, fn) => writeFileSync(join(dir, f), fn(readFileSync(join(dir, f), 'utf8'))) };
}

test('PLAY-DEMO EN + JA: every code reference is on the line its anchor is on today', () => {
  assert.deepEqual(run(ROOT), []);
});

test('every anchor matches exactly one line, and each range runs forward', () => {
  const { want, problems } = today(ROOT);
  assert.deepEqual(problems, []);
  assert.equal(want.length, REFS.length);
  for (const w of want) assert.ok(w && w.from > 0 && (w.to === null || w.to > w.from));
});

test('both guides hold the same references in the same order, and none outside the "Code:" paragraph', () => {
  const refs = doc => [...readFileSync(join(ROOT, doc), 'utf8').matchAll(/`((?:[\w.-]+\/)*[\w.-]+\.[a-z]+):(\d+)`(?:[–〜]`(\d+)`)?/g)].map(m => m.slice(1, 4).join(' '));
  const [en, ja] = DOCS.map(refs);
  assert.equal(en.length, REFS.length);
  assert.deepEqual(ja, en);
});

test('a function that moved is reported with its new line, and --write puts it right in both guides', t => {
  const { dir, edit } = copy(t);
  assert.deepEqual(run(dir), []);
  edit('permutation-gateway/demo/src/goalhud.mjs', s => '// one\n// two\n// three\n' + s);
  const problems = run(dir);
  assert.equal(problems.length, 8, problems.join('\n'));                      // four goalhud references × two guides
  assert.ok(problems.every(p => /goalhud\.mjs:\d+(–\d+)?` \(.*\) is stale — the code is at \d+/.test(p)), problems.join('\n'));
  const at = today(dir).want[12].from;
  assert.match(problems.join('\n'), new RegExp(`\\(revealInCard\\) is stale — the code is at ${at} `));
  assert.deepEqual(run(dir, { write: true }), []);
  assert.deepEqual(run(dir), []);
  for (const doc of DOCS) assert.match(readFileSync(join(dir, doc), 'utf8'), new RegExp('`goalhud\\.mjs:' + at + '`'));
  // the rest of the guide is untouched: only the numbers differ from the repository's copy
  for (const doc of DOCS) assert.equal(readFileSync(join(dir, doc), 'utf8').replace(/\d+/g, '#'), readFileSync(join(ROOT, doc), 'utf8').replace(/\d+/g, '#'));
});

test('the old errors are caught: an inverted range, a number left behind by a shift', t => {
  const { dir, edit } = copy(t);
  const w = today(dir).want[17];
  edit(DOCS[0], s => s.replace('`app.mjs:' + w.from + '`–`' + w.to + '`', '`app.mjs:' + (w.to + 1) + '`–`' + w.to + '`'));
  edit(DOCS[1], s => s.replace(/`goalhud\.mjs:(\d+)`（`revealInCard`）/, (m, n) => m.replace(n, String(+n + 13))));
  const problems = run(dir);
  assert.equal(problems.length, 2, problems.join('\n'));
  assert.match(problems[0], /PLAY-DEMO\.md: `app\.mjs:\d+–\d+` \(the drawer write that calls them\) is stale/);
  assert.match(problems[1], /PLAY-DEMO\.ja\.md: `goalhud\.mjs:\d+` \(revealInCard\) is stale/);
});

test('a line reference anywhere else in a guide fails (nothing would check it)', t => {
  const { dir, edit } = copy(t);
  edit(DOCS[0], s => s.replace('## 7. Music and sound', 'See `app.mjs:123`.\n\n## 7. Music and sound'));
  const problems = run(dir);
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /PLAY-DEMO\.md:\d+: a line reference outside the "Code:" paragraph \(`app\.mjs:123`\)/);
  // verify-pr710: other spellings of a line reference count too; a file name without a line does not
  for (const [text, bad] of [['`app.mjs:12-34`', 1], ['`app.mjs:12–34`', 1], ['`hud/feed.mjs:468:5`', 1], ['`app.mjs:12`-`34`', 1], ['`app.mjs` and `http://127.0.0.1:4173/`', 0]]) {
    const c = copy(t);
    c.edit(DOCS[1], s => s.replace('## 7. 音楽と音', `${text}\n\n## 7. 音楽と音`));
    assert.notEqual(readFileSync(join(c.dir, DOCS[1]), 'utf8'), readFileSync(join(ROOT, DOCS[1]), 'utf8'), 'the heading is there');
    assert.equal(run(c.dir).length, bad, text);
  }
});

test('an anchor the code no longer has, or has twice, fails and is not written over', t => {
  const { dir, edit } = copy(t);
  edit('permutation-server/web/frontier/hud/feed.mjs', s => s.replace('export const said = ', 'export const spoken = '));
  let problems = run(dir, { write: true });
  assert.ok(problems.some(p => /feed\.mjs: the anchor .* matches 0 lines, not one/.test(p)), problems.join('\n'));
  edit('permutation-server/web/frontier/hud/feed.mjs', s => s.replace('export const spoken = ', 'export const said = ') + '\nexport const said = 1;\n');
  problems = run(dir);
  assert.ok(problems.some(p => /feed\.mjs: the anchor .* matches 2 lines/.test(p)), problems.join('\n'));
  for (const doc of DOCS) assert.equal(readFileSync(join(dir, doc), 'utf8'), readFileSync(join(ROOT, doc), 'utf8'));
});

test('a reference added to or dropped from one guide, a wrong file, and a named file that is gone all fail', t => {
  const { dir, edit } = copy(t);
  edit(DOCS[1], s => s.replace(/`app\.mjs:\d+`（`giveBackDrawerFocus`）と /, ''));
  assert.ok(run(dir).some(p => /PLAY-DEMO\.ja\.md: the "Code:" paragraph has 17 line references/.test(p)));
  const b = copy(t);
  b.edit(DOCS[0], s => s.replace(/`hud\/feed\.mjs:(\d+)` \(`said`\)/, '`hud/minimap.mjs:$1` (`said`)'));
  assert.ok(run(b.dir).some(p => /reference 9 is `hud\/minimap\.mjs`, REFS\[8\] is .*feed\.mjs/.test(p)));
  const c = copy(t);
  rmSync(join(c.dir, 'permutation-gateway/demo/src/skiplinks.mjs'));
  assert.ok(run(c.dir).some(p => /names `permutation-gateway\/demo\/src\/skiplinks\.mjs`, which does not exist/.test(p)));
});
