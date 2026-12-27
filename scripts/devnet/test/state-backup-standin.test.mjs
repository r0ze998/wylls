// The encrypted backup (production/state-backup.mjs, backup-gather.sh, wylls-backup.service): its edges, above all what is left behind when it
// is cut off. NO KEY: `openssl` is a stand-in that encrypts nothing (production/bootstrap/rehearsal/fake-openssl.mjs), the state is made up,
// its seeds are lines of text. The round trip through the real `openssl`: state-backup.test.mjs. A server rebuilt from one: server-move.test.mjs.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { forKeeping, STATE, storeProblem } from '../production/bootstrap/move-lib.mjs';
import { fakeOpenssl, madeUpPair } from '../production/bootstrap/rehearsal/fake-openssl.mjs';
import { madeUpBundle, oldMachine, sums } from '../production/bootstrap/rehearsal/made-up-state.mjs';

const PROD = path.join(path.dirname(fileURLToPath(import.meta.url)), '../production'), TOOL = path.join(PROD, 'state-backup.mjs');
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'state-backup-'))), at = (...p) => path.join(T, ...p);
const started = []; // (the programs of this file only, by their numbers)
after(() => { for (const p of started) try { process.kill(p, 'SIGKILL'); } catch { /* it ended */ } fs.rmSync(T, { recursive: true, force: true }); });
fs.mkdirSync(at('tmp'));
process.env.WYLLS_OPENSSL = fakeOpenssl(T); // (for every program that is started from here: the real one is never reached)
const own = madeUpPair(T, 'own'); fs.renameSync(own.pub, at('pub.pem')); fs.renameSync(own.key, at('key.pem'));
const run = (args, env = {}, tool = TOOL, flags = []) => { const r = spawnSync(process.execPath, [...flags, tool, ...args], { encoding: 'utf8', env: { ...process.env, TMPDIR: at('tmp'), ...env } }); return { status: r.status, out: r.stdout + r.stderr }; };
let n = 0;
/** A fresh gathered directory and an empty place for the backup → {dir, out, pack()}. */
const fresh = (o) => { const d = at(`c${++n}`), dir = madeUpBundle(path.join(d, 'state'), o), out = path.join(d, 'out'); return { dir, out, pack: (...more) => run(['pack', '--gathered', dir, '--recipient', at('pub.pem'), '--out', out, ...more]) }; };
const refused = (r, re) => { assert.equal(r.status, 1, r.out); assert.match(r.out, re); };

