// (2026-12-25, launch) The audit log under junk (src/audit.mjs line budget), in virtual time. KEY-FREE.
//   A1 one caller's flood does not push another's lines out of the files; what was left out is counted
//   A2 nor does a crowd of networks, each within its own lines
//   A3 through the server: a play write that was taken has its line, whatever else happens
//   A4 the summary names nobody: hashes only, or nothing with `ip: 'off'`; its counts add up
//   A5 rotated files: numbered up to `files`, all of them under the retention limit
//   A7 a crowd without keys does not keep a key holder's lines out
//   A8 the people behind one listed shared address have their own lines, by session; no session id is written
//   A9 a caller that hangs up before the answer has its line too (a real socket on this machine)
//   A14 so has each of several requests that it sent at once
//   A10 a few callers with many refused requests do not keep the refused lines of others out
//   A11 a full disk: the operator reads it in the server's own log, once, with the number of lines lost
//   A12 rehearsed writes are counted like any other request
//   A13 the server's own log lies on that full disk too: its lines are lost, and nothing else happens (src/server-log.mjs)
//   A6 an AI that plays every turn for two weeks has every line; without a budget nothing changes; the settings
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { audited, createAudit, PUBLIC_AUDIT_BUDGET } from '../src/audit.mjs';
import { PlayGate } from '../src/public-play.mjs';
import { serverLog } from '../src/server-log.mjs';
import { publicSettings } from '../bin/public-settings.mjs';
import { encode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { virtualTime, socketlessServer, judgingGateway } from './junk-sim.mjs';
import { lookSigned, SESSION } from './play-fixture.mjs';

const T0 = Date.UTC(2026, 11, 25, 3);
const req = (addr, o = {}) => ({ route: 'POST /public/mcp', status: 200, ms: 3, who: { kind: 'anonymous' }, addr, rpc: 'tools/call', tool: 'get_nations', outcome: 'ok', bytes: 900, ...o });
const inDir = f => { const dir = mkdtempSync(path.join(os.tmpdir(), 'audit-')); try { return f(dir, path.join(dir, 'audit.jsonl')); } finally { rmSync(dir, { recursive: true, force: true }); } };
const lines = dir => readdirSync(dir).flatMap(f => readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)));
const summaries = ls => ls.filter(l => l.route === '(summary)');

test('A1 one caller\'s flood does not push another\'s lines out', () => inDir((dir, file) => {
  let t = T0;
  // (small files, so that a few thousand lines are a flood: 100 KB each, two of them)
  const a = createAudit({ file, salt: 's', server: 'public', now: () => t, maxBytes: 100_000, budget: PUBLIC_AUDIT_BUDGET });
  for (let i = 0; i < 5; i++) a.record(req('203.0.113.5', { bytes: 7_000 + i }));
  for (let i = 0; i < 6_000; i++) { t += 100; a.record(req('198.51.100.1', { status: 429, outcome: 'RateLimited', tool: undefined })); }
  a.flush();
  const all = lines(dir);
  assert.deepEqual(all.filter(l => l.bytes >= 7_000).map(l => l.bytes), [7_000, 7_001, 7_002, 7_003, 7_004], 'the honest caller\'s five lines');
  const own = all.filter(l => l.outcome === 'RateLimited').length, left = summaries(all).reduce((n, s) => n + s.leftOut, 0);
  assert.ok(own >= 200 && own <= 215, `${own} lines of the flood`);
  assert.equal(own + left, 6_000, 'every request is a line or counted');
  // (what the budget is for: without it the same flood leaves nothing of them)
  rmSync(file); rmSync(`${file}.1`, { force: true });
  const b = createAudit({ file, salt: 's', server: 'public', now: () => t, maxBytes: 100_000 });
  for (let i = 0; i < 5; i++) b.record(req('203.0.113.5', { bytes: 7_000 + i }));
  for (let i = 0; i < 6_000; i++) b.record(req('198.51.100.1', { status: 429, outcome: 'RateLimited', tool: undefined }));
  assert.equal(lines(dir).filter(l => l.bytes >= 7_000).length, 0);
}));

