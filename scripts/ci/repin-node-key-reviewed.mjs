// Re-pins scripts/ci/node-key-reviewed.txt after `git merge origin/main` into a PR branch (the step that conflicts on
// almost every merge: main's re-pins and the PR's re-pins touch the same file, and the merged tree makes closure= stale).
//   node scripts/ci/repin-node-key-reviewed.mjs [--main <ref>] [--pr <ref>] [--base <ref>]
//
// Refs (defaults): during an unfinished merge (MERGE_HEAD exists) main = MERGE_HEAD, PR = HEAD; after the merge commit
// (HEAD has two parents) main = HEAD^2, PR = HEAD^1; otherwise give --main and --pr. base = git merge-base main PR.
// The working tree must already be the merged tree (other conflicts resolved); only these two files are written:
//   1. main's node-key-reviewed.txt is the base text (its lines and order);
//   2. the PR's own entries are merged in per path, three-way against the merge base: a path only the PR added is added
//      after the line it followed in the PR's file; a path only the PR changed takes the PR's line; a path both changed
//      keeps main's line with the PR's notes (what it wrote in front of or after the base reason) around main's reason;
//      a path the PR removed (main unchanged) is removed; a path main removed stays removed. Comment lines merge the same way, keyed by their text;
//   3. every entry the scanner (`scan-node-key-tests.mjs --check`) reports stale gets closure= from
//      `scan-node-key-tests.mjs --digest <path> [targets]` on the merged tree and the note
//      `[YYYY-MM-DD re-pin on merge of origin/main <sha>; merged-tree closure]` in front of its reason;
//   4. entries whose test file is gone from the merged tree are dropped (a reverted or deleted test);
//   5. node-key-tests.txt (generated) is rewritten by the scanner; if it has conflict markers, main's copy (plus any
//      `# seen by the guard` line only the PR had) is the starting point the scanner reads;
//   6. `scan-node-key-tests.mjs --check` must exit 0, else this exits with its code (or 1);
//   7. a summary (added / taken from PR / re-pinned / dropped / refused) is printed.
// It NEVER writes a review for a file that was not reviewed before: a line in the working-tree file whose path is
// in neither the PR's nor main's committed file (typed in while resolving), or an entry without a valid closure=
// (e.g. `<path>  # todo`), is refused, left out and listed; the run then exits 2. A brand-new test needs a human or
// agent call-path review: write its line by hand with `scan-node-key-tests.mjs --digest`, commit it on the PR branch,
// and run this again. A stale entry whose targets= file is gone is not re-pinned either (exit 2, review it again).
// A re-pin only says the merged tree's closure is the one pinned; it is not a new review of what main changed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEWED = 'scripts/ci/node-key-reviewed.txt';
const LIST = 'scripts/ci/node-key-tests.txt';
const scanner = join(root, 'scripts/ci/scan-node-key-tests.mjs');
const ENTRY = /^(\S+)\s+closure=([0-9a-f]{64})(?:\s+targets=(\S+))?\s+#\s*(\S.*)$/;
const MARKER = /^(<<<<<<<|=======|>>>>>>>|\|\|\|\|\|\|\|)( |$)/;

const argv = process.argv.slice(2);
const opt = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const show = (ref, path) => { try { return execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };

let mainRef = opt('--main'), prRef = opt('--pr');
if (!mainRef || !prRef) {
  const mergeHead = tryGit('rev-parse', '-q', '--verify', 'MERGE_HEAD');
  const parents = (tryGit('rev-list', '--parents', '-n', '1', 'HEAD') ?? '').split(' ').slice(1);
  if (mergeHead) { mainRef ??= mergeHead; prRef ??= git('rev-parse', 'HEAD'); }
  else if (parents.length === 2) { mainRef ??= parents[1]; prRef ??= parents[0]; }
  else { console.error('no merge in progress and HEAD is not a merge commit: give --main <ref> and --pr <ref>'); process.exit(64); }
}
const mainSha = git('rev-parse', `${mainRef}^{commit}`), prSha = git('rev-parse', `${prRef}^{commit}`);
const baseRef = opt('--base') ?? tryGit('merge-base', mainSha, prSha);

/** Lines of a reviewed file: {key, line, path?, entry?}; key = path for an entry (valid or not), the text for a comment. */
function parse(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || MARKER.test(line)) continue;
    if (line.startsWith('#')) { out.push({ key: `#${line}`, line }); continue; }
    const m = ENTRY.exec(line);
    const path = m ? m[1] : line.split(/\s+/)[0];
    out.push({ key: path, line, path, entry: m ? { path, closure: m[2], targets: m[3] ? m[3].split(',') : [], reason: m[4] } : null });
  }
  return out;
}
const byKey = rows => new Map(rows.map(r => [r.key, r]));
const fmt = e => `${e.path}  closure=${e.closure}${e.targets.length ? `  targets=${e.targets.join(',')}` : ''}  # ${e.reason}`;

