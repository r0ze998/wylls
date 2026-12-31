# last.py NAME LEVEL [WORD…] < status.jsonl : the last line of the merged status. LEVEL = what it must say of the residents' supervisor (none: it must not speak of it; any: only told).
# no-WORD: no finding of the watch may have WORD in its key.   +KEY=TEXT: the finding KEY must say TEXT
import json, sys
name, level, rest = sys.argv[1], sys.argv[2], sys.argv[3:]
lines = [x for x in sys.stdin.read().split('\n') if x.strip()]
if not lines:
    print('BAD', name + ': there is no line in status.jsonl')
    sys.exit(1)
r, bad = json.loads(lines[-1]), 0
print('SHOWS', name + ':', r['overall'], '|', '; '.join(k + ' ' + v['level'] + ' (' + str(v['detail']) + ')' for k, v in r['sources'].items()))
for a in r['alerts']:
    print('     ', a['level'], a['source'], a['key'], str(a['detail'])[:170])
got = r['sources'].get('ai-supervisor', {}).get('level', 'none')
if level != 'any':
    print(('ok ' if got == level else 'BAD'), name + ": what it says of the residents' supervisor: " + got + ' (expected: ' + level + ')')
    bad |= got != level
for w in rest:
    if w.startswith('no-'):
        hits = [a['key'] for a in r['alerts'] if w[3:] in a['key']]
        print(('BAD' if hits else 'ok '), name + ': ' + ('it speaks of ' + ', '.join(hits) if hits else 'not a word of ' + w[3:]))
        bad |= bool(hits)
    elif w.startswith('+'):
        key, _, say = w[1:].partition('=')
        hits = [str(a['detail']) for a in r['alerts'] if a['key'] == key]
        good = any(say in h for h in hits)
        print(('ok ' if good else 'BAD'), name + ': ' + key + ' says: ' + ('; '.join(hits)[:170] or 'nothing') + ('' if good else ' (expected: ' + say + ')'))
        bad |= not good
sys.exit(bad)