test('A2 a crowd of networks, each within its own lines, does not push the others\' out either', () => inDir((dir, file) => {
  let t = T0;
  const a = createAudit({ file, salt: 's', server: 'public', now: () => t, maxBytes: 1_000_000, budget: PUBLIC_AUDIT_BUDGET });
  for (let i = 0; i < 5; i++) a.record(req('203.0.113.5', { bytes: 7_000 + i }));
  for (let i = 0; i < 20_000; i++) { t += 5; a.record(req(i % 2 ? `198.18.${(i >> 8) & 255}.${i & 255}` : `2001:db8:${(i % 4096).toString(16)}:${(i >> 6).toString(16)}::1`, { status: 401, outcome: 'Unauthenticated', who: undefined, tool: undefined })); }
  a.flush();
  const all = lines(dir);
  assert.equal(all.filter(l => l.bytes >= 7_000).length, 5);
  assert.equal(all.filter(l => l.outcome === 'Unauthenticated').length + summaries(all).reduce((n, s) => n + s.leftOut, 0), 20_000);
  // and an honest caller of that moment has its lines as well: refused requests have a budget of their own
  a.record(req('203.0.113.6', { bytes: 8_000 }));
  assert.equal(lines(dir).filter(l => l.bytes === 8_000).length, 1);
}));

test('A3 through the server: a play write that was taken has its line, whatever else happens', async () => {
  const time = virtualTime(), out = [], tx = lookSigned({ signer: SESSION }), junk = lookSigned({ signer: encode(new Uint8Array(32).fill(9)) });
  const who = n => encode(new Uint8Array(32).fill(n));
  const act = (wallet, b64) => ({ wallet, name: 'Harvest', subject: { holding: { p: 2, q: 0, site: 3 } }, fields: {}, transaction_b64: b64 });
  const gate = new PlayGate({ mode: 'on', now: time.now, anonymousWrites: true });
  const s = socketlessServer({ time, gate, gatewayFetch: judgingGateway({ time, good: x => x === tx }).fetch, audit: createAudit({ write: l => out.push(JSON.parse(l)), salt: 's', server: 'public', now: time.now, budget: PUBLIC_AUDIT_BUDGET }),
    limits: { anonRate: { burst: 100_000, everySecs: 0.001 }, anonPerDay: 1_000_000, globalRate: { burst: 100_000, everySecs: 0.001 } } });
  const c = s.from('203.0.113.5');
  await c.open();
  for (let i = 0; i < 400; i++) await c.rpc('ping');            // its own lines are used up
  const write = b64 => { const p = c.tool('submit_signed_act', act(who(1), b64)); return time.run(1_000).then(() => p); };
  assert.equal((await write(tx)).out.status, 200);
  assert.equal((await write(junk)).out.status, 400);
  const writes = out.filter(l => l.tool === 'submit_signed_act');
  assert.equal(writes.length, 1, 'the write that was taken; the refused one is counted with the rest');
  assert.ok(!('full' in writes[0]), 'and the line looks like every other');
});

test('A4 the summary names nobody, and its counts add up', () => {
  for (const ip of ['hash', 'off']) {
    let t = T0;
    const raw = [], a = createAudit({ write: l => raw.push(l), ip, salt: 's', server: 'public', now: () => t, budget: { ...PUBLIC_AUDIT_BUDGET, caller: { burst: 1, everySecs: 1e6 } } });
    for (let i = 0; i < 10; i++) { a.record(req('203.0.113.77', { status: 429, outcome: 'RateLimited' })); a.record(req('2001:db8:5:1::7')); }
    a.record(req('203.0.113.77', { outcome: 'a wallet address, not a code' }));
    for (let i = 0; i < 3; i++) a.record(req(null, { who: { kind: 'key', id: 'k-1' } }));
    assert.equal(raw.length, 3);
    t += PUBLIC_AUDIT_BUDGET.summaryMs;
    a.record(req('203.0.113.9'));      // (the next request after ten minutes writes it)
    assert.equal(raw.length, 5);
    const s = JSON.parse(raw[3]);
    assert.deepEqual([s.route, s.leftOut, s.callers, s.by], ['(summary)', 21, 3, { RateLimited: 9, ok: 11, http200: 1 }]);
    assert.deepEqual(s.most.map(m => m.n), [10, 9, 2]);
    assert.equal(s.most[2].id, 'k-1');
    assert.equal(s.most[0].addr, ip === 'hash' ? a.hash('addr:203.0.113.77') : undefined);
    assert.ok(!/203\.0\.113|2001:db8|wallet/.test(raw.join('')), 'no address, no free text');
  }
});