test('pack → check → open: what went in comes out, for the owner only; another pair and one changed bit do not open it; no open copy stays', () => {
  const c = fresh(), r = c.pack(); assert.equal(r.status, 0, r.out); assert.match(r.out, /WARN not sent/);
  const [f, ...rest] = fs.readdirSync(c.out), file = path.join(c.out, f); assert.deepEqual(rest, []); assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const k = run(['check', file, '--key', at('key.pem')]); assert.equal(k.status, 0, k.out); assert.doesNotMatch(k.out, /last copy of a move/);
  const o = run(['open', file, '--key', at('key.pem'), '--to', at('opened')]); assert.equal(o.status, 0, o.out);
  for (const s of STATE.filter((x) => x.need)) assert.deepEqual(fs.readFileSync(at('opened', s.from)), fs.readFileSync(path.join(c.dir, s.from)), s.from);
  refused(run(['check', file, '--key', madeUpPair(T, 'another').key]), /cannot be opened/);
  const hurt = at('hurt.cms'), b = fs.readFileSync(file); b[b.length >> 1] ^= 1; fs.writeFileSync(hurt, b); refused(run(['open', hurt, '--key', at('key.pem'), '--to', at('no')]), /cannot be opened/);
  assert.deepEqual([fs.readdirSync(at('tmp')), fs.existsSync(at('no'))], [[], false]);
});
const CODE = 'c0de'.repeat(6);
test('while the services go on: the half last line of the judge stays out, and so do the two values that would tell the visitors\' addresses', () => {
  const c = fresh(), archive = path.join(c.dir, 'judges/archive-w4.jsonl'), relay = path.join(c.dir, 'gateway/relay-state.json');
  const state = { quota: { [`addr:${CODE}`]: { day: 7, left: 2 } }, quotaSecret: { day: 7, at: 1, secret: 'made up' }, sponsorJoin: { day: '2026-12-26', count: 3, secret: 'made up too', ips: { [CODE]: 1 } }, relayPending: {} };
  fs.writeFileSync(archive, '{"turn":1}\n{"turn":2}\n{"tur'); fs.writeFileSync(relay, JSON.stringify(state)); sums(c.dir);
  const r = c.pack(); assert.equal(r.status, 0, r.out); assert.match(r.out, /NOTE left out +quotaSecret and sponsorJoin\.secret/);
  const o = run(['open', path.join(c.out, fs.readdirSync(c.out)[0]), '--key', at('key.pem'), '--to', at('opened2')]); assert.equal(o.status, 0, o.out);
  assert.equal(fs.readFileSync(at('opened2/judges/archive-w4.jsonl'), 'utf8'), '{"turn":1}\n{"turn":2}\n');
  const { quotaSecret, sponsorJoin: { secret, ...join }, ...kept } = state; assert.ok(quotaSecret && secret);
  assert.deepEqual(JSON.parse(fs.readFileSync(at('opened2/gateway/relay-state.json'), 'utf8')), { ...kept, sponsorJoin: join }, 'and nothing else is left out');
  // a gateway that has no such values (today's): not one byte is changed
  const plain = '{ "quota": {},\n  "sponsorJoin": { "day": "2026-12-26" } }\n'; assert.deepEqual([forKeeping(plain), forKeeping('{"quota":{}}'), forKeeping('null')], [{ text: plain, left: [] }, { text: '{"quota":{}}', left: [] }, { text: 'null', left: [] }]);
});
test('what an older gateway wrote of visitors\' addresses is in no copy: the address itself, beside a player\'s transaction too, and the hash that anybody can try out. The day\'s totals and the counts by player are', () => {
  const HASH = '0123456789abcdef', A = '203.0.113.7', B = '2001:db8:1:2::/64', own = { day: 7, left: 3, lamports: 5 };
  const older = {
    quota: { [`addr:${A}`]: own, [`addr:${B}`]: own, 'citizen:made-up': own }, quotaSecret: undefined, invitesUsed: { x: 1 },
    relayPending: { sig1: { kind: 'Join', feePayer: 'p', quotaKey: `addr:${A}`, moved: '1' }, sig2: { kind: 'Harvest', feePayer: 'p', quotaKey: 'citizen:made-up', moved: '2' } },
    sponsorJoin: { day: '2026-12-26', count: 3, lamports: 9, wallets: { w: 1 }, guests: { g: 1 }, ips: { [HASH]: 2 }, villages: { count: 1, ips: { [HASH]: 1 } }, acts: { count: 4, lamports: 2, wallets: { w: 4 }, ips: { [HASH]: 4 } } },
    sponsorVillageDone: { wallets: { w: '2026-12-26' }, guests: {} } };
  const { text, left } = forKeeping(JSON.stringify(older)), kept = JSON.parse(text);
  for (const x of [A, B, '2001:db8', HASH]) assert.ok(!text.includes(x), `${x} is in the copy`);
  assert.deepEqual([kept.quota, kept.relayPending, kept.sponsorJoin, kept.sponsorVillageDone, kept.invitesUsed], [
    { 'citizen:made-up': own }, { ...older.relayPending, sig1: { ...older.relayPending.sig1, quotaKey: 'address' } },
    { ...older.sponsorJoin, ips: {}, villages: { count: 1, ips: {} }, acts: { ...older.sponsorJoin.acts, ips: {} } }, older.sponsorVillageDone, { x: 1 }], 'and nothing else is left out');
  assert.deepEqual(left, ['what an older gateway wrote down of addresses (6 places)']);
  // half changed over: what has a code already keeps it
  const both = forKeeping(JSON.stringify({ quota: { [`addr:${CODE}`]: own, [`addr:${A}`]: own }, quotaSecret: { secret: 'x' }, sponsorJoin: { ips: { [CODE]: 1, [HASH]: 1 }, groups: { [CODE]: 2 } } }));
  assert.deepEqual([JSON.parse(both.text), both.left], [{ quota: { [`addr:${CODE}`]: own }, sponsorJoin: { ips: { [CODE]: 1 }, groups: { [CODE]: 2 } } }, ['quotaSecret', 'what an older gateway wrote down of addresses (2 places)']]);
});
const FEED = 'keeper/keeper.journal.sqlite.feed', files = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort().map((f) => [f, fs.readFileSync(path.join(d, f), 'utf8')]) : null);
test('what the keeper has read of the chain is in the backup, from a server and from the old machine; one that is not whole stays out, and what that costs is said', () => {
  const opened = (out, to) => { const o = run(['open', path.join(out, fs.readdirSync(out)[0]), '--key', at('key.pem'), '--to', at(to)]); assert.equal(o.status, 0, o.out); return files(at(to, FEED)); };
  const c = fresh(), r = c.pack(); assert.equal(r.status, 0, r.out); assert.doesNotMatch(r.out, /\.feed/); assert.equal(files(path.join(c.dir, FEED)).length, 2); assert.deepEqual(opened(c.out, 'opened-feed'), files(path.join(c.dir, FEED)));
  const old = oldMachine(at('old-feed')), ps = at('ps-feed'), out = at('o-feed'); fs.writeFileSync(ps, '#!/bin/sh\necho nothing\n', { mode: 0o755 });
  const l = run(['pack', '--last', ...old.args, '--recipient', at('pub.pem'), '--out', out], { WYLLS_PS: ps }); assert.equal(l.status, 0, l.out); assert.equal(files(path.join(old.run, 'keeper-a/keeper.journal.sqlite.feed')).length, 2); assert.deepEqual(opened(out, 'opened-old-feed'), files(path.join(old.run, 'keeper-a/keeper.journal.sqlite.feed')));
  const says = /NOTE left out +keeper\/keeper\.journal\.sqlite\.feed: .*reads the whole history again/;
  const hurt = fresh(); fs.truncateSync(path.join(hurt.dir, FEED, 'seg-000001.log'), 3); sums(hurt.dir); const h = hurt.pack(); assert.equal(h.status, 0, h.out); assert.match(h.out, /seg-000001\.log/); assert.match(h.out, says); assert.equal(opened(hurt.out, 'opened-hurt'), null);
  const none = fresh({ leave: [FEED] }), n0 = none.pack(); assert.equal(n0.status, 0, n0.out); assert.match(n0.out, says);
});
test('a large file is read piece by piece (the journal and what the keeper has read grow by the day, the unit has 768 MB), and the backup is packed: it is sent away every hour', () => {
  const c = fresh(), [records, list] = ['seg-000001.log', 'manifest.json'].map((f) => path.join(c.dir, FEED, f)), m = JSON.parse(fs.readFileSync(list, 'utf8')), big = 3 << 20;
  fs.writeFileSync(records, 'r'.repeat(big)); m.segments[0].bytes = big; fs.writeFileSync(list, JSON.stringify(m)); sums(c.dir);
  fs.writeFileSync(at('whole.mjs'), "import fs from 'node:fs';\nconst real = fs.readFileSync; if (process.argv[1]?.endsWith('state-backup.mjs')) fs.readFileSync = (f, ...a) => { const b = real(f, ...a); if (b.length > 2 << 20) throw new Error(`${f} was read whole`); return b; };\n");
  const r = run(['pack', '--gathered', c.dir, '--recipient', at('pub.pem'), '--out', c.out], { NODE_OPTIONS: `--import=${pathToFileURL(at('whole.mjs')).href}` });
  assert.equal(r.status, 0, r.out); assert.match(r.out, /OK   packed/); assert.doesNotMatch(r.out, /\.feed/);
  const [f] = fs.readdirSync(c.out), sent = fs.statSync(path.join(c.out, f)).size; assert.ok(sent < big / 10, `${sent} bytes for ${big} equal ones`);
});
test('what could not be restored from is not called a backup', () => {
  for (const s of STATE.filter((x) => x.need)) refused(fresh({ leave: [s.from] }).pack(), new RegExp(s.from.replaceAll('.', '\\.')));
  const c = fresh(); fs.writeFileSync(path.join(c.dir, 'gateway/relay-state.json'), '{"half'); refused(c.pack(), /relay-state\.json is not whole/); assert.deepEqual(fs.readdirSync(c.out), []);
  const l = fresh(); fs.symlinkSync('/etc/hosts', path.join(l.dir, 'gateway/resident-turns/x')); refused(l.pack(), /neither a file nor a directory/);
});
test('the private key on the server is refused; so is a program that does not send', () => {
  const c = fresh(); fs.writeFileSync(at('both.pem'), '-----BEGIN PRIVATE KEY-----\nmade up, these words are all that is looked at\n');
  refused(run(['pack', '--gathered', c.dir, '--recipient', at('both.pem'), '--out', c.out]), /PRIVATE key/);
  refused(c.pack('--send', '/usr/bin/false {}'), /NOT sent away/); assert.equal(fs.readdirSync(c.out).length, 1, 'it stays here');
  refused(fresh().pack('--send', '/no/such/program {}'), /NOT sent away/);
  refused(fresh().pack('--send', '/bin/cp'), /\{\} must stand/);
  refused(run(['pack', '--gathered', c.dir, '--server', '--recipient', at('pub.pem'), '--out', c.out]), /one of/);
});
test('--keep removes older files of this tool and nothing else', () => {
  const c = fresh(); fs.mkdirSync(c.out);
  for (const f of ['wylls-w4-20261201T000000Z.tar.cms', 'wylls-w4-20261201T010000Z.tar.cms', 'wylls-w4-20261201T020000Z-last.tar.cms', 'notes.txt', 'wylls-w4-old.tar.cms']) fs.writeFileSync(path.join(c.out, f), 'x');
  const r = c.pack('--keep', '1'); assert.equal(r.status, 0, r.out); const made = /wylls-w4-\S+\.cms/.exec(r.out)[0];
  assert.deepEqual(fs.readdirSync(c.out).filter((f) => f !== made).sort(), ['notes.txt', 'wylls-w4-20261201T000000Z.tar.cms', 'wylls-w4-20261201T020000Z-last.tar.cms', 'wylls-w4-old.tar.cms'], 'the first of a day stays');
});
test('--away: a backup that has nowhere to go is told, `none` is an answer; a place that is away does not stop the tidying', () => {
  const c = fresh(); refused(c.pack('--away'), /on this machine only/); assert.equal(fs.readdirSync(c.out).length, 1, 'it was made all the same');
  const d = fresh(), r = d.pack('--away', '--send', 'none'); assert.equal(r.status, 0, r.out);
  const e = fresh(); fs.mkdirSync(e.out); for (const h of ['00', '01', '02']) fs.writeFileSync(path.join(e.out, `wylls-w4-20261201T${h}0000Z.tar.cms`), 'x');
  refused(e.pack('--keep', '1', '--send', '/usr/bin/false {}'), /NOT sent away/); assert.equal(fs.readdirSync(e.out).length, 2, 'the new one and the first of that day');
  assert.match(run(['pack', '--gathered', fresh({ leave: ['mcp/keys.json'] }).dir, '--recipient', at('pub.pem'), '--out', at('o9')]).out, /NOTE left out +mcp\/keys\.json/);
});
test('the last copy marks the old machine before it looks, and takes the mark away when nothing was packed', () => {
  const root = at('old-run'), bundle = fresh().dir, ps = at('ps-old'), c = at('o-old');
  for (const [f, t] of [['keeper.seed', 'keeper-a/'], ['keeper.token', 'keeper-a/'], ['keeper.toml', 'keeper-a/'], ['keeper.journal.sqlite', 'keeper-a/']]) { fs.mkdirSync(path.join(root, t), { recursive: true }); fs.copyFileSync(path.join(bundle, 'keeper', f), path.join(root, t, f)); }
  for (const f of ['relay-master.seed', 'invite.secret', 'relay-state.json']) { fs.mkdirSync(path.join(root, 'relay'), { recursive: true }); fs.copyFileSync(path.join(bundle, 'gateway', f), path.join(root, 'relay', f)); }
  fs.mkdirSync(path.join(root, 'world-goals-4')); fs.copyFileSync(path.join(bundle, 'judges/archive-w4.jsonl'), path.join(root, 'world-goals-4/archive-w4.jsonl'));
  // a try before that day, while everything runs (step 10 of the guide): a copy that opens, and this machine stays what it is
  fs.writeFileSync(ps, '#!/bin/sh\necho "/bin/zsh /x/run-gateway-w4.sh"\n', { mode: 0o755 }); const before = fs.readdirSync(root).sort();
  const t = run(['pack', '--old-machine', root, '--recipient', at('pub.pem'), '--out', at('o-try')], { WYLLS_PS: ps }); assert.equal(t.status, 0, t.out); assert.deepEqual(fs.readdirSync(root).sort(), before);
  const opens = run(['check', path.join(at('o-try'), fs.readdirSync(at('o-try'))[0]), '--key', at('key.pem')]); assert.equal(opens.status, 0, opens.out); assert.match(opens.out, /^OK +opened .* all whole$/m); assert.deepEqual(fs.readdirSync(at('tmp')), []);
  const mark = path.join(root, 'MOVED-TO-SERVER'), last = (line, ...more) => { fs.writeFileSync(ps, `#!/bin/sh\ntest -e "${mark}" || echo "run-keeper-w4.sh no mark yet"\necho "${line}"\n`, { mode: 0o755 }); return run(['pack', '--last', '--old-machine', root, '--recipient', at('pub.pem'), '--out', c, ...more], { WYLLS_PS: ps }); };
  refused(last('/bin/zsh /x/run-gateway-w4.sh'), /still runs here: the loop run-gateway-w4\.sh/); assert.ok(!fs.existsSync(mark), 'nothing was packed: no mark');
  // (this copy too lies about for as long as somebody keeps it)
  const relay = path.join(root, 'relay/relay-state.json'), was = fs.readFileSync(relay); fs.writeFileSync(relay, JSON.stringify({ joined: 7, quota: { 'addr:203.0.113.7': { day: 7, left: 1 } }, quotaSecret: { day: 7, at: 1, secret: 'made up' }, sponsorJoin: { day: '2026-12-26', secret: 'made up too' } }));
  const sent = last('nothing', '--send', '/usr/bin/false {}'); refused(sent, /NOT sent away/); assert.match(sent.out, /NOTE left out +quotaSecret and sponsorJoin\.secret and what an older gateway wrote down of addresses \(1 place\) from gateway\/relay-state\.json: .*counts by address and network begin again/); assert.ok(fs.existsSync(mark), 'packed but not sent: the mark stays');
  const o = run(['open', path.join(c, fs.readdirSync(c)[0]), '--key', at('key.pem'), '--to', at('opened-last')]); assert.equal(o.status, 0, o.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(at('opened-last/gateway/relay-state.json'), 'utf8')), { joined: 7, quota: {}, sponsorJoin: { day: '2026-12-26' } }, 'without the two secrets of the day, and without an address'); fs.writeFileSync(relay, was);
});
test('what still runs on the old machine is named with its number, a loop before its program, and with how it is stopped', () => {
  const old = oldMachine(at('old-runs')), ps = at('ps-runs'), out = at('o-runs');
  // (as the real `ps`: a number only when `pid=` is asked for)
  fs.writeFileSync(ps, '#!/bin/sh\ncase "$2" in pid=,*) a=" 4712 " b="  470 " c="  411 ";; esac\necho "$a/x/world4/bin/frontier-keeper --config keeper-a/keeper.toml"\necho "$b/bin/zsh /x/world4/run-keeper-w4.sh"\necho "$c/x/bin/frontier-keeper --config keeper-a/keeper.toml"\n', { mode: 0o755 });
  refused(run(['pack', '--last', ...old.args, '--recipient', at('pub.pem'), '--out', out], { WYLLS_PS: ps }), /still runs here: the loop run-keeper-w4\.sh \(470\), keeper A \(4712\)\. Switch its restart jobs off first .*launchctl bootout.* `kill` and the number, in this order: .*leave them alone/);
  assert.ok(!fs.existsSync(out) && !fs.existsSync(path.join(old.run, 'MOVED-TO-SERVER')));
});

