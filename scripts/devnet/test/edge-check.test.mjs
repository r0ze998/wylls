// edge-check.mjs with the real programs where they are installed (cloudflared, nginx, caddy), and with stand-ins that fail.
// CI's machine has an nginx: there the real one reads the template. No port is opened, no network, no key. (It starts programs, so CI runs it
// only once somebody has looked that none of them touches a key: scripts/ci/node-key-reviewed.txt.)
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, fill, portsOf, programDirs } from '../production/edge/edge-check.mjs';

const TOOL = fileURLToPath(new URL('../production/edge/edge-check.mjs', import.meta.url));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-check-test-'));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const of = (out, level) => out.filter((l) => l.level === level);

test('the shipped templates: nothing wrong, for both worlds; what is not installed is said to be unasked', () => {
  assert.deepEqual([portsOf(4), portsOf(3)], [{ herald: 41240, mcp: 41246 }, { herald: 41140, mcp: 41146 }]);
  for (const world of [4, 3]) {
    const out = check({ world });
    assert.deepEqual(of(out, 'FAIL'), []);
    const cf = out.find((l) => l.key === 'cloudflared');
    if (cf.level === 'OK') assert.equal(out.filter((l) => l.key === 'cloudflared.rule' && l.level === 'OK').length, 6);
  }
});

test('nothing installed: SKIP, or FAIL when it is required', () => {
  const env = { PATH: TMP }, dirs = [];
  assert.deepEqual(of(check({ env, dirs }), 'SKIP').map((l) => l.key), ['nginx', 'caddy', 'cloudflared']);
  assert.deepEqual(of(check({ env, dirs, require: ['nginx'] }), 'FAIL').map((l) => l.key), ['nginx']);
});

test('a program that refuses the file, and one that sends a path to the wrong rule, are FAILs; no copy is left, no port is named', () => {
  const bin = path.join(TMP, 'bin'); fs.mkdirSync(bin);
  const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  stub('nginx', `for a; do f=$a; done; d=$(/usr/bin/dirname "$f"); /bin/cat "$d/wylls.conf" > "${TMP}/seen"; echo "$d" > "${TMP}/dir"; echo 'nginx: [emerg] made up' >&2; exit 1`);
  stub('cloudflared', 'case "$*" in *validate*) echo OK ;; *) echo "Matched rule #0" ;; esac');
  const out = check({ env: { PATH: bin }, dirs: [] });
  assert.match(out.find((l) => l.key === 'nginx').detail, /made up/);
  assert.deepEqual(out.filter((l) => l.key === 'cloudflared.rule').map((l) => l.level), ['OK', 'OK', 'FAIL', 'FAIL', 'FAIL', 'FAIL']);
  assert.match(fs.readFileSync(`${TMP}/seen`, 'utf8'), /listen unix:/); assert.doesNotMatch(fs.readFileSync(`${TMP}/seen`, 'utf8'), /listen 127/);
  assert.ok(!fs.existsSync(fs.readFileSync(`${TMP}/dir`, 'utf8').trim()));
});

test('the command: a filled file of the host is checked, exit 2 when it is wrong or not filled', () => {
  const run = (...a) => spawnSync(process.execPath, [TOOL, ...a], { encoding: 'utf8', env: { PATH: TMP } });
  const text = fs.readFileSync(path.join(path.dirname(TOOL), 'nginx-wylls.conf.example'), 'utf8'), f = path.join(TMP, 'wylls.conf');
  fs.writeFileSync(f, fill(text)); assert.equal(run('--nginx', f).status, 0);
  fs.writeFileSync(f, text); const raw = run('--nginx', f); assert.equal(raw.status, 2); assert.match(raw.stdout, /CHANGE-ME is left/);
  fs.writeFileSync(f, fill(text, 3)); assert.equal(run('--nginx', f).status, 2); assert.equal(run('--nginx', f, '--world', '3').status, 0);
  for (const a of [['--world', '5'], ['--nginx'], ['--nope', 'x'], ['--require', 'apache'], ['--nginx', '/nope']]) assert.equal(run(...a).status, 2, a.join(' '));
});

test('started through a link, as /opt/wylls/current is one, it still checks', () => {
  const link = path.join(TMP, 'current'); fs.symlinkSync(path.dirname(TOOL), link);
  const r = spawnSync(process.execPath, [path.join(link, 'edge-check.mjs')], { encoding: 'utf8', env: { PATH: TMP } });
  assert.match(r.stdout, /^OK {3}nginx\.rules/m); assert.equal(r.status, 0);
  assert.equal(spawnSync(process.execPath, [path.join(link, 'edge-check.mjs'), '--nginx', '/nope'], { env: { PATH: TMP } }).status, 2);
});

test('cloudflared of the release and nginx of /usr/sbin are found without a PATH, also when this is started out of the stage directory', () => {
  const X = '0123456789abcdef0123456789abcdef01234567', stage = '/root/wylls-stage/repo/scripts/devnet/production/edge';
  assert.deepEqual(programDirs(`/opt/wylls/releases/${X}/src/scripts/devnet/production/edge`), [`/opt/wylls/releases/${X}/bin`, '/opt/wylls/current/bin', '/usr/sbin', '/usr/local/sbin']);
  assert.deepEqual(programDirs(stage), ['/opt/wylls/current/bin', '/usr/sbin', '/usr/local/sbin']);
  // (while the first release is installed there is no current one yet; and a made-up server has its own)
  assert.deepEqual(programDirs(stage, { release: X }), [`/opt/wylls/releases/${X}/bin`, '/opt/wylls/current/bin', '/usr/sbin', '/usr/local/sbin']);
  assert.deepEqual(programDirs(stage, { root: '/tmp/made-up', release: '../..' }), ['/tmp/made-up/opt/wylls/current/bin', '/usr/sbin', '/usr/local/sbin']);
  const dir = path.join(TMP, 'release-bin'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'cloudflared'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  assert.deepEqual(of(check({ env: { PATH: TMP }, dirs: [dir] }), 'FAIL').map((l) => l.key), ['cloudflared']);
});

test('two filled files that name different hosts are a FAIL; one file alone cannot be compared and that is said', () => {
  const e = path.dirname(TOOL), n = path.join(TMP, 'n.conf'), c = path.join(TMP, 'c.yml'), names = (files) => check({ files, env: { PATH: TMP }, dirs: [] }).filter((l) => l.key === 'names').map((l) => l.level);
  const nginx = fill(fs.readFileSync(path.join(e, 'nginx-wylls.conf.example'), 'utf8')), other = nginx.replace('server_name world4.', 'server_name play.'); assert.notEqual(other, nginx);
  fs.writeFileSync(n, other);
  fs.writeFileSync(c, fill(fs.readFileSync(path.join(e, 'cloudflared.yml.example'), 'utf8')));
  assert.deepEqual([names({ nginx: n, cloudflared: c }), names({ nginx: n }), names({})], [['FAIL', 'FAIL'], ['SKIP'], ['OK']]);
});
