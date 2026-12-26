// v1-load-test: the load harness's pure parts (scripts/load/lib.mjs). No sockets, no ports, no key files.
//   node --test scripts/load/test/load-lib.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEVER, Recorder, guardTarget, rampSteps, refusalCode, summarize, wsAccept, wsFrame, wsParse, xffAddress } from '../lib.mjs';

test('guardTarget: loopback and 41826-41829 only; the running services and r0ze\'s world never', () => {
  for (const u of ['http://127.0.0.1:41826/h/season', 'http://localhost:41829/public/mcp', 'ws://127.0.0.1:41827/x', 'http://[::1]:41828/']) assert.ok(guardTarget(u));
  for (const u of ['https://api.devnet.solana.com', 'http://10.0.0.2:41826', 'http://example.com:41826/', 'https://127.0.0.1:41826', 'http://127.0.0.1:41825', 'http://127.0.0.1:41830'])
    assert.throws(() => guardTarget(u), u);
  // World 3 herald / gateway / keeper and the play-local block stay refused even inside a wider range
  for (const p of [41130, 41133, 41140, 41150, 41920, 41961, 41989]) assert.throws(() => guardTarget(`http://127.0.0.1:${p}/`, { ports: [41000, 41999] }), /running service/);
  assert.ok(guardTarget('http://127.0.0.1:41500/', { ports: [41500, 41599] }));
  assert.ok(NEVER.length >= 5);
});

test('summarize: nearest-rank percentiles, empty input', () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.deepEqual(summarize(xs), { n: 100, p50: 50, p95: 95, p99: 99, max: 100, mean: 50.5 });
  assert.deepEqual(summarize([7]), { n: 1, p50: 7, p95: 7, p99: 7, max: 7, mean: 7 });
  assert.deepEqual(summarize([]), { n: 0, p50: null, p95: null, p99: null, max: null, mean: null });
  assert.equal(summarize([3, 1, 2]).p50, 2, 'sorted first');
});

test('Recorder: statuses, codes, Retry-After, error / limited / failed rates', () => {
  const r = new Recorder();
  r.add('/h/season', 1, 200);
  r.add('/h/season', 2, 429, { code: 'TooManyReads', retryAfter: '1' });
  r.add('POST /f/join', 3, 400, { code: 'InvalidTransaction' });
  r.add('POST /f/join', 4, 502, { code: 'RelayUnavailable' });
  r.add('POST /f/join', 5, 0, { code: 'ECONNRESET' });
  const s = r.summary();
  assert.equal(s.all.n, 5);
  assert.equal(s.all.errors, 4);
  assert.equal(s.all.limited, 1);
  assert.equal(s.all.failed, 2);
  assert.equal(s.all.failedRate, 40);
  assert.deepEqual(s.routes['/h/season'].status, { 200: 1, 429: 1 });
  assert.deepEqual(s.routes['/h/season'].retryAfter, { 1: 1 });
  assert.equal(s.routes['/h/season'].errorRate, 50);
  assert.deepEqual(s.routes['POST /f/join'].codes, { InvalidTransaction: 1, RelayUnavailable: 1, ECONNRESET: 1 });
});

test('xffAddress: RFC 2544 benchmark addresses, distinct per client', () => {
  const seen = new Set();
  for (let i = 0; i < 5_000; i++) {
    const a = xffAddress(i);
    assert.match(a, /^198\.(18|19)\.\d{1,3}\.\d{1,3}$/);
    seen.add(a);
  }
  assert.equal(seen.size, 5_000);
  assert.equal(xffAddress(0), '198.18.0.1');
  assert.equal(xffAddress(65_535), '198.19.0.0');
});

test('rampSteps: positive integers up to 2000', () => {
  assert.deepEqual(rampSteps('10,50,200'), [10, 50, 200]);
  assert.deepEqual(rampSteps('1'), [1]);
  for (const bad of ['', '0', '10,x', '2001', '1.5', '-3']) assert.throws(() => rampSteps(bad), bad);
});

test('refusalCode: the gateway, herald and MCP refusal shapes', () => {
  assert.equal(refusalCode('{"error":"too many requests; slow down","code":"RateLimited"}'), 'RateLimited');
  assert.equal(refusalCode('{"error":"TooManyReads"}'), 'TooManyReads');
  assert.equal(refusalCode('{"jsonrpc":"2.0","id":null,"error":{"code":-32000,"message":"rate limited","data":{"reason":"rate"}}}'), '-32000:rate');
  assert.equal(refusalCode('{"jsonrpc":"2.0","id":1,"error":{"code":-32600,"message":"too large"}}'), -32600);
  assert.equal(refusalCode('not json'), null);
});

test('RFC 6455: client frames are masked and parse back; sizes 0 / 125 / 126 / 65,536; the accept key', () => {
  for (const n of [0, 5, 125, 126, 300, 65_535, 65_536]) {
    const p = Buffer.alloc(n, 0x61);
    const f = wsFrame(p, { mask: Buffer.from([1, 2, 3, 4]) });
    assert.equal(f[1] & 0x80, 0x80, 'masked');
    const { frames, rest } = wsParse(Buffer.concat([f, Buffer.from([0x81])]));
    assert.equal(frames.length, 1);
    assert.equal(frames[0].opcode, 1);
    assert.ok(frames[0].payload.equals(p), `payload ${n}`);
    assert.equal(rest.length, 1, 'a partial next frame waits');
  }
  // two unmasked server frames in one chunk (text + ping)
  const server = Buffer.concat([Buffer.from([0x81, 2]), Buffer.from('hi'), Buffer.from([0x89, 0])]);
  const { frames } = wsParse(server);
  assert.deepEqual(frames.map(f => [f.opcode, f.payload.toString()]), [[1, 'hi'], [9, '']]);
  // RFC 6455 §1.3 example
  assert.equal(wsAccept('dGhlIHNhbXBsZSBub25jZQ=='), 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
});