const mainRows = parse(show(mainSha, REVIEWED)), prRows = parse(show(prSha, REVIEWED));
const baseRows = baseRef ? parse(show(baseRef, REVIEWED)) : [];
const workText = existsSync(join(root, REVIEWED)) ? readFileSync(join(root, REVIEWED), 'utf8') : '';
const M = byKey(mainRows), P = byKey(prRows), B = byKey(baseRows);

const sum = { added: [], fromPr: [], prefixed: [], removedByPr: [], repinned: [], dropped: [], refused: [], needsReview: [], warnings: [] };

// 1–2: main's lines, three-way merged with the PR's per key.
const merged = [];
for (const r of mainRows) {
  const p = P.get(r.key), b = B.get(r.key);
  if (!p) {
    if (b && b.line === r.line) { sum.removedByPr.push(r.key); continue; } // the PR removed it, main did not touch it
    merged.push(r); continue;
  }
  if (!b && p.line !== r.line) { merged.push(r); sum.warnings.push(`both sides added ${r.key} independently; kept main's line`); continue; }
  if (p.line === r.line || p.line === b.line) { merged.push(r); continue; } // same, or only main changed it
  if (b.line === r.line) { merged.push(p); if (p.path) sum.fromPr.push(p.path); continue; } // only the PR changed it
  // both changed: main's line, with the PR's notes around main's reason
  if (!r.entry || !p.entry || !b.entry) { merged.push(r); sum.warnings.push(`both sides changed ${r.key}; kept main's line`); continue; }
  const at = p.entry.reason.indexOf(b.entry.reason);
  if (at < 0) { merged.push(r); sum.warnings.push(`both sides changed ${r.path}; the PR's reason does not contain the base reason, kept main's (check by hand)`); continue; }
  const has = x => !x.trim() || r.entry.reason.includes(x.trim()); // main already carries it
  const before = p.entry.reason.slice(0, at), after = p.entry.reason.slice(at + b.entry.reason.length);
  const targets = p.entry.targets.join(',') !== b.entry.targets.join(',') ? p.entry.targets : r.entry.targets;
  if (targets !== r.entry.targets && r.entry.targets.join(',') !== b.entry.targets.join(',')) sum.warnings.push(`both sides changed targets of ${r.path}; took the PR's`);
  const e = { ...r.entry, targets, reason: `${has(before) ? '' : before}${r.entry.reason}${has(after) ? '' : after}` };
  merged.push({ ...r, line: fmt(e), entry: e }); sum.prefixed.push(r.path);
}
// the PR's keys main lacks: added only when the PR added them (main removing a key wins)
for (let i = 0; i < prRows.length; i++) {
  const p = prRows[i];
  if (M.has(p.key) || B.has(p.key)) continue;
  if (p.path && !p.entry) { sum.refused.push(`${p.path}  (no valid closure= on the PR side: never reviewed)`); continue; }
  let at = merged.length;
  for (let j = i - 1; j >= 0; j--) { const k = merged.findIndex(r => r.key === prRows[j].key); if (k >= 0) { at = k + 1; break; } }
  merged.splice(at, 0, p);
  if (p.path) sum.added.push(p.path);
}
// refusals: paths typed into the working-tree file (the PR's lines without a valid closure were refused above)
const kept = merged;
for (const w of parse(workText)) if (w.path && !P.has(w.key) && !M.has(w.key)) sum.refused.push(`${w.path}  (only in the working-tree file: in neither the PR's nor main's committed file)`);
// 4: the test file is gone
const rows = kept.filter(r => {
  if (r.path && !existsSync(join(root, r.path))) { sum.dropped.push(r.path); return false; }
  return true;
});

