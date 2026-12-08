# python3 -I compare.py results.csv → the pmc-remeasure tables (player wins by plan, winning nations, same-turn ties)
import csv, sys, collections, statistics as st
rows = list(csv.DictReader(open(sys.argv[1] if len(sys.argv) > 1 else 'results.csv')))
N = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal']
PLANS = ['normal', 'science', 'economy', 'explore', 'diplomacy']
SETS = [s for s in ['off', 'on-2x', 'on-1.5x'] if any(r['set'] == s for r in rows)]
main = {s: [r for r in rows if r['set'] == s and r['plan'] in PLANS] for s in SETS}
mixed = {s: [r for r in rows if r['set'] == s and r['plan'] == 'science-mixed'] for s in SETS}
P = print
P('## Player wins by plan (per nation A/B/C/D/E/F)')
P('| plan | ' + ' | '.join(SETS) + ' |'); P('|---|' + '---|' * len(SETS))
for p in PLANS + ['science-mixed']:
    cells = []
    for s in SETS:
        g = [r for r in rows if r['set'] == s and r['plan'] == p]
        cells.append('%d/%d (%s)' % (sum(r['result'] == 'won' for r in g), len(g), '/'.join(str(sum(r['result'] == 'won' for r in g if r['nation'] == n)) for n in N)))
    P(f'| {p} | ' + ' | '.join(cells) + ' |')
P('\n## Winning nation (any of the 5 plans; 600 games a set)')
P('| nation | ' + ' | '.join(SETS) + ' |'); P('|---|' + '---|' * len(SETS))
for n in N: P(f'| {n} | ' + ' | '.join(str(sum(n in r['by'].split('+') for r in main[s])) for s in SETS) + ' |')
P('\n## Same-turn ties')
P('| | ' + ' | '.join(SETS) + ' |'); P('|---|' + '---|' * len(SETS))
P('| science+economy endings (600) | ' + ' | '.join(str(sum(r['paths'] == 'science+economy' for r in main[s])) for s in SETS) + ' |')
P('| any two-winner game (600) | ' + ' | '.join(str(sum('+' in r['by'] for r in main[s])) for s in SETS) + ' |')
P('| any two-winner game (science-mixed 120) | ' + ' | '.join(str(sum('+' in r['by'] for r in mixed[s])) for s in SETS) + ' |')
P('\n## Path(s) that ended the game (600 games)')
for s in SETS: P(f'- {s}: ' + ', '.join(f'{a} {b}' for a, b in collections.Counter(r['paths'] or 'none' for r in main[s]).most_common()))
P('\n## Science / economy endings by any nation (path contains it; 600 games)')
P('| | ' + ' | '.join(SETS) + ' |'); P('|---|' + '---|' * len(SETS))
for p in ['science', 'economy']: P(f'| {p} | ' + ' | '.join(str(sum(p in r['paths'].split('+') for r in main[s])) for s in SETS) + ' |')
P('\n## Map (ON sets): highways median / max, wonders standing at the end (600 games)')
for s in SETS:
    if s == 'off': continue
    h = [int(r['highways']) for r in main[s]]
    P(f'- {s}: highways {st.median(h)} / {max(h)}, wonders {sum(int(r["wonders"]) for r in main[s])}')
