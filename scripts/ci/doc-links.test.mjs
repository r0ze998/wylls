// test-gaps-23: scripts/ci/doc-links.mjs — the slug rule, what counts as a link, and the baseline's both ways (a new broken
// link fails; a fixed one must leave the baseline). The repository check itself is the CI step; these use temp trees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { anchorsOf, checkLinks, linksOf, slug } from './doc-links.mjs';

const SCRIPT = new URL('./doc-links.mjs', import.meta.url).pathname;

test('slug: GitHub\'s rule — lower case, punctuation dropped, spaces to dashes, Japanese and numbers kept', () => {
  assert.equal(slug('Status'), 'status');
  assert.equal(slug('10.2 Gates'), '102-gates');
  assert.equal(slug('§8a: TLS & the proxy (nginx)'), '8a-tls--the-proxy-nginx');
  assert.equal(slug('2026-12-01 訂正（discrepancy-sweep-3）'), '2026-12-01-訂正discrepancy-sweep-3');
  assert.equal(slug('snake_case and CamelCase'), 'snake_case-and-camelcase');
});

test('anchors: headings (ATX and setext, inline markup stripped, repeats -1/-2), <a id/name>; never inside code fences', () => {
  const a = anchorsOf([
    '# Title', 'text', '## The `code` and [a link](x.md) *here*', '## Repeat', '## Repeat', 'Setext head', '----------',
    '<a id="custom-id"></a>', '<a name="old-name"></a>', '```', '## Not a heading', '```', '| table | row |', '|---|---|',
  ].join('\n'));
  for (const k of ['title', 'the-code-and-a-link-here', 'repeat', 'repeat-1', 'setext-head', 'custom-id', 'old-name']) assert.ok(a.has(k), k);
  assert.ok(!a.has('not-a-heading'));
});

test('links: inline, images, reference definitions, titles, <…> targets; web / mail links and code are not checked', () => {
  const l = linksOf([
    'see [a](a.md) and ![pic](img/p.png "t") and [b](<b c.md#x>) and [d](d.md#sec "title")',
    '[ref]: ./r.md#top', 'web [w](https://x.org/a.md) mail [m](mailto:a@b) [s](#local)',
    '`[not](code.md)`', '```', '[nor](fenced.md)', '```', '[[nested] text](n.md)',
  ].join('\n'));
  assert.deepEqual(l.map(x => [x.path, x.frag]), [['a.md', null], ['img/p.png', null], ['b c.md', 'x'], ['d.md', 'sec'], ['./r.md', 'top'], ['', 'local'], ['n.md', null]]);
});

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'tg23-links-'));
  for (const [f, s] of Object.entries(files)) { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), s); }
  execFileSync('git', ['init', '-q'], { cwd: root }); execFileSync('git', ['add', '.'], { cwd: root });
  return root;
}

test('checkLinks: a missing file, a missing heading, outside the repo FAIL; a directory, a same-file anchor, GitHub line anchors PASS', () => {
  const root = tree({
    'README.md': '# WYLLS\n## Status\nsee [d](docs/a.md#part-two), [dir](docs/), [self](#status), [L](docs/a.md#L10-L12)\n',
    'docs/a.md': '# A\n## Part two\n[up](../README.md#status) [gone](b.md) [bad](../README.md#state) [out](../../etc/x.md)\n',
  });
  try {
    const bad = checkLinks(root, ['README.md', 'docs/a.md']);
    assert.deepEqual(bad.map(b => [b.file, b.target, b.why.split(' ')[0]]), [
      ['docs/a.md', 'b.md', 'no'], ['docs/a.md', '../README.md#state', 'no'], ['docs/a.md', '../../etc/x.md', 'points'],
    ]);
    assert.match(bad[0].why, /no such file docs\/b\.md/);
    assert.match(bad[1].why, /no heading or anchor "#state" in README\.md/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI with --baseline: old broken links pass, a NEW one fails, a FIXED one fails until its baseline line goes', () => {
  const root = tree({ 'a.md': '[x](missing.md)\n', 'b.md': '# B\n' });
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, '--root', root, ...a], { encoding: 'utf8' });
  try {
    const base = join(root, 'baseline.txt');
    assert.equal(run('--write-baseline', base).status, 0);
    assert.match(readFileSync(base, 'utf8'), /^a\.md\tmissing\.md$/m);
    let r = run('--baseline', base); assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /1 broken link\(s\), 1 in the baseline, 0 new/);
    writeFileSync(join(root, 'b.md'), '# B\n[y](a.md#nope)\n');
    r = run('--baseline', base); assert.equal(r.status, 1);
    assert.match(r.stdout, /BROKEN b\.md:2 \(a\.md#nope\): no heading or anchor "#nope" in a\.md/);
    writeFileSync(join(root, 'b.md'), '# B\n'); writeFileSync(join(root, 'a.md'), '[x](b.md)\n');
    r = run('--baseline', base); assert.equal(r.status, 1);
    assert.match(r.stdout, /FIXED  a\.md → missing\.md: no longer broken — remove the line/);
    assert.equal(run('--bogus').status, 2);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the repository: the links #403 (docs-dev-fix) wrote resolve, and the CI step runs the check with its baseline', () => {
  const root = new URL('../..', import.meta.url).pathname;
  const files = ['docs/design/redesign/23-world-and-periods.ja.md', 'docs/design/redesign/27-design-v1.ja.md', 'docs/frontier/DESIGN.md', 'docs/frontier/README.md', 'docs/frontier/conquest/SUMMARY.ja.md'];
  assert.deepEqual(checkLinks(root, files), []);
  const links = files.flatMap(f => linksOf(readFileSync(join(root, f), 'utf8')));
  assert.ok(links.some(l => l.path === '../win-conditions/01-proposal.ja.md'));
  assert.ok(links.some(l => l.path === '../../README.md' && l.frag === 'status'), 'README.md#status from docs/frontier/README.md');
  const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.match(ci, /node scripts\/ci\/doc-links\.mjs --baseline scripts\/ci\/doc-links-baseline\.txt/);
});