const writeReviewed = () => { writeFileSync(join(root, REVIEWED), rows.map(r => r.line).join('\n') + '\n'); };
writeReviewed();

// 5: the generated list; unresolvable conflict markers → main's copy plus the PR's own guard lines
const listPath = join(root, LIST);
if (existsSync(listPath) && readFileSync(listPath, 'utf8').split('\n').some(l => MARKER.test(l))) {
  const guard = t => t.includes('# seen by the guard') ? t.slice(t.indexOf('# seen by the guard')).split('\n').slice(1).filter(l => l && !l.startsWith('#')) : [];
  const mainList = show(mainSha, LIST), extra = guard(show(prSha, LIST)).filter(l => !guard(mainList).includes(l));
  writeFileSync(listPath, mainList.replace(/\n?$/, '\n') + extra.map(l => `${l}\n`).join(''));
}

const scan = args => spawnSync(process.execPath, [scanner, ...args], { cwd: root, encoding: 'utf8' });
// 3: stale entries, as the scanner reports them, re-pinned with --digest
const shortSha = mainSha.slice(0, 9);
const note = `[${new Date().toISOString().slice(0, 10)} re-pin on merge of origin/main ${shortSha}; merged-tree closure]`;
const first = scan(['--check']);
const stale = new Set([...first.stderr.matchAll(/stale review \(what it read changed; review again\): (\S+)/g)].map(m => m[1]));
for (const m of first.stderr.matchAll(/target not found \(([^)]*)\): (\S+)/g)) sum.needsReview.push(`${m[2]}  (targets gone: ${m[1]})`);
for (const r of rows) {
  if (!r.entry || !stale.has(r.path)) continue;
  const gone = r.entry.targets.filter(t => !existsSync(join(root, t)));
  if (gone.length) { sum.needsReview.push(`${r.path}  (targets gone: ${gone.join(', ')})`); continue; }
  const d = scan(['--digest', r.path, ...r.entry.targets]);
  const m = /^closure=([0-9a-f]{64})/.exec(d.stdout);
  if (d.status !== 0 || !m) { sum.needsReview.push(`${r.path}  (--digest failed: ${d.stderr.trim()})`); continue; }
  r.entry = { ...r.entry, closure: m[1], reason: r.entry.reason.startsWith(note) ? r.entry.reason : `${note} ${r.entry.reason}` };
  r.line = fmt(r.entry);
  sum.repinned.push(r.path);
}
writeReviewed();
// 5 (cont.) + 6: rewrite the generated list, then the check
scan([]);
const check = scan(['--check']);

const show2 = (title, xs) => xs.length && console.log(`${title} (${xs.length}):\n${xs.map(x => `  ${x}`).join('\n')}`);
console.log(`repin-node-key-reviewed: main ${shortSha}, PR ${prSha.slice(0, 9)}, base ${baseRef ? baseRef.slice(0, 9) : 'none'}`);
show2('added (the PR\'s own new entries)', sum.added);
show2('taken from the PR (only the PR changed them)', sum.fromPr);
show2('both changed (main\'s line + the PR\'s reason notes)', sum.prefixed);
show2('removed (the PR removed them)', sum.removedByPr);
show2('re-pinned (stale on the merged tree)', sum.repinned);
show2('dropped (test file gone)', sum.dropped);
show2('warnings', sum.warnings);
show2('NEEDS REVIEW (not re-pinned)', sum.needsReview);
show2('REFUSED (never reviewed; a call-path review must write the line by hand)', sum.refused);
console.log(`totals: added ${sum.added.length}, re-pinned ${sum.repinned.length}, dropped ${sum.dropped.length}, refused ${sum.refused.length}`);
if (check.status !== 0) {
  console.error(`scan-node-key-tests.mjs --check exited ${check.status}:\n${check.stderr.trim()}`);
  process.exit(check.status || 1);
}
console.log(`scan-node-key-tests.mjs --check: 0 (${check.stdout.trim()})`);
if (sum.refused.length || sum.needsReview.length) process.exit(2);
