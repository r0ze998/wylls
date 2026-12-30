# killed.py : (as root) every service is killed with SIGKILL as soon as it has run for a second, again and again, until its pause has been the longest one (three times where that is a minute,
# once where it is five). Each must come back every time by itself, after the pauses that its unit file gives. The pauses are read out of systemd's own journal: from the end of the program to
# "Scheduled restart job". Written: RestartSec, then growing in RestartSteps equal ratios up to RestartMaxDelaySec (systemd.service(5)).
import os, re, subprocess, sys, time
UNITS = os.environ.get('KILL_UNITS', 'herald keeper world4-judges gateway mcp-public ai-supervisor tunnel').split()
DIR, MOST = os.environ.get('UNIT_DIR', '/etc/systemd/system'), float(os.environ.get('KILL_MOST_S', '1000'))
run = lambda *a: subprocess.run(a, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True).stdout
full = lambda u: 'wylls-' + u + '.service'


def secs(v):
    m = re.fullmatch(r'([\d.]+)(ms|s|min)?', v)
    return float(m.group(1)) * {'ms': 0.001, 'min': 60}.get(m.group(2), 1)


def written(u):
    text = open(os.path.join(DIR, full(u))).read()
    get = lambda k: re.findall('^' + k + r'=(.*)$', text, re.M)[-1].strip()
    return {'sec': secs(get('RestartSec')), 'steps': int(get('RestartSteps')), 'most': secs(get('RestartMaxDelaySec')), 'limit': get('StartLimitIntervalSec'), 'restart': get('Restart')}


def pause(w, k):   # before the k-th start by itself
    return w['most'] if k > w['steps'] else w['sec'] * (w['most'] / w['sec']) ** ((k - 1) / w['steps'])


def states():
    out = {}
    for block in run('systemctl', 'show', '-p', 'Id,ActiveState,SubState,MainPID,NRestarts', *map(full, UNITS)).split('\n\n'):
        d = dict(x.split('=', 1) for x in block.strip().split('\n') if '=' in x)
        if 'Id' in d:
            out[d['Id'][6:-8]] = d
    return out


W = {u: written(u) for u in UNITS}
want = {u: w['steps'] + (3 if w['most'] <= 60 else 1) for u, w in W.items()}
bad = 0
for u, w in W.items():
    if w['limit'] != '0' or w['restart'] != 'always':
        print('BAD wylls-%s: StartLimitIntervalSec=%s, Restart=%s' % (u, w['limit'], w['restart']))
        bad = 1
start, killed, since, quiet = time.time(), {}, {}, None
print('it goes on until every pause was the longest one: about %.0f s' % max(sum(pause(W[u], k) for k in range(1, want[u] + 1)) for u in UNITS), flush=True)
while time.time() - start < MOST:
    s, t = states(), time.time()
    for u, d in s.items():
        pid = int(d.get('MainPID') or 0)
        if d['ActiveState'] != 'active' or not pid:
            since.pop(u, None)
            continue
        since.setdefault(u, t)
        if int(d['NRestarts']) < want[u] and killed.get(u) != pid and t - since[u] >= 1:
            os.kill(pid, 9)
            killed[u] = pid
            since.pop(u, None)
    done = all(u in s and s[u]['ActiveState'] == 'active' and int(s[u]['NRestarts']) >= want[u] for u in UNITS)
    quiet = (quiet or t) if done else None
    if quiet and t - quiet > 10:
        break
    time.sleep(0.25)
took, s = time.time() - start, states()
for u in UNITS:
    ends, pauses, ended = 0, {}, None
    for line in run('journalctl', '-u', full(u), '-o', 'short-unix', '--no-pager', '--since', '@%d' % (start - 1)).split('\n'):
        m = re.match(r'([\d.]+) .*?: (.*)$', line)
        if not m:
            continue
        if 'Main process exited' in m.group(2):
            ends, ended = ends + 1, float(m.group(1))
        n = re.search(r'Scheduled restart job, restart counter is at (\d+)', m.group(2))
        if n and ended:
            pauses[int(n.group(1))] = float(m.group(1)) - ended
    alerts = len(re.findall(r'^unit ' + re.escape(full(u)) + ' failed', run('journalctl', '-t', 'wylls-alert', '-o', 'cat', '--no-pager', '--since', '@%d' % (start - 1)), re.M))
    d, w, need = s.get(u, {}), W[u], range(1, want[u] + 1)
    wrong = [k for k in need if k not in pauses or abs(pauses[k] - pause(w, k)) > max(1.0, 0.02 * pause(w, k))]
    up = d.get('ActiveState') == 'active' and int(d.get('NRestarts') or 0) >= want[u]
    good = up and ends >= want[u] and not wrong
    print('%s wylls-%s: ended %d times, %s; pauses %s s; written %s s; %d lines of the alert unit' % ('ok ' if good else 'BAD', u, ends, 'runs' if up else 'is ' + str(d.get('ActiveState')) + '/' + str(d.get('SubState')),
          ' '.join('%.1f' % pauses[k] if k in pauses else '-' for k in need), ' '.join('%.1f' % pause(w, k) for k in need), alerts))
    if alerts < ends:
        print('SHOWS wylls-%s: %d ends, but %d lines of the alert unit' % (u, ends, alerts))
    bad |= not good
print('it took %.0f s' % took)
sys.exit(bad)
