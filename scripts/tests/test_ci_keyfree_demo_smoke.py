#!/usr/bin/env python3
"""scripts/ci/check-ci-keyfree.py: the walletless demo smoke rule (#309, Q-FDW-1 = B; test-gaps-10).

  python3 scripts/tests/test_ci_keyfree_demo_smoke.py      (needs PyYAML, as the checker does; not -I: CI installs it
                                                          with pip --user, which -I would hide)

finish-pr309 N6 proved this rule by hand: `--act` and `npm run smoke` lines were added to the ci.yml step and the checker
exited 1. Here every case is a small workflow file in a temp dir, and the real checker runs on it (no key, no network,
no browser). The three `gap` cases (D-test-gaps-10-1) were lines that DO run a signing smoke but passed the checker; they
were `expectedFailure` until Q-TG10-1 = a (r0ze 2026-11-28 19:45) hardened the checker (fix-tg10) and now pass, with the
fix-tg10 forms below them (same-line other command, variable indirection, `$(…)`, npm flags before `--`).
"""
import atexit, os, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHECKER = os.path.join(ROOT, 'scripts', 'ci', 'check-ci-keyfree.py')
TMP = tempfile.mkdtemp(prefix='ci-keyfree-test-')
ROOTS = []                                             # fake trees (SmokeImporterRule)
atexit.register(lambda: [shutil.rmtree(d, ignore_errors=True) for d in [TMP, *ROOTS]])   # guard-docs: nothing is left in $TMPDIR
APPROVED_IF = "github.event_name == 'workflow_dispatch' && inputs.key_tests == 'approved'"


def workflow(run, job='walletless-demo', job_if=None, step_name='smoke'):
    lines = ['on: [push, pull_request]', 'jobs:', f'  {job}:', '    runs-on: ubuntu-24.04']
    if job_if:
        lines.append(f'    if: "{job_if}"')
    lines += ['    steps:', f'      - name: {step_name}', '        run: |']
    lines += ['          ' + l for l in run.split('\n')]
    path = os.path.join(TMP, f'w{len(os.listdir(TMP))}.yml')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    return path


def check(*paths):
    p = subprocess.run([sys.executable, CHECKER, *paths], capture_output=True, text=True, timeout=60)
    return p.returncode, p.stdout + p.stderr


