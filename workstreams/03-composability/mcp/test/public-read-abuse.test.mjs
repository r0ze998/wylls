// (2026-12-25, launch) Junk callers next to honest ones at the READ limits (src/public-mcp.mjs), in virtual time
// (test/junk-sim.mjs). KEY-FREE: the "key" of these tests is a random public API key (src/api-keys.mjs), nothing that signs.
//   R1 one IPv6 /48 with hundreds of /64 networks cannot empty the server's bucket: others go on reading
//   R2 callers without a key, however many, leave a quarter of the server's bucket to key holders
//   R3 a crowd of addresses does not start a key's day again (audit L-10)
//   R4 forty people behind one hosted connector's address all read when the operator lists it; unlisted they share one
//   R5 one greedy session of that address does not use up the others' share, and the address has an end of its own
//   R6 the file of shared ranges: both formats, what it refuses, and that it is followed while the server runs
//   R7 its settings
//   R8 a caller that waits exactly as long as it is told is let in, also by a tool that costs more than one unit
//   R9 the sentence of a refusal says how long to wait: an AI reads the sentence, its client keeps the header
//   R10 a client can connect while its address, its key, a shared address or the whole server is over its reads: one that is
//      refused then has no tools for as long as it runs
//   R11 connecting has an end of its own for one address, one IPv6 /48 and the whole server, and takes nothing from readers
//   R12 a caller that is over cannot pile up half-sent bodies or keep others from connecting with them, and an aborted one
//      writes no line into the log
//   R13 behind a shared address one session cannot use up what the others connect with
//   R14 a caller that hangs up in the middle of its request writes nothing into the server's own log, and that log has an end
//   R15 when the server is crowded, those who asked for little are served before those who ask without pause
//   R17 a mistake in that file costs its own line only, also when the server starts; an empty list is a list
//   R18 a body that is too large, over real sockets: its caller hears so, also while it is still sending, and nothing waits behind it
//   R19 nothing of the rest of such a body is kept, however much comes
//   R20 a body costs its bytes, however small the pieces are in which it comes, and nobody is given what another caller sent
//   R21 what comes behind such a body on the same connection is not carried out, and it does not pile up
//   R22 a connection that lives on (a tunnel keeps a few for everybody) holds nothing of the calls it has had
//   R23 nor of the bodies that its early answers left unread, while those answers wait behind a call that is still at work
//   R16 an office of thirty AIs behind one address: listed, all of them go on reading; unlisted, most reads are refused
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import vm from 'node:vm';
import { virtualTime, socketlessServer } from './junk-sim.mjs';
import { parseRanges, rangeMatcher, sharedRanges } from '../src/shared-ranges.mjs';
import { publicSettings } from '../bin/public-settings.mjs';
import { PUBLIC_SCOPE } from '../src/api-keys.mjs';
import { createPublicHandler, PUBLIC_PATH } from '../src/public-mcp.mjs';
import { createPublicServer } from '../src/public-timeouts.mjs';
import { limitedLog } from '../src/rate-limit.mjs';

const MIN = 60_000;
/** World 4's values (deploy/devnet/world4-mcp.env.example). */
const W4 = { anonRate: { burst: 30, everySecs: 1 }, anonPerDay: 3_000, keyRate: { burst: 30, everySecs: 1 }, keyPerDay: 5_000, globalRate: { burst: 200, everySecs: 0.02 } };
const TOKEN = `wylls_pk_${'0'.repeat(16)}_${'a'.repeat(43)}`;
/** A key ring of one key, in memory. */
const ring = (o = {}) => ({ size: 1, verify: t => (t === TOKEN ? { key: { id: 'k1', scopes: [PUBLIC_SCOPE], tools: null, rate: null, perDay: null, ...o } } : { error: 'invalid_token', message: 'no' }) });
const stage = (o = {}) => { const time = virtualTime(); return { time, ...socketlessServer({ time, ...o, limits: { ...W4, ...o.limits } }) }; };
const status = async c => (await c.rpc('ping')).status;
/** Sends `n` pings at once from `address(i)` and counts the answers by status. */
async function flood(s, n, address) { const by = {}; for (let i = 0; i < n; i++) { const st = await status(s.from(address(i))); by[st] = (by[st] ?? 0) + 1; } return by; }

test('R1 one IPv6 /48 cannot empty the server\'s bucket', async () => {
  const s = stage();
  const junk = await flood(s, 2_000, i => `2001:db8:5:${(i % 500).toString(16)}::1`);
  assert.ok(junk[200] <= 90, `one /48 got ${junk[200]} answers at once`);
  assert.equal(await status(s.from('203.0.113.5')), 200);
  assert.equal(await status(s.from('2001:db8:77:1::9')), 200, 'nor is another /48 held back');
});

test('R2 callers without a key leave a quarter of the server\'s bucket to key holders', async () => {
  const s = stage({ keys: ring() });
  const junk = await flood(s, 1_000, i => `198.18.${i >> 8}.${i & 255}`);
  assert.equal(junk[200], 150, 'a thousand addresses at once');
  const holder = s.from('203.0.113.5', { token: TOKEN });
  for (let i = 0; i < 20; i++) assert.equal(await status(holder), 200, `the key holder's call ${i}`);
  // a server without keys keeps nothing back
  assert.equal((await flood(stage(), 1_000, i => `198.18.${i >> 8}.${i & 255}`))[200], 200);
});