test('the last copy says what the old machine\'s herald knows of the world, when it is told which one to ask: the server compares before the world starts there', async () => {
  const old = oldMachine(at('old-asks')), ps = at('ps-asks'); fs.writeFileSync(ps, '#!/bin/sh\necho nothing\n', { mode: 0o755 });
  const last = (out, ...more) => { fs.rmSync(path.join(old.run, 'MOVED-TO-SERVER'), { force: true }); return run(['pack', '--last', ...old.args, '--recipient', at('pub.pem'), '--out', at(out), ...more], { WYLLS_PS: ps }); };
  const about = (out) => { const o = run(['open', path.join(at(out), fs.readdirSync(at(out))[0]), '--key', at('key.pem'), '--to', at(`${out}-opened`)]); assert.equal(o.status, 0, o.out); return JSON.parse(fs.readFileSync(at(`${out}-opened`, 'BUNDLE.json'), 'utf8')); };
  // (a herald: made up, in a program of its own, at a port that was free)
  const serve = async (body, code = 200) => {
    const c = spawn(process.execPath, ['-e', `require('http').createServer((q, r) => { r.statusCode = q.url === '/h/status' ? ${code} : 404; r.end(${JSON.stringify(JSON.stringify(body))}); }).listen(0, '127.0.0.1', function () { console.log(this.address().port); })`], { stdio: ['ignore', 'pipe', 'inherit'] }); started.push(c.pid);
    return `http://127.0.0.1:${String(await new Promise((done) => { c.stdout.once('data', done); })).trim()}`;
  };
  const herald = await serve({ foldedThrough: 7085, provinces: 67, events: '8580', season: { statusName: 'Running' } }), r = last('o-asks', '--herald', herald);
  assert.equal(r.status, 0, r.out); assert.doesNotMatch(r.out, /WARN no herald/); assert.deepEqual(about('o-asks').herald, { transactions: 7085, provinces: 67 });
  // it is never asked without a word: whichever herald answers at a port may be another world's
  const without = last('o-asks-not'); assert.equal(without.status, 0, without.out); assert.match(without.out, /WARN no herald .*the server cannot compare/); assert.equal(about('o-asks-not').herald, undefined);
  // nobody there, an answer without the numbers, another machine: nothing is packed, and this machine is not marked
  const mark = path.join(old.run, 'MOVED-TO-SERVER');
  for (const [i, [a, re]] of [['http://127.0.0.1:65535', /no herald answers at/], [await serve({ season: {} }), /no herald answers at/], [await serve({ foldedThrough: 1, provinces: 1 }, 503), /no herald answers at/], ['http://herald.example:41240', /the address of the herald on this machine/]].entries()) { refused(last(`o-none-${i}`, '--herald', a), re); assert.deepEqual([fs.existsSync(at(`o-none-${i}`)), fs.existsSync(mark)], [false, false], a); }
});
// --- cut off: a program that never ends stands in for openssl or for the sending, and the tool is told to stop while it works
const gone = (pid) => { try { process.kill(pid, 0); return false; } catch { return true; } };
/** A place of its own: `dir`, `tmp` (what is open must be in there), and `cut(signal, args, env)` → {end, out, pid of the slow program}. */
const place = (name) => {
  const dir = at(`cut-${name}`), tmp = path.join(dir, 'tmp'), ready = path.join(dir, 'ready'), slow = path.join(dir, 'slow'); fs.mkdirSync(tmp, { recursive: true });
  // (openssl's version, then the open text or the half file where the real one would write it, then nothing for a minute)
  fs.writeFileSync(slow, `#!/bin/sh\n[ "$1" = version ] && { echo "OpenSSL 3.9.9 made-up"; exit 0; }\nwhile [ $# -gt 0 ]; do [ "$1" = -out ] && echo made-up-secret > "$2"; shift; done\necho $$ > "${ready}.new"; mv "${ready}.new" "${ready}"\nexec sleep 60\n`, { mode: 0o755 });
  const begin = async (args, env = {}) => {
    fs.rmSync(ready, { force: true }); const c = spawn(process.execPath, [TOOL, ...args], { env: { ...process.env, TMPDIR: tmp, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); started.push(c.pid);
    const r = { c, out: '' }; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { r.out += d; }); r.end = new Promise((done) => { c.on('exit', (code, signal) => done(code ?? signal)); });
    for (let i = 0; !fs.existsSync(ready); i++) { assert.ok(i < 600 && c.exitCode === null, `it never came so far: ${r.out}`); await new Promise((n) => { setTimeout(n, 50); }); }
    r.slow = Number(fs.readFileSync(ready, 'utf8')); started.push(r.slow); return r;
  };
  const cut = async (signal, args, env) => { const r = await begin(args, env); r.c.kill(signal); const end = await r.end; await new Promise((n) => { setTimeout(n, 50); }); return { end, out: r.out, slow: r.slow }; };
  return { dir, tmp, slow, begin, cut };
};
/** Every place where an open copy or a half file could stay → what is there. */
const left = (...dirs) => dirs.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).map((f) => `${path.basename(d)}/${f}`) : []));

