// Living map (workstream 07): put ONE rewrite of a module of web/frontier to a set of test files — in memory, by the
// loader hook of feed-mutants (feed-mutants-load.mjs: FEED_MUTANT_FILE, _FIND, _PUT; no file is changed) — and say
// what the run says of the tests. The machinery of unseal-mutants.mjs, for the lists of rewrites written after it
// (afar-mutants.mjs). unseal-mutants.mjs keeps its own copy: it is left as the checks of 2026-11-23 knew it.
//
// What the verdicts mean (the history of each is in the head of unseal-mutants.mjs):
//   CAUGHT      at least one test failed, every failure is a failed ASSERTION of a named test (the runner's own
//               words: code ERR_ASSERTION, name AssertionError), every file ran all of its tests, and the page warned
//               of nothing it had caught: a test says something the rewrite makes untrue.
//   MISSED      every test of every file ran and passed.
//   NO VERDICT  the run says nothing of what the tests hold: a file did not load; a test failed by something that is
//               no assertion (the rewrite throws where the tests call it); a file ran fewer tests than it has; a file
//               did not end in time; or the page itself caught a throw and warned of it ("fx painter:", "fx:",
//               "living map:").
//   STALE       the text to replace is not in the file exactly once (not run).
// What this does NOT see: a throw the page swallows without a word (such a rewrite is judged by what the tests see
// of an empty picture); and whether a rewrite that is MISSED matters to a player — that is for a person to say.
//
// Each run is started through run-group.mjs, so that nothing it starts outlives this process (that file's head says
// what can still be left). Keys: the tests are run under the guard that refuses key operations, as always.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../../..');
export const FRONTIER = 'permutation-server/web/frontier/';
const GUARD = './permutation-gateway/screens/codex/no-key-node.mjs', HOOK = './permutation-gateway/screens/livingmap/feed-mutants-hook.mjs', GROUP = './permutation-gateway/screens/livingmap/run-group.mjs';

