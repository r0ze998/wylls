// The encrypted backup (production/state-backup.mjs) through the real `openssl`: what goes in comes out, and only its own key opens it. Made-up
// state and an RSA key made for this run, all in one temporary directory: it MAKES A KEY, so it stays on scripts/ci/node-key-tests.txt. The
// backup's edges, without any key: state-backup-standin.test.mjs. That a server can be rebuilt from one: server-move.test.mjs.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATE } from '../production/bootstrap/move-lib.mjs';
import { madeUpBundle } from '../production/bootstrap/rehearsal/made-up-state.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), '../production/state-backup.mjs');
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'state-backup-'))), at = (...p) => path.join(T, ...p);
after(() => { fs.rmSync(T, { recursive: true, force: true }); });
fs.mkdirSync(at('tmp'));
const run = (args, env = {}, tool = TOOL, flags = []) => { const r = spawnSync(process.execPath, [...flags, tool, ...args], { encoding: 'utf8', env: { ...process.env, TMPDIR: at('tmp'), ...env } }); return { status: r.status, out: r.stdout + r.stderr }; };
for (const [k, p] of [['key.pem', 'pub.pem'], ['other.pem', 'other.pub.pem']]) assert.equal(spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=made-up', '-keyout', at(k), '-out', at(p)]).status, 0);
let n = 0;
/** A fresh gathered directory and an empty place for the backup → {dir, out, pack()}. */
const fresh = (o) => { const d = at(`c${++n}`), dir = madeUpBundle(path.join(d, 'state'), o), out = path.join(d, 'out'); return { dir, out, pack: (...more) => run(['pack', '--gathered', dir, '--recipient', at('pub.pem'), '--out', out, ...more]) }; };
const refused = (r, re) => { assert.equal(r.status, 1, r.out); assert.match(r.out, re); };

test('pack → check → open: what went in comes out, and only its own key opens it; no open copy stays anywhere', () => {
  const c = fresh(), r = c.pack(); assert.equal(r.status, 0, r.out); assert.match(r.out, /WARN not sent/);
  const [f, ...rest] = fs.readdirSync(c.out), file = path.join(c.out, f); assert.deepEqual(rest, []); assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const shut = fs.readFileSync(file); for (const word of ['keeper.seed', 'SHA256SUMS', 'relay-state']) assert.ok(!shut.includes(word), `${word} can be read without the key`);
  const k = run(['check', file, '--key', at('key.pem')]); assert.equal(k.status, 0, k.out); assert.doesNotMatch(k.out, /last copy of a move/);
  const o = run(['open', file, '--key', at('key.pem'), '--to', at('opened')]); assert.equal(o.status, 0, o.out);
  for (const s of STATE.filter((x) => x.need)) assert.deepEqual(fs.readFileSync(at('opened', s.from)), fs.readFileSync(path.join(c.dir, s.from)), s.from);
  for (const a of [['check', file, '--key', at('other.pem')], ['open', file, '--key', at('other.pem'), '--to', at('no')]]) refused(run(a), /cannot be opened/);
  assert.deepEqual([fs.readdirSync(at('tmp')), fs.existsSync(at('no'))], [[], false]);
});
