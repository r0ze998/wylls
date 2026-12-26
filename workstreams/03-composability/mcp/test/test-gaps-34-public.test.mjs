// test-gaps-34 (2026-12-03): what PR CI did not see of #428's PUBLIC server rules (verify-pr428c D-4: the https and
// retention checks live in public-recs-mcp.test.mjs, a listed file — it starts the key tool as a child process — so no PR
// job ran them; public-finish-428.test.mjs checks the pieces, nothing checks them through a request).
//   P1  https: a public URL on a host that is not this machine must be https — every host form (a name that only STARTS
//       like a loopback one, a LAN address, upper case); http stays fine on 127.0.0.1 / localhost / [::1]; retention is
//       14 days exactly where https is required, off on loopback
//   P2  key kind / operator through the REQUEST HANDLER: in a world that is not local a key without both is answered 401
//       (never as an anonymous caller, never a tool), a labelled key is served; a local world serves both; an unread
//       world refuses; a key added to the key FILE later is held to the same rule (no restart)
//   P3  salt per world through the AUDIT LOG: the same caller address is the same hash after a restart in one world and
//       another hash in another world; the log holds no address, no key text and no salt; a retired world's deleted salt
//       file starts unlinkable hashes
//   P4  the server's start (bin/wylls-mcp-public.mjs, read as text: starting it binds a port) hands the world's salt, the
//       key ring and the retention to the audit and the handler, in that order; the key tool (bin/wylls-mcp-key.mjs, as
//       text: PR CI starts no child process) hands --kind / --operator to the key it writes
//   P5  retention through the audit itself: at the start lines older than the limit are dropped, fresh ones kept, the
//       rotated file dropped by its last write; a second look within the hour drops nothing; off = nothing dropped
// No socket, no port, no network, no process: the handler is called with hand-made request / response objects; temp
// dirs only. The keys are the public server's API keys (random text, compared by hash) — no wallet key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, unlinkSync, existsSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { newKey, KeyRing, writeKeyFile, TOKEN } from '../src/api-keys.mjs';
import { createAudit, RETENTION_CHECK_MS } from '../src/audit.mjs';
import { applyWorldRecord } from '../src/public-world.mjs';
import { createPublicMcp, createPublicHandler, PUBLIC_PATH } from '../src/public-mcp.mjs';
import { publicSettings } from '../bin/public-settings.mjs';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'ws03-tg34-'));
const PROG = 'GGFRJr9dkPxTK3X8Wz1Lq5c2v7b4n6m8a9s1d2f3g4h5';
const WORLD_A = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', WORLD_B = '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T';
const BASE = { WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:41850', WYLLS_MCP_PUBLIC_KEYS: 'k' };
const recordOf = (cluster, address = WORLD_A) => ({ programId: PROG, seasonAddress: address, cluster });
const NEEDS = 'this world needs a key issued with --kind and --operator';

/** The public server's start, as bin/wylls-mcp-public.mjs does it (P4 pins that file's own lines): settings, the key
 *  ring, the world's record read once, the audit with the world's salt, the handler. `record: null` = a herald that
 *  cannot be read. → {handler, keys, world} */
async function start({ record, keys, audit = null, env = {} }) {
  const s = publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_ORIGIN: 'https://pub.example.org', ...(audit ? { WYLLS_MCP_PUBLIC_AUDIT: audit } : {}), ...env });
  assert.equal(s.error, undefined);
  const reader = { pin: async () => { if (!record) throw new Error('HeraldUnavailable'); return { record }; } };
  const w = await applyWorldRecord({ reader, keys, auditFile: s.audit, auditSalt: s.auditSalt, log: () => {} });
  const log = createAudit({ file: s.audit, ip: s.auditIp, salt: w.auditSalt, server: 'public', retentionDays: s.auditRetentionDays });
  const mcp = createPublicMcp({ reader, log: () => {} });
  return { handler: createPublicHandler({ mcp, keys, anonymous: s.anonymous, allowedHosts: s.allowedHosts, origin: s.origin, origins: s.origins, limits: s.limits, audit: log, trustProxy: s.trustProxy, log: () => {} }), keys, world: w, settings: s };
}
/** One POST to the public endpoint: a hand-made request (an async iterable with headers) and response. */
function post(handler, { token = null, addr = '203.0.113.9', body = { jsonrpc: '2.0', id: 1, method: 'tools/list' } } = {}) {
  return new Promise((resolve, reject) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    Object.assign(req, { method: 'POST', url: PUBLIC_PATH, socket: { remoteAddress: addr }, headers: { host: 'pub.example.org', 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    const res = new EventEmitter();
    Object.assign(res, { statusCode: 200, sent: {},
      writeHead(status, headers = {}) { res.statusCode = status; Object.assign(res.sent, headers); return res; },
      end(chunk) { const text = chunk ? String(chunk) : ''; res.emit('finish'); resolve({ status: res.statusCode, headers: res.sent, json: text ? JSON.parse(text) : null }); } });
    Promise.resolve(handler(req, res)).catch(reject);
  });
}
const lines = file => readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

test('P1 https: every public URL that is not this machine must be https; http only on 127.0.0.1 / localhost / [::1]; retention 14 days exactly where https is required', () => {
  const of = origin => publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_ORIGIN: origin });
  // (hosts that are not this machine — a name that only begins like a loopback one, a LAN or unspecified address, any case)
  const far = ['pub.example.org', 'localhost.example.org', '127.0.0.1.example.org', 'localhost.', 'local', '127.0.0.2', '10.0.0.5', '192.168.1.20', '0.0.0.0', '[::]', '[::2]', 'PUB.Example.ORG', 'pub.example.org:8443'];
  for (const host of far) {
    const refused = of(`http://${host}`);
    assert.match(refused.error ?? '', /^WYLLS_MCP_PUBLIC_ORIGIN: https is required for a host that is not loopback/, `http://${host} must be refused`);
    assert.equal(refused.origin, undefined, 'a refused start has no settings at all');
    const taken = of(`https://${host}`);
    assert.equal(taken.error, undefined, `https://${host}`);
    assert.equal(taken.auditRetentionDays, 14, `https://${host}: audit lines are kept 14 days`);
    assert.ok(taken.endpoint.startsWith('https://') && taken.endpoint.endsWith('/public/mcp'), taken.endpoint);
  }
  // (the scheme is what is checked, not its spelling; and the bind does not buy an http public URL)
  assert.match(of('HTTP://pub.example.org').error ?? '', /https is required/);
  assert.match(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_ORIGIN: 'http://pub.example.org', WYLLS_MCP_PUBLIC_HOST: '0.0.0.0', WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND: '1' }).error ?? '', /https is required/);
  assert.match(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_ORIGIN: 'http://pub.example.org', WYLLS_MCP_PUBLIC_ALLOWED_HOSTS: 'pub.example.org' }).error ?? '', /https is required/);
  // (this machine: http as before, and a local run keeps its log)
  for (const origin of [undefined, 'http://127.0.0.1:41851', 'http://localhost:41851', 'http://[::1]:41851', 'http://LOCALHOST:41851', 'https://localhost:41851']) {
    const s = publicSettings({ ...BASE, ...(origin ? { WYLLS_MCP_PUBLIC_ORIGIN: origin } : {}) });
    assert.equal(s.error, undefined, String(origin));
    assert.equal(s.auditRetentionDays, null, `${origin}: no retention limit on loopback`);
  }
  // (the operator's own number wins on both)
  assert.equal(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_ORIGIN: 'https://pub.example.org', WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS: 'off' }).auditRetentionDays, null);
  assert.equal(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS: '7' }).auditRetentionDays, 7);
});

