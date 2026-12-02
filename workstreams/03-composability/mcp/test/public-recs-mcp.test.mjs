// (recs-res2-mcp2, owner 2026-12-02; ws03-mcp-public §5 recs that were not in code — item3-mcp-local D-3)
//   P7  MCP-7: a public key records what its holder declared — kind (ai | human | service) and operator; shown by `list`
//   P6  MCP-6 (retention part): audit lines and the rotated file older than N days are dropped; off = as before
//   P11 MCP-11 (the public server's part): a public URL on a host that is not loopback must be https
// Temp dirs only; the key CLI runs as a child process on files there; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, utimesSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newKey, parseKeyFile, KeyRing, KeyFileError, KEY_KINDS } from '../src/api-keys.mjs';
import { createAudit, pruneAudit, RETENTION_CHECK_MS } from '../src/audit.mjs';
import { publicSettings } from '../bin/public-settings.mjs';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'ws03-recs-'));
const KEY_BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '../bin/wylls-mcp-key.mjs');
const DAY = 86_400_000;

test('P7 (MCP-7) a key records its declared kind and operator; a key without them is written as before', () => {
  assert.deepEqual([...KEY_KINDS], ['ai', 'human', 'service']);
  const plain = newKey({ label: 'old-style' }).entry;
  assert.ok(!('kind' in plain) && !('operator' in plain), 'nothing new is written for a key made without them');
  const [p] = parseKeyFile({ v: 1, keys: [plain] });
  assert.deepEqual([p.kind, p.operator], [null, null], 'an older key file is still valid: not declared');
  const k = newKey({ label: 'agent-x', kind: 'ai', operator: 'grok lab' });
  assert.deepEqual([k.entry.kind, k.entry.operator], ['ai', 'grok lab']);
  const [q] = parseKeyFile({ v: 1, keys: [k.entry] });
  assert.deepEqual([q.kind, q.operator, q.scopes], ['ai', 'grok lab', ['wylls.public']], 'a declaration changes no scope');
  // the declaration is a label: the key works the same, and the ring carries it for whoever reads the audit
  const ring = new KeyRing({ keys: [k.entry] });
  assert.deepEqual([ring.verify(k.token).key.kind, ring.verify(k.token).key.operator], ['ai', 'grok lab']);
  for (const bad of [{ kind: 'robot' }, { kind: 'AI' }, { kind: 7 }, { operator: '' }, { operator: ' lead' }, { operator: 'x'.repeat(65) }, { operator: 'line\nbreak' }, { operator: 7 }]) {
    assert.throws(() => parseKeyFile({ v: 1, keys: [{ ...plain, ...bad }] }), KeyFileError, JSON.stringify(bad));
    assert.throws(() => newKey({ label: 'x', ...bad }), KeyFileError, JSON.stringify(bad));
  }
  // the CLI: add --kind --operator stores them (never the token), list shows them, a bad kind is refused before any write
  const file = path.join(tmp(), 'keys.json');
  const run = (...args) => spawnSync(process.execPath, [KEY_BIN, ...args], { encoding: 'utf8' });
  const add = run('add', '--file', file, '--label', 'agent-x', '--kind', 'ai', '--operator', 'grok');
  assert.equal(add.status, 0, add.stderr);
  assert.match(add.stdout.trim(), /^wylls_pk_[0-9a-f]{16}_[A-Za-z0-9_-]{43}$/);
  assert.match(add.stderr, /kind ai; operator grok/);
  const stored = JSON.parse(readFileSync(file, 'utf8')).keys;
  assert.deepEqual([stored.length, stored[0].kind, stored[0].operator], [1, 'ai', 'grok']);
  assert.ok(!readFileSync(file, 'utf8').includes(add.stdout.trim()), 'the token is not stored');
  assert.equal(statSync(file).mode & 0o077, 0);
  assert.equal(run('add', '--file', file, '--label', 'plain-key').status, 0);
  const list = run('list', '--file', file).stdout.trim().split('\n');
  assert.equal(list.length, 2);
  assert.match(list[0], /  agent-x  kind=ai  operator=grok  tools=all/);
  assert.match(list[1], /  plain-key  kind=-  operator=-  tools=all/);
  const bad = run('add', '--file', file, '--label', 'z', '--kind', 'robot');
  assert.equal(bad.status, 64);
  assert.match(bad.stderr, /--kind: one of ai, human, service/);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).keys.length, 2, 'nothing was written');
});