/** The runners that are running, by the id of each one's process group; `stopGroup` ends a runner and every process it started. */
const RUNNING = new Set();
function stopGroup(pid) {
  try { process.kill(-pid, 'SIGKILL'); } catch { /* the group has ended */ }
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGALRM', 'SIGQUIT']) process.on(signal, () => { for (const pid of RUNNING) stopGroup(pid); process.exit(130); });
process.on('exit', () => { for (const pid of RUNNING) stopGroup(pid); });

/**
 * A runner for the test files `tests` (`[[label, repo-relative path], …]`), each given `cap` seconds:
 *   stands()      → null when every file passes as it stands, runs at least one test and warns of nothing; else a
 *                   sentence that says which does not (no rewrite can be judged then). Fills `whole`.
 *   verdictOf(m)  → `{verdict, by: [labels of the files that failed], first: the first failed test's title, why}` for
 *                   the rewrite `m` = `{file (of web/frontier), find, put, cap?}`.
 *   whole         Map label → how many tests the file runs as it stands.
 */
export function runner(tests, { cap = 180 } = {}) {
  const whole = new Map();
  /** One run of one test file, with the rewrite `m` or as the file stands. */
  function run(test, m = null, secs = cap) {
    const env = { ...process.env };
    for (const k of ['FEED_MUTANT_FILE', 'FEED_MUTANT_FIND', 'FEED_MUTANT_PUT', 'FEED_MUTANT_AT', 'FEED_MUTANT_REV']) delete env[k];
    if (m) Object.assign(env, { FEED_MUTANT_FILE: m.file, FEED_MUTANT_FIND: JSON.stringify(m.find), FEED_MUTANT_PUT: JSON.stringify(m.put) });
    return new Promise(done => {
      const child = spawn(process.execPath, ['--import', GUARD, GROUP, String(secs + 5), String(process.pid), process.execPath, '--import', GUARD, ...(m ? ['--import', HOOK] : []), '--test', '--test-reporter=tap', test], { cwd: ROOT, env, detached: true });
      let out = '', late = false;
      RUNNING.add(child.pid);
      const stop = setTimeout(() => { late = true; stopGroup(child.pid); }, secs * 1000);
      child.stdout.on('data', d => { out += d; });
      child.stderr.on('data', d => { out += d; });
      child.on('close', status => {
        clearTimeout(stop);
        stopGroup(child.pid);
        RUNNING.delete(child.pid);
        const lines = out.split('\n'), failed = [];
        for (let i = 0; i < lines.length; i++) {
          const hit = /^not ok \d+ - (.*)$/.exec(lines[i]);
          if (!hit) continue;
          // (its report: the lines up to the next test's)
          let code = '', name = '';
          for (let j = i + 1; j < lines.length && !/^(ok|not ok) \d+ - |^1\.\.\d+|^# /.test(lines[j]); j++) {
            code ||= /^ {2}code: '?([A-Z_]+)'?$/.exec(lines[j])?.[1] ?? '';
            name ||= /^ {2}name: '?(\w+)'?$/.exec(lines[j])?.[1] ?? '';
          }
          failed.push({ title: hit[1], assertion: code === 'ERR_ASSERTION' && name === 'AssertionError', file: hit[1].endsWith(path.basename(test)) });
        }
        // (the runner's own count is the LAST such line: it ends its report with it, after anything a test file printed)
        const counts = [...out.matchAll(/^# tests (\d+)$/gm)];
        done({ ok: status === 0 && !late, tests: Number(counts[counts.length - 1]?.[1] ?? -1), failed, warned: /^(# )?(fx painter:|fx:|living map:)/m.exec(out)?.[2] ?? '', late });
      });
    });
  }
  async function stands() {
    for (const [label, test] of tests) {
      const base = await run(test);
      if (!base.ok) return `the ${label} file does not pass as it stands: ${base.late ? `it did not end in ${cap} s` : base.failed.map(f => f.title).join(' | ') || 'it did not run'}`;
      if (!(base.tests > 0) || base.warned) return `the ${label} file passes, but ${base.warned ? `the page warns of a throw it caught ("${base.warned}")` : 'the runner does not say how many tests it ran'}: no rewrite can be judged by it`;
      whole.set(label, base.tests);
    }
    return null;
  }
  async function verdictOf(m) {
    const src = readFileSync(path.join(ROOT, FRONTIER, m.file), 'utf8'), n = src.split(m.find).length - 1;
    if (n !== 1) return { verdict: 'STALE', by: [], first: '', why: `its text is in the file ${n} times` };
    const secs = m.cap ?? cap;
    const got = await Promise.all(tests.map(async ([label, test]) => ({ label, ...await run(test, m, secs) })));
    const red = got.filter(g => !g.ok), fails = red.flatMap(g => g.failed.map(f => ({ ...f, label: g.label })));
    const names = list => [...new Set(list.map(g => g.label))].join(' + '), none = why => ({ verdict: 'NO VERDICT', by: red.map(g => g.label), first: fails.find(f => !f.file && !f.assertion)?.title ?? '', why });
    const late = got.filter(g => g.late), gone = fails.filter(f => f.file), unread = red.filter(g => !g.failed.length && !g.late);
    if (late.length) return none(`${names(late)} did not end in ${secs} s`);
    if (gone.length || unread.length) return none(`${names([...gone, ...unread])} did not load or run`);
    if (fails.some(f => !f.assertion)) return none(`a test of ${names(fails.filter(f => !f.assertion))} failed by something that is no assertion`);
    // (a file that ended well, or by assertions alone, and yet did not run all its tests: it ended early)
    const short = got.filter(g => g.tests !== whole.get(g.label));
    if (short.length) return none(`${short.map(g => `${g.label} ran ${g.tests < 0 ? 'no count of' : g.tests} of its ${whole.get(g.label)} tests`).join(', ')}`);
    const warned = got.filter(g => g.warned);
    if (warned.length) return none(`the page caught a throw and went on (${warned.map(g => `${g.label}: "${g.warned}"`).join(', ')})`);
    if (!red.length) return { verdict: 'MISSED', by: [], first: '', why: '' };
    return { verdict: 'CAUGHT', by: red.map(g => g.label), first: fails[0].title, why: '' };
  }
  return { stands, verdictOf, whole };
}
