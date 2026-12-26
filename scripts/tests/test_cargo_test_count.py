#!/usr/bin/env python3
"""scripts/ci/cargo-test-count.py (fix-ci-keeper-filter): the count guard itself.

  python3 -I scripts/tests/test_cargo_test_count.py

Literal `cargo test` logs (libtest's own format); no build, no key, no network.
"""
import glob, os, re, shlex, subprocess, sys, tempfile, unittest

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
# a second test program of the same run that dies: before its first test, after one, and before it can say anything
DIED = '''error: test failed, to rerun pass `-p keeper --test t`

Caused by:
  process didn't exit successfully: `target/debug/deps/t-abc ci_keyfree` (signal: 11, SIGSEGV: invalid memory reference)
'''
CRASH = OK2 + '     Running tests/t.rs (target/debug/deps/t-abc)\n\nrunning 3 tests\n'


# cargo's own options that take the next word as their value (`-p keeper`), and libtest's
CARGO_VALUES = {'-p', '--package', '--features', '-F', '--test', '--bin', '--example', '--bench', '--manifest-path', '--target', '--target-dir',
                '--profile', '--exclude', '-j', '--jobs', '--color', '--message-format', '--config', '-Z'}
LIBTEST_VALUES = {'--skip', '--test-threads', '--format', '--color', '--logfile', '-Z'}


def filters(line):
    """The names a shell line gives to `cargo test` (or `cargo +1.95.0 test`), [] when it runs all of them, None when it is no such run."""
    m = re.search(r'\bcargo (?:\+\S+ )?test\b(.*)', line)
    if not m or line.lstrip().startswith('#'):
        return None
    words = shlex.split(re.split(r'\s(?:2>&1|\||&&|;|>)|\)\s*$', m.group(1))[0].rstrip(')'))
    names, values, take = [], CARGO_VALUES, False
    for w in words:
        if take:
            take = False
        elif w == '--':
            values = LIBTEST_VALUES
        elif w in values:
            take = True
        elif not w.startswith('-'):
            names.append(w)
    return names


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

    def test_a_filter_that_names_no_test_fails_although_the_others_reach_the_minimum(self):
        rc, _, err = run(OK2, '--min', '2', '--name', 'ci_keyfree::', '--name', 'renamed_module::')
        self.assertEqual(rc, 1)
        self.assertIn("named by ['renamed_module::']", err)

    def test_a_second_program_that_crashes_fails_although_the_first_reaches_the_minimum(self):
        for log, want in (
            (CRASH, '2 test programs started, 1 gave a result'),
            (CRASH + 'test t::ci_keyfree::c ... ok\n', '2 test programs started, 1 gave a result'),
            (CRASH + DIED, '2 test programs started, 1 gave a result'),
            (OK2 + DIED, 'cargo stopped: error: test failed, to rerun pass')):
            rc, _, err = run(log, '--min', '2', '--name', 'ci_keyfree::')
            self.assertEqual(rc, 1, log)
            self.assertIn(want, err)
        rc, out, err = run(OK2 + NONE, '--min', '2', '--name', 'ci_keyfree::')
        self.assertEqual(rc, 0, err)
        self.assertIn('2 ran (min 2)', out)

    def test_a_test_that_must_panic_is_counted(self):
        rc, out, err = run(OK2.replace('stale_progress_keys ... ok', 'stale_progress_keys - should panic ... ok'), '--min', '2', '--name', 'ci_keyfree::')
        self.assertEqual(rc, 0, err)
        self.assertIn('2 ran (min 2)', out)

    def test_the_names_of_a_run_are_read(self):
        for line, want in (
            ('cargo test --locked', []),
            ('cargo test --locked -p a --features f,g --lib', []),
            ('cargo test --locked -p permutation-frontier --lib --features x -- --test-threads=1', []),
            ('cargo test --locked -p a --lib -- --skip b::c --test-threads=1', []),
            ('cargo test --locked -p a --features f territory', ['territory']),
            ('cargo test --locked -p a --lib -- x:: y_ 2>&1 | tee "$RUNNER_TEMP/a.log"', ['x::', 'y_']),
            ('run: cargo test -p a --lib -- m::t --exact', ['m::t']),
            ('(cd w && V="$T/v.jsonl" cargo +1.95.0 test --locked --features p --test some_file one_name)', ['one_name']),
            ('(cd w && cargo test --locked)', []),
            ('# cargo test x', None), ('cargo clippy -p a', None)):
            self.assertEqual(filters(line), want, line)

    def test_the_workflows_count_every_run_that_names_its_tests(self):
        # A name that matches nothing ends in "running 0 tests", exit 0. So the run is piped into a log and the next line
        # counts it: the same names, each with a test of its own, and a --min of at least 1. Two other forms are as strict:
        # the simulator's step looks up each name in its log, and a test may write the file (`..._OUT=`) the next step reads.
        # A run of a whole package needs no count; one that is piped has it, and every pipe keeps cargo's exit code (pipefail).
        counted = other = whole = 0
        for path in sorted(glob.glob(os.path.join(ROOT, '.github', 'workflows', '*.yml'))):
            with open(path, encoding='utf-8') as f:
                lines = [l.strip() for l in f]
            for i, line in enumerate(lines):
                names = filters(line)
                at = f'{os.path.basename(path)}:{i + 1}: {line}'
                self.assertFalse(names is not None and line.endswith('\\'), f'one line, or its names are not seen here: {at}')
                piped = names is not None and '| tee ' in line
                if piped:
                    begin = max(k for k in range(i) if re.fullmatch(r'run: [|>]-?', lines[k]))
                    self.assertTrue(any(re.fullmatch(r'set -(eu)?o pipefail', l) for l in lines[begin + 1:i]), f"cargo's exit code is lost: {at}")
                if not names and not piped:
                    continue
                if line.endswith('| tee /tmp/sim-tests.log'):
                    self.assertTrue(any('grep -qx "test $t ... ok" /tmp/sim-tests.log || {' in l for l in lines[i:i + 12]), at)
                    other += 1
                    continue
                made = re.search(r'\b\w+_OUT=("\$RUNNER_TEMP/[^"]+")', line)
                if made:
                    self.assertTrue(any(l.startswith('node ') and made.group(1) in l for l in lines[i + 1:i + 4]), at)
                    other += 1
                    continue
                self.assertRegex(line, r'2>&1 \| tee "\$RUNNER_TEMP/[\w.-]+\.log"$', at)
                nxt = shlex.split(lines[i + 1])
                self.assertRegex(' '.join(nxt[:3]), r'^python3 -I (\.\./)?scripts/ci/cargo-test-count\.py$', at)
                self.assertEqual(nxt[3], shlex.split(line)[-1], at)
                self.assertGreaterEqual(int(nxt[nxt.index('--min') + 1]), max(1, len(names)), at)
                self.assertEqual([nxt[k + 1] for k, w in enumerate(nxt) if w == '--name'], names, at)
                counted += bool(names)
                whole += not names
        self.assertGreaterEqual(counted, 18, 'the runs that named their tests on 2026-12-26')
        self.assertGreaterEqual(whole, 2, 'frontier-abi with the wide land, and with the siege reservations too')
        self.assertEqual(other, 4, 'the simulator\'s three runs and the one that writes a file for the next step')


if __name__ == '__main__':
    unittest.main()
