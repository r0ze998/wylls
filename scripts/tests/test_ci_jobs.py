#!/usr/bin/env python3
"""Rules for the jobs of .github/workflows/ci.yml that no other check holds (launch-lane7, 2026-12-26).

  python3 scripts/tests/test_ci_jobs.py

1. Free ports. Linux hands out "any free port" from 32768 up, and many of our test files listen on fixed ports of their own
   below 49152. Every Ubuntu job that runs Node tests, or frontier-node's Rust tests, moves the free ones above them before
   its first test; without that line a job is red by chance.
2. The key-using job is cut into parts (a matrix) and goes on after a red command. It runs only when somebody starts it by
   hand, so nothing else would tell that a step names a part which does not exist (it would never run), or that a red
   command is forgotten at the end of its step (it would be green).
3. Its gateway part names the test files itself, because of the time limit: they must be the ones of `npm test`.

Reads ci.yml and package.json, and runs the red-command line once in bash: no key, no network.
"""
import copy, json, os, re, subprocess, unittest
import yaml

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PORTS = 'sudo sysctl -w net.ipv4.ip_local_port_range="49152 65535"'
NODE_TEST = re.compile(r'node-keyfree\.sh|ws04-runexec-live\.sh|\bnode\b[^\n]*\s--test(?=\s|$)|\bnpm (?:run )?(?:t|test)\b')
CARGO_TEST = re.compile(r'\bcargo\b[^\n]*\btest\b')
GO_ON = 'set +e; rc=0; trap \'rc=1; echo "RED COMMAND: $BASH_COMMAND"\' ERR'


def commands(step):
    """The lines a step runs, comments left out."""
    return [l.strip() for l in str(step.get('run', '')).split('\n') if l.strip() and not l.strip().startswith('#')]


def is_ports(step):
    return commands(step) == [PORTS] and 'if' not in step and not step.get('continue-on-error')


def first_test(job):
    """The index of the job's first step with Node tests or frontier-node's Rust tests, or None."""
    folder = ((job.get('defaults') or {}).get('run') or {}).get('working-directory', '')
    for i, step in enumerate(job.get('steps') or []):
        run = '\n'.join(commands(step))
        if NODE_TEST.search(run) or (CARGO_TEST.search(run) and 'frontier-node' in f"{step.get('working-directory', folder)}\n{run}"):
            return i
    return None


def port_findings(jobs):
    bad = []
    for name, job in jobs.items():
        i = first_test(job)
        if i is None or not str(job.get('runs-on')).startswith('ubuntu'):      # (a Mac hands out free ports from 49152 by itself)
            continue
        if not any(is_ports(s) for s in job['steps'][:i]):
            bad.append(f'{name}: no step `{PORTS}` before its first test ("{job["steps"][i].get("name")}")')
    return bad


def runs_in(step, part):
    """Whether a step of the key job runs in `part`: its `if:` read as Python. Any other word in it stops the test."""
    c = re.sub(r'^\$\{\{(.*)\}\}$', r'\1', str(step.get('if', 'true')).strip())
    c = re.sub(r"hashFiles\('[^']*'\) != ''", 'True', c).replace('!cancelled()', 'True').replace('true', 'True')
    c = re.sub(r"startsWith\(matrix\.part, ('[^']*')\)", r'part.startswith(\1)', c).replace('matrix.part', 'part')
    return bool(eval(c.replace('&&', ' and ').replace('||', ' or ').strip(), {'__builtins__': {}}, {'part': part}))


def part_findings(job):
    parts, bad = job['strategy']['matrix']['part'], []
    for step in job['steps']:
        name, run = step.get('name') or step.get('uses'), commands(step)
        if not any(runs_in(step, p) for p in parts):
            bad.append(f'"{name}" runs in none of the parts {parts}')
        if 'matrix.part' in str(step.get('if', '')) and '!cancelled()' not in step['if']:
            bad.append(f'"{name}" is skipped after a red step')
        if any(l.startswith('set +e') for l in run) and (run[0] != GO_ON or run[-1] != 'exit $rc'):
            bad.append(f'"{name}" can forget a red command')
    for p in parts:
        if not any(re.search(r'run\.sh|smoke\.mjs', l) or NODE_TEST.search(l) or CARGO_TEST.search(l)
                   for s in job['steps'] if 'if' in s and runs_in(s, p) for l in commands(s) if '--no-run' not in l):
            bad.append(f'the part {p} tests nothing')
    return bad


