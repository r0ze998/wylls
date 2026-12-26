// (v1-ops-gaps G-8) WYLLS_MCP_TRUST_PROXY / WYLLS_MCP_PUBLIC_TRUST_PROXY: the right-most X-Forwarded-For entry counts
// only when it is an IP address (else the socket's peer), and an IPv6 caller is limited by its /64, like the gateway
// (permutation-gateway/src/guards.mjs addressBucket, frontier/app.mjs clientAddress). Key-free: a real loopback socket on
// an ephemeral port, a stand-in herald (fetch), no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { addressBucket, clientAddress, clientBucket } from '../src/audit.mjs';
import { PublicReader } from '../src/public-tools.mjs';
import { createPublicMcp, createPublicHandler, PUBLIC_PATH } from '../src/public-mcp.mjs';
import { KeyRing } from '../src/api-keys.mjs';
import { listen } from '../src/listen.mjs';
import { mcpSettings } from '../bin/mcp-settings.mjs';

const req = (xff, peer = '127.0.0.1') => ({ socket: { remoteAddress: peer }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });

test('clientAddress: the right-most entry only when it is an IP; anything else is the peer', () => {
  assert.equal(clientAddress(req('203.0.113.7'), true), '203.0.113.7');
  assert.equal(clientAddress(req('1.1.1.1, 2001:db8::1'), true), '2001:db8::1');
  for (const junk of ['unknown', 'evil-host.example', '203.0.113.7:443', '[2001:db8::1]', `x${'1'.repeat(40)}`, '1.2.3.4.5', '999.1.1.1', 'a, b, 1.2.3']) {
    assert.equal(clientAddress(req(`9.9.9.9, ${junk}`), true), '127.0.0.1', `not an IP: ${junk}`);
  }
  assert.equal(clientAddress({ socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': ['9.9.9.9', '198.51.100.2'] } }, true), '198.51.100.2', 'an array header: its last line');
  assert.equal(clientAddress(req('203.0.113.7'), false), '127.0.0.1', 'no trusted proxy: the peer, as before');
});

test('addressBucket: IPv4 as it is (also IPv4-mapped), IPv6 by /64 (same strings as the gateway)', () => {
  // the gateway's addressBucket gives exactly these (checked against permutation-gateway/src/guards.mjs, v1-ops-gaps)
  const cases = [
    ['203.0.113.7', '203.0.113.7'], ['::ffff:203.0.113.7', '203.0.113.7'], ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:DB8:1:2::9', '2001:db8:1:2::/64'], ['2001:db8::1', '2001:db8:0:0::/64'], ['::1', '0:0:0:0::/64'],
    ['2001:0db8:0001:0002::', '2001:db8:1:2::/64'], ['unknown', 'unknown'],
  ];
  for (const [ip, want] of cases) assert.equal(addressBucket(ip), want, ip);
  assert.equal(clientBucket(req('2001:db8:1:2::a'), true), clientBucket(req('2001:db8:1:2:ffff::b'), true), 'one /64, one bucket');
  assert.notEqual(clientBucket(req('2001:db8:1:2::a'), true), clientBucket(req('2001:db8:1:3::a'), true));
  assert.equal(clientBucket(req(undefined, '2001:db8:7:7::1'), false), '2001:db8:7:7::/64', 'a direct IPv6 peer is grouped too');
});

/** A rpc over a real socket with exact X-Forwarded-For lines. */
function post(port, xffLines) {
  return new Promise((resolve, reject) => {
    const headers = ['host', `127.0.0.1:${port}`, 'content-type', 'application/json', ...xffLines.flatMap(v => ['x-forwarded-for', v])];
    const r = http.request({ host: '127.0.0.1', port, path: PUBLIC_PATH, method: 'POST', setHost: false, headers }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    r.on('error', reject);
    r.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }));
  });
}

test('the public endpoint behind a trusted proxy: an IPv6 /64 shares one anonymous bucket; a non-IP entry buys no bucket', async () => {
  const fetch = async () => ({ status: 404, ok: false, json: async () => ({}) });
  const reader = new PublicReader({ base: 'http://herald.test', fetch, now: () => 0 });
  let handler;
  const srv = await listen((q, s) => handler(q, s));
  const port = srv.address().port;
  handler = createPublicHandler({ mcp: createPublicMcp({ reader }), keys: new KeyRing({ keys: [], now: () => 0 }), anonymous: true,
    allowedHosts: mcpSettings({}).allowedHosts, origin: `http://127.0.0.1:${port}`, now: () => 0, trustProxy: true,
    limits: { anonRate: { burst: 2, everySecs: 1000 }, globalRate: { burst: 10_000, everySecs: 1 } } });
  try {
    assert.equal(await post(port, ['2001:db8:5:5::1']), 200);
    assert.equal(await post(port, ['2001:db8:5:5::2']), 200);
    assert.equal(await post(port, ['2001:db8:5:5:abcd::3']), 429, 'another address in the same /64: the same bucket');
    assert.equal(await post(port, ['2001:db8:5:6::1']), 200, 'another /64: its own bucket');
    // non-IP right-most entries all fall back to the peer (127.0.0.1): one bucket, not one per string
    assert.equal(await post(port, ['junk-1']), 200);
    assert.equal(await post(port, ['junk-2']), 200);
    for (const s of ['junk-3', 'unknown', '203.0.113.7:1234']) assert.equal(await post(port, [s]), 429, `"${s}" buys no bucket`);
  } finally { await new Promise(r => srv.close(r)); }
});