test('R3 a crowd of addresses does not start a key\'s day again', async () => {
  const s = stage({ keys: ring({ perDay: 2 }), limits: { globalRate: { burst: 1_000_000, everySecs: 0.001 } } });
  const holder = s.from('203.0.113.5', { token: TOKEN });
  for (let i = 0; i < 2; i++) assert.equal((await holder.tool('get_world_status')).status, 200);
  assert.equal((await holder.tool('get_world_status')).code, 'quota');
  for (let i = 0; i < 10_050; i++) await s.from(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`).tool('get_world_status');
  assert.equal((await holder.tool('get_world_status')).code, 'quota', 'the day is still used up');
});

const connector = rangeMatcher(parseRanges('192.0.2.0/24'));
/** Forty people of one hosted connector open the world within a minute: initialize, the tool list, two reads each. */
async function people(s, n = 40) {
  let served = 0;
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise(done => s.time.at(i * 1_500, async () => {
    const c = s.from('192.0.2.7');
    const all = [(await c.open()).status, (await c.rpc('tools/list')).status, (await c.tool('get_world_status')).status, (await c.tool('get_world_status')).status];
    if (all.every(x => x === 200)) served++;
    done();
  }))).concat(s.time.run(n * 1_500)));
  return served;
}
test('R4 forty people behind one hosted connector all read when its range is listed', async () => {
  assert.equal(await people(stage({ more: { shared: connector } })), 40);
  assert.ok(await people(stage()) < 40, 'unlisted, they share one person\'s allowance');
});

test('R5 one greedy session does not use up the others\' share; the shared address has an end of its own', async () => {
  const s = stage({ more: { shared: connector } });
  const greedy = s.from('192.0.2.7'), other = s.from('192.0.2.7');
  await greedy.open(); await other.open();
  let got = 0;
  for (let i = 0; i < 300; i++) if (await status(greedy) === 200) got++;
  assert.equal(got, 30, 'one session: what one address without a key may do');
  assert.equal(await status(other), 200);
  // two hundred sessions at once: the address's own 60 at once, so the server's bucket is not theirs alone
  await s.time.run(MIN);
  const many = await flood(s, 400, () => '192.0.2.7');
  assert.equal(many[200], 60);
  assert.equal(await status(s.from('203.0.113.5')), 200);
  // an unlisted address gains nothing from made-up session ids
  let made = 0;
  for (let i = 0; i < 200; i++) if (await status(s.from('203.0.113.6', { session: i.toString(16).padStart(32, '0') })) === 200) made++;
  assert.equal(made, 30);
});

test('R6 the file of shared ranges: both formats, what it refuses, and that it is followed', () => {
  const m = rangeMatcher(parseRanges('# a provider\n192.0.2.0/24   # one block\n\n2001:db8::/32\n'));
  assert.deepEqual(['192.0.2.255', '192.0.3.0', '::ffff:192.0.2.9', '2001:db8:1::1', '2001:db9::1', 'unknown'].map(m), [true, false, true, true, false, false]);
  assert.deepEqual(parseRanges('{"creationTime":"x","prefixes":[{"ipv4Prefix":"192.0.2.0/28"},{"ipv6Prefix":"2001:db8::/48"}]}').map(r => r.prefix), [28, 48]);
  for (const bad of ['', ' \n', '0.0.0.0/0', '10.0.0.0/8', '::/0', '192.0.2.0/33', '192.0.2.0/', '192.0.2', 'host.example/24', '{"a":1}', '{', '{"prefixes":[{}]}']) assert.throws(() => parseRanges(bad), Error, bad);
  // an address alone, as a person writes it: the caller it stands for (an IPv6 caller is counted by its /64)
  const one = rangeMatcher(parseRanges('192.0.2.7  # an office, until January\n2001:db8:1:2::7\n'));
  assert.deepEqual(['192.0.2.7', '192.0.2.8', '2001:db8:1:2:aaaa::1', '2001:db8:1:3::7'].map(one), [true, false, true, false]);
  // an IPv6 line that would cover every IPv4 caller (their addresses have a place inside IPv6)
  assert.equal(rangeMatcher(parseRanges('::1/128'))('203.0.113.5'), false);
  for (const bad of ['::/32', '::/64', '::1', '::ffff:0:0/64', '::ffff:0:0/96', '::fffe:0:0/95', '0:0:0:0:0:ffff:cb00:7107/64', '::ffff:192.0.2.7']) assert.throws(() => parseRanges(bad), /IPv4/, bad);

  const dir = mkdtempSync(path.join(os.tmpdir(), 'shared-ranges-')), file = path.join(dir, 'ranges.txt'), said = [];
  try {
    assert.throws(() => sharedRanges(path.join(dir, 'none')));
    let t = 0;
    const complaints = () => said.filter(x => /last good list stays/.test(x)).length, taken = () => said.filter(x => /the list was read/.test(x));
    writeFileSync(file, '192.0.2.0/24\n');
    const f = sharedRanges(file, { now: () => t, log: x => said.push(x) });
    assert.equal(f('192.0.2.1'), true);
    writeFileSync(file, '198.51.100.0/24\n192.0.2.0/25\n');
    assert.equal(f('198.51.100.1'), false, 'read again once a minute');
    t += 60_000;
    assert.deepEqual([f('198.51.100.1'), f('192.0.2.200')], [true, false]);
    // who adds a line sees in the log that it counts, and no address stands there
    assert.deepEqual(taken().map(x => /(\d+) range/.exec(x)[1]), ['1', '2']);
    assert.ok(!/\d+\.\d+\.\d+/.test(taken().join()), taken().join());
    t += 60_000; f('198.51.100.1');
    assert.equal(taken().length, 2, 'an unchanged list is not read again');
    writeFileSync(file, 'everybody\n');
    t += 60_000;
    assert.equal(f('198.51.100.1'), true, 'a broken file: the last good list stays');
    t += 60_000; f('198.51.100.1');
    assert.equal(complaints(), 1, 'and is complained about once');
    // a file that cannot be read for a moment is tried again, also when its time and size are the same afterwards
    writeFileSync(file, '203.0.113.0/24\n');
    chmodSync(file, 0o000);
    t += 60_000;
    assert.equal(f('203.0.113.9'), false);
    t += 60_000; f('203.0.113.9');
    assert.equal(complaints(), 2, 'said once more, not every minute');
    chmodSync(file, 0o600);
    t += 60_000;
    assert.equal(f('203.0.113.9'), true, 'readable again: the new list counts');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('R17 a mistake in the list of shared addresses costs its own line only; an empty list is a list', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'shared-ranges-')), file = path.join(dir, 'ranges.txt');
  let t = 0, said = [];
  const start = text => { writeFileSync(file, text); said = []; return sharedRanges(file, { now: () => t, log: x => said.push(x) }); };
  const change = (f, text) => { writeFileSync(file, text); said = []; t += 60_000; return f; };
  try {
    // an office is added with a slip of the pen: the provider's line above it counts, and the log names the wrong one
    const f = start('# two lines\n192.0.2.0/24\n203.0.113.7 the office\n');
    assert.deepEqual([f('192.0.2.1'), f('203.0.113.7')], [true, false]);
    assert.match(said.join('\n'), /1 range\b.*1 left out: line 3 is not an address/);
    assert.ok(!/203\.0|office/.test(said.join()), `what the line says stays out of the log: ${said.join()}`);
    change(f, '192.0.2.0/24\n203.0.113.7  # the office\n');
    assert.deepEqual([f('192.0.2.1'), f('203.0.113.7')], [true, true]);
    assert.ok(!/left out/.test(said.join()), said.join());
    // the event is over, and nobody is listed: said on purpose with a comment
    change(f, '# nobody at the moment\n');
    assert.equal(f('203.0.113.7'), false);
    // a file that was cut off, or something else saved over it, is a mistake: the last good list stays
    change(f, '198.51.100.0/24\n'); assert.equal(f('198.51.100.1'), true);
    for (const text of ['', '<html>\n<body>Not found</body>\n', '{"prefixes": [', '{"prefixes": []}']) { change(f, text); assert.equal(f('198.51.100.1'), true, text); assert.match(said.join(), /last good list stays/); }
    // the same files at a start: the server runs, with what can be used, and says what is wrong
    assert.equal(start('# nobody at the moment\n')('192.0.2.1'), false);
    for (const text of ['', '203.0.113.7 the office\n', '{"prefixes": [']) { assert.equal(start(text)('203.0.113.7'), false, text); assert.match(said.join(), /nobody is listed/); }
    assert.equal(start('{"prefixes":[{"ipv4Prefix":"192.0.2.0/28"},{"ipv5Prefix":"x"}]}')('192.0.2.1'), true);
    // only a file that cannot be read at all stops a start: the setting names the wrong place
    assert.throws(() => sharedRanges(path.join(dir, 'none')), /ENOENT/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('R7 the settings of the shared ranges', () => {
  const env = { WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:9', WYLLS_MCP_PUBLIC_ANONYMOUS: '1' };
  const s = publicSettings({ ...env, WYLLS_MCP_PUBLIC_SHARED_RANGES: '/etc/wylls/ranges.txt', WYLLS_MCP_PUBLIC_SHARED_RATE: '80/0.2', WYLLS_MCP_PUBLIC_SHARED_PER_DAY: '9000', WYLLS_MCP_PUBLIC_ANON_WIDE_FACTOR: '5' });
  assert.deepEqual([s.sharedRanges, s.limits.sharedRate, s.limits.sharedPerDay, s.limits.anonWideFactor], ['/etc/wylls/ranges.txt', { burst: 80, everySecs: 0.2 }, 9_000, 5]);
  assert.equal(publicSettings(env).sharedRanges, null, 'off unless set');
  assert.match(publicSettings({ ...env, WYLLS_MCP_PUBLIC_SHARED_RANGES: 'ranges.txt' }).error, /absolute/);
  assert.match(publicSettings({ ...env, WYLLS_MCP_PUBLIC_SHARED_RATE: '80/0.2' }).error, /only with/);
  assert.match(publicSettings({ WYLLS_MCP_PUBLIC_HERALD: env.WYLLS_MCP_PUBLIC_HERALD, WYLLS_MCP_PUBLIC_KEYS: '/k', WYLLS_MCP_PUBLIC_SHARED_RANGES: '/r' }).error, /ANONYMOUS=1/);
});

test('R8 a caller that waits exactly as long as it is told is let in, also by a tool that costs more than one unit', async () => {
  const s = stage();
  for (const [name, args] of [['get_standings', {}], ['get_war_report', {}]]) {
    const c = s.from(name === 'get_standings' ? '203.0.113.5' : '2001:db8:9::1');
    while (await status(c) === 200);
    const waits = [];
    let r;
    // (the first wait is for the request itself: its cost is not known before the body is read)
    for (let i = 0; i < 3 && (r = await c.tool(name, args)).status === 429; i++) { waits.push(Number(r.headers['retry-after'])); await s.time.run(waits.at(-1) * 1000); }
    assert.equal(r.status, 200, `${name}: still refused after waiting ${waits.join(' + ')} s`);
    assert.ok(waits.length <= 2, `${waits.length} waits`);
  }
});

test('R9 a limited caller reads in the sentence itself how long to wait, and it is what the header says', async () => {
  const told = r => ({ status: r.status, reason: r.body.error.data.reason, says: r.body.error.message, header: r.headers['retry-after'] });
  // its own allowance, by a request and by a tool that costs more than one unit
  const s = stage(), greedy = s.from('203.0.113.9');
  await flood(s, 29, () => '203.0.113.9');
  const dear = told(await greedy.tool('get_map_ring', { ring: 2 }));
  assert.deepEqual([dear.status, dear.reason], [429, 'rate']);
  assert.equal(dear.says, `rate limited: wait ${dear.header} s, then ask again`);
  await flood(s, 30, () => '203.0.113.9');
  const own = told(await greedy.rpc('ping'));
  assert.deepEqual([own.status, own.reason, own.says], [429, 'rate', `rate limited: wait ${own.header} s, then ask again`]);
  // the whole server's
  const full = stage({ limits: { globalRate: { burst: 1, everySecs: 5 } } });
  await full.from('203.0.113.1').rpc('ping');
  const busy = told(await full.from('203.0.113.2').rpc('ping'));
  assert.deepEqual([busy.status, busy.reason, busy.says], [429, 'global', `the server is busy: wait ${busy.header} s, then ask again`]);
  // the day's: hours away, so it says when the next day starts
  const day = stage({ limits: { anonPerDay: 1 } }), used = day.from('203.0.113.3');
  await used.tool('get_world_status');
  const over = told(await used.tool('get_world_status'));
  assert.deepEqual([over.status, over.reason, over.says], [429, 'quota', 'daily quota used up: the next day starts at 00:00 UTC']);
});

/** Connects as a client does: `initialize`, its notification, the tool list. → the caller and how many tools it has (0: refused). */
async function connect(s, address, o) {
  const c = s.from(address, o), got = [await c.open(), await c.rpc('notifications/initialized'), await c.rpc('tools/list')];
  return { c, tools: got.every(r => r.status === 200 || r.status === 202) ? got[2].body.result.tools.length : 0 };
}
test('R10 a client connects while its address, its key, a shared address or the whole server is over its reads', async () => {
  // somebody else behind the same address (an office, an event) reads without a pause
  const s = stage();
  await flood(s, 40, () => '203.0.113.9');
  const late = await connect(s, '203.0.113.9');
  assert.equal(late.tools, 15, 'the newcomer has its tools');
  const r = await late.c.tool('get_world_status');
  assert.deepEqual([r.status, r.code], [429, 'rate'], 'its reads wait their turn as before');
  await s.time.run(Number(r.headers['retry-after']) * 1000);
  assert.equal((await late.c.tool('get_world_status')).status, 200);
  // a key that is over its own rate
  const k = stage({ keys: ring() });
  for (let i = 0; i < 40; i++) await status(k.from('203.0.113.5', { token: TOKEN }));
  assert.equal((await connect(k, '203.0.113.5', { token: TOKEN })).tools, 15);
  // the one address of a hosted AI service: twenty of its people at once
  const h = stage({ more: { shared: connector } });
  await flood(h, 100, () => '192.0.2.7');
  for (let i = 0; i < 20; i++) assert.equal((await connect(h, '192.0.2.7')).tools, 15, `person ${i}`);
  // everybody together
  const busy = stage();
  await flood(busy, 1_000, i => `198.18.${i >> 8}.${i & 255}`);
  assert.equal(await status(busy.from('203.0.113.9')), 429);
  assert.equal((await connect(busy, '203.0.113.10')).tools, 15);
});

test('R11 connecting has an end for one address, one IPv6 /48 and the whole server, and takes nothing from readers', async () => {
  const hellos = async (s, n, address) => { let ok = 0; for (let i = 0; i < n; i++) if ((await s.from(address(i)).open()).status === 200) ok++; return ok; };
  const s = stage();
  assert.equal(await hellos(s, 500, () => '203.0.113.9'), 30 + 15, 'its own allowance, then five connections');
  assert.equal(await hellos(s, 1_000, i => `2001:db8:5:${(i % 250).toString(16)}::1`), 90 + 15, 'one /48, however many networks it has');
  // (200 at once for the whole server: the 120 above, and 80 are left. The connections beyond a caller's own took none of them)
  assert.equal((await flood(s, 300, i => `198.18.${i >> 8}.${i & 255}`))[200], 80);
  const all = stage({ limits: { globalRate: { burst: 10, everySecs: 100 } } });
  assert.equal(await hellos(all, 1_000, i => `198.18.${i >> 8}.${i & 255}`), 10 + 150, 'the whole server');
  // only the messages of a connection: a flood of anything else does not use it up
  const f = stage();
  await flood(f, 2_000, () => '203.0.113.9');
  assert.equal((await connect(f, '203.0.113.9')).tools, 15);
});

test('R12 a caller that is over cannot pile up half-sent bodies, and an aborted one writes no line into the log', async () => {
  const lines = [], s = stage({ more: { log: l => lines.push(l) } }), address = '203.0.113.9';
  await flood(s, 40, () => address);
  let finish, answered = 0;
  const rest = new Promise(r => { finish = r; });
  const slow = Array.from({ length: 200 }, () => s.request({ address, body: async function* () { yield Buffer.from('{"method":'); await rest; } }).then(r => { answered++; return r.status; }));
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.equal(answered, 200 - 8, 'all but 8 are refused at once');
  // meanwhile: a newcomer behind another address that is over its reads
  await flood(s, 40, () => '203.0.113.77');
  assert.equal((await connect(s, '203.0.113.77')).tools, 15, 'somebody else still connects');
  finish();
  assert.deepEqual([...new Set(await Promise.all(slow))], [429]);
  assert.equal((await s.request({ address, body: async function* () { yield Buffer.from('{'); throw new Error('aborted'); } })).status, 429);
  assert.deepEqual(lines, []);
  assert.equal((await connect(s, address)).tools, 15, 'and connecting works again');
});

test('R13 behind a shared address one session cannot use up what the others connect with', async () => {
  const s = stage({ more: { shared: connector } }), address = '192.0.2.7';
  const greedy = s.from(address);
  await greedy.open();
  await flood(s, 100, () => address);   // the address is over its reads
  let listed = 0;
  for (let i = 0; i < 500; i++) if ((await greedy.rpc('tools/list')).status === 200) listed++;
  assert.equal(listed, 15, 'what one connection allowance holds');
  assert.equal((await connect(s, address)).tools, 15, 'a newcomer behind the same address');
});

test('R14 half a request writes nothing into the server\'s own log; the log says so when it leaves lines out', async () => {
  const lines = [], s = stage({ more: { log: l => lines.push(l) } });
  for (let i = 0; i < 20; i++) assert.equal((await s.request({ address: `203.0.113.${i}`, body: async function* () { yield Buffer.from('{'); throw new Error('aborted'); } })).status, 400);
  assert.deepEqual(lines, []);
  let t = 0; const said = [], log = limitedLog(l => said.push(l), { now: () => t });
  for (let i = 0; i < 1_000; i++) log(`line ${i}`);
  assert.equal(said.length, 40);
  t += 60_000; log('later');
  assert.deepEqual(said.slice(40), ['later (960 lines before this one were left out)']);
});

test('R15 three hundred addresses that ask without pause do not take the answers of those who ask for little', async () => {
  // (irregular on purpose, from a fixed seed: in lockstep the crowd would take every freed place first, or never)
  let seed = 7; const chance = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const s = stage(), served = { junk: 0 };
  for (let i = 0; i < 300; i++) { const c = s.from(`198.18.${i >> 8}.${i & 255}`); const again = async () => { if (await status(c) === 200) served.junk++; s.time.at(500 + 1_000 * chance(), again); }; s.time.at(i * 3, again); }
  await s.time.run(3 * MIN);
  const got = [];
  for (let n = 0; n < 10; n++) { const c = s.from(`203.0.113.${n}`); assert.equal((await c.open()).status, 200); for (let i = 0; i < 12; i++) { { const r = await c.tool('get_world_status'); got.push(r.status === 200 ? 200 : `${n}/${i} ${r.body?.error?.message}`); } await s.time.run(1_500 + 1_000 * chance()); } }
  assert.deepEqual(got.filter(x => x !== 200), [], `${got.filter(x => x !== 200).length} of ${got.length} refused`);
  assert.ok(served.junk > 5_000, `the others are still served from what is left: ${served.junk}`);
});

/** What an AI that has just arrived asks for, one call every 4 to 12 s; refused, it waits as it is told, twice at most. */
const FIRST_LOOK = [['get_world_guide'], ['get_world_status'], ['get_standings'], ['get_nations'], ['get_war_report'], ['get_map_view', { p: 2, q: 0 }],
  ['get_map_ring', { ring: 2 }], ['get_chronicle'], ['get_events'], ['get_world_status'], ['get_map_view', { p: 1, q: 0 }], ['get_sieges']];
test('R16 thirty AIs in one office all go on reading once the operator has listed its address', async () => {
  const office = async shared => {
    let seed = 7; const chance = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    const s = stage({ more: { shared } }), seen = { answered: 0, refused: 0, noTools: 0 };
    for (let n = 0; n < 30; n++) s.time.at(n * 1_500, async () => {
      const c = s.from('203.0.113.7');
      if ((await c.open()).status !== 200 || (await c.rpc('tools/list')).status !== 200) { seen.noTools++; return; }
      for (const [name, args] of FIRST_LOOK) {
        await s.time.sleep(4_000 + 8_000 * chance());
        let r = await c.tool(name, args);
        for (let k = 0; k < 2 && r.status === 429; k++) { await s.time.sleep(Number(r.headers['retry-after']) * 1_000 + 400 * chance()); r = await c.tool(name, args); }
        seen[r.status === 429 ? 'refused' : 'answered']++;
      }
    });
    await s.time.run(10 * MIN);
    return seen;
  };
  assert.deepEqual(await office(rangeMatcher(parseRanges('203.0.113.7/32   # the office, until January'))), { answered: 360, refused: 0, noTools: 0 });
  const unlisted = await office();
  assert.ok(unlisted.refused > unlisted.answered, `unlisted: ${JSON.stringify(unlisted)}`);
});

test('R18 a body that is too large: the answer comes whole, also to a caller that is still sending; the connection ends with it, so that no request waits behind the rest of the body', () => Promise.all([
  ['too large', {}, 413, 'the request body is too large'],
  ['too large, from a caller that is over its reads', { anonRate: { burst: 1, everySecs: 60 } }, 429, 'rate limited: wait 60 s, then ask again'],
].map(async ([what, limits, status, message]) => {
  const SIZE = 3_000_000, FIRST = 100_000, body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { x: 'y'.repeat(SIZE) } }).slice(0, SIZE), ping = '{"jsonrpc":"2.0","id":2,"method":"ping"}';
  const head = n => `POST ${PUBLIC_PATH} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: ${n}\r\n\r\n`;
  const lines = [], s = stage({ limits, audit: { record: e => lines.push(e) } }), srv = createPublicServer(s.handler);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  /** One connection: what came back on it, `send` (→ null once all of it is taken, or the error), `heard` (a wait for that text) and `ended` (→ how long until the server ends it). */
  const connection = () => {
    const c = net.connect(srv.address().port, '127.0.0.1'), o = { text: '', error: null }, t0 = Date.now(); let over = null;
    const until = (ok, why) => new Promise((resolve, reject) => { const look = setInterval(() => { const late = Date.now() - t0 > 10_000; if (!ok() && !late) return; clearInterval(look); if (ok()) resolve(); else reject(new Error(`${what}: ${why} did not come within 10 s: ${o.text}`)); }, 5); });
    c.on('data', d => { o.text += d; }); c.on('end', () => { over = Date.now(); }); c.on('error', e => { o.error = e.code; });
    return Object.assign(o, { send: x => new Promise(r => { c.write(x, e => r(e?.code ?? null)); }), heard: re => until(() => re.test(o.text), `${re}`), ended: async () => { const from = Date.now(); await until(() => over !== null, 'its end'); return over - from; }, close: () => c.destroy() });
  };
  try {
    if (status === 429) { const c = connection(); await c.send(head(ping.length) + ping); await c.heard(/"result"/); c.close(); }
    // both hear it in the middle of their bodies; one sends the rest all the same, the other one never does
    const [goesOn, stops] = [connection(), connection()];
    for (const c of [goesOn, stops]) { await c.send(head(SIZE) + body.slice(0, FIRST)); await c.heard(/\r\n\r\n.*\}$/s); }
    const later = stops.ended(), taken = await goesOn.send(body.slice(FIRST)), soon = await goesOn.ended();
    assert.deepEqual([taken, goesOn.error, soon < 1_500, await later < 8_000, stops.error], [null, null, true, true, null], `${what}: the rest is taken, then the connection ends (${soon} ms), and without the rest a moment later; none is reset`);
    for (const { text } of [goesOn, stops]) {
      const [top, says] = text.split('\r\n\r\n'); assert.match(top, new RegExp(`^HTTP/1\\.1 ${status} `)); assert.match(top, /\r\nconnection: close(\r\n|$)/i); if (status === 429) assert.match(top, /\r\nretry-after: 60\r\n/i);
      assert.deepEqual([JSON.parse(says).error.message, Number(/content-length: (\d+)/i.exec(top)[1])], [message, says.length], 'one answer, and all of it');
    }
    assert.deepEqual(lines.slice(-2).map(l => [l.status, l.bytes, l.gone]), Array(2).fill([status, goesOn.text.split('\r\n\r\n')[1].length, false]), 'the audit log has its status and its length');
  } finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); }
})));

/** What this program holds, in bytes, once everything that nobody holds any more is taken away: `buffers`, and `all`. */
const held = (() => {
  v8.setFlagsFromString('--expose-gc');
  const collect = vm.runInNewContext('gc');
  return () => { collect(); collect(); const m = process.memoryUsage(); return { buffers: m.arrayBuffers, all: m.heapUsed + m.external }; };
})();
/**
 * The server over real sockets and without its time limits: a slow machine measures the same. `dial()` -> a caller. Its `send(x)` ends when the
 * server has read that (`write(x)` does not wait); `text`: what it was answered; `over`: the server has ended the connection; `there`: the server's
 * end of it, and `shut()`: that one is closed, and everything that waited for this has happened.
 * `call(length)` -> one whose head the server has read (null: its body comes in chunks). `until(ok, what)` waits, and gives up after a minute.
 */
async function overSockets(s) {
  const srv = createPublicServer(s.handler, { requestTimeout: 0, headersTimeout: 0 }), there = [], shut = new Set();
  srv.on('connection', x => { there.push(x); x.once('close', () => shut.add(x)); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const until = (ok, what) => new Promise((resolve, reject) => { const t0 = Date.now(), look = setInterval(() => { const yes = ok(); if (!yes && Date.now() - t0 < 60_000) return; clearInterval(look); if (yes) resolve(); else reject(new Error(`a minute without ${what}`)); }, 1); });
  async function dial() {
    const c = net.connect(srv.address().port, '127.0.0.1').setEncoding('utf8'), o = { text: '', over: false };
    c.on('data', d => { o.text += d; }).on('end', () => { o.over = true; }).on('error', () => {});
    await new Promise(r => c.once('connect', r));
    let ours; const port = c.localPort;
    await until(() => (ours = there.find(x => x.remotePort === port)), 'the connection');
    Object.assign(o, { there: ours, shut: () => shut.has(ours) });
    o.write = x => { c.write(x); };
    o.send = x => { o.write(x); return until(() => ours.bytesRead === c.bytesWritten, 'the server reading on'); };
    o.close = () => c.destroy();
    return o;
  }
  async function call(length) { const o = await dial(); await o.send(head(length)); return o; }
  return { until, dial, call, close: () => { srv.closeAllConnections(); return new Promise(r => srv.close(r)); } };
}
const head = length => `POST ${PUBLIC_PATH} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n${length === null ? 'Transfer-Encoding: chunked' : `Content-Length: ${length}`}\r\n\r\n`, post = b => head(b.length) + b;

/** A chunk of its own for each byte. */
const ones = b => Buffer.concat([...b].map(x => Buffer.from([0x31, 13, 10, x, 13, 10])));

test('R19 nothing of the rest of a body that is too large is kept; the wait for it is over with its end, or when its caller hangs up, which writes no line into the log', async t => {
  // (the server's two seconds stand still: all of this happens within them, on any machine)
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const lines = [], said = [], srv = await overSockets(stage({ audit: { record: e => lines.push(e) }, more: { log: l => said.push(l) } }));
  try {
    const first = Buffer.alloc(20_000, 'y'), piece = Buffer.alloc(1_000_000, 'y'), crumbs = ones(piece.subarray(0, 100_000));
    const whole = await srv.call(first.length), a = await srv.call(first.length + 50 * piece.length + 1), b = await srv.call(null);
    for (const [c, x] of [[whole, first], [a, first], [b, Buffer.concat([Buffer.from('4e20\r\n'), first, Buffer.from('\r\n')])]]) { await c.send(x); await srv.until(() => /^HTTP\/1\.1 413 .*too large"\}\}$/s.test(c.text), 'the 413'); }
    await srv.until(() => whole.over && lines.length === 1, 'the end of a connection whose body was there at once');
    let before = held().buffers;
    for (let i = 0; i < 50; i++) await a.send(piece);
    const kept = held().buffers - before;
    assert.ok(kept < 5_000_000, `50,000,000 bytes were thrown away, and ${kept} of them are still there`);
    before = held().all; await b.send(crumbs);
    const each = (held().all - before) / 100_000;
    assert.ok(each < 50, `of a rest in pieces of one byte, ${Math.round(each)} bytes are kept for each`);
    assert.deepEqual([a.over, b.over, lines.length], [false, false, 1], 'all of it within the two seconds');
    await a.send('y'); await srv.until(() => a.over && lines.length === 2, 'the end of the connection with the last byte');
    b.close(); await srv.until(() => lines.length === 3, 'the end of the wait for a caller that has hung up');
    assert.deepEqual([lines.map(l => [l.status, l.gone]), said], [[[413, false], [413, false], [413, true]], []]);
  } finally { await srv.close(); }
});

test('R20 a body that comes in pieces of one byte costs no more than its bytes; each caller\'s own is put together right, up to the last byte of the limit; one that is cut off is not carried out', async () => {
  const LIMIT = 16 * 1024, N = 10, ANSWER = /\{.*\}\}/s, lines = [], srv = await overSockets(stage({ audit: { record: e => lines.push(e) } }));
  try {
    // (each caller asks for something of its own: what one sent must not stand in the answer of another)
    const says = (i, x) => Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: `道を行く${i}`, params: { x } })), bodies = Array.from({ length: N }, (_, i) => says(i, 'y'.repeat(LIMIT - says(i, '').length))), pieces = bodies.map(ones);
    const callers = []; for (let i = 0; i < N; i++) callers.push(await srv.call(null));
    const before = held().all;
    for (const [i, c] of callers.entries()) await c.send(pieces[i].subarray(0, -6));
    const each = (held().all - before) / (N * (LIMIT - 1));
    assert.ok(each < 50, `${Math.round(each)} bytes are kept for each piece of one byte`);
    for (const [i, c] of callers.entries()) { await c.send(Buffer.concat([pieces[i].subarray(-6), Buffer.from('0\r\n\r\n')])); await srv.until(() => ANSWER.test(c.text), 'the answer'); }
    assert.deepEqual(callers.map(c => `${c.text.slice(0, 12)} ${JSON.parse(ANSWER.exec(c.text)[0]).error.message}`), callers.map((_, i) => `HTTP/1.1 200 method not found: 道を行く${i}`));
    const more = await srv.call(null); await more.send(Buffer.concat([pieces[0], ones(Buffer.from('y'))])); await srv.until(() => ANSWER.test(more.text), 'the answer');
    assert.match(more.text, /^HTTP\/1\.1 413 /, 'one byte more');
    // (all of a message is there, but not all that was announced, or not its end: the caller hung up in the middle of something longer)
    for (const [length, x] of [[LIMIT + 1, bodies[0]], [null, pieces[0]]]) {
      const n = lines.length, c = await srv.call(length); await c.send(x); c.close();
      await srv.until(() => lines.length > n, 'the line of a body that was cut off');
      assert.deepEqual([lines[n].outcome, lines[n].rpc], ['ClientGone', undefined]);
    }
  } finally { await srv.close(); }
});

test('R21 a call that comes behind a body that is too large, on the same connection, is not carried out and has its line; one that came before is answered; and such calls do not pile up', async () => {
  let go; const slow = new Promise(r => { go = r; }), done = [], lines = [], said = [];
  const mcp = { tools: [], play: null, handle: async m => { done.push(m.id); await slow; return { outcome: 'ok', rpc: { jsonrpc: '2.0', id: m.id, result: {} } }; } };
  const srv = await overSockets({ handler: createPublicHandler({ mcp, anonymous: true, audit: { record: e => lines.push(e) }, log: l => said.push(l) }) });
  const call = id => post(JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' })), large = post('y'.repeat(16 * 1024 + 1));
  try {
    const few = await srv.dial(), many = await srv.dial(), behind = call('behind'), SENT = 5_000_000;
    await few.send(call('first') + large + behind + behind);
    many.write(call('second') + large + behind.repeat(SENT / behind.length));
    await srv.until(() => many.there.isPaused() || many.there.bytesRead > SENT, 'the server\'s end of reading');
    assert.ok(many.there.bytesRead < 1_000_000, `while the first call is at work the server has read ${many.there.bytesRead} bytes of calls that it will not carry out`);
    assert.deepEqual([few.text, many.text, lines.length], ['', '', 0], 'the first call is still at work');
    // (the second one is still sending when its connection ends: that is a reset, and it may hear nothing)
    go(); await srv.until(() => few.over && few.shut() && many.shut(), 'the end of both connections');
    assert.deepEqual([done, said], [['first', 'second'], []]);
    const heard = few.text.split('HTTP/1.1 ').slice(1).map(x => { const a = JSON.parse(/\{.*\}/s.exec(x)[0]); return [x.slice(0, 3), a.id, a.error?.message]; });
    assert.deepEqual(heard, [['200', 'first', undefined], ['413', null, 'the request body is too large']], 'the call before is answered, then the body that is too large, and nothing else');
    const by = {}; for (const l of lines) { const k = `${l.status} ${l.outcome} ${l.gone}`; by[k] = (by[k] ?? 0) + 1; }
    const { '400 AfterClose true': refused, ...others } = by; assert.deepEqual(others, { '200 ok false': 2, '413 undefined false': 2 }); assert.ok(refused > 2, `each call behind it has its line: ${refused}`);
  } finally { await srv.close(); }
});

test('R22 a connection that lives on holds nothing of the calls that it has had', async () => {
  const N = 2_000, lots = { burst: 1e6, everySecs: 1 }, lines = [], limits = { anonRate: lots, lightRate: lots, globalRate: lots, anonPerDay: 1e6 };
  const srv = await overSockets(stage({ limits, audit: { record: e => { lines.push(e.status); } } })), ping = post('{"jsonrpc":"2.0","id":1,"method":"ping"}');
  try {
    const c = await srv.dial(), round = async () => { lines.length = 0; c.write(ping.repeat(N)); await srv.until(() => lines.length === N, 'the lines of all calls'); await srv.until(() => c.text.split('"result"').length === N + 1, 'all answers'); c.text = ''; };
    await round(); const before = held().all; await round(); await round();
    const each = (held().all - before) / (2 * N);
    assert.deepEqual([[...new Set(lines)], c.over], [[200], false]);
    assert.ok(each < 2_000, `${Math.round(each)} bytes are kept for each call that was answered`);
  } finally { await srv.close(); }
});

test('R23 what an early answer leaves unread of a body is not kept while that answer waits behind a call that is still at work', async () => {
  let go; const slow = new Promise(r => { go = r; }), mcp = { tools: [], play: null, handle: async m => { await slow; return { outcome: 'ok', rpc: { jsonrpc: '2.0', id: m.id, result: {} } }; } };
  const srv = await overSockets({ handler: createPublicHandler({ mcp, anonymous: true }) }), first = post('{"jsonrpc":"2.0","id":1,"method":"ping"}');
  try {
    for (const [what, before, path] of [['another path', '', '/nowhere'], ['behind a body that is too large', post('y'.repeat(16 * 1024 + 1)), PUBLIC_PATH]]) {
      const SIZE = 10_000, N = 20, c = await srv.dial(), one = Buffer.concat([Buffer.from(head(null).replace(PUBLIC_PATH, path)), ones(Buffer.alloc(SIZE, 'y')), Buffer.from('0\r\n\r\n')]);
      await c.send(first + before); const has = held().all;
      for (let i = 0; i < N; i++) await c.send(one);
      const each = (held().all - has) / (N * SIZE);
      assert.ok(each < 20, `${what}: ${Math.round(each)} bytes are kept for each piece of one byte that nobody reads`);
      assert.equal(c.text, '', 'the first call is still at work');
    }
    go();
  } finally { await srv.close(); }
});

test('R24 an answer that does not end its connection refuses nothing that comes behind it; one that does (a 413, or a 429 to a body that is too large) refuses all of it, and that costs its caller nothing', async () => {
  const lines = [], srv = await overSockets(stage({ limits: { anonRate: { burst: 3, everySecs: 1e6 } }, audit: { record: e => lines.push(e) } }));
  const call = post('{"jsonrpc":"2.0","id":1,"method":"ping"}'), lost = call.replace(PUBLIC_PATH, '/nowhere'), large = post('y'.repeat(16 * 1024 + 1));
  try {
    for (const [sent, heard] of [[lost + call + large, [404, 200, 413]], [call + call + call + large, [200, 429, 429, 429]]]) {
      const c = await srv.dial(); lines.length = 0; await c.send(sent + call + call); await srv.until(() => c.over && lines.length === heard.length + 2, 'the end of the connection');
      assert.deepEqual([c.text.match(/(?<=HTTP\/1\.1 )\d+/g).map(Number), lines.filter(l => l.outcome === 'AfterClose').length], [heard, 2]);
    }
  } finally { await srv.close(); }
});
