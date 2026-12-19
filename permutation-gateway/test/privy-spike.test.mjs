// item 25-3 Privy spike: the local spike server (permutation-gateway/spikes/privy/serve.mjs). Key-free: no key is made
// or used here (the page's signing checks run in a browser: docs/frontier/PRIVY-SPIKE.md §6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PRIVY_CSP_ADD, WEB_CSP, configOf, parseArgs, safeFile, spikeCsp, startLine, startSpikeServer } from '../spikes/privy/serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FAKE_ID = 'fake-app-id-for-test-0000';
// Ephemeral by default; a run that must stay in a port range sets PRIVY_SPIKE_TEST_PORT.
const PORT = Number(process.env.PRIVY_SPIKE_TEST_PORT ?? 0);

test('WEB_CSP is the herald page policy byte for byte', () => {
  const rs = readFileSync(path.join(ROOT, 'frontier-node/crates/herald/src/server.rs'), 'utf8');
  const m = rs.match(/pub const WEB_CSP: &str = "([^"]+)";/);
  assert.ok(m, 'herald WEB_CSP found');
  assert.equal(WEB_CSP, m[1]);
});

test('the mock variant changes nothing; the privy variant only adds Privy origins', () => {
  assert.equal(spikeCsp(), WEB_CSP);
  assert.equal(spikeCsp({ privy: false }), WEB_CSP);
  const dirs = Object.fromEntries(spikeCsp({ privy: true }).split('; ').map(d => { const [k, ...v] = d.split(' '); return [k, v]; }));
  for (const [k, add] of Object.entries(PRIVY_CSP_ADD)) for (const a of add) assert.ok(dirs[k].includes(a), `${k} has ${a}`);
  assert.deepEqual(dirs['connect-src'], ["'self'", 'https://auth.privy.io', 'https://*.rpc.privy.systems']);
  assert.deepEqual(dirs['frame-ancestors'], ["'none'"]);
  assert.deepEqual(dirs['object-src'], ["'none'"]);
  assert.ok(!spikeCsp({ privy: true }).includes('walletconnect'), 'external-wallet relays are not opened');
});

test('off unless --privy-spike and an explicit --port; the app id is refused on argv', () => {
  assert.equal(parseArgs([]).ok, false);
  assert.equal(parseArgs(['--port', '41201']).ok, false);
  assert.equal(parseArgs(['--privy-spike']).ok, false);
  assert.equal(parseArgs(['--privy-spike', '--port', '80']).ok, false);
  assert.deepEqual(parseArgs(['--privy-spike', '--port', '41201']), { ok: true, port: 41201 });
  assert.equal(parseArgs(['--privy-spike', '--port', '41201', '--app-id', 'x']).ok, false);
  assert.equal(parseArgs(['--privy-spike', '--port', '41201', '--appId=x']).ok, false);
});

test('config: mock without an id; the start line never shows the id', () => {
  assert.deepEqual(configOf(undefined), { provider: 'mock' });
  assert.deepEqual(configOf('  '), { provider: 'mock' });
  assert.deepEqual(configOf(FAKE_ID), { provider: 'privy', appId: FAKE_ID });
  const line = startLine({ url: 'http://127.0.0.1:1/', provider: 'privy' });
  assert.ok(!line.includes(FAKE_ID) && line.includes('set (not shown)'));
});

test('safeFile refuses traversal, dot files and backslashes', () => {
  const root = '/srv/x';
  assert.equal(safeFile(root, 'a/b.mjs'), '/srv/x/a/b.mjs');
  for (const bad of ['../etc/passwd', 'a/../../b', '%2e%2e/b', '.git/config', 'a\\b', '', '%E0%A4%A']) assert.equal(safeFile(root, bad), null, bad);
});

test('the server: page + real web modules under the CSP, config, 404s, GET only', async () => {
  const s = await startSpikeServer({ port: PORT, appId: '' });
  try {
    assert.equal(s.provider, 'mock');
    assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    const page = await fetch(s.url);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('content-security-policy'), WEB_CSP);
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
    const html = await page.text();
    assert.ok(html.includes('/spike/spike.mjs') && !/<script(?![^>]*\bsrc=)[^>]*>/.test(html) && !/\sstyle=/.test(html), 'no inline script or style');
    assert.deepEqual(await (await fetch(new URL('/spike-config.json', s.url))).json(), { provider: 'mock' });
    const w = await fetch(new URL('/permutation-server/web/wallet.mjs', s.url));
    assert.equal(w.status, 200);
    assert.match(w.headers.get('content-type'), /javascript/);
    assert.ok((await w.text()).includes('export function unsupported'));
    for (const bad of ['/spike/../serve.mjs', '/permutation-server/web/%2e%2e/Cargo.toml', '/spike/.hidden', '/nope']) assert.equal((await fetch(new URL(bad, s.url))).status, 404, bad);
    assert.equal((await fetch(s.url, { method: 'POST' })).status, 405);
  } finally { await s.close(); }
  const p = await startSpikeServer({ port: PORT, appId: FAKE_ID });
  try {
    assert.equal(p.provider, 'privy');
    const r = await fetch(p.url);
    assert.equal(r.headers.get('content-security-policy'), spikeCsp({ privy: true }));
    assert.ok(!(await r.text()).includes(FAKE_ID), 'the id is not baked into the page');
  } finally { await p.close(); }
});
