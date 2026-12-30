# standin.py NAME ARGS… : stands in for one service of the game, under its real unit, user and sandbox. It says what this service can read, opens its ports, and stays.
# NAME mute = a read server that takes every question and answers none (update.sh).   DIR/dies = names of services that end at once.   DIR/late = seconds until the read server opens its port.
# DIR/season.json = the read server's answer to /h/season.   DIR/behind = the port of the lane's own stand-in for the read server (world.mjs): it then answers all of /h/.
import glob, http.client, http.server, json, os, signal, socket, sqlite3, sys, threading, time
name, argv, env = sys.argv[1], sys.argv[2:], os.environ
ROOT, SHIFT = env.get('WYLLS_REHEARSAL_ROOT', '/'), int(env.get('WYLLS_REHEARSAL_SHIFT', '0'))   # (both only on the checker's own machine)
DIR = os.path.join(ROOT, 'opt/wylls-trial')


def text(f):
    try:
        with open(os.path.join(DIR, f)) as h:
            return h.read()
    except OSError:
        return ''


def arg(k):
    return argv[argv.index(k) + 1] if k in argv else None


def can(f):
    try:
        with open(f, 'rb') as h:
            h.read(1)
        return True
    except OSError:
        return False


def port(p):
    return int(p) + (SHIFT if 41100 <= int(p) < 41300 else 0)


def with_its_driver(pid):   # (only on the checker's own machine)
    while True:
        try:
            os.kill(pid, 0)
        except OSError:
            os._exit(99)
        time.sleep(1)


if env.get('WYLLS_REHEARSAL_OWNER'):
    threading.Thread(target=with_its_driver, args=(int(env['WYLLS_REHEARSAL_OWNER']),), daemon=True).start()
if name in text('dies').split():
    print('ends at once, as it was told', flush=True)
    sys.exit(1)

# --- what this service holds of the world: does its user read AND write it? (cutover history, cutover state)
HELD = []


def held(what, f):
    try:
        with open(f, 'r+b') as h:
            h.read(1)
        probe = os.path.join(os.path.dirname(f), '.stand-in')
        with open(probe, 'w') as h:
            h.write('x')
        os.remove(probe)
        HELD.append(what + ' ok')
    except OSError as e:
        HELD.append(what + ' CANNOT (' + (e.strerror or '?') + ')')


conf = {}
if name == 'herald' and arg('--data'):
    for f in sorted(glob.glob(os.path.join(arg('--data'), 'findex/archive/*'))):
        held('its history, ' + os.path.basename(f), f)
if name == 'keeper' and arg('--config'):
    with open(arg('--config')) as h:
        for line in h:
            if line.startswith('['):
                break
            k, _, v = line.partition('=')
            conf[k.strip()] = v.strip().strip('"')
    at = lambda f: f if f.startswith(ROOT) else os.path.join(ROOT, f.lstrip('/'))
    for k in ('token_file', 'master_seed_file'):
        HELD.append(k + (' ok' if can(at(conf.get(k, '/nowhere'))) else ' CANNOT'))
    journal = at(conf.get('journal', '/nowhere'))
    if os.path.exists(journal):
        try:   # (as the real one does: it opens the file and writes a line into it)
            db = sqlite3.connect(journal)
            db.execute("insert into march(note) values ('the stand-in keeper started')")
            db.commit()
            HELD.append('journal ok, %d marches' % db.execute('select count(*) from march').fetchone()[0])
            db.close()
        except sqlite3.Error as e:
            HELD.append('journal CANNOT (' + str(e) + ')')
        for f in sorted(glob.glob(journal + '.feed/*')):
            held('what it has read of the chain, ' + os.path.basename(f), f)