class DemoSmokeRule(unittest.TestCase):
    def assertRefused(self, run, **kw):
        code, out = check(workflow(run, **kw))
        self.assertEqual(code, 1, out)
        self.assertIn('demo smoke without --pre-join', out)

    def assertAllowed(self, run, **kw):
        code, out = check(workflow(run, **kw))
        self.assertEqual(code, 0, out)

    def test_the_real_workflows_pass(self):
        code, out = check(os.path.join(ROOT, '.github/workflows/ci.yml'), os.path.join(ROOT, '.github/workflows/pages-demo.yml'))
        self.assertEqual(code, 0, out)

    def test_pre_join_lines_are_allowed(self):
        self.assertAllowed('node smoke.mjs --dir dist-pages --origin "$ORIGIN" --prefix "$BASE" --path "$entry" --lang "$lang" $view --pre-join')
        # a flag followed straight by `;` is --pre-join too (D-test-gaps-10-3 was a false refusal; fix-tg10 cuts at `;`)
        self.assertAllowed("for v in '' --mobile; do node smoke.mjs --pre-join $v; done")
        self.assertAllowed("for v in '' --mobile; do node smoke.mjs $v --pre-join; done")
        # the real ci.yml loop shape, continued over lines, a quoted name, a trailing comment after the flag
        self.assertAllowed('for v in \'\' --mobile; do\n  node smoke.mjs --dir dist-pages \\\n    --lang en $v --pre-join\ndone')
        self.assertAllowed('node "smoke.mjs" --pre-join  # the PR run')
        self.assertAllowed('npm run smoke -- --pre-join')
        self.assertAllowed('node smoke.mjs --pre-join --camps --mobile')
        self.assertAllowed('node ./smoke.mjs --pre-join --mobile')
        # a comment line naming the smoke runs nothing
        self.assertAllowed('# node smoke.mjs --act\nnode build.mjs')

    def test_signing_runs_are_refused_N6(self):
        for run in ['node smoke.mjs --lang en',                       # joins: a session key, signed orders
                    'node smoke.mjs --pre-join --act',                  # N6
                    'node smoke.mjs --loop --pre-join',
                    'node permutation-gateway/demo/smoke.mjs --act',
                    'npm run smoke',                                    # N6
                    'node smoke.mjs --pre-join --claim',                # #306 --claim needs a joined player (D-verify-pr315-1)
                    "node 'smoke.mjs' --lang en",
                    'node "./demo/smoke.mjs" --pre-join "--act"',
                    'node smoke-save.mjs --lang en',                    # joins and signs; it has no --pre-join
                    'node smoke-save.mjs --pre-join --act',
                    'node build.mjs\nnode smoke.mjs --pre-join\nnode smoke.mjs --act']:
            with self.subTest(run=run):
                self.assertRefused(run)
                # the command itself is named (not only the step-wide --act/--loop/--claim scan below)
                self.assertNotIn('set elsewhere in the step', check(workflow(run))[1])

    def test_every_offending_line_is_named(self):
        code, out = check(workflow('node smoke.mjs --act\nnode smoke.mjs --pre-join\nnpm run smoke'))
        self.assertEqual(code, 1)
        self.assertIn('2 key-using step(s)', out)

    def test_only_key_tests_may_sign(self):
        # the manual key-tests job (exactly the approved condition) may run the full smoke
        self.assertAllowed('node smoke.mjs --lang en --loop', job='key-tests', job_if=APPROVED_IF)
        # any other job, even with the same condition, may not
        self.assertRefused('node smoke.mjs --lang en --loop', job='demo-full', job_if=APPROVED_IF)
        # a key-tests job without the exact condition is refused on its own
        code, out = check(workflow('node smoke.mjs --pre-join', job='key-tests'))
        self.assertEqual(code, 1, out)
        self.assertIn('job key-tests must have exactly', out)

    # ---- D-test-gaps-10-1: lines that run a signing smoke and passed the checker before fix-tg10 (Q-TG10-1 = a)

    def test_gap_backslash_continuation_hides_act(self):
        # the shell runs `node smoke.mjs --pre-join --act`; the checker used to read the two lines apart
        self.assertRefused('node smoke.mjs --pre-join \\\n  --act')
        self.assertRefused('node smoke.mjs --lang en \\\n  --act \\\n  --pre-join')
        # and a safe run continued over lines is one command (--pre-join on the next line reaches smoke.mjs)
        self.assertAllowed('node smoke.mjs --lang en \\\n  --pre-join')

    def test_gap_quoted_script_name(self):
        self.assertRefused('node "smoke.mjs" --act')
        self.assertRefused('node "permutation-gateway/demo/smoke.mjs" --lang en')

    def test_gap_pre_join_only_in_a_trailing_comment(self):
        self.assertRefused('node smoke.mjs --lang en # --pre-join')
        self.assertRefused('node smoke.mjs --lang en #--pre-join')
        # a `#` inside a word or quotes is not a comment
        self.assertAllowed('node smoke.mjs --path "a#b" --pre-join')

    # ---- verify-pr323: package.json's `smoke` script through a runner the name regex did not see

    def test_smoke_script_through_other_runners(self):
        for run in ['npm --prefix permutation-gateway/demo run smoke',   # npm options before `run`
                    'npm run --silent smoke',                            # ... or between `run` and the name
                    'npm rum smoke',                                     # npm's run aliases
                    'node --run smoke -- --pre-join',                    # Node 22+ runs package.json scripts
                    'node --run=smoke',
                    'pnpm smoke --pre-join', 'pnpm -C permutation-gateway/demo smoke',
                    'yarn smoke --pre-join', 'yarn run smoke', 'bun run smoke']:
            with self.subTest(run=run):
                self.assertRefused(run)
        # npm with options is still fine when --pre-join comes after `--`; words that only say "smoke" are not runs
        self.assertAllowed('npm --prefix permutation-gateway/demo run smoke -- --pre-join')
        self.assertAllowed('npm run --silent smoke -- --pre-join')
        self.assertAllowed('echo smoke\ncargo test smoke\nnpm ci && npm run build')

    # ---- fix-tg10's own bad forms

    def test_flag_in_another_command_on_the_same_line(self):
        # the old line-wide search saw --pre-join; the shell runs the smoke without it
        self.assertRefused('node smoke.mjs --lang en; echo --pre-join')
        self.assertRefused('node smoke.mjs --lang en && echo --pre-join')
        self.assertRefused('node smoke.mjs --lang en | tee log --pre-join')

    def test_variable_and_env_indirection(self):
        self.assertRefused('F=--act; node smoke.mjs --pre-join $F')
        self.assertRefused("for v in '' --act; do node smoke.mjs --pre-join $v; done")
        self.assertRefused('S=smoke.mjs\nnode $S --lang en')                        # the name through a variable
        code, out = check(workflow_env('node smoke.mjs --pre-join $EXTRA', step_env={'EXTRA': '--loop'}))
        self.assertEqual(code, 1, out); self.assertIn('set elsewhere in the step or its env', out)
        code, out = check(workflow_env('node smoke.mjs --pre-join $EXTRA', job_env={'EXTRA': '--act'}))
        self.assertEqual(code, 1, out)
        code, out = check(workflow_env('node smoke.mjs --pre-join $EXTRA', wf_env={'EXTRA': '--claim'}))
        self.assertEqual(code, 1, out)
        # an env without a signing flag is fine (ci.yml's BASE / ORIGIN / LIVE_URL)
        code, out = check(workflow_env('node smoke.mjs --pre-join --origin "$ORIGIN"', step_env={'ORIGIN': 'https://x.github.io'}))
        self.assertEqual(code, 0, out)

    def test_words_the_checker_cannot_read(self):
        for run in ['node smoke.mjs --pre-join $(echo --act)',
                    'node smoke.mjs --pre-join `cat flags`',
                    'node smoke.mjs --pre-join ${{ inputs.flags }}',
                    'eval node smoke.mjs --pre-join "$X"',
                    'xargs node smoke.mjs --pre-join < flags',
                    'node smoke.mjs --pre-join "unclosed']:
            with self.subTest(run=run):
                self.assertRefused(run)

    def test_npm_flags_before_the_double_dash_go_to_npm(self):
        self.assertRefused('npm run smoke --pre-join')
        self.assertRefused('npm run-script smoke --pre-join -- --lang en')
        self.assertRefused('npm run smoke -- --pre-join --act')