test('cut off in the middle (Ctrl-C, a stop, a closed window): no open copy stays, no half file, no program at work', { timeout: 120_000 }, async () => {
  const b = fresh(); b.pack(); const file = path.join(b.out, fs.readdirSync(b.out)[0]);
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) await Promise.all([
    ['pack', (p) => ['pack', '--gathered', b.dir, '--recipient', at('pub.pem'), '--out', path.join(p.dir, 'out')]],
    ['open', (p) => ['open', file, '--key', at('key.pem'), '--to', path.join(p.dir, 'opened')]],
    ['check', () => ['check', file, '--key', at('key.pem')]],
  ].map(async ([what, args]) => {
    const p = place(`${what}-${signal}`), r = await p.cut(signal, args(p), { WYLLS_OPENSSL: p.slow });
    assert.deepEqual([r.end, left(p.tmp, path.join(p.dir, 'out')), fs.readdirSync(p.dir).filter((f) => f.startsWith('opened')), gone(r.slow)], [code, [], [], true], `${what} ${signal}: ${r.out}`);
    assert.match(r.out, /STOP .*cut off/, what);
  }));
});
test('killed without a warning (kill -9, a power cut): the next command takes the open copy away and says so; one that is at work is left alone', { timeout: 120_000 }, async () => {
  const b = fresh(); b.pack(); const file = path.join(b.out, fs.readdirSync(b.out)[0]), p = place('kill-9'), out = path.join(p.dir, 'out'), slow = { WYLLS_OPENSSL: p.slow };
  const pack = ['pack', '--gathered', b.dir, '--recipient', at('pub.pem'), '--out', out], open = (to) => ['open', file, '--key', at('key.pem'), '--to', path.join(p.dir, to)];
  const now = () => [left(p.tmp).length, left(out).length, fs.readdirSync(p.dir).filter((f) => f.startsWith('one')).length];
  await p.cut('SIGKILL', pack, slow); assert.deepEqual(now(), [1, 1, 0], 'as it is after a kill: an open copy, a half file');
  await p.cut('SIGKILL', ['check', file, '--key', at('key.pem')], slow); assert.deepEqual(now(), [1, 1, 0], 'its own; the one of before is gone');
  await p.cut('SIGKILL', open('one'), slow); assert.deepEqual(now(), [0, 1, 1]); assert.ok(!fs.existsSync(path.join(p.dir, 'one')), 'a half one never has the name that was asked for');
  const works = await p.begin(['check', file, '--key', at('key.pem')], slow), its = fs.readdirSync(p.tmp).filter((f) => f.includes(`-${works.c.pid}-`)); assert.equal(its.length, 1);
  const r = run(open('two'), { TMPDIR: p.tmp }); assert.equal(r.status, 0, r.out); assert.match(r.out, /NOTE .*cut off/);
  assert.deepEqual([fs.readdirSync(p.tmp), fs.readdirSync(p.dir).filter((f) => /^(one|two)/.test(f))], [its, ['two']], 'only the open copy of the one that is at work');
  works.c.kill('SIGTERM'); await works.end;
  const again = run(pack, { TMPDIR: p.tmp }); assert.equal(again.status, 0, again.out); assert.deepEqual([left(p.tmp), left(out).filter((f) => !f.endsWith('.tar.cms'))], [[], []], 'the half file too');
});
test('the last copy, cut off: before it was made the world stays here; after that it has moved, sent or not', { timeout: 120_000 }, async () => {
  const p = place('last'), root = at('old-run'), out = path.join(p.dir, 'out'), mark = path.join(root, 'MOVED-TO-SERVER'), ps = path.join(p.dir, 'ps'); // (the made-up old machine of the test before)
  fs.rmSync(mark, { force: true }); fs.writeFileSync(ps, '#!/bin/sh\necho nothing\n', { mode: 0o755 });
  const last = (to = out, ...more) => ['pack', '--last', '--old-machine', root, '--recipient', at('pub.pem'), '--out', to, ...more], env = { WYLLS_PS: ps }, slow = { ...env, WYLLS_OPENSSL: p.slow }, says = () => fs.readFileSync(mark, 'utf8');
  for (const s of ['SIGINT', 'SIGHUP']) { const r = await p.cut(s, last(), slow); assert.ok(!fs.existsSync(mark), 'nothing was made: no mark'); assert.match(r.out, /the world stays on this machine/); }
  // killed: the mark cannot be taken away. It says itself that nothing was made, for mac-job.sh and for the next try
  const k = await p.begin(last(), slow); assert.match(says(), new RegExp(`^packing ${k.c.pid} ${out}/wylls-w4-\\S+-last\\.tar\\.cms\\n`));
  refused(run(last(), { ...env, TMPDIR: p.tmp }), /at this moment/); assert.match(says(), new RegExp(`^packing ${k.c.pid} `), 'the one at work keeps its mark');
  k.c.kill('SIGKILL'); await k.end; assert.match(says(), /^packing /);
  const r = run(last(), { ...env, TMPDIR: p.tmp }); assert.equal(r.status, 0, r.out); assert.match(says(), /^a last copy was taken /); assert.equal(left(out).length, 1); assert.deepEqual(left(p.tmp), []);
  // made, and cut off while it was sent: the copy is here, and the mark stays
  fs.rmSync(mark); const sending = await p.cut('SIGINT', last(path.join(p.dir, 'out2'), '--send', `${p.slow} {}`), env); assert.match(says(), /^a last copy was taken /); assert.equal(left(path.join(p.dir, 'out2')).length, 1); assert.deepEqual([left(p.tmp), gone(sending.slow)], [[], true]);
  assert.match(sending.out, /NOT sent/);
});
test('the server\'s own copy, cut off while root\'s script gathers: nothing open stays', { timeout: 120_000 }, async () => {
  const p = place('gather'), root = path.join(p.dir, 'srv'), bin = path.join(p.dir, 'bin'); server(root); fs.mkdirSync(bin); fs.copyFileSync(p.slow, path.join(bin, 'sqlite3')); fs.chmodSync(path.join(bin, 'sqlite3'), 0o755);
  const r = await p.cut('SIGTERM', ['pack', '--server', '--recipient', at('pub.pem'), '--out', path.join(p.dir, 'out')], { WYLLS_ROOT: root, PATH: `${bin}:${process.env.PATH}` });
  assert.deepEqual([r.end, left(p.tmp, path.join(p.dir, 'out'))], [143, []], r.out);
});
test('lay --restore: the server is lost, and its hourly backup is put onto the old machine', () => {
  const run1 = at('old-lay'), hourly = fresh({ about: { writersStopped: false, takenAt: new Date(Date.now() - 30 * 3600_000).toISOString() } }).dir, ps = at('ps-lay');
  fs.mkdirSync(path.join(run1, 'keeper-a'), { recursive: true }); fs.writeFileSync(path.join(run1, 'keeper-a/keeper.toml'), 'mine'); fs.writeFileSync(path.join(run1, 'keeper-a/keeper.journal.sqlite'), 'older'); fs.writeFileSync(path.join(run1, 'MOVED-TO-SERVER'), '');
  fs.writeFileSync(ps, '#!/bin/sh\necho nothing\n', { mode: 0o755 });
  const lay = (...more) => run(['lay', hourly, '--old-machine', run1, ...more], { WYLLS_PS: ps });
  refused(lay(), /--restore/); assert.equal(fs.readFileSync(path.join(run1, 'keeper-a/keeper.journal.sqlite'), 'utf8'), 'older', 'refused: nothing was touched');
  const r = lay('--restore'); assert.equal(r.status, 0, r.out); assert.deepEqual(fs.readFileSync(path.join(run1, 'keeper-a/keeper.journal.sqlite')), fs.readFileSync(path.join(hourly, 'keeper/keeper.journal.sqlite')));
  assert.equal(fs.readFileSync(path.join(run1, 'keeper-a/keeper.toml'), 'utf8'), 'mine'); assert.ok(fs.readdirSync(path.join(run1, 'keeper-a')).some((f) => /^keeper\.journal\.sqlite\.before-/.test(f)));
  assert.deepEqual(files(path.join(run1, 'keeper-a/keeper.journal.sqlite.feed')), files(path.join(hourly, FEED)), 'and what the keeper had read of the chain');
  refused(run(['pack', '--restore', '--gathered', hourly, '--recipient', at('pub.pem'), '--out', at('o-no')]), /unknown argument/);
});
test('the lines that make the key, in the guide and in the head of the tool: typed twice the first key stays, and a try that was cut off is made anew', () => {
  const linesOf = (f) => fs.readFileSync(f, 'utf8').split('\n').map((l) => l.replace(/^(\/\/)? */, '')).filter((l) => /^(mkdir|\[) .*wylls-backup-key/.test(l)), lines = linesOf(TOOL);
  assert.equal(lines.length, 2); assert.deepEqual(linesOf(path.join(PROD, 'bootstrap/README.md')), lines);
  // the stand-in makes no key. It does what OpenSSL 3 does: the old file is empty before anything is asked
  const home = at('owner'), bin = at('owner-bin'), k = path.join(home, 'wylls-backup-key/wylls-backup-key.pem'); fs.mkdirSync(home); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'openssl'), '#!/bin/sh\nwhile [ $# -gt 0 ]; do case $1 in -keyout) k=$2 ;; -out) c=$2 ;; esac; shift; done\n: > "$k"\n[ "$TRY" != cut ] || exit 1\necho "made up: $TRY" > "$k"; echo "made up" > "$c"\n', { mode: 0o755 });
  const type = (TRY) => { const r = spawnSync('/bin/sh', ['-c', lines.join('\n')], { encoding: 'utf8', env: { HOME: home, PATH: `${bin}:/usr/bin:/bin`, TRY } }); return [r.status, r.stdout.trim(), fs.readFileSync(k, 'utf8').trim()]; };
  assert.deepEqual([type('cut'), type('first'), type('second')], [[1, '', ''], [0, '', 'made up: first'], [0, 'There is a key already. Nothing was made.', 'made up: first']]);
  assert.equal(fs.statSync(path.dirname(k)).mode & 0o777, 0o700); assert.deepEqual(fs.readdirSync(path.dirname(k)).sort(), ['wylls-backup-key.pem', 'wylls-backup-recipient.pem']);
});
test('open never writes over a directory that is there, and a Mac\'s own LibreSSL is named', () => {
  const c = fresh(); c.pack(); const f = path.join(c.out, fs.readdirSync(c.out)[0]);
  refused(run(['open', f, '--key', at('key.pem'), '--to', T]), /is there already/); assert.ok(fs.existsSync(at('key.pem')));
  fs.writeFileSync(at('libre'), '#!/bin/sh\necho "LibreSSL 3.3.6"\n', { mode: 0o755 }); refused(run(['check', f, '--key', at('key.pem')], { WYLLS_OPENSSL: at('libre') }), /OpenSSL 3 or newer/);
});
test('started through a link, as the unit does, it runs', () => {
  fs.symlinkSync(path.resolve(PROD, '../../..'), at('current')); const linked = at('current/scripts/devnet/production/state-backup.mjs'), move = at('current/scripts/devnet/production/bootstrap/world-move.mjs');
  for (const flags of [[], ['--preserve-symlinks-main']]) for (const t of [linked, move]) refused(run(['nonsense'], {}, t, flags), /usage/);
});