class Answer(http.server.BaseHTTPRequestHandler):
    def give(self, code, body=b'', kind='application/json'):
        self.send_response(code)
        self.send_header('content-type', kind)
        self.send_header('content-length', str(len(body)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def forward(self, to, path):
        size = int(self.headers.get('content-length') or 0)
        body = self.rfile.read(size) if size else None
        try:
            c = http.client.HTTPConnection('127.0.0.1', to, timeout=30)
            c.request(self.command, path, body, {k: v for k, v in self.headers.items() if k.lower() in ('content-type', 'accept', 'authorization')})
            r = c.getresponse()
            return r.status, r.read(), r.headers.get('content-type') or 'application/json'
        except OSError:
            return 502, b'', 'application/json'

    def do_GET(self):
        if name == 'mute':
            time.sleep(3600)
        if name == 'keeper':
            return self.give(200 if self.headers.get('authorization') else 401, b'{}')
        if name == 'tunnel':
            return self.give(200 if self.path == '/ready' else 404, b'{}')
        if name != 'herald':
            return self.give(501)
        if self.path.startswith('/gw/'):
            return self.give(*self.forward(port(env.get('GATEWAY_PUBLIC_PORT', '41233')), self.path[3:]))
        if text('behind'):
            code, body, kind = self.forward(int(text('behind')), self.path)
            if self.path == '/h/status' and code == 200 and not can(arg('--keeper-health') or '/nowhere'):   # (the user of this service must be able to read the keeper's report)
                body = json.dumps({**json.loads(body), 'keeper': {'report': 'none'}}).encode()
            return self.give(code, body, kind)
        if self.path == '/h/season' and text('season.json'):
            return self.give(200, text('season.json').encode())
        if self.path == '/h/status':
            return self.give(200, b'{"v":1}')
        return self.give(501)
    do_POST = do_HEAD = do_GET

    def log_message(self, *a):
        pass


PORTS = {'herald': [env.get('HERALD_PORT')], 'mute': [env.get('HERALD_PORT')], 'keeper': [conf.get('api', '').rpartition(':')[2] or env.get('KEEPER_API_PORT')], 'gateway': [env.get('GATEWAY_PORT'), env.get('GATEWAY_PUBLIC_PORT')], 'mcp-public': ['41246'], 'tunnel': ['41160']}.get(name, [])
if name == 'mcp-public':   # like the real one: without the read server it ends with 2
    try:
        socket.create_connection(('127.0.0.1', port('41240')), 2).close()
    except OSError:
        print('the read server does not answer', flush=True)
        sys.exit(2)
files = [f for f in text('files.txt').split('\n') if f]
own = [os.path.basename(f) for f in glob.glob(env.get('CREDENTIALS_DIRECTORY', '/nonexistent') + '/*') if can(f)]
seen = 0
for f in glob.glob('/proc/[0-9]*/cmdline'):
    if f.split('/')[2] == str(os.getpid()):
        continue
    try:
        with open(f, 'rb') as h:
            seen += b'made-up-not' in h.read()
    except OSError:
        pass
print(f"SEES {name} (user {os.getuid()}) | given to it: {' '.join(sorted(own)) or '-'} | reads on the disk: {' '.join(f for f in files if can(f)) or '-'} | command lines of others with the RPC address: {seen}{' | --origin and its value: ' + str(argv[-2:][0] == '--origin' and len(argv[-1]) > 80) if name == 'herald' else ''}", flush=True)
if HELD:
    print(f"HOLDS {name}: {'; '.join(HELD)}", flush=True)


def report():   # the keeper's own report for the read server, another user: by rename, readable for everybody whatever the unit's UMask is
    f = conf['health_file'] if conf['health_file'].startswith(ROOT) else os.path.join(ROOT, conf['health_file'].lstrip('/'))
    while True:
        with open(f + '.tmp', 'w') as h:
            json.dump({'v': 1, 'at': int(time.time()), 'turn': 60, 'funding': {'level': 'ok', 'unpaid_writes': 0, 'unpaid_kinds': {}, 'unpaid_since': None, 'days_left': 21.4, 'sol_per_day': 1.1, 'basis': 'estimate', 'sol_usable': 23.5, 'sol_short': 0, 'sol': {'funders': 20, 'delay': 2.5, 'reveal': 1}, 'wallets': {'funders': 4, 'delay': 32, 'delay_can_pay': 32, 'reveal': 150, 'reveal_can_pay': 150}}, 'settling': {}}, h)
        os.chmod(f + '.tmp', 0o644)
        os.rename(f + '.tmp', f)
        time.sleep(2)


if conf.get('health_file'):
    threading.Thread(target=report, daemon=True).start()
if name == 'mute':
    since = time.time()

    def ended(*_):
        print(f'MUTE for {time.time() - since:.0f} s', flush=True)
        os._exit(0)
    signal.signal(signal.SIGTERM, ended)
if name == 'herald':
    time.sleep(float(text('late') or 0))
for p in PORTS:
    if p:
        threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', port(p)), Answer).serve_forever, daemon=True).start()
threading.Event().wait()
