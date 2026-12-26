"""late.py <folder of runs> <name>: one line per test: how slow the slowest march was in each run, how many were lost, how long a stop took to catch up."""
import re, sys
from pathlib import Path
base = Path(sys.argv[1])
mid = lambda v: sorted(v)[len(v) // 2] if v else None
for d in sorted(p for p in base.iterdir() if p.is_dir()):
    runs = [f.read_text(errors='replace') for f in sorted(d.iterdir(), key=lambda f: int(f.name))]
    m = [re.search(r'marches: (\d+) revealed, p50 (\d+) s, p90 (\d+) s, most (\d+) s .* and (\d+) lost', r) for r in runs]
    m = [[int(x) for x in g.groups()] for g in m if g]
    ok = sum('test result: ok' in r for r in runs)
    s = [re.search(r'settled after[^\n]*?p50 (\d+) s, p90 (\d+) s, most (\d+) s', r) for r in runs]
    s = [[int(x) for x in g.groups()] for g in s if g]
    b = [re.search(r'turns behind, every 10 min: \[([^\]]*)\]', r) for r in runs]
    b = [[int(x) for x in g.group(1).split(',')] for g in b if g]
    p = [re.search(r'(\d+) passes, p50 (\d+) s, p90 (\d+) s', r) for r in runs]
    print(f'== {sys.argv[2]} {d.name}: {ok} of {len(runs)} passed')
    if m: print(f'   slowest march of each run: {sorted((x[3] for x in m), reverse=True)}; p90 {mid([x[2] for x in m])}, p50 {mid([x[1] for x in m])}; lost {sum(x[4] for x in m)} of {sum(x[0] + x[4] for x in m)}')
    if s: print(f'   settled after p50 {mid([x[0] for x in s])}, p90 {mid([x[1] for x in s])}, most {sorted((x[2] for x in s), reverse=True)[:8]}')
    if b: print(f'   looks until caught up: {sorted(len(x) for x in b)}')
    if any(p): print(f'   passes: {mid([int(g.group(1)) for g in p if g])}, p50 {mid([int(g.group(2)) for g in p if g])} s, p90 {mid([int(g.group(3)) for g in p if g])} s')
    for f, r in zip(sorted(d.iterdir(), key=lambda f: int(f.name)), runs):
        for line in r.splitlines():
            if re.match(r'  turn [56]: |thread .*panicked', line) and (len(runs) <= 8 or 'panicked' in line): print('   ', f.name, line[:300])
        if 'test result: ok' not in r:
            i = r.find('panicked'); print('   NOT OK', f.name, r[i:i + 260].replace('\n', ' '))
    said = [r for r in runs if '\nCALLS around' in r]
    slow = lambda r: (int((re.findall(r'and (\d+) lost', r) or ['0'])[-1]), int((re.findall(r'most (\d+) s after their', r) or ['0'])[-1]))
    for r in sorted(said, key=slow, reverse=True)[:4]:
        print('\n'.join('   ' + l[:330] for l in r.splitlines() if l.startswith('CALLS') or 'the slowest: march' in l))
    if sys.argv[2] == 't':
        worst = max(runs, key=lambda r: (int((re.findall(r'and (\d+) lost', r) or ['0'])[-1]), int((re.findall(r'most (\d+) s after their', r) or ['0'])[-1])))
        said = [l for l in worst.splitlines() if 'marches:' in l or 'the slowest:' in l or 'longest pass' in l]
        print('\n'.join('   ' + l[:420] for l in said))
        at = int((re.findall(r'anchor at (\d+) s', worst) or ['0'])[0])
        for l in worst.splitlines():
            g = re.match(r'TRACE +(\d+) \+ *(\d+) (.*)', l)
            if g and at - 90 <= int(g[1]) * 600 + int(g[2]) <= at + 340: print(f'   {int(g[1]) * 600 + int(g[2]) - at:>5} {g[3][:330]}')
