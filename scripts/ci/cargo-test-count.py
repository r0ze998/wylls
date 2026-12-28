#!/usr/bin/env python3
"""Fails unless a `cargo test` log shows at least --min tests passing, none
failing, and (with --name) every test that ran naming one of the filters and
every filter naming a test that ran.

fix-ci-keeper-filter (test-gaps-60): a name filter that matches nothing
passes silently (`running 0 tests`, `test result: ok`), so the keeper tests
of #571 / #600 never ran in PR CI and nothing said so. ci.yml pipes each
run that names its tests into a log and checks it here; the log keeps the
names. (With several filters the others can still reach --min, so each one
is asked for by itself: a renamed module is named in the message.)

  cargo test ... 2>&1 | tee LOG
  python3 scripts/ci/cargo-test-count.py LOG --min 9 [--name ci_keyfree:: ...]

Read-only; no network. The steps set pipefail (GitHub's bash runs without
it), so cargo's own exit status ends them before the count. What cargo says is
read here all the same, for a step that forgot it: a failed build, a failed
test, and a test program that crashed. One run can start many programs (the
lib's, one per file in tests/, the doc tests): each that started needs a result
of its own, however many the others passed.
"""
import argparse, re, sys

TEST = re.compile(r'^test (\S+)(?: - should panic)? \.\.\. (ok|FAILED|ignored)\b')
RESULT = re.compile(r'^test result: (ok|FAILED)\. (\d+) passed; (\d+) failed')
RUNNING = re.compile(r'^running \d+ tests?$')
CARGO_ERROR = re.compile(r'^error(?:\[E\d+\])?: ')


def check(text, minimum, names):
    ran, failed, results, errs, started, said = [], [], [], [], 0, []
    for line in text.splitlines():
        started += bool(RUNNING.match(line.strip()))
        if CARGO_ERROR.match(line):
            said.append(line)
        m = TEST.match(line.strip())
        if m:
            (ran if m.group(2) == 'ok' else failed if m.group(2) == 'FAILED' else []).append(m.group(1))
            continue
        r = RESULT.match(line.strip())
        if r:
            results.append((r.group(1), int(r.group(2)), int(r.group(3))))
    if not results:
        errs.append('no `test result` line: the tests did not build or run')
    elif started != len(results):
        errs.append(f'{started} test programs started, {len(results)} gave a result: one crashed or was stopped')
    if any(st != 'ok' or nf for st, _, nf in results) or failed:
        errs.append(f'failed: {failed or "see the log"}')
    if said:
        errs.append(f'cargo stopped: {said[0]}')
    passed = sum(n for _, n, _ in results)
    if passed != len(ran):
        errs.append(f'{passed} passed in the result lines but {len(ran)} `... ok` lines')
    if names:
        stray = [t for t in ran if not any(n in t for n in names)]
        if stray:
            errs.append(f'ran outside the filters {names}: {stray}')
        idle = [n for n in names if not any(n in t for t in ran)]
        if idle:
            errs.append(f'no test that ran and passed is named by {idle}: did a rename or a move leave the filter?')
    if len(ran) < minimum:
        errs.append(f'{len(ran)} tests ran, the minimum is {minimum}: did a rename or a move leave the filter?')
    return ran, errs


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument('log')
    ap.add_argument('--min', type=int, required=True)
    ap.add_argument('--name', action='append', default=[])
    a = ap.parse_args(argv)
    with open(a.log, encoding='utf-8', errors='replace') as f:
        ran, errs = check(f.read(), a.min, a.name)
    print(f'cargo-test-count: {len(ran)} ran (min {a.min})')
    for t in sorted(ran):
        print(f'  {t}')
    for e in errs:
        print(f'cargo-test-count: FAIL: {e}', file=sys.stderr)
    return 1 if errs else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