def workflow_env(run, wf_env=None, job_env=None, step_env=None):
    import yaml
    wf = {'on': ['push', 'pull_request'], 'jobs': {'walletless-demo': {'runs-on': 'ubuntu-24.04', 'steps': [{'name': 'smoke', 'run': run}]}}}
    if wf_env: wf['env'] = wf_env
    if job_env: wf['jobs']['walletless-demo']['env'] = job_env
    if step_env: wf['jobs']['walletless-demo']['steps'][0]['env'] = step_env
    path = os.path.join(TMP, f'w{len(os.listdir(TMP))}.yml')
    with open(path, 'w', encoding='utf-8') as f:
        yaml.safe_dump(wf, f)
    return path


# guard-docs (owner Q-V699-1 (a), r0ze 2026-12-11 03:26): a file that IMPORTS a demo smoke*.mjs is a smoke by another
# name. Only permutation-gateway/demo/postjoin-hit-check.mjs (smoke-hit.mjs --keyless, #699) may run in a push/PR job.
def fake_root(files):
    """A small tree the checker reads instead of the repository (`--root`)."""
    root = tempfile.mkdtemp(prefix='ci-keyfree-root-')
    ROOTS.append(root)
    for rel, text in files.items():
        path = os.path.join(root, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
    return root


REAL_ENTRY = open(os.path.join(ROOT, 'permutation-gateway/demo/postjoin-hit-check.mjs'), encoding='utf-8').read()
D = 'permutation-gateway/demo/'


class SmokeImporterRule(unittest.TestCase):
    MSG = 'imports a demo smoke'

    def run_in(self, root, run):
        return check('--root', root, workflow(run))

    def assertCaught(self, root, run):
        code, out = self.run_in(root, run)
        self.assertEqual(code, 1, out)
        self.assertIn(self.MSG, out)

    def assertPasses(self, root, run):
        code, out = self.run_in(root, run)
        self.assertEqual(code, 0, out)

    def test_the_real_entry_passes_as_ci_runs_it(self):
        self.assertPasses(ROOT, 'node postjoin-hit-check.mjs --dir dist-pages --origin "$ORIGIN" --prefix "$BASE" --view 360x640,390x844 --lang en,ja')
        self.assertPasses(ROOT, 'node permutation-gateway/demo/postjoin-hit-check.mjs')
        self.assertPasses(ROOT, 'node ./postjoin-hit-check.mjs --shots shots')

    def test_the_entry_with_a_signing_flag_or_unreadable_words_fails(self):
        for run in ['node postjoin-hit-check.mjs --act',
                    'node postjoin-hit-check.mjs --lang en --loop',
                    'node postjoin-hit-check.mjs --claim',
                    'node postjoin-hit-check.mjs "--act"',
                    'node postjoin-hit-check.mjs \\\n  --act',
                    'F=--act\nnode postjoin-hit-check.mjs $F',                 # a signing flag elsewhere in the step
                    'node postjoin-hit-check.mjs $(cat flags)',
                    'node postjoin-hit-check.mjs ${{ inputs.flags }}',
                    'eval node postjoin-hit-check.mjs',
                    'X=postjoin-hit-check.mjs; node $X',                       # not the plain `node <file>` form
                    'node -e "import(\'./postjoin-hit-check.mjs\')"',
                    'node postjoin-hit-check.mjs "unclosed']:
            with self.subTest(run=run):
                self.assertCaught(ROOT, run)

    def test_a_fake_importing_file_is_caught(self):
        for body in ["await import('./smoke-hit.mjs');\n",
                     "import './smoke.mjs';\n",
                     "import { x } from './smoke-save.mjs';\n",
                     "import x, { y } from\n  \"./smoke-travelers.mjs\";\n",
                     "export * from './smoke-idle.mjs';\n",
                     "const m = require('./smoke.mjs');\n",
                     "process.argv.push('--keyless');\nawait import(`./smoke-hit.mjs`);\n"]:
            with self.subTest(body=body):
                root = fake_root({D + 'smoke-hit.mjs': '// a smoke\n', D + 'fresh-check.mjs': body})
                self.assertCaught(root, 'node fresh-check.mjs --dir dist-pages')
                self.assertCaught(root, 'node permutation-gateway/demo/fresh-check.mjs --pre-join')    # no flag makes it a smoke run
                self.assertCaught(root, 'node "fresh-check.mjs"')

    def test_a_computed_import_or_a_child_process_with_a_quoted_smoke_name_is_caught(self):
        # verify-pr710: the path is not a plain string in the import, but the smoke's name stands whole in the file
        for body in ["const S = './smoke-hit.mjs';\nawait import(S);\n",
                     "await import(new URL('./smoke-hit.mjs', import.meta.url));\n",
                     "import { join } from 'node:path';\nawait import(join(import.meta.dirname, 'smoke-hit.mjs'));\n",
                     "import { createRequire } from 'node:module';\ncreateRequire(import.meta.url)('./smoke-hit.mjs');\n",
                     "import { spawnSync } from 'node:child_process';\nspawnSync('node', ['smoke-hit.mjs'], { stdio: 'inherit' });\n"]:
            with self.subTest(body=body):
                root = fake_root({D + 'smoke-hit.mjs': '// a smoke\n', D + 'fresh-check.mjs': body})
                self.assertCaught(root, 'node fresh-check.mjs')
        # a computed import next to the pure part's name, or a child process with no smoke name, is no smoke run
        judge = open(os.path.join(ROOT, D + 'smoke-rel-judge.mjs'), encoding='utf-8').read()
        root = fake_root({D + 'smoke-rel-judge.mjs': judge, D + 'smoke-hit.mjs': '// a smoke\n',
                          D + 'a.mjs': "const J = './smoke-rel-judge.mjs';\nawait import(J);\n",
                          D + 'b.mjs': "import { spawnSync } from 'node:child_process';\nspawnSync('node', ['serve.mjs']);\n"})
        self.assertPasses(root, 'node a.mjs')
        self.assertPasses(root, 'node b.mjs')

    def test_the_same_shape_under_another_name_is_caught(self):
        # #699's own file, copied: the name is what the allowance reads, the content is what makes it a smoke
        root = fake_root({D + 'smoke-hit.mjs': '// a smoke\n', D + 'postjoin-hit-check.mjs': REAL_ENTRY, D + 'postjoin-hit-check2.mjs': REAL_ENTRY,
                          'scripts/postjoin-hit-check.mjs': "import '../permutation-gateway/demo/smoke.mjs';\n"})
        self.assertCaught(root, 'node postjoin-hit-check2.mjs')
        # the allowed name in another directory is another file: the name alone is refused when two files carry it
        self.assertCaught(root, 'node postjoin-hit-check.mjs')

    def test_an_importer_of_an_importer_is_caught(self):
        root = fake_root({D + 'smoke-hit.mjs': '// a smoke\n', D + 'postjoin-hit-check.mjs': REAL_ENTRY,
                          D + 'wrap.mjs': "import './postjoin-hit-check.mjs';\n", 'scripts/outer.mjs': "await import('../permutation-gateway/demo/wrap.mjs');\n",
                          D + 'loop-a.mjs': "import './loop-b.mjs';\n", D + 'loop-b.mjs': "import './loop-a.mjs';\nimport './smoke.mjs';\n"})
        self.assertPasses(root, 'node postjoin-hit-check.mjs')
        for run in ['node wrap.mjs', 'node scripts/outer.mjs', 'node loop-a.mjs', 'node wr*.mjs', 'node {wrap,x}.mjs']:
            with self.subTest(run=run):
                self.assertCaught(root, run)

    def test_the_allowed_entry_must_keep_its_shape(self):
        # the allowance is for `smoke-hit.mjs --keyless and nothing else`: another smoke, or no --keyless, is refused
        for body in [REAL_ENTRY.replace("process.argv.push('--keyless');", ''),
                     REAL_ENTRY.replace('./smoke-hit.mjs', './smoke.mjs'),
                     REAL_ENTRY + "await import('./smoke-save.mjs');\n",
                     # verify-pr710: the shape is the last two lines, whole — the push in a comment, the push undone on
                     # its line, or a child process after it, is not the approved file
                     REAL_ENTRY.replace("process.argv.push('--keyless');", "// process.argv.push('--keyless');"),
                     REAL_ENTRY.replace("process.argv.push('--keyless');", "process.argv.push('--keyless'); process.argv.pop();"),
                     "import { spawnSync } from 'node:child_process';\nspawnSync('node', ['smoke.mjs', '--act']);\n" + REAL_ENTRY]:
            with self.subTest(body=body[-120:]):
                root = fake_root({D + 'smoke-hit.mjs': '// a smoke\n', D + 'postjoin-hit-check.mjs': body})
                self.assertCaught(root, 'node postjoin-hit-check.mjs')

    def test_files_that_import_no_smoke_are_not_smokes(self):
        # #658's postjoin-landing-check.mjs imports playwright-core, node:*, ./serve.mjs and scripts/browser/muted.mjs —
        # no smoke — so it needs no listing; a file that only NAMES a smoke in text or a comment is no importer either
        self.assertPasses(ROOT, 'node postjoin-landing-check.mjs --dir dist-pages --origin "$ORIGIN" --prefix "$BASE" --lang en,ja')
        root = fake_root({D + 'smoke-hit.mjs': '// a smoke\n', D + 'reader.mjs': "// see smoke-hit.mjs\nconst t = readFileSync('smoke-hit.mjs', 'utf8');\n",
                          D + 'serve.mjs': 'export const TYPES = {};\n', D + 'uses-serve.mjs': "import { TYPES } from './serve.mjs';\n"})
        self.assertPasses(root, 'node reader.mjs')
        self.assertPasses(root, 'node uses-serve.mjs --act')
        self.assertPasses(root, 'node not-in-the-tree.mjs')

    def test_the_one_pure_part_named_smoke_is_no_smoke_while_it_stays_pure(self):
        # smoke-rel-judge.mjs (smoke.mjs's Relations judge, no import, no process) is imported by a key-free Node test
        judge = open(os.path.join(ROOT, D + 'smoke-rel-judge.mjs'), encoding='utf-8').read()
        t = "import { judgeRelations } from '../demo/smoke-rel-judge.mjs';\n"
        root = fake_root({D + 'smoke-rel-judge.mjs': judge, 'permutation-gateway/test/judge.test.mjs': t})
        self.assertPasses(root, 'node --test test/judge.test.mjs')
        self.assertPasses(root, "scripts/ci/node-keyfree.sh permutation-gateway 'test/*.test.mjs'")
        # (verify-pr710: a re-export has no word `import`; crypto and fetch are bare globals in Node)
        for extra in ["import { chromium } from 'playwright-core';\n", "const { argv } = process;\n", "await globalThis.crypto.subtle.sign('Ed25519', k, d);\n",
                      "export * from './smoke-hit.mjs';\n", "export { TYPES } from \"./serve.mjs\";\n",
                      "await crypto.subtle.generateKey('Ed25519', true, ['sign']);\n", "await fetch('http://127.0.0.1:1/');\n"]:
            with self.subTest(extra=extra):
                root = fake_root({D + 'smoke-rel-judge.mjs': judge + extra, 'permutation-gateway/test/judge.test.mjs': t})
                self.assertCaught(root, 'node --test test/judge.test.mjs')
                self.assertCaught(root, "scripts/ci/node-keyfree.sh permutation-gateway 'test/*.test.mjs'")
        # the same name in another directory, and another smoke-*.mjs without imports, are not on the list
        root = fake_root({'scripts/smoke-rel-judge.mjs': judge, 'scripts/x.test.mjs': "import './smoke-rel-judge.mjs';\n",
                          D + 'smoke-pure.mjs': 'export const A = 1;\n', D + 'y.test.mjs': "import './smoke-pure.mjs';\n"})
        self.assertCaught(root, 'node --test scripts/x.test.mjs')
        self.assertCaught(root, 'node --test y.test.mjs')

    def test_the_importers_in_the_repository_are_exactly_the_allowed_entry(self):
        # every tracked script: the only file whose imports reach a demo smoke is #699's entry (a new one fails here first)
        p = subprocess.run([sys.executable, CHECKER, '--list-smoke-importers'], capture_output=True, text=True, timeout=120)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        self.assertEqual(p.stdout.split(), ['permutation-gateway/demo/postjoin-hit-check.mjs'], p.stdout + p.stderr)


if __name__ == '__main__':
    unittest.main(verbosity=2)