test('P6 (MCP-6) audit retention: lines and the rotated file older than the limit are dropped; off = nothing is dropped', () => {
  const dir = tmp(), file = path.join(dir, 'audit.jsonl');
  const clock = { t: Date.parse('2026-12-02T00:00:00Z') };
  const line = (daysAgo, route) => `${JSON.stringify({ t: new Date(clock.t - daysAgo * DAY).toISOString(), srv: 'public', route, status: 200 })}\n`;
  const seed = () => { writeFileSync(file, line(30, 'old-1') + line(15, 'old-2') + line(13, 'kept-1') + 'not json\n' + line(1, 'kept-2'), { mode: 0o600 }); writeFileSync(`${file}.1`, line(40, 'rotated'), { mode: 0o600 }); };
  const routes = () => readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l).route);
  // off (the default): the old lines and the rotated file stay, as before
  seed();
  const stale = new Date(clock.t - 20 * DAY);
  utimesSync(`${file}.1`, stale, stale);
  const off = createAudit({ file, now: () => clock.t, salt: 's', server: 'public' });
  off.record({ route: 'POST /public/mcp', status: 200, ms: 1 });
  assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 6, 'nothing dropped without a retention limit');
  assert.ok(existsSync(`${file}.1`));
  // 14 days: at start the rotated file (last written 20 days ago) and the lines older than 14 days go; unreadable lines too
  seed();
  utimesSync(`${file}.1`, stale, stale);
  const a = createAudit({ file, now: () => clock.t, salt: 's', server: 'public', retentionDays: 14 });
  assert.deepEqual(routes(), ['kept-1', 'kept-2']);
  assert.ok(!existsSync(`${file}.1`), 'the rotated file was older than the limit');
  assert.equal(statSync(file).mode & 0o077, 0, 'still 0600 after the rewrite');
  a.record({ route: 'POST /public/mcp', status: 200, ms: 1 });
  assert.deepEqual(routes(), ['kept-1', 'kept-2', 'POST /public/mcp']);
  // it looks again at most once an hour: 13 days → 15 days old is dropped on the first record after that hour
  clock.t += 2 * DAY;
  const before = clock.t;
  clock.t = before - 2 * DAY + RETENTION_CHECK_MS - 1;   // (within the hour of the start: no second look)
  a.record({ route: 'in-hour', status: 200, ms: 1 });
  assert.ok(routes().includes('kept-1'));
  clock.t = before;
  a.record({ route: 'later', status: 200, ms: 1 });
  assert.deepEqual(routes(), ['kept-2', 'POST /public/mcp', 'in-hour', 'later'], 'kept-1 is now older than 14 days');
  // a rotated file written within the limit stays
  writeFileSync(`${file}.1`, line(1, 'fresh-rotated'));
  assert.deepEqual(pruneAudit(file, clock.t - 14 * DAY), { removedFile: false, droppedLines: 0 });
  assert.ok(existsSync(`${file}.1`));
  assert.deepEqual(pruneAudit(path.join(dir, 'absent.jsonl'), clock.t), { removedFile: false, droppedLines: 0 }, 'no file: nothing to do');
  for (const bad of [0, 367, 1.5, '14']) assert.throws(() => createAudit({ file, retentionDays: bad }), /retention/, String(bad));
});

test('P6b / P11 public settings: retention 14 days on a public origin, off on loopback; a public http URL off loopback is refused', () => {
  const base = { WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:41745', WYLLS_MCP_PUBLIC_KEYS: 'k' };
  // loopback (the default origin, or one named): http accepted, no retention — a local run is as before
  for (const origin of [undefined, 'http://127.0.0.1:41744', 'http://localhost:41744', 'http://[::1]:41744']) {
    const s = publicSettings({ ...base, ...(origin ? { WYLLS_MCP_PUBLIC_ORIGIN: origin } : {}) });
    assert.equal(s.error, undefined, String(origin));
    assert.equal(s.auditRetentionDays, null, String(origin));
  }
  // MCP-11: http on any other host is refused at start, whatever the bind; https is taken
  for (const origin of ['http://pub.example.org', 'http://10.0.0.5:41744', 'http://localhost.example.org']) {
    const e = publicSettings({ ...base, WYLLS_MCP_PUBLIC_ORIGIN: origin }).error ?? '';
    assert.match(e, /^WYLLS_MCP_PUBLIC_ORIGIN: https is required for a host that is not loopback/, origin);
    assert.ok(!e.includes(new URL(origin).hostname), 'the value is not quoted');
    assert.match(publicSettings({ ...base, WYLLS_MCP_PUBLIC_ORIGIN: origin, WYLLS_MCP_PUBLIC_HOST: '0.0.0.0', WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND: '1' }).error ?? '', /https is required/, origin);
  }
  const pub = publicSettings({ ...base, WYLLS_MCP_PUBLIC_ORIGIN: 'https://pub.example.org' });
  assert.equal(pub.error, undefined);
  assert.equal(pub.origin, 'https://pub.example.org');
  // MCP-6: 14 days there by default; a number or off overrides, on loopback too
  assert.equal(pub.auditRetentionDays, 14);
  assert.equal(publicSettings({ ...base, WYLLS_MCP_PUBLIC_ORIGIN: 'https://pub.example.org', WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS: 'off' }).auditRetentionDays, null);
  assert.equal(publicSettings({ ...base, WYLLS_MCP_PUBLIC_ORIGIN: 'https://pub.example.org', WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS: '30' }).auditRetentionDays, 30);
  assert.equal(publicSettings({ ...base, WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS: '14' }).auditRetentionDays, 14);
  for (const bad of ['0', '367', '1.5', 'never', '-1']) assert.match(publicSettings({ ...base, WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS: bad }).error ?? '', /^WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS:/, bad);
});
