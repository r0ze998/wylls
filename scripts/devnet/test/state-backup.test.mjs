// The encrypted backup (production/state-backup.mjs, backup-gather.sh, wylls-backup.service): its edges. That a server can be rebuilt
// from one is shown in server-move.test.mjs. Made-up state and a made-up RSA key of `openssl`, all in one temporary directory.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATE } from '../production/bootstrap/move-lib.mjs';
import { madeUpBundle } from '../production/bootstrap/rehearse.mjs';

const PROD = path.join(path.dirname(fileURLToPath(import.meta.url)), '../production'), TOOL = path.join(PROD, 'state-backup.mjs');
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'state-backup-'))), at = (...p) => path.join(T, ...p);
after(() => fs.rmSync(T, { recursive: true, force: true }));
fs.mkdirSync(at('tmp'));
const run = (args, env = {}, tool = TOOL, flags = []) => { const r = spawnSync(process.execPath, [...flags, tool, ...args], { encoding: 'utf8', env: { ...process.env, TMPDIR: at('tmp'), ...env } }); return { status: r.status, out: r.stdout + r.stderr }; };
assert.equal(spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=made-up', '-keyout', at('key.pem'), '-out', at('pub.pem')]).status, 0);
let n = 0;
/** A fresh gathered directory and an empty place for the backup → {dir, out, pack()}. */
const fresh = (o) => { const d = at(`c${++n}`), dir = madeUpBundle(path.join(d, 'state'), o), out = path.join(d, 'out'); return { dir, out, pack: (...more) => run(['pack', '--gathered', dir, '--recipient', at('pub.pem'), '--out', out, ...more]) }; };
const refused = (r, re) => { assert.equal(r.status, 1, r.out); assert.match(r.out, re); };

test('pack → check; the file is for its owner only; no open copy stays anywhere', () => {
  const c = fresh(), r = c.pack(); assert.equal(r.status, 0, r.out); assert.match(r.out, /WARN not sent/);
  const [f, ...rest] = fs.readdirSync(c.out); assert.deepEqual(rest, []); assert.equal(fs.statSync(path.join(c.out, f)).mode & 0o777, 0o600);
  const k = run(['check', path.join(c.out, f), '--key', at('key.pem')]); assert.equal(k.status, 0, k.out);
  assert.deepEqual(fs.readdirSync(at('tmp')), []);
  // what a judge had half written is cut off, and an older BUNDLE.json is not believed
  assert.doesNotMatch(k.out, /last copy of a move/);
});
test('what could not be restored from is not called a backup', () => {
  for (const s of STATE.filter((x) => x.need)) refused(fresh({ leave: [s.from] }).pack(), new RegExp(s.from.replaceAll('.', '\\.')));
  const c = fresh(); fs.writeFileSync(path.join(c.dir, 'gateway/relay-state.json'), '{"half'); refused(c.pack(), /relay-state\.json is not whole/); assert.deepEqual(fs.readdirSync(c.out), []);
  const l = fresh(); fs.symlinkSync('/etc/hosts', path.join(l.dir, 'gateway/resident-turns/x')); refused(l.pack(), /neither a file nor a directory/);
});
test('the private key on the server is refused; so is a program that does not send', () => {
  const c = fresh(); fs.writeFileSync(at('both.pem'), fs.readFileSync(at('key.pem'), 'utf8') + fs.readFileSync(at('pub.pem'), 'utf8'));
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
  const mark = path.join(root, 'MOVED-TO-SERVER'), last = (line, ...more) => { fs.writeFileSync(ps, `#!/bin/sh\ntest -e "${mark}" || echo "run-keeper-w4.sh no mark yet"\necho "${line}"\n`, { mode: 0o755 }); return run(['pack', '--last', '--old-machine', root, '--recipient', at('pub.pem'), '--out', c, ...more], { WYLLS_PS: ps }); };
  refused(last('/bin/zsh /x/run-gateway-w4.sh'), /still runs here: the loop run-gateway-w4\.sh/); assert.ok(!fs.existsSync(mark), 'nothing was packed: no mark');
  refused(last('nothing', '--send', '/usr/bin/false {}'), /NOT sent away/); assert.ok(fs.existsSync(mark), 'packed but not sent: the mark stays');
});
test('lay --restore: the server is lost, and its hourly backup is put onto the old machine', () => {
  const run1 = at('old-lay'), hourly = fresh({ about: { writersStopped: false, takenAt: new Date(Date.now() - 30 * 3600_000).toISOString() } }).dir, ps = at('ps-lay');
  fs.mkdirSync(path.join(run1, 'keeper-a'), { recursive: true }); fs.writeFileSync(path.join(run1, 'keeper-a/keeper.toml'), 'mine'); fs.writeFileSync(path.join(run1, 'keeper-a/keeper.journal.sqlite'), 'older'); fs.writeFileSync(path.join(run1, 'MOVED-TO-SERVER'), '');
  fs.writeFileSync(ps, '#!/bin/sh\necho nothing\n', { mode: 0o755 });
  const lay = (...more) => run(['lay', hourly, '--old-machine', run1, ...more], { WYLLS_PS: ps });
  refused(lay(), /--restore/); assert.equal(fs.readFileSync(path.join(run1, 'keeper-a/keeper.journal.sqlite'), 'utf8'), 'older', 'refused: nothing was touched');
  const r = lay('--restore'); assert.equal(r.status, 0, r.out); assert.deepEqual(fs.readFileSync(path.join(run1, 'keeper-a/keeper.journal.sqlite')), fs.readFileSync(path.join(hourly, 'keeper/keeper.journal.sqlite')));
  assert.equal(fs.readFileSync(path.join(run1, 'keeper-a/keeper.toml'), 'utf8'), 'mine'); assert.ok(fs.readdirSync(path.join(run1, 'keeper-a')).some((f) => /^keeper\.journal\.sqlite\.before-/.test(f)));
  refused(run(['pack', '--restore', '--gathered', hourly, '--recipient', at('pub.pem'), '--out', at('o-no')]), /unknown argument/);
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
  const script = fs.readFileSync(path.join(PROD, 'backup-gather.sh'), 'utf8'); assert.equal((script.match(/^(file|tree) \S+ +\S+$/gm) ?? []).length, STATE.length - 1, 'and nothing else (the journal has its own lines)');
});
test('a file that vanishes while a directory is copied: the copy is made again', () => {
  const root = at('srv4'), bin = at('bin4'); server(root); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'cp'), `#!/bin/sh\nif [ "$1" = -RP ] && [ ! -e "${at('once')}" ]; then touch "${at('once')}"; echo "cp: gone" >&2; exit 1; fi\nexec /bin/cp "$@"\n`, { mode: 0o755 });
  const r = spawnSync('/bin/sh', [path.join(PROD, 'backup-gather.sh'), (fs.mkdirSync(at('g4')), at('g4'))], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, WYLLS_ROOT: root } });
  assert.equal(r.status, 0, r.stderr); assert.ok(fs.existsSync(at('once')) && fs.existsSync(at('g4/state/gateway/resident-turns/a/1.json')));
});
test('backup-gather.sh never follows a link of a service, and stops on a damaged journal', () => {
  const root = at('srv2'); server(root); fs.writeFileSync(at('foreign'), 'not yours');
  const swap = (p) => { fs.rmSync(path.join(root, p), { recursive: true }); fs.symlinkSync(at('foreign'), path.join(root, p)); };
  swap('var/lib/wylls/mcp/keys.json'); fs.symlinkSync(at('foreign'), path.join(root, 'var/lib/wylls/gateway/resident-turns/link'));
  assert.equal(gather(root, at('g2')).status, 0); assert.ok(!fs.existsSync(at('g2/state/mcp/keys.json')));
  assert.ok(!spawnSync('grep', ['-rl', 'not yours', at('g2')], { encoding: 'utf8' }).stdout); assert.throws(() => fs.lstatSync(at('g2/state/gateway/resident-turns/link')));
  fs.writeFileSync(path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite'), 'SQLite format 3\0 and then nothing of use'.repeat(200)); assert.notEqual(gather(root, at('g3')).status, 0);
});