test('A5 rotated files are numbered up to `files`; the retention limit holds for all of them', () => inDir((dir, file) => {
  let t = T0;
  const a = createAudit({ file, salt: 's', now: () => t, maxBytes: 600, files: 3 });
  for (let i = 0; i < 40; i++) a.record(req('203.0.113.5', { bytes: i }));
  assert.deepEqual(readdirSync(dir).sort(), ['audit.jsonl', 'audit.jsonl.1', 'audit.jsonl.2', 'audit.jsonl.3']);
  const kept = [3, 2, 1].flatMap(i => readFileSync(`${file}.${i}`, 'utf8').trim().split('\n')).concat(readFileSync(file, 'utf8').trim().split('\n')).map(l => JSON.parse(l).bytes);
  assert.deepEqual(kept, Array.from({ length: kept.length }, (_, i) => 40 - kept.length + i), 'the newest lines, in order');
  writeFileSync(`${file}.7`, 'left from a larger setting\n');
  const old = new Date(t - 20 * 86_400_000);
  for (const i of [2, 3, 7]) utimesSync(`${file}.${i}`, old, old);
  createAudit({ file, salt: 's', now: () => t, files: 3, retentionDays: 14 });
  assert.deepEqual([1, 2, 3, 7].map(i => existsSync(`${file}.${i}`)), [true, false, false, false]);
  for (const bad of [0, 101, 1.5]) assert.throws(() => createAudit({ file, files: bad }), /audit files/);
}));