test('P2 key kind / operator through the request handler: a world that is not local answers 401 to a key without both — with anonymous reads on too — and serves a labelled key; a local world serves both; an unread world refuses', async () => {
  const bare = newKey({ label: 'old' }), kindOnly = newKey({ label: 'k', kind: 'ai' }), opOnly = newKey({ label: 'o', operator: 'lab' }), full = newKey({ label: 'full', kind: 'service', operator: 'lab' });
  const entries = [bare.entry, kindOnly.entry, opOnly.entry, full.entry];
  const refused = async (handler, k, why) => {
    const r = await post(handler, { token: k.token });
    assert.equal(r.status, 401, why);
    assert.equal(r.json.error.message, NEEDS, why);
    assert.match(r.headers['www-authenticate'], /error="invalid_token"/, why);
    assert.equal(r.json.result, undefined, why);
  };
  const served = async (handler, k, why) => {
    const r = await post(handler, { token: k?.token ?? null });
    assert.equal(r.status, 200, why);
    assert.ok(r.json.result.tools.length > 0 && r.json.result.tools.every(t => t.annotations?.readOnlyHint === true), why);
  };
  for (const cluster of ['devnet', 'mainnet-beta', 'testnet', '']) {
    const dir = tmp(), audit = path.join(dir, 'audit.jsonl');
    const { handler } = await start({ record: recordOf(cluster), keys: new KeyRing({ keys: entries }), audit });
    for (const k of [bare, kindOnly, opOnly]) await refused(handler, k, `${cluster || '(empty)'}: ${k.entry.label}`);
    await served(handler, full, `${cluster || '(empty)'}: a key with kind and operator`);
    assert.equal((await post(handler)).status, 401, 'no key at all, anonymous reads off');
    // (the refusals are written as unauthenticated; only the served key is named, by its id; no key text anywhere)
    const log = lines(audit), text = readFileSync(audit, 'utf8');
    assert.deepEqual(log.map(l => [l.status, l.who.kind, l.outcome ?? null]), [[401, 'none', 'Unauthenticated'], [401, 'none', 'Unauthenticated'], [401, 'none', 'Unauthenticated'], [200, 'key', 'ok'], [401, 'none', 'Unauthenticated']]);
    assert.equal(log[3].who.id, full.entry.id);
    // (the secret is the token's last 43 base64url characters, read with the server's own TOKEN pattern — base64url has
    // '_' in its alphabet, so token.split('_').pop() was a 1–3 character tail about 1 run in 20 and could be in the log
    // by chance: the ③ MCP flake of merge-queue-36 D-1)
    for (const k of [bare, kindOnly, opOnly, full]) {
      const secret = TOKEN.exec(k.token)?.[2];
      assert.equal(secret?.length, 43, 'the token has the server\'s shape');
      assert.ok(!text.includes(k.token) && !text.includes(secret), 'no key text in the audit log');
      // (nor any part of it: no 12 characters of the secret in a row — a random 12-character match is ~1e-18 here)
      for (let i = 0; i + 12 <= secret.length; i++) assert.ok(!text.includes(secret.slice(i, i + 12)), 'no key text in the audit log (a piece of the secret)');
    }
    // (anonymous reads on: no key reads as anonymous — but a key the world refuses is still refused, never served as anonymous)
    const anon = await start({ record: recordOf(cluster), keys: new KeyRing({ keys: entries }), env: { WYLLS_MCP_PUBLIC_ANONYMOUS: '1' } });
    await served(anon.handler, null, 'anonymous reads on: no key');
    await refused(anon.handler, bare, 'anonymous reads on: an unlabelled key is not served');
  }
  for (const cluster of ['localnet', 'fixture']) {
    const { handler } = await start({ record: recordOf(cluster), keys: new KeyRing({ keys: entries }) });
    for (const k of [bare, kindOnly, opOnly, full]) await served(handler, k, `${cluster}: ${k.entry.label} as before`);
  }
  const down = await start({ record: null, keys: new KeyRing({ keys: entries }) });
  await refused(down.handler, bare, 'the world record was not read: labels required');
  await served(down.handler, full, 'the world record was not read: a labelled key is served');
});