class Jobs(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(ROOT, '.github', 'workflows', 'ci.yml'), encoding='utf-8') as f:
            self.jobs = yaml.safe_load(f)['jobs']
        self.keys = self.jobs['key-tests']

    # ---------------------------------------------------------------- free ports
    def test_every_job_with_such_tests_moves_the_free_ports(self):
        self.assertEqual(port_findings(self.jobs), [])

    def test_a_job_without_the_line_is_named(self):
        with_tests = [n for n, j in self.jobs.items() if first_test(j) is not None]
        for known in ('gateway', 'devnet-dry-run', 'frontier-node', 'runexec-live', 'walletless-demo', 'key-tests'):
            self.assertIn(known, with_tests)                            # (the search still finds the tests)
        def dropped(steps): return [s for s in steps if not is_ports(s)]
        def last(steps): return dropped(steps) + [s for s in steps if is_ports(s)]
        def conditional(steps): return [{**s, 'if': "matrix.shard == '1/3'"} if is_ports(s) else s for s in steps]
        for name in with_tests:
            for change in (dropped, last, conditional):
                jobs = {**self.jobs, name: {**self.jobs[name], 'steps': change(self.jobs[name]['steps'])}}
                found = port_findings(jobs)
                self.assertEqual([f.split(':')[0] for f in found], [name], f'{name}, {change.__name__}: {found}')

    # ---------------------------------------------------------------- the parts of the key-using job
    def test_every_step_runs_in_a_part_and_every_part_tests(self):
        self.assertEqual(part_findings(self.keys), [])

    def test_a_lost_step_or_a_forgotten_red_is_named(self):
        def changed(find, key, old, new):
            job = copy.deepcopy(self.keys)
            step = next(s for s in job['steps'] if find in str(s.get('name')))
            self.assertIn(old, step[key])
            step[key] = step[key].replace(old, new)
            return ' | '.join(part_findings(job))
        self.assertIn('runs in none of the parts', changed('Receipt adapter', 'if', "'demo'", "'demos'"))
        self.assertIn('the part playable tests nothing', changed('Operator playable', 'if', "'playable'", "'svm'"))
        self.assertIn('is skipped after a red step', changed('debug build', 'if', '!cancelled() && ', ''))
        self.assertIn('can forget a red command', changed('Gateway and web tests', 'run', 'exit $rc', ''))

    def test_a_red_command_is_named_and_the_next_one_still_runs(self):
        script = f'{GO_ON}\ntrue\nfor x in 1 2; do test $x = 1; done\necho after\nexit $rc\n'
        p = subprocess.run(['bash', '-e', '-c', script], capture_output=True, text=True, timeout=30)      # (as GitHub starts a step)
        self.assertEqual((p.returncode, p.stdout), (1, 'RED COMMAND: test $x = 1\nafter\n'), p.stderr)
        self.assertEqual(subprocess.run(['bash', '-e', '-c', f'{GO_ON}\ntrue\nexit $rc\n'], timeout=30).returncode, 0)

    def test_the_gateway_part_runs_the_files_of_npm_test(self):
        with open(os.path.join(ROOT, 'permutation-gateway', 'package.json'), encoding='utf-8') as f:
            npm_test = json.load(f)['scripts']['test']
        step = next(s for s in self.keys['steps'] if str(s.get('name')).startswith('Gateway and web tests'))
        ran = [re.sub(r' --test-timeout=\d+', '', l) for l in commands(step) if ' --test' in l]
        self.assertEqual(ran, [npm_test])


if __name__ == '__main__':
    unittest.main()
