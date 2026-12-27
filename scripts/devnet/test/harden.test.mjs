// harden.sh on a made-up server in one temporary directory. The system's commands are stand-ins that write down what they were asked
// (bootstrap/rehearsal/fake-system.mjs): no key, no port, no network. (The whole move, this script included: server-move.test.mjs.)
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeSystem, freshRoot } from '../production/bootstrap/rehearsal/fake-system.mjs';

const SCRIPT = fileURLToPath(new URL('../production/bootstrap/harden.sh', import.meta.url));
const made = [];
after(() => { for (const d of made) { spawnSync('chmod', ['-R', 'u+w', d]); fs.rmSync(d, { recursive: true, force: true }); } });

/** A fresh server → {go(), asked(), text(), at()}: one run of harden.sh --go, what it asked the system since then, a file of the server. */
function server() {
  const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-harden-'))), root = path.join(T, 'server'), bin = path.join(T, 'bin'); made.push(T);
  fs.mkdirSync(root); fs.mkdirSync(bin); freshRoot(root); const sys = fakeSystem({ bin, dir: T });
  const at = (f) => path.join(root, f), text = (f) => fs.readFileSync(at(f), 'utf8');
  const go = ({ before = '' } = {}) => { fs.writeFileSync(sys.asked, ''); const r = spawnSync('bash', ['-c', `${before}exec bash "$0" --go`, SCRIPT], { encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, HOME: T, TMPDIR: T, WYLLS_ROOT: root } }); return { ...r, out: r.stdout + r.stderr }; };
  return { T, at, text, go, asked: () => fs.readFileSync(sys.asked, 'utf8').split('\n').filter(Boolean), cut: (call) => fs.writeFileSync(path.join(T, 'cut'), call), backups: () => fs.readdirSync(at('etc/wylls/backup')) };
}
const restarts = (s) => s.asked().filter((l) => /^systemctl restart /.test(l));

test('twice is safe: the second run finds everything as it should be and restarts nothing', () => {
  const s = server(), one = s.go(); assert.equal(one.status, 0, one.out);
  assert.deepEqual(restarts(s), ['systemctl restart nginx', 'systemctl restart systemd-journald']);
  assert.ok(s.asked().some((l) => /^apt-get install .* logrotate( |$)/.test(l)), 'the program that reads /etc/logrotate.d/wylls'); // (most server images have it, not all)
  assert.match(s.text('etc/nginx/nginx.conf'), /^user www-data;\nworker_rlimit_nofile 32768;\nevents \{\n\tworker_connections 8192;\n\}\n$/); assert.ok(!fs.existsSync(s.at('etc/nginx/sites-enabled/default')));
  assert.match(s.text('etc/ssh/sshd_config.d/01-wylls.conf'), /^PasswordAuthentication no$/m);
  const files = ['etc/nginx/nginx.conf', 'etc/ssh/sshd_config.d/01-wylls.conf', 'etc/systemd/journald.conf.d/wylls.conf', 'etc/logrotate.d/wylls', 'etc/sysctl.d/60-wylls-ports.conf'], was = files.map(s.text), kept = s.backups();
  const two = s.go(); assert.equal(two.status, 0, two.out); assert.deepEqual(files.map(s.text), was); assert.deepEqual(restarts(s), []); assert.deepEqual(s.backups(), kept);
});

test('cut off between a change and the restart that it needs: the next run makes that restart, the one after it none', () => {
  for (const [call, want] of [['nginx -t', 'nginx'], ['systemctl restart nginx', 'nginx'], ['systemctl restart systemd-journald', 'systemd-journald']]) {
    const s = server(); s.cut(call); const one = s.go(); assert.notEqual(one.status, 0, call); assert.doesNotMatch(one.out, /done\. Next/, call);
    const two = s.go(); assert.equal(two.status, 0, two.out); assert.ok(restarts(s).includes(`systemctl restart ${want}`), `${call}: the second run asked for ${restarts(s).join(', ') || 'no restart'}`);
    assert.equal(s.go().status, 0); assert.deepEqual(restarts(s), [], `${call}: the third run`);
  }
});

test('a file that cannot be written ends it: it does not say "wrote", and the old file is as it was', () => {
  // the directory takes no new file
  const a = server(), was = a.text('etc/nginx/nginx.conf'); fs.chmodSync(a.at('etc/nginx'), 0o555);
  const r = a.go(); assert.equal(r.status, 1, r.out); assert.match(r.out, /STOP: \/etc\/nginx\/nginx\.conf cannot be written/); assert.doesNotMatch(r.out, /wrote \/etc\/nginx|done\. Next/); assert.equal(a.text('etc/nginx/nginx.conf'), was);
  // no byte fits any more: files can be made, but stay empty
  const b = server(); assert.equal(b.go().status, 0); fs.writeFileSync(b.at('etc/nginx/nginx.conf'), was);
  fs.writeFileSync(path.join(b.T, 'full'), ''); const full = b.go({ before: "trap '' XFSZ; ulimit -f 0; " }); fs.rmSync(path.join(b.T, 'full')); assert.equal(full.status, 1, full.out); assert.match(full.out, /STOP: \/etc\/nginx\/nginx\.conf/); assert.equal(b.text('etc/nginx/nginx.conf'), was);
  const next = b.go(); assert.equal(next.status, 0, next.out); assert.match(b.text('etc/nginx/nginx.conf'), /worker_connections 8192/); assert.deepEqual(restarts(b), ['systemctl restart nginx']);
});
