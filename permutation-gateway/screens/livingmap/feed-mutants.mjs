// Living map (workstream 07): do the notice tests catch a rewrite of web/frontier/hud/feed.mjs?
//
// An independent reader found, on 2026-11-22, three rewrites of that file that passed every test of the first change
// (a march's line waits for its turn's record). This runs web-frontier-feed-await-record.test.mjs against each
// rewrite of the list below — made IN MEMORY by a loader hook (feed-mutants-load.mjs): no file is changed — and
// says for each whether a test failed (CAUGHT) or none did (MISSED). The first row is the file as it stands.
// With --rev it runs the tests against the file of an earlier revision instead (git show: a read).
//
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs                 (from the worktree's root; exit 1 when a rewrite is MISSED)
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs --rev e912ac814  (the first change: 8 of the 13 tests fail)
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs --rev 18082d410  (before both changes: all 13 fail)
//
// Keys: the tests are run under the guard that refuses key operations (screens/codex/no-key-node.mjs), as always.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const TEST = 'permutation-gateway/test/web-frontier-feed-await-record.test.mjs';
const args = process.argv.slice(2), rev = args.includes('--rev') ? args[args.indexOf('--rev') + 1] : null;

// [what the rewrite does, the exact text of hud/feed.mjs it replaces, the replacement]
const MUTANTS = [
  ['the record that is not a second notice, matched without the arrival turn (found 2026-11-22)',
    'm.told && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b', 'm.told && m.dest && m.dest.p === p && m.dest.q === q'],
  ['a wait that keeps the reading it began with: two looks under one new reading count as two (found 2026-11-22)',
    'wait: { read, reads }, told: null };', 'wait: { read: since.read, reads }, told: null };'],
  ['a record counted only in a province of the viewer\'s own (found 2026-11-22)',
    'const n = dest ? fights.get(`${dest.p},${dest.q},${arrive}`) : undefined', 'const n = dest && clashes.has(`${dest.p},${dest.q},${arrive}`) ? fights.get(`${dest.p},${dest.q},${arrive}`) : undefined'],
  ['a reading that did not come is counted',
    '(since.read === read || read.ok === false ? 0 : 1)', '(since.read === read ? 0 : 1)'],
  ['nothing is kept of a march that has left the list',
    "if (marches.has(k) || !(was.wait || was.told === 'unread')) continue;", 'continue;'],
  ['a march that has left the list is kept only while it waits (not for the second look)',
    "if (marches.has(k) || !(was.wait || was.told === 'unread')) continue;", 'if (marches.has(k) || !was.wait) continue;'],
  ['what is owed is carried to another viewer or world',
    'if (prev && (prev.who ?? null) === who) for', 'if (prev) for'],
  ['the wait ends when the facts say "not resolved" again',
    "if (cur !== 'resolved' && !rec && !(same && was.wait)) return", "if (cur !== 'resolved' && !rec) return"],
  ['the record does not resolve the march',
    "if (cur !== 'resolved' && !rec && !(same && was.wait)) return", "if (cur !== 'resolved' && !(same && was.wait)) return"],
  ['one reading more is waited for',
    'if (reads < AWAIT_RECORD_READS) return', 'if (reads <= AWAIT_RECORD_READS) return'],
  ['the second line is made also when the record says there was a fight',
    "was.told === 'unread' && m.told === 'quiet' && d", "was.told === 'unread' && m.told !== 'unread' && d"],
  ['no second line',
    "was.told === 'unread' && m.told === 'quiet' && d", 'false && d'],
  ['the second line under the first line\'s id',
    'id: `rq:${k}:${m.bell}`', 'id: `rs:${k}`'],
  ['a line made without the record never learns what the record says',
    "told: was.told === 'unread' && rec ? recordSays(n) : was.told ?? null", 'told: was.told ?? null'],
  ['a fight and "nobody fought" swapped',
    "n > 0 ? 'fought' : 'quiet'", "n > 0 ? 'quiet' : 'fought'"],
  ['the turn limit of the first change, back: the wait ends when the turn has changed',
    'if (reads < AWAIT_RECORD_READS) return { pipeline: was.pipeline ?? null, wait: { read, reads }, told: null };',
    'if (reads < AWAIT_RECORD_READS && (since.turn ?? FS.nowBell) === FS.nowBell) return { pipeline: was.pipeline ?? null, wait: { read, reads, turn: since.turn ?? FS.nowBell }, told: null };'],
  ['a march the page first sees resolved by its record is left unresolved (and told later, as news)',
    "if (!same) return { pipeline: 'resolved', wait: null, told: null };", "if (!same) return { pipeline: cur, wait: null, told: null };"],
];

function run(env) {
  const r = spawnSync(process.execPath, ['--import', './permutation-gateway/screens/codex/no-key-node.mjs', '--import', path.join(here, 'feed-mutants-hook.mjs'), '--test', TEST], { cwd: root, env, encoding: 'utf8' });
  const out = `${r.stdout}\n${r.stderr}`;
  return { pass: Number(/^# pass (\d+)/m.exec(out)?.[1] ?? -1), fail: Number(/^# fail (\d+)/m.exec(out)?.[1] ?? -1),
    failed: [...out.matchAll(/^not ok \d+ - (.*)$/gm)].map(m => m[1]), broken: /feed-mutants: [^\n]*/.exec(out)?.[0] ?? null };
}
const clean = () => { const env = { ...process.env }; for (const k of ['FEED_MUTANT_FIND', 'FEED_MUTANT_PUT', 'FEED_MUTANT_REV']) delete env[k]; return env; };

if (rev) {
  const r = run({ ...clean(), FEED_MUTANT_REV: rev });
  console.log(`hud/feed.mjs of ${rev}: pass ${r.pass}, fail ${r.fail}`);
  for (const t of r.failed) console.log(`  not ok  ${t}`);
  process.exit(0);
}
const base = run(clean());
console.log(`the file as it stands: pass ${base.pass}, fail ${base.fail}`);
let missed = base.fail === 0 && base.pass > 0 ? 0 : 1;
MUTANTS.forEach(([name, find, put], i) => {
  const r = run({ ...clean(), FEED_MUTANT_FIND: JSON.stringify(find), FEED_MUTANT_PUT: JSON.stringify(put) });
  const verdict = r.broken ? 'BROKEN' : r.fail > 0 ? 'CAUGHT' : 'MISSED';
  if (verdict !== 'CAUGHT') missed++;
  console.log(`${verdict}  ${i + 1}. ${name}: pass ${r.pass}, fail ${r.fail}${r.broken ? `  (${r.broken})` : ''}`);
});
console.log(missed ? `\n${missed} not caught` : `\nall ${MUTANTS.length} rewrites are caught`);
process.exit(missed ? 1 : 0);
