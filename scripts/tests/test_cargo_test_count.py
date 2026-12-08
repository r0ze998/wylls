#!/usr/bin/env python3
"""scripts/ci/cargo-test-count.py (fix-ci-keeper-filter): the count guard itself.

  python3 -I scripts/tests/test_cargo_test_count.py

Literal `cargo test` logs (libtest's own format); no build, no key, no network.
"""
import os, subprocess, sys, tempfile, unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SCRIPT = os.path.join(ROOT, 'scripts', 'ci', 'cargo-test-count.py')

OK2 = """   Compiling keeper v0.1.0
    Finished `test` profile [unoptimized + debuginfo] target(s) in 1.0s
     Running unittests src/lib.rs (target/debug/deps/keeper-abc)

running 2 tests
test beacon::tests::ci_keyfree::multi_keys_parse ... ok
test play::w6t_tests::ci_keyfree::stale_progress_keys ... ok

test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 900 filtered out; finished in 0.01s

"""
NONE = """running 0 tests

test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 902 filtered out; finished in 0.00s
"""
FAIL = """running 2 tests
test beacon::tests::ci_keyfree::multi_keys_parse ... ok
test play::w6t_tests::ci_keyfree::stale_progress_keys ... FAILED

failures:
    play::w6t_tests::ci_keyfree::stale_progress_keys

test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 900 filtered out; finished in 0.01s
"""
BUILD_ERR = """error[E0425]: cannot find value `x` in this scope
error: could not compile `keeper` (lib test) due to 1 previous error
"""
STRAY = OK2.replace('beacon::tests::ci_keyfree::multi_keys_parse', 'beacon::tests::multi_keys_parse')


def run(log, *args):
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 'log')
        with open(p, 'w') as f:
            f.write(log)
        r = subprocess.run([sys.executable, '-I', SCRIPT, p, *args], capture_output=True, text=True)
        return r.returncode, r.stdout, r.stderr


class T(unittest.TestCase):
    def test_enough_tests_pass_and_names_are_listed(self):
        rc, out, err = run(OK2, '--min', '2', '--name', 'ci_keyfree::')
        self.assertEqual(rc, 0, err)
        self.assertIn('2 ran (min 2)', out)
        self.assertIn('beacon::tests::ci_keyfree::multi_keys_parse', out)

    def test_a_filter_matching_nothing_fails(self):
        rc, _, err = run(NONE, '--min', '1')
        self.assertEqual(rc, 1)
        self.assertIn('0 tests ran, the minimum is 1', err)

    def test_fewer_than_the_minimum_fails(self):
        rc, _, err = run(OK2, '--min', '3')
        self.assertEqual(rc, 1)
        self.assertIn('2 tests ran, the minimum is 3', err)

    def test_a_failed_test_fails_even_above_the_minimum(self):
        rc, _, err = run(FAIL, '--min', '1')
        self.assertEqual(rc, 1)
        self.assertIn('failed', err)

    def test_a_build_error_fails(self):
        rc, _, err = run(BUILD_ERR, '--min', '0')
        self.assertEqual(rc, 1)
        self.assertIn('did not build or run', err)

    def test_a_test_outside_the_filters_fails(self):
        rc, _, err = run(STRAY, '--min', '2', '--name', 'ci_keyfree::')
        self.assertEqual(rc, 1)
        self.assertIn('ran outside the filters', err)

    def test_ci_yml_checks_every_filtered_keeper_lib_run(self):
        # Each `cargo test -p keeper ... --lib -- <filter>` line in ci.yml is piped into a log that the next
        # line checks with a --min of at least 1 (a filter that matches nothing must fail the step).
        with open(os.path.join(ROOT, '.github', 'workflows', 'ci.yml'), encoding='utf-8') as f:
            lines = [l.strip() for l in f]
        runs = [i for i, l in enumerate(lines)
                if l.startswith('cargo test') and ' -p keeper ' in l and ' --lib -- ' in l]
        self.assertGreaterEqual(len(runs), 4, 'two filters (tg6_..., ci_keyfree::) in two steps')
        for i in runs:
            self.assertRegex(lines[i], r'2>&1 \| tee "\$RUNNER_TEMP/[\w.-]+\.log"$', lines[i])
            log = lines[i].rsplit('/', 1)[1].rstrip('"')
            nxt = lines[i + 1]
            self.assertIn('scripts/ci/cargo-test-count.py', nxt, lines[i])
            self.assertIn(log, nxt)
            m = [int(x) for x in __import__('re').findall(r'--min (\d+)', nxt)]
            self.assertTrue(m and m[0] >= 1, nxt)


if __name__ == '__main__':
    unittest.main()