const gather = (root, to) => { fs.mkdirSync(to, { recursive: true }); const r = spawnSync('/bin/sh', [path.join(PROD, 'backup-gather.sh'), to], { encoding: 'utf8', env: { ...process.env, WYLLS_ROOT: root } }); return { status: r.status, out: r.stdout + r.stderr }; };
/** A server's directories holding a made-up bundle. */
const server = (root) => { const b = madeUpBundle(`${root}-b`); for (const s of STATE) if (fs.existsSync(path.join(b, s.from))) { fs.mkdirSync(path.dirname(path.join(root, s.to)), { recursive: true }); fs.cpSync(path.join(b, s.from), path.join(root, s.to), { recursive: true }); } fs.writeFileSync(path.join(root, '/var/lib/wylls/world-goals/answer.json'), '{}'); return b; };
test('backup-gather.sh takes everything that STATE names, from where STATE says', () => {
  const root = at('srv'); server(root); const r = gather(root, at('g1')); assert.equal(r.status, 0, r.out);
  for (const s of STATE) assert.ok(fs.existsSync(at('g1/state', s.from)), s.from);
  const script = fs.readFileSync(path.join(PROD, 'backup-gather.sh'), 'utf8'); assert.equal((script.match(/^ *(file|tree) \S+ +\S+( manifest\.json \|\| missed=1)?$/gm) ?? []).length, STATE.length - 1, 'and nothing else (the journal has its own lines)');
});
test('the keeper goes on reading while its store is copied: the copy holds all that its list names. A very large store stays out of the hourly copy, never out of a last one', () => {
  const root = at('srv5'), bin = at('bin5'), feed = path.join(root, 'var/lib/wylls', FEED), grow = at('grow.mjs'); server(root); fs.mkdirSync(bin);
  // one more record: into the file first, then into the list, as the keeper does it. And a `cp` that meets the worst moment: the files are copied, the keeper writes, the list is copied
  fs.writeFileSync(grow, `import fs from 'node:fs';\nconst [, , d] = process.argv, m = JSON.parse(fs.readFileSync(d + '/manifest.json', 'utf8')), s = m.segments.at(-1);\nfs.appendFileSync(d + '/' + s.name, 'one more record\\n'); s.bytes = fs.statSync(d + '/' + s.name).size; s.last_seq = m.next_seq; s.records += 1; m.next_seq += 1; fs.writeFileSync(d + '/manifest.json', JSON.stringify(m));\n`);
  fs.writeFileSync(path.join(bin, 'cp'), `#!/bin/sh\nif [ "$1" = -RP ] && [ "$2" = "${feed}" ]; then mkdir "$3"; for f in "$2"/seg-*; do /bin/cp "$f" "$3/"; done; "${process.execPath}" "${grow}" "$2"; exec /bin/cp "$2/manifest.json" "$3/"; fi\n/bin/cp "$@" || exit 1\ncase "$*" in *"${feed}"*) "${process.execPath}" "${grow}" "${feed}";; esac\n`, { mode: 0o755 });
  const records = () => JSON.parse(fs.readFileSync(path.join(feed, 'manifest.json'), 'utf8')).next_seq, before = records(), g = spawnSync('/bin/sh', [path.join(PROD, 'backup-gather.sh'), (fs.mkdirSync(at('g5')), at('g5'))], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, WYLLS_ROOT: root } });
  assert.equal(g.status, 0, g.stderr); assert.ok(records() > before, 'the keeper wrote meanwhile');
  assert.equal(storeProblem(fs.readFileSync(at('g5/state', FEED, 'manifest.json'), 'utf8'), (f) => fs.statSync(at('g5/state', FEED, f)).size), '');
  const env = { WYLLS_ROOT: root, WYLLS_BACKUP_FEED_MAX_MB: '0', WYLLS_SYSTEMCTL: at('idle') }, server5 = (...more) => run(['pack', '--server', '--recipient', at('pub.pem'), '--out', at(`o5${++n}`), ...more], env); fs.writeFileSync(at('idle'), '#!/bin/sh\necho inactive\nexit 3\n', { mode: 0o755 });
  const hourly = server5(); assert.equal(hourly.status, 0, hourly.out); assert.match(hourly.out, /larger than 0 MB/); assert.match(hourly.out, /NOTE left out +keeper\/keeper\.journal\.sqlite\.feed/);
  const last = server5('--last'); assert.equal(last.status, 0, last.out); assert.doesNotMatch(last.out, /\.feed|larger than/);
  assert.notEqual(run(['pack', '--server', '--recipient', at('pub.pem'), '--out', at('o5x')], { ...env, WYLLS_BACKUP_FEED_MAX_MB: 'much' }).status, 0, 'a limit that is no number is said, not guessed');
});
test('the hourly copy lies on the disk that the world writes to: when too little would stay free, what can be read again stays out, then no copy is made at all', () => {
  const root = at('srv8'), bin = at('bin8'); server(root); fs.mkdirSync(bin);
  // `df` as on that server: this many KiB free; `du`: the journal 400 MB, what the keeper has read 900 MB
  const M = 1024, go = (d, freeMb, { other = false, whole = false } = {}) => {
    fs.writeFileSync(path.join(bin, 'df'), `#!/bin/sh\necho 'Filesystem 1024-blocks Used Available Capacity Mounted on'\ncase "$2" in *${d}*) echo '${other ? 'tmpfs' : '/dev/sda1'} 1 1 ${freeMb * M} 1% /';; *) echo '/dev/sda1 1 1 ${other ? 1 : freeMb * M} 1% /';; esac\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'du'), `#!/bin/sh\nfor f in "$@"; do case "$f" in *.feed) echo "${900 * M} $f";; *.sqlite) echo "${400 * M} $f";; esac; done\n`, { mode: 0o755 });
    fs.mkdirSync(at(d)); const r = spawnSync('/bin/sh', [path.join(PROD, 'backup-gather.sh'), at(d), ...(whole ? ['--whole'] : [])], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, WYLLS_ROOT: root } });
    return { status: r.status, err: r.stderr, has: (f) => fs.existsSync(at(`${d}/state`, f)) };
  };
  const J = 'keeper/keeper.journal.sqlite', roomy = go('g8a', 5000); assert.equal(roomy.status, 0, roomy.err); assert.ok(roomy.has(J) && roomy.has(FEED));
  const tight = go('g8b', 2500); assert.equal(tight.status, 0, tight.err); assert.ok(tight.has(J) && !tight.has(FEED)); assert.match(tight.err, /2500 MB.*left out/);
  const full = go('g8c', 1200); assert.notEqual(full.status, 0); assert.ok(!full.has(J)); assert.match(full.err, /1200 MB.*no copy is made/);
  assert.notEqual(go('g8d', 2500, { whole: true }).status, 0, 'a last copy has everything or is none');
  const memory = go('g8e', 700, { other: true }); assert.equal(memory.status, 0, `another disk (memory) is not the world's: ${memory.err}`); assert.ok(memory.has(FEED));
});
test('a file that vanishes while a directory is copied: the copy is made again', () => {
  const root = at('srv4'), bin = at('bin4'); server(root); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'cp'), `#!/bin/sh\nif [ "$1" = -RP ] && [ ! -e "${at('once')}" ]; then touch "${at('once')}"; echo "cp: gone" >&2; exit 1; fi\nexec /bin/cp "$@"\n`, { mode: 0o755 });
  const r = spawnSync('/bin/sh', [path.join(PROD, 'backup-gather.sh'), (fs.mkdirSync(at('g4')), at('g4'))], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, WYLLS_ROOT: root } });
  assert.equal(r.status, 0, r.stderr); assert.ok(fs.existsSync(at('once')) && fs.existsSync(at('g4/state/gateway/resident-turns/a/1.json')));
});
test('the keeper\'s store cannot be copied (no room, or the keeper moves it aside at that moment): it stays out, and everything that cannot be made again is in the backup. A last copy stops', () => {
  const root = at('srv6'), bin = at('bin6'), feed = path.join(root, 'var/lib/wylls', FEED); server(root); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'sleep'), '#!/bin/sh\n', { mode: 0o755 });
  for (const [k, broken] of [['tree', `[ "$1" = -RP ] && [ "$2" = "${feed}" ]`], ['list', `[ "$2" = "${feed}/manifest.json" ]`]]) {
    fs.writeFileSync(path.join(bin, 'cp'), `#!/bin/sh\nif ${broken}; then [ "$1" != -RP ] || { mkdir -p "$3"; echo half > "$3/seg-000001.log"; }; echo "cp: No space left on device" >&2; exit 1; fi\nexec /bin/cp "$@"\n`, { mode: 0o755 });
    const go = (d, ...more) => spawnSync('/bin/sh', [path.join(PROD, 'backup-gather.sh'), (fs.mkdirSync(at(d)), at(d)), ...more], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, WYLLS_ROOT: root } });
    const r = go(`g6${k}`), has = (f) => fs.existsSync(at(`g6${k}/state`, f)); assert.equal(r.status, 0, `${k}: ${r.stderr}`); assert.match(r.stderr, /what the keeper has read of the chain could not be copied: left out/);
    for (const s of STATE) assert.equal(has(s.from), s.from !== FEED, `${k}: ${s.from}`); assert.ok(!has('.list'));
    const p = run(['pack', '--gathered', at(`g6${k}/state`), '--recipient', at('pub.pem'), '--out', at(`o6${k}`)]); assert.equal(p.status, 0, p.out); assert.match(p.out, /OK   packed/);
    assert.notEqual(go(`w6${k}`, '--whole').status, 0, `${k}: a last copy has it or is none`);
  }
  // any other directory that cannot be copied still ends it: that one cannot be made again
  fs.writeFileSync(path.join(bin, 'cp'), '#!/bin/sh\ncase "$*" in *"/gateway/resident-turns "*) exit 1;; esac\nexec /bin/cp "$@"\n', { mode: 0o755 });
  const r = spawnSync('/bin/sh', [path.join(PROD, 'backup-gather.sh'), (fs.mkdirSync(at('g6o')), at('g6o'))], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, WYLLS_ROOT: root } });
  assert.notEqual(r.status, 0); assert.match(r.stderr, /resident-turns could not be copied whole/);
});
test('an open copy that was put into another place is looked for there only: the person is told, before it could be cut off', () => {
  const root = at('srv7'); server(root); fs.mkdirSync(at('elsewhere')); fs.writeFileSync(at('idle7'), '#!/bin/sh\necho inactive\nexit 3\n', { mode: 0o755 });
  const p = (o, env) => run(['pack', '--server', '--recipient', at('pub.pem'), '--out', at(o)], { WYLLS_ROOT: root, WYLLS_SYSTEMCTL: at('idle7'), ...env });
  const r = p('o7', { TMPDIR: at('elsewhere') }); assert.equal(r.status, 0, r.out); const note = r.out.indexOf(`with TMPDIR=${at('elsewhere')} in front`); assert.ok(note >= 0 && note < r.out.indexOf('OK   packed'), r.out);
  const u = run(['pack', '--gathered', fresh().dir, '--recipient', at('pub.pem'), '--out', at('o7u')], { TMPDIR: at('elsewhere') }); assert.equal(u.status, 0, u.out); assert.doesNotMatch(u.out, /TMPDIR=/, 'the hourly unit brings its open copy, and takes it away itself');
});
test('backup-gather.sh never follows a link of a service, and stops on a damaged journal', () => {
  const root = at('srv2'); server(root); fs.writeFileSync(at('foreign'), 'not yours');
  const swap = (p) => { fs.rmSync(path.join(root, p), { recursive: true }); fs.symlinkSync(at('foreign'), path.join(root, p)); };
  swap('var/lib/wylls/mcp/keys.json'); fs.symlinkSync(at('foreign'), path.join(root, 'var/lib/wylls/gateway/resident-turns/link'));
  assert.equal(gather(root, at('g2')).status, 0); assert.ok(!fs.existsSync(at('g2/state/mcp/keys.json')));
  assert.ok(!spawnSync('grep', ['-rl', 'not yours', at('g2')], { encoding: 'utf8' }).stdout); assert.throws(() => fs.lstatSync(at('g2/state/gateway/resident-turns/link')));
  fs.writeFileSync(path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite'), 'SQLite format 3\0 and then nothing of use'.repeat(200)); assert.notEqual(gather(root, at('g3')).status, 0);
});