test('P2 a key added to the key file after the start is held to the same rule (the ring reads the file again; nothing resets the requirement)', async () => {
  const dir = tmp(), file = path.join(dir, 'keys.json'), clock = { t: 1_800_000_000_000 };
  const full = newKey({ label: 'full', kind: 'ai', operator: 'lab' });
  writeKeyFile(file, [full.entry]);
  const ring = new KeyRing({ file, now: () => clock.t, recheckMs: 1_000 });
  const { handler } = await start({ record: recordOf('devnet'), keys: ring });
  assert.equal((await post(handler, { token: full.token })).status, 200);
  const late = newKey({ label: 'late' }), lateFull = newKey({ label: 'late2', kind: 'human', operator: 'me' });
  writeKeyFile(file, [full.entry, late.entry, lateFull.entry, { ...newKey({ label: 'pad' }).entry }]);
  clock.t += 5_000;
  const r = await post(handler, { token: late.token });
  assert.equal(r.status, 401); assert.equal(r.json.error.message, NEEDS, 'the new key was read (not "unknown key") and refused for its labels');
  assert.equal((await post(handler, { token: lateFull.token })).status, 200, 'a labelled key added later is served');
  assert.equal(ring.requireLabels, true);
});

test('P3 salt per world through the audit log: one caller is one hash across restarts of a world, another hash in another world; no address, key or salt in the log; a deleted salt file starts new hashes', async () => {
  const dir = tmp(), audit = path.join(dir, 'audit.jsonl'), addr = '203.0.113.9', other = '198.51.100.7';
  const full = newKey({ label: 'full', kind: 'ai', operator: 'lab' });
  const run = async (address, cluster = 'devnet') => {
    const { handler, world } = await start({ record: recordOf(cluster, address), keys: new KeyRing({ keys: [full.entry] }), audit });
    await post(handler, { token: full.token, addr });
    await post(handler, { token: full.token, addr: other });
    return { world, hashes: lines(audit).slice(-2).map(l => l.addr) };
  };
  const a1 = await run(WORLD_A), a2 = await run(WORLD_A), b = await run(WORLD_B), local = await run(WORLD_A, 'localnet');
  for (const h of [...a1.hashes, ...b.hashes]) assert.match(h, /^[0-9a-f]{16}$/);
  assert.notEqual(a1.hashes[0], a1.hashes[1], 'two callers, two hashes');
  assert.deepEqual(a2.hashes, a1.hashes, 'a restart in the same world: the same hashes (a caller can be followed within a world)');
  assert.notEqual(b.hashes[0], a1.hashes[0], 'another world: the same caller has another hash');
  assert.notEqual(b.hashes[1], a1.hashes[1]);
  assert.deepEqual(local.hashes, a1.hashes, 'the salt is the world\'s (program + record address), whatever the cluster says');
  // (one salt file a world, beside the log, named by program and record; said at the start)
  const salts = readdirSync(dir).filter(f => f.includes('.salt.')).sort();
  assert.deepEqual(salts, [`audit.jsonl.salt.${PROG}.${WORLD_B}`, `audit.jsonl.salt.${PROG}.${WORLD_A}`].sort());
  assert.equal(a1.world.saltSaid, `per world (${audit}.salt.${PROG}.${WORLD_A})`);
  // (the log: 8 lines, none with an address, a key or a salt)
  const text = readFileSync(audit, 'utf8');
  assert.equal(lines(audit).length, 8);
  for (const secret of [addr, other, full.token, ...salts.map(f => readFileSync(path.join(dir, f), 'utf8').trim())]) assert.ok(!text.includes(secret), 'not in the audit log');
  // (the world retired: its salt file deleted → the next start cannot be linked to the lines before)
  unlinkSync(`${audit}.salt.${PROG}.${WORLD_A}`);
  const a3 = await run(WORLD_A);
  assert.notEqual(a3.hashes[0], a1.hashes[0]); assert.notEqual(a3.hashes[1], a1.hashes[1]);
  assert.ok(existsSync(`${audit}.salt.${PROG}.${WORLD_A}`), 'made again');
  // (a configured salt wins over the world's; an unread world: per process — two starts, two hashes)
  const fixed = async address => { const { handler } = await start({ record: recordOf('devnet', address), keys: new KeyRing({ keys: [full.entry] }), audit, env: { WYLLS_MCP_PUBLIC_AUDIT_SALT: 'operator-salt' } }); await post(handler, { token: full.token, addr }); return lines(audit).at(-1).addr; };
  assert.equal(await fixed(WORLD_A), await fixed(WORLD_B), 'a configured salt: the same in every world');
  const unread = async () => { const { handler, world } = await start({ record: null, keys: new KeyRing({ keys: [full.entry] }), audit }); assert.match(world.saltSaid, /^per process/); await post(handler, { token: full.token, addr }); return lines(audit).at(-1).addr; };
  assert.notEqual(await unread(), await unread(), 'a world not read: a salt per process');
});

