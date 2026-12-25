#!/usr/bin/env python3
"""scripts/ci/node-keyfree.sh and scripts/ci/no-keys-guard.mjs: a run without a list of tests is refused (launch-lane7).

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

    def run_in_pkg(self, *args):
        """-> (exit code, what it said, which files ran)"""
        env = {k: v for k, v in os.environ.items() if k not in ('NODE_TEST_CONTEXT', 'NODE_OPTIONS')}
        p = subprocess.run(args, cwd=self.pkg, env=env, capture_output=True, text=True, timeout=60)
        ran = os.path.join(self.pkg, 'ran.txt')
        names = open(ran, encoding='utf-8').read().split() if os.path.exists(ran) else []
        if names:
            os.remove(ran)
        return p.returncode, p.stdout + p.stderr, ' '.join(sorted(names))

    def keyfree(self, *patterns):
        return self.run_in_pkg('bash', os.path.join(self.tree, 'scripts', 'ci', 'node-keyfree.sh'), 'pkg', *patterns)

    # ---------------------------------------------------------------- the guard
    def test_guard_lets_the_files_of_a_list_run(self):
        code, said, ran = self.run_in_pkg(NODE, '--import', self.guard, '--test', 'test/a.test.mjs', 'test/b.test.mjs')
        self.assertEqual((code, ran), (0, 'a b'), said)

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


if __name__ == '__main__':
    if not NODE:
        sys.exit('node is not on PATH')
    unittest.main()
