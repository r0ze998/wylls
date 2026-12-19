#!/usr/bin/env node
// guard-docs (D-merge-train-15, D-verify-pr696-7): the `file:line` references of docs/frontier/PLAY-DEMO.md and
// PLAY-DEMO.ja.md (section 7a's "Code:" paragraph) went stale silently — a merge train's helper only shifted the numbers
// that were there, so an old error stayed (`goalhud.mjs:2913` for a function at 2900, an inverted `1039`–`1038`).
// Here every reference has an ANCHOR: a pattern that must match exactly one line of its file. The line number in the
// guide must be the line the anchor is on today.
//
//   node scripts/ci/demo-doc-refs.mjs            check (exit 1 with the right numbers when a reference is stale)
//   node scripts/ci/demo-doc-refs.mjs --write    put today's numbers into both guides (after a merge, a train, an edit)
//   node scripts/ci/demo-doc-refs.mjs --root DIR (its own tests)
//
// Rules: (1) a `…:<number>` reference may stand only in the paragraph that begins "Code:" / 「コード：」 — one anywhere
// else fails (give it an anchor here first); (2) the paragraph's references are REFS below, in this order, in both
// languages; (3) a file the paragraph names without a line must exist. Standard library only; reads files, no network.
// When an anchor no longer matches one line (the code was rewritten), the check fails and says so: open the file, write
// the anchor for the new code, and re-read the guide's sentence about it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = 'permutation-server/web/frontier/', DEMO = 'permutation-gateway/demo/src/';
export const DOCS = ['docs/frontier/PLAY-DEMO.md', 'docs/frontier/PLAY-DEMO.ja.md'];
/** In the paragraph's order: {file, from (the first line), to? (the last line of a `a`–`b` range), what}. */
export const REFS = [
  { file: WEB + 'app.mjs', what: 'the keys', from: /^\s*\/\/ \. , next \/ previous ready host; \] \[ next \/ previous holding; 1–4 the lenses/, to: /^\s*if \(k\) \{ e\.preventDefault\(\); k\(\); \}$/ },
  { file: WEB + 'hud/minimap.mjs', what: 'the four views', from: /^export const LENSES = /, to: /^export const LENS_TEXT = / },
  { file: WEB + 'app.mjs', what: 'the number in the tooltip', from: /title="\$\{minimap\.LENS_TEXT\[l\]\(\)\} \(\$\{i \+ 1\}\)"/ },
  { file: WEB + 'app.mjs', what: 'Escape', from: /^\s*if \(e\.key === 'Escape' && \$\('lenses'\)\?\.dataset\.open === 'true'\)/, to: /^\s*if \(drawerOf\(FS\)\?\.kind !== was\) \{ e\.preventDefault\(\); return; \}$/ },
  { file: WEB + 'app.mjs', what: "the speaker's name", from: /^\s*const label = on \? L`音を消す` : L`音を出す`;$/, to: /^\s*if \(b\.getAttribute\('aria-label'\) !== label\) \{ b\.setAttribute\('aria-label', label\);/ },
  { file: WEB + 'app.mjs', what: 'giveBackDrawerFocus', from: /^function giveBackDrawerFocus\(/ },
  { file: WEB + 'hud/kbfocus.mjs', what: 'nameOpener / findOpener', from: /^export function nameOpener\(/, to: /^export function findOpener\(/ },
  { file: WEB + 'app.mjs', what: 'sayFeed', from: /^function sayFeed\(/ },
  { file: WEB + 'hud/feed.mjs', what: 'said', from: /^export const said = / },
  { file: WEB + 'app.mjs', what: 'syncMotionClass', from: /^function syncMotionClass\(/ },
  { file: WEB + 'frontier.css', what: 'html.motion-calm', from: /^html\.motion-calm, html\.motion-calm \* \{/ },
  { file: DEMO + 'goalhud.mjs', what: 'cardFocusKey / cardRefocus / cardMorph', from: /^export function cardFocusKey\(/, to: /^export function cardMorph\(/, inside: [/^export function cardRefocus\(/] },
  { file: DEMO + 'goalhud.mjs', what: 'revealInCard', from: /^export function revealInCard\(/ },
  { file: DEMO + 'goalhud.mjs', what: 'resultClosedFocus', from: /^export function resultClosedFocus\(/ },
  { file: DEMO + 'goalhud.mjs', what: 'resultKeys', from: /^export function resultKeys\(/ },
  { file: DEMO + 'phonelayout.mjs', what: 'uprightFence', from: /^export function uprightFence\(/ },
  { file: WEB + 'hud/kbfocus.mjs', what: 'landFocus / nameRest', from: /^export function landFocus\(/, to: /^function nameRest\(/ },
  { file: WEB + 'app.mjs', what: 'the drawer write that calls them', from: /^\s*if \(d \|\| phone\(\)\) keepState\(body, \(\) => \(morph \? morphDrawer\(/, to: /^\s*drawerKb = kbWas && d \? kbfocus\.landFocus\(body, kbWas\)\.name : null;$/ },
];

const REF = /`((?:[\w.-]+\/)*[\w.-]+\.[a-z]+):(\d+)`(?:([–〜])`(\d+)`)?/g;       // `path/file.ext:12` or `…:12`–`34`
const BARE = /`((?:[\w.-]+\/)+[\w.-]+\.[a-z]+)`/g;                                // `dir/file.ext` with no line
// verify-pr710: outside the paragraph any spelling counts — `app.mjs:12-34`, `app.mjs:12–34`, `app.mjs:12:5` in one pair
// of backticks went through unseen (REF reads only the paragraph's own `file:12` / `file:12`–`34` form).
const ANY = /`([^`\n]*[\w-]\.[a-z]{1,4}:\d+[^`\n]*)`/g;
const CODE = /^(Code:|コード：)/;

/** The one line (1-based) of `lines` that `re` matches, or a problem text. */
function lineOf(lines, re, file) {
  const at = lines.flatMap((l, i) => (re.test(l) ? [i + 1] : []));
  return at.length === 1 ? at[0] : `${file}: the anchor ${re} matches ${at.length} lines${at.length ? ` (${at.slice(0, 5).join(', ')})` : ''}, not one — the code changed: write the anchor for the new code in scripts/ci/demo-doc-refs.mjs and re-read the guide's sentence`;
}

/** Today's numbers for every REFS entry: [{from, to?}] and the problems met. */
export function today(root) {
  const cache = new Map(), problems = [];
  const lines = f => { if (!cache.has(f)) cache.set(f, existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8').split('\n') : null); return cache.get(f); };
  const want = REFS.map(r => {
    const ls = lines(r.file);
    if (!ls) { problems.push(`${r.file}: no such file (${r.what})`); return null; }
    const from = lineOf(ls, r.from, r.file), to = r.to ? lineOf(ls, r.to, r.file) : null;
    for (const x of [from, to]) if (typeof x === 'string') problems.push(x);
    if (typeof from === 'string' || typeof to === 'string') return null;
    if (to !== null && to <= from) { problems.push(`${r.file}: ${r.what}: the range's end (${to}) is not after its start (${from})`); return null; }
    for (const re of r.inside ?? []) {
      const at = lineOf(ls, re, r.file);
      if (typeof at === 'string') problems.push(at); else if (at <= from || at >= to) problems.push(`${r.file}: ${r.what}: ${re} is at ${at}, outside ${from}–${to}`);
    }
    return { from, to };
  });
  return { want, problems };
}

/** One guide: {problems, text (with today's numbers, when it could be written)}. */
export function checkDoc(root, doc, want) {
  const problems = [];
  if (!existsSync(join(root, doc))) return { problems: [`${doc}: no such file`], text: null };
  const src = readFileSync(join(root, doc), 'utf8'), lines = src.split('\n');
  const first = lines.findIndex(l => CODE.test(l) && new RegExp(REF.source).test(l));
  if (first < 0) return { problems: [`${doc}: no "Code:" paragraph with line references (section 7a)`], text: null };
  let end = first; while (end + 1 < lines.length && lines[end + 1].trim()) end++;
  lines.forEach((l, i) => {
    if (i >= first && i <= end) return;
    for (const m of l.matchAll(new RegExp(ANY.source, 'g'))) problems.push(`${doc}:${i + 1}: a line reference outside the "Code:" paragraph (\`${m[1]}\`) — nothing checks it: give it an anchor in scripts/ci/demo-doc-refs.mjs or name the function instead`);
  });
  const para = lines.slice(first, end + 1).join('\n');
  const found = [...para.matchAll(new RegExp(REF.source, 'g'))];
  if (found.length !== REFS.length) problems.push(`${doc}: the "Code:" paragraph has ${found.length} line references, scripts/ci/demo-doc-refs.mjs REFS has ${REFS.length} (same order in both languages)`);
  for (const m of para.matchAll(new RegExp(BARE.source, 'g'))) if (!existsSync(join(root, m[1]))) problems.push(`${doc}: the "Code:" paragraph names \`${m[1]}\`, which does not exist`);
  let k = 0, fixable = found.length === REFS.length;
  const next = para.replace(new RegExp(REF.source, 'g'), (all, file, a, dash, b) => {
    const r = REFS[k], w = want[k]; k++;
    if (!r) return all;
    if (!(r.file === file || r.file.endsWith('/' + file))) { problems.push(`${doc}: reference ${k} is \`${file}\`, REFS[${k - 1}] is ${r.file} (${r.what})`); fixable = false; return all; }
    if (!w) { fixable = false; return all; }
    if (!!b !== (w.to !== null)) { problems.push(`${doc}: reference ${k} (${r.what}) ${b ? 'is a range, REFS has one line' : 'is one line, REFS has a range'}`); fixable = false; return all; }
    const now = b ? `${a}–${b}` : a, right = w.to !== null ? `${w.from}–${w.to}` : `${w.from}`;
    if (now !== right) problems.push(`${doc}: \`${file}:${now}\` (${r.what}) is stale — the code is at ${right} (run: node scripts/ci/demo-doc-refs.mjs --write)`);
    return b ? `\`${file}:${w.from}\`${dash}\`${w.to}\`` : `\`${file}:${w.from}\``;
  });
  return { problems, text: fixable ? [...lines.slice(0, first), ...next.split('\n'), ...lines.slice(end + 1)].join('\n') : null };
}

export function run(root, { write = false } = {}) {
  const { want, problems } = today(root);
  const out = [...problems];
  for (const doc of DOCS) {
    const r = checkDoc(root, doc, want);
    if (write && r.text !== null && !problems.length) {
      const stale = r.problems.filter(p => / is stale — /.test(p)), rest = r.problems.filter(p => !/ is stale — /.test(p));
      if (stale.length) writeFileSync(join(root, doc), r.text);
      out.push(...rest);
    } else out.push(...r.problems);
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), i = args.indexOf('--root');
  const root = i >= 0 ? resolve(args[i + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const problems = run(root, { write: args.includes('--write') });
  for (const p of problems) console.error(p);
  console.log(problems.length ? `${problems.length} problem(s) in the walletless demo guide's code references` : `ok: ${REFS.length} code references of PLAY-DEMO EN + JA are on today's lines`);
  process.exit(problems.length ? 1 : 0);
}