test('P4 the server\'s start hands the world\'s salt, the key ring and the retention on: applyWorldRecord before the audit and the handler (bin/wylls-mcp-public.mjs, read as text)', () => {
  const src = readFileSync(new URL('../bin/wylls-mcp-public.mjs', import.meta.url), 'utf8');
  const at = s => { const i = src.indexOf(s); assert.ok(i >= 0, `the start has: ${s}`); assert.equal(src.indexOf(s, i + 1), -1, `once: ${s}`); return i; };
  const settings = at('const s = publicSettings(process.env);');
  const world = at('const { auditSalt, saltSaid } = await applyWorldRecord({ reader, keys, auditFile: s.audit, auditSalt: s.auditSalt, log });');
  const audit = at('audit = createAudit({ file: s.audit, ip: s.auditIp, salt: auditSalt, server: \'public\', retentionDays: s.auditRetentionDays, files: s.auditFiles, budget: PUBLIC_AUDIT_BUDGET, log });');
  const handler = at('const handler = createPublicHandler({ mcp, keys, anonymous: s.anonymous, allowedHosts: s.allowedHosts, origin: s.origin, origins: s.origins, limits: s.limits, audit, trustProxy: s.trustProxy, shared, log });');
  // (v1-herald-harden: the listener has the public timeouts, src/public-timeouts.mjs)
  const listen = at('const srv = await listen(handler, { port: s.port, host: s.host, createServer: createPublicServer });');
  assert.ok(settings < world && world < audit && audit < handler && handler < listen, 'settings, the world record, the audit, the handler, then the socket');
  // (a refused setting — an http public URL — ends the start before anything is read or opened)
  const refusal = src.indexOf('if (s.error)');
  assert.ok(refusal > settings && refusal < world && /if \(s\.error\) \{[^}]*process\.exit\(2\)/.test(src.slice(refusal, refusal + 200)), 'a settings error exits 2 before the world is read');
  // (the one KeyRing the handler verifies with is the one applyWorldRecord set the requirement on)
  assert.equal(src.match(/new KeyRing\(/g).length, 1);
});

test('P4 the key tool hands --kind and --operator to the key it writes, and refuses a kind that is not one of the three (bin/wylls-mcp-key.mjs, read as text)', () => {
  const src = readFileSync(new URL('../bin/wylls-mcp-key.mjs', import.meta.url), 'utf8');
  assert.match(src, /newKey\(\{ label: opt\.label, kind: opt\.kind \?\? null, operator: opt\.operator \?\? null,/, 'add: the declared kind and operator reach newKey');
  assert.match(src, /if \(opt\.kind !== undefined && !KEY_KINDS\.includes\(opt\.kind\)\) \{ console\.error\(`--kind: one of \$\{KEY_KINDS\.join\(', '\)\}`\); process\.exit\(64\); \}/, 'add: a kind outside the list ends with 64 before a key is written');
  assert.match(src, /kind=\$\{k\.kind \?\? '-'\}  operator=\$\{k\.operator \?\? '-'\}/, 'list: shows both');
  // (what newKey then stores: both labels, or neither field at all)
  assert.deepEqual([newKey({ label: 'a', kind: 'ai', operator: 'lab' }).entry.kind, newKey({ label: 'a', kind: 'ai', operator: 'lab' }).entry.operator], ['ai', 'lab']);
  assert.ok(!('kind' in newKey({ label: 'a' }).entry) && !('operator' in newKey({ label: 'a' }).entry));
  assert.throws(() => newKey({ label: 'a', kind: 'robot' }), /kind must be null or one of ai, human, service/);
});

test('P5 retention through the audit: at the start lines older than the limit go, fresh ones stay, the rotated file goes by its last write; within the hour nothing more; off = nothing', () => {
  const DAY = 86_400_000, t0 = Date.UTC(2026, 11, 3, 12);
  const line = (ago, n) => `${JSON.stringify({ t: new Date(t0 - ago).toISOString(), srv: 'public', route: 'POST /public/mcp', status: 200, n })}\n`;
  const seed = dir => {
    const file = path.join(dir, 'audit.jsonl');
    writeFileSync(file, line(40 * DAY, 1) + line(14 * DAY + 1, 2) + line(14 * DAY, 3) + line(2 * DAY, 4) + 'not json\n', { mode: 0o600 });
    writeFileSync(`${file}.1`, line(60 * DAY, 0), { mode: 0o600 });
    utimesSync(`${file}.1`, new Date(t0 - 15 * DAY), new Date(t0 - 15 * DAY));
    return file;
  };
  const ns = file => readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l).n; } catch { return 'unread'; } });
  // 14 days (what a public origin gets): the 40-day line, the one a millisecond past 14 days and the unreadable one go
  const clock = { t: t0 }, file = seed(tmp());
  const audit = createAudit({ file, salt: 's', retentionDays: 14, now: () => clock.t, server: 'public' });
  assert.deepEqual(ns(file), [3, 4], 'at the start: exactly 14 days old stays, older goes');
  assert.equal(existsSync(`${file}.1`), false, 'the rotated file, last written 15 days ago, is deleted');
  // an old line that lands in the file later is not looked at again within the hour, and is dropped after it
  writeFileSync(file, line(30 * DAY, 9) + readFileSync(file, 'utf8'), { mode: 0o600 });
  clock.t += RETENTION_CHECK_MS - 1; audit.record({ route: 'POST /public/mcp', status: 200, ms: 1 });
  assert.equal(ns(file)[0], 9, 'within the hour: not pruned again');
  clock.t += 2; audit.record({ route: 'POST /public/mcp', status: 200, ms: 1 });
  assert.ok(!ns(file).includes(9), 'after the hour: pruned on the next line');
  assert.deepEqual(ns(file), [4, undefined, undefined], 'line 4 and the two written now (line 3 is 14 days and an hour old by then: gone too)');
  // off (a loopback origin): nothing is dropped, the rotated file stays
  const keep = seed(tmp());
  createAudit({ file: keep, salt: 's', retentionDays: null, now: () => t0, server: 'public' });
  assert.deepEqual(ns(keep), [1, 2, 3, 4, 'unread']); assert.equal(existsSync(`${keep}.1`), true);
  // a rotated file written 13 days ago stays under 14 days
  const young = seed(tmp()); utimesSync(`${young}.1`, new Date(t0 - 13 * DAY), new Date(t0 - 13 * DAY));
  createAudit({ file: young, salt: 's', retentionDays: 14, now: () => t0, server: 'public' });
  assert.equal(existsSync(`${young}.1`), true);
  assert.throws(() => createAudit({ file: young, retentionDays: 0 }), /audit retention/);
});
