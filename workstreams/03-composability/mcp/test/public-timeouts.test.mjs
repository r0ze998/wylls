// (v1-herald-harden) The public MCP listener's request timeouts (src/public-timeouts.mjs), over real loopback TCP on
// 127.0.0.1, on a port the OS assigns (listen(0); was fixed 41826 in the v1 range 41826–41829), with shorter values so the test is quick:
//   T1 the documented defaults (header 10 s, request 15 s, checked every 1 s) and bin/wylls-mcp-public.mjs uses them
//   T2 a half-sent head is answered 408 and closed after headersTimeout; a whole request is answered
//   T3 a head sent whole but a body that never ends: 408 after requestTimeout
// KEY-FREE: node:test, node:assert/strict, node:net, node:fs and ../src/public-timeouts.mjs (node:http only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { readFileSync } from 'node:fs';
import { createPublicServer, PUBLIC_TIMEOUTS } from '../src/public-timeouts.mjs';

let PORT = 0;   // (the OS assigns it: listen(0) below; a fixed 41826 is inside Linux's ephemeral range)

test('T1 defaults, and the public bin listens with them', () => {
  assert.deepEqual({ ...PUBLIC_TIMEOUTS }, { headersTimeout: 10_000, requestTimeout: 15_000, connectionsCheckingInterval: 1_000 });
  const s = createPublicServer(() => {});
  assert.deepEqual([s.headersTimeout, s.requestTimeout], [10_000, 15_000]);
  const bin = readFileSync(new URL('../bin/wylls-mcp-public.mjs', import.meta.url), 'utf8');
  assert.match(bin, /listen\(handler, \{ port: s\.port, host: s\.host, createServer: createPublicServer \}\)/);
});

/** Writes `parts` (then waits) on one socket; resolves with what came back and when it closed (ms). */
function exchange(parts) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const c = net.connect(PORT, '127.0.0.1');
    let got = '';
    c.on('data', d => { got += d; });
    c.on('error', reject);
    c.on('close', () => resolve({ got, ms: Date.now() - t0 }));
    c.on('connect', () => { for (const p of parts) c.write(p); });
    setTimeout(() => { c.destroy(); reject(new Error(`still open after 10 s: ${JSON.stringify(got)}`)); }, 10_000).unref();
  });
}

test('T2 T3 a slow head or a slow body is cut; a whole request is answered', async () => {
  const srv = createPublicServer((req, res) => { req.resume(); req.on('end', () => res.end('ok')); },
    { headersTimeout: 600, requestTimeout: 1_200, connectionsCheckingInterval: 100 });
  await new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(0, '127.0.0.1', () => { PORT = srv.address().port; resolve(); }); });
  try {
    const half = await exchange(['POST /public/mcp HTTP/1.1\r\nHost: 127.0.0.1\r\n']);
    assert.match(half.got, /^HTTP\/1\.1 408 /, JSON.stringify(half.got));
    assert.ok(half.ms >= 500 && half.ms < 5_000, `${half.ms} ms`);
    const body = await exchange(['POST /public/mcp HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 100\r\n\r\n{"a":']);
    assert.match(body.got, /^HTTP\/1\.1 408 /, JSON.stringify(body.got));
    assert.ok(body.ms >= 1_000 && body.ms < 5_000, `${body.ms} ms`);
    const whole = await exchange(['GET /x HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n']);
    assert.match(whole.got, /^HTTP\/1\.1 200 [\s\S]*ok$/, JSON.stringify(whole.got));
  } finally {
    await new Promise(r => srv.close(r));
  }
});
