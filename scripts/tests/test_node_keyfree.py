#!/usr/bin/env python3
"""scripts/ci/node-keyfree.sh and scripts/ci/no-keys-guard.mjs: a run without a list of tests is refused, and what a test
file leaves in the temp folder goes with it (launch-lane7).

  python3 -I scripts/tests/test_node_keyfree.py

`node --test` with nothing after it runs every test it can find, the ones with keys and the ones that open a world's ports
too; a macOS `split` that made no part files did that twice in one day (2026-12-25). The real script and the real guard run
here on a small tree of their own in a temp dir (three tests that write down that they ran; the scan is a stub that passes,
its own tests are scripts/ci/scan-node-key-tests.test.mjs). No key, no network.
"""
import os, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
NODE = shutil.which('node')


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


class NoList(unittest.TestCase):
    def setUp(self):
        self.tree = tempfile.mkdtemp(prefix='node-keyfree-test-')
        self.addCleanup(shutil.rmtree, self.tree, True)
        self.pkg = os.path.join(self.tree, 'pkg')
        ci = os.path.join(self.tree, 'scripts', 'ci')
        self.guard = os.path.join(ci, 'no-keys-guard.mjs')
        write(os.path.join(ci, 'scan-node-key-tests.mjs'), '')
        write(os.path.join(ci, 'node-key-tests.txt'), 'pkg/test/listed.test.mjs\n')
        for f in ('node-keyfree.sh', 'no-keys-guard.mjs'):
            shutil.copy(os.path.join(ROOT, 'scripts', 'ci', f), ci)
        for n in ('a', 'b', 'listed'):                 # (each says that it ran, before its test)
            self.add_file(n, f"test('{n}', () => {{}});\n")

    def add_file(self, name, body):
        write(os.path.join(self.pkg, 'test', f'{name}.test.mjs'), "import { test } from 'node:test';\nimport { appendFileSync } from 'node:fs';\n"
              f"appendFileSync('ran.txt', '{name} ');\n{body}")

    def env(self, **more):
        return {**{k: v for k, v in os.environ.items() if k not in ('NODE_TEST_CONTEXT', 'NODE_OPTIONS', 'WYLLS_TEST_TMP', 'WYLLS_KEEP_TEST_TMP')}, **more}

    def run_in_pkg(self, *args, **more):
        """-> (exit code, what it said, which files ran)"""
        env = self.env(**more)
        p = subprocess.run(args, cwd=self.pkg, env=env, capture_output=True, text=True, timeout=60)
        ran = os.path.join(self.pkg, 'ran.txt')
        names = open(ran, encoding='utf-8').read().split() if os.path.exists(ran) else []
        if names:
            os.remove(ran)
        return p.returncode, p.stdout + p.stderr, ' '.join(sorted(names))

    def keyfree(self, *patterns, **more):
        return self.run_in_pkg('bash', os.path.join(self.tree, 'scripts', 'ci', 'node-keyfree.sh'), 'pkg', *patterns, **more)

    # ---------------------------------------------------------------- the guard
    def test_guard_lets_the_files_of_a_list_run(self):
        code, said, ran = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'test/a.test.mjs', 'test/b.test.mjs')
        self.assertEqual((code, ran), (0, 'a b'), said)

    def test_guard_lets_a_test_start_others(self):
        # (a worker loads the guard again, with a file of its own in process.argv and the runner as its parent process:
        #  web-frontier-room-guest-drop.test.mjs plays each browser of a room in a worker)
        write(os.path.join(self.pkg, 'test', 'view.mjs'), "import { appendFileSync } from 'node:fs';\nappendFileSync('ran.txt', 'view ');\n")
        for how, start in (('worker', "new (await import('node:worker_threads')).Worker(new URL('./view.mjs', import.meta.url))"),
                           ('fork', "(await import('node:child_process')).fork(new URL('./view.mjs', import.meta.url))"),
                           ('spawn', "(await import('node:child_process')).spawn(process.execPath, [...process.execArgv, new URL('./view.mjs', import.meta.url).pathname])")):
            self.add_file('starts', f"test('starts', async () => {{ const w = {start}; await new Promise((ok, no) => {{ w.once('error', no); w.once('exit', c => (c ? no(new Error(`exited ${{c}}`)) : ok())); }}); }});\n")
            code, said, ran = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'test/starts.test.mjs')
            self.assertEqual((code, ran), (0, 'starts view'), f'{how}: {said}')

    def test_guard_refuses_a_run_without_a_list(self):
        for args in (['--import', self.guard, '--test'], ['--test', '--import', self.guard], ['--import', self.guard, '--test', '--test-reporter', 'spec']):
            code, said, ran = self.run_in_pkg(NODE, *args)
            self.assertNotEqual(code, 0, args)
            self.assertEqual(ran, '', args)
            self.assertIn('NoTestList: a.test.mjs is not named', said)
        # as it happened: the list is a file that is not there
        code, said, ran = self.run_in_pkg('bash', '-c', f'"{NODE}" --import "{self.guard}" --test $(cat parts/list.aa)')
        self.assertNotEqual(code, 0)
        self.assertEqual(ran, '')
        self.assertIn('NoTestList', said)
        # a directory is no list either (Node 20 would look for tests in it; a later Node finds none itself)
        code, said, ran = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'test')
        self.assertNotEqual(code, 0)
        self.assertEqual(ran, '')

    def test_guard_lets_a_child_process_of_a_test_and_a_plain_script_run(self):
        write(os.path.join(self.pkg, 'test', 'child.mjs'), "import { appendFileSync } from 'node:fs';\nappendFileSync('ran.txt', 'child ');\n")
        self.add_file('parent', "import { execFileSync } from 'node:child_process';\n"
                       f"test('p', () => {{ execFileSync(process.execPath, ['--import', '{self.guard}', 'test/child.mjs']); }});\n")
        code, said, ran = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'test/parent.test.mjs')
        self.assertEqual((code, ran), (0, 'child parent'), said)
        self.assertEqual(self.run_in_pkg(NODE, '--import', self.guard, 'test/a.test.mjs')[2], 'a')

    # ---------------------------------------------------------------- the script
    def test_script_runs_what_its_patterns_match(self):
        code, said, ran = self.keyfree('test/*.test.mjs')
        self.assertEqual((code, ran), (0, 'a b'), said)
        self.assertIn('key-free run: 2 files in pkg (1 left out, listed)', said)

    def test_script_refuses_a_missing_list_and_runs_nothing(self):
        for patterns, want in (
            ([], 'no test list: no pattern given for pkg'),
            (['test/none-*.test.mjs'], 'nothing matches (not run)\n  test/none-*.test.mjs'),
            (['test/a.test.mjs', 'test/renamed.test.mjs'], 'nothing matches (not run)\n  test/renamed.test.mjs'),
            ([''], 'nothing matches'),
            (['test/listed.test.mjs'], 'every file named in pkg is on scripts/ci/node-key-tests.txt'),
        ):
            code, said, ran = self.keyfree(*patterns)
            self.assertEqual((code, ran), (7, ''), f'{patterns}: {said}')
            self.assertIn(want, said)

    def test_script_cuts_off_a_file_that_never_ends(self):
        # (its test passes, its server stays open: node --test would wait for the file for ever)
        self.add_file('endless', "import { createServer } from 'node:http';\ntest('endless', () => {});\ncreateServer().listen(0, '127.0.0.1');\n")
        code, said, ran = self.keyfree('test/*.test.mjs', NODE_KEYFREE_TIMEOUT_MS='4000')
        self.assertEqual((code, ran), (1, 'a b endless'), said)
        self.assertIn('test timed out after 4000ms', said)
        self.assertRegex(said, r'(not ok \d+ - |\u2716 )\S*endless\.test\.mjs')
        self.assertRegex(said, r'(?m)^\S+ pass 3$')                      # (what the others and the file itself had passed still counts)

    def test_script_says_what_stale_review_lines_are(self):
        scan = os.path.join(self.tree, 'scripts', 'ci', 'scan-node-key-tests.mjs')
        for exit_code, told in ((5, True), (3, False)):
            write(scan, f"console.error('the report of the scan'); process.exit({exit_code});\n")
            code, said, ran = self.keyfree('test/a.test.mjs')
            self.assertEqual((code, ran), (exit_code, ''), said)         # (as before: its exit code, and nothing runs)
            self.assertEqual('until its key review' in said, told, said)

    # ---------------------------------------------------------------- what a run leaves in the temp folder
    def leaver(self):
        """A test that makes a folder in the temp folder and leaves it; -> the temp folder it is given, empty."""
        tmp = os.path.join(self.tree, 'tmp')
        os.makedirs(tmp, exist_ok=True)
        self.add_file('leaver', "import { mkdtempSync, writeFileSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\n"
                      "test('l', () => { const d = mkdtempSync(join(tmpdir(), 'left-')); writeFileSync(join(d, 'x'), 'x'); writeFileSync('where.txt', d);\n"
                      "  if (process.env.FAIL) throw new Error('as asked'); });\n")
        return tmp

    def where(self):
        p = os.path.join(self.pkg, 'where.txt')
        if not os.path.exists(p):
            return ''
        d = open(p, encoding='utf-8').read()
        os.remove(p)
        return d

    def test_what_a_run_leaves_in_the_temp_folder_goes_with_it(self):
        tmp, one = self.leaver(), [NODE, '--import', self.guard, '--test', 'test/leaver.test.mjs']
        for run in (lambda **e: self.run_in_pkg(*one, TMPDIR=tmp, **e), lambda **e: self.keyfree('test/leaver.test.mjs', TMPDIR=tmp, **e)):
            code, said, ran = run()
            self.assertEqual((code, ran), (0, 'leaver'), said)
            self.assertTrue(self.where().startswith(tmp + os.sep), 'the test made its folder under the temp folder of the run')
            self.assertEqual(os.listdir(tmp), [])
            code, said, ran = run(FAIL='1')                      # (a run that fails still fails, and leaves nothing either)
            self.assertEqual((code, ran), (1, 'leaver'), said)
            self.assertTrue(self.where())
            self.assertEqual(os.listdir(tmp), [])

    def test_the_folder_stays_when_asked(self):
        tmp = self.leaver()
        code, said, ran = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'test/leaver.test.mjs', TMPDIR=tmp, WYLLS_KEEP_TEST_TMP='1')
        self.assertEqual((code, ran), (0, 'leaver'), said)
        kept = self.where()
        self.assertTrue(os.path.exists(os.path.join(kept, 'x')), kept)
        self.assertIn(os.path.dirname(kept), said, 'and the run says where')

    def test_the_pictures_of_a_screen_check_stay(self):
        # (conquest-press, first-session, world-not-open and ws08-home-fallback write theirs, of a failure too, into the temp folder)
        tmp = self.leaver()
        write(os.path.join(self.pkg, 'screens', 'page.screen.mjs'), "import { mkdirSync, writeFileSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nimport { test } from 'node:test';\n"
              "const out = join(tmpdir(), 'pictures'); mkdirSync(out, { recursive: true });\ntest('p', () => { writeFileSync(join(out, 'failed.png'), 'x'); throw new Error('as asked'); });\n")
        code, said, _ = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'screens/page.screen.mjs', TMPDIR=tmp)
        self.assertEqual(code, 1, said)
        self.assertTrue(os.path.exists(os.path.join(tmp, 'pictures', 'failed.png')), 'the picture of the failure is where the check says it is')

    def test_what_a_test_starts_uses_the_folder_of_the_test_and_leaves_it_standing(self):
        tmp = self.leaver()
        write(os.path.join(self.pkg, 'test', 'child.mjs'), "import { writeFileSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nwriteFileSync(join(tmpdir(), 'by-child'), 'x');\n")
        self.add_file('starts', "import { execFileSync } from 'node:child_process';\nimport { existsSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nimport assert from 'node:assert/strict';\n"
                      f"test('s', () => {{ execFileSync(process.execPath, ['--import', '{self.guard}', 'test/child.mjs']); assert.ok(existsSync(join(tmpdir(), 'by-child'))); }});\n")
        code, said, ran = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'test/starts.test.mjs', TMPDIR=tmp)
        self.assertEqual((code, ran), (0, 'starts'), said)
        self.assertEqual(os.listdir(tmp), [])

    def test_a_plain_script_under_the_guard_keeps_its_temp_folder(self):
        tmp = self.leaver()
        write(os.path.join(self.pkg, 'plain.mjs'), "import { mkdtempSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nmkdtempSync(join(tmpdir(), 'mine-'));\n")
        self.assertEqual(self.run_in_pkg(NODE, '--import', self.guard, 'plain.mjs', TMPDIR=tmp)[0], 0)
        self.assertEqual([n[:5] for n in os.listdir(tmp)], ['mine-'])


if __name__ == '__main__':
    if not NODE:
        sys.exit('node is not on PATH')
    unittest.main()