test('A6 an AI that plays every turn has every line for two weeks; without a budget nothing changes; the settings', () => {
  let t = T0, n = 0;
  const a = createAudit({ write: () => { n++; }, salt: 's', server: 'public', now: () => t, budget: PUBLIC_AUDIT_BUDGET });
  for (let turn = 0; turn < 14 * 144; turn++) for (let i = 0; i < 6; i++) { t += 100_000; a.record(req('203.0.113.5')); }
  assert.equal(n, 14 * 144 * 6);
  n = 0;
  const plain = createAudit({ write: () => { n++; }, salt: 's' });
  for (let i = 0; i < 5_000; i++) plain.record(req('203.0.113.5'));
  assert.equal(n, 5_000);
  const env = { WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:9', WYLLS_MCP_PUBLIC_ANONYMOUS: '1' };
  assert.deepEqual([publicSettings(env).auditFiles, publicSettings({ ...env, WYLLS_MCP_PUBLIC_AUDIT_FILES: '3' }).auditFiles], [9, 3]);
  for (const bad of ['0', '101', 'x']) assert.match(publicSettings({ ...env, WYLLS_MCP_PUBLIC_AUDIT_FILES: bad }).error, /AUDIT_FILES/);
});

test('A7 a crowd without keys does not keep a key holder\'s lines out', () => {
  let t = T0;
  const out = [], a = createAudit({ write: l => out.push(JSON.parse(l)), salt: 's', server: 'public', now: () => t, budget: PUBLIC_AUDIT_BUDGET });
  for (let i = 0; i < 60_000; i++) { t += 1; a.record(req(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, i % 2 ? { status: 401, outcome: 'Unauthenticated', who: undefined } : {})); }
  for (let i = 0; i < 20; i++) a.record(req('203.0.113.5', { who: { kind: 'key', id: 'k1' }, ...(i % 2 ? { outcome: 'NotFound' } : {}) }));
  assert.equal(out.filter(l => l.who?.id === 'k1').length, 20);
});

test('A8 the people behind one listed shared address have their own lines, by session', async () => {
  const time = virtualTime(), raw = [];
  const s = socketlessServer({ time, audit: createAudit({ write: l => raw.push(l), salt: 's', server: 'public', now: time.now, budget: PUBLIC_AUDIT_BUDGET }), more: { shared: ip => ip === '192.0.2.7' } });
  const greedy = s.from('192.0.2.7'), other = s.from('192.0.2.7');
  await greedy.open(); await other.open();
  for (let i = 0; i < 500; i++) await greedy.rpc('ping');
  const before = raw.length;
  await time.run(60_000);
  for (let i = 0; i < 5; i++) assert.equal((await other.tool('get_world_status')).status, 200);
  assert.equal(raw.slice(before).filter(l => JSON.parse(l).tool === 'get_world_status').length, 5);
  assert.ok(!raw.join('').includes(greedy.session) && !raw.join('').includes(other.session), 'no session id in the log');
});

test('A9 a caller that hangs up before the answer has its line too', async () => {
  const out = [];
  let working, seen, go;
  const wrote = new Promise(r => { seen = r; }), started = new Promise(r => { working = r; }), answer = new Promise(r => { go = r; });
  const audit = createAudit({ write: l => { out.push(JSON.parse(l)); seen(); }, salt: 's', server: 'public' });
  const srv = http.createServer(audited(async (r, res) => {
    if (r.url === '/slow') { const gone = new Promise(done => res.once('close', done)); working(); await answer; await gone; }
    r.wyllsAudit.outcome = 'ok'; r.wyllsAudit.tool = 'submit_signed_act';
    res.writeHead(200); res.end('{}');
  }, audit));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${srv.address().port}`;
    const c = http.request(`${url}/slow`, { method: 'POST' }); c.on('error', () => {}); c.end();
    await started; c.destroy(); go();
    await Promise.race([wrote, new Promise(r => setTimeout(r, 2_000))]);
    assert.deepEqual(out.map(l => [l.outcome, l.tool, l.gone]), [['ok', 'submit_signed_act', true]], 'one line, with what the handler learned after the caller had gone');
    await (await fetch(url)).text();
    await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(out.slice(1).map(l => [l.outcome, l.gone]), [['ok', undefined]], 'an ordinary request: one line, as before');
  } finally { srv.closeAllConnections(); srv.close(); }
});

test('A14 each of several requests that a caller sends at once has its line, also when it hangs up; and that writes nothing into the server\'s own log', async () => {
  const N = 20, out = [], warned = [], hear = w => warned.push(w.name), until = async (ok, what) => { for (const t0 = Date.now(); !ok(); await new Promise(r => setTimeout(r, 2))) assert.ok(Date.now() - t0 < 60_000, `a minute without ${what}`); };
  let begun = 0, shut = 0, go = null; const audit = createAudit({ write: l => out.push(JSON.parse(l)), salt: 's', server: 'public' });
  const srv = http.createServer(audited(async (r, res) => {
    const slow = r.url.startsWith('/slow') ? new Promise(done => { go = done; }) : null; begun++; await slow;
    r.wyllsAudit.outcome = 'ok'; res.writeHead(200); res.end('{}');
  }, audit));
  srv.on('connection', s => s.once('close', () => { shut++; })); await new Promise(r => srv.listen(0, '127.0.0.1', r)); process.on('warning', hear);
  try {
    const routes = first => [first, ...Array.from({ length: N - 1 }, (_, i) => `/${i + 1}`)], send = first => { const c = net.connect(srv.address().port, '127.0.0.1'); let text = ''; c.on('data', d => { text += d; }).on('error', () => {}); c.write(routes(first).map(u => `POST ${u} HTTP/1.1\r\nHost: a\r\nContent-Length: 0\r\n\r\n`).join('')); return Object.assign(c, { heard: () => text.split('HTTP/1.1 200').length - 1 }); };
    const seen = () => out.splice(0).map(l => [l.route, l.outcome, l.gone]).sort((a, b) => a[0].localeCompare(b[0])), all = (first, gone) => routes(first).map(u => [`POST ${u}`, 'ok', gone]).sort((a, b) => a[0].localeCompare(b[0]));
    // the first one is still at work, and the answers of the others wait behind it, when the caller hangs up
    const gone = send('/slow'); await until(() => begun === N, 'all of them at the handler'); gone.destroy();
    await until(() => out.length === N - 1, 'the lines of the answers that wait'); go(); await until(() => out.length === N, 'the line of the first one');
    assert.deepEqual(seen(), all('/slow', true));
    const stays = send('/0'); await until(() => stays.heard() === N, 'all the answers'); await until(() => out.length >= N, 'their lines'); stays.destroy(); await until(() => shut === 2, 'the end of its connection');
    assert.deepEqual(seen(), all('/0', undefined), 'a caller that hears them all: one line each, as before');
    assert.deepEqual(warned.filter(n => n === 'MaxListenersExceededWarning'), []);
  } finally { process.off('warning', hear); srv.closeAllConnections(); srv.close(); }
});

test('A10 ten callers with 200 refused requests each do not keep the refused lines of others out', () => {
  let t = T0; const out = [];
  const a = createAudit({ write: l => out.push(JSON.parse(l)), salt: 's', server: 'public', now: () => t, budget: PUBLIC_AUDIT_BUDGET });
  const refused = (addr, o = {}) => a.record(req(addr, { status: 400, outcome: 'rpc32602', ...o }));
  for (let j = 0; j < 200; j++) { t += 1_000; for (let i = 0; i < 10; i++) refused(`198.18.0.${i}`); }
  for (let i = 0; i < 40; i++) { t += 1_000; refused(`203.0.113.${i}`, { bytes: 7_000 }); }
  assert.equal(out.filter(l => l.bytes === 7_000).length, 40);
  // and they do not get there by going on for a day
  for (let j = 0; j < 1_440; j++) { t += 60_000; for (let i = 0; i < 10; i++) refused(`198.18.0.${i}`); }
  refused('203.0.113.99', { bytes: 8_000 });
  assert.equal(out.filter(l => l.bytes === 8_000).length, 1);
});

test('A11 a full disk is said in the server\'s log, not once per request, and what was lost is counted', () => {
  let t = T0, full = true; const out = [], said = [];
  const a = createAudit({ write: l => { if (full) throw Object.assign(new Error('no space left on device, write'), { code: 'ENOSPC' }); out.push(l); }, salt: 's', server: 'public', now: () => t, log: m => said.push(m) });
  for (let i = 0; i < 500; i++) { t += 1_000; a.record(req('203.0.113.5')); }
  assert.equal(said.length, 1, said.join(' | '));
  assert.match(said[0], /audit.*could not be written.*ENOSPC/);
  t += 600_000; a.record(req('203.0.113.5'));
  assert.deepEqual([said.length, /\b501\b/.test(said[1])], [2, true], said[1]);
  full = false; a.record(req('203.0.113.5'));
  assert.match(said[2], /written again.*\b501\b/);
  a.record(req('203.0.113.5'));
  assert.deepEqual([out.length, said.length], [2, 3]);
});

test('A12 a rehearsed write is counted like any other request: a crowd rehearsing does not fill the log', async () => {
  const time = virtualTime(), out = [], tx = lookSigned({ signer: SESSION });
  const gate = new PlayGate({ mode: 'dry-run', now: time.now, anonymousWrites: true });
  const s = socketlessServer({ time, gate, gatewayFetch: judgingGateway({ time, good: () => true }).fetch, audit: createAudit({ write: l => out.push(JSON.parse(l)), salt: 's', server: 'public', now: time.now, budget: { ...PUBLIC_AUDIT_BUDGET, caller: { burst: 5, everySecs: 3600 } } }),
    limits: { anonRate: { burst: 100_000, everySecs: 0.001 }, anonPerDay: 1_000_000, globalRate: { burst: 100_000, everySecs: 0.001 } } });
  const c = s.from('203.0.113.5'); await c.open();
  let rehearsed = 0;
  for (let i = 0; i < 20; i++) {
    const p = c.tool('submit_signed_act', { wallet: encode(new Uint8Array(32).fill(1)), name: 'Harvest', subject: { holding: { p: 2, q: 0, site: 3 } }, fields: {}, transaction_b64: tx });
    await time.run(20_000); if ((await p).out?.dryRun) rehearsed++;
  }
  assert.equal(rehearsed, 20);
  assert.ok(out.filter(l => l.tool === 'submit_signed_act').length <= 5, `${out.length} lines`);
});

test('A13 the server\'s own log on the same full disk: its lines are lost and nothing else happens; with room they are written again', async () => {
  const noRoom = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' }), tick = () => new Promise(r => setImmediate(r));
  // as node's own standard error to a file: the failure is told a moment later, and one that nobody listens for ends the process
  let room = false, t = T0; const got = [];
  const stream = Object.assign(new EventEmitter(), { write(line) { if (room) got.push(line); else process.nextTick(() => stream.emit('error', noRoom)); return room; } });
  const a = createAudit({ write: () => { if (!room) throw noRoom; }, salt: 's', server: 'public', now: () => t, log: serverLog({ stream, limits: { now: () => t } }) });
  for (let i = 0; i < 5; i++) { t += 600_000; a.record(req('203.0.113.5')); await tick(); }
  assert.deepEqual(got, []);
  room = true; a.record(req('203.0.113.5'));
  assert.deepEqual(got, ['[wylls-mcp-public] audit: lines are written again; 5 were lost\n']);
  // (a node older than 20.4 throws at once instead)
  assert.doesNotThrow(() => serverLog({ stream: Object.assign(new EventEmitter(), { write() { throw noRoom; } }) })('lost'));
  // (nothing is written to standard output today; a line there that fails would end the server in the same way)
  const output = new EventEmitter(); serverLog({ stream: new EventEmitter(), output }); assert.doesNotThrow(() => output.emit('error', noRoom));
  const heard = () => [process.stderr, process.stdout].map(s => s.listenerCount('error')), had = heard(); serverLog(); assert.deepEqual(heard(), had.map(n => n + 1));
  // the start file hands this log on, and writes to standard error in no other way (`console.error` before it ends is safe: node's console bears a failed write)
  const bin = readFileSync(new URL('../bin/wylls-mcp-public.mjs', import.meta.url), 'utf8');
  assert.match(bin, /^const log = serverLog\(\);$/m);
  assert.doesNotMatch(bin, /stderr|stdout/);
});
